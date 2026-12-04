import type { HuntGround } from "../domain/hunting-ground";
import { meadow } from "../domain/meadow";
import { abandonedMine } from "../domain/mine";
import { sunkenTemple } from "../domain/temple";
import type { DecorationSpec, FlatScenerySpec, HuntSceneryData } from "./scenery-layout";

function meadowPlacements(
  texture: string,
  width: number,
  height: number,
  positions: readonly (readonly [number, number])[],
): FlatScenerySpec[] {
  return positions.map(([x, y]) => ({
    materialKey: `${meadow.id}/${texture}`,
    x,
    y,
    width,
    height,
  }));
}

// Conservative road bounds in segments from the west lane through the two forks.
const meadowRoadExclusion = (
  [
    [0, 330, 548, 654],
    [330, 450, 555, 670],
    [450, 520, 414, 798],
    [520, 580, 354, 845],
    [580, 650, 337, 471],
    [650, 750, 318, 420],
    [750, 900, 309, 400],
    [900, 1030, 279, 399],
    [1030, 1120, 208, 389],
    [1120, 1220, 170, 315],
    [1220, 1350, 139, 244],
    [1350, 1487, 138, 231],
    [580, 650, 738, 870],
    [650, 750, 779, 907],
    [750, 900, 824, 938],
    [900, 1030, 860, 963],
    [1030, 1120, 874, 988],
    [1120, 1220, 902, 1020],
    [1220, 1350, 935, 1069],
    [1350, 1487, 975, 1074],
  ] as const
).map(([x, right, y, bottom]) => ({ x, y, width: right - x, height: bottom - y }));

const meadowScenery: HuntSceneryData = {
  obstacleMaterials: {
    "448x280": `${meadow.id}/prop-448x280`,
    "112x88": `${meadow.id}/prop-112x88`,
    "108x96": `${meadow.id}/prop-108x96`,
  },
  groundOverlays: [
    // The forest leaves a gateway on the west. Keep its grass under the road.
    ...meadowPlacements("border-west-verge", 160, 156, [[-160, 522]]),
    ...meadowPlacements("overlay-grass-dark", 254, 144, [
      [32, 161],
      [360, 215],
      [920, 76],
      [1340, 470],
      [1030, 562],
      [327, 914],
      [1160, 1060],
      [66, 1001],
    ]),
    ...meadowPlacements("overlay-grass-light", 238, 116, [
      [25, 350],
      [619, 224],
      [856, 396],
      [1340, 73],
      [356, 471],
      [1106, 594],
      [1255, 679],
      [42, 886],
      [532, 1070],
    ]),
    ...meadowPlacements("overlay-dirt-verge", 92, 42, [
      [343, 546],
      [422, 668],
      [514, 419],
      [642, 388],
      [812, 298],
      [931, 382],
      [1082, 242],
      [1201, 227],
      [1280, 144],
      [472, 753],
      [617, 866],
      [1405, 974],
      [804, 825],
      [949, 934],
      [1078, 874],
      [1191, 1012],
    ]),
    ...meadowPlacements("overlay-road", 1655, 936, [[-168, 138]]),
    // The entrance and fork share a painted surface that feathers into the tiled meadow.
    ...meadowPlacements("overlay-entrance", 1120, 720, [[-1, 231]]),
  ],
  borderStrips: [
    ...meadowPlacements("border-north-woods", 1920, 160, [[-160, -160]]),
    ...meadowPlacements("border-east-woods", 160, 1200, [[1600, 0]]),
    ...meadowPlacements("border-west-upper-woods", 160, 522, [[-160, 0]]),
    ...meadowPlacements("border-west-lower-woods", 160, 522, [[-160, 678]]),
    ...meadowPlacements("border-south-creek", 1920, 160, [[-160, 1200]]),
  ],
  decorations: [
    // Low, flat verge tufts interrupt the border seam without putting trunks on walkable land.
    ...meadowPlacements("decoration-border-tuft", 88, 48, [
      [101, -23],
      [281, -14],
      [447, -20],
      [685, -24],
      [990, -18],
      [1102, -26],
      [1434, -21],
      [-55, 84],
      [-37, 211],
      [-49, 361],
      [-49, 497],
      [-43, 660],
      [-36, 813],
      [-51, 1010],
      [1545, 74],
      [1554, 210],
      [1545, 418],
      [1549, 522],
      [1558, 718],
      [1551, 901],
      [1539, 1087],
      [43, 1179],
      [219, 1178],
      [478, 1180],
      [696, 1173],
      [986, 1178],
      [1164, 1180],
      [1401, 1177],
    ]).map(flat),
    ...meadowPlacements("decoration-windmill", 124, 142, [[846, -154]]).map(upright),
    ...meadowPlacements("decoration-road-sign", 30, 26, [[276, 523]]).map(flat),
    ...meadowPlacements("decoration-road-stake", 14, 18, [
      [19, 544],
      [352, 643],
      [444, 565],
      [531, 479],
      [663, 401],
      [849, 285],
      [1035, 346],
      [1192, 155],
      [1397, 202],
      [486, 698],
      [578, 771],
      [743, 904],
      [965, 864],
      [1122, 990],
      [1310, 971],
      [1430, 1059],
    ]).map(flat),
  ],
  scatter: {
    seed: 130,
    spacing: 96,
    materials: (
      [
        ["grass", 27, 14],
        ["flowers-gold", 19, 13],
        ["flowers-coral", 19, 13],
        ["gravel", 21, 10],
        ["mushrooms", 19, 13],
      ] as const
    ).map(([name, width, height]) => ({
      materialKey: `${meadow.id}/decoration-scatter-${name}`,
      width,
      height,
    })),
    exclude: meadowRoadExclusion,
  },
};

function flat(spec: FlatScenerySpec): DecorationSpec {
  return { ...spec, layer: "flat" };
}

function upright(spec: FlatScenerySpec): DecorationSpec {
  return { ...spec, layer: "upright" };
}

const mineScenery: HuntSceneryData = {
  obstacleMaterials: {
    "224x320": `${abandonedMine.id}/prop-224x320`,
    "112x112": `${abandonedMine.id}/prop-112x112`,
  },
  groundOverlays: [],
  borderStrips: [],
  decorations: [],
};

const templeScenery: HuntSceneryData = {
  obstacleMaterials: {
    "588x40": `${sunkenTemple.id}/prop-588x40`,
    "96x96": `${sunkenTemple.id}/prop-96x96`,
    "64x64": `${sunkenTemple.id}/prop-64x64`,
  },
  groundOverlays: [],
  borderStrips: [],
  decorations: [],
};

/** Scenery constants keyed by hunt-field ID.  Game layer only — not in domain (ADR 0005). */
export const sceneryByField: Readonly<Partial<Record<HuntGround["id"], HuntSceneryData>>> = {
  [meadow.id]: meadowScenery,
  [abandonedMine.id]: mineScenery,
  [sunkenTemple.id]: templeScenery,
};
