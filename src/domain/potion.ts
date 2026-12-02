import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import { redPotion } from "./items";

export function advancePotion(
  previous: HuntState,
  dtMs: number,
  { character, intent }: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
  const potionCooldownMs = Math.max(0, previous.potionCooldownMs - dtMs);
  if (
    !intent.potion ||
    potionCooldownMs > 0 ||
    previous.potions <= 0 ||
    previous.health >= character.maxHealth
  ) {
    return { state: { ...previous, potionCooldownMs }, events: [] };
  }

  return {
    state: {
      ...previous,
      potions: previous.potions - 1,
      health: Math.min(character.maxHealth, previous.health + redPotion.healing),
      potionCooldownMs: redPotion.cooldownMs,
    },
    events: [{ type: "potion-used" }],
  };
}
