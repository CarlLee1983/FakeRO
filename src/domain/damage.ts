import { type Character, equippedCardEffects } from "./character";
import type { HuntEvent } from "./hunt";
import type { MonsterDefinition } from "./meadow";

export const minimumDamage = 1;

export function damageFor(attack: number, multiplier: number, defense: number): number {
  return Math.max(minimumDamage, Math.floor(attack * multiplier) - defense);
}

export type AttackType = "melee" | "non-melee";

interface IncomingHit {
  readonly monsterSize: MonsterDefinition["size"];
  readonly damage: number;
  readonly attacker: Extract<HuntEvent, { type: "player-death" }>["attacker"];
}

export function hurtPlayer(
  previousHealth: number,
  character: Pick<Character, "inventory" | "equipped">,
  hit: IncomingHit,
): { health: number; events: readonly HuntEvent[] } {
  const multiplier =
    hit.monsterSize === "medium"
      ? equippedCardEffects(character, "shield").reduce(
          (total, effect) =>
            (total * (effect.type === "medium-damage-reduction" ? 100 - effect.percent : 100)) /
            100,
          100,
        )
      : 100;
  const damage =
    multiplier === 100
      ? hit.damage
      : Math.max(minimumDamage, Math.floor((hit.damage * multiplier) / 100));
  const health = Math.max(0, previousHealth - damage);
  const events: HuntEvent[] = [{ type: "player-hurt", damage }];
  if (health === 0) events.push({ type: "player-death", attacker: hit.attacker });
  return { health, events };
}
