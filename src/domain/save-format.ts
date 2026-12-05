import {
  type Character,
  experienceRequired,
  levelCurves,
  remainingStatPoints,
  withCharacterStats,
} from "./character";
import { jobLevelCurve } from "./character-progression";
import type { DownedCharacter } from "./death";
import type { Stats } from "./stats";

export { remainingStatPoints };

/** 目前使用的存檔版本。 */
export const saveVersion = 4;

/** v4 保存角色進度，衍生數值及戰況不入檔。 */
export interface CharacterSaveV4
  extends Pick<
    Character,
    | "baseLevel"
    | "baseExperience"
    | "jobLevel"
    | "jobExperience"
    | "job"
    | "stats"
    | "skills"
    | "quests"
    | "savePoint"
    | "hotbar"
    | "money"
    | "inventory"
    | "equipped"
    | "nextEquipmentId"
  > {
  readonly schemaVersion: typeof saveVersion;
  readonly downed?: DownedCharacter;
}

export function saveCharacter(character: Character, downed?: DownedCharacter | null) {
  const {
    baseLevel,
    baseExperience,
    jobLevel,
    jobExperience,
    job,
    stats,
    skills,
    quests,
    savePoint,
    hotbar,
    money,
    inventory,
    equipped,
    nextEquipmentId,
  } = character;
  return {
    schemaVersion: saveVersion,
    baseLevel,
    baseExperience,
    jobLevel,
    jobExperience,
    job,
    stats,
    skills,
    quests,
    savePoint,
    hotbar,
    money,
    inventory,
    equipped,
    nextEquipmentId,
    ...(downed ? { downed } : {}),
  } satisfies CharacterSaveV4;
}

export function restoreCharacter(save: CharacterSaveV4): Character {
  const { schemaVersion: _, downed: _downed, ...progress } = save;
  return withCharacterStats(progress);
}

export function hasValidSavedExperience(save: CharacterSaveV4): boolean {
  const jobCurve = jobLevelCurve(save.job);
  return (
    save.jobLevel <= jobCurve.maxLevel &&
    save.baseExperience < (experienceRequired(levelCurves.base, save.baseLevel) || 1) &&
    save.jobExperience < (experienceRequired(jobCurve, save.jobLevel) || 1)
  );
}

/** 便於測試時直接使用 Stats 型別，不需再 import stats.ts。 */
export type { Stats };
