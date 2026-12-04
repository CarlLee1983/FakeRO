import { z } from "zod";
import { huntingGrounds } from "../domain/hunting-grounds";

export const assetManifestMeta = "fakero-runtime-assets";
export const assetTimeoutMs = 30_000;

const assetKey = z.string().regex(/^[\w-]+$/);
const terrainKey = z.string().regex(/^[\w-]+\/(?:tile|prop|decoration|overlay|border)-[\w-]+$/);
const actorKeys = new Set<string>([
  "hero",
  ...huntingGrounds.flatMap(({ spawnZones }) => spawnZones.map(({ kind }) => kind.id)),
]);
const appearanceKeys = new Set<string>(["one-hand-sword"]);

export const runtimeAssetsManifest = z.object({
  atlases: z.array(z.object({ key: assetKey, frames: z.array(z.string().min(1)).min(1) })).refine(
    (atlases) => {
      const keys = new Set(atlases.map(({ key }) => key));
      return atlases.length === actorKeys.size && [...actorKeys].every((key) => keys.has(key));
    },
    `需要每個角色各一份圖集：${[...actorKeys].join(", ")}`,
  ),
  appearances: z
    .array(z.object({ key: assetKey, frames: z.array(z.string().min(1)).min(1) }))
    .refine(
      (appearances) => {
        const keys = new Set(appearances.map(({ key }) => key));
        return (
          appearances.length === appearanceKeys.size &&
          [...appearanceKeys].every((key) => keys.has(key))
        );
      },
      `需要每一種外觀各一份圖集：${[...appearanceKeys].join(", ")}`,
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
