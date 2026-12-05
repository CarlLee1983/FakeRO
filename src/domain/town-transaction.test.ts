import { expect, test } from "vitest";
import { createCharacter } from "./character";
import {
  beeStinger,
  grassRatCard,
  ironShieldS1,
  materialCatalog,
  ore,
  ratTail,
  redPotion,
  straightSword,
} from "./items";
import {
  materialBuybackPrice,
  settleTownTransaction,
  shopTotal,
  type TownTransaction,
} from "./town-transaction";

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

test("商店販售直劍，只有成功發放裝備實例才扣款", () => {
  const funded = { ...createCharacter(), money: 100 };
  const transaction = { type: "buy-equipment", kindId: straightSword.id } as const;
  const { character, outcome } = settleShopTransaction(funded, transaction);
  expect(outcome).toEqual({ type: "bought-equipment" });
  expect(character.money).toBe(0);
  expect(character.inventory.equipment.at(-1)).toEqual({
    id: 3,
    kindId: straightSword.id,
    refine: 0,
    sockets: [],
  });
  expect(character.equipped.weapon).toBe(1);

  const exhausted = { ...funded, nextEquipmentId: Number.MAX_SAFE_INTEGER };
  expect(settleShopTransaction(exhausted, transaction)).toEqual({
    character: exhausted,
    outcome: { type: "equipment-capacity" },
  });
  expect(settleShopTransaction(funded, { ...transaction, kindId: ironShieldS1.id })).toEqual({
    character: funded,
    outcome: { type: "not-for-sale" },
  });
});

test("花 50 金買第 4 瓶紅藥，原角色保持原狀", () => {
  const previous = { ...createCharacter(), money: 50 };

  const { character, outcome } = settleShopTransaction(previous, {
    type: "buy-red-potion",
    quantity: 1,
  });

  expect(character.money).toBe(0);
  expect(character.inventory.consumables[redPotion.id]).toBe(4);
  expect(outcome).toEqual({ type: "bought-red-potion" });
  expect(previous.money).toBe(50);
  expect(previous.inventory.consumables[redPotion.id]).toBe(3);
});

test("203 金可以一次買 4 瓶紅藥，整筆扣 200 金", () => {
  const previous = { ...createCharacter(), money: 203 };

  const { character, outcome } = settleShopTransaction(previous, {
    type: "buy-red-potion",
    quantity: 4,
  });

  expect(outcome).toEqual({ type: "bought-red-potion" });
  expect(character.money).toBe(3);
  expect(character.inventory.consumables[redPotion.id]).toBe(7);
  expect(previous.money).toBe(203);
  expect(previous.inventory.consumables[redPotion.id]).toBe(3);
});

test("所有素材收購價為售價的一半", () => {
  for (const material of materialCatalog) {
    expect(materialBuybackPrice(material) * 2).toBe(material.purchasePrice);
  }
});

test.each([
  [ratTail, 8],
  [beeStinger, 9],
  [ore, 10],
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
    quantity: 1,
  });

  expect(outcome).toEqual({ type: "sold-material" });
  expect(character.money).toBe(2 + price);
  expect(character.inventory.materials[material.id]).toBe(1);
  expect(previous.inventory.materials[material.id]).toBe(2);
});

test("一次賣完 4 個礦石，獲得 40 金並移除堆疊", () => {
  const starting = createCharacter();
  const previous = {
    ...starting,
    money: 25,
    inventory: { ...starting.inventory, materials: { [ore.id]: 4 } },
  };

  const { character, outcome } = settleShopTransaction(previous, {
    type: "sell-item",
    itemId: ore.id,
    quantity: 4,
  });

  expect(outcome).toEqual({ type: "sold-material" });
  expect(character.money).toBe(65);
  expect(character.inventory.materials).not.toHaveProperty(ore.id);
  expect(previous.inventory.materials[ore.id]).toBe(4);
});

test("差 1 金時無法買紅藥，改變前的角色保持原狀", () => {
  const previous = { ...createCharacter(), money: 49 };

  const result = settleShopTransaction(previous, { type: "buy-red-potion", quantity: 1 });

  expect(result.outcome).toEqual({ type: "insufficient-money", missing: 1 });
  expect(result.character).toBe(previous);
});

test.each([1, grassRatCard.id, redPotion.id])("商店不收購非素材 %s", (itemId) => {
  const starting = createCharacter();
  const previous = {
    ...starting,
    inventory: { ...starting.inventory, cards: { [grassRatCard.id]: 1 } },
  };

  const result = settleShopTransaction(previous, { type: "sell-item", itemId, quantity: 1 });

  expect(result.outcome).toEqual({ type: "not-for-sale" });
  expect(result.character).toBe(previous);
});

test("缺少指定的素材就保持原狀", () => {
  const previous = createCharacter();

  const result = settleShopTransaction(previous, {
    type: "sell-item",
    itemId: ore.id,
    quantity: 1,
  });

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

  const buy = settleShopTransaction(previous, { type: "buy-red-potion", quantity: 1 });
  const sell = settleShopTransaction(previous, { type: "sell-item", itemId: ore.id, quantity: 1 });

  expect(buy.outcome).toEqual({ type: "potion-capacity", maximum: 0 });
  expect(buy.character).toBe(previous);
  expect(sell.outcome).toEqual({ type: "money-capacity", maximum: 0 });
  expect(sell.character).toBe(previous);
});

test("賣兩個鼠尾超出金錢上限時，提示最多賣一個並保留原狀", () => {
  const starting = createCharacter();
  const previous = {
    ...starting,
    money: Number.MAX_SAFE_INTEGER - 8,
    inventory: { ...starting.inventory, materials: { [ratTail.id]: 2 } },
  };

  const result = settleShopTransaction(previous, {
    type: "sell-item",
    itemId: ratTail.id,
    quantity: 2,
  });

  expect(result.outcome).toEqual({ type: "money-capacity", maximum: 1 });
  expect(result.character).toBe(previous);
});

test.each([
  [2, 10],
  [3, 20],
])("賣 %i 個礦石同時超出持有量與金錢上限（剩 %i 金），提示最多賣一個", (quantity, headroom) => {
  const starting = createCharacter();
  const previous = {
    ...starting,
    money: Number.MAX_SAFE_INTEGER - headroom,
    inventory: { ...starting.inventory, materials: { [ore.id]: 1 } },
  };

  const result = settleShopTransaction(previous, {
    type: "sell-item",
    itemId: ore.id,
    quantity,
  });

  expect(result.outcome).toEqual({ type: "money-capacity", maximum: 1 });
  expect(result.character).toBe(previous);
});

test("買三瓶紅藥超出持有上限時，依空位和預算提示最多買一瓶", () => {
  const starting = createCharacter();
  const previous = {
    ...starting,
    money: 50,
    inventory: {
      ...starting.inventory,
      consumables: { [redPotion.id]: Number.MAX_SAFE_INTEGER - 2 },
    },
  };

  const result = settleShopTransaction(previous, { type: "buy-red-potion", quantity: 3 });

  expect(result.outcome).toEqual({ type: "potion-capacity", maximum: 1 });
  expect(result.character).toBe(previous);
});

test("買兩瓶紅藥但只剩一個空位且錢不夠時，提示最多買零瓶", () => {
  const starting = createCharacter();
  const previous = {
    ...starting,
    money: 49,
    inventory: {
      ...starting.inventory,
      consumables: { [redPotion.id]: Number.MAX_SAFE_INTEGER - 1 },
    },
  };

  const result = settleShopTransaction(previous, { type: "buy-red-potion", quantity: 2 });

  expect(result.outcome).toEqual({ type: "potion-capacity", maximum: 0 });
  expect(result.character).toBe(previous);
});

test("錢夠買一瓶時，買兩瓶仍須付足兩瓶的價格", () => {
  const previous = { ...createCharacter(), money: 70 };

  const result = settleShopTransaction(previous, { type: "buy-red-potion", quantity: 2 });

  expect(result.outcome).toEqual({ type: "insufficient-money", missing: 30 });
  expect(result.character).toBe(previous);
});

test("超出安全整數範圍的紅藥交易仍回報精確差額", () => {
  const quantity = Number.MAX_SAFE_INTEGER - 4;
  const previous = { ...createCharacter(), money: 2 };

  const result = settleShopTransaction(previous, { type: "buy-red-potion", quantity });

  expect(shopTotal(redPotion.purchasePrice, quantity)).toBe(450_359_962_737_049_350n);
  expect(result.outcome).toEqual({
    type: "insufficient-money",
    missing: 450_359_962_737_049_348n,
  });
  expect(result.character).toBe(previous);
});

test("只持有一個礦石時，不能賣兩個", () => {
  const starting = createCharacter();
  const previous = {
    ...starting,
    inventory: { ...starting.inventory, materials: { [ore.id]: 1 } },
  };

  const result = settleShopTransaction(previous, {
    type: "sell-item",
    itemId: ore.id,
    quantity: 2,
  });

  expect(result.outcome).toEqual({ type: "missing-material" });
  expect(result.character).toBe(previous);
});

test.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
  "不接受數量 %s，買賣皆保留原狀",
  (quantity) => {
    const starting = createCharacter();
    const previous = {
      ...starting,
      money: 25,
      inventory: { ...starting.inventory, materials: { [ore.id]: 4 } },
    };

    const buy = settleShopTransaction(previous, { type: "buy-red-potion", quantity });
    const sell = settleShopTransaction(previous, { type: "sell-item", itemId: ore.id, quantity });

    expect(buy).toEqual({ character: previous, outcome: { type: "invalid-quantity" } });
    expect(sell).toEqual({ character: previous, outcome: { type: "invalid-quantity" } });
  },
);
