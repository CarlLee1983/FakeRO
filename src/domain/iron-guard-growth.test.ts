import { expect, test } from "vitest";
import {
  changeEquipment,
  characterCombatStats,
  createCharacter,
  gainHuntReward,
  learnIronGuardSkill,
  remainingSkillPoints,
  withCharacterStats,
} from "./character";
import type { EquipmentInstanceId } from "./inventory";
import { naturalHealthRecovery } from "./natural-recovery";

test("鐵衛 Job 50 保有 49 點，並套用職業加成與不同的 HP／SP 成長", () => {
  const fresh = createCharacter();
  const novice = withCharacterStats({ ...fresh, baseLevel: 50 });
  const ironGuard = gainHuntReward(
    withCharacterStats({
      ...novice,
      job: "iron-guard",
      skills: { ...novice.skills, basic: 9, firstAid: true },
    }),
    { baseExperience: 0, jobExperience: 1_000_000_000 },
  );

  expect(ironGuard).toMatchObject({
    jobLevel: 50,
    jobExperience: 0,
    maxHealth: 1237,
    maxSp: 113,
    stats: novice.stats,
  });
  expect(remainingSkillPoints(ironGuard.jobLevel, ironGuard.skills, ironGuard.job)).toBe(49);
  expect(characterCombatStats(ironGuard)).toMatchObject({ hit: 54, softDef: 5 });
});

test("武裝與守勢訓練重算攻防，前置滿三級才能學後續技能", () => {
  const fresh = createCharacter();
  const ironGuard = withCharacterStats({ ...fresh, job: "iron-guard", jobLevel: 25 });
  expect(learnIronGuardSkill(ironGuard, "guard-break")).toBe(ironGuard);

  let trained = ironGuard;
  for (let level = 0; level < 3; level += 1) {
    trained = learnIronGuardSkill(trained, "weapon-training");
    trained = learnIronGuardSkill(trained, "guard-training");
  }

  expect(trained.attack).toBe(ironGuard.attack + 3);
  expect(characterCombatStats(trained)).toMatchObject({
    hardDef: characterCombatStats(ironGuard).hardDef,
    softDef: characterCombatStats(ironGuard).softDef + 3,
  });
  const unarmed = changeEquipment(trained, 1 as EquipmentInstanceId, "unequip");
  expect(unarmed.attack).toBe(
    changeEquipment(ironGuard, 1 as EquipmentInstanceId, "unequip").attack,
  );
  const rested = learnIronGuardSkill(trained, "rest-recovery");
  expect(naturalHealthRecovery(rested, false)).toEqual(naturalHealthRecovery(trained, false));
  expect(naturalHealthRecovery(rested, true).perTick).toBe(
    naturalHealthRecovery(trained, true).perTick + 1,
  );

  trained = learnIronGuardSkill(rested, "guard-break");
  expect(trained.skills.ironGuard["guard-break"]).toBe(1);
  for (let level = 1; level < 10; level += 1) {
    trained = learnIronGuardSkill(trained, "guard-break");
  }
  expect(trained.skills.ironGuard["guard-break"]).toBe(10);
  expect(learnIronGuardSkill(trained, "guard-break")).toBe(trained);
});
