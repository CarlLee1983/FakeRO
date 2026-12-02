import { followsTargetAroundObstacles } from "../domain/attack-pattern";
import { type HuntMonster, type HuntPositions, monsterPursuit } from "../domain/hunt";
import type { HuntGround } from "../domain/hunting-ground";
import type { Point } from "../domain/meadow";
import { routePlayerWaypoint, routeWaypoint } from "./hunt-navigation";

export interface HuntBody {
  readonly active: boolean;
  readonly body: {
    readonly center: Point;
    readonly halfWidth: number;
    readonly halfHeight: number;
  };
}

export function huntPositions(
  player: HuntBody,
  monsterBodies: ReadonlyMap<number, HuntBody>,
): HuntPositions {
  // Arcade has already resolved movement and collisions. Sprites sync in POST_UPDATE.
  const monsters: Record<number, Point> = {};
  for (const [id, sprite] of monsterBodies) {
    if (sprite.active) {
      const { x, y } = sprite.body.center;
      monsters[id] = { x, y };
    }
  }
  const { x, y } = player.body.center;
  return { player: { x, y }, monsters };
}

export function huntMonsterVelocity(
  ground: HuntGround,
  monster: HuntMonster,
  sprite: HuntBody,
  player: Point,
  stepSeconds: number,
) {
  const { center, halfWidth, halfHeight } = sprite.body;
  const { attackPattern } = monster.kind;
  const needsRoute =
    monster.returnTarget ||
    (followsTargetAroundObstacles(attackPattern) &&
      (attackPattern.type !== "beam" || monster.tracking));
  const waypoint = needsRoute
    ? routeWaypoint(ground.obstacles, center, monster.returnTarget ?? player, halfWidth, halfHeight)
    : player;
  return monsterPursuit(monster, center, player, ground, waypoint, stepSeconds);
}

export function huntPlayerVelocity(
  ground: HuntGround,
  player: HuntBody,
  destination: Point | undefined,
  stepSeconds: number,
): Point {
  if (!destination || stepSeconds <= 0) return { x: 0, y: 0 };

  const { center, halfWidth, halfHeight } = player.body;
  const waypoint = routePlayerWaypoint(ground, center, destination, halfWidth, halfHeight);
  const x = waypoint.x - center.x;
  const y = waypoint.y - center.y;
  const distance = Math.hypot(x, y);
  if (distance === 0) return { x: 0, y: 0 };

  const scale = Math.min(ground.playerMovementSpeed / distance, 1 / stepSeconds);
  return { x: x * scale, y: y * scale };
}
