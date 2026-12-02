import type { HuntFrame, HuntMonster, HuntState, Rng } from "./hunt";
import { type HuntGround, isWithinPursuitBounds } from "./hunting-ground";
import type { Point } from "./meadow";

export type Wander =
  | { readonly phase: "walk"; readonly remainingMs: number; readonly direction: Point }
  | { readonly phase: "pause"; readonly remainingMs: number };

export function canEngage(
  monster: HuntMonster,
  distance: number,
  ground: HuntGround,
  player: Point,
): boolean {
  if (!isWithinPursuitBounds(ground, monster.spawnZoneId, player)) return false;
  const { kind } = monster;
  return kind.temperament === "passive"
    ? monster.provoked === true
    : monster.tracking === true || distance <= kind.pursuit.noticeRadius;
}

export function canWander(monster: HuntMonster): boolean {
  return (
    monster.health > 0 &&
    monster.kind.wander !== undefined &&
    !monster.provoked &&
    !monster.returnTarget
  );
}

export function confineWanderingMonster(
  monster: HuntMonster,
  position: Point,
  ground: HuntGround,
): Point {
  if (!canWander(monster)) {
    return position;
  }
  const zone = ground.spawnZones.find(({ id }) => id === monster.spawnZoneId);
  if (!zone) {
    return position;
  }
  return {
    x: Math.max(zone.x, Math.min(position.x, zone.x + zone.width)),
    y: Math.max(zone.y, Math.min(position.y, zone.y + zone.height)),
  };
}

export function wanderVelocity(monster: HuntMonster): Point {
  if (!monster.kind.wander || monster.wander?.phase !== "walk") {
    return { x: 0, y: 0 };
  }
  const { speed } = monster.kind.wander;
  const { direction } = monster.wander;
  return { x: direction.x * speed, y: direction.y * speed };
}

function startPause(monster: HuntMonster, rng: Rng): HuntMonster {
  if (!monster.kind.wander) {
    return monster;
  }
  const rules = monster.kind.wander;
  const remainingMs = rules.pauseMinMs + rng.next() * (rules.pauseMaxMs - rules.pauseMinMs);
  return { ...monster, wander: { phase: "pause", remainingMs } };
}

function startWalk(
  monster: HuntMonster,
  position: Point,
  rng: Rng,
  ground: HuntGround,
): HuntMonster {
  const zone = ground.spawnZones.find(({ id }) => id === monster.spawnZoneId);
  if (!monster.kind.wander || !zone) {
    return monster;
  }
  const rules = monster.kind.wander;
  // 目標點取自補生區內縮 edgeMargin 之後的範圍。
  const target = {
    x: zone.x + rules.edgeMargin + rng.next() * (zone.width - rules.edgeMargin * 2),
    y: zone.y + rules.edgeMargin + rng.next() * (zone.height - rules.edgeMargin * 2),
  };
  const x = target.x - position.x;
  const y = target.y - position.y;
  const distance = Math.hypot(x, y);
  if (distance === 0) {
    return startPause(monster, rng);
  }
  return {
    ...monster,
    wander: {
      phase: "walk",
      remainingMs: (distance / rules.speed) * 1000,
      direction: { x: x / distance, y: y / distance },
    },
  };
}

export function advanceWander(
  state: HuntState,
  dtMs: number,
  { positions }: HuntFrame,
  rng: Rng,
): HuntState {
  const monsters = state.monsters.map((monster) => {
    if (!monster.kind.wander) {
      return monster;
    }
    const position = positions.monsters[monster.id];
    if (!canWander(monster)) {
      return monster.wander ? { ...monster, wander: undefined } : monster;
    }
    if (!position || monster.aimedAttack?.phase === "windup") {
      return monster;
    }

    const wander = monster.wander;
    const remainingMs = (wander?.remainingMs ?? 0) - dtMs;
    if (wander && remainingMs > 0) {
      return { ...monster, wander: { ...wander, remainingMs } };
    }
    return wander?.phase === "pause"
      ? startWalk(monster, position, rng, state.ground)
      : startPause(monster, rng);
  });
  return { ...state, monsters };
}
