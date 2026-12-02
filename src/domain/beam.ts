import { damageFor, hurtPlayer } from "./damage";
import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import { crossesInterior, firstInteriorFraction, isInside, type Rectangle } from "./hunting-ground";
import type { Point } from "./meadow";
import { canEngage } from "./wander";

export interface BeamRules {
  readonly type: "beam";
  readonly range: number;
  readonly width: number;
  readonly intervalMs: number;
  readonly windupMs: number;
  readonly multiplier: number;
}

export type Beam =
  | { readonly phase: "windup"; readonly remainingMs: number; readonly facing: Point }
  | { readonly phase: "cooldown"; readonly remainingMs: number };

export function hasSight(from: Point, to: Point, obstacles: readonly Rectangle[]): boolean {
  return !obstacles.some((obstacle) => crossesInterior(from, to, obstacle));
}

export function lockedBeamReach(
  origin: Point,
  facing: Point,
  range: number,
  obstacles: readonly Rectangle[],
): number {
  const end = { x: origin.x + facing.x * range, y: origin.y + facing.y * range };
  let fraction = 1;
  for (const obstacle of obstacles) {
    fraction = Math.min(fraction, firstInteriorFraction(origin, end, obstacle) ?? 1);
  }
  return fraction * range;
}

export function beamHits(
  origin: Point,
  facing: Point,
  reach: number,
  width: number,
  player: Point,
): boolean {
  const x = player.x - origin.x;
  const y = player.y - origin.y;
  const along = x * facing.x + y * facing.y;
  const across = x * facing.y - y * facing.x;
  return along >= 0 && along <= reach && Math.abs(across) <= width / 2;
}

export function advanceBeam(
  state: HuntState,
  dtMs: number,
  { character, positions }: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
  const events: HuntEvent[] = [];
  let health = state.health;
  const player = positions.player;
  const { entrance, obstacles } = state.ground;
  const atEntrance = isInside(player, entrance);
  const monsters = state.monsters.map((monster) => {
    const rules = monster.kind.attackPattern;
    const position = positions.monsters[monster.id];
    const { beam } = monster;
    if (monster.health <= 0) return beam ? { ...monster, beam: undefined } : monster;
    if (health <= 0 || rules.type !== "beam" || !position || monster.returnTarget) return monster;

    const remainingMs = (beam?.remainingMs ?? 0) - dtMs;
    if (beam && remainingMs > 0) {
      return { ...monster, beam: { ...beam, remainingMs } };
    }
    if (beam?.phase === "windup") {
      const reach = lockedBeamReach(position, beam.facing, rules.range, obstacles);
      events.push({
        type: "beam-fired",
        origin: position,
        end: { x: position.x + beam.facing.x * reach, y: position.y + beam.facing.y * reach },
        width: rules.width,
      });
      if (!atEntrance && beamHits(position, beam.facing, reach, rules.width, player)) {
        const hit = hurtPlayer(health, character, {
          type: "non-melee",
          damage: damageFor(monster.kind.attack, rules.multiplier, character.defense),
        });
        health = hit.health;
        events.push(...hit.events);
      }
      return {
        ...monster,
        beam: {
          phase: "cooldown" as const,
          remainingMs: Math.max(0, rules.intervalMs - rules.windupMs + remainingMs),
        },
      };
    }

    const x = player.x - position.x;
    const y = player.y - position.y;
    const distance = Math.hypot(x, y);
    if (
      !atEntrance &&
      distance <= rules.range &&
      canEngage(monster, distance) &&
      hasSight(position, player, obstacles)
    ) {
      const facing = distance === 0 ? { x: 1, y: 0 } : { x: x / distance, y: y / distance };
      return {
        ...monster,
        beam: { phase: "windup" as const, remainingMs: rules.windupMs, facing },
      };
    }
    return beam ? { ...monster, beam: undefined } : monster;
  });
  return { state: { ...state, health, monsters }, events };
}
