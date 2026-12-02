import type { Id, MonsterDefinition, Point } from "./meadow";

export interface Rectangle extends Point {
  readonly width: number;
  readonly height: number;
}

export interface SpawnZone extends Rectangle {
  readonly id: Id<"spawn-zone">;
  readonly kind: MonsterDefinition;
  readonly count: number;
}

export interface HuntGround {
  readonly id: Id<"hunting-ground">;
  readonly name: string;
  readonly world: { readonly width: number; readonly height: number };
  readonly arrival: Point;
  readonly entrance: Rectangle;
  readonly obstacles: readonly Rectangle[];
  readonly spawnZones: readonly SpawnZone[];
  readonly recommendedLevel?: number;
  readonly playerMovementSpeed: number;
  readonly pickupRadius: number;
  readonly pursuitLeashDistance: number;
  readonly respawn: { readonly delayMs: number; readonly clearance: number };
}

export function isInside({ x, y }: Point, area: Rectangle): boolean {
  return x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height;
}

export function previewHuntGround(ground: HuntGround) {
  const monsters = new Map<Id<"monster">, MonsterDefinition>();
  for (const { kind, count } of ground.spawnZones) {
    if (count > 0) monsters.set(kind.id, kind);
  }
  const drops = new Map<string, string>();
  for (const kind of monsters.values()) {
    for (const { item } of kind.drops.entries) {
      drops.set(`${item.category}:${item.id}`, item.name);
    }
  }
  return {
    id: ground.id,
    name: ground.name,
    recommendedLevel: ground.recommendedLevel,
    monsters: [...monsters.values()].map(({ name }) => name),
    drops: [...drops.values()],
  };
}

export type HuntGroundPreview = ReturnType<typeof previewHuntGround>;
