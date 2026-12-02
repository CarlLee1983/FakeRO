import type { Character } from "./character";
import { changeStackCount, type EquipmentInstanceId } from "./inventory";
import { cardCatalog, equipmentCatalog, materialCatalog, redPotion } from "./items";
import type { Id } from "./meadow";

type InsertCard = {
  readonly type: "insert-card";
  readonly equipmentId: EquipmentInstanceId;
  readonly socketIndex: number;
  readonly cardId: Id<"card">;
};

export type TownTransaction =
  | InsertCard
  | { readonly type: "buy-red-potion" }
  | { readonly type: "sell-item"; readonly itemId: string | number };

export type TownTransactionOutcome =
  | { readonly type: "inserted-card" }
  | { readonly type: "missing-equipment" }
  | { readonly type: "missing-card" }
  | { readonly type: "incompatible-card" }
  | { readonly type: "missing-socket" }
  | { readonly type: "occupied-socket" }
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
    case "insert-card":
      return insertCard(character, transaction);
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

function insertCard(
  character: Character,
  { equipmentId, socketIndex, cardId }: InsertCard,
): Settlement {
  const { inventory } = character;
  const item = inventory.equipment.find(({ id }) => id === equipmentId);
  const equipment = equipmentCatalog.find(({ id }) => id === item?.kindId);
  if (!item || !equipment) {
    return { character, outcome: { type: "missing-equipment" } };
  }
  const card = cardCatalog.find(({ id }) => id === cardId);
  const cards = changeStackCount(inventory.cards, cardId, -1);
  if (!card || cards === inventory.cards) {
    return { character, outcome: { type: "missing-card" } };
  }
  if (card.slot !== equipment.slot) {
    return { character, outcome: { type: "incompatible-card" } };
  }
  const socket = item.sockets[socketIndex];
  if (socket === undefined) {
    return { character, outcome: { type: "missing-socket" } };
  }
  if (socket !== null) {
    return { character, outcome: { type: "occupied-socket" } };
  }

  const sockets = item.sockets.map((current, index) => (index === socketIndex ? cardId : current));
  return {
    character: {
      ...character,
      inventory: {
        ...inventory,
        cards,
        equipment: inventory.equipment.map((entry) =>
          entry.id === equipmentId ? { ...entry, sockets } : entry,
        ),
      },
    },
    outcome: { type: "inserted-card" },
  };
}
