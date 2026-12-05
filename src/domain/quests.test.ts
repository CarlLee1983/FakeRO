import { expect, test } from "vitest";
import { createCharacter, remainingSkillPoints } from "./character";
import { countPotion } from "./inventory";
import { ratTail, redPotion } from "./items";
import { grassRat, thornBee } from "./meadow";
import { advanceFirstAid, questJournal, settleQuestStep } from "./quests";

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
