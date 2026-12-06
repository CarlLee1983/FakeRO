import { isHeroTexture } from "./hero-textures";

/** Phaser treats `anchor` as the foot pivot. Player textures store paper-doll markers there and the foot on `pivot`. */
export function atlasJsonForPhaser<T extends { frames: Record<string, { anchor?: unknown }> }>(
  key: string,
  data: T,
): T {
  if (!isHeroTexture(key)) return data;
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
