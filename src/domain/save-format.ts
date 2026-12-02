import { type Character, experienceRequired, levelCurves, withCharacterStats } from "./character";

export const saveVersion = 2;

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
  readonly schemaVersion: typeof saveVersion;
}

export function saveCharacter(character: Character): CharacterSaveV2 {
  const {
    baseLevel,
    baseExperience,
    jobLevel,
    jobExperience,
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
    money,
    inventory,
    equipped,
    nextEquipmentId,
  };
}

export function restoreCharacter(save: CharacterSaveV2): Character {
  const { schemaVersion: _, ...progress } = save;
  return withCharacterStats(progress);
}

export function hasValidSavedExperience(save: CharacterSaveV2): boolean {
  return (
    save.baseExperience < (experienceRequired(levelCurves.base, save.baseLevel) || 1) &&
    save.jobExperience < (experienceRequired(levelCurves.job, save.jobLevel) || 1)
  );
}
