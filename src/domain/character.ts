import {
  changeStackCount,
  createEquipment,
  type EquipmentInstanceId,
  type Equipped,
  equipmentStats,
  type Inventory,
} from "./inventory";
import {
  cardCatalog,
  type DropItem,
  type EquipmentDefinition,
  type EquipmentSlot,
  equipmentCatalog,
  oldBlade,
  redPotion,
} from "./items";
import type { Id } from "./meadow";

export interface Character {
  readonly baseLevel: number;
  readonly baseExperience: number;
  readonly jobLevel: number;
  readonly jobExperience: number;
  readonly maxHealth: number;
  readonly attack: number;
  readonly defense: number;
  readonly money: number;
  readonly inventory: Inventory;
  readonly equipped: Equipped;
  readonly nextEquipmentId: number;
}

const characterRules = {
  id: "starting-character" as Id<"character-rules">,
  initialMaxHealth: 100,
  initialAttack: 6,
  initialDefense: 2,
} as const;

export const levelCurves = {
  base: {
    id: "base" as Id<"level-curve">,
    experiencePerLevel: 30,
    maxLevel: 15,
    healthPerLevel: 8,
    attackPerLevel: 1,
  },
  job: { id: "job" as Id<"level-curve">, experiencePerLevel: 20, maxLevel: 5 },
} as const;

export function characterStatsAt(baseLevel: number) {
  const gainedBaseLevels = baseLevel - 1;
  return {
    maxHealth: characterRules.initialMaxHealth + gainedBaseLevels * levelCurves.base.healthPerLevel,
    attack: characterRules.initialAttack + gainedBaseLevels * levelCurves.base.attackPerLevel,
    defense: characterRules.initialDefense,
  };
}

type CharacterProgress = Omit<Character, "maxHealth" | "attack" | "defense">;

export function withCharacterStats(character: CharacterProgress): Character {
  const stats = characterStatsAt(character.baseLevel);
  for (const id of [character.equipped.weapon, character.equipped.armor]) {
    const item = character.inventory.equipment.find((instance) => instance.id === id);
    const kind = equipmentCatalog.find((definition) => definition.id === item?.kindId);
    if (item && kind) {
      const bonus = equipmentStats(item, kind);
      stats.attack += bonus.attack;
      stats.defense += bonus.defense;
    }
  }
  return { ...character, ...stats };
}

export function equippedCardEffects(
  character: Pick<Character, "inventory" | "equipped">,
  slot: EquipmentSlot,
) {
  const equippedId = character.equipped[slot];
  const item = character.inventory.equipment.find(({ id }) => id === equippedId);
  return (item?.sockets ?? []).flatMap((cardId) => {
    const card = cardCatalog.find(({ id }) => id === cardId);
    return card ? [card.effect] : [];
  });
}

export type EquipmentAction = "equip" | "unequip";

export function changeEquipment(
  character: Character,
  equipmentId: EquipmentInstanceId,
  action: EquipmentAction,
): Character {
  const item = character.inventory.equipment.find(({ id }) => id === equipmentId);
  const kind = equipmentCatalog.find(({ id }) => id === item?.kindId);
  if (!kind) return character;

  const worn = character.equipped[kind.slot] === equipmentId;
  if (worn === (action === "equip")) return character;

  return withCharacterStats({
    ...character,
    equipped: { ...character.equipped, [kind.slot]: action === "equip" ? equipmentId : null },
  });
}

export const startingEquipment = oldBlade;

export function createCharacter(): Character {
  return withCharacterStats({
    baseLevel: 1,
    baseExperience: 0,
    jobLevel: 1,
    jobExperience: 0,
    money: 0,
    inventory: {
      materials: {},
      consumables: { [redPotion.id]: redPotion.initialCount },
      cards: {},
      equipment: [createEquipment(1, startingEquipment)],
    },
    equipped: { weapon: 1, armor: null },
    nextEquipmentId: 2,
  });
}

type LevelCurve = (typeof levelCurves)[keyof typeof levelCurves];

export function experienceRequired(curve: LevelCurve, level: number) {
  return level >= curve.maxLevel ? 0 : level * curve.experiencePerLevel;
}

function gainExperience(curve: LevelCurve, level: number, experience: number) {
  let required = experienceRequired(curve, level);
  while (required > 0 && experience >= required) {
    experience -= required;
    level += 1;
    required = experienceRequired(curve, level);
  }

  return { level, experience: required === 0 ? 0 : experience };
}

export function gainHuntReward(
  character: Character,
  reward: {
    readonly baseExperience: number;
    readonly jobExperience: number;
    readonly money: number;
  },
): Character {
  const base = gainExperience(
    levelCurves.base,
    character.baseLevel,
    character.baseExperience + reward.baseExperience,
  );
  const job = gainExperience(
    levelCurves.job,
    character.jobLevel,
    character.jobExperience + reward.jobExperience,
  );
  return withCharacterStats({
    ...character,
    baseLevel: base.level,
    baseExperience: base.experience,
    jobLevel: job.level,
    jobExperience: job.experience,
    money: Math.min(Number.MAX_SAFE_INTEGER, character.money + reward.money),
  });
}

export function gainLoot(character: Character, item: DropItem): Character {
  const { inventory } = character;
  switch (item.category) {
    case "material": {
      const materials = changeStackCount(inventory.materials, item.id, 1);
      return materials === inventory.materials
        ? character
        : { ...character, inventory: { ...inventory, materials } };
    }
    case "consumable": {
      const consumables = changeStackCount(inventory.consumables, item.id, 1);
      return consumables === inventory.consumables
        ? character
        : { ...character, inventory: { ...inventory, consumables } };
    }
    case "card": {
      const cards = changeStackCount(inventory.cards, item.id, 1);
      return cards === inventory.cards
        ? character
        : { ...character, inventory: { ...inventory, cards } };
    }
    case "equipment": {
      const kind = equipmentCatalog.find(({ id }) => id === item.id);
      return kind ? gainEquipment(character, kind) : character;
    }
  }
}

export function useRedPotion(character: Character): Character {
  const consumables = changeStackCount(character.inventory.consumables, redPotion.id, -1);
  return consumables === character.inventory.consumables
    ? character
    : { ...character, inventory: { ...character.inventory, consumables } };
}

export function gainEquipment(character: Character, kind: EquipmentDefinition): Character {
  const id = character.nextEquipmentId;
  if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(id + 1)) {
    return character;
  }
  return {
    ...character,
    inventory: {
      ...character.inventory,
      equipment: [...character.inventory.equipment, createEquipment(id, kind)],
    },
    nextEquipmentId: id + 1,
  };
}
