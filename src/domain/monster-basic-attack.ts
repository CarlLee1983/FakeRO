import { monsterBasicAttacker, playerBasicDefender, rollBasicAttack } from "./basic-combat";
import { hasSight } from "./beam";
import { hurtPlayer } from "./damage";
import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import { isInside } from "./hunting-ground";
import type { Rng } from "./rng";
import { canEngage } from "./wander";

export function advanceMonsterBasicAttacks(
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
    if (monster.health <= 0 || monster.returnTarget) {
      return monster.basicCooldownMs === undefined
        ? monster
        : { ...monster, basicCooldownMs: undefined };
    }
    const position = positions.monsters[monster.id];
    if (health === 0 || !position) return monster;
    const remainingMs = (monster.basicCooldownMs ?? 0) - dtMs;
    if (remainingMs > 0) return { ...monster, basicCooldownMs: remainingMs };

    const {
      attackDistance,
      attackIntervalMs,
      attackPattern,
      basicAttackType = "melee",
    } = monster.kind;
    const facing = { x: player.x - position.x, y: player.y - position.y };
    const distance = Math.hypot(facing.x, facing.y);
    const needsSight =
      basicAttackType === "non-melee" ||
      (attackPattern.type === "melee" && attackPattern.requiresSight);
    if (
      atEntrance ||
      monster.aimedAttack?.phase === "windup" ||
      monster.dash?.phase === "windup" ||
      monster.dash?.phase === "dashing" ||
      distance > attackDistance ||
      !canEngage(monster, distance, state.ground, player) ||
      (needsSight && !hasSight(position, player, state.ground.obstacles))
    ) {
      return monster.basicCooldownMs === undefined
        ? monster
        : { ...monster, basicCooldownMs: undefined };
    }

    events.push({ type: "monster-swing", target: monster.id, facing });
    const outcome = rollBasicAttack(
      monsterBasicAttacker(monster.kind),
      playerBasicDefender(character, attackers),
      rng,
    );
    if ("damage" in outcome) {
      const hit = hurtPlayer(health, character, {
        monsterSize: monster.kind.size,
        damage: outcome.damage,
      });
      health = hit.health;
      events.push(...hit.events);
    } else {
      events.push({ type: outcome.type, target: "player" });
    }
    return { ...monster, basicCooldownMs: attackIntervalMs };
  });

  return { state: { ...state, health, monsters }, events };
}
