import { expect, test } from "vitest";
import { createCharacter, levelCurves } from "./character";
import { capReviveVitals, deathExperienceLoss, reviveAtSavePoint } from "./death";

const character = {
  ...createCharacter(),
  baseLevel: 4,
  baseExperience: 60,
  jobLevel: 3,
  jobExperience: 12,
};

test("初心者免除死亡經驗懲罰", () => {
  expect(deathExperienceLoss(character)).toEqual({ base: 0, job: 0 });
});

test("鐵衛在初心者 Job 上限仍依鐵衛曲線扣除 Job 經驗", () => {
  const ironGuard = { ...character, job: "iron-guard", jobLevel: 10, jobExperience: 100 } as const;
  expect(deathExperienceLoss(ironGuard)).toEqual({ base: 36, job: 62 });
});

test("已滿級的經驗免扣，另一條最多扣到零", () => {
  const ironGuard = { ...character, job: "iron-guard" } as const;
  const maxBase = { ...ironGuard, baseLevel: levelCurves.base.maxLevel, jobExperience: 2 };
  expect(deathExperienceLoss(maxBase)).toEqual({ base: 0, job: 2 });
  expect(deathExperienceLoss({ ...ironGuard, jobLevel: 50 })).toEqual({ base: 36, job: 0 });
});

test("初心者復活保留原有 SP，半血遇奇數時向下取整", () => {
  expect(reviveAtSavePoint({ ...character, maxHealth: 101 }, 8)).toEqual({
    health: 50,
    sp: 8,
  });
});

test("復活後切換裝備時限制目前 HP、SP，未受影響時保留同一份數值", () => {
  const vitals = { health: 50, sp: 5 };
  expect(capReviveVitals(vitals, { maxHealth: 101, maxSp: 11 })).toBe(vitals);
  expect(capReviveVitals(vitals, { maxHealth: 42, maxSp: 3 })).toEqual({ health: 42, sp: 3 });
});
