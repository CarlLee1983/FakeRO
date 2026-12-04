import type { HuntMonster } from "./hunt";
import { type HuntGround, isInside } from "./hunting-ground";
import type { Point } from "./meadow";
import { canWander } from "./wander";

export function advanceMonsterReturn(
  monster: HuntMonster,
  position: Point | undefined,
  ground: HuntGround,
  player?: Point,
): HuntMonster {
  if (monster.health <= 0 || !position || canWander(monster)) return monster;
  const zone = ground.spawnZones.find(({ id }) => id === monster.spawnZoneId);
  if (!zone) return monster;

  if (monster.returnTarget) {
    return isInside(position, zone) ? { ...monster, returnTarget: undefined } : monster;
  }

  const center = { x: zone.x + zone.width / 2, y: zone.y + zone.height / 2 };
  const distanceSquared = (position.x - center.x) ** 2 + (position.y - center.y) ** 2;
  const leashDistance = zone.pursuitLeashDistance ?? ground.pursuitLeashDistance;
  const bounds = zone.pursuitBounds;
  const outsideBounds =
    bounds &&
    (!isInside(position, bounds) || (monster.tracking && player && !isInside(player, bounds)));
  if (distanceSquared <= leashDistance ** 2 && !outsideBounds) return monster;
  return {
    ...monster,
    returnTarget: center,
    provoked: undefined,
    tracking: undefined,
    wander: undefined,
    basicCooldownMs: undefined,
    dash: undefined,
  };
}
