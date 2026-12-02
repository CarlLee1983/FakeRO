import { type Character, equippedCardEffects } from "./character";
import type { HuntEvent } from "./hunt";

export function damageFor(attack: number, multiplier: number, defense: number): number {
  return Math.max(1, Math.floor(attack * multiplier) - defense);
}

interface IncomingHit {
  readonly type: "melee" | "non-melee";
  readonly damage: number;
}

export function hurtPlayer(
  previousHealth: number,
  character: Pick<Character, "inventory" | "equipped">,
  hit: IncomingHit,
): { health: number; events: readonly HuntEvent[] } {
  const multiplier =
    hit.type === "melee"
      ? equippedCardEffects(character, "armor").reduce(
          (total, effect) => total * (effect.type === "melee-damage" ? effect.multiplier : 1),
          1,
        )
      : 1;
  const damage = multiplier === 1 ? hit.damage : Math.max(1, Math.floor(hit.damage * multiplier));
  const health = Math.max(0, previousHealth - damage);
  const events: HuntEvent[] = [{ type: "player-hurt", damage }];
  if (health === 0) events.push({ type: "player-death" });
  return { health, events };
}
