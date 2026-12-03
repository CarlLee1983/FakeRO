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

function isOverCurledMonster(dx: number, dy: number): boolean {
  // Keep the curled footprint that lets players click exposed drops at its corners.
  return Math.hypot(dx / 9.5, dy / 7.5) <= 1;
}

function monsterAtPoint(
  point: Point,
  monsterBodies: ReadonlyMap<number, HuntBody>,
  overDrop: boolean,
  isCurled?: (id: number) => boolean,
  visualBounds?: ReadonlyMap<number, VisualBounds>,
): number | undefined {
  const padding = overDrop ? 0 : monsterHitPadding;
  let target: number | undefined;
  let nearest = Infinity;
  for (const [id, { active, body }] of monsterBodies) {
    if (!active) continue;
    const dx = point.x - body.center.x;
    const dy = point.y - body.center.y;
    let hit: boolean;
    if (overDrop && isCurled?.(id)) {
      // Curled monster with ground drop: preserve the compact ellipse so the
      // drop at the corner is still reachable. (#72, #120)
      hit = isOverCurledMonster(dx, dy);
    } else {
      const vb = visualBounds?.get(id);
      if (vb !== undefined) {
        // Use the visible sprite frame bounds (pivot at foot = body.center). (#120)
        hit =
          Math.abs(dx) <= vb.halfWidth + padding &&
          dy >= -(vb.topOffset + padding) &&
          dy <= vb.bottomOffset + padding;
      } else {
        // Fallback: physics collision box + padding.
        hit = Math.abs(dx) <= body.halfWidth + padding && Math.abs(dy) <= body.halfHeight + padding;
      }
    }
    if (!hit) continue;
    const distance = Math.hypot(dx, dy);
    if (distance < nearest) {
      target = id;
      nearest = distance;
    }
  }
  return target;
}

function isOverDrop(point: Point, drops: Iterable<GroundDrop>): boolean {
  for (const { item, position } of drops) {
    const distance = Math.hypot(point.x - position.x, point.y - position.y);
    if (distance <= groundDropRadius(item) + groundDropStrokeWidth / 2) return true;
  }
  return false;
}

export function resolveHuntPointer(
  ground: HuntGround,
  player: HuntBody,
  monsterBodies: ReadonlyMap<number, HuntBody>,
  point: Point,
  mode: "click" | "follow" = "click",
  groundDrops: Iterable<GroundDrop> = [],
  isCurled?: (id: number) => boolean,
  visualBounds?: ReadonlyMap<number, VisualBounds>,
): { lockTarget: number } | { moveTo: Point } {
  if (mode === "click") {
    // Use the padded visible sprite area for targeting. Ground drops bypass the padding.
    const target = monsterAtPoint(
      point,
      monsterBodies,
      isOverDrop(point, groundDrops),
      isCurled,
      visualBounds,
    );
    if (target !== undefined) return { lockTarget: target };
  }

  const { halfWidth, halfHeight } = player.body;
  return { moveTo: standablePoint(ground, point, halfWidth, halfHeight) };
}
