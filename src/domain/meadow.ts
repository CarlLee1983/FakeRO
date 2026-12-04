import type { AttackPattern } from "./attack-pattern";
import type { AttackType } from "./damage";
import { type HuntGround, type SpawnZone, standardHuntRules } from "./hunting-ground";
import { beeStinger, grassRatCard, ratTail, shortBlade } from "./items";

import type { DropTable } from "./monster-loot";
import { flee, hit, type Stats, softDef } from "./stats";

export { beeStinger, ratTail } from "./items";

declare const idBrand: unique symbol;
export type Id<Kind extends string> = string & { readonly [idBrand]: Kind };

export interface Point {
  readonly x: number;
  readonly y: number;
}

const ratDrops = {
  id: "grass-rat-drops" as Id<"drop-table">,
  entries: [
    { item: { category: "material", ...ratTail }, chancePerTenThousand: 6000 },
    { item: { category: "card", ...grassRatCard }, chancePerTenThousand: 13 },
  ],
} as const satisfies DropTable;

const beeDrops = {
  id: "thorn-bee-drops" as Id<"drop-table">,
  entries: [
    { item: { category: "material", ...beeStinger }, chancePerTenThousand: 6500 },
    { item: { category: "equipment", ...shortBlade }, chancePerTenThousand: 200 },
  ],
} as const satisfies DropTable;

interface MonsterBase {
  readonly id: Id<"monster">;
  readonly name: string;
  readonly health: number;
  readonly level: number;
  readonly stats: Stats;
  readonly attackRange: { readonly min: number; readonly max: number };
  readonly hardDef: number;
  readonly hardMdef: number;
  readonly attackDistance: number;
  readonly attackIntervalMs: number;
  readonly basicAttackType?: AttackType;
  readonly basicAttackRequiresSight?: true;
  readonly element:
    | "neutral"
    | "water"
    | "earth"
    | "fire"
    | "wind"
    | "poison"
    | "holy"
    | "dark"
    | "ghost"
    | "undead";
  readonly elementLevel: 1 | 2 | 3 | 4;
  readonly size: "small" | "medium" | "large";
  readonly movementDelayMs: number;
  readonly reward: {
    readonly baseExperience: number;
    readonly jobExperience: number;
  };
  readonly drops: DropTable;
  readonly attackPattern: AttackPattern;
}

interface WanderRules {
  readonly speed: number;
  readonly pauseMinMs: number;
  readonly pauseMaxMs: number;
  readonly edgeMargin: number;
}

interface PassiveTemperament {
  readonly temperament: "passive";
  readonly wander: WanderRules;
  /** 被動怪激怒後不看距離，所以沒有察覺半徑。 */
  readonly pursuit: { readonly stopDistance: number };
}

type AggressiveTemperament = { readonly temperament: "aggressive" | "boss" } & (
  | {
      readonly pursuit: {
        readonly noticeRadius: number;
        readonly stopDistance: number;
      };
      readonly wander?: never;
    }
  | {
      readonly pursuit: { readonly noticeRadius: number };
      readonly wander: WanderRules;
    }
);

export type MonsterDefinition = MonsterBase & (PassiveTemperament | AggressiveTemperament);

export function monsterCombatStats({ level, stats }: Pick<MonsterDefinition, "level" | "stats">) {
  return {
    hit: hit(level, stats.dex),
    flee: flee(level, stats.agi),
    softDef: softDef(stats.vit),
  };
}

export const grassRat = {
  id: "grass-rat" as Id<"monster">,
  name: "草鼠",
  health: 16,
  level: 3,
  stats: { str: 2, agi: 2, vit: 2, int: 1, dex: 2, luk: 1 },
  attackRange: { min: 3, max: 5 },
  hardDef: 0,
  hardMdef: 0,
  attackDistance: 40,
  attackIntervalMs: 1500,
  element: "neutral",
  elementLevel: 1,
  size: "small",
  movementDelayMs: 250,
  reward: { baseExperience: 5, jobExperience: 5 },
  drops: ratDrops,
  temperament: "passive",
  wander: { speed: 40, pauseMinMs: 1500, pauseMaxMs: 4000, edgeMargin: 8 },
  pursuit: { stopDistance: 32 },
  attackPattern: { type: "none" },
} as const satisfies MonsterDefinition;

export const thornBee = {
  id: "thorn-bee" as Id<"monster">,
  name: "刺蜂",
  health: 24,
  level: 7,
  stats: { str: 4, agi: 9, vit: 2, int: 1, dex: 5, luk: 2 },
  attackRange: { min: 6, max: 8 },
  hardDef: 1,
  hardMdef: 1,
  attackDistance: 40,
  attackIntervalMs: 1320,
  element: "neutral",
  elementLevel: 1,
  size: "small",
  movementDelayMs: 200,
  reward: { baseExperience: 8, jobExperience: 8 },
  drops: beeDrops,
  temperament: "passive",
  wander: { speed: 40, pauseMinMs: 1500, pauseMaxMs: 4000, edgeMargin: 8 },
  pursuit: { stopDistance: 40 },
  attackPattern: {
    type: "dash",
    triggerRange: 72,
    windupMs: 600,
    durationMs: 180,
    speed: 400,
    hitRadius: 28,
    trigger: { condition: { type: "chasing" }, chancePerThousand: 50, cooldownMs: 3000 },
    multiplier: 1,
  },
} as const satisfies MonsterDefinition;

export const eastBeesZoneId = "east-bees" as Id<"spawn-zone">;

export const northwestRats = {
  id: "northwest-rats" as Id<"spawn-zone">,
  kind: grassRat,
  x: 380,
  y: 170,
  width: 200,
  height: 160,
  count: 2,
} as const satisfies SpawnZone;

export const northeastRats = {
  id: "northeast-rats" as Id<"spawn-zone">,
  kind: grassRat,
  x: 1230,
  y: 170,
  width: 200,
  height: 160,
  count: 2,
} as const satisfies SpawnZone;

export const southwestRats = {
  id: "southwest-rats" as Id<"spawn-zone">,
  kind: grassRat,
  x: 380,
  y: 830,
  width: 200,
  height: 160,
  count: 2,
} as const satisfies SpawnZone;

export const southeastRats = {
  id: "southeast-rats" as Id<"spawn-zone">,
  kind: grassRat,
  x: 1000,
  y: 850,
  width: 200,
  height: 160,
  count: 2,
} as const satisfies SpawnZone;

export const eastBees = {
  id: eastBeesZoneId,
  kind: thornBee,
  x: 1250,
  y: 420,
  width: 200,
  height: 160,
  count: 1,
} as const satisfies SpawnZone;

export const southeastBees = {
  id: "southeast-bees" as Id<"spawn-zone">,
  kind: thornBee,
  x: 1300,
  y: 920,
  width: 200,
  height: 160,
  count: 1,
} as const satisfies SpawnZone;

export const meadow = {
  id: "windmill-meadow" as Id<"hunting-ground">,
  name: "風車草原",
  recommendedLevel: 1,
  world: { width: 1600, height: 1200 },
  arrival: { x: 200, y: 600 },
  obstacles: [
    { x: 576, y: 460, width: 448, height: 280 },
    { x: 1248, y: 786, width: 112, height: 88 },
    { x: 1088, y: 280, width: 108, height: 96 },
  ],
  entrance: { x: 80, y: 506, width: 240, height: 188 },
  ...standardHuntRules,
  spawnZones: [northwestRats, northeastRats, southwestRats, southeastRats, eastBees, southeastBees],
} as const satisfies HuntGround;
