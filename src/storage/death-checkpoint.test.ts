import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { saveCharacter } from "../domain/save-format";
import { createCharacterSave } from "./character-save";

function memorySave(initial: Record<string, string> = {}) {
  const stored = new Map(Object.entries(initial));
  return createCharacterSave(() => ({
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  }));
}

const novice = createCharacter();
const ironGuard = {
  ...novice,
  job: "iron-guard",
  skills: { ...novice.skills, basic: 9 },
  quests: { ...novice.quests, ironGuardTrial: { status: "completed" } },
  baseLevel: 4,
  baseExperience: 54,
  jobLevel: 5,
  jobExperience: 0,
} as const;

const downed = { experienceLoss: { base: 36, job: 2 }, remainingSp: 4 };

test.each([
  ["初心者出現經驗損失", novice, { ...downed, experienceLoss: { base: 1, job: 1 } }],
  ["Base 滿級仍扣除", { ...ironGuard, baseLevel: 50, baseExperience: 0 }, downed],
  ["Job 滿級仍扣除", { ...ironGuard, jobLevel: 50 }, downed],
  ["扣除超過升級需求的 30%", ironGuard, { ...downed, experienceLoss: { base: 37, job: 2 } }],
  ["扣除前的進度已超過本級", { ...ironGuard, baseExperience: 95 }, downed],
  ["不足最大扣除量但剩餘經驗未歸零", ironGuard, { ...downed, experienceLoss: { base: 3, job: 2 } }],
  ["剩餘 SP 大於上限", ironGuard, { ...downed, remainingSp: 500 }],
  ["沒有試煉任務卻記錄為試煉死亡", ironGuard, { ...downed, cause: "iron-guard-trial" }],
] as const)("拒絕不可能的死亡主檔與備份：%s", (_case, character, checkpoint) => {
  const raw = JSON.stringify(saveCharacter(character, checkpoint));
  expect(memorySave({ "fakero:save": raw, "fakero:save-backup": raw }).load()).toEqual({
    status: "recovery",
    backup: null,
  });
  expect(memorySave().write(character, checkpoint)).toBe(false);
});

test("沒有死亡紀錄的 v4 存檔仍可讀取", () => {
  const raw = JSON.stringify(saveCharacter(novice));
  expect(memorySave({ "fakero:save": raw }).load()).toEqual({
    status: "loaded",
    character: novice,
  });
});

test("可讀出合理的死亡紀錄，也可從備份復原", () => {
  const raw = JSON.stringify(saveCharacter(ironGuard, downed));
  expect(memorySave({ "fakero:save": raw }).load()).toMatchObject({ status: "loaded", downed });
  expect(memorySave({ "fakero:save-backup": raw }).load()).toMatchObject({
    status: "recovery",
    backup: { job: "iron-guard", baseExperience: 54, jobExperience: 0 },
    downed,
  });
});
