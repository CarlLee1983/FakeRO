import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import type { Id } from "./meadow";

const redPotion = {
  id: "red-potion" as Id<"consumable">,
  healing: 40,
  cooldownMs: 4000,
} as const;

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
      health: Math.min(character.maxHealth, previous.health + redPotion.healing),
      potions: previous.potions - 1,
      potionCooldownMs: redPotion.cooldownMs,
    },
    events: [{ type: "potion-used" }],
  };
}
