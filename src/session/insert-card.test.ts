import { expect, test } from "vitest";
import { createCharacter, gainEquipment, withCharacterStats } from "../domain/character";
import { advanceHunt, createHunt } from "../domain/hunt";
import { grassRatCard, leatherArmor, mineBlade, oreBeetleCard } from "../domain/items";
import { meadow } from "../domain/meadow";
import { createCharacterSave } from "../storage/character-save";
import { GameSession } from "./game-session";

function startWorkbench(character: ReturnType<typeof createCharacter>) {
  const stored = new Map<string, string>();
  const saves = createCharacterSave(() => ({
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => void stored.set(key, value),
  }));
  saves.write(character);
  return {
    stored,
    session: new GameSession(saves),
    reload: () => new GameSession(saves).getSnapshot().character,
  };
}

test("免費插卡只移動一張，立即存檔並保留所選實例和穿戴", () => {
  const fresh = gainEquipment(gainEquipment(createCharacter(), mineBlade), mineBlade);
  const { session, stored, reload } = startWorkbench({
    ...fresh,
    inventory: { ...fresh.inventory, cards: { [grassRatCard.id]: 2 } },
  });
  const id = Symbol();
  const insert = {
    type: "insert-card",
    equipmentId: 3,
    socketIndex: 0,
    cardId: grassRatCard.id,
  } as const;

  const receipt = session.confirmTransaction(id, insert);
  expect(receipt).toEqual({ type: "inserted-card" });

  // A replay keeps its original receipt even if delivered with different data.
  expect(session.confirmTransaction(id, { ...insert, equipmentId: 2 })).toBe(receipt);
  const persisted = reload();
  expect(persisted.money).toBe(fresh.money);
  expect(persisted.equipped).toEqual(fresh.equipped);
  expect(persisted.inventory.equipment.map(({ id, sockets }) => ({ id, sockets }))).toEqual([
    { id: 1, sockets: [] },
    { id: 2, sockets: [null] },
    { id: 3, sockets: [grassRatCard.id] },
  ]);
  expect(persisted.inventory.cards).toEqual({ [grassRatCard.id]: 1 });

  const before = session.getSnapshot().character;
  const beforeSave = new Map(stored);
  expect(session.confirmTransaction(Symbol(), insert)).toEqual({ type: "occupied-socket" });
  expect(session.getSnapshot().character).toBe(before);
  expect(stored).toEqual(beforeSave);
});

test("找不到裝備、缺卡、部位不符或無洞時保留角色與存檔", () => {
  const fresh = gainEquipment(gainEquipment(createCharacter(), mineBlade), leatherArmor);
  const { session, stored } = startWorkbench({
    ...fresh,
    inventory: { ...fresh.inventory, cards: { [grassRatCard.id]: 1 } },
  });
  const insert = {
    type: "insert-card",
    equipmentId: 2,
    socketIndex: 0,
    cardId: grassRatCard.id,
  } as const;
  const before = session.getSnapshot().character;
  const beforeSave = new Map(stored);

  expect(session.confirmTransaction(Symbol(), { ...insert, equipmentId: 77 })).toEqual({
    type: "missing-equipment",
  });
  expect(session.confirmTransaction(Symbol(), { ...insert, equipmentId: 3 })).toEqual({
    type: "incompatible-card",
  });
  expect(session.confirmTransaction(Symbol(), { ...insert, equipmentId: 1 })).toEqual({
    type: "missing-socket",
  });
  expect(session.confirmTransaction(Symbol(), { ...insert, socketIndex: 1 })).toEqual({
    type: "missing-socket",
  });
  expect(session.confirmTransaction(Symbol(), { ...insert, cardId: oreBeetleCard.id })).toEqual({
    type: "missing-card",
  });
  expect(session.getSnapshot().character).toBe(before);
  expect(stored).toEqual(beforeSave);
});

test("為已穿戴的礦刀插卡後，下一次狩獵立即生效且存檔移除歸零的堆疊", () => {
  const fresh = gainEquipment(
    withCharacterStats({ ...createCharacter(), baseLevel: 3 }),
    mineBlade,
  );
  const { session, reload } = startWorkbench({
    ...fresh,
    equipped: { ...fresh.equipped, weapon: 2 },
    inventory: { ...fresh.inventory, cards: { [grassRatCard.id]: 1 } },
  });
  function attackWithWornBlade() {
    const { character } = session.getSnapshot();
    return advanceHunt(
      { ...createHunt(character, meadow), energy: 20 },
      0,
      {
        character,
        positions: { player: { x: 368, y: 400 }, monsters: { 0: { x: 400, y: 400 } } },
        intent: { basicAttack: true },
      },
      { next: () => 0.999 },
    );
  }
  const before = attackWithWornBlade();
  expect(before.events).toContainEqual(expect.objectContaining({ type: "kill" }));
  expect(before.state.energy).toBe(20);

  expect(
    session.confirmTransaction(Symbol(), {
      type: "insert-card",
      equipmentId: 2,
      socketIndex: 0,
      cardId: grassRatCard.id,
    }),
  ).toEqual({ type: "inserted-card" });

  expect(attackWithWornBlade().state.energy).toBe(22);
  expect(reload().inventory.cards).toEqual({});
});
