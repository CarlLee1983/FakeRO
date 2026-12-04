import { expect, test } from "vitest";
import { monsterCombatStats } from "./meadow";

test("怪物的命中、迴避與軟防禦由等級和素質推導", () => {
  expect(
    monsterCombatStats({
      level: 12,
      stats: { str: 5, agi: 14, vit: 3, int: 1, dex: 7, luk: 2 },
    }),
  ).toEqual({ hit: 19, flee: 26, softDef: 3 });
});
