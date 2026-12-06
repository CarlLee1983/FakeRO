import { z } from "zod";
import { isHeroTexture } from "./hero-textures";
import {
  type ActorAction,
  bodyFrameKey,
  composePaperDoll,
  extendedWalkCels,
  type Facing,
  facings,
  type PaperDollLayer,
  paperDollLayerPosition,
  type WornAppearances,
  walkCel,
} from "./paper-doll";

const point = z.object({ x: z.number(), y: z.number() });
const atlasSize = z.object({ w: z.int().positive(), h: z.int().positive() });
const paperDollAtlas = z.object({
  frames: z.record(
    z.string(),
    z.object({
      frame: point.extend(atlasSize.shape),
      pivot: point,
      anchor: z
        .object({
          hand: point.optional(),
          head: point.optional(),
          weaponAngle: z.number().optional(),
          weaponInFront: z.boolean().optional(),
          shieldInFront: z.boolean().optional(),
        })
        .optional(),
    }),
  ),
  meta: z.object({ size: atlasSize }),
});
type PaperDollAtlas = z.infer<typeof paperDollAtlas>;

const atlases = new Map<string, { readonly data: PaperDollAtlas; readonly imageUrl: string }>();
const pendingAtlases = new Map<string, Promise<void>>();

const extendedWalkFacings = new Map<string, ReadonlySet<Facing>>();

export function installPaperDollAtlas(texture: string, json: unknown, imageUrl: string) {
  const data = paperDollAtlas.parse(json);
  atlases.set(texture, { data, imageUrl });
  if (isHeroTexture(texture)) {
    extendedWalkFacings.set(
      texture,
      new Set(
        facings.filter((facing) =>
          extendedWalkCels.every(
            (index) => data.frames[bodyFrameKey(facing, "move", index)] !== undefined,
          ),
        ),
      ),
    );
  }
}

export async function loadPaperDollAtlas(texture: string, retry = false): Promise<void> {
  if (!retry && atlases.has(texture)) return;
  const pending = pendingAtlases.get(texture);
  if (pending) return pending;

  const directory = isHeroTexture(texture) ? "atlases" : "appearances";
  const url = new URL(`assets/art/${directory}/${texture}.json`, document.baseURI);
  const load = fetch(url, { cache: retry ? "reload" : "default" })
    .then(async (response) => {
      if (!response.ok) throw new Error(`無法取得紙娃娃圖集：${texture}`);
      const data: unknown = await response.json();
      if (retry || !atlases.has(texture)) {
        installPaperDollAtlas(texture, data, new URL(`${texture}.png`, url).href);
      }
    })
    .finally(() => pendingAtlases.delete(texture));
  pendingAtlases.set(texture, load);
  return load;
}

export function heroWalkCel(facing: Facing, elapsed: number, texture = "hero"): number {
  return walkCel(elapsed, extendedWalkFacings.get(texture)?.has(facing));
}

export function heroPaperDollLayers(
  appearances: WornAppearances,
  facing: Facing,
  action: ActorAction,
  frame: number,
  texture = "hero",
) {
  const body = atlases.get(texture)?.data.frames[bodyFrameKey(facing, action, frame)];
  return composePaperDoll({
    bodyTexture: texture,
    appearances,
    facing,
    action,
    frame,
    anchor: body?.anchor ?? {},
    cel: { width: body?.frame.w ?? 1, height: body?.frame.h ?? 1 },
  });
}

export function paperDollImage(layer: PaperDollLayer) {
  const sheet = atlases.get(layer.texture);
  const cel = sheet?.data.frames[layer.frame];
  if (!sheet || !cel) return undefined;
  const { frame, pivot } = cel;
  return {
    imageUrl: sheet.imageUrl,
    atlasWidth: sheet.data.meta.size.w,
    frame,
    ...paperDollLayerPosition(layer, frame, pivot, { x: 0, y: 0 }),
  };
}
