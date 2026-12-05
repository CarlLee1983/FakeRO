import type { GroundDrop } from "../domain/hunt";
import { crossesInterior, type HuntGround } from "../domain/hunting-ground";
import type { Point } from "../domain/meadow";
import { routePlayerWaypoint, standablePoint } from "./hunt-navigation";

export const pickupSearchRadius = 3 * 32;

export function nearestGroundDrop(
  player: Point,
  drops: Iterable<GroundDrop>,
): GroundDrop | undefined {
  let nearest: GroundDrop | undefined;
  let distance = pickupSearchRadius;
  for (const drop of drops) {
    const next = Math.hypot(drop.position.x - player.x, drop.position.y - player.y);
    if (next > distance || (next === distance && nearest)) continue;
    nearest = drop;
    distance = next;
  }
  return nearest;
}

export function canReachDrop(ground: HuntGround, player: Point, { position }: GroundDrop): boolean {
  return (
    Math.hypot(position.x - player.x, position.y - player.y) <= ground.pickupRadius &&
    !ground.obstacles.some((obstacle) => crossesInterior(player, position, obstacle))
  );
}

export function pickupDestination(
  ground: HuntGround,
  player: Point,
  drop: GroundDrop,
  halfWidth: number,
  halfHeight: number,
): Point | undefined {
  if (canReachDrop(ground, player, drop)) return player;
  const destination = standablePoint(ground, drop.position, halfWidth, halfHeight);
  if (!canReachDrop(ground, destination, drop)) return undefined;
  const waypoint = routePlayerWaypoint(ground, player, destination, halfWidth, halfHeight);
  return waypoint.x !== player.x || waypoint.y !== player.y ? destination : undefined;
}
