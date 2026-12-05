import type { Point } from "../domain/meadow";
import {
  type ActorAction,
  bodyFrameKey,
  type CelAnchor,
  composePaperDoll,
  type Facing,
  type PaperDollLayer,
  type WornAppearances,
} from "./paper-doll";

interface AtlasSize {
  readonly w: number;
  readonly h: number;
}

interface PaperDollAtlas {
  readonly frames: Readonly<
    Record<
      string,
      {
        readonly frame: AtlasSize & Point;
        readonly pivot: Point;
        readonly anchor?: CelAnchor;
      }
    >
  >;
  readonly meta: { readonly size: AtlasSize };
}

const atlases = new Map<string, { readonly data: PaperDollAtlas; readonly imageUrl: string }>();

export function installPaperDollAtlas(texture: string, data: PaperDollAtlas, imageUrl: string) {
  atlases.set(texture, { data, imageUrl });
}

export function heroPaperDollLayers(
  appearances: WornAppearances,
  facing: Facing,
  action: ActorAction,
  frame: number,
) {
  const body = atlases.get("hero")?.data.frames[bodyFrameKey(facing, action, frame)];
  return composePaperDoll({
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
  const xOrigin = layer.flipX ? 1 - pivot.x : pivot.x;
  return {
    imageUrl: sheet.imageUrl,
    atlasWidth: sheet.data.meta.size.w,
    frame,
    x: layer.offset.x - xOrigin * frame.w,
    y: layer.offset.y - pivot.y * frame.h,
  };
}
