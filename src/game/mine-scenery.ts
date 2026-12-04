import { abandonedMine } from "../domain/mine";
import type { FlatScenerySpec, HuntSceneryData } from "./scenery-layout";

function at(asset: string, x: number, y: number, width: number, height: number): FlatScenerySpec {
  return { materialKey: `${abandonedMine.id}/${asset}`, x, y, width, height };
}

export const mineScenery: HuntSceneryData = {
  obstacleMaterials: {
    "224x320": `${abandonedMine.id}/prop-224x320`,
    "112x112": `${abandonedMine.id}/prop-112x112`,
  },
  groundOverlays: [at("overlay-floor", -12, -12, 1626, 1390)],
  borderStrips: [
    at("border-north", -162, -162, 1922, 166),
    at("border-west", -162, -3, 166, 1208),
    at("border-east", 1596, -3, 166, 1208),
    at("border-south", -162, 1197, 1922, 165),
  ],
  decorations: [
    ...(
      [
        [195, -134],
        [672, -125],
        [1223, -141],
        [-158, 224],
        [-158, 724],
        [1604, 346],
        [1603, 864],
        [723, 1205],
      ] as const
    ).map(([x, y]) => ({
      ...at("decoration-portal", x, y, 154, 107),
      layer: "upright" as const,
    })),
    { ...at("decoration-waymark", 886, 1065, 25, 21), layer: "flat" },
  ],
  scatter: {
    seed: 132,
    spacing: 147,
    materials: [
      { materialKey: `${abandonedMine.id}/decoration-scatter-gravel`, width: 30, height: 13 },
      { materialKey: `${abandonedMine.id}/decoration-scatter-timber`, width: 24, height: 14 },
      { materialKey: `${abandonedMine.id}/decoration-scatter-shale`, width: 30, height: 14 },
    ],
    // Conservative bounds of the painted dusty tread, including the fork's shoulders.
    exclude: [
      { x: 695, y: 750, width: 218, height: 450 },
      { x: 525, y: 650, width: 555, height: 158 },
      { x: 370, y: 555, width: 230, height: 150 },
      { x: 220, y: 435, width: 230, height: 180 },
      { x: 80, y: 295, width: 205, height: 185 },
      { x: 993, y: 540, width: 218, height: 150 },
      { x: 1147, y: 445, width: 231, height: 155 },
      { x: 1301, y: 285, width: 243, height: 220 },
    ],
  },
};
