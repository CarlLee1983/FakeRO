import { damageFor, hurtPlayer } from "./damage";
import type { HuntEvent, HuntFrame, HuntMonster, HuntState } from "./hunt";
import { advanceMonsterReturn } from "./hunt-return";
import { isInside } from "./hunting-ground";
import type { MonsterDefinition, Point } from "./meadow";
import { canEngage } from "./wander";

export type Dash =
  | { readonly phase: "windup" | "dashing"; readonly remainingMs: number; readonly facing: Point }
  | { readonly phase: "cooldown"; readonly remainingMs: number };

export interface ChargeStep {
  readonly position: Point;
  readonly contact?: "blocker" | "player";
}

export type ChargeSweep = (target: number, from: Point, to: Point) => ChargeStep;

type ChargeRules = Extract<MonsterDefinition["attackPattern"], { type: "charge" }>;

function chargeDuration({ durationMs, maxDistance, speed }: ChargeRules): number {
  return Math.min(durationMs, (maxDistance / speed) * 1000);
}

export function advanceDash(
  state: HuntState,
  dtMs: number,
  { character, positions, sweepCharge }: HuntFrame,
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
    const remainingMs = (dash?.remainingMs ?? 0) - dtMs;

    if (
      rules.type === "charge" &&
      dash &&
      (dash.phase === "dashing" || (dash.phase === "windup" && remainingMs <= 0))
    ) {
      // Spend only the part of this frame after the windup and before the charge's cap.
      const budget = dash.phase === "dashing" ? dash.remainingMs : chargeDuration(rules);
      const elapsed = Math.min(budget, dash.phase === "dashing" ? dtMs : -remainingMs);
      const distance = (elapsed * rules.speed) / 1000;
      const to = {
        x: position.x + dash.facing.x * distance,
        y: position.y + dash.facing.y * distance,
      };
      const step = distance > 0 ? sweepCharge?.(monster.id, position, to) : undefined;
      const stop = step?.position ?? to;
      if (distance > 0) monsterMoves.set(monster.id, stop);
      // A charge can cross its own leash during this step, before the next frame samples it.
      const afterLeash = advanceMonsterReturn(monster, stop, state.ground);
      if (afterLeash.returnTarget) return afterLeash;

      if (!atEntrance && step?.contact === "player") {
        const hit = hurtPlayer(health, character, {
          type: "melee",
          damage: damageFor(monster.kind.attack, rules.multiplier, character.defense),
        });
        health = hit.health;
        events.push(...hit.events);
      }
      return {
        ...monster,
        dash:
          step?.contact || elapsed === budget
            ? { phase: "cooldown", remainingMs: rules.cooldownMs }
            : { phase: "dashing", remainingMs: budget - elapsed, facing: dash.facing },
      };
    }
    if (dash && remainingMs > 0) {
      return { ...monster, dash: { ...dash, remainingMs } };
    }
    if (dash?.phase === "windup") {
      return {
        ...monster,
        dash: { phase: "dashing" as const, remainingMs: rules.durationMs, facing: dash.facing },
      };
    }
    const x = player.x - position.x;
    const y = player.y - position.y;
    const distance = Math.hypot(x, y);
    if (dash?.phase === "dashing") {
      if (rules.type === "dash" && !atEntrance && distance <= rules.hitRadius) {
        const damage = damageFor(monster.kind.attack, rules.multiplier, character.defense);
        const hit = hurtPlayer(health, character, { type: "melee", damage });
        health = hit.health;
        events.push(...hit.events);
      }
      return { ...monster, dash: { phase: "cooldown" as const, remainingMs: rules.cooldownMs } };
    }

    if (!atEntrance && distance <= rules.triggerRange && canEngage(monster, distance)) {
      const facing = distance === 0 ? { x: 1, y: 0 } : { x: x / distance, y: y / distance };
      return {
        ...monster,
        dash: { phase: "windup" as const, remainingMs: rules.windupMs, facing },
      };
    }
    return dash ? { ...monster, dash: undefined } : monster;
  });

  return { state: { ...state, health, monsters }, events, monsterMoves };
}
