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

const actorActions = ["idle", "move", "attack", "death", "sit"] as const;

export type ActorAction = (typeof actorActions)[number];

export interface WornAppearances {
  readonly weapon?: string;
  readonly head?: string;
  readonly shield?: string;
}

export interface CelAnchor {
  readonly hand?: Point;
  readonly head?: Point;
  readonly weaponAngle?: number;
  readonly weaponInFront?: boolean;
  readonly shieldInFront?: boolean;
}

export interface PaperDollLayer {
  readonly part: "body" | "weapon";
  readonly texture: string;
  readonly frame: string;
  readonly offset: Point;
  readonly order: number;
  readonly flipX: boolean;
}

export interface PaperDollInput {
  readonly appearances: WornAppearances;
  readonly facing: Facing;
  readonly action: ActorAction;
  readonly frame: number;
  readonly anchor: CelAnchor;
  readonly cel: { readonly width: number; readonly height: number };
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

export function composePaperDoll(input: PaperDollInput): readonly PaperDollLayer[] {
  const mirrored = facingMirrored(input.facing);
  const layers: PaperDollLayer[] = [
    {
      part: "body",
      texture: "hero",
      frame: bodyFrameKey(input.facing, input.action, input.frame),
      offset: { x: 0, y: 0 },
      order: 0,
      flipX: mirrored,
    },
  ];
  const { weapon } = input.appearances;
  const { hand, weaponAngle, weaponInFront } = input.anchor;
  if (
    weapon !== undefined &&
    input.action !== "sit" &&
    hand !== undefined &&
    weaponAngle !== undefined &&
    weaponInFront !== undefined
  ) {
    const footX = input.cel.width / 2;
    const footY = input.cel.height - 1;
    layers.push({
      part: "weapon",
      texture: weapon,
      frame: String(weaponAngle),
      offset: {
        x: mirrored ? footX - hand.x : hand.x - footX,
        y: hand.y - footY,
      },
      order: weaponInFront ? 1 : -1,
      flipX: mirrored,
    });
  }
  layers.sort((left, right) => left.order - right.order);
  return layers;
}
