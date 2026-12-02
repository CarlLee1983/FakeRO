import type { GroundDrop } from "../domain/hunt";
import type { HuntGround } from "../domain/hunting-ground";
import { type DropItem, isRareDrop } from "../domain/items";
import type { Point } from "../domain/meadow";
import type { HuntBody } from "./hunt-motion";
import { standablePoint } from "./hunt-navigation";

const monsterHitPadding = 8;
export const groundDropStrokeWidth = 2;
type SpriteHitTest = (id: number, point: Point) => boolean;

export function groundDropRadius(item: DropItem): number {
  return isRareDrop(item) ? 9 : 6;
}

function isOverCurledMonster(dx: number, dy: number): boolean {
  // Keep the curled footprint that lets players click exposed drops at its corners.
  return Math.hypot(dx / 9.5, dy / 7.5) <= 1;
}

function monsterAtPoint(
  point: Point,
  monsterBodies: ReadonlyMap<number, HuntBody>,
  overDrop: boolean,
  hitsSprite?: SpriteHitTest,
  isCurled?: (id: number) => boolean,
): number | undefined {
  const padding = overDrop ? 0 : monsterHitPadding;
  let target: number | undefined;
  let nearest = Infinity;
  for (const [id, { active, body }] of monsterBodies) {
    if (!active) continue;
    const dx = point.x - body.center.x;
    const dy = point.y - body.center.y;
    const hit =
      overDrop && isCurled?.(id)
        ? isOverCurledMonster(dx, dy)
        : Math.abs(dx) <= body.halfWidth + padding && Math.abs(dy) <= body.halfHeight + padding;
    if (!hit && (overDrop || !hitsSprite?.(id, point))) continue;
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
  hitsSprite?: SpriteHitTest,
  isCurled?: (id: number) => boolean,
): { lockTarget: number } | { moveTo: Point } {
  if (mode === "click") {
    // The visible sprite extends the pointer hit area except where a ground drop has priority.
    const target = monsterAtPoint(
      point,
      monsterBodies,
      isOverDrop(point, groundDrops),
      hitsSprite,
      isCurled,
    );
    if (target !== undefined) return { lockTarget: target };
  }

  const { halfWidth, halfHeight } = player.body;
  return { moveTo: standablePoint(ground, point, halfWidth, halfHeight) };
}
