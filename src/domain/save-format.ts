import { type Character, characterStatsAt, experienceRequired, levelCurves } from "./character";

export const saveVersion = 1;

export interface CharacterSaveV1
  extends Pick<
    Character,
    | "baseLevel"
    | "baseExperience"
    | "jobLevel"
    | "jobExperience"
    | "money"
    | "materials"
    | "potions"
  > {
  readonly schemaVersion: typeof saveVersion;
}

export function saveCharacter(character: Character): CharacterSaveV1 {
  const { baseLevel, baseExperience, jobLevel, jobExperience, money, materials, potions } =
    character;
  return {
    schemaVersion: saveVersion,
    baseLevel,
    baseExperience,
    jobLevel,
    jobExperience,
    money,
    materials,
    potions,
  };
}

export function restoreCharacter(save: CharacterSaveV1): Character {
  const { schemaVersion: _, ...progress } = save;
  return { ...progress, ...characterStatsAt(progress.baseLevel) };
}

export function hasValidSavedExperience(save: CharacterSaveV1): boolean {
  return (
    save.baseExperience < (experienceRequired(levelCurves.base, save.baseLevel) || 1) &&
    save.jobExperience < (experienceRequired(levelCurves.job, save.jobLevel) || 1)
  );
}
