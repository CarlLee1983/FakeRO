import { damageTypeForAttack } from "./attack-pattern";
import { monsterBasicAttacker, playerBasicDefender, rollBasicAttack } from "./basic-combat";
import { hurtPlayer } from "./damage";
import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import { crossesInterior, isInside } from "./hunting-ground";
import type { Point } from "./meadow";
import type { Rng } from "./rng";
import { canEngage } from "./wander";

export type Melee =
  | { readonly phase: "windup"; readonly remainingMs: number; readonly facing: Point }
  | { readonly phase: "cooldown"; readonly remainingMs: number };

export function advanceMelee(
  state: HuntState,
  dtMs: number,
  { character, positions }: HuntFrame,
  rng: Rng,
): { state: HuntState; events: readonly HuntEvent[] } {
  const events: HuntEvent[] = [];
  let health = state.health;
  const player = positions.player;
  const atEntrance = isInside(player, state.ground.entrance);
  const attackers = atEntrance
    ? 0
    : state.monsters.filter((monster) => {
        const position = positions.monsters[monster.id];
        if (!position || monster.health <= 0 || monster.returnTarget) return false;
        const distance = Math.hypot(player.x - position.x, player.y - position.y);
        return (
          canEngage(monster, distance, state.ground, player) &&
          ("stopDistance" in monster.kind.pursuit || distance <= monster.kind.attackDistance)
        );
      }).length;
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
        const outcome = rollBasicAttack(
          monsterBasicAttacker(monster.kind),
          playerBasicDefender(character, attackers),
          rng,
        );
        if ("damage" in outcome) {
          const hit = hurtPlayer(health, character, {
            type: damageTypeForAttack(rules.type),
            damage: outcome.damage,
          });
          health = hit.health;
          events.push(...hit.events);
        } else {
          events.push({ type: outcome.type, target: "player" });
        }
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
