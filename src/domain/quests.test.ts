import { expect, test } from "vitest";
import {
  characterAttackIntervalMs,
  createCharacter,
  derivedStats,
  remainingSkillPoints,
  withCharacterStats,
} from "./character";
import { countPotion } from "./inventory";
import { ratTail, redPotion } from "./items";
import { grassRat, thornBee } from "./meadow";
import {
  abandonIronGuardTrial,
  advanceFirstAid,
  advanceIronGuardTrial,
  ironGuardTrainerId,
  ironGuardTrialId,
  isEligibleForIronGuardTrial,
  questJournal,
  settleQuestStep,
} from "./quests";

const askTrainer = { type: "talk", npc: ironGuardTrainerId } as const;
const clearTrial = { type: "clear", trialId: ironGuardTrialId } as const;

test("教官只接受學滿基本技能的 Job 10 初心者，急救可並行且放棄後可重接", () => {
  const fresh = createCharacter();
  const beforeJobCap = { ...fresh, jobLevel: 9, skills: { ...fresh.skills, basic: 8 } };
  const beforeSkillCap = { ...beforeJobCap, jobLevel: 10 };
  for (const novice of [beforeJobCap, beforeSkillCap]) {
    expect(isEligibleForIronGuardTrial(novice)).toBe(false);
    expect(advanceIronGuardTrial(novice, askTrainer)).toEqual({
      character: novice,
      outcome: "ineligible",
    });
  }

  const ready = { ...beforeSkillCap, skills: { ...fresh.skills, basic: 9 } };
  expect(isEligibleForIronGuardTrial(ready)).toBe(true);
  const withFirstAid = advanceFirstAid(ready, { type: "talk", npc: "medic" }).character;
  expect(advanceIronGuardTrial(withFirstAid, { type: "talk", npc: "medic" }).outcome).toBe(
    "wrong-npc",
  );
  const accepted = advanceIronGuardTrial(withFirstAid, askTrainer);
  expect(accepted.outcome).toBe("accepted");
  expect(questJournal(accepted.character.quests)).toMatchObject([
    { id: "firstAid", status: "in-progress" },
    { id: "ironGuardTrial", status: "in-progress", objective: "通過鐵衛試煉" },
  ]);
  expect(advanceIronGuardTrial(accepted.character, askTrainer).character).toBe(accepted.character);

  const abandoned = abandonIronGuardTrial(accepted.character);
  expect(abandoned).toEqual(withFirstAid);
  expect(abandonIronGuardTrial(abandoned)).toBe(abandoned);
  expect(advanceIronGuardTrial(abandoned, askTrainer)).toEqual(accepted);
});

test("正確的試煉過關一次完成任務、轉職與直劍獎勵，保留既有成長及裝備", () => {
  const fresh = createCharacter();
  const ready = withCharacterStats({
    ...fresh,
    baseLevel: 5,
    baseExperience: 21,
    jobLevel: 10,
    stats: { ...fresh.stats, str: 4, dex: 3 },
    skills: { ...fresh.skills, basic: 9, firstAid: true },
    quests: { ...fresh.quests, firstAid: { status: "completed" } },
    money: 20,
  });
  expect(advanceIronGuardTrial(ready, clearTrial).character).toBe(ready);
  const accepted = advanceIronGuardTrial(ready, askTrainer).character;
  expect(advanceIronGuardTrial(accepted, { ...clearTrial, trialId: "other" }).character).toBe(
    accepted,
  );

  const completed = advanceIronGuardTrial(accepted, clearTrial);
  expect(completed.outcome).toBe("completed");
  const promoted = completed.character;
  expect(promoted).toMatchObject({
    job: "iron-guard",
    jobLevel: 1,
    jobExperience: 0,
    baseLevel: 5,
    baseExperience: 21,
    stats: ready.stats,
    skills: ready.skills,
    quests: { firstAid: ready.quests.firstAid, ironGuardTrial: { status: "completed" } },
    money: 20,
    equipped: ready.equipped,
    hotbar: ready.hotbar,
    savePoint: ready.savePoint,
  });
  expect(derivedStats(promoted)).toBe(derivedStats(ready));
  expect(remainingSkillPoints(promoted.jobLevel, promoted.skills, promoted.job)).toBe(0);
  expect(promoted.inventory).toEqual({
    ...ready.inventory,
    equipment: [
      ...ready.inventory.equipment,
      { id: 3, kindId: "straight-sword", refine: 0, sockets: [] },
    ],
  });
  expect(promoted.nextEquipmentId).toBe(4);
  expect(promoted.maxHealth).toBeGreaterThan(ready.maxHealth);
  expect(promoted.maxSp).toBeGreaterThan(ready.maxSp);
  expect(characterAttackIntervalMs(promoted)).toBeLessThan(characterAttackIntervalMs(ready));
  expect(questJournal(promoted.quests)).toContainEqual({
    id: "ironGuardTrial",
    name: "鐵衛試煉",
    status: "completed",
    objective: null,
    count: null,
  });
  expect(advanceIronGuardTrial(promoted, clearTrial).character).toBe(promoted);
  expect(advanceIronGuardTrial(promoted, askTrainer).character).toBe(promoted);
  expect(abandonIronGuardTrial(promoted)).toBe(promoted);
});

test("無法新增直劍實例時保留原本職業及可重試步驟", () => {
  const fresh = createCharacter();
  const accepted = advanceIronGuardTrial(
    {
      ...fresh,
      jobLevel: 10,
      skills: { ...fresh.skills, basic: 9 },
      nextEquipmentId: Number.MAX_SAFE_INTEGER,
    },
    askTrainer,
  ).character;

  expect(advanceIronGuardTrial(accepted, clearTrial)).toEqual({
    character: accepted,
    outcome: "reward-unavailable",
  });
});

test("急救依序對話、親手擊殺草鼠及繳交，完成只扣一瓶紅藥並習得技能", () => {
  const fresh = createCharacter();
  const talk = { type: "talk", npc: "medic" } as const;
  const turnIn = { type: "turn-in-item", npc: "medic", itemId: redPotion.id } as const;
  const defeatRat = { type: "defeat", monsterId: grassRat.id } as const;

  expect(advanceFirstAid(fresh, defeatRat).character).toBe(fresh);
  expect(advanceFirstAid(fresh, { ...talk, npc: "instructor" }).outcome).toBe("wrong-npc");
  const accepted = advanceFirstAid(fresh, talk);
  expect(accepted.outcome).toBe("accepted");
  expect(advanceFirstAid(accepted.character, talk).character).toBe(accepted.character);
  expect(advanceFirstAid(accepted.character, turnIn).outcome).toBe("not-ready");
  expect(
    advanceFirstAid(accepted.character, { type: "defeat", monsterId: thornBee.id }).character,
  ).toBe(accepted.character);

  let character = accepted.character;
  for (let kill = 0; kill < 4; kill += 1) {
    character = advanceFirstAid(character, defeatRat).character;
  }
  expect(questJournal(character.quests)).toMatchObject([
    { id: "firstAid", status: "in-progress", count: { current: 4, target: 5 } },
  ]);
  const ready = advanceFirstAid(character, defeatRat).character;
  expect(questJournal(ready.quests)).toMatchObject([
    { id: "firstAid", status: "in-progress", count: { current: 0, target: 1 } },
  ]);
  expect(advanceFirstAid(ready, defeatRat).character).toBe(ready);
  expect(advanceFirstAid(ready, { ...turnIn, npc: "instructor" })).toEqual({
    character: ready,
    outcome: "wrong-npc",
  });
  expect(advanceFirstAid(ready, { ...turnIn, itemId: ratTail.id })).toEqual({
    character: ready,
    outcome: "wrong-item",
  });
  const withoutPotion = { ...ready, inventory: { ...ready.inventory, consumables: {} } };
  expect(advanceFirstAid(withoutPotion, turnIn)).toEqual({
    character: withoutPotion,
    outcome: "insufficient-items",
  });

  const completed = advanceFirstAid(ready, turnIn);
  expect(completed.outcome).toBe("completed");
  expect(countPotion(completed.character.inventory)).toBe(2);
  expect(completed.character.skills.firstAid).toBe(true);
  expect(remainingSkillPoints(completed.character.jobLevel, completed.character.skills)).toBe(0);
  expect(questJournal(completed.character.quests)).toMatchObject([
    { id: "firstAid", status: "completed" },
  ]);
  expect(advanceFirstAid(completed.character, turnIn).character).toBe(completed.character);
});

test("繳錢一次扣足，送貨核對物品及收件人，過關核對試煉", () => {
  const character = { ...createCharacter(), money: 8 };
  const fee = { type: "turn-in-money", npc: "instructor", amount: 10 } as const;
  const pay = { type: "turn-in-money", npc: "instructor" } as const;
  expect(settleQuestStep(character, fee, pay)).toEqual({
    character,
    outcome: "insufficient-money",
  });
  const withMoney = { ...character, money: 11 };
  expect(settleQuestStep(withMoney, fee, pay)).toMatchObject({
    character: { money: 1 },
    outcome: "advanced",
  });

  const delivery = {
    type: "deliver",
    npc: "instructor",
    item: { stack: "consumables", id: redPotion.id },
    amount: 2,
  } as const;
  expect(
    settleQuestStep(character, delivery, { type: "deliver", npc: "medic", itemId: redPotion.id }),
  ).toEqual({ character, outcome: "wrong-npc" });
  expect(
    settleQuestStep(character, delivery, {
      type: "deliver",
      npc: "instructor",
      itemId: ratTail.id,
    }),
  ).toEqual({ character, outcome: "wrong-item" });
  const delivered = settleQuestStep(character, delivery, {
    type: "deliver",
    npc: "instructor",
    itemId: redPotion.id,
  });
  expect(delivered.outcome).toBe("advanced");
  expect(countPotion(delivered.character.inventory)).toBe(1);

  const trial = { type: "clear", trialId: "iron-guard" } as const;
  expect(settleQuestStep(character, trial, { type: "clear", trialId: "other" }).outcome).toBe(
    "not-ready",
  );
  expect(settleQuestStep(character, trial, { type: "clear", trialId: "iron-guard" }).outcome).toBe(
    "advanced",
  );
});
