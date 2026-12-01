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
  readonly drops: readonly {
    readonly material: MaterialDefinition;
    readonly chance: number;
  }[];
  readonly melee?: {
    readonly range: number;
    readonly intervalMs: number;
    readonly windupMs: number;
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
  drops: [{ material: ratTail, chance: 0.5 }],
  pursuit: { noticeRadius: 420, stopDistance: 32, speed: 135 },
  melee: { range: 40, intervalMs: 1500, windupMs: 500, multiplier: 1 },
} as const satisfies MonsterDefinition;

export const meadow = {
  id: "windmill-meadow" as Id<"hunting-ground">,
  name: "風車草原",
  entrance: { x: 80, y: 506, width: 240, height: 188 },
  monsters: [grassRat, { id: "thorn-bee" as Id<"monster">, name: "刺蜂" }],
  materials: [ratTail, beeStinger],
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
