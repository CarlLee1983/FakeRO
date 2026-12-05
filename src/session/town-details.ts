import {
  type Character,
  changeEquipment,
  characterCombatStats,
  characterEquipmentBonuses,
  type EquipmentAction,
  effectiveCharacterStats,
  equipmentChange,
  experienceRequired,
  levelCurves,
  remainingStatPoints,
} from "../domain/character";
import { type JobId, jobLevelCurve } from "../domain/character-progression";
import {
  countPotion,
  type EquipmentInstanceId,
  type EquipmentPosition,
  equipmentPositions,
  equipmentSlotKind,
  equipmentStats,
  type StackCounts,
} from "../domain/inventory";
import {
  cardCatalog,
  cardFitsEquipment,
  consumableCatalog,
  type EquipmentDefinition,
  type EquipmentSlot,
  equipmentCatalog,
  equipmentShopCatalog,
  materialCatalog,
  redPotion,
} from "../domain/items";
import type { Id } from "../domain/meadow";
import { statPointCost, statusAtk, type WeaponType } from "../domain/stats";
import {
  materialBuybackPrice,
  maxRedPotionPurchase,
  refinementStepFor,
  shopTotal,
  unsocketCardFee,
} from "../domain/town-transaction";

import { cardDetails } from "./card-details";
import { codexDetails } from "./codex";

const equipmentSlotNames = {
  weapon: "武器",
  head: "頭",
  armor: "身體",
  shield: "盾",
  garment: "披肩",
  shoes: "鞋",
  accessory: "飾品",
} as const satisfies Record<EquipmentSlot, string>;

const weaponTypeNames = {
  dagger: "短劍",
  "one-hand-sword": "單手劍",
  "two-hand-sword": "雙手劍",
  spear: "槍",
  axe: "斧",
  mace: "鈍器",
  staff: "杖",
  bow: "弓",
} as const satisfies Record<Exclude<WeaponType, "none">, string>;

export const jobNames = { novice: "初心者", "iron-guard": "鐵衛" } as const satisfies Record<
  JobId,
  string
>;

function positionName(position: EquipmentPosition) {
  if (position === "accessory1") return "飾品 1";
  if (position === "accessory2") return "飾品 2";
  return equipmentSlotNames[position];
}

function describeEquipment(kind: EquipmentDefinition) {
  return {
    name: kind.name,
    slotName: equipmentSlotNames[kind.slot],
    weaponTypeName: kind.slot === "weapon" ? weaponTypeNames[kind.weaponType] : undefined,
    requirements: `Base ${kind.requiredBaseLevel} · ${kind.allowedJobs.map((job) => jobNames[job]).join("、")}`,
  };
}

function describeEquipRestriction(
  reason: ReturnType<typeof equipmentChange>["reason"],
  kind: EquipmentDefinition,
) {
  switch (reason) {
    case "job-restricted":
      return "目前職業無法穿戴。";
    case "base-restricted":
      return `需要 Base ${kind.requiredBaseLevel}。`;
    case "remove-shield":
      return "請先卸下盾。";
    case "remove-weapon":
      return "請先卸下雙手武器。";
    case "wrong-position":
      return "裝備不適用此部位。";
    case "missing-equipment":
      return "背包沒有這件裝備。";
    case "already-equipped":
      return "這件裝備已穿戴。";
    case "not-equipped":
      return "這個部位沒有穿戴這件裝備。";
  }
}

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

export function equipmentDetails(character: Character) {
  const { inventory, equipped } = character;
  const equipment = inventory.equipment.flatMap((item) => {
    const kind = equipmentCatalog.find(({ id }) => id === item.kindId);
    if (!kind) return [];
    const wornPosition = equipmentPositions.find((position) => equipped[position] === item.id);
    return [
      {
        id: item.id,
        kindId: kind.id,
        slot: kind.slot,
        ...describeEquipment(kind),
        refine: item.refine,
        refinement: refinementStepFor(item.refine),
        ...equipmentStats(item, kind),
        worn: wornPosition !== undefined,
        wornPosition,
        equipOptions: equipmentPositions
          .filter((position) => equipmentSlotKind(position) === kind.slot)
          .map((position) => ({
            position,
            name: positionName(position),
            reason: describeEquipRestriction(
              equipmentChange(character, item.id, "equip", position).reason,
              kind,
            ),
          })),
        sockets: item.sockets.map((cardId) => socketDetails(cardId, kind, inventory.cards)),
      } as const,
    ];
  });
  return {
    previewEquipment(
      equipmentId: EquipmentInstanceId,
      action: EquipmentAction,
      position?: EquipmentPosition,
    ) {
      const after = changeEquipment(character, equipmentId, action, position);
      return {
        attack: { before: character.attack, after: after.attack },
        defense: { before: character.defense, after: after.defense },
      };
    },
    equipped,
    unsocketCardFee,
    equipment,
    positions: equipmentPositions.map((id) => ({
      id,
      name: positionName(id),
      item: equipment.find((item) => item.id === equipped[id]),
    })),
    materials: ownedStacks(materialCatalog, inventory.materials),
    consumables: ownedStacks(consumableCatalog, inventory.consumables),
    cards: ownedStacks(cardCatalog, inventory.cards),
  };
}

export function townDetails(character: Character) {
  const potions = countPotion(character.inventory);
  const { baseLevel, stats } = character;
  const combat = characterCombatStats(character);
  const effective = effectiveCharacterStats(character);
  const bonus = characterEquipmentBonuses(character);
  return {
    base: {
      level: character.baseLevel,
      amount: character.baseExperience,
      required: experienceRequired(levelCurves.base, character.baseLevel),
    },
    job: {
      level: character.jobLevel,
      amount: character.jobExperience,
      required: experienceRequired(jobLevelCurve(character.job), character.jobLevel),
    },
    /** 六維素質（唯讀顯示）。 */
    statPanel: {
      stats: { ...stats, vit: stats.vit + bonus.vit, agi: stats.agi + bonus.agi },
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
        hit: combat.hit,
        flee: combat.flee,
        statusAtk: statusAtk(effective.str, effective.dex, effective.luk),
        matk: combat.matk,
        softDef: combat.softDef,
        critRate: combat.critRate,
        perfectDodge: combat.perfectDodge,
        maxHp: character.maxHealth,
        maxSp: character.maxSp,
      },
    },
    maxHealth: character.maxHealth,
    attack: character.attack,
    defense: character.defense,
    money: character.money,
    potions,
    workbench: equipmentDetails(character),
    codex: codexDetails(character.inventory),
    redPotion: {
      name: redPotion.name,
      purchasePrice: redPotion.purchasePrice,
      purchaseMaximum: maxRedPotionPurchase(character.money, potions),
      totalFor: (quantity: number) => shopTotal(redPotion.purchasePrice, quantity),
    },
    shopEquipment: equipmentShopCatalog.map((kind) => ({
      ...describeEquipment(kind),
      id: kind.id,
      purchasePrice: kind.purchasePrice,
      attack: kind.attack,
      defense: kind.defense,
      bonuses: kind.bonuses,
    })),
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
