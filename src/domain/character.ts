import type { Id } from "./meadow";
import { redPotion } from "./potion";

export type MaterialCounts = Readonly<Partial<Record<Id<"material">, number>>>;

export interface Character {
  readonly baseLevel: number;
  readonly baseExperience: number;
  readonly jobLevel: number;
  readonly jobExperience: number;
  readonly maxHealth: number;
  readonly attack: number;
  readonly defense: number;
  readonly money: number;
  readonly materials: MaterialCounts;
  readonly potions: number;
}

const characterRules = {
  id: "starting-character" as Id<"character-rules">,
  initialMaxHealth: 100,
  initialAttack: 10,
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

export function createCharacter(): Character {
  return {
    baseLevel: 1,
    baseExperience: 0,
    jobLevel: 1,
    jobExperience: 0,
    ...characterStatsAt(1),
    money: 0,
    materials: {},
    potions: redPotion.initialCount,
  };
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
  const stats = characterStatsAt(base.level);
  const previousStats = characterStatsAt(character.baseLevel);

  return {
    ...character,
    baseLevel: base.level,
    baseExperience: base.experience,
    jobLevel: job.level,
    jobExperience: job.experience,
    maxHealth: character.maxHealth + stats.maxHealth - previousStats.maxHealth,
    attack: character.attack + stats.attack - previousStats.attack,
    money: character.money + reward.money,
  };
}

export function gainMaterial(character: Character, material: Id<"material">): Character {
  return {
    ...character,
    materials: { ...character.materials, [material]: (character.materials[material] ?? 0) + 1 },
  };
}
