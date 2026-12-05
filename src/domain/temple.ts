import {
  type HuntGround,
  type Rectangle,
  type SpawnZone,
  standardHuntRules,
} from "./hunting-ground";
import {
  gatekeeperSeal,
  leatherArmorS1,
  ore,
  priestVestment,
  redPotion,
  tideBlade,
  tideGuardScale,
  tidePriestCard,
} from "./items";
import type { Id, MonsterDefinition } from "./meadow";

export const tideGuard = {
  id: "tide-guard" as Id<"monster">,
  name: "潮衛",
  health: 68,
  level: 22,
  stats: { str: 18, agi: 7, vit: 17, int: 4, dex: 12, luk: 4 },
  attackRange: { min: 12, max: 16 },
  hardDef: 4,
  hardMdef: 5,
  attackDistance: 40,
  attackIntervalMs: 1500,
  element: "water",
  elementLevel: 2,
  size: "medium",
  movementDelayMs: 320,
  reward: { baseExperience: 18, jobExperience: 12 },
  drops: {
    id: "tide-guard-drops" as Id<"drop-table">,
    entries: [
      { item: { category: "material", ...tideGuardScale }, chancePerTenThousand: 6500 },
      { item: { category: "equipment", ...leatherArmorS1 }, chancePerTenThousand: 200 },
      { item: { category: "equipment", ...tideBlade }, chancePerTenThousand: 100 },
    ],
  },
  temperament: "aggressive",
  pursuit: { noticeRadius: 96, stopDistance: 40 },
  attackPattern: { type: "none" },
} as const satisfies MonsterDefinition;

export const templePriest = {
  id: "temple-priest" as Id<"monster">,
  name: "祭司",
  health: 42,
  level: 24,
  stats: { str: 4, agi: 8, vit: 5, int: 20, dex: 17, luk: 5 },
  attackRange: { min: 13, max: 18 },
  hardDef: 1,
  hardMdef: 10,
  attackDistance: 320,
  attackIntervalMs: 2000,
  basicAttackType: "non-melee",
  element: "water",
  elementLevel: 1,
  size: "medium",
  movementDelayMs: 800,
  reward: { baseExperience: 16, jobExperience: 11 },
  drops: {
    id: "temple-priest-drops" as Id<"drop-table">,
    entries: [
      { item: { category: "material", ...priestVestment }, chancePerTenThousand: 6000 },
      { item: { category: "consumable", ...redPotion }, chancePerTenThousand: 1500 },
      { item: { category: "card", ...tidePriestCard }, chancePerTenThousand: 50 },
    ],
  },
  temperament: "aggressive",
  wander: { speed: 40, pauseMinMs: 1500, pauseMaxMs: 4000, edgeMargin: 8 },
  pursuit: { noticeRadius: 360 },
  attackPattern: {
    type: "beam",
    range: 420,
    width: 16,
    trigger: { condition: { type: "attacking" }, chancePerThousand: 100, cooldownMs: 4000 },
    windupMs: 1000,
    multiplier: 1,
  },
} as const satisfies MonsterDefinition;

export const templeGatekeeper = {
  id: "temple-gatekeeper" as Id<"monster">,
  name: "守門者",
  health: 320,
  level: 28,
  stats: { str: 20, agi: 15, vit: 20, int: 16, dex: 17, luk: 12 },
  attackRange: { min: 17, max: 22 },
  hardDef: 5,
  hardMdef: 12,
  attackDistance: 48,
  attackIntervalMs: 2000,
  element: "water",
  elementLevel: 3,
  size: "large",
  movementDelayMs: 400,
  reward: { baseExperience: 80, jobExperience: 53 },
  drops: {
    id: "temple-gatekeeper-drops" as Id<"drop-table">,
    entries: [
      { item: { category: "material", ...gatekeeperSeal }, chancePerTenThousand: 7000 },
      { item: { category: "equipment", ...tideBlade }, chancePerTenThousand: 2500 },
      { item: { category: "material", ...ore }, chancePerTenThousand: 2000, quantity: 3 },
    ],
  },
  temperament: "boss",
  pursuit: { noticeRadius: 200, stopDistance: 0 },
  attackPattern: {
    type: "beam",
    range: 520,
    width: 28,
    trigger: { condition: { type: "attacking" }, chancePerThousand: 50, cooldownMs: 2000 },
    sweep: {
      range: 150,
      halfAngle: Math.PI / 4,
      multiplier: 1,
      trigger: {
        condition: { type: "attacking" },
        chancePerThousand: 80,
        cooldownMs: 2000,
        lowHealthBonus: { type: "low-health", belowPercent: 30, chancePerThousand: 150 },
      },
    },
    windupMs: 1000,
    multiplier: 1,
  },
} as const satisfies MonsterDefinition;

function centeredRectangle(x: number, y: number, width: number, height: number): Rectangle {
  return { x: x - width / 2, y: y - height / 2, width, height };
}

function tideGuardZone(id: Id<"spawn-zone">, centerY: number): SpawnZone {
  return {
    id,
    kind: tideGuard,
    count: 2,
    ...centeredRectangle(800, centerY, 160, 120),
  };
}

function priestZone(id: Id<"spawn-zone">, x: number, y: number): SpawnZone {
  return {
    id,
    kind: templePriest,
    count: 1,
    ...centeredRectangle(x, y, 120, 80),
  };
}

const arrival = { x: 800, y: 1080 } as const;
const world = { width: 1600, height: 1200 } as const;
const partitionY = 380;
const partitionHeight = 40;
export const gatekeeperHallSouthEdge = partitionY + partitionHeight / 2;

export const sunkenTemple = {
  id: "sunken-temple" as Id<"hunting-ground">,
  name: "沉沒神殿",
  recommendedLevel: 5,
  world,
  arrival,
  entrance: centeredRectangle(arrival.x, arrival.y, 240, 160),
  obstacles: [
    centeredRectangle(560, 560, 96, 96),
    centeredRectangle(1040, 560, 96, 96),
    centeredRectangle(560, 860, 96, 96),
    centeredRectangle(1040, 860, 96, 96),
    centeredRectangle(406, partitionY, 588, partitionHeight),
    centeredRectangle(1194, partitionY, 588, partitionHeight),
    centeredRectangle(640, 230, 64, 64),
    centeredRectangle(960, 230, 64, 64),
  ],
  ...standardHuntRules,
  spawnZones: [
    tideGuardZone("south-tide-guards" as Id<"spawn-zone">, 860),
    tideGuardZone("center-tide-guards" as Id<"spawn-zone">, 640),
    tideGuardZone("north-tide-guards" as Id<"spawn-zone">, 470),
    priestZone("northwest-priest" as Id<"spawn-zone">, 360, 560),
    priestZone("northeast-priest" as Id<"spawn-zone">, 1240, 560),
    priestZone("southwest-priest" as Id<"spawn-zone">, 360, 860),
    priestZone("southeast-priest" as Id<"spawn-zone">, 1240, 860),
    {
      id: "gatekeeper-hall" as Id<"spawn-zone">,
      kind: templeGatekeeper,
      count: 1,
      ...centeredRectangle(800, 230, 200, 120),
      respawnDelayMs: 600_000,
      pursuitLeashDistance: 240,
      pursuitBounds: { x: 0, y: 0, width: world.width, height: gatekeeperHallSouthEdge },
    },
  ],
} as const satisfies HuntGround;
