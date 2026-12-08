import { isHeroTexture } from "./hero-textures";
import { type Facing, type WornAppearances, weaponAppearances } from "./paper-doll";

export const armedMeleeTexture = "armed-melee";
export const attackContactMs = 110;

type Weapon = NonNullable<WornAppearances["weapon"]>;

// Frame starts from the approved job-melee-motion study, measured from the swing.
const starts = {
  dagger: [0, 32, 58, 85, attackContactMs, 190],
  "one-hand-sword": [0, 28, 55, 82, attackContactMs, 153, 191, 232],
  "two-hand-sword": [0, 22, 44, 66, 88, attackContactMs, 145, 178, 210, 240],
  spear: [0, 27, 54, 82, attackContactMs, 154, 194, 235],
  axe: [0, 28, 57, 84, attackContactMs, 155, 201, 242],
  mace: [0, 32, 60, 85, attackContactMs, 151, 193, 230],
} as const satisfies Record<Weapon, readonly number[]>;

const rows = {
  hero: { start: 0, weapons: 2 },
  "hero-female": { start: 2, weapons: 2 },
  "iron-guard": { start: 4, weapons: 6 },
  "iron-guard-female": { start: 10, weapons: 6 },
} as const;

const framePrefixes = {
  east: "",
  southeast: "",
  south: "south/",
  southwest: "",
  west: "",
  northwest: "northeast/",
  north: "north/",
  northeast: "northeast/",
} as const satisfies Record<Facing, string>;

export const armedMeleeFrames = [...new Set(Object.values(framePrefixes))].flatMap((prefix) =>
  Object.values(rows).flatMap(({ start, weapons }) =>
    weaponAppearances
      .slice(0, weapons)
      .flatMap((weapon, row) =>
        starts[weapon].map((_, index) => `${prefix}${start + row}/${index}`),
      ),
  ),
);

export function armedMeleeFrame(
  texture: string,
  weapon: WornAppearances["weapon"],
  facing: Facing,
  elapsed: number,
): string | undefined {
  if (!weapon || !isHeroTexture(texture)) return undefined;
  const { start, weapons } = rows[texture];
  const weaponIndex = weaponAppearances.indexOf(weapon);
  if (weaponIndex >= weapons) return undefined;

  const timeline: readonly number[] = starts[weapon];
  const nextFrame = timeline.findIndex((time) => time > elapsed);
  const index = nextFrame < 0 ? timeline.length - 1 : Math.max(0, nextFrame - 1);
  return `${framePrefixes[facing]}${start + weaponIndex}/${index}`;
}
