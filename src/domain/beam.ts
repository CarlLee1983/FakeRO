import type { AimedAttackType, BeamRules } from "./attack-pattern";
import { positionAtFraction } from "./charge-sweep";
import { damageFor, hurtPlayer } from "./damage";
import type { HuntEvent, HuntFrame, HuntMonster, HuntState } from "./hunt";
import { crossesInterior, firstInteriorFraction, isInside, type Rectangle } from "./hunting-ground";
import type { Point } from "./meadow";

export interface AimedAttack {
  readonly type: AimedAttackType;
  readonly phase: "windup";
  readonly remainingMs: number;
  readonly facing: Point;
}

export function hasSight(from: Point, to: Point, obstacles: readonly Rectangle[]): boolean {
  return !obstacles.some((obstacle) => crossesInterior(from, to, obstacle));
}

export function lockedBeamPath(
  origin: Point,
  facing: Point,
  range: number,
  obstacles: readonly Rectangle[],
): { reach: number; end: Point } {
  const farEnd = { x: origin.x + facing.x * range, y: origin.y + facing.y * range };
  let fraction = 1;
  for (const obstacle of obstacles) {
    fraction = Math.min(fraction, firstInteriorFraction(origin, farEnd, obstacle) ?? 1);
  }
  const reach = fraction * range;
  return { reach, end: { x: origin.x + facing.x * reach, y: origin.y + facing.y * reach } };
}

export function beamHits(
  origin: Point,
  facing: Point,
  reach: number,
  width: number,
  player: Point,
): boolean {
  const x = player.x - origin.x;
  const y = player.y - origin.y;
  const along = x * facing.x + y * facing.y;
  const across = x * facing.y - y * facing.x;
  return along >= 0 && along <= reach && Math.abs(across) <= width / 2;
}

function sweepHits(
  origin: Point,
  facing: Point,
  player: Point,
  { range, halfAngle }: NonNullable<BeamRules["sweep"]>,
): boolean {
  const x = player.x - origin.x;
  const y = player.y - origin.y;
  const along = x * facing.x + y * facing.y;
  const across = x * facing.y - y * facing.x;
  return Math.hypot(x, y) <= range && Math.abs(Math.atan2(across, along)) <= halfAngle;
}

export function advanceAimedAttack(
  state: HuntState,
  dtMs: number,
  { character, positions, physics }: HuntFrame,
  includes: (monster: HuntMonster) => boolean,
): { state: HuntState; events: readonly HuntEvent[] } {
  const events: HuntEvent[] = [];
  let health = state.health;
  const { entrance, obstacles } = state.ground;
  const monsters = state.monsters.map((monster) => {
    if (!includes(monster)) return monster;
    const rules = monster.kind.attackPattern;
    const position = positions.monsters[monster.id];
    const attack = monster.aimedAttack;
    if (!attack) return monster;
    if (monster.health <= 0 || monster.returnTarget) return { ...monster, aimedAttack: undefined };
    if (health <= 0 || rules.type !== "beam" || !position) return monster;

    const remainingMs = attack.remainingMs - dtMs;
    if (remainingMs > 0) return { ...monster, aimedAttack: { ...attack, remainingMs } };

    const player =
      physics && dtMs > 0
        ? positionAtFraction(physics.player, attack.remainingMs / dtMs)
        : positions.player;
    const sweep = attack.type === "sweep" ? rules.sweep : undefined;
    let hits: boolean;
    if (sweep) {
      hits = sweepHits(position, attack.facing, player, sweep);
    } else {
      const { facing } = attack;
      const { reach, end } = lockedBeamPath(position, facing, rules.range, obstacles);
      events.push({ type: "beam-fired", origin: position, end, width: rules.width });
      hits =
        beamHits(position, facing, reach, rules.width, player) &&
        hasSight(position, player, obstacles);
    }
    if (!isInside(player, entrance) && hits) {
      const hit = hurtPlayer(health, character, {
        monsterSize: monster.kind.size,
        attacker: { id: monster.id, facing: attack.facing },
        damage: damageFor(
          monster.kind.attackRange.max,
          (sweep ?? rules).multiplier,
          character.defense,
        ),
      });
      health = hit.health;
      events.push(...hit.events);
    }
    return { ...monster, aimedAttack: undefined };
  });
  return { state: { ...state, health, monsters }, events };
}
