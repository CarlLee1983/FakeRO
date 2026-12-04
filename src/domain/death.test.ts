import { expect, test } from "vitest";
import { createCharacter, levelCurves } from "./character";
import { capReviveVitals, deathExperienceLoss, reviveAtSavePoint } from "./death";
import { novice } from "./stats";

const character = {
  ...createCharacter(),
  baseLevel: 4,
  baseExperience: 35,
  jobLevel: 3,
  jobExperience: 12,
};

test("初心者免除死亡經驗懲罰", () => {
  expect(deathExperienceLoss(character, novice.id)).toEqual({ base: 0, job: 0 });
});

test("非初心者的死亡懲罰依升級所需經驗分別扣除 Base 與 Job 經驗", () => {
  // Base 需要 120，Job 需要 60，暫用 5% 得 6 與 3。
  expect(deathExperienceLoss(character, "swordsman")).toEqual({ base: 6, job: 3 });
});

test("已滿級的經驗免扣，另一條最多扣到零", () => {
  const capped = { ...character, baseLevel: levelCurves.base.maxLevel, jobExperience: 2 };
  expect(deathExperienceLoss(capped, "swordsman")).toEqual({ base: 0, job: 2 });
});

test("初心者復活保留原有 SP，半血遇奇數時向下取整", () => {
  expect(reviveAtSavePoint({ ...character, maxHealth: 101 }, novice, 8)).toEqual({
    health: 50,
    sp: 8,
  });
});

test("復活後切換裝備時限制目前 HP、SP，未受影響時保留同一份數值", () => {
  const vitals = { health: 50, sp: 5 };
  expect(capReviveVitals(vitals, { maxHealth: 101, maxSp: 11 })).toBe(vitals);
  expect(capReviveVitals(vitals, { maxHealth: 42, maxSp: 3 })).toEqual({ health: 42, sp: 3 });
});
