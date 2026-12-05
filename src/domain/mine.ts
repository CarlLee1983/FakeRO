import { type HuntGround, type SpawnZone, standardHuntRules } from "./hunting-ground";
import { ironShieldS1, leatherArmorS1, mineBladeS1, ore, oreBeetleCard } from "./items";
import type { Id, MonsterDefinition } from "./meadow";

export const mineBeetle = {
  id: "mine-beetle" as Id<"monster">,
  name: "礦甲蟲",
  health: 52,
  level: 15,
  stats: { str: 8, agi: 4, vit: 14, int: 2, dex: 7, luk: 3 },
  attackRange: { min: 10, max: 13 },
  hardDef: 4,
  hardMdef: 3,
  attackDistance: 40,
  attackIntervalMs: 2000,
  element: "earth",
  elementLevel: 2,
  size: "medium",
  movementDelayMs: 400,
  reward: { baseExperience: 12, jobExperience: 8 },
  drops: {
    id: "mine-beetle-drops" as Id<"drop-table">,
    entries: [
      { item: { category: "material", ...ore }, chancePerTenThousand: 6500 },
      { item: { category: "equipment", ...mineBladeS1 }, chancePerTenThousand: 150 },
      { item: { category: "card", ...oreBeetleCard }, chancePerTenThousand: 40 },
      { item: { category: "equipment", ...ironShieldS1 }, chancePerTenThousand: 100 },
    ],
  },
  temperament: "passive",
  wander: { speed: 40, pauseMinMs: 1500, pauseMaxMs: 4000, edgeMargin: 8 },
  pursuit: { stopDistance: 40 },
  attackPattern: {
    type: "charge",
    triggerRange: 128,
    windupMs: 800,
    durationMs: 400,
    speed: 400,
    maxDistance: 160,
    trigger: {
      condition: { type: "chasing", beyond: 64 },
      chancePerThousand: 30,
      cooldownMs: 5000,
    },
    multiplier: 1,
  },
} as const satisfies MonsterDefinition;

export const caveBat = {
  id: "cave-bat" as Id<"monster">,
  name: "穴蝠",
  health: 30,
  level: 12,
  stats: { str: 5, agi: 14, vit: 3, int: 2, dex: 7, luk: 2 },
  attackRange: { min: 7, max: 9 },
  hardDef: 1,
  hardMdef: 2,
  attackDistance: 40,
  attackIntervalMs: 1500,
  element: "dark",
  elementLevel: 1,
  size: "small",
  movementDelayMs: 120,
  reward: { baseExperience: 8, jobExperience: 5 },
  drops: {
    id: "cave-bat-drops" as Id<"drop-table">,
    entries: [
      { item: { category: "material", ...ore }, chancePerTenThousand: 5500 },
      { item: { category: "equipment", ...leatherArmorS1 }, chancePerTenThousand: 150 },
    ],
  },
  temperament: "aggressive",
  pursuit: { noticeRadius: 240, stopDistance: 40 },
  basicAttackRequiresSight: true,
  attackPattern: { type: "none" },
} as const satisfies MonsterDefinition;

function mineZone(
  id: Id<"spawn-zone">,
  kind: MonsterDefinition,
  count: number,
  centerX: number,
  centerY: number,
): SpawnZone {
  return {
    id,
    kind,
    x: centerX - 80,
    y: centerY - 60,
    width: 160,
    height: 120,
    count,
  };
}

export const southBeetlesZoneId = "south-beetles" as Id<"spawn-zone">;

export const abandonedMine = {
  id: "abandoned-mine" as Id<"hunting-ground">,
  name: "廢棄礦坑",
  recommendedLevel: 3,
  world: { width: 1600, height: 1200 },
  arrival: { x: 800, y: 1080 },
  entrance: { x: 680, y: 1000, width: 240, height: 160 },
  obstacles: [
    { x: 688, y: 400, width: 224, height: 320 },
    { x: 424, y: 474, width: 112, height: 112 },
    { x: 1064, y: 474, width: 112, height: 112 },
  ],
  ...standardHuntRules,
  spawnZones: [
    mineZone(southBeetlesZoneId, mineBeetle, 2, 800, 850),
    mineZone("west-beetles" as Id<"spawn-zone">, mineBeetle, 2, 520, 700),
    mineZone("east-beetles" as Id<"spawn-zone">, mineBeetle, 2, 1080, 700),
    mineZone("north-beetles" as Id<"spawn-zone">, mineBeetle, 2, 800, 220),
    mineZone("west-bat" as Id<"spawn-zone">, caveBat, 1, 400, 350),
    mineZone("east-bat" as Id<"spawn-zone">, caveBat, 1, 1200, 350),
    mineZone("northwest-bat" as Id<"spawn-zone">, caveBat, 1, 500, 150),
    mineZone("northeast-bat" as Id<"spawn-zone">, caveBat, 1, 1100, 150),
  ],
} as const satisfies HuntGround;
