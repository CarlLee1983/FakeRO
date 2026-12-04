import { damageTypeForAttack } from "./attack-pattern";
import { sweepCharge } from "./charge-sweep";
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
  { character, positions, chargeGeometry }: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[]; monsterMoves: ReadonlyMap<number, Point> } {
  const events: HuntEvent[] = [];
  const monsterMoves = new Map<number, Point>();
  const player = positions.player;
  const atEntrance = isInside(player, state.ground.entrance);
  let health = state.health;
  const monsters = state.monsters.map((monster): HuntMonster => {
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
      const body = chargeGeometry?.monsters[monster.id];
      const step =
        distance > 0 && body && chargeGeometry
          ? sweepCharge(position, to, body, chargeGeometry.player, state.ground, {
              start: startMs / dtMs,
              end: (startMs + elapsed) / dtMs,
            })
          : undefined;
      const stop = step?.position ?? to;
      if (distance > 0) monsterMoves.set(monster.id, stop);
      // A charge can cross its own leash during this step, before the next frame samples it.
      const afterLeash = advanceMonsterReturn(monster, stop, state.ground);
      if (afterLeash.returnTarget) return afterLeash;

      if (step?.contact === "player" && !isInside(step.playerAtContact, state.ground.entrance)) {
        const hit = hurtPlayer(health, character, {
          type: damageTypeForAttack(rules.type),
          damage: damageFor(monster.kind.attackRange.max, rules.multiplier, character.defense),
        });
        health = hit.health;
        events.push(...hit.events);
      }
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
    const distance = Math.hypot(player.x - position.x, player.y - position.y);
    if (rules.type === "dash" && !atEntrance && distance <= rules.hitRadius) {
      const hit = hurtPlayer(health, character, {
        type: damageTypeForAttack(rules.type),
        damage: damageFor(monster.kind.attackRange.max, rules.multiplier, character.defense),
      });
      health = hit.health;
      events.push(...hit.events);
    }
    return { ...monster, dash: undefined };
  });

  return { state: { ...state, health, monsters }, events, monsterMoves };
}
