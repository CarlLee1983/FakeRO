import type { HuntGround, SpawnZone } from "./hunting-ground";
import { leatherArmor, mineBlade, ore, oreBeetleCard } from "./items";
import { type Id, type MonsterDefinition, meadow } from "./meadow";

export const mineBeetle = {
  id: "mine-beetle" as Id<"monster">,
  name: "礦甲蟲",
  health: 52,
  attack: 13,
  defense: 4,
  reward: { baseExperience: 12, jobExperience: 5, money: 3 },
  drops: {
    id: "mine-beetle-drops" as Id<"drop-table">,
    entries: [
      { item: { category: "material", ...ore }, chance: 0.4 },
      { item: { category: "equipment", ...mineBlade }, chance: 0.08 },
      { item: { category: "card", ...oreBeetleCard }, chance: 0.02 },
    ],
  },
  temperament: "passive",
  wander: { speed: 40, pauseMinMs: 1500, pauseMaxMs: 4000, edgeMargin: 8 },
  pursuit: { stopDistance: 128, speed: 120 },
  attackPattern: {
    type: "charge",
    triggerRange: 128,
    windupMs: 800,
    durationMs: 400,
    speed: 400,
    maxDistance: 160,
    cooldownMs: 1200,
    multiplier: 1,
  },
} as const satisfies MonsterDefinition;

export const caveBat = {
  id: "cave-bat" as Id<"monster">,
  name: "穴蝠",
  health: 30,
  attack: 9,
  defense: 1,
  reward: { baseExperience: 8, jobExperience: 4, money: 2 },
  drops: {
    id: "cave-bat-drops" as Id<"drop-table">,
    entries: [
      { item: { category: "material", ...ore }, chance: 0.2 },
      { item: { category: "equipment", ...leatherArmor }, chance: 0.1 },
    ],
  },
  temperament: "aggressive",
  pursuit: { noticeRadius: 240, stopDistance: 40, speed: 160 },
  attackPattern: {
    type: "melee",
    range: 40,
    intervalMs: 1500,
    windupMs: 400,
    multiplier: 1,
    requiresSight: true,
  },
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
  playerMovementSpeed: meadow.playerMovementSpeed,
  pickupRadius: meadow.pickupRadius,
  pursuitLeashDistance: meadow.pursuitLeashDistance,
  respawn: meadow.respawn,
  spawnZones: [
    mineZone("south-beetles" as Id<"spawn-zone">, mineBeetle, 2, 800, 850),
    mineZone("west-beetles" as Id<"spawn-zone">, mineBeetle, 2, 520, 700),
    mineZone("east-beetles" as Id<"spawn-zone">, mineBeetle, 2, 1080, 700),
    mineZone("north-beetles" as Id<"spawn-zone">, mineBeetle, 2, 800, 220),
    mineZone("west-bat" as Id<"spawn-zone">, caveBat, 1, 400, 350),
    mineZone("east-bat" as Id<"spawn-zone">, caveBat, 1, 1200, 350),
    mineZone("northwest-bat" as Id<"spawn-zone">, caveBat, 1, 500, 150),
    mineZone("northeast-bat" as Id<"spawn-zone">, caveBat, 1, 1100, 150),
  ],
} as const satisfies HuntGround;
