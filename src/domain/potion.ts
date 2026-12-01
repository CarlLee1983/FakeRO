import type { HuntEvent, HuntFrame, HuntState } from "./hunt";
import type { Id } from "./meadow";

export const redPotion = {
  id: "red-potion" as Id<"consumable">,
  initialCount: 3,
  healing: 40,
  cooldownMs: 4000,
} as const;

export function consumePotion<Stock extends { readonly potions: number }>(
  stock: Stock,
): Omit<Stock, "potions"> & { readonly potions: number } {
  return stock.potions > 0 ? { ...stock, potions: stock.potions - 1 } : stock;
}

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
      ...consumePotion(previous),
      health: Math.min(character.maxHealth, previous.health + redPotion.healing),
      potionCooldownMs: redPotion.cooldownMs,
    },
    events: [{ type: "potion-used" }],
  };
}
