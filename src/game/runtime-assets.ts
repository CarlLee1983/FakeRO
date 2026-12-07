import { z } from "zod";
import { huntingGrounds } from "../domain/hunting-grounds";
import { armedMeleeFrames, armedMeleeTexture } from "./armed-melee";
import { heroTextureKeys } from "./hero-textures";
import {
  equipmentViewFrames,
  headAppearances,
  shieldAppearances,
  weaponAppearanceFrames,
  weaponAppearances,
} from "./paper-doll";

export const assetManifestMeta = "fakero-runtime-assets";
export const assetTimeoutMs = 30_000;

const assetKey = z.string().regex(/^[\w-]+$/);
const terrainKey = z.string().regex(/^[\w-]+\/(?:tile|prop|decoration|overlay|border)-[\w-]+$/);
const actorKeys = new Set<string>([
  armedMeleeTexture,
  ...heroTextureKeys,
  ...huntingGrounds.flatMap(({ spawnZones }) => spawnZones.map(({ kind }) => kind.id)),
]);
const appearanceFrames = new Map<string, readonly string[]>([
  ...weaponAppearances.map((key) => [key, weaponAppearanceFrames] as const),
  ...[...headAppearances, ...shieldAppearances].map((key) => [key, equipmentViewFrames] as const),
]);

export const runtimeAssetsManifest = z.object({
  atlases: z
    .array(z.object({ key: assetKey, frames: z.array(z.string().min(1)).min(1) }))
    .refine(
      (atlases) => {
        const keys = new Set(atlases.map(({ key }) => key));
        return atlases.length === actorKeys.size && [...actorKeys].every((key) => keys.has(key));
      },
      `需要每個角色各一份圖集：${[...actorKeys].join(", ")}`,
    )
    .refine((atlases) => {
      const available = atlases.find(({ key }) => key === armedMeleeTexture)?.frames;
      return (
        available?.length === armedMeleeFrames.length &&
        armedMeleeFrames.every((frame) => available.includes(frame))
      );
    }, "需要持械近戰的完整圖集"),
  appearances: z
    .array(z.object({ key: assetKey, frames: z.array(z.string().min(1)).min(1) }))
    .refine(
      (appearances) => {
        const sheets = new Map(appearances.map(({ key, frames }) => [key, frames]));
        return (
          appearances.length === appearanceFrames.size &&
          [...appearanceFrames].every(([key, frames]) => {
            const available = sheets.get(key);
            return (
              available?.length === frames.length &&
              frames.every((frame) => available.includes(frame))
            );
          })
        );
      },
      `需要每一種外觀的完整圖集：${[...appearanceFrames.keys()].join(", ")}`,
    ),
  images: z.array(terrainKey),
  sounds: z.array(assetKey).min(1),
});

export function assetManifestFingerprint(manifest: z.infer<typeof runtimeAssetsManifest>): string {
  // FNV-1a is a completeness check that also works when testing the game over LAN HTTP.
  const serialized = JSON.stringify(manifest);
  let hash = 0x811c9dc5;
  for (let index = 0; index < serialized.length; index += 1) {
    hash = Math.imul(hash ^ serialized.charCodeAt(index), 0x01000193);
  }
  return (hash >>> 0).toString(16);
}
