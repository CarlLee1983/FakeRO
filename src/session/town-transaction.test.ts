import { afterEach, expect, test, vi } from "vitest";
import { createCharacter } from "../domain/character";
import { countPotion } from "../domain/inventory";
import { ore, ratTail, straightSword } from "../domain/items";
import { meadow } from "../domain/meadow";
import { createCharacterSave } from "../storage/character-save";
import { GameSession } from "./game-session";

const buy = { type: "buy-red-potion", quantity: 1 } as const;
const sellOre = { type: "sell-item", itemId: ore.id, quantity: 1 } as const;
const primaryKey = "fakero:save";
const backupKey = "fakero:save-backup";

function startShop({ money = 100, oreCount = 1 } = {}) {
  const stored = new Map<string, string>();
  let blockedKey: string | undefined;
  let beforeWrite: (() => void) | undefined;
  const saves = createCharacterSave(() => ({
    getItem: (key) => stored.get(key) ?? null,
    setItem(key, value) {
      if (key === primaryKey) beforeWrite?.();
      if (key === blockedKey) throw new Error("QuotaExceededError");
      stored.set(key, value);
    },
  }));
  const fresh = createCharacter();
  saves.write({
    ...fresh,
    money,
    inventory: { ...fresh.inventory, materials: { [ore.id]: oreCount } },
  });
  return {
    session: new GameSession(saves),
    reload: () => new GameSession(saves).getSnapshot().character,
    stored,
    beforeNextWrite: (callback: () => void) => {
      beforeWrite = () => {
        beforeWrite = undefined;
        callback();
      };
    },
    blockWritesTo: (key?: string) => {
      blockedKey = key;
    },
  };
}

afterEach(() => vi.useRealTimers());

test("買紅藥整筆立即存檔，重新開啟有第 4 瓶和扣完的金錢", () => {
  const { session, reload } = startShop();

  expect(session.confirmTransaction(Symbol(), buy)).toEqual({ type: "bought-red-potion" });

  const persisted = reload();
  expect(persisted.money).toBe(50);
  expect(countPotion(persisted.inventory)).toBe(4);
  expect(session.getSnapshot().character).toEqual(persisted);
});

test("直劍購買確認重送後只扣一次錢，重整保留所購裝備", () => {
  const { session, reload, stored } = startShop();
  const confirmation = Symbol();
  const transaction = { type: "buy-equipment", kindId: straightSword.id } as const;

  const receipt = session.confirmTransaction(confirmation, transaction);
  expect(receipt).toMatchObject({ type: "bought-equipment" });
  const settled = new Map(stored);
  expect(session.confirmTransaction(confirmation, transaction)).toBe(receipt);
  expect(stored).toEqual(settled);

  const persisted = reload();
  expect(persisted.money).toBe(0);
  expect(persisted.inventory.equipment.filter(({ kindId }) => kindId === straightSword.id)).toEqual(
    [{ id: 3, kindId: straightSword.id, refine: 0, sockets: [] }],
  );
  expect(persisted.nextEquipmentId).toBe(4);
});

test("重送同一筆賣兩個礦石的確認後，只成交並存檔一次", () => {
  const { session, reload, stored } = startShop({ money: 25, oreCount: 4 });
  const id = Symbol();
  const transaction = { ...sellOre, quantity: 2 };
  const initialSave = stored.get(primaryKey);

  const receipt = session.confirmTransaction(id, transaction);
  expect(session.confirmTransaction(id, transaction)).toBe(receipt);

  expect(receipt).toEqual({ type: "sold-material" });
  const persisted = reload();
  expect(persisted.money).toBe(45);
  expect(persisted.inventory.materials[ore.id]).toBe(2);
  expect(session.getSnapshot().character).toEqual(persisted);
  expect(stored.get(backupKey)).toBe(initialSave);
});

test("訂閱通知期間重送 A 或成交 B 後再重送 A，仍取回 A 原收據", () => {
  const { session, reload, stored } = startShop();
  const a = Symbol();
  const b = Symbol();
  let replayed: ReturnType<GameSession["confirmTransaction"]> | undefined;
  session.subscribe(() => {
    replayed = session.confirmTransaction(a, buy);
  });

  const receiptA = session.confirmTransaction(a, buy);

  expect(replayed).toBe(receiptA);
  expect(session.confirmTransaction(b, sellOre)).toEqual({ type: "sold-material" });
  const afterB = new Map(stored);
  expect(session.confirmTransaction(a, buy)).toBe(receiptA);
  expect(stored).toEqual(afterB);
  const persisted = reload();
  expect(persisted.money).toBe(60);
  expect(countPotion(persisted.inventory)).toBe(4);
  expect(persisted.inventory.materials).toEqual({});
});

test.each([false, true])("存檔期間兩筆確認依序成交，寫入暫時失敗=%s", (writesFail) => {
  vi.useFakeTimers();
  const { session, reload, stored, beforeNextWrite, blockWritesTo } = startShop();
  const a = Symbol();
  const b = Symbol();
  let receiptB: ReturnType<GameSession["confirmTransaction"]> | undefined;

  beforeNextWrite(() => {
    receiptB = session.confirmTransaction(b, buy);
    if (writesFail) blockWritesTo(primaryKey);
  });
  const receiptA = session.confirmTransaction(a, buy);

  expect(receiptA).toEqual({ type: "bought-red-potion" });
  expect(receiptB).toEqual({ type: "bought-red-potion" });
  const latest = session.getSnapshot().character;
  expect(latest.money).toBe(0);
  expect(countPotion(latest.inventory)).toBe(5);
  if (writesFail) {
    expect(session.getSnapshot().saveFailed).toBe(true);
    expect(reload().money).toBe(100);
    blockWritesTo();
    vi.advanceTimersByTime(2000);
  }
  expect(session.getSnapshot().saveFailed).toBe(false);
  expect(reload()).toEqual(latest);
  const afterBoth = new Map(stored);
  expect(session.confirmTransaction(a, buy)).toBe(receiptA);
  expect(session.confirmTransaction(b, buy)).toBe(receiptB);
  expect(stored).toEqual(afterBoth);
});

test.each([backupKey, primaryKey])("買藥後 %s 寫入失敗，重送與重試皆不會扣第二次", (failedKey) => {
  vi.useFakeTimers();
  const { session, reload, stored, blockWritesTo } = startShop();
  const id = Symbol();
  const previous = reload();
  blockWritesTo(failedKey);

  const receipt = session.confirmTransaction(id, buy);

  expect(receipt).toEqual({ type: "bought-red-potion" });
  expect(session.getSnapshot().saveFailed).toBe(true);
  expect(session.getSnapshot().character.money).toBe(50);
  expect(countPotion(session.getSnapshot().character.inventory)).toBe(4);
  const afterFailure = new Map(stored);
  expect(session.confirmTransaction(id, buy)).toBe(receipt);
  expect(stored).toEqual(afterFailure);

  session.dispatch({ type: "visibility-changed", hidden: true });
  expect(reload()).toEqual(previous);
  session.dispatch({ type: "visibility-changed", hidden: false });
  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({
    type: "hunt-events",
    events: [
      {
        type: "pickup",
        drop: { item: { category: "material", ...ore }, position: { x: 0, y: 0 } },
      },
    ],
  });
  blockWritesTo();
  vi.advanceTimersByTime(2000);

  expect(session.getSnapshot().saveFailed).toBe(false);
  const latest = reload();
  expect(latest).toEqual(session.getSnapshot().character);
  expect(latest.money).toBe(50);
  expect(countPotion(latest.inventory)).toBe(4);
  expect(latest.inventory.materials[ore.id]).toBe(2);
  expect(session.confirmTransaction(id, buy)).toBe(receipt);
});

test("不成立的確認會保留原收據，之後照最新庫存開新確認才能賣出", () => {
  const { session, stored } = startShop();
  const previous = session.getSnapshot().character;
  const initial = new Map(stored);
  const id = Symbol();
  const sellRatTail = { type: "sell-item", itemId: ratTail.id, quantity: 1 } as const;
  const missing = session.confirmTransaction(id, sellRatTail);

  expect(missing).toEqual({ type: "missing-material" });
  expect(session.getSnapshot().character).toBe(previous);
  expect(stored).toEqual(initial);

  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({
    type: "hunt-events",
    events: [
      {
        type: "pickup",
        drop: { item: { category: "material", ...ratTail }, position: { x: 0, y: 0 } },
      },
    ],
  });
  session.dispatch({ type: "return-to-town" });

  expect(session.confirmTransaction(id, sellRatTail)).toBe(missing);
  expect(session.confirmTransaction(Symbol(), sellRatTail)).toEqual({ type: "sold-material" });
  expect(session.getSnapshot().character.money).toBe(108);
});
