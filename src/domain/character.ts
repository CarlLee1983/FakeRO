import {
  type CharacterProgression,
  createDefaultProgression,
  type IronGuardSkillId,
  ironGuardPrerequisiteLevel,
  ironGuardSkillMax,
  ironGuardSkills,
  type JobId,
  jobLevelCurve,
  type LevelCurve,
  noviceJobCurve,
  type Skills,
  spentJobSkillPoints,
} from "./character-progression";
import {
  changeStackCount,
  createEquipment,
  type EquipmentInstanceId,
  type EquipmentPosition,
  type Equipped,
  emptyEquipped,
  equipmentPositions,
  equipmentSlotKind,
  equipmentStats,
  type Inventory,
} from "./inventory";
import {
  cardCatalog,
  type DropItem,
  type EquipmentDefinition,
  equipmentCatalog,
  linenClothes,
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
  ironGuard,
  ironGuardStatBonus,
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
  type WeaponType,
} from "./stats";

export type { Skills } from "./character-progression";
export type { Stats } from "./stats";
export { remainingStatPoints } from "./stats";

export const characterAppearances = ["male", "female"] as const;
export type CharacterAppearance = (typeof characterAppearances)[number];
export const defaultCharacterAppearance: CharacterAppearance = "male";

export interface Character extends CharacterProgression {
  readonly appearance: CharacterAppearance;
  readonly baseLevel: number;
  readonly baseExperience: number;
  readonly jobLevel: number;
  readonly jobExperience: number;
  readonly stats: Stats;
  readonly maxHealth: number;
  readonly maxSp: number;
  readonly attack: number;
  readonly defense: number;
  readonly money: number;
  readonly inventory: Inventory;
  readonly equipped: Equipped;
  readonly nextEquipmentId: number;
}

export const basicSkill = {
  id: "basic" as Id<"skill">,
  maxLevel: 9,
  sittingLevel: 3,
} as const;

export function remainingSkillPoints(
  jobLevel: number,
  skills: Skills,
  job: JobId = "novice",
): number {
  return jobLevel - 1 - spentJobSkillPoints(job, skills);
}

export function learnBasicSkill(character: Character, level: number): Character {
  if (
    character.job !== "novice" ||
    level !== character.skills.basic + 1 ||
    level > basicSkill.maxLevel ||
    remainingSkillPoints(character.jobLevel, character.skills) < 1
  ) {
    return character;
  }
  return { ...character, skills: { ...character.skills, basic: level } };
}

export function canLearnIronGuardSkill(character: Character, skill: IronGuardSkillId): boolean {
  const prerequisite = ironGuardSkills[skill];
  const { ironGuard } = character.skills;
  return (
    character.job === "iron-guard" &&
    (ironGuard[skill] ?? 0) < ironGuardSkillMax &&
    remainingSkillPoints(character.jobLevel, character.skills, character.job) > 0 &&
    (prerequisite === null || (ironGuard[prerequisite] ?? 0) >= ironGuardPrerequisiteLevel)
  );
}

export function learnIronGuardSkill(character: Character, skill: IronGuardSkillId): Character {
  if (!canLearnIronGuardSkill(character, skill)) return character;
  return withCharacterStats({
    ...character,
    skills: {
      ...character.skills,
      ironGuard: {
        ...character.skills.ironGuard,
        [skill]: (character.skills.ironGuard[skill] ?? 0) + 1,
      },
    },
  });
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
  job: noviceJobCurve,
} as const;

/** 由等級與素質計算衍生的基礎值（裝備加成前）。 */
export function characterStatsAt(baseLevel: number, stats: Stats, job = novice) {
  return {
    maxHealth: maxHp(job, baseLevel, stats.vit),
    maxSp: maxSp(job, baseLevel, stats.int),
    attack: statusAtk(stats.str, stats.dex, stats.luk),
    defense: softDef(stats.vit),
  };
}

type CharacterProgress = Omit<Character, "maxHealth" | "maxSp" | "attack" | "defense">;

export function withCharacterStats(character: CharacterProgress): Character {
  const bonus = characterEquipmentBonuses(character);
  const stats = effectiveCharacterStats(character);
  const derived = characterStatsAt(character.baseLevel, stats, jobData(character.job));
  let attack = derived.attack + weaponTrainingAttack(character);
  let defense = derived.defense + guardTrainingDefense(character);
  for (const { item, kind } of wornEquipment(character)) {
    const bonus = equipmentStats(item, kind);
    attack += bonus.attack;
    defense += bonus.defense;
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

type Loadout = Pick<Character, "equipped" | "inventory">;
type EquipmentWearer = Pick<Character, "baseLevel" | "job" | "equipped" | "inventory">;

function ownedEquipment(inventory: Inventory, equipmentId: EquipmentInstanceId | null) {
  if (equipmentId === null) return undefined;
  const item = inventory.equipment.find(({ id }) => id === equipmentId);
  const kind = equipmentCatalog.find(({ id }) => id === item?.kindId);
  return item && kind ? { item, kind } : undefined;
}

function wornEquipment(character: Loadout) {
  return equipmentPositions.flatMap((position) => {
    const entry = ownedEquipment(character.inventory, character.equipped[position]);
    return entry ? [entry] : [];
  });
}

export function equippedWeapon(character: Loadout) {
  const entry = ownedEquipment(character.inventory, character.equipped.weapon);
  return entry?.kind.slot === "weapon" ? { item: entry.item, kind: entry.kind } : undefined;
}

export function weaponTrainingAttack(
  character: Pick<Character, "job" | "skills" | "inventory" | "equipped">,
): number {
  const weapon = equippedWeapon(character);
  return character.job === "iron-guard" &&
    weapon &&
    canUseEquipmentForJob(character.job, weapon.kind)
    ? (character.skills.ironGuard["weapon-training"] ?? 0)
    : 0;
}

function guardTrainingDefense(character: Pick<Character, "job" | "skills">): number {
  return character.job === "iron-guard" ? (character.skills.ironGuard["guard-training"] ?? 0) : 0;
}

function jobData(job: JobId) {
  return job === "iron-guard" ? ironGuard : novice;
}

export function effectiveCharacterStats(
  character: Pick<Character, "job" | "jobLevel" | "stats" | "inventory" | "equipped">,
): Stats {
  const { job, jobLevel } = character;
  const equipment = characterEquipmentBonuses(character);
  const bonus = (key: keyof Stats) =>
    job === "iron-guard" ? ironGuardStatBonus(key, jobLevel) : 0;
  return {
    str: character.stats.str + bonus("str"),
    agi: character.stats.agi + bonus("agi") + equipment.agi,
    vit: character.stats.vit + bonus("vit") + equipment.vit,
    int: character.stats.int + bonus("int"),
    dex: character.stats.dex + bonus("dex"),
    luk: character.stats.luk + bonus("luk"),
  };
}

export function characterAttackIntervalMs(character: Character): number {
  const { agi, dex } = effectiveCharacterStats(character);
  return attackIntervalMs(
    jobData(character.job),
    equippedWeapon(character)?.kind.weaponType ?? "none",
    agi,
    dex,
  );
}

/** 角色視窗顯示的衍生值，把裝備加成和素質一併納入。 */
export function characterCombatStats(character: Character) {
  const { baseLevel, attack, defense } = character;
  const { dex, int, luk, vit, agi } = effectiveCharacterStats(character);
  const bonus = characterEquipmentBonuses(character);
  const weaponType = equippedWeapon(character)?.kind.weaponType ?? "none";
  const trainedSoftDef = softDef(vit) + guardTrainingDefense(character);
  return {
    attack,
    matk: matk(int),
    hit: hit(baseLevel, dex),
    flee: flee(baseLevel, agi) + bonus.flee,
    perfectDodge: perfectDodge(luk),
    hardDef: defense - trainedSoftDef,
    softDef: trainedSoftDef,
    softMdef: softMdef(int, vit),
    critRate: critRate(luk),
    aspd: aspd(jobData(character.job), weaponType, agi, dex),
  };
}

export function equippedCardEffects(character: Loadout, position: EquipmentPosition) {
  const entry = ownedEquipment(character.inventory, character.equipped[position]);
  if (entry?.kind.slot !== equipmentSlotKind(position)) return [];
  return entry.item.sockets.flatMap((cardId) => {
    const card = cardCatalog.find(({ id }) => id === cardId);
    return card?.slot === entry.kind.slot ? [card.effect] : [];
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

export function characterEquipmentBonuses(character: Loadout) {
  return wornEquipment(character).reduce(
    (bonus, { kind }) => ({
      agi: bonus.agi + (kind.bonuses?.agi ?? 0),
      vit: bonus.vit + (kind.bonuses?.vit ?? 0),
      maxHealth: bonus.maxHealth + (kind.bonuses?.maxHealth ?? 0),
      flee: bonus.flee + (kind.bonuses?.flee ?? 0),
    }),
    { ...characterCardBonuses(character), agi: 0, flee: 0 },
  );
}

export function effectiveVitality(
  character: Pick<Character, "job" | "jobLevel" | "stats" | "inventory" | "equipped">,
): number {
  return effectiveCharacterStats(character).vit;
}

export type EquipmentAction = "equip" | "unequip";

const twoHandedWeapons: readonly WeaponType[] = ["two-hand-sword", "spear", "axe", "bow"];

function canUseEquipmentForJob(job: JobId, kind: EquipmentDefinition): boolean {
  return (
    kind.allowedJobs.includes(job) &&
    (kind.slot !== "weapon" || jobData(job).attackMotionMs[kind.weaponType] !== undefined)
  );
}

function equipmentRestriction(character: EquipmentWearer, kind: EquipmentDefinition) {
  if (!canUseEquipmentForJob(character.job, kind)) return "job-restricted";
  if (character.baseLevel < kind.requiredBaseLevel) return "base-restricted";
  if (
    kind.slot === "weapon" &&
    twoHandedWeapons.includes(kind.weaponType) &&
    character.equipped.shield !== null
  )
    return "remove-shield";
  if (kind.slot === "shield") {
    const weapon = equippedWeapon(character);
    if (weapon && twoHandedWeapons.includes(weapon.kind.weaponType)) return "remove-weapon";
  }
}

export function validateEquipmentLoadout(character: EquipmentWearer): boolean {
  const worn = new Set<EquipmentInstanceId>();
  for (const position of equipmentPositions) {
    const id = character.equipped[position];
    if (id === null) continue;
    const entry = ownedEquipment(character.inventory, id);
    if (
      worn.has(id) ||
      !entry ||
      entry.kind.slot !== equipmentSlotKind(position) ||
      equipmentRestriction(character, entry.kind)
    )
      return false;
    worn.add(id);
  }
  return true;
}

export function refreshJobEquipment(character: Character): Character {
  let equipped = character.equipped;
  for (const position of equipmentPositions) {
    const entry = ownedEquipment(character.inventory, equipped[position]);
    if (entry && !canUseEquipmentForJob(character.job, entry.kind)) {
      equipped = { ...equipped, [position]: null };
    }
  }
  return withCharacterStats({ ...character, equipped });
}

export function equipmentChange(
  character: EquipmentWearer,
  equipmentId: EquipmentInstanceId,
  action: EquipmentAction,
  requestedPosition?: EquipmentPosition,
) {
  const entry = ownedEquipment(character.inventory, equipmentId);
  if (!entry) return { reason: "missing-equipment" } as const;

  const { equipped } = character;
  const { kind } = entry;
  const worn = equipmentPositions.find((position) => equipped[position] === equipmentId);
  const position =
    requestedPosition ??
    worn ??
    (kind.slot === "accessory"
      ? equipped.accessory1 === null
        ? "accessory1"
        : "accessory2"
      : kind.slot);
  if (equipmentSlotKind(position) !== kind.slot) return { reason: "wrong-position" } as const;
  if (action === "unequip") {
    return worn === position ? { position } : ({ reason: "not-equipped" } as const);
  }
  if (worn) return { reason: "already-equipped" } as const;
  const reason = equipmentRestriction(character, kind);
  return reason ? { reason } : { position };
}

export function changeEquipment(
  character: Character,
  equipmentId: EquipmentInstanceId,
  action: EquipmentAction,
  position?: EquipmentPosition,
): Character {
  const change = equipmentChange(character, equipmentId, action, position);
  if (!change.position) return character;

  return withCharacterStats({
    ...character,
    equipped: { ...character.equipped, [change.position]: action === "equip" ? equipmentId : null },
  });
}

export const startingEquipment = oldBlade;

export function createCharacter(appearance = defaultCharacterAppearance): Character {
  return withCharacterStats({
    ...createDefaultProgression(),
    appearance,
    baseLevel: 1,
    baseExperience: 0,
    jobLevel: 1,
    jobExperience: 0,
    stats: defaultStats,
    money: 0,
    inventory: {
      materials: {},
      consumables: { [redPotion.id]: redPotion.initialCount },
      cards: {},
      equipment: [createEquipment(1, startingEquipment), createEquipment(2, linenClothes)],
    },
    equipped: { ...emptyEquipped, weapon: 1, armor: 2 },
    nextEquipmentId: 3,
  });
}

export function experienceRequired(curve: LevelCurve, level: number) {
  if (level >= curve.maxLevel) return 0;
  if (level >= curve.step.level) {
    const { step } = curve;
    const lateStep = curve.lateStep;
    const multiplier = lateStep && level >= lateStep.level ? lateStep.multiplier : 1;
    return Math.round(step.experience * step.multiplier ** (level - step.level) * multiplier);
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
    jobLevelCurve(character.job),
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
