import { z } from "zod";

export const assetTimeoutMs = 30_000;

const assetKey = z.string().regex(/^[\w-]+$/);
const terrainKey = z.string().regex(/^[\w-]+\/(?:tile|prop)-[\w-]+$/);

export const runtimeAssetsManifest = z.object({
  atlases: z.array(z.object({ key: assetKey, frames: z.array(z.string().min(1)).min(1) })).min(1),
  images: z.array(terrainKey),
  sounds: z.array(assetKey).min(1),
});
