import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { advanceIronGuardTrial, ironGuardTrainerId, ironGuardTrialId } from "../domain/quests";
import { saveCharacter } from "../domain/save-format";
import { createCharacterSave } from "./character-save";

test("沒有待完成試煉的存檔不能聲稱在試煉中倒下", () => {
  const saves = createCharacterSave(() => ({
    getItem: () => null,
    setItem: () => {},
  }));
  expect(
    saves.write(createCharacter(), {
      remainingSp: 0,
      experienceLoss: { base: 0, job: 0 },
      cause: "iron-guard-trial",
    }),
  ).toBe(false);
});

test("尚未記錄造型的 v4 存檔仍以男型讀取", () => {
  const { appearance: _appearance, ...legacy } = saveCharacter(createCharacter());
  const saves = createCharacterSave(() => ({
    getItem: (key) => (key === "fakero:save" ? JSON.stringify(legacy) : null),
    setItem: () => {},
  }));
  expect(saves.load()).toMatchObject({ status: "loaded", character: { appearance: "male" } });
});

test("試煉接受後可讀檔重試，過關後保留原有造型並保存職業、任務和獎勵", () => {
  const stored = new Map<string, string>();
  const openSave = () =>
    createCharacterSave(() => ({
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
    }));
  const fresh = createCharacter("female");
  const accepted = advanceIronGuardTrial(
    { ...fresh, jobLevel: 10, skills: { ...fresh.skills, basic: 9 } },
    { type: "talk", npc: ironGuardTrainerId },
  ).character;
  expect(openSave().write(accepted)).toBe(true);
  const reopened = openSave().load();
  expect(reopened).toMatchObject({
    status: "loaded",
    character: {
      appearance: "female",
      quests: { ironGuardTrial: { status: "in-progress", step: "clear-trial" } },
    },
  });
  if (reopened.status !== "loaded") throw new Error("試煉進度讀取失敗");

  const clearTrial = { type: "clear", trialId: ironGuardTrialId } as const;
  const promoted = advanceIronGuardTrial(reopened.character, clearTrial).character;
  expect(openSave().write(promoted)).toBe(true);
  const final = openSave().load();
  expect(final).toMatchObject({
    status: "loaded",
    character: {
      appearance: "female",
      job: "iron-guard",
      jobLevel: 1,
      jobExperience: 0,
      quests: { ironGuardTrial: { status: "completed" } },
      inventory: {
        equipment: [...fresh.inventory.equipment, { id: 3, kindId: "straight-sword" }],
      },
      equipped: fresh.equipped,
    },
  });
  if (final.status !== "loaded") throw new Error("轉職結果讀取失敗");
  expect(advanceIronGuardTrial(final.character, clearTrial).character).toBe(final.character);
});
