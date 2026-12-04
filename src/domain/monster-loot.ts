import type { DropItem } from "./items";
import type { Id, MonsterDefinition } from "./meadow";

interface DropEntry {
  readonly item: DropItem;
  readonly chancePerTenThousand: number;
  readonly quantity?: number;
}

export interface DropTable {
  readonly id: Id<"drop-table">;
  readonly entries: readonly DropEntry[] & { readonly length: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 };
}

export const dropRateScale = 10_000;

export function rollMonsterLoot(
  monster: MonsterDefinition,
  roll: (item: DropItem) => number,
): DropItem[] {
  return monster.drops.entries.flatMap(({ item, chancePerTenThousand, quantity = 1 }) =>
    roll(item) < chancePerTenThousand / dropRateScale
      ? Array.from({ length: quantity }, () => item)
      : [],
  );
}
