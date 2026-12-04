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
import {
  aspd,
  attackIntervalMs,
  critRate,
  flee,
  hit,
  matk,
  maxHp,
  maxSp,
  novice,
  perfectDodge,
  remainingStatPoints,
  type Stats,
  softDef,
  softMdef,
  statCap,
  statKeys,
  statusAtk,
} from "./stats";

export type { Stats } from "./stats";
export { remainingStatPoints } from "./stats";

export interface Character {
  readonly baseLevel: number;
  readonly baseExperience: number;
  readonly jobLevel: number;
  readonly jobExperience: number;
  readonly stats: Stats;
  readonly skills: Skills;
  readonly maxHealth: number;
  readonly maxSp: number;
  readonly attack: number;
  readonly defense: number;
  readonly money: number;
  readonly inventory: Inventory;
  readonly equipped: Equipped;
  readonly nextEquipmentId: number;
}

export interface Skills {
  readonly basic: number;
}

export const basicSkill = {
  id: "basic" as Id<"skill">,
  maxLevel: 9,
  sittingLevel: 3,
} as const;

export function remainingSkillPoints(jobLevel: number, skills: Skills): number {
  return jobLevel - 1 - skills.basic;
}

export function learnBasicSkill(character: Character, level: number): Character {
  if (
    level !== character.skills.basic + 1 ||
    level > basicSkill.maxLevel ||
    remainingSkillPoints(character.jobLevel, character.skills) < 1
  ) {
    return character;
  }
  return { ...character, skills: { basic: level } };
}

export function canSit({ skills }: Character): boolean {
  return skills.basic >= basicSkill.sittingLevel;
}

/** 新角色所有素質的初始值。 */
const defaultStats: Stats = {
  str: 1,
  agi: 1,
  vit: 1,
  int: 1,
  dex: 1,
  luk: 1,
};

export const levelCurves = {
  base: {
    id: "base" as Id<"level-curve">,
    experiencePerLevel: 30,
    maxLevel: 50,
    step: { level: 5, experience: 480, multiplier: 1.15 },
  },
  job: {
    id: "job" as Id<"level-curve">,
    experiencePerLevel: 20,
    maxLevel: 10,
    step: { level: 4, experience: 90, multiplier: 1.5 },
  },
} as const;

/** 由等級與素質計算衍生的基礎值（裝備加成前）。 */
export function characterStatsAt(baseLevel: number, stats: Stats) {
  return {
    maxHealth: maxHp(novice, baseLevel, stats.vit),
    maxSp: maxSp(novice, baseLevel, stats.int),
    attack: statusAtk(stats.str, stats.dex, stats.luk),
    defense: softDef(stats.vit),
  };
}

type CharacterProgress = Omit<Character, "maxHealth" | "maxSp" | "attack" | "defense">;

export function withCharacterStats(character: CharacterProgress): Character {
  const bonus = characterCardBonuses(character);
  const stats = { ...character.stats, vit: effectiveVitality(character, bonus.vit) };
  const derived = characterStatsAt(character.baseLevel, stats);
  let { attack, defense } = derived;
  for (const id of [character.equipped.weapon, character.equipped.armor]) {
    const item = character.inventory.equipment.find((instance) => instance.id === id);
    const kind = equipmentCatalog.find((definition) => definition.id === item?.kindId);
    if (item && kind) {
      const bonus = equipmentStats(item, kind);
      attack += bonus.attack;
      defense += bonus.defense;
    }
  }
  return {
    ...character,
    maxHealth: derived.maxHealth + bonus.maxHealth,
    maxSp: derived.maxSp,
    attack,
    defense,
  };
}

/** 確認整份預覽，重驗成本與上限後才更新角色。 */
export function allocateStats(character: Character, stats: Stats): Character {
  if (
    !statKeys.some((key) => stats[key] > character.stats[key]) ||
    statKeys.some(
      (key) =>
        !Number.isInteger(stats[key]) || stats[key] < character.stats[key] || stats[key] > statCap,
    ) ||
    remainingStatPoints(character.baseLevel, stats) < 0
  ) {
    return character;
  }
  return withCharacterStats({ ...character, stats: { ...stats } });
}

export function equippedWeapon({ equipped, inventory }: Pick<Character, "equipped" | "inventory">) {
  const item = inventory.equipment.find(({ id }) => id === equipped.weapon);
  const kind = equipmentCatalog.find(({ id }) => id === item?.kindId);
  return item && kind?.slot === "weapon" ? { item, kind } : undefined;
}

export function characterAttackIntervalMs(character: Character): number {
  const { agi, dex } = character.stats;
  return attackIntervalMs(novice, equippedWeapon(character)?.kind.weaponType ?? "none", agi, dex);
}

/** 角色視窗顯示的衍生值，把裝備加成和素質一併納入。 */
export function characterCombatStats(character: Character) {
  const { baseLevel, stats, attack, defense } = character;
  const { agi, dex, int, luk } = stats;
  const vit = effectiveVitality(character);
  const weaponType = equippedWeapon(character)?.kind.weaponType ?? "none";
  return {
    attack,
    matk: matk(int),
    hit: hit(baseLevel, dex),
    flee: flee(baseLevel, agi),
    perfectDodge: perfectDodge(luk),
    hardDef: defense - softDef(vit),
    softDef: softDef(vit),
    softMdef: softMdef(int, vit),
    critRate: critRate(luk),
    aspd: aspd(novice, weaponType, agi, dex),
  };
}

export function equippedCardEffects(
  character: Pick<Character, "inventory" | "equipped">,
  slot: EquipmentSlot,
) {
  const equippedId = character.equipped[slot];
  const item = character.inventory.equipment.find(({ id }) => id === equippedId);
  return (item?.sockets ?? []).flatMap((cardId) => {
    const card = cardCatalog.find(({ id }) => id === cardId);
    return card?.slot === slot ? [card.effect] : [];
  });
}

export function characterCardBonuses(character: Pick<Character, "inventory" | "equipped">) {
  return equippedCardEffects(character, "armor").reduce(
    (bonus, effect) =>
      effect.type === "vitality"
        ? { vit: bonus.vit + effect.vit, maxHealth: bonus.maxHealth + effect.maxHealth }
        : bonus,
    { vit: 0, maxHealth: 0 },
  );
}

export function effectiveVitality(
  character: Pick<Character, "stats" | "inventory" | "equipped">,
  bonus = characterCardBonuses(character).vit,
): number {
  return character.stats.vit + bonus;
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
    stats: defaultStats,
    skills: { basic: 0 },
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
  if (level >= curve.maxLevel) return 0;
  if (level >= curve.step.level) {
    const { step } = curve;
    return Math.round(step.experience * step.multiplier ** (level - step.level));
  }
  return level * curve.experiencePerLevel;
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

/** 以素質與等級推導，不存入存檔的衍生值（城鎮視窗用）。 */
export function derivedStats(character: Character) {
  const { baseLevel, stats } = character;
  return remainingStatPoints(baseLevel, stats);
}
