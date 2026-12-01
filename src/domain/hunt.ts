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
  readonly monsters: readonly HuntMonster[];
}

export interface HuntPositions {
  readonly player: Point;
  readonly monsters: Readonly<Partial<Record<number, Point>>>;
}

export interface HuntFrame {
  readonly character: Pick<Character, "attack" | "defense" | "maxHealth">;
  readonly positions: HuntPositions;
  readonly intent: {
    readonly movement?: Point;
    readonly basicAttack?: boolean;
    readonly potion?: boolean;
  };
}

export type HuntEvent =
  | { readonly type: "player-hurt"; readonly damage: number }
  | { readonly type: "player-death" }
  | { readonly type: "potion-used" }
  | { readonly type: "swing"; readonly facing: Point }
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

export function advanceHunt(
  previous: HuntState,
  dtMs: number,
  frame: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
  if (previous.health <= 0) {
    return { state: previous, events: [] };
  }
  const potion = advancePotion(previous, dtMs, frame);
  const attacks = advanceBasicAttack(potion.state, dtMs, frame);
  const melee = advanceRatMelee(attacks.state, dtMs, frame);
  return { state: melee.state, events: [...potion.events, ...attacks.events, ...melee.events] };
}

function advanceBasicAttack(
  previous: HuntState,
  dtMs: number,
  { character, positions, intent }: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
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
  const events: HuntEvent[] = [{ type: "swing", facing }];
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
