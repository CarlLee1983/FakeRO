import {
  type Character,
  experienceRequired,
  levelCurves,
  remainingStatPoints,
  withCharacterStats,
} from "./character";
import type { Stats } from "./stats";

export { remainingStatPoints };

/** 目前使用的存檔版本。 */
export const saveVersion = 3;

/** v2 存檔（已棄用，讀到後進入「舊版存檔」復原畫面）。 */
export interface CharacterSaveV2
  extends Pick<
    Character,
    | "baseLevel"
    | "baseExperience"
    | "jobLevel"
    | "jobExperience"
    | "money"
    | "inventory"
    | "equipped"
    | "nextEquipmentId"
  > {
  readonly schemaVersion: 2;
}

/** v3 存檔：在 v2 基礎上新增六維素質；剩餘素質點讀檔時由等級與已花點數推導。 */
export interface CharacterSaveV3
  extends Pick<
    Character,
    | "baseLevel"
    | "baseExperience"
    | "jobLevel"
    | "jobExperience"
    | "stats"
    | "money"
    | "inventory"
    | "equipped"
    | "nextEquipmentId"
  > {
  readonly schemaVersion: typeof saveVersion;
}

export function saveCharacter(character: Character): CharacterSaveV3 {
  const {
    baseLevel,
    baseExperience,
    jobLevel,
    jobExperience,
    stats,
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
    stats,
    money,
    inventory,
    equipped,
    nextEquipmentId,
  };
}

export function restoreCharacter(save: CharacterSaveV3): Character {
  const { schemaVersion: _, ...progress } = save;
  return withCharacterStats(progress);
}

export function hasValidSavedExperience(save: CharacterSaveV3): boolean {
  return (
    save.baseExperience < (experienceRequired(levelCurves.base, save.baseLevel) || 1) &&
    save.jobExperience < (experienceRequired(levelCurves.job, save.jobLevel) || 1)
  );
}

/** 便於測試時直接使用 Stats 型別，不需再 import stats.ts。 */
export type { Stats };
