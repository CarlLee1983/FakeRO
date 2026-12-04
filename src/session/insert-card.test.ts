import { expect, test } from "vitest";
import { createCharacter, gainEquipment, withCharacterStats } from "../domain/character";
import { advanceHunt, createHunt } from "../domain/hunt";
import {
  type DropItem,
  grassRatCard,
  leatherArmor,
  mineBlade,
  oreBeetleCard,
  tideBlade,
  tidePriestCard,
} from "../domain/items";
import { meadow } from "../domain/meadow";
import { sunkenTemple } from "../domain/temple";
import { createCharacterSave } from "../storage/character-save";
import { GameSession } from "./game-session";
import { townDetails } from "./town-details";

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
    withCharacterStats({
      ...createCharacter(),
      stats: { str: 8, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
    }),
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
      { next: () => 0.5 },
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

test("祭司掉落的潮祭卡可拾取、計入背包並插入武器，重讀 v3 後仍保留", () => {
  const base = gainEquipment(gainEquipment(createCharacter(), mineBlade), leatherArmor);
  const fresh = withCharacterStats({
    ...base,
    stats: { str: 4, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
    equipped: { weapon: 2, armor: 3 },
  });
  const { session, reload, stored } = startWorkbench(fresh);
  expect(
    townDetails(session.getSnapshot().character).codex.monsters.find(({ name }) => name === "祭司"),
  ).toMatchObject({
    temperament: "aggressive",
    attackTypes: ["non-melee"],
    grounds: [{ name: "沉沒神殿", recommendedLevel: 5 }],
    drops: [
      { key: "material:priest-vestment", name: "祭袍碎片", chance: 0.6 },
      { key: "consumable:red-potion", name: "紅藥", chance: 0.15 },
      { key: "card:tide-priest-card", name: "潮祭卡", chance: 0.005 },
    ],
  });
  session.dispatch({ type: "depart", groundId: sunkenTemple.id });

  const initial = createHunt(fresh, sunkenTemple);
  const priest = initial.monsters.find(({ kind }) => kind.name === "祭司");
  if (!priest) throw new Error("神殿缺少祭司");
  const { x, y } = priest.spawnPosition;
  const frame = {
    character: fresh,
    positions: { player: { x, y: y + 40 }, monsters: { [priest.id]: priest.spawnPosition } },
    intent: { basicAttack: true },
  };
  const rng = { next: () => 0.25 };
  const lootRng = {
    roll: (_: unknown, item: DropItem) => {
      if (item.category === "card") return 0.0049;
      return item.category === "consumable" ? 0.1499 : 0.6;
    },
  };
  const weakened = {
    ...initial,
    monsters: initial.monsters.map((monster) =>
      monster.id === priest.id ? { ...monster, health: 1 } : monster,
    ),
  };
  const result = advanceHunt(weakened, 0, frame, rng, lootRng);
  expect(result.events).toContainEqual(
    expect.objectContaining({
      type: "kill",
      reward: { baseExperience: 16, jobExperience: 11 },
    }),
  );
  expect(result.state.groundDrops.map(({ item }) => item.id)).toEqual([
    "red-potion",
    "tide-priest-card",
  ]);
  const pickup = advanceHunt(result.state, 0, { ...frame, intent: {} }, rng);
  session.dispatch({ type: "hunt-events", events: [...result.events, ...pickup.events] });
  session.dispatch({ type: "return-to-town" });

  const drop = result.state.groundDrops.find(({ item }) => item.category === "card")?.item;
  if (drop?.category !== "card") throw new Error("祭司缺少卡片掉落");
  expect(session.getSnapshot().character.inventory.cards).toEqual({ [drop.id]: 1 });
  expect(townDetails(session.getSnapshot().character).workbench.cards).toContainEqual({
    id: drop.id,
    name: "潮祭卡",
    count: 1,
  });
  expect(reload().inventory.cards).toEqual({ [drop.id]: 1 });

  const insert = { type: "insert-card", socketIndex: 0, cardId: drop.id } as const;
  expect(session.confirmTransaction(Symbol(), { ...insert, equipmentId: 3 })).toEqual({
    type: "incompatible-card",
  });
  expect(session.confirmTransaction(Symbol(), { ...insert, equipmentId: 2 })).toEqual({
    type: "inserted-card",
  });
  expect(reload().inventory.cards).toEqual({});
  expect(reload().inventory.equipment.find(({ id }) => id === 2)?.sockets).toEqual([drop.id]);
  expect(JSON.parse(stored.get("fakero:save") ?? "null").schemaVersion).toBe(3);
});

test("工作桌快照提供換穿兩側與插卡確認的卡片效果和適用情境", () => {
  const fresh = gainEquipment(gainEquipment(createCharacter(), mineBlade), tideBlade);
  const { session } = startWorkbench({
    ...fresh,
    equipped: { weapon: 2, armor: null },
    inventory: {
      ...fresh.inventory,
      cards: { [grassRatCard.id]: 1, [tidePriestCard.id]: 1 },
    },
  });
  session.confirmTransaction(Symbol(), {
    type: "insert-card",
    equipmentId: 2,
    socketIndex: 0,
    cardId: grassRatCard.id,
  });

  const workbench = () => townDetails(session.getSnapshot().character).workbench;
  const currentCard = {
    name: "草鼠卡",
    effectLabel: "每次擊殺回復 2 能量，上限 30",
    scenario: "續航：連續擊殺時補迴旋斬的能量",
  };
  const candidateCard = {
    name: "潮祭卡",
    effectLabel: "迴旋半徑 +20 px",
    scenario: "範圍：怪物聚在身邊時，迴旋斬多打到外圈",
  };
  const preview = workbench();
  expect(
    preview.equipment.find(({ id }) => id === preview.equipped.weapon)?.sockets[0]?.card,
  ).toMatchObject(currentCard);
  expect(preview.equipment.find(({ id }) => id === 3)?.sockets[0]?.options).toContainEqual(
    expect.objectContaining(candidateCard),
  );

  session.confirmTransaction(Symbol(), {
    type: "insert-card",
    equipmentId: 3,
    socketIndex: 0,
    cardId: tidePriestCard.id,
  });
  expect(workbench().equipment.find(({ id }) => id === 3)?.sockets[0]?.card).toMatchObject(
    candidateCard,
  );
});

test("已占用的洞提示現有卡片、拔卡費和正確的替代裝備部位", () => {
  const fresh = gainEquipment(gainEquipment(createCharacter(), mineBlade), leatherArmor);
  const { session } = startWorkbench({
    ...fresh,
    inventory: {
      ...fresh.inventory,
      cards: { [grassRatCard.id]: 1, [oreBeetleCard.id]: 2, [tidePriestCard.id]: 1 },
    },
  });
  session.confirmTransaction(Symbol(), {
    type: "insert-card",
    equipmentId: 2,
    socketIndex: 0,
    cardId: grassRatCard.id,
  });
  session.confirmTransaction(Symbol(), {
    type: "insert-card",
    equipmentId: 3,
    socketIndex: 0,
    cardId: oreBeetleCard.id,
  });

  const { equipment } = townDetails(session.getSnapshot().character).workbench;
  const optionsFor = (id: number) => equipment.find((item) => item.id === id)?.sockets[0]?.options;
  expect(optionsFor(2)).toContainEqual(
    expect.objectContaining({
      name: "潮祭卡",
      reason: "這個洞已有草鼠卡。拔卡需 10 金，或改插另一件有空洞的武器。",
    }),
  );
  expect(optionsFor(3)).toContainEqual(
    expect.objectContaining({
      name: "甲蟲卡",
      reason: "這個洞已有甲蟲卡。拔卡需 10 金，或改插另一件有空洞的防具。",
    }),
  );
});
