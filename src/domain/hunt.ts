import { advanceBeeDash, type BeeDash } from "./bee-dash";
import type { Character } from "./character";
import { damageFor } from "./damage";
import { type Id, isAtEntrance, type MonsterDefinition, meadow, type Point } from "./meadow";
import { advancePotion } from "./potion";
import { advanceRatMelee, type RatMelee } from "./rat-melee";
import { advanceWander, isUnprovoked, type Wander, wanderVelocity } from "./wander";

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

export const energyRules = {
  id: "energy" as Id<"resource">,
  maximum: 30,
  recoveryPerSecond: 1,
} as const;

export interface Rng {
  next(): number;
}

interface GroundDrop {
  readonly material: Id<"material">;
  readonly position: Point;
}

export interface HuntMonster {
  readonly id: number;
  readonly kind: MonsterDefinition;
  readonly spawnZoneId: Id<"spawn-zone">;
  readonly spawnPosition: Point;
  readonly respawnRemainingMs?: number;
  readonly health: number;
  /** 被動怪被角色命中後為 true（激怒）；補生後回到未激怒。 */
  readonly provoked?: boolean;
  readonly wander?: Wander;
  readonly melee?: RatMelee;
  readonly dash?: BeeDash;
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
  readonly groundDrops: readonly GroundDrop[];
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
  | { readonly type: "respawn"; readonly target: number; readonly position: Point }
  | { readonly type: "pickup"; readonly material: Id<"material">; readonly position: Point }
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
      readonly drops: readonly Id<"material">[];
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
    groundDrops: [],
  };
}

export function monsterPursuit(monster: HuntMonster, from: Point, player: Point): Point {
  if (monster.health > 0 && monster.dash?.phase === "dashing" && monster.kind.dash) {
    const { facing } = monster.dash;
    return { x: facing.x * monster.kind.dash.speed, y: facing.y * monster.kind.dash.speed };
  }
  if (monster.health > 0 && isUnprovoked(monster)) {
    return wanderVelocity(monster);
  }
  const { stopDistance, speed } = monster.kind.pursuit;
  const x = player.x - from.x;
  const y = player.y - from.y;
  const distance = Math.hypot(x, y);
  if (
    monster.health <= 0 ||
    monster.melee?.phase === "windup" ||
    monster.dash?.phase === "windup" ||
    isAtEntrance(player) ||
    (monster.kind.temperament === "aggressive" && distance > monster.kind.pursuit.noticeRadius) ||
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
  rng: Rng,
): { state: HuntState; events: readonly HuntEvent[] } {
  if (previous.health <= 0) {
    return { state: previous, events: [] };
  }
  const potion = advancePotion(previous, dtMs, frame);
  const attacks = advancePlayerAttacks(potion.state, dtMs, frame, rng);
  const melee = advanceRatMelee(attacks.state, dtMs, frame);
  const dash = advanceBeeDash(melee.state, dtMs, frame);
  const wandering = advanceWander(dash.state, dtMs, frame, rng);
  const events = [...potion.events, ...attacks.events, ...melee.events, ...dash.events];
  const monsters = wandering.monsters.map((monster) =>
    advanceRespawn(monster, dtMs, frame.positions.player, events),
  );
  return { state: { ...wandering, monsters }, events };
}

function advancePlayerAttacks(
  previous: HuntState,
  dtMs: number,
  { character, positions, intent }: HuntFrame,
  rng: Rng,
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
  const events: HuntEvent[] = [];
  const groundDrops: GroundDrop[] = [];
  for (const drop of previous.groundDrops) {
    if (distanceSquared(drop.position, positions.player) <= meadow.pickupRadius ** 2) {
      events.push({ type: "pickup", ...drop });
    } else {
      groundDrops.push(drop);
    }
  }
  let state = { ...previous, lastMovement, basicCooldownMs, spinCooldownMs, energy, groundDrops };

  function hit(monster: HuntMonster, position: Point, multiplier: number): HuntMonster {
    const damage = damageFor(character.attack, multiplier, monster.kind.defense);
    const health = Math.max(0, monster.health - damage);
    events.push({ type: "hit", target: monster.id, damage });
    if (health === 0) {
      const drops = monster.kind.drops.entries
        .filter(({ chance }) => rng.next() < chance)
        .map(({ material }) => material.id);
      for (const material of drops) {
        groundDrops.push({ material, position });
      }
      events.push({
        type: "kill",
        target: monster.id,
        kind: monster.kind.id,
        position,
        reward: monster.kind.reward,
        drops,
      });
    }
    const provoked = health > 0 && monster.kind.temperament === "passive";
    return provoked ? { ...monster, health, provoked, wander: undefined } : { ...monster, health };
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

function respawnPosition(monster: HuntMonster, player: Point): Point | undefined {
  if (distanceSquared(monster.spawnPosition, player) > meadow.respawn.clearance ** 2) {
    return monster.spawnPosition;
  }

  const zone = meadow.spawnZones.find(({ id }) => id === monster.spawnZoneId);
  if (!zone) {
    return undefined;
  }

  // The farthest corner is the farthest point in the rectangular spawn zone.
  const corner = {
    x: player.x < zone.x + zone.width / 2 ? zone.x + zone.width : zone.x,
    y: player.y < zone.y + zone.height / 2 ? zone.y + zone.height : zone.y,
  };
  return distanceSquared(corner, player) > meadow.respawn.clearance ** 2 ? corner : undefined;
}

function advanceRespawn(
  monster: HuntMonster,
  dtMs: number,
  player: Point,
  events: HuntEvent[],
): HuntMonster {
  if (monster.health > 0) {
    return monster;
  }

  const { respawnRemainingMs, id, kind, spawnPosition, spawnZoneId } = monster;
  if (respawnRemainingMs === undefined) {
    return { ...monster, respawnRemainingMs: meadow.respawn.delayMs };
  }

  const remaining = Math.max(0, respawnRemainingMs - dtMs);
  const position = remaining === 0 ? respawnPosition(monster, player) : undefined;
  if (!position) {
    return { ...monster, respawnRemainingMs: remaining };
  }

  events.push({ type: "respawn", target: id, position });
  return { id, kind, spawnPosition, spawnZoneId, health: kind.health };
}
