import { type Character, experienceRequired, levelCurves } from "./character";
import { jobLevelCurve } from "./character-progression";

export interface ExperienceLoss {
  readonly base: number;
  readonly job: number;
}

export interface DownedCharacter {
  readonly remainingSp: number;
  readonly experienceLoss: ExperienceLoss;
  readonly cause?: "iron-guard-trial";
}

export interface ReviveVitals {
  readonly health: number;
  readonly sp: number;
}

// The M7 mine route takes about two minutes to recover both losses at Base 9.
const deathExperiencePercent = 30;

export function deathExperienceLoss(
  character: Pick<Character, "job" | "baseLevel" | "baseExperience" | "jobLevel" | "jobExperience">,
): ExperienceLoss {
  if (character.job === "novice") return { base: 0, job: 0 };

  const baseRequired = experienceRequired(levelCurves.base, character.baseLevel);
  const jobRequired = experienceRequired(jobLevelCurve(character.job), character.jobLevel);
  return {
    base: Math.min(
      character.baseExperience,
      Math.floor((baseRequired * deathExperiencePercent) / 100),
    ),
    job: Math.min(
      character.jobExperience,
      Math.floor((jobRequired * deathExperiencePercent) / 100),
    ),
  };
}

export function reviveAtSavePoint(
  { job, maxHealth, maxSp }: Character,
  remainingSp: number,
): ReviveVitals {
  return {
    health: job === "novice" ? Math.max(1, Math.floor(maxHealth / 2)) : 1,
    sp: Math.min(maxSp, Math.max(1, Math.floor(remainingSp))),
  };
}

export function capReviveVitals(
  vitals: ReviveVitals,
  { maxHealth, maxSp }: Pick<Character, "maxHealth" | "maxSp">,
): ReviveVitals {
  const health = Math.min(vitals.health, maxHealth);
  const sp = Math.min(Math.max(1, vitals.sp), maxSp);
  return health === vitals.health && sp === vitals.sp ? vitals : { health, sp };
}
