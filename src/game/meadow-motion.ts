import { type HuntMonster, type HuntPositions, monsterPursuit } from "../domain/hunt";
import type { Point } from "../domain/meadow";
import { meadowReturnWaypoint } from "./meadow-navigation";

interface MeadowSprite {
  readonly active: boolean;
  readonly body: {
    readonly center: Point;
    readonly halfWidth: number;
    readonly halfHeight: number;
  };
}

export function meadowPositions(
  player: MeadowSprite,
  monsterBodies: ReadonlyMap<number, MeadowSprite>,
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

export function meadowMonsterVelocity(monster: HuntMonster, sprite: MeadowSprite, player: Point) {
  const { center, halfWidth, halfHeight } = sprite.body;
  const waypoint = monster.returnTarget
    ? meadowReturnWaypoint(center, monster.returnTarget, halfWidth, halfHeight)
    : undefined;
  return monsterPursuit(monster, center, player, waypoint);
}
