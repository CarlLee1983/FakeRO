import { expect, test } from "vitest";
import {
  expectedBasicAttackDamage,
  expectedBasicAttackPacing,
  hitRate,
  monsterBasicAttacker,
  monsterBasicDefender,
  playerBasicAttacker,
  rollBasicAttack,
  surroundedDefense,
} from "./basic-combat";
import { allocateStats, changeEquipment, createCharacter, gainLoot } from "./character";
import { tideBlade } from "./items";
import { grassRat } from "./meadow";
import { seededRng } from "./rng";

test("普攻命中率限制在 5–100%", () => {
  expect(hitRate(2, 2)).toBe(80);
  expect(hitRate(2, 120)).toBe(5);
  expect(hitRate(120, 2)).toBe(100);
});

const attacker = {
  actor: "player",
  hit: 1,
  critRate: 11,
  weaponType: "dagger",
  attackRange: { min: 20, max: 80 },
  statusAttack: 10,
  element: "water",
} as const;

const defender = {
  actor: "monster",
  flee: 900,
  hardDef: 20,
  softDef: 8,
  luk: 30,
  size: "medium",
  element: "fire",
  elementLevel: 1,
} as const;

function rng(...values: number[]) {
  return {
    next() {
      const value = values.shift();
      if (value === undefined) throw new Error("unexpected combat roll");
      return value;
    },
  };
}

test("怪物 LUK 每 5 點抵銷 1% 爆擊，爆擊必中、取武器上限並略過 DEF", () => {
  expect(rollBasicAttack(attacker, defender, rng(0.049))).toEqual({
    type: "critical",
    damage: 105,
  });
  expect(rollBasicAttack(attacker, defender, rng(0.05, 0.05))).toEqual({ type: "miss" });
});

test("武器體型倍率只乘武器 ATK，再加素質攻擊，依序扣硬 DEF、軟 DEF 並套屬性", () => {
  expect(rollBasicAttack(attacker, defender, rng(0.5, 0.049, 0))).toEqual({
    type: "hit",
    damage: 18,
  });
  expect(
    rollBasicAttack(attacker, { ...defender, size: "large", element: "earth" }, rng(0.5, 0, 0)),
  ).toEqual({ type: "hit", damage: 8 });
});

test("完全迴避優先於命中；怪物只擲完全迴避、命中與傷害", () => {
  const monster = { actor: "monster", hit: 200, attackRange: { min: 24, max: 24 } } as const;
  const hero = {
    actor: "player",
    flee: 80,
    hardDef: 20,
    softDef: 4,
    perfectDodge: 4,
    attackers: 1,
  } as const;
  expect(rollBasicAttack(monster, hero, rng(0.039))).toEqual({ type: "lucky" });
  expect(rollBasicAttack(monster, hero, rng(0.04, 0.999))).toEqual({ type: "hit", damage: 15 });
});

test("期望傷害包含扣除 LUK 的爆擊並平均每個已取整的普攻值", () => {
  // Five normal weapon rolls (20–24) give 18, 18, 18, 19 and 21. Crit deals 42.
  expect(
    expectedBasicAttackDamage({ ...attacker, attackRange: { min: 20, max: 24 } }, defender),
  ).toBeCloseTo(2.993, 8);
});

test("怪物固定傷害仍計入完全迴避", () => {
  const monster = { actor: "monster", hit: 200, attackRange: { min: 24, max: 24 } } as const;
  const hero = {
    actor: "player",
    flee: 80,
    hardDef: 20,
    softDef: 4,
    perfectDodge: 4,
    attackers: 1,
  } as const;
  expect(expectedBasicAttackDamage(monster, hero)).toBeCloseTo(14.4, 8);
});

test("三隻以上才開始按鎖定數折減 FLEE 與兩項 DEF", () => {
  const defense = { flee: 80, hardDef: 20, softDef: 40 };
  expect(surroundedDefense(defense, 2)).toEqual(defense);
  expect(surroundedDefense(defense, 3)).toEqual({ flee: 72, hardDef: 19, softDef: 38 });
  expect(surroundedDefense(defense, 4)).toEqual({ flee: 64, hardDef: 18, softDef: 36 });
  expect(surroundedDefense(defense, 30)).toEqual({ flee: 1, hardDef: 0, softDef: 0 });
});

test("同一種子重播 Miss、爆擊與浮動傷害", () => {
  const sequence = (seed: number) => {
    const seeded = seededRng(seed);
    return Array.from({ length: 12 }, () =>
      rollBasicAttack(attacker, { ...defender, flee: 40, luk: 0 }, seeded),
    );
  };
  const first = sequence(1);
  expect(sequence(1)).toEqual(first);
  expect(sequence(2)).not.toEqual(first);
  expect(first.map(({ type }) => type)).toContain("critical");
  expect(first.map(({ type }) => type)).toContain("miss");
  expect(
    new Set(first.flatMap((result) => ("damage" in result ? [result.damage] : []))).size,
  ).toBeGreaterThan(2);
});

test("潮紋刀的水屬性對地 2、水 1、水 2 的倍率各異", () => {
  const hero = playerBasicAttacker(gainLootAndEquipTideBlade());
  const damageAgainst = (element: "earth" | "water", elementLevel: 1 | 2) =>
    rollBasicAttack(
      hero,
      { ...defender, flee: 0, size: "medium", hardDef: 0, softDef: 0, element, elementLevel },
      rng(0.5, 0, 0.4),
    );
  expect(damageAgainst("earth", 2)).toEqual({ type: "hit", damage: 24 });
  expect(damageAgainst("water", 1)).toEqual({ type: "hit", damage: 6 });
  expect(damageAgainst("water", 2)).toEqual({ type: "hit", damage: 0 });
});

function gainLootAndEquipTideBlade() {
  const character = gainLoot(createCharacter(), { category: "equipment", ...tideBlade });
  return changeEquipment(character, character.nextEquipmentId - 1, "equip");
}

test("草鼠的普攻可以擲出表定傷害上限", () => {
  const hero = {
    actor: "player",
    perfectDodge: 0,
    flee: 0,
    hardDef: 0,
    softDef: 0,
    attackers: 1,
  } as const;
  expect(rollBasicAttack(monsterBasicAttacker(grassRat), hero, rng(0, 0, 0.999))).toEqual({
    type: "hit",
    damage: 5,
  });
});

test("初心者的 1 點 LUK 保留 1⅓% 爆擊率並扣除怪物 LUK", () => {
  const novice = playerBasicAttacker(createCharacter());
  expect(rollBasicAttack(novice, { ...defender, luk: 1 }, rng(0.011, 0.99)).type).toBe("critical");
  expect(rollBasicAttack(novice, { ...defender, luk: 1 }, rng(0.012, 0.99)).type).toBe("miss");
});

test("期望擊殺刀數包括首刀落空，以及傷害浮動後需要的完整刀數", () => {
  const hero = {
    actor: "player",
    attackers: 1,
    perfectDodge: 0,
    flee: 30,
    hardDef: 0,
    softDef: 0,
  } as const;
  const monster = { actor: "monster", hit: 0, attackRange: { min: 8, max: 8 } } as const;
  expect(expectedBasicAttackPacing(monster, hero, 7).attempts).toBe(2); // A 50% one-shot.
  const twoHits = expectedBasicAttackPacing(
    { ...monster, hit: 50, attackRange: { min: 3, max: 5 } },
    hero,
    7,
  );
  expect(twoHits.attempts).toBeCloseTo(19 / 9); // Two hits suffice unless both rolled 3.
  expect(twoHits.provocationChance).toBe(1);
  expect(twoHits.attemptsAfterProvocation).toBeCloseTo(10 / 9);
});

test("開局一刀擊倒草鼠只計落空重試，草鼠沒有反擊機會", () => {
  const novice = createCharacter();
  const character = allocateStats(novice, { ...novice.stats, str: 9, agi: 9, dex: 9 });
  const pacing = expectedBasicAttackPacing(
    playerBasicAttacker(character),
    monsterBasicDefender(grassRat),
    grassRat.health,
  );
  // 1.1333% crits, then 85% normal hit chance. Every hit kills.
  expect(pacing.attempts).toBeCloseTo(1.1741223435481978);
  expect(pacing.provocationChance).toBe(0);
  expect(pacing.attemptsAfterProvocation).toBe(0);
});
