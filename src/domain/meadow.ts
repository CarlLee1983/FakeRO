declare const idBrand: unique symbol;
export type Id<Kind extends string> = string & { readonly [idBrand]: Kind };

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface MaterialDefinition {
  readonly id: Id<"material">;
  readonly name: string;
}

export const ratTail = { id: "rat-tail" as Id<"material">, name: "鼠尾" } as const;
export const beeStinger = { id: "bee-stinger" as Id<"material">, name: "蜂針" } as const;
export const materialCatalog = [ratTail, beeStinger] as const;

interface DropTable {
  readonly id: Id<"drop-table">;
  readonly entries: readonly {
    readonly material: MaterialDefinition;
    readonly chance: number;
  }[];
}

const ratDrops = {
  id: "grass-rat-drops" as Id<"drop-table">,
  entries: [{ material: ratTail, chance: 0.5 }],
} as const satisfies DropTable;

const beeDrops = {
  id: "thorn-bee-drops" as Id<"drop-table">,
  entries: [{ material: beeStinger, chance: 0.4 }],
} as const satisfies DropTable;

export interface MonsterDefinition {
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
  readonly melee?: {
    readonly range: number;
    readonly intervalMs: number;
    readonly windupMs: number;
    readonly multiplier: number;
  };
  readonly dash?: {
    readonly triggerRange: number;
    readonly windupMs: number;
    readonly durationMs: number;
    readonly speed: number;
    readonly hitRadius: number;
    readonly cooldownMs: number;
    readonly multiplier: number;
  };
  readonly pursuit: {
    readonly noticeRadius: number;
    readonly stopDistance: number;
    readonly speed: number;
  };
}

export const grassRat = {
  id: "grass-rat" as Id<"monster">,
  name: "草鼠",
  health: 16,
  attack: 5,
  defense: 0,
  reward: { baseExperience: 5, jobExperience: 2, money: 1 },
  drops: ratDrops,
  pursuit: { noticeRadius: 420, stopDistance: 32, speed: 135 },
  melee: { range: 40, intervalMs: 1500, windupMs: 500, multiplier: 1 },
} as const satisfies MonsterDefinition;

export const thornBee = {
  id: "thorn-bee" as Id<"monster">,
  name: "刺蜂",
  health: 24,
  attack: 8,
  defense: 1,
  reward: { baseExperience: 8, jobExperience: 3, money: 2 },
  drops: beeDrops,
  pursuit: { noticeRadius: 320, stopDistance: 64, speed: 150 },
  dash: {
    triggerRange: 72,
    windupMs: 600,
    durationMs: 180,
    speed: 400,
    hitRadius: 28,
    cooldownMs: 720,
    multiplier: 1,
  },
} as const satisfies MonsterDefinition;

export const meadow = {
  id: "windmill-meadow" as Id<"hunting-ground">,
  name: "風車草原",
  entrance: { x: 80, y: 506, width: 240, height: 188 },
  pickupRadius: 64,
  respawn: { delayMs: 6000, clearance: 200 },
  monsters: [grassRat, thornBee],
  materials: materialCatalog,
  spawnZones: [
    {
      id: "north-meadow" as Id<"spawn-zone">,
      kind: grassRat,
      x: 380,
      y: 325,
      width: 160,
      height: 120,
      count: 6,
    },
    {
      id: "south-meadow" as Id<"spawn-zone">,
      kind: grassRat,
      x: 380,
      y: 745,
      width: 160,
      height: 120,
      count: 6,
    },
    {
      id: "north-bees" as Id<"spawn-zone">,
      kind: thornBee,
      x: 690,
      y: 310,
      width: 180,
      height: 120,
      count: 2,
    },
    {
      id: "south-bees" as Id<"spawn-zone">,
      kind: thornBee,
      x: 650,
      y: 775,
      width: 180,
      height: 120,
      count: 2,
    },
  ],
} as const;

export function isAtEntrance({ x, y }: Point): boolean {
  const entrance = meadow.entrance;
  return (
    x >= entrance.x &&
    x <= entrance.x + entrance.width &&
    y >= entrance.y &&
    y <= entrance.y + entrance.height
  );
}
