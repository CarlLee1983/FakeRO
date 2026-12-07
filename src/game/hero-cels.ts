import { z } from "zod";
import { armedMeleeFrame, armedMeleeTexture } from "./armed-melee";
import { isHeroTexture } from "./hero-textures";
import {
  type ActorAction,
  bodyFrameKey,
  composePaperDoll,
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
          shield: point.optional(),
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

const fullWalkCels = [0, 4, 5, 1, 6, 7, 2, 8, 9, 3, 10, 11] as const;
const legacyWalkCels = [0, 4, 1, 5, 2, 6, 3, 7] as const;
const heroWalkFacings = new Map<string, ReadonlyMap<Facing, readonly number[] | undefined>>();

export function installPaperDollAtlas(texture: string, json: unknown, imageUrl: string) {
  const data = paperDollAtlas.parse(json);
  atlases.set(texture, { data, imageUrl });
  if (isHeroTexture(texture)) {
    heroWalkFacings.set(
      texture,
      new Map(
        facings.map((facing) => {
          const hasCel = (index: number) =>
            data.frames[bodyFrameKey(facing, "move", index)] !== undefined;
          // Cels 4–7 represent different phases in the two layouts.
          const modern = fullWalkCels.some(
            (index) => index >= legacyWalkCels.length && hasCel(index),
          );
          const cels = modern ? fullWalkCels : legacyWalkCels;
          return [facing, cels.every(hasCel) ? cels : undefined];
        }),
      ),
    );
  }
}

export async function loadPaperDollAtlas(texture: string, retry = false): Promise<void> {
  if (!retry && atlases.has(texture)) return;
  const pending = pendingAtlases.get(texture);
  if (pending) return pending;

  const directory =
    isHeroTexture(texture) || texture === armedMeleeTexture ? "atlases" : "appearances";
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
  return walkCel(elapsed, heroWalkFacings.get(texture)?.get(facing));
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

export function heroArmedMeleeLayers(
  { weapon, head, shield }: WornAppearances,
  facing: Facing,
  phase: number,
  texture: string,
  elapsed: number,
) {
  const bodyFrame = armedMeleeFrame(texture, weapon, facing, elapsed);
  if (bodyFrame === undefined) return undefined;
  const body = atlases.get(armedMeleeTexture)?.data.frames[bodyFrame];
  if (!body) return undefined;

  const { w: width, h: height } = body.frame;
  return composePaperDoll({
    bodyTexture: armedMeleeTexture,
    bodyFrame,
    appearances: { head, shield },
    facing,
    action: "attack",
    frame: phase,
    anchor: body.anchor ?? {},
    cel: { width, height, pivot: { x: body.pivot.x * width, y: body.pivot.y * height } },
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
