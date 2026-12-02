import {
  type HuntGround,
  type Rectangle,
  type SpawnZone,
  standardHuntRules,
} from "./hunting-ground";
import { leatherArmor, ore, redPotion, tideBlade, tidePriestCard } from "./items";
import type { Id, MonsterDefinition } from "./meadow";

export const tideGuard = {
  id: "tide-guard" as Id<"monster">,
  name: "潮衛",
  health: 68,
  attack: 16,
  defense: 4,
  reward: { baseExperience: 18, jobExperience: 6, money: 4 },
  drops: {
    id: "tide-guard-drops" as Id<"drop-table">,
    entries: [
      { item: { category: "equipment", ...leatherArmor }, chance: 0.12 },
      { item: { category: "equipment", ...tideBlade }, chance: 0.05 },
    ],
  },
  temperament: "passive",
  wander: { speed: 40, pauseMinMs: 1500, pauseMaxMs: 4000, edgeMargin: 8 },
  pursuit: { stopDistance: 40, speed: 100 },
  attackPattern: { type: "melee", range: 40, intervalMs: 1500, windupMs: 600, multiplier: 1 },
} as const satisfies MonsterDefinition;

export const templePriest = {
  id: "temple-priest" as Id<"monster">,
  name: "祭司",
  health: 42,
  attack: 18,
  defense: 1,
  reward: { baseExperience: 16, jobExperience: 7, money: 4 },
  drops: {
    id: "temple-priest-drops" as Id<"drop-table">,
    entries: [
      { item: { category: "consumable", ...redPotion }, chance: 0.2 },
      { item: { category: "card", ...tidePriestCard }, chance: 0.03 },
    ],
  },
  temperament: "aggressive",
  wander: { speed: 40, pauseMinMs: 1500, pauseMaxMs: 4000, edgeMargin: 8 },
  pursuit: { noticeRadius: 360 },
  attackPattern: {
    type: "beam",
    range: 420,
    width: 16,
    intervalMs: 2000,
    windupMs: 1000,
    multiplier: 1,
  },
} as const satisfies MonsterDefinition;

export const templeGatekeeper = {
  id: "temple-gatekeeper" as Id<"monster">,
  name: "守門者",
  health: 320,
  attack: 22,
  defense: 5,
  reward: { baseExperience: 80, jobExperience: 30, money: 25 },
  drops: {
    id: "temple-gatekeeper-drops" as Id<"drop-table">,
    entries: [
      { item: { category: "equipment", ...tideBlade }, chance: 0.35 },
      { item: { category: "material", ...ore }, chance: 1, quantity: 3 },
    ],
  },
  temperament: "aggressive",
  pursuit: { noticeRadius: 200, stopDistance: 0, speed: 80 },
  attackPattern: {
    type: "beam",
    range: 520,
    width: 28,
    sweep: { range: 150, halfAngle: Math.PI / 4, multiplier: 1 },
    intervalMs: 2000,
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
      respawnDelayMs: 60_000,
      pursuitLeashDistance: 240,
      pursuitBounds: { x: 0, y: 0, width: world.width, height: gatekeeperHallSouthEdge },
    },
  ],
} as const satisfies HuntGround;
