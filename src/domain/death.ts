import { type Character, experienceRequired, levelCurves } from "./character";
import { type JobData, maxSp, novice } from "./stats";

export interface ExperienceLoss {
  readonly base: number;
  readonly job: number;
}

export interface ReviveVitals {
  readonly health: number;
  readonly sp: number;
}

// Provisional until first-job progression is calibrated in M7.
const deathExperienceRate = 0.05;

export function deathExperienceLoss(character: Character, jobId: string): ExperienceLoss {
  if (jobId === novice.id) return { base: 0, job: 0 };

  return {
    base: Math.min(
      character.baseExperience,
      Math.floor(experienceRequired(levelCurves.base, character.baseLevel) * deathExperienceRate),
    ),
    job: Math.min(
      character.jobExperience,
      Math.floor(experienceRequired(levelCurves.job, character.jobLevel) * deathExperienceRate),
    ),
  };
}

export function reviveAtSavePoint(
  { maxHealth, baseLevel, stats }: Character,
  job: JobData,
  remainingSp: number,
): ReviveVitals {
  return {
    health: job.id === novice.id ? Math.max(1, Math.floor(maxHealth / 2)) : 1,
    sp: Math.min(maxSp(job, baseLevel, stats.int), Math.max(1, Math.floor(remainingSp))),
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
