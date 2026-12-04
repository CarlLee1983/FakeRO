import { clipBodyTravel, positionAtFraction, sweepCharge } from "./charge-sweep";
import { damageFor, hurtPlayer } from "./damage";
import type { HuntEvent, HuntFrame, HuntMonster, HuntState } from "./hunt";
import { advanceMonsterReturn } from "./hunt-return";
import { isInside } from "./hunting-ground";
import type { MonsterDefinition, Point } from "./meadow";

export interface Dash {
  readonly phase: "windup" | "dashing";
  readonly remainingMs: number;
  readonly facing: Point;
}

type ChargeRules = Extract<MonsterDefinition["attackPattern"], { type: "charge" }>;

function chargeDuration({ durationMs, maxDistance, speed }: ChargeRules): number {
  return Math.min(durationMs, (maxDistance / speed) * 1000);
}

export function advanceDash(
  state: HuntState,
  dtMs: number,
  { character, positions, physics }: HuntFrame,
  includes: (monster: HuntMonster) => boolean,
): { state: HuntState; events: readonly HuntEvent[]; monsterMoves: ReadonlyMap<number, Point> } {
  const events: HuntEvent[] = [];
  const monsterMoves = new Map<number, Point>();
  let health = state.health;
  const monsters = state.monsters.map((monster): HuntMonster => {
    if (!includes(monster)) return monster;
    const rules = monster.kind.attackPattern;
    const position = positions.monsters[monster.id];
    if (monster.health <= 0) {
      return monster.dash ? { ...monster, dash: undefined } : monster;
    }
    if (
      health <= 0 ||
      (rules.type !== "dash" && rules.type !== "charge") ||
      !position ||
      monster.returnTarget
    ) {
      return monster;
    }

    const dash = monster.dash;
    if (!dash) return monster;
    const remainingMs = dash.remainingMs - dtMs;

    const body = physics?.monsters[monster.id];
    if (dash.phase === "windup" && remainingMs <= 0) {
      const player =
        physics && dtMs > 0
          ? positionAtFraction(physics.player, dash.remainingMs / dtMs)
          : positions.player;
      const distance =
        rules.type === "charge"
          ? Math.min(rules.maxDistance, (rules.speed * rules.durationMs) / 1000)
          : (rules.speed * rules.durationMs) / 1000;
      const end = {
        x: position.x + dash.facing.x * distance,
        y: position.y + dash.facing.y * distance,
      };
      let hits = false;
      if (!isInside(player, state.ground.entrance)) {
        if (rules.type === "dash") {
          const landing = clipBodyTravel(
            position,
            end,
            body ?? { halfWidth: 0, halfHeight: 0 },
            state.ground,
          );
          hits = Math.hypot(player.x - landing.x, player.y - landing.y) <= rules.hitRadius;
        } else if (body && physics) {
          const reach = sweepCharge(
            position,
            end,
            body,
            {
              halfWidth: physics.player.halfWidth,
              halfHeight: physics.player.halfHeight,
              from: player,
              to: player,
            },
            state.ground,
          );
          hits =
            reach.contact === "player" &&
            !advanceMonsterReturn(monster, reach.position, state.ground).returnTarget;
        }
      }
      if (hits) {
        const hit = hurtPlayer(health, character, {
          monsterSize: monster.kind.size,
          attacker: { id: monster.id, facing: dash.facing },
          damage: damageFor(monster.kind.attackRange.max, rules.multiplier, character.defense),
        });
        health = hit.health;
        events.push(...hit.events);
      }
    }

    if (
      rules.type === "charge" &&
      (dash.phase === "dashing" || (dash.phase === "windup" && remainingMs <= 0))
    ) {
      // Sweep only the time after the windup and before the charge's cap.
      const budget = dash.phase === "dashing" ? dash.remainingMs : chargeDuration(rules);
      const startMs = dash.phase === "windup" ? dash.remainingMs : 0;
      const elapsed = Math.min(budget, dtMs - startMs);
      const distance = (elapsed * rules.speed) / 1000;
      const to = {
        x: position.x + dash.facing.x * distance,
        y: position.y + dash.facing.y * distance,
      };
      const step =
        distance > 0 && body && physics
          ? sweepCharge(position, to, body, physics.player, state.ground, {
              start: startMs / dtMs,
              end: (startMs + elapsed) / dtMs,
            })
          : undefined;
      const stop = step?.position ?? to;
      if (distance > 0) monsterMoves.set(monster.id, stop);
      // A charge can cross its own leash during this step, before the next frame samples it.
      const afterLeash = advanceMonsterReturn(monster, stop, state.ground);
      if (afterLeash.returnTarget) return afterLeash;

      return {
        ...monster,
        dash:
          step?.contact || elapsed === budget
            ? undefined
            : { phase: "dashing", remainingMs: budget - elapsed, facing: dash.facing },
      };
    }
    if (remainingMs > 0) {
      return { ...monster, dash: { ...dash, remainingMs } };
    }
    if (dash.phase === "windup") {
      return {
        ...monster,
        dash: { phase: "dashing" as const, remainingMs: rules.durationMs, facing: dash.facing },
      };
    }
    return { ...monster, dash: undefined };
  });

  return { state: { ...state, health, monsters }, events, monsterMoves };
}
