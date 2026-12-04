import { basicSkill, type Character, canSit, remainingSkillPoints } from "../domain/character";

export function skillDetails(character: Character) {
  const level = character.skills.basic;
  const remainingPoints = remainingSkillPoints(character.jobLevel, character.skills);
  const maxed = level === basicSkill.maxLevel;
  return {
    level,
    remainingPoints,
    maxed,
    maxLevel: basicSkill.maxLevel,
    sittingLevel: basicSkill.sittingLevel,
    sittingUnlocked: canSit(character),
    nextLevel: remainingPoints > 0 && !maxed ? level + 1 : null,
  };
}

export type SkillDetails = ReturnType<typeof skillDetails>;
