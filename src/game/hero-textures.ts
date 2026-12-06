import type { Character, CharacterAppearance } from "../domain/character";

const heroTextures = {
  novice: { male: "hero", female: "hero-female" },
  "iron-guard": { male: "iron-guard", female: "iron-guard-female" },
} as const satisfies Record<Character["job"], Record<CharacterAppearance, string>>;

type HeroTexture = (typeof heroTextures)[Character["job"]][CharacterAppearance];
export const heroTextureKeys = Object.values(heroTextures).flatMap((textures) =>
  Object.values(textures),
);
const heroTextureSet = new Set<string>(heroTextureKeys);

export function isHeroTexture(key: string): key is HeroTexture {
  return heroTextureSet.has(key);
}

export function heroTexture({
  job,
  appearance,
}: Pick<Character, "job" | "appearance">): HeroTexture {
  return heroTextures[job][appearance];
}
