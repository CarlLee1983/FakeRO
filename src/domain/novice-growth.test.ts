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
  const { job10 } = simulateNoviceGrowth({ runs: 100, durationMs: 39 * 60_000 }, 42);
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
