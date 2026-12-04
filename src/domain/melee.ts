import { damageTypeForAttack } from "./attack-pattern";
import { damageFor, hurtPlayer } from "./damage";
import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import { crossesInterior, isInside } from "./hunting-ground";
import type { Point } from "./meadow";
import { canEngage } from "./wander";

export type Melee =
  | { readonly phase: "windup"; readonly remainingMs: number; readonly facing: Point }
  | { readonly phase: "cooldown"; readonly remainingMs: number };

export function advanceMelee(
  state: HuntState,
  dtMs: number,
  { character, positions }: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
  const events: HuntEvent[] = [];
  let health = state.health;
  const player = positions.player;
  const atEntrance = isInside(player, state.ground.entrance);
  const monsters = state.monsters.map((monster) => {
    const rules = monster.kind.attackPattern;
    const position = positions.monsters[monster.id];
    if (monster.health <= 0) {
      return monster.melee ? { ...monster, melee: undefined } : monster;
    }
    if (health === 0 || rules.type !== "melee" || !position || monster.returnTarget) {
      return monster;
    }

    const facing = { x: player.x - position.x, y: player.y - position.y };
    const distance = Math.hypot(facing.x, facing.y);
    const inRange = !atEntrance && distance <= monster.kind.attackDistance;
    const melee = monster.melee;
    const remainingMs = (melee?.remainingMs ?? 0) - dtMs;
    if (melee && remainingMs > 0) {
      return { ...monster, melee: { ...melee, remainingMs } };
    }
    if (melee?.phase === "windup") {
      if (
        inRange &&
        (!rules.requiresSight ||
          !state.ground.obstacles.some((obstacle) => crossesInterior(position, player, obstacle)))
      ) {
        const damage = damageFor(monster.kind.attackRange.max, rules.multiplier, character.defense);
        const hit = hurtPlayer(health, character, {
          type: damageTypeForAttack(rules.type),
          damage,
        });
        health = hit.health;
        events.push(...hit.events);
      }
      return {
        ...monster,
        melee: {
          phase: "cooldown" as const,
          remainingMs: Math.max(0, monster.kind.attackIntervalMs - rules.windupMs + remainingMs),
        },
      };
    }
    if (inRange && canEngage(monster, distance, state.ground, player)) {
      return {
        ...monster,
        melee: { phase: "windup" as const, remainingMs: rules.windupMs, facing },
      };
    }
    return melee ? { ...monster, melee: undefined } : monster;
  });

  return { state: { ...state, health, monsters }, events };
}
