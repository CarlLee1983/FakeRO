import { expect, test } from "vitest";
import {
  createIronGuardTrialAttempt,
  defeatIronGuardTrialMonster,
  ironGuardTrialObstacleLayout,
  ironGuardTrialTimeRemaining,
  resolveIronGuardTrialPosition,
  tickIronGuardTrialAttempt,
} from "./iron-guard-trial";
import { grassRat, thornBee } from "./meadow";

test("入場到截止只有五分鐘，倒數不能因時鐘回撥增加", () => {
  const attempt = createIronGuardTrialAttempt(1000);
  expect(ironGuardTrialTimeRemaining(attempt, 900)).toBe(300_000);
  expect(ironGuardTrialTimeRemaining(attempt, 301_000)).toBe(0);
  expect(ironGuardTrialTimeRemaining(attempt, 300_999)).toBe(1);
  const ticked = tickIronGuardTrialAttempt(attempt, 2000);
  expect(ironGuardTrialTimeRemaining(ticked, 1500)).toBe(299_000);
});

test("只有當前路障的正確怪物能計數，每個實例只算一次，清場後須走到指定終點", () => {
  const initial = createIronGuardTrialAttempt(0);
  const rat = { target: 0, kind: grassRat.id };
  const finish = { x: 865, y: 190 };
  expect(ironGuardTrialObstacleLayout(initial.progress.stage)).toHaveLength(2);
  expect(resolveIronGuardTrialPosition(initial, finish, 0)).toBe("active");
  expect(defeatIronGuardTrialMonster(initial, { ...rat, target: 3 })).toBe(initial);
  expect(defeatIronGuardTrialMonster(initial, { ...rat, kind: thornBee.id })).toBe(initial);

  const first = defeatIronGuardTrialMonster(initial, rat);
  expect(first.progress).toMatchObject({ stage: 1, remainingMonsters: 2 });
  expect(defeatIronGuardTrialMonster(first, rat)).toBe(first);
  const second = defeatIronGuardTrialMonster(first, { ...rat, target: 1 });
  const westClear = defeatIronGuardTrialMonster(second, { target: 2, kind: thornBee.id });
  expect(westClear.progress).toMatchObject({ stage: 2, remainingMonsters: 3 });
  expect(ironGuardTrialObstacleLayout(westClear.progress.stage)).toHaveLength(1);
  expect(resolveIronGuardTrialPosition(westClear, finish, 0)).toBe("active");

  const eastOne = defeatIronGuardTrialMonster(westClear, { ...rat, target: 3 });
  const eastTwo = defeatIronGuardTrialMonster(eastOne, { ...rat, target: 4 });
  const eastClear = defeatIronGuardTrialMonster(eastTwo, { target: 5, kind: thornBee.id });
  expect(eastClear.progress).toMatchObject({ stage: 3, remainingMonsters: 0 });
  expect(ironGuardTrialObstacleLayout(eastClear.progress.stage)).toHaveLength(0);
  expect(resolveIronGuardTrialPosition(eastClear, { x: 819, y: 190 }, 299_999)).toBe("active");
  expect(resolveIronGuardTrialPosition(eastClear, finish, 299_999)).toBe("completed");
  expect(resolveIronGuardTrialPosition(eastClear, finish, 300_000)).toBe("timeout");
});
