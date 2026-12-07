import { armedMeleeTexture } from "./armed-melee";
import { isHeroTexture } from "./hero-textures";

/** Phaser reads `anchor` before `pivot`. Player atlases store paper-doll markers on `anchor`. */
export function atlasJsonForPhaser<T extends { frames: Record<string, { anchor?: unknown }> }>(
  key: string,
  data: T,
): T {
  if (!isHeroTexture(key) && key !== armedMeleeTexture) return data;
  return {
    ...data,
    frames: Object.fromEntries(
      Object.entries(data.frames).map(([frame, value]) => {
        const { anchor: _markers, ...rest } = value;
        return [frame, rest];
      }),
    ),
  } as T;
}
