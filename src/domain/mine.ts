import type { HuntGround, SpawnZone } from "./hunting-ground";
import { mineBlade, ore, oreBeetleCard } from "./items";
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

function beetleZone(id: Id<"spawn-zone">, centerX: number, centerY: number): SpawnZone {
  return {
    id,
    kind: mineBeetle,
    x: centerX - 80,
    y: centerY - 60,
    width: 160,
    height: 120,
    count: 2,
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
    beetleZone("south-beetles" as Id<"spawn-zone">, 800, 850),
    beetleZone("west-beetles" as Id<"spawn-zone">, 520, 700),
    beetleZone("east-beetles" as Id<"spawn-zone">, 1080, 700),
    beetleZone("north-beetles" as Id<"spawn-zone">, 800, 220),
  ],
} as const satisfies HuntGround;
