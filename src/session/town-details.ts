import {
  type Character,
  changeEquipment,
  characterCardBonuses,
  type EquipmentAction,
  experienceRequired,
  levelCurves,
  remainingStatPoints,
} from "../domain/character";
import {
  countPotion,
  type EquipmentInstanceId,
  equipmentStats,
  type StackCounts,
} from "../domain/inventory";
import {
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
  critRate,
  flee,
  hit,
  matk,
  perfectDodge,
  softDef,
  statPointCost,
  statusAtk,
} from "../domain/stats";
import {
  materialBuybackPrice,
  maxRedPotionPurchase,
  refinementStepFor,
  shopTotal,
  unsocketCardFee,
} from "../domain/town-transaction";

import { cardDetails } from "./card-details";
import { codexDetails } from "./codex";

const equipmentSlotNames = { weapon: "武器", armor: "防具" } as const;

function socketDetails(
  cardId: Id<"card"> | null,
  equipment: EquipmentDefinition,
  ownedCards: StackCounts<"card">,
) {
  const inserted = cardCatalog.find(({ id }) => id === cardId);
  return {
    card: inserted ? cardDetails(inserted) : null,
    options: cardCatalog.flatMap((card) => {
      const fits = cardFitsEquipment(card, equipment);
      const owned = Boolean(ownedCards[card.id]);
      if (!owned && !fits) return [];
      const slotName = equipmentSlotNames[card.slot];
      let reason: string | undefined;
      if (!fits) reason = `${card.name}只能插在${slotName}上。`;
      else if (inserted) {
        reason = `這個洞已有${inserted.name}。拔卡需 ${unsocketCardFee} 金，或改插另一件有空洞的${slotName}。`;
      } else if (!owned) reason = `背包沒有${card.name}。`;
      return [{ ...cardDetails(card), reason }];
    }),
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
  const { baseLevel, stats } = character;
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
    /** 六維素質（唯讀顯示）。 */
    statPanel: {
      stats: { ...stats, vit: stats.vit + characterCardBonuses(character).vit },
      remainingPoints: remainingStatPoints(baseLevel, stats),
      nextCost: {
        str: statPointCost(stats.str),
        agi: statPointCost(stats.agi),
        vit: statPointCost(stats.vit),
        int: statPointCost(stats.int),
        dex: statPointCost(stats.dex),
        luk: statPointCost(stats.luk),
      },
      /** 衍生數值。 */
      derived: {
        hit: hit(baseLevel, stats.dex),
        flee: flee(baseLevel, stats.agi),
        statusAtk: statusAtk(stats.str, stats.dex, stats.luk),
        matk: matk(stats.int),
        softDef: softDef(stats.vit + characterCardBonuses(character).vit),
        critRate: critRate(stats.luk),
        perfectDodge: perfectDodge(stats.luk),
        maxHp: character.maxHealth,
        maxSp: character.maxSp,
      },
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
    materials: materialCatalog.map((material) => {
      const { id, name } = material;
      const salePrice = materialBuybackPrice(material);
      return {
        id,
        name,
        salePrice,
        count: character.inventory.materials[id] ?? 0,
        totalFor: (quantity: number) => shopTotal(salePrice, quantity),
      };
    }),
  };
}

export type TownDetails = ReturnType<typeof townDetails>;
