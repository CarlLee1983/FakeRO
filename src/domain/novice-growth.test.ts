import { expect, test } from "vitest";
import { simulateNoviceGrowth } from "./novice-growth";

test("正式資料以固定種子重現開新角色到 Job 10 的全體分位數", () => {
  const options = { runs: 100 };
  const result = simulateNoviceGrowth(options, 155_170);
  expect(simulateNoviceGrowth(options, 155_170)).toEqual(result);
  expect(result.job10.reachedRate).toBeGreaterThanOrEqual(0.9);
  expect(result.job10.p10).toBeLessThan(result.job10.p90 ?? 0);
  expect(result.job10.withinTarget).toBe(true);
  expect(result.firstBaseLevelUp.p50).toBeLessThan(120_000);
});

test("時限內未達 Job 10 的試驗保留在全體分位數", () => {
  const { job10 } = simulateNoviceGrowth({ runs: 100, durationMs: 33 * 60_000 }, 42);
  expect(job10.reachedRate).toBeGreaterThan(0.5);
  expect(job10.reachedRate).toBeLessThan(0.9);
  expect(job10.p10).not.toBeNull();
  expect(job10.p50).not.toBeNull();
  expect(job10.p90).toBeNull();
  expect(job10.withinTarget).toBe(false);
});

test("草原路線以正式草鼠掉率推估的 8 小時卡片數符合 ADR 0008", () => {
  const { cardsAtEightHours } = simulateNoviceGrowth({ runs: 100 }, 155_170);
  expect(cardsAtEightHours.p50).toBeGreaterThanOrEqual(4);
  expect(cardsAtEightHours.p50).toBeLessThanOrEqual(6);
});

test("M7 路線先完成急救、練滿基本技能，再通過試煉轉職", () => {
  const result = simulateNoviceGrowth({ runs: 40, promotion: true }, 221);
  expect(result.firstAid.reachedRate).toBe(1);
  expect(result.promotion.reachedRate).toBe(1);
  expect(result.firstAid.p90).toBeLessThan(result.job10.p10 ?? 0);
  expect(result.promotion.p50).toBeGreaterThan(result.job10.p50 ?? Infinity);
  expect(result.promotion.withinTarget).toBe(true);
});
