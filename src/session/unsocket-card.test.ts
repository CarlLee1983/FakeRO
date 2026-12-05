import { afterEach, expect, test, vi } from "vitest";
import { createCharacter } from "../domain/character";
import { grassRatCard, leatherArmorS1, redPotion } from "../domain/items";
import { meadow } from "../domain/meadow";
import { saveCharacter } from "../domain/save-format";
import { createCharacterSave } from "../storage/character-save";
import { GameSession } from "./game-session";

const primary = "fakero:save";
const backup = "fakero:save-backup";
const fresh = createCharacter();
const equippedSave = saveCharacter({
  ...fresh,
  baseLevel: 3,
  money: 25,
  stats: { str: 6, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  inventory: {
    ...fresh.inventory,
    equipment: [
      ...fresh.inventory.equipment,
      { id: 3, kindId: leatherArmorS1.id, refine: 2, sockets: [grassRatCard.id] },
      { id: 4, kindId: leatherArmorS1.id, refine: 0, sockets: [null] },
    ],
  },
  equipped: { ...fresh.equipped, armor: 3 },
  nextEquipmentId: 5,
});
const unsocket = {
  type: "unsocket-card",
  equipmentId: 3,
  socketIndex: 0,
  cardId: grassRatCard.id,
} as const;

function startSession() {
  const stored = new Map([[primary, JSON.stringify(equippedSave)]]);
  const writes: string[] = [];
  let failedKey: string | undefined;
  const saves = createCharacterSave(() => ({
    getItem: (key) => stored.get(key) ?? null,
    setItem(key, value) {
      writes.push(key);
      if (failedKey === key) throw new Error("QuotaExceededError");
      stored.set(key, value);
    },
  }));

  return {
    session: new GameSession(saves),
    reload: () => new GameSession(saves).getSnapshot().character,
    failOn: (key?: string) => {
      failedKey = key;
    },
    stored,
    writes,
  };
}

afterEach(() => vi.useRealTimers());

test("v4 皮甲的草鼠卡拔出後降低 HP 上限，轉插另一件穿戴皮甲後恢復", () => {
  const { session, reload } = startSession();
  expect(session.getSnapshot().loadProblem).toBeNull();
  expect(reload().equipped.armor).toBe(3);
  expect(reload().maxHealth).toBe(171);
  expect(reload().inventory.equipment[2]?.sockets).toEqual([grassRatCard.id]);
  expect(session.confirmTransaction(Symbol(), unsocket)).toEqual({ type: "unsocketed-card" });
  expect(reload().inventory.cards).toEqual({ [grassRatCard.id]: 1 });
  expect(reload().inventory.equipment[2]?.sockets).toEqual([null]);
  expect(reload().maxHealth).toBe(70);

  session.dispatch({ type: "set-equipment", equipmentId: 4, action: "equip" });
  expect(
    session.confirmTransaction(Symbol(), { ...unsocket, equipmentId: 4, type: "insert-card" }),
  ).toEqual({
    type: "inserted-card",
  });
  expect(reload().equipped.armor).toBe(4);
  expect(reload().maxHealth).toBe(171);
});

test.each([backup, primary])("拔卡後 %s 寫入失敗，重送與重試各保留同一筆結算", (key) => {
  vi.useFakeTimers();
  const { session, reload, failOn, stored, writes } = startSession();
  const original = reload();
  const confirmation = Symbol();
  failOn(key);

  const receipt = session.confirmTransaction(confirmation, unsocket);
  expect(receipt).toEqual({ type: "unsocketed-card" });
  const settled = session.getSnapshot();
  expect(settled).toMatchObject({
    saveFailed: true,
    character: {
      money: 15,
      inventory: {
        cards: { [grassRatCard.id]: 1 },
        equipment: [
          { id: 1, sockets: [] },
          { id: 2, sockets: [] },
          { id: 3, sockets: [null] },
          { id: 4, sockets: [null] },
        ],
      },
    },
  });
  const attempts = [...writes];
  expect(session.confirmTransaction(confirmation, unsocket)).toBe(receipt);
  expect(session.getSnapshot()).toBe(settled);
  expect(writes).toEqual(attempts);

  session.dispatch({ type: "visibility-changed", hidden: true });
  expect(reload()).toEqual(original);
  session.dispatch({ type: "visibility-changed", hidden: false });

  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({ type: "hunt-events", events: [{ type: "potion-used" }] });
  failOn();
  vi.advanceTimersByTime(1999);
  expect(reload()).toEqual(original);
  vi.advanceTimersByTime(1);
  expect(session.getSnapshot().saveFailed).toBe(false);
  expect(reload()).toMatchObject({
    money: 15,
    inventory: {
      cards: { [grassRatCard.id]: 1 },
      consumables: { [redPotion.id]: 2 },
      equipment: [
        { id: 1, sockets: [] },
        { id: 2, sockets: [] },
        { id: 3, sockets: [null] },
        { id: 4, sockets: [null] },
      ],
    },
  });

  session.dispatch({ type: "return-to-town" });
  expect(
    session.confirmTransaction(Symbol(), { ...unsocket, equipmentId: 4, type: "insert-card" }),
  ).toEqual({
    type: "inserted-card",
  });
  const afterReinsert = new Map(stored);
  expect(session.confirmTransaction(confirmation, unsocket)).toBe(receipt);
  expect(stored).toEqual(afterReinsert);
  expect(reload()).toMatchObject({
    money: 15,
    inventory: {
      equipment: [
        { id: 1, sockets: [] },
        { id: 2, sockets: [] },
        { id: 3, sockets: [null] },
        { id: 4, sockets: [grassRatCard.id] },
      ],
    },
  });
  expect(reload().inventory.cards).toEqual({});
});
