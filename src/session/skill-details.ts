import {
  basicSkill,
  type Character,
  canLearnIronGuardSkill,
  canSit,
  remainingSkillPoints,
} from "../domain/character";
import { ironGuardSkillIds, ironGuardSkills } from "../domain/character-progression";
import { ironGuardSkillData, isIronGuardActiveSkill } from "../domain/iron-guard-skills";

export function skillDetails(character: Character) {
  const level = character.skills.basic;
  const remainingPoints = remainingSkillPoints(character.jobLevel, character.skills, character.job);
  const maxed = level === basicSkill.maxLevel;
  const ironGuard =
    character.job === "iron-guard"
      ? ironGuardSkillIds.map((id) => {
          const data = ironGuardSkillData[id];
          const level = character.skills.ironGuard[id] ?? 0;
          const shownLevel = Math.max(1, level);
          const prerequisite = ironGuardSkills[id];
          return {
            id,
            name: data.name,
            level,
            canLearn: canLearnIronGuardSkill(character, id),
            prerequisite: prerequisite && ironGuardSkillData[prerequisite].name,
            description: data.details(shownLevel),
            spCost: "baseSp" in data ? data.baseSp + shownLevel : null,
            delayMs: "delayMs" in data ? data.delayMs : null,
            active: isIronGuardActiveSkill(id) ? id : null,
          };
        })
      : [];
  return {
    level,
    job: character.job,
    ironGuard,
    remainingPoints,
    maxed,
    maxLevel: basicSkill.maxLevel,
    sittingLevel: basicSkill.sittingLevel,
    sittingUnlocked: canSit(character),
    firstAidLearned: character.skills.firstAid,
    nextLevel: character.job === "novice" && remainingPoints > 0 && !maxed ? level + 1 : null,
  };
}

export type SkillDetails = ReturnType<typeof skillDetails>;
