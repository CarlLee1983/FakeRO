import { type Character, experienceRequired, levelCurves } from "../domain/character";
import { meadow } from "../domain/meadow";

export const meadowPreview = {
  name: meadow.name,
  monsters: meadow.monsters.map(({ name }) => name),
  materials: meadow.materials.map(({ name }) => name),
} as const;

export function townDetails(character: Character) {
  return {
    base: {
      level: character.baseLevel,
      amount: character.baseExperience,
      required: experienceRequired(levelCurves.base, character.baseLevel),
    },
    job: {
      level: character.jobLevel,
      amount: character.jobExperience,
      required: experienceRequired(levelCurves.job, character.jobLevel),
    },
    maxHealth: character.maxHealth,
    attack: character.attack,
    defense: character.defense,
    money: character.money,
    potions: character.potions,
    materials: meadow.materials.map(({ id, name }) => ({
      id,
      name,
      count: character.materials[id] ?? 0,
    })),
  };
}

export type TownDetails = ReturnType<typeof townDetails>;
