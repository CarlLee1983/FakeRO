import { damageFor, hurtPlayer } from "./damage";
import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import { isAtEntrance, type Point } from "./meadow";
import { isUnprovoked } from "./wander";

export type RatMelee =
  | { readonly phase: "windup"; readonly remainingMs: number; readonly facing: Point }
  | { readonly phase: "cooldown"; readonly remainingMs: number };

export function advanceRatMelee(
  state: HuntState,
  dtMs: number,
  { character, positions }: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
  const events: HuntEvent[] = [];
  let health = state.health;
  const player = positions.player;
  const atEntrance = isAtEntrance(player);
  const monsters = state.monsters.map((monster) => {
    const rules = monster.kind.melee;
    const position = positions.monsters[monster.id];
    if (monster.health <= 0) {
      return monster.melee ? { ...monster, melee: undefined } : monster;
    }
    if (health === 0 || !rules || !position || monster.returnTarget || isUnprovoked(monster)) {
      return monster;
    }

    const facing = { x: player.x - position.x, y: player.y - position.y };
    const inRange = !atEntrance && Math.hypot(facing.x, facing.y) <= rules.range;
    const melee = monster.melee;
    const remainingMs = (melee?.remainingMs ?? 0) - dtMs;
    if (melee && remainingMs > 0) {
      return { ...monster, melee: { ...melee, remainingMs } };
    }
    if (melee?.phase === "windup") {
      if (inRange) {
        const damage = damageFor(monster.kind.attack, rules.multiplier, character.defense);
        const hit = hurtPlayer(health, damage);
        health = hit.health;
        events.push(...hit.events);
      }
      return {
        ...monster,
        melee: {
          phase: "cooldown" as const,
          remainingMs: Math.max(0, rules.intervalMs - rules.windupMs + remainingMs),
        },
      };
    }
    if (inRange) {
      return {
        ...monster,
        melee: { phase: "windup" as const, remainingMs: rules.windupMs, facing },
      };
    }
    return melee ? { ...monster, melee: undefined } : monster;
  });

  return { state: { ...state, health, monsters }, events };
}
