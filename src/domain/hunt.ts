import { followsTargetAroundObstacles } from "./attack-pattern";
import { monsterBasicDefender, playerBasicAttacker, rollBasicAttack } from "./basic-combat";
import { type AimedAttack, advanceAimedAttack } from "./beam";
import {
  type Character,
  canSit,
  characterAttackIntervalMs,
  equippedCardEffects,
  gainLoot,
  useRedPotion,
} from "./character";
import type { BodyExtents, BodyMotion } from "./charge-sweep";
import { damageFor } from "./damage";
import { advanceDash, type Dash } from "./dash";
import type { ReviveVitals } from "./death";
import { advanceMonsterReturn } from "./hunt-return";
import { type HuntGround, isInside, isWithinPursuitBounds, movementSpeed } from "./hunting-ground";
import { countPotion } from "./inventory";
import type { DropItem } from "./items";
import type { Id, MonsterDefinition, Point } from "./meadow";
import { advanceMonsterBasicAttacks } from "./monster-basic-attack";
import { rollMonsterLoot } from "./monster-loot";
import { advanceMonsterSkills, type MonsterSkill } from "./monster-skills";
import { advancePotion } from "./potion";
import type { Rng } from "./rng";
import { advanceWander, canEngage, canWander, type Wander, wanderVelocity } from "./wander";

export { damageFor } from "./damage";
export type { Rng } from "./rng";

export const basicAttack = {
  id: "basic-attack" as Id<"skill">,
  range: 48,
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

const healthRecovery = { standingMs: 6000, sittingMs: 3000, fraction: 0.02 };
const noMovement: Point = { x: 0, y: 0 };

export interface LootRng {
  roll(monster: HuntMonster, item: DropItem): number;
}

export interface GroundDrop {
  readonly item: DropItem;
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
  readonly tracking?: true;
  readonly returnTarget?: Point;
  readonly wander?: Wander;
  readonly basicCooldownMs?: number;
  readonly skillReadyAt?: Readonly<Partial<Record<MonsterSkill, number>>>;
  readonly hitByPlayerSkill?: true;
  readonly aimedAttack?: AimedAttack;
  readonly dash?: Dash;
}

export interface HuntState {
  readonly ground: HuntGround;
  readonly health: number;
  readonly sitting: boolean;
  readonly moveTo?: Point;
  readonly lockTarget?: number;
  readonly healthRecoveryMs: number;
  readonly potions: number;
  readonly potionIntervalRemainingMs: number;
  readonly lastMovement: Point;
  readonly monsterSkillTimeMs: number;
  readonly basicCooldownMs: number;
  readonly spinCooldownMs: number;
  readonly energy: number;
  readonly monsters: readonly HuntMonster[];
  readonly groundDrops: readonly GroundDrop[];
  readonly blockedPickups: ReadonlySet<GroundDrop>;
}

export interface HuntPositions {
  readonly player: Point;
  readonly monsters: Readonly<Partial<Record<number, Point>>>;
}

export interface HuntFrame {
  readonly character: Character;
  readonly positions: HuntPositions;
  /** Ground markers already presented when advancing several physics steps per render. */
  readonly pickupCandidates?: ReadonlySet<GroundDrop>;
  /** Collision-resolved player movement and body shapes for this physics step. */
  readonly chargeGeometry?: {
    readonly player: BodyMotion;
    readonly monsters: Readonly<Partial<Record<number, BodyExtents>>>;
  };
  readonly intent: {
    readonly movement?: Point;
    readonly moveTo?: Point;
    readonly lockTarget?: number;
    readonly cancelMouseCommand?: boolean;
    readonly basicAttack?: boolean;
    readonly spinAttack?: boolean;
    readonly potion?: boolean;
    readonly toggleSitting?: boolean;
  };
}

export type HuntEvent =
  | { readonly type: "respawn"; readonly target: number; readonly position: Point }
  | { readonly type: "pickup"; readonly drop: GroundDrop }
  | {
      readonly type: "pickup-blocked";
      readonly drop: GroundDrop;
      readonly reason: "equipment-id-exhausted" | "stack-full";
    }
  | { readonly type: "player-hurt"; readonly damage: number }
  | { readonly type: "miss"; readonly target: number | "player" }
  | { readonly type: "lucky"; readonly target: "player" }
  | {
      readonly type: "beam-fired";
      readonly origin: Point;
      readonly end: Point;
      readonly width: number;
    }
  | { readonly type: "player-death" }
  | { readonly type: "potion-used" }
  | { readonly type: "swing"; readonly facing: Point }
  | { readonly type: "monster-swing"; readonly target: number; readonly facing: Point }
  | { readonly type: "spin"; readonly radius: number }
  | {
      readonly type: "hit";
      readonly target: number;
      readonly damage: number;
      readonly critical?: true;
    }
  | {
      readonly type: "kill";
      readonly target: number;
      readonly kind: Id<"monster">;
      readonly position: Point;
      readonly reward: MonsterDefinition["reward"];
      readonly drops: readonly DropItem[];
    };

export function createHunt(
  character: Pick<Character, "maxHealth" | "inventory">,
  ground: HuntGround,
  reviveVitals?: ReviveVitals | null,
): HuntState {
  const monsters: HuntMonster[] = [];
  for (const zone of ground.spawnZones) {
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
    ground,
    health: reviveVitals?.health ?? character.maxHealth,
    sitting: false,
    healthRecoveryMs: 0,
    potions: countPotion(character.inventory),
    potionIntervalRemainingMs: 0,
    lastMovement: { x: 1, y: 0 },
    basicCooldownMs: 0,
    monsterSkillTimeMs: 0,
    spinCooldownMs: 0,
    energy: reviveVitals?.sp ?? energyRules.maximum,
    monsters,
    groundDrops: [],
    blockedPickups: new Set(),
  };
}

export function monsterPursuit(
  monster: HuntMonster,
  from: Point,
  player: Point,
  ground: HuntGround,
  waypoint = monster.returnTarget ?? player,
  stepSeconds = 0,
): Point {
  if (monster.health <= 0) return noMovement;
  if (monster.aimedAttack?.phase === "windup") return noMovement;
  if (canWander(monster)) return wanderVelocity(monster);
  const { pursuit } = monster.kind;
  if (!("stopDistance" in pursuit)) return noMovement;
  const { stopDistance } = pursuit;
  const speed = movementSpeed(monster.kind.movementDelayMs);
  if (monster.returnTarget) return velocityToward(from, waypoint, speed, stepSeconds);
  const { attackPattern } = monster.kind;
  if (monster.dash?.phase === "dashing") {
    if (attackPattern.type === "charge") return noMovement;
    if (attackPattern.type === "dash") {
      const { facing } = monster.dash;
      return { x: facing.x * attackPattern.speed, y: facing.y * attackPattern.speed };
    }
  }
  const distance = Math.hypot(player.x - from.x, player.y - from.y);
  if (
    monster.dash?.phase === "windup" ||
    isInside(player, ground.entrance) ||
    !canEngage(monster, distance, ground, player) ||
    // A detour remains useful in bite range when a pillar blocked the bite.
    (distance <= stopDistance && waypoint === player)
  ) {
    return noMovement;
  }

  return velocityToward(from, waypoint, speed, stepSeconds);
}

function velocityToward(from: Point, to: Point, speed: number, stepSeconds: number): Point {
  const x = to.x - from.x;
  const y = to.y - from.y;
  const distance = Math.hypot(x, y);
  if (distance === 0) return noMovement;
  // Stop at the waypoint when it is closer than a full physics step.
  const stepSpeed = distance < speed * stepSeconds ? distance / stepSeconds : speed;
  return { x: (x / distance) * stepSpeed, y: (y / distance) * stepSpeed };
}

function distanceSquared(from: Point, to: Point): number {
  return (from.x - to.x) ** 2 + (from.y - to.y) ** 2;
}

function pendingDestination(destination: Point | undefined, player: Point): Point | undefined {
  // Ignore floating-point residue after the physics step reaches the destination.
  return destination && distanceSquared(destination, player) > 1e-12 ? destination : undefined;
}

function hasLivingTarget(monsters: readonly HuntMonster[], id: number): boolean {
  return monsters.some((monster) => monster.id === id && monster.health > 0);
}

export function playerDestination(state: HuntState, positions: HuntPositions): Point | undefined {
  if (state.health <= 0 || state.sitting) return undefined;
  if (state.lockTarget !== undefined) {
    if (!hasLivingTarget(state.monsters, state.lockTarget)) return undefined;
    const target = positions.monsters[state.lockTarget];
    return target && distanceSquared(target, positions.player) > basicAttack.range ** 2
      ? target
      : undefined;
  }
  return pendingDestination(state.moveTo, positions.player);
}

function advanceNotice(
  monster: HuntMonster,
  position: Point | undefined,
  player: Point,
  ground: HuntGround,
): HuntMonster {
  const { kind } = monster;
  const { attackPattern, pursuit } = kind;
  if (
    kind.temperament === "passive" ||
    !("stopDistance" in pursuit) ||
    !followsTargetAroundObstacles(attackPattern) ||
    monster.health <= 0 ||
    !position ||
    monster.returnTarget
  ) {
    return monster;
  }
  // Notice range acquires the target; the entrance and leash end pursuit.
  const canTrack =
    !isInside(player, ground.entrance) &&
    isWithinPursuitBounds(ground, monster.spawnZoneId, player) &&
    (monster.tracking || distanceSquared(position, player) <= kind.pursuit.noticeRadius ** 2);
  const tracking = canTrack ? true : undefined;
  return tracking === monster.tracking ? monster : { ...monster, tracking };
}

function basicTargetInRange(
  monsters: readonly HuntMonster[],
  positions: HuntPositions,
  lockTarget?: number,
) {
  let nearest: { monster: HuntMonster; position: Point; distance: number } | undefined;
  for (const monster of monsters) {
    const position = positions.monsters[monster.id];
    if (
      monster.health <= 0 ||
      !position ||
      (lockTarget !== undefined && monster.id !== lockTarget)
    ) {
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
  lootRng: LootRng = { roll: () => rng.next() },
): {
  state: HuntState;
  events: readonly HuntEvent[];
  movement: Point;
  monsterMoves: ReadonlyMap<number, Point>;
} {
  if (previous.health <= 0) {
    return { state: previous, events: [], movement: noMovement, monsterMoves: new Map() };
  }

  const { moveTo, lockTarget, cancelMouseCommand } = frame.intent;
  const storedLockTarget = cancelMouseCommand ? undefined : previous.lockTarget;
  const storedMoveTo = cancelMouseCommand ? undefined : previous.moveTo;
  const nextLockTarget = moveTo ? undefined : (lockTarget ?? storedLockTarget);
  const nextMoveTo = moveTo ?? (lockTarget === undefined ? storedMoveTo : undefined);
  const requestedMovement = frame.intent.movement ?? noMovement;
  const wantsAction =
    requestedMovement.x !== 0 ||
    requestedMovement.y !== 0 ||
    moveTo !== undefined ||
    lockTarget !== undefined ||
    frame.intent.basicAttack ||
    frame.intent.spinAttack ||
    frame.intent.potion;
  const sitting =
    !wantsAction &&
    canSit(frame.character) &&
    (frame.intent.toggleSitting ? !previous.sitting : previous.sitting);
  // Direct movement and attacks wait a frame after standing. Mouse commands persist in state.
  const movement = previous.sitting || sitting ? noMovement : requestedMovement;
  const attackFrame = previous.sitting || sitting ? { ...frame, intent: {} } : frame;
  const monstersAfterLeash = previous.monsters.map((monster) => {
    const position = frame.positions.monsters[monster.id];
    const afterLeash = advanceMonsterReturn(
      monster,
      position,
      previous.ground,
      frame.positions.player,
    );
    return advanceNotice(afterLeash, position, frame.positions.player, previous.ground);
  });
  const potion = advancePotion({ ...previous, monsters: monstersAfterLeash }, dtMs, frame);
  const attacks = advancePlayerAttacks(
    potion.state,
    dtMs,
    potion.events.length
      ? { ...attackFrame, character: useRedPotion(frame.character) }
      : attackFrame,
    rng,
    lootRng,
    previous.sitting || sitting ? undefined : nextLockTarget,
  );
  const monsterSkills = advanceMonsterSkills(attacks.state, dtMs, frame.positions, rng);
  const monsterBasics = advanceMonsterBasicAttacks(monsterSkills, dtMs, frame, rng);
  const dash = advanceDash(monsterBasics.state, dtMs, frame);
  const aimed = advanceAimedAttack(dash.state, dtMs, frame);
  const wandering = advanceWander(aimed.state, dtMs, frame, rng);
  const events = [
    ...potion.events,
    ...attacks.events,
    ...monsterBasics.events,
    ...dash.events,
    ...aimed.events,
  ];
  // A respawn can reuse the same monster ID, so check the lock before respawning.
  const livingLock =
    wandering.health > 0 &&
    nextLockTarget !== undefined &&
    hasLivingTarget(wandering.monsters, nextLockTarget)
      ? nextLockTarget
      : undefined;
  const monsters = wandering.monsters.map((monster) =>
    advanceRespawn(monster, dtMs, frame.positions.player, previous.ground, events),
  );
  const nextSitting = sitting && aimed.state.health === attacks.state.health;
  const { maxHealth } = frame.character;
  const intervalMs = previous.sitting ? healthRecovery.sittingMs : healthRecovery.standingMs;
  const elapsedMs =
    potion.state.health < maxHealth && wandering.health > 0 ? previous.healthRecoveryMs + dtMs : 0;
  const ticks = Math.floor(elapsedMs / intervalMs);
  const recoveryPerTick = Math.max(1, maxHealth * healthRecovery.fraction);
  const health = Math.min(
    maxHealth,
    Math.round((wandering.health + ticks * recoveryPerTick) * 100) / 100,
  );
  const healthRecoveryMs =
    nextSitting === previous.sitting && health < maxHealth ? elapsedMs % intervalMs : 0;
  return {
    state: {
      ...wandering,
      monsters,
      health,
      sitting: nextSitting,
      healthRecoveryMs,
      lockTarget: livingLock,
      moveTo: health > 0 ? pendingDestination(nextMoveTo, frame.positions.player) : undefined,
    },
    events,
    movement,
    monsterMoves: dash.monsterMoves,
  };
}

function advancePlayerAttacks(
  previous: HuntState,
  dtMs: number,
  { character, positions, intent, pickupCandidates }: HuntFrame,
  rng: Rng,
  lootRng: LootRng,
  lockTarget: number | undefined,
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
  const blockedPickups = new Set<GroundDrop>();
  let recipient = character;
  for (const drop of previous.groundDrops) {
    if (
      (pickupCandidates && !pickupCandidates.has(drop)) ||
      distanceSquared(drop.position, positions.player) > previous.ground.pickupRadius ** 2
    ) {
      groundDrops.push(drop);
      continue;
    }

    // Earlier pickups in this step may already have taken the last available capacity.
    const next = gainLoot(recipient, drop.item);
    if (next !== recipient) {
      recipient = next;
      events.push({ type: "pickup", drop });
      continue;
    }

    groundDrops.push(drop);
    blockedPickups.add(drop);
    if (!previous.blockedPickups.has(drop)) {
      const reason = drop.item.category === "equipment" ? "equipment-id-exhausted" : "stack-full";
      events.push({ type: "pickup-blocked", drop, reason });
    }
  }
  let state = {
    ...previous,
    lastMovement,
    basicCooldownMs,
    spinCooldownMs,
    energy,
    groundDrops,
    blockedPickups,
  };
  let kills = 0;

  function hit(
    monster: HuntMonster,
    position: Point,
    damage: number,
    critical?: true,
  ): HuntMonster {
    const health = Math.max(0, monster.health - damage);
    events.push({ type: "hit", target: monster.id, damage, ...(critical && { critical }) });
    if (health === 0) {
      kills += 1;
      const drops = rollMonsterLoot(monster.kind, (item) => lootRng.roll(monster, item));
      for (const item of drops) {
        groundDrops.push({ item, position });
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
    const provoked = health > 0 && !monster.returnTarget && monster.kind.temperament === "passive";
    return provoked ? { ...monster, health, provoked, wander: undefined } : { ...monster, health };
  }

  const lockedInRange =
    basicCooldownMs === 0 && lockTarget !== undefined
      ? basicTargetInRange(state.monsters, positions, lockTarget)
      : undefined;
  const manualAttack = lockTarget === undefined && intent.basicAttack;
  if (basicCooldownMs === 0 && (lockedInRange || manualAttack)) {
    const target = lockedInRange ?? basicTargetInRange(state.monsters, positions);
    const facing =
      target && target.distance > 0
        ? { x: target.position.x - positions.player.x, y: target.position.y - positions.player.y }
        : lastMovement;
    events.push({ type: "swing", facing });
    state = { ...state, basicCooldownMs: characterAttackIntervalMs(character) };
    if (target) {
      const outcome = rollBasicAttack(
        playerBasicAttacker(character),
        monsterBasicDefender(target.monster.kind),
        rng,
      );
      if (outcome.type === "miss") {
        events.push({ type: "miss", target: target.monster.id });
      } else if ("damage" in outcome) {
        const damaged = hit(
          target.monster,
          target.position,
          outcome.damage,
          outcome.type === "critical" ? true : undefined,
        );
        state.monsters = state.monsters.map((monster) =>
          monster.id === damaged.id ? damaged : monster,
        );
      }
    }
  }

  if (intent.spinAttack && spinCooldownMs === 0 && energy >= spinAttack.energyCost) {
    const radius = equippedCardEffects(character, "weapon").reduce<number>(
      (total, effect) => total + (effect.type === "spin-radius" ? effect.amount : 0),
      spinAttack.radius,
    );
    events.push({ type: "spin", radius });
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
        distanceSquared(position, positions.player) <= radius ** 2
        ? {
            ...hit(
              monster,
              position,
              damageFor(character.attack, multiplier, monster.kind.hardDef),
            ),
            hitByPlayerSkill: true as const,
          }
        : monster;
    });
  }

  if (kills > 0) {
    const recoveryPerKill = equippedCardEffects(character, "weapon").reduce(
      (total, effect) => total + (effect.type === "kill-energy" ? effect.amount : 0),
      0,
    );
    state.energy = Math.min(energyRules.maximum, state.energy + kills * recoveryPerKill);
  }

  return { state, events };
}

function respawnPosition(
  monster: HuntMonster,
  player: Point,
  ground: HuntGround,
): Point | undefined {
  if (distanceSquared(monster.spawnPosition, player) > ground.respawn.clearance ** 2) {
    return monster.spawnPosition;
  }

  const zone = ground.spawnZones.find(({ id }) => id === monster.spawnZoneId);
  if (!zone) {
    return undefined;
  }

  // The farthest corner is the farthest point in the rectangular spawn zone.
  const corner = {
    x: player.x < zone.x + zone.width / 2 ? zone.x + zone.width : zone.x,
    y: player.y < zone.y + zone.height / 2 ? zone.y + zone.height : zone.y,
  };
  return distanceSquared(corner, player) > ground.respawn.clearance ** 2 ? corner : undefined;
}

function advanceRespawn(
  monster: HuntMonster,
  dtMs: number,
  player: Point,
  ground: HuntGround,
  events: HuntEvent[],
): HuntMonster {
  if (monster.health > 0) {
    return monster;
  }

  const { respawnRemainingMs, id, kind, spawnPosition, spawnZoneId } = monster;
  if (respawnRemainingMs === undefined) {
    const zone = ground.spawnZones.find(({ id }) => id === spawnZoneId);
    return { ...monster, respawnRemainingMs: zone?.respawnDelayMs ?? ground.respawn.delayMs };
  }

  const remaining = Math.max(0, respawnRemainingMs - dtMs);
  const position = remaining === 0 ? respawnPosition(monster, player, ground) : undefined;
  if (!position) {
    return { ...monster, respawnRemainingMs: remaining };
  }

  events.push({ type: "respawn", target: id, position });
  return { id, kind, spawnPosition, spawnZoneId, health: kind.health };
}
