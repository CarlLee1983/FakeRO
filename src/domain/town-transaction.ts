import type { Character } from "./character";
import { changeStackCount } from "./inventory";
import { materialCatalog, redPotion } from "./items";

export type TownTransaction =
  | { readonly type: "buy-red-potion" }
  | { readonly type: "sell-item"; readonly itemId: string | number };

export type TownTransactionOutcome =
  | { readonly type: "bought-red-potion" }
  | { readonly type: "insufficient-money"; readonly missing: number }
  | { readonly type: "potion-capacity" }
  | { readonly type: "sold-material" }
  | { readonly type: "not-for-sale" }
  | { readonly type: "missing-material" }
  | { readonly type: "money-capacity" };

interface Settlement {
  readonly character: Character;
  readonly outcome: TownTransactionOutcome;
}

export function settleTownTransaction(
  character: Character,
  transaction: TownTransaction,
): Settlement {
  switch (transaction.type) {
    case "buy-red-potion": {
      const missing = redPotion.purchasePrice - character.money;
      if (missing > 0) {
        return { character, outcome: { type: "insufficient-money", missing } };
      }
      const { inventory } = character;
      const consumables = changeStackCount(inventory.consumables, redPotion.id, 1);
      if (consumables === inventory.consumables) {
        return { character, outcome: { type: "potion-capacity" } };
      }
      return {
        character: {
          ...character,
          money: character.money - redPotion.purchasePrice,
          inventory: { ...inventory, consumables },
        },
        outcome: { type: "bought-red-potion" },
      };
    }
    case "sell-item": {
      const material = materialCatalog.find(({ id }) => id === transaction.itemId);
      if (!material) {
        return { character, outcome: { type: "not-for-sale" } };
      }
      const { inventory } = character;
      const materials = changeStackCount(inventory.materials, material.id, -1);
      if (materials === inventory.materials) {
        return { character, outcome: { type: "missing-material" } };
      }
      const money = character.money + material.salePrice;
      if (!Number.isSafeInteger(money)) {
        return { character, outcome: { type: "money-capacity" } };
      }
      return {
        character: { ...character, money, inventory: { ...inventory, materials } },
        outcome: { type: "sold-material" },
      };
    }
  }
}
