import type { DropItem } from "./items";
import type { MonsterDefinition } from "./meadow";

export function rollMonsterLoot(
  monster: MonsterDefinition,
  roll: (item: DropItem) => number,
): DropItem[] {
  return monster.drops.entries.flatMap(({ item, chance, quantity = 1 }) =>
    chance === 1 || roll(item) < chance ? Array.from({ length: quantity }, () => item) : [],
  );
}
