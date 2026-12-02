import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { beeStinger, grassRatCard, ore, ratTail, redPotion } from "./items";
import { settleTownTransaction, type TownTransaction } from "./town-transaction";

function settleShopTransaction(
  character: ReturnType<typeof createCharacter>,
  transaction: TownTransaction,
) {
  return settleTownTransaction(character, transaction, {
    next: () => {
      throw new Error("商店交易不需擲骰");
    },
  });
}

test("花 5 金買第 4 瓶紅藥，原角色保持原狀", () => {
  const previous = { ...createCharacter(), money: 5 };

  const { character, outcome } = settleShopTransaction(previous, { type: "buy-red-potion" });

  expect(character.money).toBe(0);
  expect(character.inventory.consumables[redPotion.id]).toBe(4);
  expect(outcome).toEqual({ type: "bought-red-potion" });
  expect(previous.money).toBe(5);
  expect(previous.inventory.consumables[redPotion.id]).toBe(3);
});

test.each([
  [ratTail, 1],
  [beeStinger, 2],
  [ore, 5],
] as const)("賣一個 $name 按單價加錢，只扣一個素材", (material, price) => {
  const starting = createCharacter();
  const previous = {
    ...starting,
    money: 2,
    inventory: { ...starting.inventory, materials: { [material.id]: 2 } },
  };

  const { character, outcome } = settleShopTransaction(previous, {
    type: "sell-item",
    itemId: material.id,
  });

  expect(outcome).toEqual({ type: "sold-material" });
  expect(character.money).toBe(2 + price);
  expect(character.inventory.materials[material.id]).toBe(1);
  expect(previous.inventory.materials[material.id]).toBe(2);
});

test("差 1 金時無法買紅藥，改變前的角色保持原狀", () => {
  const previous = { ...createCharacter(), money: 4 };

  const result = settleShopTransaction(previous, { type: "buy-red-potion" });

  expect(result.outcome).toEqual({ type: "insufficient-money", missing: 1 });
  expect(result.character).toBe(previous);
});

test.each([1, grassRatCard.id, redPotion.id])("商店不收購非素材 %s", (itemId) => {
  const starting = createCharacter();
  const previous = {
    ...starting,
    inventory: { ...starting.inventory, cards: { [grassRatCard.id]: 1 } },
  };

  const result = settleShopTransaction(previous, { type: "sell-item", itemId });

  expect(result.outcome).toEqual({ type: "not-for-sale" });
  expect(result.character).toBe(previous);
});

test("缺少指定的素材就保持原狀", () => {
  const previous = createCharacter();

  const result = settleShopTransaction(previous, { type: "sell-item", itemId: ore.id });

  expect(result.outcome).toEqual({ type: "missing-material" });
  expect(result.character).toBe(previous);
});

test("堆疊或金錢達存檔整數上限時，整筆交易保留原狀", () => {
  const starting = createCharacter();
  const previous = {
    ...starting,
    money: Number.MAX_SAFE_INTEGER,
    inventory: {
      ...starting.inventory,
      materials: { [ore.id]: 1 },
      consumables: { [redPotion.id]: Number.MAX_SAFE_INTEGER },
    },
  };

  const buy = settleShopTransaction(previous, { type: "buy-red-potion" });
  const sell = settleShopTransaction(previous, { type: "sell-item", itemId: ore.id });

  expect(buy.outcome).toEqual({ type: "potion-capacity" });
  expect(buy.character).toBe(previous);
  expect(sell.outcome).toEqual({ type: "money-capacity" });
  expect(sell.character).toBe(previous);
});
