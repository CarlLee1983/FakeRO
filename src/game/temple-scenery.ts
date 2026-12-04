import { sunkenTemple } from "../domain/temple";
import type { FlatScenerySpec, HuntSceneryData } from "./scenery-layout";

function templePlacements(
  material: string,
  width: number,
  height: number,
  positions: readonly (readonly [number, number])[],
): FlatScenerySpec[] {
  return positions.map(([x, y]) => ({
    materialKey: `${sunkenTemple.id}/${material}`,
    x,
    y,
    width,
    height,
  }));
}

export const templeScenery: HuntSceneryData = {
  obstacleMaterials: {
    "588x40": `${sunkenTemple.id}/prop-588x40`,
    "96x96": `${sunkenTemple.id}/prop-96x96`,
    "64x64": `${sunkenTemple.id}/prop-64x64`,
  },
  groundOverlays: templePlacements("overlay-floor", 1624, 1372, [[-12, -12]]),
  borderStrips: [
    ...templePlacements("border-north-pools", 1920, 160, [[-160, -160]]),
    ...templePlacements("border-south-pools", 1920, 160, [[-160, 1200]]),
    ...templePlacements("border-west-pools", 160, 1200, [[-160, 0]]),
    ...templePlacements("border-east-pools", 160, 1200, [[1600, 0]]),
  ],
  decorations: [
    ...templePlacements("decoration-fallen-pillar", 170, 79, [
      [53, -132],
      [382, -103],
      [1163, -118],
      [1462, -93],
      [145, 1221],
      [450, 1258],
      [1025, 1206],
      [1391, 1259],
    ]).map((placement) => ({ ...placement, layer: "upright" as const })),
    ...templePlacements("decoration-fallen-shaft", 136, 91, [
      [-154, 93],
      [-145, 399],
      [-146, 780],
      [-159, 1089],
      [1617, 62],
      [1606, 371],
      [1623, 636],
      [1611, 963],
    ]).map((placement) => ({ ...placement, layer: "upright" as const })),
    ...templePlacements("decoration-waymark", 37, 18, [[900, 1056]]).map((placement) => ({
      ...placement,
      layer: "flat" as const,
    })),
  ],
  scatter: {
    seed: 133,
    spacing: 100,
    materials: [
      { materialKey: `${sunkenTemple.id}/decoration-stone-chips`, width: 24, height: 11 },
      { materialKey: `${sunkenTemple.id}/decoration-reeds`, width: 21, height: 14 },
    ],
    exclude: [
      // The paved hall, the clear partition threshold, and the stone avenue with its worn cross aisles.
      { x: 465, y: 72, width: 670, height: 250 },
      { x: 672, y: 322, width: 256, height: 878 },
      { x: 512, y: 541, width: 576, height: 58 },
      { x: 515, y: 848, width: 570, height: 48 },
    ],
  },
};
