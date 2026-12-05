import { type Character, gainEquipment, withCharacterStats } from "./character";
import type { Rng } from "./hunt";
import {
  changeStackCount,
  countPotion,
  type EquipmentInstance,
  type EquipmentInstanceId,
  type Inventory,
  type RefineLevel,
} from "./inventory";
import {
  cardCatalog,
  cardFitsEquipment,
  equipmentCatalog,
  equipmentShopCatalog,
  type MaterialDefinition,
  materialCatalog,
  ore,
  redPotion,
} from "./items";
import type { Id } from "./meadow";

type UpgradeLevel = Exclude<RefineLevel, 0>;

interface RefinementTerms {
  readonly ores: number;
  readonly money: number;
  readonly chance: number;
}

function refinementStageId(to: UpgradeLevel): Id<"refinement-stage"> {
  return `standard-refinement-${to}` as Id<"refinement-stage">;
}

function refinementStage<To extends UpgradeLevel>(to: To, terms: RefinementTerms) {
  return Object.freeze({ id: refinementStageId(to), to, ...terms });
}

const refinementSteps = Object.values({
  1: refinementStage(1, { ores: 1, money: 50, chance: 1 }),
  2: refinementStage(2, { ores: 2, money: 100, chance: 0.8 }),
  3: refinementStage(3, { ores: 3, money: 150, chance: 0.6 }),
} satisfies { [To in UpgradeLevel]: ReturnType<typeof refinementStage<To>> });

const nextRefinement = {
  0: 1,
  1: 2,
  2: 3,
  3: null,
} as const satisfies Record<RefineLevel, UpgradeLevel | null>;

export function refinementStepFor(level: RefineLevel) {
  const to = nextRefinement[level];
  if (to === null) return undefined;
  return refinementSteps.find(({ id }) => id === refinementStageId(to));
}

export interface RefineTransaction {
  readonly type: "refine";
  readonly equipmentId: EquipmentInstanceId;
  readonly from: RefineLevel;
}

type InsertCard = {
  readonly type: "insert-card";
  readonly equipmentId: EquipmentInstanceId;
  readonly socketIndex: number;
  readonly cardId: Id<"card">;
};

type UnsocketCard = {
  readonly type: "unsocket-card";
  readonly equipmentId: EquipmentInstanceId;
  readonly socketIndex: number;
  readonly cardId: Id<"card">;
};

export const unsocketCardFee = 10;

export type TownTransaction =
  | InsertCard
  | UnsocketCard
  | { readonly type: "buy-red-potion"; readonly quantity: number }
  | { readonly type: "buy-equipment"; readonly kindId: Id<"equipment"> }
  | { readonly type: "sell-item"; readonly itemId: string | number; readonly quantity: number }
  | RefineTransaction;

export type TownTransactionOutcome =
  | { readonly type: "inserted-card" }
  | { readonly type: "unsocketed-card" }
  | { readonly type: "empty-socket" }
  | { readonly type: "changed-socket" }
  | { readonly type: "card-capacity" }
  | { readonly type: "missing-equipment" }
  | { readonly type: "missing-card" }
  | { readonly type: "incompatible-card" }
  | { readonly type: "missing-socket" }
  | { readonly type: "occupied-socket" }
  | { readonly type: "invalid-quantity" }
  | { readonly type: "bought-red-potion" }
  | { readonly type: "bought-equipment" }
  | { readonly type: "insufficient-money"; readonly missing: number | bigint }
  | { readonly type: "potion-capacity"; readonly maximum: number }
  | { readonly type: "equipment-capacity" }
  | { readonly type: "sold-material" }
  | { readonly type: "not-for-sale" }
  | { readonly type: "missing-material" }
  | { readonly type: "money-capacity"; readonly maximum: number }
  | { readonly type: "refined" | "refine-no-upgrade"; readonly refine: RefineLevel }
  | { readonly type: "refine-quote-changed" }
  | { readonly type: "refine-cap" }
  | { readonly type: "insufficient-ore"; readonly missing: number };

interface Settlement {
  readonly character: Character;
  readonly outcome: TownTransactionOutcome;
}

const maxShopMoney = BigInt(Number.MAX_SAFE_INTEGER);

export function shopTotal(unitPrice: number, quantity: number): bigint {
  return BigInt(unitPrice) * BigInt(quantity);
}

export function materialBuybackPrice(material: MaterialDefinition): number {
  return material.purchasePrice / 2;
}

function redPotionSpace(potions: number): number {
  return Number.MAX_SAFE_INTEGER - potions;
}

export function maxRedPotionPurchase(money: number, potions: number): number {
  return Math.min(Math.floor(money / redPotion.purchasePrice), redPotionSpace(potions));
}

export function settleTownTransaction(
  character: Character,
  transaction: TownTransaction,
  refineRng: Rng,
): Settlement {
  if (
    (transaction.type === "buy-red-potion" || transaction.type === "sell-item") &&
    (!Number.isSafeInteger(transaction.quantity) || transaction.quantity <= 0)
  ) {
    return { character, outcome: { type: "invalid-quantity" } };
  }

  switch (transaction.type) {
    case "insert-card":
      return insertCard(character, transaction);
    case "unsocket-card":
      return unsocketCard(character, transaction);
    case "buy-equipment": {
      const kind = equipmentShopCatalog.find(({ id }) => id === transaction.kindId);
      if (!kind) return { character, outcome: { type: "not-for-sale" } };
      const missing = kind.purchasePrice - character.money;
      if (missing > 0) return { character, outcome: { type: "insufficient-money", missing } };
      const equipped = gainEquipment(character, kind);
      return equipped === character
        ? { character, outcome: { type: "equipment-capacity" } }
        : {
            character: { ...equipped, money: character.money - kind.purchasePrice },
            outcome: { type: "bought-equipment" },
          };
    }
    case "buy-red-potion": {
      const { money, inventory } = character;
      const { quantity } = transaction;
      const potions = countPotion(inventory);
      const space = redPotionSpace(potions);
      const cost = shopTotal(redPotion.purchasePrice, quantity);
      const missing = cost - BigInt(money);
      // When both limits prevent buying one bottle, keep the original price hint.
      if (missing > 0n && (quantity === 1 || quantity <= space)) {
        return {
          character,
          outcome: {
            type: "insufficient-money",
            missing: missing <= maxShopMoney ? Number(missing) : missing,
          },
        };
      }
      if (quantity > space) {
        const maximum = maxRedPotionPurchase(money, potions);
        return { character, outcome: { type: "potion-capacity", maximum } };
      }
      const consumables = changeStackCount(inventory.consumables, redPotion.id, quantity);
      return {
        character: {
          ...character,
          money: money - Number(cost),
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
      const { quantity } = transaction;
      const held = inventory.materials[material.id] ?? 0;
      const balance = BigInt(character.money);
      const price = materialBuybackPrice(material);
      const money = balance + shopTotal(price, quantity);
      if (money > maxShopMoney) {
        const walletCapacity = Number((maxShopMoney - balance) / BigInt(price));
        const maximum = Math.min(held, walletCapacity);
        return { character, outcome: { type: "money-capacity", maximum } };
      }
      if (quantity > held) {
        return { character, outcome: { type: "missing-material" } };
      }
      const materials = changeStackCount(inventory.materials, material.id, -quantity);
      return {
        character: { ...character, money: Number(money), inventory: { ...inventory, materials } },
        outcome: { type: "sold-material" },
      };
    }
    case "refine": {
      const { inventory } = character;
      const item = inventory.equipment.find(({ id }) => id === transaction.equipmentId);
      if (!item || item.refine !== transaction.from) {
        return { character, outcome: { type: "refine-quote-changed" } };
      }
      const step = refinementStepFor(item.refine);
      if (!step) return { character, outcome: { type: "refine-cap" } };

      const missingMoney = step.money - character.money;
      if (missingMoney > 0) {
        return { character, outcome: { type: "insufficient-money", missing: missingMoney } };
      }
      const missingOre = step.ores - (inventory.materials[ore.id] ?? 0);
      if (missingOre > 0) {
        return { character, outcome: { type: "insufficient-ore", missing: missingOre } };
      }

      const upgraded = refineRng.next() < step.chance;
      const refine = upgraded ? step.to : item.refine;
      return {
        character: withCharacterStats({
          ...character,
          money: character.money - step.money,
          inventory: {
            ...inventory,
            materials: changeStackCount(inventory.materials, ore.id, -step.ores),
            equipment: upgraded
              ? inventory.equipment.map((instance) =>
                  instance.id === item.id ? { ...instance, refine } : instance,
                )
              : inventory.equipment,
          },
        }),
        outcome: { type: upgraded ? "refined" : "refine-no-upgrade", refine },
      };
    }
  }
}

function replaceSocket(
  inventory: Inventory,
  item: EquipmentInstance,
  socketIndex: number,
  cardId: Id<"card"> | null,
) {
  const sockets = item.sockets.map((current, index) => (index === socketIndex ? cardId : current));
  return inventory.equipment.map((entry) => (entry.id === item.id ? { ...entry, sockets } : entry));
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
  if (!cardFitsEquipment(card, equipment)) {
    return { character, outcome: { type: "incompatible-card" } };
  }
  const socket = item.sockets[socketIndex];
  if (socket === undefined) {
    return { character, outcome: { type: "missing-socket" } };
  }
  if (socket !== null) {
    return { character, outcome: { type: "occupied-socket" } };
  }

  return {
    character: withCharacterStats({
      ...character,
      inventory: {
        ...inventory,
        cards,
        equipment: replaceSocket(inventory, item, socketIndex, cardId),
      },
    }),
    outcome: { type: "inserted-card" },
  };
}

function unsocketCard(
  character: Character,
  { equipmentId, socketIndex, cardId }: UnsocketCard,
): Settlement {
  const { inventory } = character;
  const item = inventory.equipment.find(({ id }) => id === equipmentId);
  if (!item) {
    return { character, outcome: { type: "missing-equipment" } };
  }

  const socket = item.sockets[socketIndex];
  if (socket === undefined) {
    return { character, outcome: { type: "missing-socket" } };
  }

  if (socket === null) {
    return { character, outcome: { type: "empty-socket" } };
  }
  if (socket !== cardId) {
    return { character, outcome: { type: "changed-socket" } };
  }

  const missing = unsocketCardFee - character.money;
  if (missing > 0) {
    return { character, outcome: { type: "insufficient-money", missing } };
  }

  const cards = changeStackCount(inventory.cards, socket, 1);
  if (cards === inventory.cards) {
    return { character, outcome: { type: "card-capacity" } };
  }
  return {
    character: withCharacterStats({
      ...character,
      money: character.money - unsocketCardFee,
      inventory: {
        ...inventory,
        cards,
        equipment: replaceSocket(inventory, item, socketIndex, null),
      },
    }),
    outcome: { type: "unsocketed-card" },
  };
}
