import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import { redPotion } from "./items";

export function advancePotion(
  previous: HuntState,
  dtMs: number,
  { character, intent }: HuntFrame,
): { state: HuntState; events: readonly HuntEvent[] } {
  const potionIntervalRemainingMs = Math.max(0, previous.potionIntervalRemainingMs - dtMs);
  if (
    !intent.potion ||
    potionIntervalRemainingMs > 0 ||
    previous.potions <= 0 ||
    previous.health >= character.maxHealth
  ) {
    return { state: { ...previous, potionIntervalRemainingMs }, events: [] };
  }

  return {
    state: {
      ...previous,
      potions: previous.potions - 1,
      health: Math.min(character.maxHealth, previous.health + redPotion.healing),
      potionIntervalRemainingMs: redPotion.useIntervalMs,
    },
    events: [{ type: "potion-used" }],
  };
}
