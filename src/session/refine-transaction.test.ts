import { expect, test, vi } from "vitest";
import { createCharacter, withCharacterStats } from "../domain/character";
import { mineBladeS1, ore, tidePriestCard } from "../domain/items";
import { createCharacterSave } from "../storage/character-save";
import { GameSession } from "./game-session";
import { townDetails } from "./town-details";

test("修改工作桌的精煉報價不會改變實際所需的金錢", () => {
  const fresh = createCharacter();
  const session = new GameSession({
    load: () => ({
      status: "loaded",
      character: {
        ...fresh,
        inventory: { ...fresh.inventory, materials: { [ore.id]: 1 } },
      },
    }),
    write: () => true,
  });
  const previous = session.getSnapshot().character;
  const quote = townDetails(previous).workbench.equipment[0]?.refinement;
  if (!quote) throw new Error("找不到 +0 舊刀的精煉報價");
  const price = quote.money;

  try {
    const changed = Reflect.set(quote, "money", 0);
    expect(
      session.confirmTransaction(Symbol(), { type: "refine", equipmentId: 1, from: 0 }),
    ).toEqual({ type: "insufficient-money", missing: 50 });
    expect(changed).toBe(false);
    expect(session.getSnapshot().character).toBe(previous);
  } finally {
    // Restore the old mutable table when running this regression against the unfixed code.
    if (quote.money !== price) Reflect.set(quote, "money", price);
  }
});

test("精煉未升階也立即存檔，另一筆升階後重送仍回傳原結果", () => {
  const stored = new Map<string, string>();
  const setItem = vi.fn((key: string, value: string) => stored.set(key, value));
  const saves = createCharacterSave(() => ({ getItem: (key) => stored.get(key) ?? null, setItem }));
  const fresh = createCharacter();
  expect(
    saves.write(
      withCharacterStats({
        ...fresh,
        money: 250,
        baseLevel: 14,
        equipped: { ...fresh.equipped, weapon: 3 },
        nextEquipmentId: 4,
        inventory: {
          ...fresh.inventory,
          materials: { [ore.id]: 4 },
          equipment: [
            ...fresh.inventory.equipment,
            {
              id: 3,
              kindId: mineBladeS1.id,
              refine: 1,
              sockets: [tidePriestCard.id],
            },
          ],
        },
      }),
    ),
  ).toBe(true);
  const next = vi.fn().mockReturnValueOnce(0.8).mockReturnValueOnce(0.79);
  const session = new GameSession(saves, { next });
  const transaction = { type: "refine", equipmentId: 3, from: 1 } as const;
  const a = Symbol();

  const first = session.confirmTransaction(a, transaction);

  expect(first).toEqual({ type: "refine-no-upgrade", refine: 1 });
  const afterFirst = new GameSession(saves).getSnapshot().character;
  expect(afterFirst.money).toBe(150);
  expect(afterFirst.inventory.materials).toEqual({ [ore.id]: 2 });
  expect(afterFirst.inventory.equipment[2]).toEqual({
    id: 3,
    kindId: mineBladeS1.id,
    refine: 1,
    sockets: [tidePriestCard.id],
  });
  setItem.mockClear();
  expect(session.confirmTransaction(a, transaction)).toBe(first);
  expect(next).toHaveBeenCalledTimes(1);
  expect(setItem).not.toHaveBeenCalled();

  expect(session.confirmTransaction(Symbol(), transaction)).toEqual({ type: "refined", refine: 2 });
  const afterSecond = new GameSession(saves).getSnapshot().character;
  expect(afterSecond.money).toBe(50);
  expect(afterSecond.inventory.materials).toEqual({});
  expect(afterSecond.inventory.equipment[2]).toEqual({
    id: 3,
    kindId: mineBladeS1.id,
    refine: 2,
    sockets: [tidePriestCard.id],
  });
  expect(afterSecond.attack).toBe(88);
  setItem.mockClear();
  expect(session.confirmTransaction(a, transaction)).toBe(first);
  expect(next).toHaveBeenCalledTimes(2);
  expect(setItem).not.toHaveBeenCalled();
  expect(session.getSnapshot().character).toEqual(afterSecond);
});
