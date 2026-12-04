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

/** v3 存檔保存基礎素質與技能等級，剩餘點數由等級及已花點數推導。 */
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
  readonly skills?: Character["skills"];
}

export function saveCharacter(character: Character) {
  const {
    baseLevel,
    baseExperience,
    jobLevel,
    jobExperience,
    stats,
    skills,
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
    skills,
    money,
    inventory,
    equipped,
    nextEquipmentId,
  } satisfies CharacterSaveV3;
}

export function restoreCharacter(save: CharacterSaveV3): Character {
  const { schemaVersion: _, skills = { basic: 0 }, ...progress } = save;
  return withCharacterStats({ ...progress, skills });
}

export function hasValidSavedExperience(save: CharacterSaveV3): boolean {
  return (
    save.baseExperience < (experienceRequired(levelCurves.base, save.baseLevel) || 1) &&
    save.jobExperience < (experienceRequired(levelCurves.job, save.jobLevel) || 1)
  );
}

/** 便於測試時直接使用 Stats 型別，不需再 import stats.ts。 */
export type { Stats };
