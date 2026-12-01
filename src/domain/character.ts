export interface Character {
  readonly baseLevel: number;
  readonly baseExperience: number;
  readonly jobLevel: number;
  readonly jobExperience: number;
  readonly maxHealth: number;
  readonly attack: number;
  readonly defense: number;
  readonly money: number;
  readonly potions: number;
}

export const characterRules = {
  initialMaxHealth: 100,
  initialAttack: 10,
  initialDefense: 2,
  initialPotions: 3,
  base: { experiencePerLevel: 30, maxLevel: 15 },
  job: { experiencePerLevel: 20, maxLevel: 5 },
} as const;

export function createCharacter(): Character {
  return {
    baseLevel: 1,
    baseExperience: 0,
    jobLevel: 1,
    jobExperience: 0,
    maxHealth: characterRules.initialMaxHealth,
    attack: characterRules.initialAttack,
    defense: characterRules.initialDefense,
    money: 0,
    potions: characterRules.initialPotions,
  };
}

export function experienceRequired(
  track: keyof Pick<typeof characterRules, "base" | "job">,
  level: number,
) {
  return level >= characterRules[track].maxLevel
    ? 0
    : level * characterRules[track].experiencePerLevel;
}
