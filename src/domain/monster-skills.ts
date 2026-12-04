import type { MonsterSkillTrigger } from "./attack-pattern";
import { hasSight } from "./beam";
import type { HuntMonster, HuntPositions, HuntState } from "./hunt";
import { type HuntGround, isInside } from "./hunting-ground";
import type { Rng } from "./rng";
import { canEngage } from "./wander";

export const monsterThinkIntervalMs = 100;
const clockToleranceMs = 1e-7;

export type MonsterSkill = "dash" | "charge" | "beam" | "sweep";

function tryMonsterSkill(
  monster: HuntMonster,
  ground: HuntGround,
  positions: HuntPositions,
  thinkAt: number,
  frameStart: number,
  rng: Rng,
): HuntMonster {
  const hitBySkill = monster.hitByPlayerSkill === true;
  if (hitBySkill) monster = { ...monster, hitByPlayerSkill: undefined };
  const rules = monster.kind.attackPattern;
  const position = positions.monsters[monster.id];
  if (
    rules.type === "melee" ||
    !position ||
    monster.health <= 0 ||
    monster.returnTarget ||
    monster.dash ||
    monster.aimedAttack ||
    isInside(positions.player, ground.entrance)
  ) {
    return monster;
  }

  const player = positions.player;
  const x = player.x - position.x;
  const y = player.y - position.y;
  const distance = Math.hypot(x, y);
  const engaged = canEngage(monster, distance, ground, player);
  const healthPercent = (monster.health * 100) / monster.kind.health;
  const attacking =
    engaged && distance <= (rules.type === "beam" ? rules.range : monster.kind.attackDistance);

  function roll(type: MonsterSkill, trigger: MonsterSkillTrigger): boolean {
    if ((monster.skillReadyAt?.[type] ?? 0) > thinkAt) return false;
    const condition = trigger.condition;
    switch (condition.type) {
      case "chasing":
        if (!engaged || attacking || distance <= (condition.beyond ?? 0)) return false;
        break;
      case "attacking":
        if (!attacking) return false;
        break;
      case "idle":
        if (engaged) return false;
        break;
      case "low-health":
        if (healthPercent >= condition.belowPercent) return false;
        break;
      case "hit-by-skill":
        if (!hitBySkill) return false;
        break;
    }

    const bonus = trigger.lowHealthBonus;
    const chance =
      bonus && healthPercent < bonus.belowPercent
        ? bonus.chancePerThousand
        : trigger.chancePerThousand;
    return rng.next() * 1000 < chance;
  }

  const facing = distance === 0 ? { x: 1, y: 0 } : { x: x / distance, y: y / distance };
  // The resolvers advance across the entire physics frame. The windup starts at this boundary.
  const windup = {
    phase: "windup" as const,
    remainingMs: rules.windupMs + thinkAt - frameStart,
    facing,
  };
  if (rules.type !== "beam") {
    if (distance > rules.triggerRange || !roll(rules.type, rules.trigger)) return monster;
    return {
      ...monster,
      dash: windup,
      skillReadyAt: { ...monster.skillReadyAt, [rules.type]: thinkAt + rules.trigger.cooldownMs },
    };
  }
  if (
    distance <= rules.range &&
    hasSight(position, player, ground.obstacles) &&
    roll("beam", rules.trigger)
  ) {
    return {
      ...monster,
      aimedAttack: { type: "beam", ...windup },
      skillReadyAt: { ...monster.skillReadyAt, beam: thinkAt + rules.trigger.cooldownMs },
    };
  }
  if (rules.sweep && distance <= rules.sweep.range && roll("sweep", rules.sweep.trigger)) {
    return {
      ...monster,
      aimedAttack: { type: "sweep", ...windup },
      skillReadyAt: { ...monster.skillReadyAt, sweep: thinkAt + rules.sweep.trigger.cooldownMs },
    };
  }
  return monster;
}

export function advanceMonsterSkills(
  state: HuntState,
  dtMs: number,
  positions: HuntPositions,
  rng: Rng,
): HuntState {
  const frameStart = state.monsterSkillTimeMs;
  const frameEnd = frameStart + dtMs;
  const lastThink =
    Math.floor((frameStart + clockToleranceMs) / monsterThinkIntervalMs) * monsterThinkIntervalMs;
  let monsters = state.monsters;
  for (
    let thinkAt = lastThink + monsterThinkIntervalMs;
    thinkAt <= frameEnd + clockToleranceMs;
    thinkAt += monsterThinkIntervalMs
  ) {
    monsters = monsters.map((monster) =>
      tryMonsterSkill(monster, state.ground, positions, thinkAt, frameStart, rng),
    );
  }
  return { ...state, monsterSkillTimeMs: frameEnd, monsters };
}
