import { expect, test } from "vitest";
import {
  aspd,
  attackIntervalMs,
  critRate,
  flee,
  hit,
  matk,
  maxHp,
  maxSp,
  novice,
  perfectDodge,
  pointsSpentOnStat,
  remainingStatPoints,
  softDef,
  startingStatPoints,
  statCap,
  statPointCost,
  statusAtk,
  totalStatPointsSpent,
} from "./stats";

test("初心者普攻間隔使用未進位的 amotion，增加 AGI 或 DEX 會縮短間隔", () => {
  expect(aspd(novice, "none", 1, 1)).toBe(150);
  expect(attackIntervalMs(novice, "none", 1, 1)).toBe(996);
  expect(attackIntervalMs(novice, "dagger", 1, 1)).toBe(1294);
  expect(aspd(novice, "dagger", 20, 1)).toBe(140);
  expect(attackIntervalMs(novice, "dagger", 20, 1)).toBe(1196);
  expect(attackIntervalMs(novice, "one-hand-sword", 20, 10)).toBe(1274);
});

// ── 加點成本 ──────────────────────────────────────────────

test("statPointCost: 1→2 成本 2，11→12 成本 3，21→22 成本 4", () => {
  expect(statPointCost(1)).toBe(2);
  expect(statPointCost(10)).toBe(2); // floor((10-1)/10)+2 = 0+2 = 2
  expect(statPointCost(11)).toBe(3); // floor((11-1)/10)+2 = 1+2 = 3
  expect(statPointCost(20)).toBe(3); // floor(19/10)+2 = 1+2 = 3
  expect(statPointCost(21)).toBe(4); // floor(20/10)+2 = 2+2 = 4
  expect(statPointCost(statCap)).toBe(11); // floor(98/10)+2 = 9+2 = 11
});

test("pointsSpentOnStat: 升到 1 花費 0，升到 2 花費 2，升到 11 花費 20", () => {
  expect(pointsSpentOnStat(1)).toBe(0);
  expect(pointsSpentOnStat(2)).toBe(2); // cost(1)=2
  expect(pointsSpentOnStat(3)).toBe(4); // cost(1)+cost(2)=2+2=4
  expect(pointsSpentOnStat(11)).toBe(20); // sum(cost(1..10))=2*10=20
  expect(pointsSpentOnStat(12)).toBe(23); // 20 + cost(11)=3
});

test("單項上限 99 的總花費計算正確", () => {
  // cost(x)=floor((x-1)/10)+2；升到 99 需要 98 步（x=1..98）
  // x=1..10: cost=2, sum=20; x=11..20: cost=3, sum=30; ...
  // x=81..90: cost=10, sum=100; x=91..98: cost=11, sum=88 (只有 8 步)
  const expected = 20 + 30 + 40 + 50 + 60 + 70 + 80 + 90 + 100 + 88;
  expect(pointsSpentOnStat(statCap)).toBe(expected); // 628
});

test("totalStatPointsSpent: 六維全 1 花費 0，全 11 花費 120", () => {
  const allOne = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 };
  expect(totalStatPointsSpent(allOne)).toBe(0);
  const allEleven = { str: 11, agi: 11, vit: 11, int: 11, dex: 11, luk: 11 };
  expect(totalStatPointsSpent(allEleven)).toBe(6 * 20); // 120
});

test("remainingStatPoints: 新角色全 1 剩 48，加過 1 點後剩 46", () => {
  const allOne = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 };
  expect(remainingStatPoints(1, allOne)).toBe(startingStatPoints); // 48
  const str2 = { ...allOne, str: 2 };
  expect(remainingStatPoints(1, str2)).toBe(46); // 48 - cost(1)=2
});

test("Base 1 到 50 含起始素質點共 420 點，以升級前的等級計算給點", () => {
  const stats = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 };
  expect(remainingStatPoints(4, stats)).toBe(57);
  expect(remainingStatPoints(5, stats)).toBe(60);
  expect(remainingStatPoints(6, stats)).toBe(64);
  expect(remainingStatPoints(49, stats)).toBe(408);
  expect(remainingStatPoints(50, stats)).toBe(420);
});

// ── HIT / FLEE ────────────────────────────────────────────

test("HIT = Base Lv + DEX", () => {
  expect(hit(1, 1)).toBe(2);
  expect(hit(10, 30)).toBe(40);
  expect(hit(5, 15)).toBe(20);
});

test("FLEE = Base Lv + AGI", () => {
  expect(flee(1, 1)).toBe(2);
  expect(flee(10, 30)).toBe(40);
  expect(flee(5, 15)).toBe(20);
});

// ── 素質攻擊 ─────────────────────────────────────────────

test("statusAtk: STR=1 DEX=1 LUK=1 → 1（整數除法全為 0）", () => {
  expect(statusAtk(1, 1, 1)).toBe(1);
});

test("statusAtk: STR=10 DEX=5 LUK=5 → 10+1+1+1=13", () => {
  // STR=10: 10 + floor(10/10)^2 = 10+1=11; DEX=5: floor(5/5)=1; LUK=5: floor(5/5)=1
  expect(statusAtk(10, 5, 5)).toBe(13);
});

test("statusAtk: STR=30 DEX=15 LUK=15 → 30+9+3+3=45", () => {
  // STR=30: 30 + floor(30/10)^2=9; DEX=15: floor(15/5)=3; LUK=15: floor(15/5)=3
  expect(statusAtk(30, 15, 15)).toBe(45);
});

test("statusAtk: STR=50 DEX=1 LUK=1 → 50+25+0+0=75", () => {
  expect(statusAtk(50, 1, 1)).toBe(75);
});

// ── MATK ────────────────────────────────────────────────

test("MATK: INT=1 → 1+0=1，INT=5 → 5+1=6，INT=10 → 10+4=14", () => {
  expect(matk(1)).toBe(1); // 1 + floor(1/5)^2 = 1+0
  expect(matk(5)).toBe(6); // 5 + floor(5/5)^2 = 5+1
  expect(matk(10)).toBe(14); // 10 + floor(10/5)^2 = 10+4
  expect(matk(20)).toBe(36); // 20 + floor(20/5)^2 = 20+16
});

// ── 軟 DEF / 爆擊 / 完全迴避 ─────────────────────────────

test("softDef = VIT", () => {
  expect(softDef(1)).toBe(1);
  expect(softDef(30)).toBe(30);
});

test("critRate: 1 + floor(LUK/3)，LUK=1 → 1%，LUK=30 → 11%", () => {
  expect(critRate(1)).toBe(1); // 1 + floor(1/3)=0
  expect(critRate(3)).toBe(2); // 1 + 1
  expect(critRate(30)).toBe(11); // 1 + 10
  expect(critRate(99)).toBe(34); // 1 + 33
});

test("perfectDodge: 1 + LUK * 0.1，LUK=10 → 2.0%，LUK=20 → 3.0%", () => {
  expect(perfectDodge(1)).toBeCloseTo(1.1);
  expect(perfectDodge(10)).toBeCloseTo(2.0);
  expect(perfectDodge(20)).toBeCloseTo(3.0);
});

// ── HP / SP 上限 ───────────────────────────────────────────

test("初心者 HP 上限：Lv1 VIT=1 → 50，Lv1 VIT=10 → 55", () => {
  // base = 40 + 10*1 = 50; ×(1+1/100) = 50.5 → floor = 50
  expect(maxHp(novice, 1, 1)).toBe(50);
  // ×(1+10/100) = 50×1.1 = 55
  expect(maxHp(novice, 1, 10)).toBe(55);
});

test("初心者 HP 上限：Lv5 VIT=1 → 90，Lv10 VIT=20 → 168", () => {
  // base = 40 + 10*5 = 90; ×1.01 = 90.9 → 90
  expect(maxHp(novice, 5, 1)).toBe(90);
  // base = 40 + 10*10 = 140; ×(1+20/100) = 140×1.2 = 168
  expect(maxHp(novice, 10, 20)).toBe(168);
});

test("初心者 SP 上限：Lv1 INT=1 → 13，Lv1 INT=10 → 14", () => {
  // base = 11 + 2*1 = 13; ×(1+1/100) = 13.13 → floor = 13
  expect(maxSp(novice, 1, 1)).toBe(13);
  // base = 13; ×(1+10/100) = 14.3 → floor = 14
  expect(maxSp(novice, 1, 10)).toBe(14);
});

test("初心者 SP 上限：Lv5 INT=1 → 21，Lv10 INT=20 → 36", () => {
  // base = 11 + 2*5 = 21; ×1.01 = 21.21 → floor = 21
  expect(maxSp(novice, 5, 1)).toBe(21);
  // base = 11 + 2*10 = 31; ×1.2 = 37.2 → floor = 37
  expect(maxSp(novice, 10, 20)).toBe(37);
});
