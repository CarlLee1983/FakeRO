import type { Id, MonsterDefinition, Point } from "./meadow";

export interface Rectangle extends Point {
  readonly width: number;
  readonly height: number;
}

export interface SpawnZone extends Rectangle {
  readonly id: Id<"spawn-zone">;
  readonly kind: MonsterDefinition;
  readonly count: number;
  readonly respawnDelayMs?: number;
  readonly pursuitLeashDistance?: number;
  readonly pursuitBounds?: Rectangle;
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
  readonly respawnMonsters?: false;
}

export function movementSpeed(msPerCell: number): number {
  return (32 * 1000) / msPerCell;
}

export const standardHuntRules = {
  playerMovementSpeed: movementSpeed(150),
  pickupRadius: 64,
  pursuitLeashDistance: 480,
  respawn: { delayMs: 10_000, clearance: 200 },
} as const;

export function isInside({ x, y }: Point, area: Rectangle): boolean {
  return x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height;
}

export function isWithinPursuitBounds(
  ground: HuntGround,
  zoneId: SpawnZone["id"],
  point: Point,
): boolean {
  const bounds = ground.spawnZones.find(({ id }) => id === zoneId)?.pursuitBounds;
  return !bounds || isInside(point, bounds);
}

function crossingTimes(start: number, end: number, min: number, max: number): [number, number] {
  if (start === end) {
    return start > min && start < max ? [-Infinity, Infinity] : [Infinity, -Infinity];
  }
  const first = (min - start) / (end - start);
  const last = (max - start) / (end - start);
  return [Math.min(first, last), Math.max(first, last)];
}

export function firstInteriorFraction(
  start: Point,
  end: Point,
  area: Rectangle,
): number | undefined {
  const [enterX, leaveX] = crossingTimes(start.x, end.x, area.x, area.x + area.width);
  const [enterY, leaveY] = crossingTimes(start.y, end.y, area.y, area.y + area.height);
  const entry = Math.max(0, enterX, enterY);
  return entry < Math.min(1, leaveX, leaveY) ? entry : undefined;
}

export function crossesInterior(start: Point, end: Point, area: Rectangle): boolean {
  return firstInteriorFraction(start, end, area) !== undefined;
}

export function huntGroundMonsters(ground: HuntGround) {
  const monsters = new Map<Id<"monster">, MonsterDefinition>();
  for (const { kind, count } of ground.spawnZones) {
    if (count > 0) monsters.set(kind.id, kind);
  }
  return [...monsters.values()];
}

export function previewHuntGround(ground: HuntGround) {
  const monsters = huntGroundMonsters(ground);
  const drops = new Map<string, string>();
  for (const kind of monsters) {
    for (const { item } of kind.drops.entries) {
      drops.set(`${item.category}:${item.id}`, item.name);
    }
  }
  return {
    id: ground.id,
    name: ground.name,
    recommendedLevel: ground.recommendedLevel,
    monsters: monsters.map(({ name }) => name),
    drops: [...drops.values()],
  };
}

export type HuntGroundPreview = ReturnType<typeof previewHuntGround>;
