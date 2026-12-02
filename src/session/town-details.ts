import {
  type Character,
  changeEquipment,
  type EquipmentAction,
  experienceRequired,
  levelCurves,
} from "../domain/character";
import { minimumDamage } from "../domain/damage";
import { energyRules } from "../domain/hunt";
import {
  countPotion,
  type EquipmentInstanceId,
  equipmentStats,
  type StackCounts,
} from "../domain/inventory";
import {
  type CardDefinition,
  cardCatalog,
  cardFitsEquipment,
  consumableCatalog,
  type EquipmentDefinition,
  equipmentCatalog,
  materialCatalog,
  redPotion,
} from "../domain/items";
import type { Id } from "../domain/meadow";
import {
  maxRedPotionPurchase,
  refinementStepFor,
  shopTotal,
  unsocketCardFee,
} from "../domain/town-transaction";

import { codexDetails } from "./codex";

const equipmentSlotNames = { weapon: "武器", armor: "防具" } as const;

function socketDetails(
  cardId: Id<"card"> | null,
  equipment: EquipmentDefinition,
  ownedCards: StackCounts<"card">,
) {
  const inserted = cardCatalog.find(({ id }) => id === cardId);
  return {
    card: inserted ? socketedCardDetails(inserted) : null,
    options: cardCatalog.flatMap((card) => {
      const fits = cardFitsEquipment(card, equipment);
      const owned = Boolean(ownedCards[card.id]);
      if (!owned && !fits) return [];
      const issue = !fits ? "wrong-slot" : inserted ? "occupied" : !owned ? "missing" : undefined;
      return [{ id: card.id, name: card.name, slotName: equipmentSlotNames[card.slot], issue }];
    }),
  };
}

function socketedCardDetails({ id, name, effect }: CardDefinition) {
  return {
    id,
    name,
    effect:
      effect.type === "kill-energy"
        ? { ...effect, maximum: energyRules.maximum }
        : effect.type === "melee-damage"
          ? { ...effect, minimum: minimumDamage }
          : effect,
  };
}

function ownedStacks<Kind extends "material" | "consumable" | "card">(
  catalog: readonly { id: Id<Kind>; name: string }[],
  counts: StackCounts<Kind>,
) {
  return catalog.flatMap(({ id, name }) => {
    const count = counts[id];
    return count ? [{ id, name, count }] : [];
  });
}

function workbenchDetails(character: Character) {
  const { inventory, equipped } = character;
  return {
    previewEquipment(equipmentId: EquipmentInstanceId, action: EquipmentAction) {
      const after = changeEquipment(character, equipmentId, action);
      return {
        attack: { before: character.attack, after: after.attack },
        defense: { before: character.defense, after: after.defense },
      };
    },
    equipped,
    unsocketCardFee,
    equipment: inventory.equipment.flatMap((item) => {
      const kind = equipmentCatalog.find(({ id }) => id === item.kindId);
      if (!kind) return [];
      return [
        {
          id: item.id,
          kindId: kind.id,
          name: kind.name,
          slot: kind.slot,
          slotName: equipmentSlotNames[kind.slot],
          refine: item.refine,
          refinement: refinementStepFor(item.refine),
          ...equipmentStats(item, kind),
          worn: equipped[kind.slot] === item.id,
          sockets: item.sockets.map((cardId) => socketDetails(cardId, kind, inventory.cards)),
        } as const,
      ];
    }),
    materials: ownedStacks(materialCatalog, inventory.materials),
    consumables: ownedStacks(consumableCatalog, inventory.consumables),
    cards: ownedStacks(cardCatalog, inventory.cards),
  };
}

export function townDetails(character: Character) {
  const potions = countPotion(character.inventory);
  return {
    base: {
      level: character.baseLevel,
      amount: character.baseExperience,
      required: experienceRequired(levelCurves.base, character.baseLevel),
    },
    job: {
      level: character.jobLevel,
      amount: character.jobExperience,
      required: experienceRequired(levelCurves.job, character.jobLevel),
    },
    maxHealth: character.maxHealth,
    attack: character.attack,
    defense: character.defense,
    money: character.money,
    potions,
    workbench: workbenchDetails(character),
    codex: codexDetails(character.inventory),
    redPotion: {
      name: redPotion.name,
      purchasePrice: redPotion.purchasePrice,
      purchaseMaximum: maxRedPotionPurchase(character.money, potions),
      totalFor: (quantity: number) => shopTotal(redPotion.purchasePrice, quantity),
    },
    materials: materialCatalog.map(({ id, name, salePrice }) => ({
      id,
      name,
      salePrice,
      count: character.inventory.materials[id] ?? 0,
      totalFor: (quantity: number) => shopTotal(salePrice, quantity),
    })),
  };
}

export type TownDetails = ReturnType<typeof townDetails>;
