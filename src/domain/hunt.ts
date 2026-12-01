import type { Character } from "./character";
import { type Id, isAtEntrance, type MonsterDefinition, meadow, type Point } from "./meadow";

export const basicAttack = {
  id: "basic-attack" as Id<"skill">,
  range: 48,
  multiplier: 1,
  cooldownMs: 550,
} as const;

const pickupRadius = 64;
const respawnDelayMs = 6000;
const respawnClearance = 200;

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
}

export interface HuntState {
  readonly health: number;
  readonly lastMovement: Point;
  readonly basicCooldownMs: number;
  readonly monsters: readonly HuntMonster[];
  readonly groundDrops: readonly GroundDrop[];
}

export interface HuntPositions {
  readonly player: Point;
  readonly monsters: Readonly<Partial<Record<number, Point>>>;
}

export interface HuntFrame {
  readonly character: Pick<Character, "attack">;
  readonly positions: HuntPositions;
  readonly intent: {
    readonly movement?: Point;
    readonly basicAttack?: boolean;
  };
}

type CombatEvent =
  | { readonly type: "swing"; readonly facing: Point }
  | { readonly type: "hit"; readonly target: number; readonly damage: number }
  | {
      readonly type: "kill";
      readonly target: number;
      readonly kind: Id<"monster">;
      readonly position: Point;
      readonly reward: MonsterDefinition["reward"];
    };

type KillEvent = Extract<CombatEvent, { type: "kill" }>;
export type HuntEvent =
  | { readonly type: "respawn"; readonly target: number; readonly position: Point }
  | { readonly type: "pickup"; readonly material: Id<"material">; readonly position: Point }
  | Exclude<CombatEvent, KillEvent>
  | (KillEvent & { readonly drops: readonly Id<"material">[] });

export function createHunt(character: Pick<Character, "maxHealth">): HuntState {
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
    lastMovement: { x: 1, y: 0 },
    basicCooldownMs: 0,
    monsters,
    groundDrops: [],
  };
}

export function damageFor(attack: number, multiplier: number, defense: number): number {
  return Math.max(1, Math.floor(attack * multiplier) - defense);
}

export function monsterPursuit(monster: HuntMonster, from: Point, player: Point): Point {
  const { noticeRadius, stopDistance, speed } = monster.kind.pursuit;
  const x = player.x - from.x;
  const y = player.y - from.y;
  const distance = Math.hypot(x, y);
  if (
    monster.health <= 0 ||
    isAtEntrance(player) ||
    distance > noticeRadius ||
    distance <= stopDistance
  ) {
    return { x: 0, y: 0 };
  }

  return { x: (x / distance) * speed, y: (y / distance) * speed };
}

function advanceCombat(
  previous: HuntState,
  dtMs: number,
  { character, positions, intent }: HuntFrame,
): { state: HuntState; events: readonly CombatEvent[] } {
  const movement = intent.movement;
  const lastMovement =
    movement && (movement.x !== 0 || movement.y !== 0) ? movement : previous.lastMovement;
  const basicCooldownMs = Math.max(0, previous.basicCooldownMs - dtMs);
  const state = { ...previous, lastMovement, basicCooldownMs };
  if (!intent.basicAttack || basicCooldownMs > 0) {
    return { state, events: [] };
  }

  let nearest: { monster: HuntMonster; position: Point; distanceSquared: number } | undefined;
  for (const monster of state.monsters) {
    const position = positions.monsters[monster.id];
    if (monster.health <= 0 || !position) {
      continue;
    }

    const distanceSquared =
      (position.x - positions.player.x) ** 2 + (position.y - positions.player.y) ** 2;
    if (
      distanceSquared <= basicAttack.range ** 2 &&
      (!nearest || distanceSquared < nearest.distanceSquared)
    ) {
      nearest = { monster, position, distanceSquared };
    }
  }

  const facing =
    nearest && nearest.distanceSquared > 0
      ? { x: nearest.position.x - positions.player.x, y: nearest.position.y - positions.player.y }
      : lastMovement;
  const events: CombatEvent[] = [{ type: "swing", facing }];
  const afterSwing = { ...state, basicCooldownMs: basicAttack.cooldownMs };
  if (!nearest) {
    return { state: afterSwing, events };
  }

  const { monster, position } = nearest;
  const damage = damageFor(character.attack, basicAttack.multiplier, monster.kind.defense);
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

  return {
    state: {
      ...afterSwing,
      monsters: state.monsters.map((other) =>
        other.id === monster.id ? { ...other, health } : other,
      ),
    },
    events,
  };
}

function respawnPosition(monster: HuntMonster, player: Point): Point | undefined {
  const distanceToPlayer = (point: Point) => Math.hypot(point.x - player.x, point.y - player.y);
  if (distanceToPlayer(monster.spawnPosition) > respawnClearance) {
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
  return distanceToPlayer(corner) > respawnClearance ? corner : undefined;
}

export function advanceHunt(
  previous: HuntState,
  dtMs: number,
  frame: HuntFrame,
  rng: Rng,
): { state: HuntState; events: readonly HuntEvent[] } {
  const combat = advanceCombat(previous, dtMs, frame);
  const events: HuntEvent[] = [];
  const groundDrops: GroundDrop[] = [];
  for (const drop of previous.groundDrops) {
    const player = frame.positions.player;
    if (Math.hypot(drop.position.x - player.x, drop.position.y - player.y) <= pickupRadius) {
      events.push({ type: "pickup", ...drop });
    } else {
      groundDrops.push(drop);
    }
  }

  for (const event of combat.events) {
    if (event.type !== "kill") {
      events.push(event);
      continue;
    }

    const monster = combat.state.monsters.find(({ id }) => id === event.target);
    const drops = (monster?.kind.drops ?? [])
      .filter(({ chance }) => rng.next() < chance)
      .map(({ material }) => material.id);
    for (const material of drops) {
      groundDrops.push({ material, position: event.position });
    }
    events.push({ ...event, drops });
  }

  const monsters = combat.state.monsters.map((monster): HuntMonster => {
    if (monster.health > 0) {
      return monster;
    }

    const { respawnRemainingMs, id, kind, spawnPosition, spawnZoneId } = monster;
    if (respawnRemainingMs === undefined) {
      return { ...monster, respawnRemainingMs: respawnDelayMs };
    }

    const remaining = Math.max(0, respawnRemainingMs - dtMs);
    const position = remaining === 0 ? respawnPosition(monster, frame.positions.player) : undefined;
    if (!position) {
      return { ...monster, respawnRemainingMs: remaining };
    }

    events.push({ type: "respawn", target: id, position });
    return { id, kind, spawnPosition, spawnZoneId, health: kind.health };
  });

  return { state: { ...combat.state, monsters, groundDrops }, events };
}
