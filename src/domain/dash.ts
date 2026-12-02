import { damageFor, hurtPlayer } from "./damage";
import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import { isInside } from "./hunting-ground";
import type { Point } from "./meadow";
import { canEngage } from "./wander";

export type Dash =
  | { readonly phase: "windup" | "dashing"; readonly remainingMs: number; readonly facing: Point }
  | { readonly phase: "cooldown"; readonly remainingMs: number };

export function advanceDash(
  state: HuntState,
  dtMs: number,
  { character, positions }: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
  const events: HuntEvent[] = [];
  const player = positions.player;
  const atEntrance = isInside(player, state.ground.entrance);
  let health = state.health;
  const monsters = state.monsters.map((monster) => {
    const rules = monster.kind.attackPattern;
    const position = positions.monsters[monster.id];
    if (monster.health <= 0) {
      return monster.dash ? { ...monster, dash: undefined } : monster;
    }
    if (health <= 0 || rules.type !== "dash" || !position || monster.returnTarget) {
      return monster;
    }

    const dash = monster.dash;
    const remainingMs = (dash?.remainingMs ?? 0) - dtMs;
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
      if (!atEntrance && distance <= rules.hitRadius) {
        const damage = damageFor(monster.kind.attack, rules.multiplier, character.defense);
        const hit = hurtPlayer(health, damage);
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

  return { state: { ...state, health, monsters }, events };
}
