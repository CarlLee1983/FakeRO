import type { HuntGround, Rectangle } from "../domain/hunting-ground";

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

export interface FlatScenerySpec extends Rectangle {
  readonly materialKey: string;
}

interface SceneryScatter {
  readonly seed: number;
  readonly spacing: number;
  readonly materials: readonly Omit<FlatScenerySpec, "x" | "y">[];
  readonly exclude: readonly Rectangle[];
}

type SceneryGround = Pick<HuntGround, "world" | "entrance" | "obstacles">;

export interface HuntSceneryData {
  /** Maps "WxH" footprint string to texture key for each obstacle size in this field. */
  readonly obstacleMaterials: Readonly<Record<string, string>>;
  readonly groundOverlays: readonly FlatScenerySpec[];
  readonly borderStrips: readonly FlatScenerySpec[];
  readonly decorations: readonly DecorationSpec[];
  readonly scatter?: SceneryScatter;
}

function scatterDecorations(
  { world, entrance, obstacles }: SceneryGround,
  { seed, spacing, materials, exclude }: SceneryScatter,
): FlatScenerySpec[] {
  const blocked = [entrance, ...obstacles, ...exclude];
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const decorations: FlatScenerySpec[] = [];
  const margin = Math.floor(spacing / 4);
  for (let row = margin; row < world.height - margin; row += spacing) {
    for (let column = margin; column < world.width - margin; column += spacing) {
      const material = materials[Math.floor(next() * materials.length)];
      if (!material) continue;
      const { width, height } = material;
      // Vary positions across each cell without overlapping neighboring cells.
      const x = column + Math.floor(next() * (spacing - width));
      const y = row + Math.floor(next() * (spacing - height));
      if (x + width > world.width - margin || y + height > world.height - margin) continue;
      if (
        blocked.some(
          (area) =>
            x < area.x + area.width &&
            area.x < x + width &&
            y < area.y + area.height &&
            area.y < y + height,
        )
      )
        continue;
      decorations.push({ ...material, x, y });
    }
  }
  return decorations;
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
  ground: SceneryGround,
  data: HuntSceneryData,
): readonly SceneryFragment[] {
  const toFlat = (spec: FlatScenerySpec): SceneryFragment => ({
    ...spec,
    layer: "flat",
    sortY: Number.NEGATIVE_INFINITY,
  });
  const flat: SceneryFragment[] = [
    ...data.borderStrips.map(toFlat),
    ...data.groundOverlays.map(toFlat),
    ...data.decorations.filter((d) => d.layer === "flat").map(toFlat),
    ...(data.scatter ? scatterDecorations(ground, data.scatter).map(toFlat) : []),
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
