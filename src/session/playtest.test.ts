import { afterEach, expect, test, vi } from "vitest";
import { createCharacter } from "../domain/character";
import type { GroundDrop, HuntEvent } from "../domain/hunt";
import { grassRatCard, mineBladeS1, oldBlade, ore, tidePriestCard } from "../domain/items";
import { grassRat, meadow, thornBee } from "../domain/meadow";
import { abandonedMine } from "../domain/mine";
import { saveCharacter } from "../domain/save-format";
import { createCharacterSave } from "../storage/character-save";
import { createPlaytestStorage } from "../storage/playtest-record";
import { GameSession } from "./game-session";

afterEach(() => vi.useRealTimers());

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

test("城鎮與獵場只計前景未暫停時間，無擊殺也會儲存並接續", () => {
  vi.useFakeTimers();
  const gameStorage = memoryStorage();
  const saves = createCharacterSave(() => gameStorage);
  const storage = createPlaytestStorage(() => gameStorage);
  const now = Date.now;
  const session = new GameSession(saves, undefined, { now, storage });

  vi.advanceTimersByTime(2300);
  expect(session.getPlaytestExport()).toMatchObject({
    version: 1,
    playTimeMs: 2300,
    baseLevel: 1,
    jobLevel: 1,
    firsts: {
      firstStatAllocation: null,
      firstBaseLevelUp: null,
      firstSocketedEquipment: null,
      firstRefine: null,
      firstCard: null,
    },
  });
  expect(JSON.parse(gameStorage.getItem("fakero:save") ?? "null")).toMatchObject({
    schemaVersion: 4,
  });
  session.dispatch({ type: "depart", groundId: meadow.id });
  vi.advanceTimersByTime(500);
  session.setPlaytestPaused(true);
  vi.advanceTimersByTime(1000);
  session.dispatch({ type: "visibility-changed", hidden: true });
  session.setPlaytestPaused(false);
  vi.advanceTimersByTime(4000);
  session.dispatch({ type: "visibility-changed", hidden: false });
  vi.advanceTimersByTime(300);
  session.dispatch({
    type: "hunt-events",
    events: [{ type: "player-death", attacker: { id: 0, facing: { x: 1, y: 0 } } }],
  });
  expect(session.getPlaytestExport()?.townVisits).toBe(0);
  expect(saves.load()).toMatchObject({
    status: "loaded",
    downed: { remainingSp: 0, experienceLoss: { base: 0, job: 0 } },
  });
  session.dispatch({ type: "return-to-save-point" });
  session.dispatch({ type: "return-to-save-point" });

  const reopened = new GameSession(saves, undefined, { now, storage });
  vi.advanceTimersByTime(100);
  reopened.dispatch({ type: "depart", groundId: abandonedMine.id });
  vi.advanceTimersByTime(200);
  reopened.dispatch({ type: "return-to-town" });
  reopened.dispatch({ type: "return-to-town" });
  expect(reopened.getPlaytestExport()).toMatchObject({
    playTimeMs: 3400,
    groundPlayTimeMs: { [meadow.id]: 800, [abandonedMine.id]: 200 },
    townVisits: 2,
  });
});

test("首達只在首次符合條件的事件記錄，擊殺依事件的怪物種類計數", () => {
  vi.useFakeTimers();
  const character = createCharacter();
  const gameStorage = memoryStorage({
    "fakero:save": JSON.stringify({
      ...saveCharacter(character),
      baseExperience: 26,
      jobExperience: 19,
      money: 200,
      inventory: {
        ...character.inventory,
        materials: { [ore.id]: 5 },
        cards: { [tidePriestCard.id]: 1 },
        equipment: [
          ...character.inventory.equipment,
          { id: 3, kindId: mineBladeS1.id, refine: 1, sockets: [null] },
        ],
      },
      nextEquipmentId: 4,
    }),
  });
  const saves = createCharacterSave(() => gameStorage);
  const storage = createPlaytestStorage(() => gameStorage);
  const session = new GameSession(saves, { next: () => 0.99 }, { now: Date.now, storage });
  const position = { x: 0, y: 0 };
  const blade = { item: { category: "equipment", ...mineBladeS1 }, position } as const;
  const noSocket = { item: { category: "equipment", ...oldBlade }, position } as const;
  const card = { item: { category: "card", ...grassRatCard }, position } as const;
  const pickup = (drop: GroundDrop) => ({ type: "pickup", drop }) as const;
  const huntEvents = (...events: HuntEvent[]) => session.dispatch({ type: "hunt-events", events });
  const kill = (kind: typeof grassRat.id, baseExperience: number, jobExperience: number) =>
    huntEvents({
      type: "kill",
      target: 0,
      kind,
      position,
      reward: { baseExperience, jobExperience },
      drops: [blade.item, card.item],
    });

  expect(session.getPlaytestExport()?.firsts.firstSocketedEquipment).toBeNull();
  vi.advanceTimersByTime(100);
  expect(
    session.confirmTransaction(Symbol(), {
      type: "insert-card",
      equipmentId: 3,
      socketIndex: 0,
      cardId: tidePriestCard.id,
    }),
  ).toEqual({ type: "inserted-card" });
  expect(session.getPlaytestExport()?.firsts.firstCard).toBeNull();
  expect(session.confirmTransaction(Symbol(), { type: "refine", equipmentId: 3, from: 0 })).toEqual(
    { type: "refine-quote-changed" },
  );
  expect(session.getPlaytestExport()?.firsts.firstRefine).toBeNull();

  vi.advanceTimersByTime(100);
  const confirmation = Symbol();
  const refine = { type: "refine", equipmentId: 3, from: 1 } as const;
  expect(session.confirmTransaction(confirmation, refine)).toEqual({
    type: "refine-no-upgrade",
    refine: 1,
  });
  session.dispatch({ type: "depart", groundId: meadow.id });
  vi.advanceTimersByTime(100);
  kill(thornBee.id, 1, 1);
  huntEvents(pickup(noSocket));
  expect(session.getPlaytestExport()).toMatchObject({
    baseLevel: 1,
    jobLevel: 2,
    firsts: { firstBaseLevelUp: null, firstSocketedEquipment: null, firstCard: null },
  });

  vi.advanceTimersByTime(100);
  kill(grassRat.id, 3, 0);
  vi.advanceTimersByTime(100);
  huntEvents(pickup(blade), pickup(blade));
  vi.advanceTimersByTime(100);
  huntEvents(pickup(card));
  vi.advanceTimersByTime(100);
  kill(grassRat.id, 60, 0);
  huntEvents(pickup({ ...blade }), pickup({ ...card }));
  session.dispatch({ type: "return-to-town" });
  expect(session.confirmTransaction(confirmation, refine)).toEqual({
    type: "refine-no-upgrade",
    refine: 1,
  });
  expect(session.confirmTransaction(Symbol(), refine)).toEqual({
    type: "refine-no-upgrade",
    refine: 1,
  });
  session.dispatch({ type: "visibility-changed", hidden: true });

  expect(new GameSession(saves, undefined, { now: Date.now, storage }).getPlaytestExport()).toEqual(
    {
      version: 1,
      playTimeMs: 700,
      baseLevel: 3,
      jobLevel: 2,
      firsts: {
        firstStatAllocation: null,
        firstBaseLevelUp: 400,
        firstJob10: null,
        firstSocketedEquipment: 500,
        firstRefine: 200,
        firstCard: 600,
      },
      kills: {
        "grass-rat": 2,
        "thorn-bee": 1,
        "mine-beetle": 0,
        "cave-bat": 0,
        "tide-guard": 0,
        "temple-priest": 0,
        "temple-gatekeeper": 0,
      },
      groundPlayTimeMs: { "windmill-meadow": 500, "abandoned-mine": 0, "sunken-temple": 0 },
      townVisits: 1,
    },
  );
});

test("普通模式與不存檔模式不改動既有試玩紀錄，復原後的新角色從零開始", () => {
  vi.useFakeTimers();
  const gameStorage = memoryStorage();
  const saves = createCharacterSave(() => gameStorage);
  const storage = createPlaytestStorage(() => gameStorage);
  const options = { now: Date.now, storage };
  const active = new GameSession(saves, undefined, options);
  vi.advanceTimersByTime(700);
  active.dispatch({ type: "visibility-changed", hidden: true });
  const before = gameStorage.getItem("fakero:playtest");
  expect(active.getPlaytestExport()?.playTimeMs).toBe(700);

  const disabled = new GameSession(saves);
  disabled.setPlaytestPaused(true);
  vi.advanceTimersByTime(2000);
  disabled.dispatch({ type: "return-to-town" });
  disabled.dispatch({ type: "visibility-changed", hidden: true });
  expect(disabled.getPlaytestExport()).toBeNull();
  expect(gameStorage.getItem("fakero:playtest")).toBe(before);

  const inaccessibleSave = createCharacterSave(() => {
    throw new Error("SecurityError");
  });
  const unsaved = new GameSession(inaccessibleSave, undefined, options);
  expect(unsaved.getPlaytestExport()).toBeNull();
  unsaved.dispatch({ type: "play-without-saving" });
  vi.advanceTimersByTime(2000);
  unsaved.dispatch({ type: "visibility-changed", hidden: true });
  expect(unsaved.getPlaytestExport()).toBeNull();
  expect(gameStorage.getItem("fakero:playtest")).toBe(before);

  gameStorage.setItem("fakero:save", "{");
  const recovery = new GameSession(saves, undefined, options);
  vi.advanceTimersByTime(2000);
  expect(recovery.getPlaytestExport()).toBeNull();
  expect(gameStorage.getItem("fakero:playtest")).toBe(before);
  recovery.dispatch({ type: "start-new-character" });
  expect(recovery.getPlaytestExport()?.playTimeMs).toBe(0);
  expect(new GameSession(saves, undefined, options).getPlaytestExport()?.playTimeMs).toBe(0);
});

test("只累計時間時不會輪替已有的角色備份", () => {
  vi.useFakeTimers();
  const initial = JSON.stringify(saveCharacter(createCharacter()));
  const gameStorage = memoryStorage({ "fakero:save": initial, "fakero:save-backup": "earlier" });
  const saves = createCharacterSave(() => gameStorage);
  const storage = createPlaytestStorage(() => gameStorage);
  const session = new GameSession(saves, undefined, { now: Date.now, storage });

  vi.advanceTimersByTime(4000);
  session.dispatch({ type: "visibility-changed", hidden: true });
  expect(
    new GameSession(saves, undefined, { now: Date.now, storage }).getPlaytestExport()?.playTimeMs,
  ).toBe(4000);
  expect(gameStorage.getItem("fakero:save")).toBe(initial);
  expect(gameStorage.getItem("fakero:save-backup")).toBe("earlier");
});

test.each(["fakero:save", "fakero:playtest"])(
  "%s 寫入失敗時立即重開會接續上一組成功的紀錄",
  (failedKey) => {
    vi.useFakeTimers();
    let fail = false;
    const initial = JSON.stringify(saveCharacter(createCharacter()));
    const original = memoryStorage({ "fakero:save": initial });
    const gameStorage = {
      ...original,
      setItem(key: string, value: string) {
        if (fail && key === failedKey) throw new Error("QuotaExceededError");
        original.setItem(key, value);
      },
    };
    const saves = createCharacterSave(() => gameStorage);
    const storage = createPlaytestStorage(() => gameStorage);
    const options = { now: Date.now, storage };
    const session = new GameSession(saves, undefined, options);

    vi.advanceTimersByTime(2000);
    fail = true;
    session.dispatch({ type: "depart", groundId: meadow.id });
    vi.advanceTimersByTime(500);
    session.dispatch({
      type: "hunt-events",
      events: [
        {
          type: "kill",
          target: 0,
          kind: grassRat.id,
          position: { x: 0, y: 0 },
          reward: grassRat.reward,
          drops: [],
        },
      ],
    });
    session.dispatch({ type: "return-to-town" });
    expect(session.getSnapshot().saveFailed).toBe(true);
    const afterFailure = new GameSession(saves, undefined, options);
    expect(afterFailure.getSnapshot().character.baseExperience).toBe(0);
    expect(afterFailure.getPlaytestExport()).toMatchObject({
      playTimeMs: 2000,
      townVisits: 0,
      kills: { [grassRat.id]: 0 },
    });

    fail = false;
    session.dispatch({ type: "visibility-changed", hidden: true });
    expect(session.getSnapshot().saveFailed).toBe(false);
    expect(saves.load()).toMatchObject({ status: "loaded", character: { baseExperience: 5 } });
    expect(new GameSession(saves, undefined, options).getPlaytestExport()).toMatchObject({
      playTimeMs: 2500,
      townVisits: 1,
      kills: { [grassRat.id]: 1 },
    });
    expect(gameStorage.getItem("fakero:save-backup")).toBe(initial);
  },
);

test("試玩紀錄的寫入回呼觸發回城與獎勵時，重開載入最新兩份紀錄", () => {
  vi.useFakeTimers();
  const original = memoryStorage();
  const saves = createCharacterSave(() => original);
  let reenter = true;
  const storage = createPlaytestStorage(() => ({
    ...original,
    setItem(key, value) {
      if (reenter) {
        reenter = false;
        session.dispatch({ type: "depart", groundId: meadow.id });
        session.dispatch({
          type: "hunt-events",
          events: [
            {
              type: "kill",
              target: 0,
              kind: grassRat.id,
              position: { x: 0, y: 0 },
              reward: grassRat.reward,
              drops: [],
            },
          ],
        });
        session.dispatch({ type: "return-to-town" });
      }
      original.setItem(key, value);
    },
  }));
  const session = new GameSession(saves, undefined, { now: Date.now, storage });

  vi.advanceTimersByTime(2000);
  expect(saves.load()).toMatchObject({ status: "loaded", character: { baseExperience: 5 } });
  expect(
    new GameSession(saves, undefined, { now: Date.now, storage }).getPlaytestExport(),
  ).toMatchObject({ townVisits: 1, kills: { [grassRat.id]: 1 } });
  session.dispatch({ type: "visibility-changed", hidden: true });

  const reopened = new GameSession(saves, undefined, { now: Date.now, storage });
  expect(reopened.getSnapshot().character.baseExperience).toBe(5);
  expect(reopened.getPlaytestExport()).toMatchObject({
    playTimeMs: 2000,
    townVisits: 1,
    kills: { [grassRat.id]: 1 },
  });
});

test("背包容量不足時，無法入帳的卡片與洞裝不算首達", () => {
  vi.useFakeTimers();
  const character = createCharacter();
  const gameStorage = memoryStorage({
    "fakero:save": JSON.stringify({
      ...saveCharacter(character),
      inventory: {
        ...character.inventory,
        cards: { [grassRatCard.id]: Number.MAX_SAFE_INTEGER },
      },
      nextEquipmentId: Number.MAX_SAFE_INTEGER,
    }),
  });
  const saves = createCharacterSave(() => gameStorage);
  const storage = createPlaytestStorage(() => gameStorage);
  const session = new GameSession(saves, undefined, { now: Date.now, storage });
  const position = { x: 0, y: 0 };
  session.dispatch({ type: "depart", groundId: meadow.id });
  vi.advanceTimersByTime(500);
  session.dispatch({
    type: "hunt-events",
    events: [
      { type: "pickup", drop: { item: { category: "equipment", ...mineBladeS1 }, position } },
      { type: "pickup", drop: { item: { category: "card", ...grassRatCard }, position } },
    ],
  });
  session.dispatch({ type: "return-to-town" });

  expect(session.getPlaytestExport()?.firsts).toMatchObject({
    firstSocketedEquipment: null,
    firstCard: null,
  });
});

test("顯示時間只投影目前時鐘，未改動遊玩時間的採樣起點", () => {
  vi.useFakeTimers();
  let time = 0;
  const gameStorage = memoryStorage();
  const storage = createPlaytestStorage(() => gameStorage);
  const saves = createCharacterSave(() => gameStorage);
  const session = new GameSession(saves, undefined, { now: () => time, storage });

  time = 1200;
  expect(session.getPlaytestExport()?.playTimeMs).toBe(1200);
  time = 800;
  session.setPlaytestPaused(true);
  time = 2500;
  expect(session.getPlaytestExport()?.playTimeMs).toBe(800);
  session.dispatch({ type: "visibility-changed", hidden: true });
  expect(
    new GameSession(saves, undefined, { now: () => time, storage }).getPlaytestExport()?.playTimeMs,
  ).toBe(800);
});

test("普通模式復原開新角色時不寫試玩紀錄，再開啟試玩不帶入舊角色的時間", () => {
  vi.useFakeTimers();
  let fail = false;
  const original = memoryStorage();
  const gameStorage = {
    ...original,
    setItem(key: string, value: string) {
      if (fail && key === "fakero:save") throw new Error("QuotaExceededError");
      original.setItem(key, value);
    },
  };
  const options = { now: Date.now, storage: createPlaytestStorage(() => gameStorage) };
  const load = () => createCharacterSave(() => gameStorage);
  const active = new GameSession(load(), undefined, options);
  vi.advanceTimersByTime(1000);
  active.dispatch({ type: "visibility-changed", hidden: true });
  const first = original.getItem("fakero:save");
  const record = original.getItem("fakero:playtest");
  expect(active.getPlaytestExport()?.playTimeMs).toBe(1000);

  original.setItem("fakero:save", "{");
  fail = true;
  const recovery = new GameSession(load());
  recovery.dispatch({ type: "start-new-character" });
  expect(recovery.getSnapshot()).toMatchObject({
    loadProblem: { status: "recovery" },
    saveFailed: true,
  });
  expect(original.getItem("fakero:save")).toBe("{");
  expect(original.getItem("fakero:playtest")).toBe(record);

  fail = false;
  recovery.dispatch({ type: "start-new-character" });
  expect(recovery.getSnapshot()).toMatchObject({ loadProblem: null, saveFailed: false });
  expect(original.getItem("fakero:save")).toBe(first);
  expect(original.getItem("fakero:playtest")).toBe(record);
  expect(new GameSession(load(), undefined, options).getPlaytestExport()?.playTimeMs).toBe(0);
});

test("試玩確認失敗時可重開接續並單獨重試確認，不會輪替角色備份", () => {
  vi.useFakeTimers();
  const original = memoryStorage();
  let playtestWrites = 0;
  const gameStorage = {
    ...original,
    setItem(key: string, value: string) {
      if (key === "fakero:playtest" && ++playtestWrites === 2) {
        throw new Error("QuotaExceededError");
      }
      original.setItem(key, value);
    },
  };
  const saves = createCharacterSave(() => gameStorage);
  const options = { now: Date.now, storage: createPlaytestStorage(() => gameStorage) };
  const session = new GameSession(saves, undefined, options);

  vi.advanceTimersByTime(1000);
  session.dispatch({ type: "visibility-changed", hidden: true });

  const reopened = new GameSession(saves, undefined, options);
  expect(playtestWrites).toBe(2);
  expect(session.getSnapshot().saveFailed).toBe(true);
  expect(reopened.getPlaytestExport()?.playTimeMs).toBe(1000);
  const backup = original.getItem("fakero:save-backup");
  session.dispatch({ type: "visibility-changed", hidden: true });
  expect(session.getSnapshot().saveFailed).toBe(false);
  expect(playtestWrites).toBe(3);
  expect(original.getItem("fakero:save-backup")).toBe(backup);

  const ordinary = new GameSession(saves);
  ordinary.dispatch({ type: "set-equipment", equipmentId: 1, action: "unequip" });
  expect(new GameSession(saves, undefined, options).getPlaytestExport()?.playTimeMs).toBe(1000);
});

test("同樣的新角色存檔連續復原時，每次替換都從零開始", () => {
  vi.useFakeTimers();
  const gameStorage = memoryStorage({ "fakero:save": "{" });
  const saves = createCharacterSave(() => gameStorage);
  const options = { now: Date.now, storage: createPlaytestStorage(() => gameStorage) };
  const firstReset = new GameSession(saves, undefined, options);
  firstReset.dispatch({ type: "start-new-character" });
  vi.advanceTimersByTime(1000);
  firstReset.dispatch({ type: "visibility-changed", hidden: true });
  expect(firstReset.getPlaytestExport()?.playTimeMs).toBe(1000);

  gameStorage.setItem("fakero:save", "{");
  const secondReset = new GameSession(saves);
  secondReset.dispatch({ type: "start-new-character" });
  expect(new GameSession(saves, undefined, options).getPlaytestExport()?.playTimeMs).toBe(0);
});

test.each(["fakero:character-generation", "fakero:playtest"])(
  "%s 暫時無法讀取時保留原紀錄，重試後接續計時",
  (failedKey) => {
    vi.useFakeTimers();
    let fail = false;
    const original = memoryStorage();
    const gameStorage = {
      ...original,
      getItem(key: string) {
        if (fail && key === failedKey) throw new Error("SecurityError");
        return original.getItem(key);
      },
    };
    const saves = createCharacterSave(() => gameStorage);
    const options = { now: Date.now, storage: createPlaytestStorage(() => gameStorage) };
    const session = new GameSession(saves, undefined, options);
    vi.advanceTimersByTime(700);
    session.dispatch({ type: "visibility-changed", hidden: true });
    const record = original.getItem("fakero:playtest");
    expect(session.getPlaytestExport()?.playTimeMs).toBe(700);

    fail = true;
    const reopened = new GameSession(saves, undefined, options);
    expect(reopened.getSnapshot().loadProblem).toEqual({ status: "read-failed" });
    expect(reopened.getPlaytestExport()).toBeNull();
    reopened.dispatch({ type: "retry-load" });
    vi.advanceTimersByTime(3000);
    expect(reopened.getSnapshot().loadProblem).toEqual({ status: "read-failed" });
    expect(original.getItem("fakero:playtest")).toBe(record);

    fail = false;
    reopened.dispatch({ type: "retry-load" });
    expect(reopened.getSnapshot().loadProblem).toBeNull();
    expect(reopened.getPlaytestExport()?.playTimeMs).toBe(700);
    vi.advanceTimersByTime(500);
    reopened.dispatch({ type: "visibility-changed", hidden: true });
    expect(new GameSession(saves, undefined, options).getPlaytestExport()?.playTimeMs).toBe(1200);
  },
);

test("換回已保存穿戴時只需確認試玩紀錄，不重寫相同的 v2 存檔", () => {
  vi.useFakeTimers();
  const initial = JSON.stringify(saveCharacter(createCharacter()));
  const original = memoryStorage({ "fakero:save": initial });
  let failedWrites = 0;
  const gameStorage = {
    ...original,
    setItem(key: string, value: string) {
      if (key === "fakero:save") {
        failedWrites++;
        throw new Error("QuotaExceededError");
      }
      original.setItem(key, value);
    },
  };
  const saves = createCharacterSave(() => gameStorage);
  const options = { now: Date.now, storage: createPlaytestStorage(() => gameStorage) };
  const session = new GameSession(saves, undefined, options);
  vi.advanceTimersByTime(2000);

  session.dispatch({ type: "set-equipment", equipmentId: 1, action: "unequip" });
  expect(session.getSnapshot().saveFailed).toBe(true);
  expect(failedWrites).toBe(1);
  vi.advanceTimersByTime(500);
  session.dispatch({ type: "set-equipment", equipmentId: 1, action: "equip" });

  expect(session.getSnapshot().saveFailed).toBe(false);
  expect(failedWrites).toBe(1);
  expect(original.getItem("fakero:save")).toBe(initial);
  expect(new GameSession(saves, undefined, options).getPlaytestExport()?.playTimeMs).toBe(2500);
});

test("加點拒絕洗點與超支，重送確認不會扣點或覆寫首達", () => {
  vi.useFakeTimers();
  const gameStorage = memoryStorage();
  const saves = createCharacterSave(() => gameStorage);
  const storage = createPlaytestStorage(() => gameStorage);
  const playtest = { now: Date.now, storage };
  const session = new GameSession(saves, undefined, playtest);
  const initial = session.getSnapshot().character.stats;

  vi.advanceTimersByTime(500);
  session.dispatch({ type: "allocate-stats", stats: { ...initial, str: 21 } });
  expect(session.getSnapshot().character.stats).toEqual(initial);
  expect(session.getPlaytestExport()?.firsts.firstStatAllocation).toBeNull();

  const firstAllocation = { type: "allocate-stats", stats: { ...initial, str: 3 } } as const;
  vi.advanceTimersByTime(450);
  session.dispatch(firstAllocation);
  vi.advanceTimersByTime(100);
  session.dispatch(firstAllocation);
  session.dispatch({ type: "allocate-stats", stats: { ...initial, agi: 2 } });
  expect(session.getSnapshot().character.stats).toEqual({ ...initial, str: 3 });

  session.dispatch({ type: "allocate-stats", stats: { ...initial, str: 3, agi: 2 } });
  const reopened = new GameSession(saves, undefined, playtest);
  expect(reopened.getSnapshot().character.stats).toEqual({ ...initial, str: 3, agi: 2 });
  expect(reopened.getPlaytestExport()?.firsts.firstStatAllocation).toBe(950);
});

test("第一次升到 Job 10 的時間在後續擊殺與重開後保留", () => {
  vi.useFakeTimers();
  const gameStorage = memoryStorage();
  const saves = createCharacterSave(() => gameStorage);
  const playtest = { now: Date.now, storage: createPlaytestStorage(() => gameStorage) };
  const session = new GameSession(saves, undefined, playtest);
  const kill = (jobExperience: number) =>
    session.dispatch({
      type: "hunt-events",
      events: [
        {
          type: "kill",
          target: 0,
          kind: grassRat.id,
          position: { x: 0, y: 0 },
          reward: { baseExperience: 0, jobExperience },
          drops: [],
        },
      ],
    });

  session.dispatch({ type: "depart", groundId: meadow.id });
  vi.advanceTimersByTime(500);
  kill(120);
  expect(session.getPlaytestExport()?.firsts.firstJob10).toBeNull();
  vi.advanceTimersByTime(300);
  kill(4000);
  expect(session.getSnapshot().character.jobLevel).toBe(10);
  expect(session.getPlaytestExport()?.firsts.firstJob10).toBe(800);
  vi.advanceTimersByTime(400);
  kill(4000);
  session.dispatch({ type: "return-to-town" });
  expect(new GameSession(saves, undefined, playtest).getPlaytestExport()?.firsts.firstJob10).toBe(
    800,
  );
});

test("Job 10 的角色存檔成功後，即使確認失敗且普通模式學了基本技能，重開仍保留首達", () => {
  vi.useFakeTimers();
  const original = memoryStorage({
    "fakero:save": JSON.stringify(saveCharacter({ ...createCharacter(), jobLevel: 9 })),
  });
  let playtestWrites = 0;
  const gameStorage = {
    ...original,
    setItem(key: string, value: string) {
      if (key === "fakero:playtest" && ++playtestWrites === 3) {
        throw new Error("QuotaExceededError");
      }
      original.setItem(key, value);
    },
  };
  const saves = createCharacterSave(() => gameStorage);
  const options = { now: Date.now, storage: createPlaytestStorage(() => gameStorage) };
  const session = new GameSession(saves, undefined, options);
  vi.advanceTimersByTime(2000);
  expect(session.getSnapshot().saveFailed).toBe(false);
  expect(session.getPlaytestExport()).toMatchObject({ jobLevel: 9, firsts: { firstJob10: null } });

  session.dispatch({ type: "depart", groundId: meadow.id });
  vi.advanceTimersByTime(300);
  session.dispatch({
    type: "hunt-events",
    events: [
      {
        type: "kill",
        target: 0,
        kind: grassRat.id,
        position: { x: 0, y: 0 },
        reward: { baseExperience: 0, jobExperience: 4000 },
        drops: [],
      },
    ],
  });
  session.dispatch({ type: "visibility-changed", hidden: true });
  expect(session.getSnapshot().saveFailed).toBe(true);
  expect(saves.load()).toMatchObject({ status: "loaded", character: { jobLevel: 10 } });
  const pendingRecord = original.getItem("fakero:playtest");

  const ordinary = new GameSession(saves);
  ordinary.dispatch({ type: "learn-basic-skill", level: 1 });
  expect(saves.load()).toMatchObject({
    status: "loaded",
    character: { jobLevel: 10, skills: { basic: 1 } },
  });
  expect(playtestWrites).toBe(3);
  expect(original.getItem("fakero:playtest")).toBe(pendingRecord);

  const reopened = new GameSession(saves, undefined, options);
  expect(reopened.getPlaytestExport()?.firsts.firstJob10).toBe(2300);
});

test("試玩模式明確設定存點會保存角色並輪替同一角色主檔為備份", () => {
  vi.useFakeTimers();
  const character = saveCharacter(createCharacter());
  const current = JSON.stringify({ ...character, money: 100 });
  const gameStorage = memoryStorage({
    "fakero:save": current,
    "fakero:save-backup": JSON.stringify({ ...character, money: 25 }),
  });
  const saves = createCharacterSave(() => gameStorage);
  const storage = createPlaytestStorage(() => gameStorage);
  const session = new GameSession(saves, undefined, { now: Date.now, storage });

  expect(session.setSavePoint()).toBe("saved");
  expect(JSON.parse(gameStorage.getItem("fakero:save-backup") ?? "null")).toMatchObject({
    money: 100,
    savePoint: "windmill-town",
  });
  expect(saves.load()).toMatchObject({ status: "loaded", character: { money: 100 } });
});

test("試玩模式設定存點寫入失敗後仍會重試輪替角色備份", () => {
  vi.useFakeTimers();
  const character = saveCharacter(createCharacter());
  const current = JSON.stringify({ ...character, money: 100 });
  const gameStorage = memoryStorage({ "fakero:save": current });
  const saves = createCharacterSave(() => gameStorage);
  const storage = createPlaytestStorage(() => gameStorage);
  const session = new GameSession(
    { ...saves, write: vi.fn(saves.write).mockReturnValueOnce(false) },
    undefined,
    { now: Date.now, storage },
  );

  expect(session.setSavePoint()).toBe("save-failed");
  expect(gameStorage.getItem("fakero:save-backup")).toBeNull();
  vi.advanceTimersByTime(2000);
  expect(gameStorage.getItem("fakero:save-backup")).toBe(current);
  expect(session.getSnapshot().saveFailed).toBe(false);
});
