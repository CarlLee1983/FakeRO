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
  readonly part: "body";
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

export function composePaperDoll(input: PaperDollInput): readonly PaperDollLayer[] {
  const pose = input.action === "move" ? "walk" : input.action;
  const layers: PaperDollLayer[] = [
    {
      part: "body",
      frame: `${bodyRow(input.facing)}/${pose}/${input.frame}`,
      offset: { x: 0, y: 0 },
      order: 0,
      flipX: facingMirrored(input.facing),
    },
  ];
  layers.sort((left, right) => left.order - right.order);
  return layers;
}
