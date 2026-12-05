import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createCharacter, withCharacterStats } from "../domain/character";
import type { HuntEvent } from "../domain/hunt";
import { ironGuardTrialGround } from "../domain/iron-guard-trial";
import { straightSword } from "../domain/items";
import { grassRat, meadow, ratTail, thornBee } from "../domain/meadow";
import { ironGuardTrainerId } from "../domain/quests";
import { createCharacterSave } from "../storage/character-save";
import { createPlaytestStorage } from "../storage/playtest-record";
import { GameSession } from "./game-session";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function trialCharacter(jobLevel = 10, basic = 9) {
  const character = createCharacter();
  return withCharacterStats({
    ...character,
    jobLevel,
    skills: { ...character.skills, basic },
  });
}

function trialSave(character = trialCharacter(), canWrite = () => true) {
  const entries = new Map<string, string>();
  const saves = createCharacterSave(() => ({
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      if (!canWrite()) throw new Error("Storage is unavailable");
      entries.set(key, value);
    },
  }));
  expect(saves.write(character)).toBe(true);
  return saves;
}

test("教官接受試煉後可整備，入場才開始五分鐘倒數，逾時免費回城重試", () => {
  const session = new GameSession(trialSave());
  expect(session.acceptIronGuardTrial(ironGuardTrainerId)).toBe("accepted");
  vi.advanceTimersByTime(300_000);
  expect(session.getSnapshot()).toMatchObject({ map: "town", trial: null });

  expect(session.startIronGuardTrial(ironGuardTrainerId)).toBe("entered");
  expect(session.getSnapshot()).toMatchObject({
    map: "iron-guard-trial",
    trial: { remainingMs: 300_000, stage: 1, remainingMonsters: 3 },
  });
  vi.advanceTimersByTime(299_999);
  expect(session.getSnapshot().map).toBe("iron-guard-trial");
  vi.advanceTimersByTime(1);

  expect(session.getSnapshot()).toMatchObject({
    map: "town",
    trial: null,
    trialOutcome: "timeout",
    character: { money: 0, quests: { ironGuardTrial: { status: "in-progress" } } },
  });
  expect(session.startIronGuardTrial(ironGuardTrainerId)).toBe("entered");
  expect(session.getSnapshot().trial?.remainingMs).toBe(300_000);
});

const finish = { x: 865, y: 190 };

function defeatRoadblock(target: number): HuntEvent {
  const kind = target % 3 === 2 ? thornBee : grassRat;
  return {
    type: "kill",
    target,
    kind: kind.id,
    position: { x: 0, y: 0 },
    reward: kind.reward,
    drops: [],
  };
}

test("清除兩道路障且抵達終點後才完成轉職，試煉戰鬥不發獎勵", () => {
  const fresh = trialCharacter();
  const saves = trialSave({
    ...fresh,
    quests: {
      ...fresh.quests,
      firstAid: { status: "in-progress", step: "defeat-grass-rats", kills: 0 },
    },
  });
  const session = new GameSession(saves);
  expect(session.startIronGuardTrial(ironGuardTrainerId)).toBe("entered");
  const before = session.getSnapshot().character;

  session.updateIronGuardTrial(finish);
  session.dispatch({
    type: "hunt-events",
    events: [defeatRoadblock(0), defeatRoadblock(0), defeatRoadblock(3)],
  });
  expect(session.getSnapshot().trial).toMatchObject({ stage: 1, remainingMonsters: 2 });
  expect(new GameSession(saves).getSnapshot().character.quests.firstAid).toEqual({
    status: "in-progress",
    step: "defeat-grass-rats",
    kills: 1,
  });
  expect(session.getSnapshot().questProgressNotices).toEqual(["急救：擊倒草鼠 1/5"]);
  session.dispatch({ type: "hunt-events", events: [defeatRoadblock(1), defeatRoadblock(2)] });
  session.updateIronGuardTrial(finish);
  expect(session.getSnapshot().trial).toMatchObject({ stage: 2, remainingMonsters: 3 });

  session.dispatch({
    type: "hunt-events",
    events: [
      ...[3, 4, 5].map(defeatRoadblock),
      { type: "pickup", drop: { position: finish, item: { category: "material", ...ratTail } } },
    ],
  });
  expect(session.getSnapshot().trial).toMatchObject({ stage: 3, remainingMonsters: 0 });
  expect(session.getSnapshot().character).toEqual({
    ...before,
    quests: {
      ...before.quests,
      firstAid: { status: "in-progress", step: "defeat-grass-rats", kills: 4 },
    },
  });
  session.updateIronGuardTrial({ x: 799, y: 190 });
  expect(session.getSnapshot().map).toBe("iron-guard-trial");
  session.updateIronGuardTrial(finish);
  session.updateIronGuardTrial(finish);

  const { character } = session.getSnapshot();
  expect(session.getSnapshot()).toMatchObject({
    map: "town",
    trial: null,
    trialOutcome: "completed",
  });
  expect(character).toMatchObject({
    job: "iron-guard",
    jobLevel: 1,
    jobExperience: 0,
    quests: {
      ironGuardTrial: { status: "completed" },
      firstAid: { status: "in-progress", step: "defeat-grass-rats", kills: 4 },
    },
  });
  expect(
    Object.values(character.inventory.equipment).filter(
      ({ kindId }) => kindId === straightSword.id,
    ),
  ).toHaveLength(1);
  expect(new GameSession(saves).getSnapshot().character).toEqual(character);
  expect(session.startIronGuardTrial(ironGuardTrainerId)).toBe("not-ready");
});

test.each([
  [9, 8],
  [10, 8],
])("Job %i、基本技能 %i 的初心者無法接受或直接進場", (jobLevel, basic) => {
  const session = new GameSession(trialSave(trialCharacter(jobLevel, basic)));
  expect(session.acceptIronGuardTrial(ironGuardTrainerId)).toBe("ineligible");
  expect(session.startIronGuardTrial(ironGuardTrainerId)).toBe("ineligible");
  session.dispatch({ type: "depart", groundId: ironGuardTrialGround.id });
  expect(session.getSnapshot()).toMatchObject({
    map: "town",
    trial: null,
    character: { quests: { ironGuardTrial: { status: "not-started" } } },
  });
});

test("離場、死亡和重整各自回城，重試重新計時與重置路障", () => {
  const saves = trialSave();
  const session = new GameSession(saves);
  expect(session.startIronGuardTrial(ironGuardTrainerId)).toBe("entered");
  session.dispatch({ type: "hunt-events", events: [defeatRoadblock(0)] });
  session.dispatch({ type: "return-to-town" });
  expect(session.getSnapshot()).toMatchObject({ map: "town", trial: null, trialOutcome: "left" });

  expect(session.startIronGuardTrial(ironGuardTrainerId)).toBe("entered");
  expect(session.getSnapshot().trial).toEqual({
    stage: 1,
    remainingMonsters: 3,
    remainingMs: 300_000,
  });
  session.dispatch({
    type: "hunt-events",
    remainingSp: 0,
    events: [{ type: "player-death", attacker: { id: 0, facing: { x: 1, y: 0 } } }],
  });
  const fallen = {
    map: "town",
    trial: null,
    trialOutcome: "death",
    downed: { remainingSp: 0, experienceLoss: { base: 0, job: 0 } },
    reviveVitals: null,
  };
  expect(session.getSnapshot()).toMatchObject(fallen);
  expect(session.startIronGuardTrial(ironGuardTrainerId)).toBe("unavailable");
  const afterDeathReload = new GameSession(saves);
  expect(afterDeathReload.getSnapshot()).toMatchObject(fallen);
  expect(afterDeathReload.startIronGuardTrial(ironGuardTrainerId)).toBe("unavailable");
  afterDeathReload.dispatch({ type: "return-to-save-point" });
  expect(afterDeathReload.getSnapshot()).toMatchObject({
    downed: null,
    trialOutcome: "death",
    reviveVitals: { health: 25, sp: 1 },
  });
  expect(afterDeathReload.startIronGuardTrial(ironGuardTrainerId)).toBe("entered");
  afterDeathReload.dispatch({
    type: "hunt-events",
    events: [defeatRoadblock(0), defeatRoadblock(1), defeatRoadblock(2)],
  });
  vi.advanceTimersByTime(1000);
  expect(afterDeathReload.getSnapshot().trial).toEqual({
    stage: 2,
    remainingMonsters: 3,
    remainingMs: 299_000,
  });

  const reloaded = new GameSession(saves);
  expect(reloaded.getSnapshot()).toMatchObject({
    map: "town",
    trial: null,
    trialOutcome: "reload",
  });
  expect(reloaded.startIronGuardTrial(ironGuardTrainerId)).toBe("entered");
  expect(reloaded.getSnapshot().trial).toEqual({
    stage: 1,
    remainingMonsters: 3,
    remainingMs: 300_000,
  });
  reloaded.dispatch({ type: "return-to-town" });
  expect(reloaded.abandonIronGuardTrial()).toBe(true);
  expect(reloaded.getSnapshot()).toMatchObject({
    map: "town",
    trialOutcome: null,
    character: { money: 0, quests: { ironGuardTrial: { status: "not-started" } } },
  });
});

test("轉職存檔暫時失敗時，重送終點不增發直劍，稍後存檔仍是完整結算", () => {
  let writable = true;
  const saves = trialSave(trialCharacter(), () => writable);
  const session = new GameSession(saves);
  expect(session.startIronGuardTrial(ironGuardTrainerId)).toBe("entered");
  session.dispatch({ type: "hunt-events", events: [0, 1, 2, 3, 4, 5].map(defeatRoadblock) });
  writable = false;
  session.updateIronGuardTrial(finish);
  session.updateIronGuardTrial(finish);
  expect(session.getSnapshot()).toMatchObject({
    map: "town",
    saveFailed: true,
    character: { job: "iron-guard", quests: { ironGuardTrial: { status: "completed" } } },
  });
  expect(new GameSession(saves).getSnapshot().character.job).toBe("novice");

  writable = true;
  vi.advanceTimersByTime(2000);
  const reloaded = new GameSession(saves).getSnapshot().character;
  expect(reloaded.job).toBe("iron-guard");
  expect(
    Object.values(reloaded.inventory.equipment).filter(({ kindId }) => kindId === straightSword.id),
  ).toHaveLength(1);
});

test("計時器因背景暫停尚未觸發時，期限後抵達終點仍算逾時", () => {
  const session = new GameSession(trialSave());
  expect(session.startIronGuardTrial(ironGuardTrainerId)).toBe("entered");
  session.dispatch({ type: "hunt-events", events: [0, 1, 2, 3, 4, 5].map(defeatRoadblock) });
  vi.setSystemTime(Date.now() + 300_000);
  session.updateIronGuardTrial(finish);
  expect(session.getSnapshot()).toMatchObject({
    map: "town",
    trialOutcome: "timeout",
    character: { job: "novice", quests: { ironGuardTrial: { status: "in-progress" } } },
  });
});

test("試煉耗時納入遊玩時間，路障怪不計入校準擊殺數", () => {
  const entries = new Map<string, string>();
  const playtest = {
    now: Date.now,
    storage: createPlaytestStorage(() => ({
      getItem: (key) => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
    })),
  };
  const saves = trialSave();
  const session = new GameSession(saves, undefined, playtest);
  expect(session.startIronGuardTrial(ironGuardTrainerId)).toBe("entered");
  vi.advanceTimersByTime(1000);
  session.dispatch({ type: "hunt-events", events: [0, 1, 2, 3, 4, 5].map(defeatRoadblock) });
  session.updateIronGuardTrial(finish);

  const reloaded = new GameSession(saves, undefined, playtest);
  expect(reloaded.getPlaytestExport()).toMatchObject({
    playTimeMs: 1000,
    jobLevel: 1,
    townVisits: 1,
    kills: { "grass-rat": 0, "thorn-bee": 0 },
    groundPlayTimeMs: { "windmill-meadow": 0, "abandoned-mine": 0, "sunken-temple": 0 },
  });
  expect(reloaded.getSnapshot().saveFailed).toBe(false);
});

test("試煉倒下復活後再出獵，普通死亡不沿用試煉原因", () => {
  const session = new GameSession(trialSave());
  const death = { type: "player-death", attacker: { id: 0, facing: { x: 1, y: 0 } } } as const;
  session.startIronGuardTrial(ironGuardTrainerId);
  session.dispatch({ type: "hunt-events", events: [death] });
  expect(session.getSnapshot().downed?.cause).toBe("iron-guard-trial");
  session.dispatch({ type: "return-to-save-point" });
  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({ type: "hunt-events", events: [death] });
  expect(session.getSnapshot().downed).toBeTruthy();
  expect(session.getSnapshot().downed?.cause).toBeUndefined();
  expect(session.getSnapshot().trialOutcome).toBeNull();
});
