import type { Character } from "./character";
import { damageFor } from "./damage";
import { type Id, isAtEntrance, type MonsterDefinition, meadow, type Point } from "./meadow";
import { advancePotion } from "./potion";
import { advanceRatMelee, type RatMelee } from "./rat-melee";

export { damageFor } from "./damage";

export const basicAttack = {
  id: "basic-attack" as Id<"skill">,
  range: 48,
  multiplier: 1,
  cooldownMs: 550,
} as const;

export const spinAttack = {
  id: "spin-attack" as Id<"skill">,
  radius: 80,
  energyCost: 8,
  cooldownMs: 3000,
  multiplierByJobLevel: [1.4, 1.7, 1.7, 2.0, 2.0],
} as const;

export const energyRules = { maximum: 30, recoveryPerSecond: 1 } as const;

export interface HuntMonster {
  readonly id: number;
  readonly kind: MonsterDefinition;
  readonly spawnZoneId: Id<"spawn-zone">;
  readonly spawnPosition: Point;
  readonly health: number;
  readonly melee?: RatMelee;
}

export interface HuntState {
  readonly health: number;
  readonly potions: number;
  readonly potionCooldownMs: number;
  readonly lastMovement: Point;
  readonly basicCooldownMs: number;
  readonly spinCooldownMs: number;
  readonly energy: number;
  readonly monsters: readonly HuntMonster[];
}

export interface HuntPositions {
  readonly player: Point;
  readonly monsters: Readonly<Partial<Record<number, Point>>>;
}

export interface HuntFrame {
  readonly character: Pick<Character, "attack" | "defense" | "jobLevel" | "maxHealth">;
  readonly positions: HuntPositions;
  readonly intent: {
    readonly movement?: Point;
    readonly basicAttack?: boolean;
    readonly spinAttack?: boolean;
    readonly potion?: boolean;
  };
}

export type HuntEvent =
  | { readonly type: "player-hurt"; readonly damage: number }
  | { readonly type: "player-death" }
  | { readonly type: "potion-used" }
  | { readonly type: "swing"; readonly facing: Point }
  | { readonly type: "spin" }
  | { readonly type: "hit"; readonly target: number; readonly damage: number }
  | {
      readonly type: "kill";
      readonly target: number;
      readonly kind: Id<"monster">;
      readonly position: Point;
      readonly reward: MonsterDefinition["reward"];
    };

export function createHunt(character: Pick<Character, "maxHealth" | "potions">): HuntState {
  const monsters: HuntMonster[] = [];
  for (const zone of meadow.spawnZones) {
    // Space the initial positions within each zone so the monsters have room to move.
    for (let index = 0; index < zone.count; index += 1) {
      monsters.push({
        id: monsters.length,
        kind: zone.kind,
        spawnZoneId: zone.id,
        spawnPosition: {
          x: zone.x + ((index % 3) + 1) * (zone.width / 4),
          y: zone.y + (Math.floor(index / 3) + 1) * (zone.height / 3),
        },
        health: zone.kind.health,
      });
    }
  }

  return {
    health: character.maxHealth,
    potions: character.potions,
    potionCooldownMs: 0,
    lastMovement: { x: 1, y: 0 },
    basicCooldownMs: 0,
    spinCooldownMs: 0,
    energy: energyRules.maximum,
    monsters,
  };
}

export function monsterPursuit(monster: HuntMonster, from: Point, player: Point): Point {
  const { noticeRadius, stopDistance, speed } = monster.kind.pursuit;
  const x = player.x - from.x;
  const y = player.y - from.y;
  const distance = Math.hypot(x, y);
  if (
    monster.health <= 0 ||
    monster.melee?.phase === "windup" ||
    isAtEntrance(player) ||
    distance > noticeRadius ||
    distance <= stopDistance
  ) {
    return { x: 0, y: 0 };
  }

  return { x: (x / distance) * speed, y: (y / distance) * speed };
}

function distanceSquared(from: Point, to: Point): number {
  return (from.x - to.x) ** 2 + (from.y - to.y) ** 2;
}

function nearestBasicTarget(monsters: readonly HuntMonster[], positions: HuntPositions) {
  let nearest: { monster: HuntMonster; position: Point; distance: number } | undefined;
  for (const monster of monsters) {
    const position = positions.monsters[monster.id];
    if (monster.health <= 0 || !position) {
      continue;
    }

    const distance = distanceSquared(position, positions.player);
    if (distance <= basicAttack.range ** 2 && (!nearest || distance < nearest.distance)) {
      nearest = { monster, position, distance };
    }
  }
  return nearest;
}

export function advanceHunt(
  previous: HuntState,
  dtMs: number,
  frame: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
  if (previous.health <= 0) {
    return { state: previous, events: [] };
  }
  const potion = advancePotion(previous, dtMs, frame);
  const attacks = advancePlayerAttacks(potion.state, dtMs, frame);
  const melee = advanceRatMelee(attacks.state, dtMs, frame);
  return { state: melee.state, events: [...potion.events, ...attacks.events, ...melee.events] };
}

function advancePlayerAttacks(
  previous: HuntState,
  dtMs: number,
  { character, positions, intent }: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
  const movement = intent.movement;
  const lastMovement =
    movement && (movement.x !== 0 || movement.y !== 0) ? movement : previous.lastMovement;
  const basicCooldownMs = Math.max(0, previous.basicCooldownMs - dtMs);
  const spinCooldownMs = Math.max(0, previous.spinCooldownMs - dtMs);
  const energy = Math.min(
    energyRules.maximum,
    previous.energy + (dtMs / 1000) * energyRules.recoveryPerSecond,
  );
  let state = { ...previous, lastMovement, basicCooldownMs, spinCooldownMs, energy };
  const events: HuntEvent[] = [];

  function hit(monster: HuntMonster, position: Point, multiplier: number): HuntMonster {
    const damage = damageFor(character.attack, multiplier, monster.kind.defense);
    const health = Math.max(0, monster.health - damage);
    events.push({ type: "hit", target: monster.id, damage });
    if (health === 0) {
      events.push({
        type: "kill",
        target: monster.id,
        kind: monster.kind.id,
        position,
        reward: monster.kind.reward,
      });
    }
    return { ...monster, health };
  }

  if (intent.basicAttack && basicCooldownMs === 0) {
    const nearest = nearestBasicTarget(state.monsters, positions);
    const facing =
      nearest && nearest.distance > 0
        ? { x: nearest.position.x - positions.player.x, y: nearest.position.y - positions.player.y }
        : lastMovement;
    events.push({ type: "swing", facing });
    state = { ...state, basicCooldownMs: basicAttack.cooldownMs };
    if (nearest) {
      const damaged = hit(nearest.monster, nearest.position, basicAttack.multiplier);
      state.monsters = state.monsters.map((monster) =>
        monster.id === damaged.id ? damaged : monster,
      );
    }
  }

  if (intent.spinAttack && spinCooldownMs === 0 && energy >= spinAttack.energyCost) {
    events.push({ type: "spin" });
    state = {
      ...state,
      spinCooldownMs: spinAttack.cooldownMs,
      energy: energy - spinAttack.energyCost,
    };
    const jobMultipliers = spinAttack.multiplierByJobLevel;
    const multiplier = jobMultipliers[character.jobLevel - 1] ?? jobMultipliers[0];
    state.monsters = state.monsters.map((monster) => {
      const position = positions.monsters[monster.id];
      return monster.health > 0 &&
        position &&
        distanceSquared(position, positions.player) <= spinAttack.radius ** 2
        ? hit(monster, position, multiplier)
        : monster;
    });
  }

  return { state, events };
}
