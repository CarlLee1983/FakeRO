import {
  type HuntGround,
  type Rectangle,
  type SpawnZone,
  standardHuntRules,
} from "./hunting-ground";
import { leatherArmor, tideBlade } from "./items";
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
  attackTypes: ["melee"],
  attackPattern: { type: "melee", range: 40, intervalMs: 1500, windupMs: 600, multiplier: 1 },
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

const arrival = { x: 800, y: 1080 } as const;

export const sunkenTemple = {
  id: "sunken-temple" as Id<"hunting-ground">,
  name: "沉沒神殿",
  recommendedLevel: 5,
  world: { width: 1600, height: 1200 },
  arrival,
  entrance: centeredRectangle(arrival.x, arrival.y, 240, 160),
  obstacles: [
    centeredRectangle(560, 560, 96, 96),
    centeredRectangle(1040, 560, 96, 96),
    centeredRectangle(560, 860, 96, 96),
    centeredRectangle(1040, 860, 96, 96),
    centeredRectangle(406, 380, 588, 40),
    centeredRectangle(1194, 380, 588, 40),
    centeredRectangle(640, 230, 64, 64),
    centeredRectangle(960, 230, 64, 64),
  ],
  ...standardHuntRules,
  spawnZones: [
    tideGuardZone("south-tide-guards" as Id<"spawn-zone">, 860),
    tideGuardZone("center-tide-guards" as Id<"spawn-zone">, 640),
    tideGuardZone("north-tide-guards" as Id<"spawn-zone">, 470),
  ],
} as const satisfies HuntGround;
