import type { Point } from "../domain/meadow";

export const facings = [
  "east",
  "southeast",
  "south",
  "southwest",
  "west",
  "northwest",
  "north",
  "northeast",
] as const;

export type Facing = (typeof facings)[number];

const standardWalkCels = [0, 1, 2, 3] as const;
export const walkCelCount = standardWalkCels.length;
const walkCycleMs = 360;

export function walkCel(elapsed: number, cels: readonly number[] = standardWalkCels): number {
  const step = Math.floor(elapsed / (walkCycleMs / cels.length)) % cels.length;
  return cels[step] ?? 0;
}

const actorActions = ["idle", "move", "attack", "death", "sit"] as const;

export type ActorAction = (typeof actorActions)[number];

export const weaponAppearances = [
  "dagger",
  "one-hand-sword",
  "two-hand-sword",
  "spear",
  "axe",
  "mace",
] as const;
export const headAppearances = ["leather-cap", "iron-helm"] as const;
export const shieldAppearances = ["wooden-shield", "iron-shield"] as const;
export const weaponAppearanceFrames = ["0", "1", "2", "3", "4", "5", "6", "7"] as const;
export const equipmentViewFrames = ["front", "side", "back"] as const;

export interface WornAppearances {
  readonly weapon?: (typeof weaponAppearances)[number];
  readonly head?: (typeof headAppearances)[number];
  readonly shield?: (typeof shieldAppearances)[number];
}

export interface CelAnchor {
  readonly hand?: Point;
  readonly head?: Point;
  readonly shield?: Point;
  readonly weaponAngle?: number;
  readonly weaponInFront?: boolean;
  readonly shieldInFront?: boolean;
}

export interface PaperDollLayer {
  readonly part: "body" | keyof WornAppearances;
  readonly texture: string;
  readonly frame: string;
  readonly offset: Point;
  readonly order: number;
  readonly flipX: boolean;
}

export function paperDollLayerPosition(
  layer: PaperDollLayer,
  frame: { readonly w: number; readonly h: number },
  pivot: Point,
  origin: Point,
): Point {
  return {
    x: layer.offset.x + origin.x - (layer.flipX ? 1 - pivot.x : pivot.x) * frame.w,
    y: layer.offset.y + origin.y - pivot.y * frame.h,
  };
}

export interface PaperDollInput {
  readonly bodyTexture?: string;
  readonly bodyFrame?: string;
  readonly appearances: WornAppearances;
  readonly facing: Facing;
  readonly action: ActorAction;
  readonly frame: number;
  readonly anchor: CelAnchor;
  readonly cel: { readonly width: number; readonly height: number; readonly pivot?: Point };
}

function bodyRow(facing: Facing): string {
  switch (facing) {
    case "south":
      return "south";
    case "southeast":
    case "southwest":
      return "south-east";
    case "east":
    case "west":
      return "east";
    case "northeast":
    case "northwest":
      return "north-east";
    case "north":
      return "north";
  }
}

export function facingMirrored(facing: Facing): boolean {
  return facing === "west" || facing === "southwest" || facing === "northwest";
}

export function bodyFrameKey(facing: Facing, action: ActorAction, frame: number): string {
  const pose = action === "move" ? "walk" : action;
  return `${bodyRow(facing)}/${pose}/${frame}`;
}

function equipmentView(facing: Facing) {
  if (facing === "south") return "front";
  if (facing === "north") return "back";
  return "side";
}

export function composePaperDoll(input: PaperDollInput): readonly PaperDollLayer[] {
  const mirrored = facingMirrored(input.facing);
  const { width, height, pivot = { x: width / 2, y: height - 1 } } = input.cel;
  const overlay = (
    part: keyof WornAppearances,
    texture: string,
    frame: string,
    anchor: Point,
    order: number,
  ): PaperDollLayer => ({
    part,
    texture,
    frame,
    offset: {
      x: mirrored ? pivot.x - anchor.x : anchor.x - pivot.x,
      y: anchor.y - pivot.y,
    },
    order,
    flipX: mirrored,
  });
  const layers: PaperDollLayer[] = [
    {
      part: "body",
      texture: input.bodyTexture ?? "hero",
      frame: input.bodyFrame ?? bodyFrameKey(input.facing, input.action, input.frame),
      offset: { x: 0, y: 0 },
      order: 0,
      flipX: mirrored,
    },
  ];
  const { head, shield, weapon } = input.appearances;
  const { hand, head: headAnchor, weaponAngle, weaponInFront, shieldInFront } = input.anchor;
  const view = equipmentView(input.facing);
  if (head && headAnchor) {
    layers.push(overlay("head", head, view, headAnchor, 3));
  }
  if (input.action !== "sit") {
    if (weapon && hand && weaponAngle !== undefined && weaponInFront !== undefined) {
      layers.push(overlay("weapon", weapon, String(weaponAngle), hand, weaponInFront ? 1 : -1));
    }
    const offHand = input.anchor.shield ?? (hand && { x: width - hand.x, y: hand.y });
    if (shield && offHand && shieldInFront !== undefined) {
      layers.push(overlay("shield", shield, view, offHand, shieldInFront ? 2 : -2));
    }
  }
  layers.sort((left, right) => left.order - right.order);
  return layers;
}
