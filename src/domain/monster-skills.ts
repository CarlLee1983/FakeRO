import type { MonsterSkillTrigger } from "./attack-pattern";
import { advanceAimedAttack, hasSight } from "./beam";
import { advanceDash } from "./dash";
import type { HuntEvent, HuntFrame, HuntMonster, HuntPositions, HuntState } from "./hunt";
import { type HuntGround, isInside } from "./hunting-ground";
import type { Point } from "./meadow";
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
    rules.type === "none" ||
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

  function weight(type: MonsterSkill, trigger: MonsterSkillTrigger): number {
    if ((monster.skillReadyAt?.[type] ?? 0) > thinkAt) return 0;
    const condition = trigger.condition;
    switch (condition.type) {
      case "chasing":
        if (!engaged || attacking || distance <= (condition.beyond ?? 0)) return 0;
        break;
      case "attacking":
        if (!attacking) return 0;
        break;
      case "idle":
        if (engaged) return 0;
        break;
      case "low-health":
        if (healthPercent >= condition.belowPercent) return 0;
        break;
      case "hit-by-skill":
        if (!hitBySkill) return 0;
        break;
    }

    const bonus = trigger.lowHealthBonus;
    return bonus && healthPercent < bonus.belowPercent
      ? bonus.chancePerThousand
      : trigger.chancePerThousand;
  }

  const facing = distance === 0 ? { x: 1, y: 0 } : { x: x / distance, y: y / distance };
  // The resolvers advance across the entire physics frame. The windup starts at this boundary.
  const windup = {
    phase: "windup" as const,
    remainingMs: rules.windupMs + thinkAt - frameStart,
    facing,
  };
  if (rules.type !== "beam") {
    if (distance > rules.triggerRange) return monster;
    const chance = weight(rules.type, rules.trigger);
    if (chance === 0 || rng.next() * 1000 >= chance) return monster;
    return {
      ...monster,
      dash: windup,
      skillReadyAt: { ...monster.skillReadyAt, [rules.type]: thinkAt + rules.trigger.cooldownMs },
    };
  }
  const beam =
    distance <= rules.range && hasSight(position, player, ground.obstacles)
      ? weight("beam", rules.trigger)
      : 0;
  const sweep =
    rules.sweep && distance <= rules.sweep.range ? weight("sweep", rules.sweep.trigger) : 0;
  if (beam + sweep === 0) return monster;

  const roll = rng.next() * 1000;
  const cast =
    roll < beam
      ? ({ type: "beam", trigger: rules.trigger } as const)
      : roll < beam + sweep && rules.sweep
        ? ({ type: "sweep", trigger: rules.sweep.trigger } as const)
        : undefined;
  if (!cast) return monster;
  return {
    ...monster,
    aimedAttack: { type: cast.type, ...windup },
    skillReadyAt: { ...monster.skillReadyAt, [cast.type]: thinkAt + cast.trigger.cooldownMs },
  };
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

/** Windup releases use sub-step time. Ordinary attacks sample the end of the step. */
export function resolveMonsterSkills(state: HuntState, dtMs: number, frame: HuntFrame) {
  const due = new Map<number, { remainingMs: number; facing: Point; aimed: boolean }>();
  const busy = new Set<number>();
  for (const monster of state.monsters) {
    const skill = monster.aimedAttack ?? monster.dash;
    if (!skill) continue;
    busy.add(monster.id);
    if (
      skill.phase === "windup" &&
      skill.remainingMs <= dtMs &&
      monster.health > 0 &&
      !monster.returnTarget &&
      frame.positions.monsters[monster.id]
    ) {
      due.set(monster.id, {
        remainingMs: skill.remainingMs,
        facing: skill.facing,
        aimed: !!monster.aimedAttack,
      });
    }
  }

  const waiting = ({ id }: HuntMonster) => !due.has(id);
  const dash = advanceDash(state, dtMs, frame, waiting);
  const aimed = advanceAimedAttack(dash.state, dtMs, frame, waiting);
  const events: HuntEvent[] = [...dash.events, ...aimed.events];
  const monsterMoves = new Map(dash.monsterMoves);
  const skillReleases = new Map<number, Point>();
  let next = aimed.state;
  const byRelease = [...due].sort(([, left], [, right]) => left.remainingMs - right.remainingMs);
  for (const [id, skill] of byRelease) {
    if (next.health <= 0) break;
    const selected = (monster: HuntMonster) => monster.id === id;
    if (skill.aimed) {
      const release = advanceAimedAttack(next, dtMs, frame, selected);
      next = release.state;
      events.push(...release.events);
    } else {
      const release = advanceDash(next, dtMs, frame, selected);
      next = release.state;
      events.push(...release.events);
      for (const [target, position] of release.monsterMoves) monsterMoves.set(target, position);
    }
    skillReleases.set(id, skill.facing);
  }
  return { state: next, events, monsterMoves, skillReleases, busy };
}
