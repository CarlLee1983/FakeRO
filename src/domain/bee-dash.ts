import { damageFor } from "./damage";
import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import { isAtEntrance, type Point } from "./meadow";

export type BeeDash =
  | { readonly phase: "windup" | "dashing"; readonly remainingMs: number; readonly facing: Point }
  | { readonly phase: "cooldown"; readonly remainingMs: number };

export function advanceBeeDash(
  state: HuntState,
  dtMs: number,
  { character, positions }: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
  const events: HuntEvent[] = [];
  const player = positions.player;
  const atEntrance = isAtEntrance(player);
  let health = state.health;
  const monsters = state.monsters.map((monster) => {
    const rules = monster.kind.dash;
    const position = positions.monsters[monster.id];
    if (monster.health <= 0) {
      return monster.dash ? { ...monster, dash: undefined } : monster;
    }
    if (health <= 0 || !rules || !position) {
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
        const damage = damageFor(monster.kind.attack, 1, character.defense);
        health = Math.max(0, health - damage);
        events.push({ type: "player-hurt", damage });
        if (health === 0) {
          events.push({ type: "player-death" });
        }
      }
      return { ...monster, dash: { phase: "cooldown" as const, remainingMs: rules.cooldownMs } };
    }

    if (!atEntrance && distance <= rules.triggerRange) {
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
