import type { GroundDrop } from "../domain/hunt";
import type { HuntGround } from "../domain/hunting-ground";
import { type DropItem, isRareDrop } from "../domain/items";
import type { Point } from "../domain/meadow";
import type { HuntBody } from "./hunt-motion";
import { standablePoint } from "./hunt-navigation";

const monsterHitPadding = 8;
export const groundDropStrokeWidth = 2;

export function groundDropRadius(item: DropItem): number {
  return isRareDrop(item) ? 9 : 6;
}

/** Visual sprite bounds relative to the foot pivot (body.center). */
export interface VisualBounds {
  /** Half the sprite display width. */
  readonly halfWidth: number;
  /** Pixels above body.center to sprite top (always positive). */
  readonly topOffset: number;
  /** Pixels below body.center to sprite bottom (always positive). */
  readonly bottomOffset: number;
}

function monsterAtPoint(
  point: Point,
  monsterBodies: ReadonlyMap<number, HuntBody>,
  visualBounds?: ReadonlyMap<number, VisualBounds>,
): number | undefined {
  const padding = monsterHitPadding;
  let target: number | undefined;
  let nearest = Infinity;
  for (const [id, { active, body }] of monsterBodies) {
    if (!active) continue;
    const dx = point.x - body.center.x;
    const dy = point.y - body.center.y;
    const bounds = visualBounds?.get(id);
    const hit = bounds
      ? Math.abs(dx) <= bounds.halfWidth + padding &&
        dy >= -(bounds.topOffset + padding) &&
        dy <= bounds.bottomOffset + padding
      : Math.abs(dx) <= body.halfWidth + padding && Math.abs(dy) <= body.halfHeight + padding;
    if (!hit) continue;
    const distance = Math.hypot(dx, dy);
    if (distance < nearest) {
      target = id;
      nearest = distance;
    }
  }
  return target;
}

function groundDropAtPoint(point: Point, drops: Iterable<GroundDrop>): GroundDrop | undefined {
  let nearest: GroundDrop | undefined;
  let distance = Infinity;
  for (const drop of drops) {
    const next = Math.hypot(point.x - drop.position.x, point.y - drop.position.y);
    if (next > groundDropRadius(drop.item) + groundDropStrokeWidth / 2 || next >= distance)
      continue;
    nearest = drop;
    distance = next;
  }
  return nearest;
}

export function resolveHuntPointer(
  ground: HuntGround,
  player: HuntBody,
  monsterBodies: ReadonlyMap<number, HuntBody>,
  point: Point,
  mode: "click" | "follow" = "click",
  groundDrops: Iterable<GroundDrop> = [],
  visualBounds?: ReadonlyMap<number, VisualBounds>,
): { pickup: GroundDrop } | { lockTarget: number } | { moveTo: Point } {
  if (mode === "click") {
    const drop = groundDropAtPoint(point, groundDrops);
    if (drop) return { pickup: drop };
    const target = monsterAtPoint(point, monsterBodies, visualBounds);
    if (target !== undefined) return { lockTarget: target };
  }

  const { halfWidth, halfHeight } = player.body;
  return { moveTo: standablePoint(ground, point, halfWidth, halfHeight) };
}
