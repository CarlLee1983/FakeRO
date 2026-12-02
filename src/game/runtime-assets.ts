import { z } from "zod";

export const assetManifestMeta = "fakero-runtime-assets";
export const assetTimeoutMs = 30_000;

const assetKey = z.string().regex(/^[\w-]+$/);
const terrainKey = z.string().regex(/^[\w-]+\/(?:tile|prop)-[\w-]+$/);

export const runtimeAssetsManifest = z.object({
  atlases: z.array(z.object({ key: assetKey, frames: z.array(z.string().min(1)).min(1) })).min(1),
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
