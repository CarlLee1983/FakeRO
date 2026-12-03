import { afterEach, expect, test, vi } from "vitest";
import { advanceHunt, createHunt } from "../domain/hunt";
import { grassRatCard, mineBlade, redPotion } from "../domain/items";
import { meadow } from "../domain/meadow";
import type { CharacterSaveV3 } from "../domain/save-format";
import { createCharacterSave } from "../storage/character-save";
import { GameSession } from "./game-session";

const primary = "fakero:save";
const backup = "fakero:save-backup";
const equippedSave = {
  schemaVersion: 3,
  baseLevel: 3,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  money: 25,
  stats: { str: 6, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 3 },
    cards: {},
    equipment: [{ id: 2, kindId: mineBlade.id, refine: 2, sockets: [grassRatCard.id] }],
  },
  equipped: { weapon: 2, armor: null },
  nextEquipmentId: 3,
} satisfies CharacterSaveV3;
const unsocket = {
  type: "unsocket-card",
  equipmentId: 2,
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

test("拔掉穿戴中礦刀的草鼠卡後，擊殺立即停止回復能量", () => {
  const { session, reload } = startSession();
  function killWithWornBlade() {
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

  expect(killWithWornBlade().state.energy).toBe(22);
  expect(session.confirmTransaction(Symbol(), unsocket)).toEqual({ type: "unsocketed-card" });

  const after = killWithWornBlade();
  expect(after.events).toContainEqual(expect.objectContaining({ type: "kill" }));
  expect(after.state.energy).toBe(20);
  expect(reload()).toMatchObject({
    money: 15,
    equipped: { weapon: 2, armor: null },
    inventory: {
      cards: { [grassRatCard.id]: 1 },
      equipment: [{ id: 2, refine: 2, sockets: [null] }],
    },
  });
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
        equipment: [{ id: 2, sockets: [null] }],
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
      equipment: [{ id: 2, sockets: [null] }],
    },
  });

  session.dispatch({ type: "return-to-town" });
  expect(session.confirmTransaction(Symbol(), { ...unsocket, type: "insert-card" })).toEqual({
    type: "inserted-card",
  });
  const afterReinsert = new Map(stored);
  expect(session.confirmTransaction(confirmation, unsocket)).toBe(receipt);
  expect(stored).toEqual(afterReinsert);
  expect(reload()).toMatchObject({
    money: 15,
    inventory: { equipment: [{ id: 2, sockets: [grassRatCard.id] }] },
  });
  expect(reload().inventory.cards).toEqual({});
});
