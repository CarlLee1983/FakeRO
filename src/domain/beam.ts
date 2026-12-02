import { damageFor, hurtPlayer } from "./damage";
import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import { crossesInterior, firstInteriorFraction, isInside, type Rectangle } from "./hunting-ground";
import type { Point } from "./meadow";
import { canEngage } from "./wander";

export interface BeamRules {
  readonly type: "beam";
  readonly range: number;
  readonly width: number;
  readonly intervalMs: number;
  readonly windupMs: number;
  readonly multiplier: number;
  readonly sweep?: {
    readonly range: number;
    readonly halfAngle: number;
    readonly multiplier: number;
  };
}

type AimedAttackType = "beam" | "sweep";

export type AimedAttack =
  | {
      readonly type: AimedAttackType;
      readonly phase: "windup";
      readonly remainingMs: number;
      readonly facing: Point;
    }
  | {
      /** The next attack stays queued until its range and sight requirements are met. */
      readonly type: AimedAttackType;
      readonly phase: "cooldown";
      readonly remainingMs: number;
    };

export function hasSight(from: Point, to: Point, obstacles: readonly Rectangle[]): boolean {
  return !obstacles.some((obstacle) => crossesInterior(from, to, obstacle));
}

export function lockedBeamReach(
  origin: Point,
  facing: Point,
  range: number,
  obstacles: readonly Rectangle[],
): number {
  const end = { x: origin.x + facing.x * range, y: origin.y + facing.y * range };
  let fraction = 1;
  for (const obstacle of obstacles) {
    fraction = Math.min(fraction, firstInteriorFraction(origin, end, obstacle) ?? 1);
  }
  return fraction * range;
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
  { character, positions }: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
  const events: HuntEvent[] = [];
  let health = state.health;
  const player = positions.player;
  const { entrance, obstacles } = state.ground;
  const atEntrance = isInside(player, entrance);
  const monsters = state.monsters.map((monster) => {
    const rules = monster.kind.attackPattern;
    const position = positions.monsters[monster.id];
    const attack = monster.aimedAttack;
    if (monster.health <= 0) return attack ? { ...monster, aimedAttack: undefined } : monster;
    if (health <= 0 || rules.type !== "beam" || !position) return monster;

    const type = attack?.type ?? "beam";
    const remainingMs = (attack?.remainingMs ?? 0) - dtMs;
    const recoveryMs = rules.intervalMs - rules.windupMs;
    if (monster.returnTarget && attack?.phase === "windup") {
      // A canceled windup keeps its place in the sequence and its minimum start interval.
      return {
        ...monster,
        aimedAttack: {
          type,
          phase: "cooldown" as const,
          remainingMs: Math.max(0, remainingMs + recoveryMs),
        },
      };
    }
    if (attack && remainingMs > 0) {
      return { ...monster, aimedAttack: { ...attack, remainingMs } };
    }

    const sweep = type === "sweep" ? rules.sweep : undefined;
    if (attack?.phase === "windup") {
      let hits: boolean;
      if (sweep) {
        hits = sweepHits(position, attack.facing, player, sweep);
      } else {
        const reach = lockedBeamReach(position, attack.facing, rules.range, obstacles);
        const { facing } = attack;
        events.push({
          type: "beam-fired",
          origin: position,
          end: { x: position.x + facing.x * reach, y: position.y + facing.y * reach },
          width: rules.width,
        });
        hits = beamHits(position, facing, reach, rules.width, player);
      }
      if (!atEntrance && hits) {
        const hit = hurtPlayer(health, character, {
          type: sweep ? "melee" : "non-melee",
          damage: damageFor(monster.kind.attack, (sweep ?? rules).multiplier, character.defense),
        });
        health = hit.health;
        events.push(...hit.events);
      }
      const next: AimedAttackType = type === "beam" && rules.sweep ? "sweep" : "beam";
      return {
        ...monster,
        aimedAttack: {
          type: next,
          phase: "cooldown" as const,
          remainingMs: Math.max(0, recoveryMs + remainingMs),
        },
      };
    }

    const x = player.x - position.x;
    const y = player.y - position.y;
    const distance = Math.hypot(x, y);
    if (
      !monster.returnTarget &&
      !atEntrance &&
      distance <= (sweep ?? rules).range &&
      canEngage(monster, distance) &&
      (sweep || hasSight(position, player, obstacles))
    ) {
      const facing = distance === 0 ? { x: 1, y: 0 } : { x: x / distance, y: y / distance };
      return {
        ...monster,
        aimedAttack: { type, phase: "windup" as const, remainingMs: rules.windupMs, facing },
      };
    }
    if (!attack) return monster;
    return {
      ...monster,
      aimedAttack: rules.sweep ? { type, phase: "cooldown" as const, remainingMs: 0 } : undefined,
    };
  });
  return { state: { ...state, health, monsters }, events };
}
