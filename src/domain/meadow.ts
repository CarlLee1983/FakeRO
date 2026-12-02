import type { BeamRules } from "./beam";
import type { AttackType } from "./damage";
import { type HuntGround, standardHuntRules } from "./hunting-ground";
import { beeStinger, type DropItem, grassRatCard, ratTail, shortBlade } from "./items";

export { beeStinger, ratTail } from "./items";

declare const idBrand: unique symbol;
export type Id<Kind extends string> = string & { readonly [idBrand]: Kind };

export interface Point {
  readonly x: number;
  readonly y: number;
}

interface DropTable {
  readonly id: Id<"drop-table">;
  readonly entries: readonly {
    readonly item: DropItem;
    readonly chance: number;
    readonly quantity?: number;
  }[];
}

const ratDrops = {
  id: "grass-rat-drops" as Id<"drop-table">,
  entries: [
    { item: { category: "material", ...ratTail }, chance: 0.5 },
    { item: { category: "card", ...grassRatCard }, chance: 0.02 },
  ],
} as const satisfies DropTable;

const beeDrops = {
  id: "thorn-bee-drops" as Id<"drop-table">,
  entries: [
    { item: { category: "material", ...beeStinger }, chance: 0.4 },
    { item: { category: "equipment", ...shortBlade }, chance: 0.08 },
  ],
} as const satisfies DropTable;

interface MonsterBase {
  readonly id: Id<"monster">;
  readonly name: string;
  readonly health: number;
  readonly attack: number;
  readonly defense: number;
  readonly reward: {
    readonly baseExperience: number;
    readonly jobExperience: number;
    readonly money: number;
  };
  readonly drops: DropTable;
  readonly attackTypes: readonly [AttackType, ...AttackType[]];
  readonly attackPattern:
    | BeamRules
    | {
        readonly type: "melee";
        readonly range: number;
        readonly intervalMs: number;
        readonly requiresSight?: true;
        readonly windupMs: number;
        readonly multiplier: number;
      }
    | {
        readonly type: "dash";
        readonly triggerRange: number;
        readonly windupMs: number;
        readonly durationMs: number;
        readonly speed: number;
        readonly hitRadius: number;
        readonly cooldownMs: number;
        readonly multiplier: number;
      }
    | {
        readonly type: "charge";
        readonly triggerRange: number;
        readonly windupMs: number;
        readonly durationMs: number;
        readonly speed: number;
        readonly maxDistance: number;
        readonly cooldownMs: number;
        readonly multiplier: number;
      };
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
  readonly pursuit: { readonly stopDistance: number; readonly speed: number };
}

type AggressiveTemperament = { readonly temperament: "aggressive" } & (
  | {
      readonly pursuit: {
        readonly noticeRadius: number;
        readonly stopDistance: number;
        readonly speed: number;
      };
      readonly wander?: never;
    }
  | {
      readonly pursuit: { readonly noticeRadius: number };
      readonly wander: WanderRules;
    }
);

export type MonsterDefinition = MonsterBase & (PassiveTemperament | AggressiveTemperament);

export const grassRat = {
  id: "grass-rat" as Id<"monster">,
  name: "草鼠",
  health: 16,
  attack: 5,
  defense: 0,
  reward: { baseExperience: 5, jobExperience: 2, money: 1 },
  drops: ratDrops,
  temperament: "passive",
  wander: { speed: 40, pauseMinMs: 1500, pauseMaxMs: 4000, edgeMargin: 8 },
  pursuit: { stopDistance: 32, speed: 135 },
  attackTypes: ["melee"],
  attackPattern: { type: "melee", range: 40, intervalMs: 1500, windupMs: 500, multiplier: 1 },
} as const satisfies MonsterDefinition;

export const thornBee = {
  id: "thorn-bee" as Id<"monster">,
  name: "刺蜂",
  health: 24,
  attack: 8,
  defense: 1,
  reward: { baseExperience: 8, jobExperience: 3, money: 2 },
  drops: beeDrops,
  temperament: "aggressive",
  pursuit: { noticeRadius: 320, stopDistance: 64, speed: 150 },
  attackTypes: ["melee"],
  attackPattern: {
    type: "dash",
    triggerRange: 72,
    windupMs: 600,
    durationMs: 180,
    speed: 400,
    hitRadius: 28,
    cooldownMs: 720,
    multiplier: 1,
  },
} as const satisfies MonsterDefinition;

export const eastBeesZoneId = "east-bees" as Id<"spawn-zone">;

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
  spawnZones: [
    {
      id: "northwest-rats" as Id<"spawn-zone">,
      kind: grassRat,
      x: 380,
      y: 170,
      width: 200,
      height: 160,
      count: 2,
    },
    {
      id: "northeast-rats" as Id<"spawn-zone">,
      kind: grassRat,
      x: 1230,
      y: 170,
      width: 200,
      height: 160,
      count: 2,
    },
    {
      id: "southwest-rats" as Id<"spawn-zone">,
      kind: grassRat,
      x: 380,
      y: 830,
      width: 200,
      height: 160,
      count: 2,
    },
    {
      id: "southeast-rats" as Id<"spawn-zone">,
      kind: grassRat,
      x: 1000,
      y: 850,
      width: 200,
      height: 160,
      count: 2,
    },
    {
      id: eastBeesZoneId,
      kind: thornBee,
      x: 1250,
      y: 420,
      width: 200,
      height: 160,
      count: 1,
    },
    {
      id: "southeast-bees" as Id<"spawn-zone">,
      kind: thornBee,
      x: 1300,
      y: 920,
      width: 200,
      height: 160,
      count: 1,
    },
  ],
} as const satisfies HuntGround;
