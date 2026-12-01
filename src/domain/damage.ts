import type { HuntEvent } from "./hunt";

export function damageFor(attack: number, multiplier: number, defense: number): number {
  return Math.max(1, Math.floor(attack * multiplier) - defense);
}

export function hurtPlayer(
  previousHealth: number,
  damage: number,
): { health: number; events: readonly HuntEvent[] } {
  const health = Math.max(0, previousHealth - damage);
  const events: HuntEvent[] = [{ type: "player-hurt", damage }];
  if (health === 0) events.push({ type: "player-death" });
  return { health, events };
}
