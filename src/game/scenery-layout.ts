import type { HuntGround } from "../domain/hunting-ground";

export type SceneryLayer = "flat" | "upright";

export interface SceneryFragment {
  readonly materialKey: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly layer: SceneryLayer;
  /** Depth sort key: flat = -Infinity; upright = bottom edge of collision rect. */
  readonly sortY: number;
}

export interface DecorationSpec {
  readonly materialKey: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly layer: SceneryLayer;
}

export interface FlatScenerySpec {
  readonly materialKey: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface HuntSceneryData {
  /** Maps "WxH" footprint string to texture key for each obstacle size in this field. */
  readonly obstacleMaterials: Readonly<Record<string, string>>;
  readonly groundOverlays: readonly FlatScenerySpec[];
  readonly borderStrips: readonly FlatScenerySpec[];
  readonly decorations: readonly DecorationSpec[];
}

/**
 * Pure function: same inputs → identical output.
 *
 * Returns a flat list of scenery fragments for the given hunt ground and
 * scenery constants.  Flat fragments appear first (sortY = -Infinity); upright
 * fragments follow in ascending sortY order (sortY = bottom edge of collision
 * rect for obstacles, bottom edge of visual for decorations).
 */
export function buildScenery(
  ground: Pick<HuntGround, "obstacles">,
  data: HuntSceneryData,
): readonly SceneryFragment[] {
  const toFlat = (spec: FlatScenerySpec): SceneryFragment => ({
    ...spec,
    layer: "flat",
    sortY: Number.NEGATIVE_INFINITY,
  });
  const flat: SceneryFragment[] = [
    ...data.groundOverlays.map(toFlat),
    ...data.borderStrips.map(toFlat),
    ...data.decorations.filter((d) => d.layer === "flat").map(toFlat),
  ];

  const upright: SceneryFragment[] = [
    ...ground.obstacles.map((o) => ({
      materialKey: data.obstacleMaterials[`${o.width}x${o.height}`] ?? "",
      x: o.x,
      y: o.y,
      width: o.width,
      height: o.height,
      layer: "upright" as SceneryLayer,
      sortY: o.y + o.height,
    })),
    ...data.decorations
      .filter((d) => d.layer === "upright")
      .map((d) => ({ ...d, sortY: d.y + d.height })),
  ].sort((a, b) => a.sortY - b.sortY);

  return [...flat, ...upright];
}
