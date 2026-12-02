import { type Character, withCharacterStats } from "./character";
import type { Rng } from "./hunt";
import {
  changeStackCount,
  type EquipmentInstance,
  type EquipmentInstanceId,
  type Inventory,
  type RefineLevel,
} from "./inventory";
import {
  cardCatalog,
  cardFitsEquipment,
  equipmentCatalog,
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
  1: refinementStage(1, { ores: 1, money: 5, chance: 1 }),
  2: refinementStage(2, { ores: 2, money: 10, chance: 0.8 }),
  3: refinementStage(3, { ores: 3, money: 15, chance: 0.6 }),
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
  | { readonly type: "buy-red-potion" }
  | { readonly type: "sell-item"; readonly itemId: string | number }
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
  | { readonly type: "bought-red-potion" }
  | { readonly type: "insufficient-money"; readonly missing: number }
  | { readonly type: "potion-capacity" }
  | { readonly type: "sold-material" }
  | { readonly type: "not-for-sale" }
  | { readonly type: "missing-material" }
  | { readonly type: "money-capacity" }
  | { readonly type: "refined" | "refine-no-upgrade"; readonly refine: RefineLevel }
  | { readonly type: "refine-quote-changed" }
  | { readonly type: "refine-cap" }
  | { readonly type: "insufficient-ore"; readonly missing: number };

interface Settlement {
  readonly character: Character;
  readonly outcome: TownTransactionOutcome;
}

export function settleTownTransaction(
  character: Character,
  transaction: TownTransaction,
  refineRng: Rng,
): Settlement {
  switch (transaction.type) {
    case "insert-card":
      return insertCard(character, transaction);
    case "unsocket-card":
      return unsocketCard(character, transaction);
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
    character: {
      ...character,
      inventory: {
        ...inventory,
        cards,
        equipment: replaceSocket(inventory, item, socketIndex, cardId),
      },
    },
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
    character: {
      ...character,
      money: character.money - unsocketCardFee,
      inventory: {
        ...inventory,
        cards,
        equipment: replaceSocket(inventory, item, socketIndex, null),
      },
    },
    outcome: { type: "unsocketed-card" },
  };
}
