import { afterEach, expect, test, vi } from "vitest";
import { emptyEquipped } from "../domain/inventory";
import {
  grassRatCard,
  leatherArmorS1,
  mineBladeS1,
  ore,
  oreBeetleCard,
  ratTail,
  redPotion,
  tidePriestCard,
} from "../domain/items";
import { meadow } from "../domain/meadow";
import { type CharacterSaveV4, restoreCharacter } from "../domain/save-format";
import { createCharacterSave } from "../storage/character-save";
import { GameSession } from "./game-session";
import {
  activeTrialSave,
  backup,
  defaultStats,
  ironGuardSave,
  killRat,
  memoryStorage,
  primary,
  progression,
  savedProgress,
  startingEquipment,
  startingInventory,
  startingReferences,
  validBackup,
} from "./persistence-fixtures";

afterEach(() => vi.useRealTimers());

const legacySave = JSON.stringify({
  schemaVersion: 1,
  baseLevel: 1,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  money: 0,
  materials: {},
  potions: 3,
});
const legacySaveV2 = JSON.stringify({
  schemaVersion: 2,
  baseLevel: 2,
  baseExperience: 16,
  jobLevel: 2,
  jobExperience: 4,
  money: 9,
  inventory: {
    ...startingInventory,
    materials: {},
    consumables: { [redPotion.id]: 1 },
    cards: {},
    equipment: [startingEquipment],
  },
  equipped: { weapon: 1, armor: null },
  nextEquipmentId: 2,
});

const legacySaveV3 = JSON.stringify({
  schemaVersion: 3,
  baseLevel: 2,
  baseExperience: 16,
  jobLevel: 2,
  jobExperience: 4,
  stats: defaultStats,
  skills: { basic: 1 },
  money: 9,
  inventory: {
    ...startingInventory,
    equipment: [startingEquipment],
  },
  equipped: { weapon: 1, armor: null },
  nextEquipmentId: 2,
});

const forgedInventory = (changes: Record<string, unknown>) =>
  JSON.stringify({ ...savedProgress, inventory: { ...savedProgress.inventory, ...changes } });
const forgedEquipment = (changes: Record<string, unknown>) =>
  forgedInventory({
    equipment: [
      startingEquipment,
      { id: 2, kindId: mineBladeS1.id, refine: 2, sockets: [tidePriestCard.id], ...changes },
    ],
  });

const invalidSaves = [
  ["毀損 JSON", "{"],
  ["v1", legacySave],
  ["超出等級經驗", JSON.stringify({ ...savedProgress, baseExperience: 60 })],
  ["未知職業", JSON.stringify({ ...savedProgress, job: "mage" })],
  ["初心者 Job 超過 10", JSON.stringify({ ...activeTrialSave, jobLevel: 11 })],
  ["鐵衛 Job 超過 50", JSON.stringify({ ...ironGuardSave, jobLevel: 51 })],
  ["鐵衛 Job 滿級經驗非零", JSON.stringify({ ...ironGuardSave, jobLevel: 50, jobExperience: 1 })],
  ["初心者已習得鐵衛技能", JSON.stringify({ ...savedProgress, skills: ironGuardSave.skills })],
  ["鐵衛職業技能點不足", JSON.stringify({ ...ironGuardSave, jobLevel: 4 })],
  [
    "鐵衛技能缺少前置",
    JSON.stringify({
      ...ironGuardSave,
      skills: { ...ironGuardSave.skills, ironGuard: { "guard-break": 1 } },
    }),
  ],
  [
    "未習得急救卻配置快捷列",
    JSON.stringify({
      ...ironGuardSave,
      skills: { ...ironGuardSave.skills, firstAid: false },
      quests: { ...ironGuardSave.quests, firstAid: { status: "not-started" } },
    }),
  ],
  ["快捷列缺頁與格位", JSON.stringify({ ...savedProgress, hotbar: { page: 0, pages: [[null]] } })],
  ["無效存點", JSON.stringify({ ...savedProgress, savePoint: meadow.id })],
  [
    "急救超出草鼠擊殺進度",
    JSON.stringify({
      ...activeTrialSave,
      quests: {
        ...activeTrialSave.quests,
        firstAid: { status: "in-progress", step: "defeat-grass-rats", kills: 5 },
      },
    }),
  ],
  [
    "繳交步驟包含擊殺計數",
    JSON.stringify({
      ...activeTrialSave,
      quests: {
        ...activeTrialSave.quests,
        firstAid: { status: "in-progress", step: "turn-in", kills: 5 },
      },
    }),
  ],
  [
    "急救完成卻未習得技能",
    JSON.stringify({
      ...activeTrialSave,
      quests: { ...activeTrialSave.quests, firstAid: { status: "completed" } },
    }),
  ],
  [
    "試煉資料包含戰況時間",
    JSON.stringify({
      ...activeTrialSave,
      quests: {
        ...activeTrialSave.quests,
        ironGuardTrial: { ...activeTrialSave.quests.ironGuardTrial, expiresAt: 1000 },
      },
    }),
  ],
  [
    "試煉完成卻仍是初心者",
    JSON.stringify({
      ...activeTrialSave,
      quests: { ...activeTrialSave.quests, ironGuardTrial: { status: "completed" } },
    }),
  ],
  ["穿戴不符 Base 門檻", JSON.stringify({ ...ironGuardSave, baseLevel: 15 })],
  [
    "穿戴不符職業限制",
    JSON.stringify({ ...ironGuardSave, ...progression, equipped: { ...emptyEquipped, weapon: 4 } }),
  ],
  [
    "雙手武器與盾同時穿戴",
    JSON.stringify({ ...ironGuardSave, equipped: { ...ironGuardSave.equipped, weapon: 4 } }),
  ],
  ["負數素材", forgedInventory({ materials: { [ratTail.id]: -1 } })],
  ["歸零素材", forgedInventory({ materials: { [ratTail.id]: 0 } })],
  ["小數紅藥", forgedInventory({ consumables: { [redPotion.id]: 1.5 } })],
  [
    "超出安全整數的卡片數",
    forgedInventory({ cards: { [grassRatCard.id]: Number.MAX_SAFE_INTEGER + 1 } }),
  ],
  ["未知素材", forgedInventory({ materials: { "unknown-material": 1 } })],
  ["未知消耗品", forgedInventory({ consumables: { "unknown-consumable": 1 } })],
  ["未知未插卡片", forgedInventory({ cards: { "unknown-card": 1 } })],
  ["保留的素材鍵 __proto__", forgedInventory({ materials: { ["__proto__"]: 1 } })],
  ["保留的素材鍵 constructor", forgedInventory({ materials: { constructor: 1 } })],
  ["素材為陣列", forgedInventory({ materials: [] })],
  ["未知裝備", forgedEquipment({ kindId: "unknown-equipment" })],
  ["實例編號不是正整數", forgedEquipment({ id: 0 })],
  ["實例編號重複", forgedEquipment({ id: 1 })],
  ["實例編號大於下一號", forgedEquipment({ id: 4 })],
  ["下一號未大於實例編號", JSON.stringify({ ...savedProgress, nextEquipmentId: 2 })],
  [
    "下一號超出安全整數",
    JSON.stringify({ ...savedProgress, nextEquipmentId: Number.MAX_SAFE_INTEGER + 1 }),
  ],
  [
    "武器欄指向不存在的實例",
    JSON.stringify({ ...savedProgress, equipped: { ...emptyEquipped, weapon: 3, armor: null } }),
  ],
  [
    "防具欄指向武器",
    JSON.stringify({ ...savedProgress, equipped: { ...emptyEquipped, weapon: null, armor: 1 } }),
  ],
  [
    "同一件武器重複穿戴",
    JSON.stringify({ ...savedProgress, equipped: { ...savedProgress.equipped, armor: 1 } }),
  ],
  [
    "保留的穿戴鍵 __proto__",
    JSON.stringify({ ...savedProgress, equipped: { ...savedProgress.equipped, ["__proto__"]: 1 } }),
  ],
  ["精煉超過上限", forgedEquipment({ refine: 4 })],
  ["精煉為小數", forgedEquipment({ refine: 1.5 })],
  ["裝備洞數錯誤", forgedEquipment({ sockets: [] })],
  ["裝備洞內卡片種類未知", forgedEquipment({ sockets: ["unknown-card"] })],
  ["v4 武器不能保存 v3 的草鼠卡", forgedEquipment({ sockets: [grassRatCard.id] })],
  [
    "v4 防具不能保存 v3 的甲蟲卡",
    forgedEquipment({ kindId: leatherArmorS1.id, sockets: [oreBeetleCard.id] }),
  ],
  [
    "防具洞內插入武器卡",
    forgedEquipment({ kindId: leatherArmorS1.id, sockets: [tidePriestCard.id] }),
  ],
] as const;

test.each([...invalidSaves, ["主存檔遺失", null] as const])(
  "%s 需要玩家選擇，才能從備份還原",
  (_case, previous) => {
    vi.useFakeTimers();
    const storage = memoryStorage(
      previous === null
        ? { [backup]: validBackup }
        : { [primary]: previous, [backup]: validBackup },
    );
    const saves = createCharacterSave(() => storage);
    const session = new GameSession(saves);

    expect(session.getSnapshot().loadProblem).toMatchObject({
      status: "recovery",
      backup: { money: 9 },
    });
    session.dispatch({ type: "depart", groundId: meadow.id });
    killRat(session);
    session.dispatch({ type: "visibility-changed", hidden: true });
    vi.advanceTimersByTime(2000);
    expect(session.getSnapshot().map).toBe("town");
    expect(storage.getItem(primary)).toBe(previous);

    session.dispatch({ type: "restore-backup" });
    expect(session.getSnapshot().loadProblem).toBeNull();
    expect(new GameSession(saves).getSnapshot().character).toMatchObject({
      baseLevel: 2,
      baseExperience: 16,
      jobLevel: 2,
      jobExperience: 4,
      maxHealth: 60,
      attack: 35,
      defense: 1,
      money: 9,
      inventory: savedProgress.inventory,
      equipped: savedProgress.equipped,
      nextEquipmentId: savedProgress.nextEquipmentId,
    });
    expect(storage.getItem(backup)).toBe(validBackup);
  },
);

test.each([null, validBackup])("玩家可以明確選擇開新角色（備份 %s）", (previousBackup) => {
  const storage = memoryStorage(
    previousBackup === null ? { [primary]: "{" } : { [primary]: "{", [backup]: previousBackup },
  );
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);

  const problem = session.getSnapshot().loadProblem;
  expect(problem?.status).toBe("recovery");
  if (previousBackup !== validBackup) {
    expect(problem).toMatchObject({ backup: null });
    session.dispatch({ type: "restore-backup" });
    expect(storage.getItem(primary)).toBe("{");
  }

  session.dispatch({ type: "start-new-character" });
  expect(session.getSnapshot().loadProblem).toBeNull();
  expect(new GameSession(saves).getSnapshot().character.money).toBe(0);
  expect(storage.getItem(backup)).toBe(previousBackup);
});

test("還原寫入失敗會保留原檔與復原選項，成功重試後才繼續", () => {
  const storage = memoryStorage({ [primary]: "{", [backup]: validBackup });
  let fail = true;
  const saves = createCharacterSave(() => ({
    ...storage,
    setItem(key, value) {
      if (fail) {
        throw new Error("QuotaExceededError");
      }
      storage.setItem(key, value);
    },
  }));
  const session = new GameSession(saves);

  session.dispatch({ type: "restore-backup" });
  expect(session.getSnapshot()).toMatchObject({
    loadProblem: { status: "recovery" },
    saveFailed: true,
  });
  expect(storage.getItem(primary)).toBe("{");
  expect(storage.getItem(backup)).toBe(validBackup);

  fail = false;
  session.dispatch({ type: "restore-backup" });
  expect(session.getSnapshot()).toMatchObject({ loadProblem: null, saveFailed: false });
  expect(new GameSession(saves).getSnapshot().character.money).toBe(9);
});

test.each(["access", "read"])("存檔 %s 失敗會顯示重試，並保留既有進度", (operation) => {
  const storage = memoryStorage({ [primary]: validBackup });
  let fail = true;
  const saves = createCharacterSave(() => {
    if (fail && operation === "access") {
      throw new Error("SecurityError");
    }
    return {
      ...storage,
      getItem(key) {
        if (fail && operation === "read") {
          throw new Error("SecurityError");
        }
        return storage.getItem(key);
      },
    };
  });
  const session = new GameSession(saves);

  expect(session.getSnapshot().loadProblem).toEqual({ status: "read-failed" });
  session.dispatch({ type: "start-new-character" });
  expect(storage.getItem(primary)).toBe(validBackup);

  fail = false;
  session.dispatch({ type: "retry-load" });
  expect(session.getSnapshot().loadProblem).toBeNull();
  expect(session.getSnapshot().character.money).toBe(9);
});

test("明確選擇不存檔後可狩獵，瀏覽器恢復存取也保留原檔", () => {
  vi.useFakeTimers();
  const storage = memoryStorage({ [primary]: validBackup, [backup]: validBackup });
  let canRead = false;
  const saves = createCharacterSave(() => {
    if (!canRead) {
      throw new Error("SecurityError");
    }
    return storage;
  });
  const session = new GameSession(saves);
  session.dispatch({ type: "play-without-saving" });
  expect(session.getSnapshot()).toMatchObject({
    map: "town",
    loadProblem: null,
    unsavedPlay: true,
    character: { money: 0, inventory: startingInventory },
  });

  session.dispatch({ type: "depart", groundId: meadow.id });
  expect(session.getSnapshot().map).toBe(meadow.id);
  killRat(session);
  canRead = true;
  vi.advanceTimersByTime(2000);
  session.dispatch({ type: "visibility-changed", hidden: true });
  session.dispatch({ type: "return-to-town" });
  expect(session.getSnapshot()).toMatchObject({
    map: "town",
    unsavedPlay: true,
    character: { money: 0, baseExperience: 5 },
  });
  expect(storage.getItem(primary)).toBe(validBackup);
  expect(storage.getItem(backup)).toBe(validBackup);
});

test("v2 主檔進入舊版存檔復原畫面，開新角色後清除問題", () => {
  const storage = memoryStorage({ [primary]: legacySaveV2, [backup]: legacySave });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);

  expect(session.getSnapshot().loadProblem).toEqual({ status: "legacy-save" });
  session.dispatch({ type: "start-new-character" });
  expect(session.getSnapshot().loadProblem).toBeNull();
  expect(new GameSession(saves).getSnapshot().character.money).toBe(0);
});

test("M6 主檔維持原樣，玩家選擇開新角色後才寫入 v4", () => {
  const storage = memoryStorage({ [primary]: legacySaveV3 });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);

  expect(session.getSnapshot().loadProblem).toEqual({ status: "legacy-save" });
  expect(storage.getItem(primary)).toBe(legacySaveV3);
  session.dispatch({ type: "start-new-character" });
  expect(saves.load()).toMatchObject({ status: "loaded", character: { money: 0 } });
  expect(JSON.parse(storage.getItem(primary) ?? "null").schemaVersion).toBe(4);
  expect(storage.getItem(backup)).toBeNull();
});

test("M6 主檔可以手動還原有效 v4 備份", () => {
  const storage = memoryStorage({ [primary]: legacySaveV3, [backup]: validBackup });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);

  expect(session.getSnapshot().loadProblem).toMatchObject({
    status: "recovery",
    backup: { money: 9 },
  });
  expect(storage.getItem(primary)).toBe(legacySaveV3);
  session.dispatch({ type: "restore-backup" });
  expect(saves.load()).toMatchObject({ status: "loaded", character: { money: 9 } });
  expect(storage.getItem(backup)).toBe(validBackup);
});

test.each([null, "{"])("找不到可載入的主檔（%s）時，v3 備份無法還原", (previous) => {
  const storage = memoryStorage(
    previous ? { [primary]: previous, [backup]: legacySaveV3 } : { [backup]: legacySaveV3 },
  );
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);

  expect(session.getSnapshot().loadProblem).toEqual(
    previous ? { status: "recovery", backup: null } : { status: "legacy-save" },
  );
  session.dispatch({ type: "restore-backup" });
  expect(storage.getItem(primary)).toBe(previous);
  expect(storage.getItem(backup)).toBe(legacySaveV3);
});

test("v4 主檔可直接載入，保留穿戴、堆疊與個別裝備", () => {
  const equipment = [
    { id: 2, kindId: mineBladeS1.id, refine: 2, sockets: [tidePriestCard.id] },
    { id: 3, kindId: mineBladeS1.id, refine: 0, sockets: [null] },
    { id: 4, kindId: leatherArmorS1.id, refine: 1, sockets: [null] },
  ];
  const storage = memoryStorage({
    [primary]: JSON.stringify({
      schemaVersion: 4,
      ...progression,
      stats: defaultStats,
      baseLevel: 14,
      baseExperience: 16,
      jobLevel: 2,
      jobExperience: 4,
      money: 9,
      inventory: {
        materials: { [ratTail.id]: 2, [ore.id]: 1 },
        consumables: { [redPotion.id]: 4 },
        cards: { [grassRatCard.id]: 2 },
        equipment,
      },
      equipped: { ...emptyEquipped, weapon: 2, armor: 4 },
      nextEquipmentId: 5,
    }),
    [backup]: legacySave,
  });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);

  // 礦刀 85 ATK + 精煉 2 + 素質 1，皮甲 3 DEF + 精煉 1 + 素質 1。
  expect(session.getSnapshot().loadProblem).toBeNull();
  expect(session.getSnapshot().character).toMatchObject({
    baseLevel: 14,
    baseExperience: 16,
    jobLevel: 2,
    jobExperience: 4,
    money: 9,
    attack: 88,
    defense: 5,
    maxHealth: 181,
    equipped: { ...emptyEquipped, weapon: 2, armor: 4 },
    inventory: {
      consumables: { [redPotion.id]: 4 },
      equipment: [
        { id: 2, refine: 2, sockets: [tidePriestCard.id] },
        { id: 3, refine: 0, sockets: [null] },
        { id: 4, refine: 1, sockets: [null] },
      ],
    },
    nextEquipmentId: 5,
  });

  session.dispatch({ type: "depart", groundId: meadow.id });
  killRat(session);
  session.dispatch({
    type: "hunt-events",
    events: [{ type: "player-death", attacker: { id: 0, facing: { x: 1, y: 0 } } }],
  });
  expect(new GameSession(saves).getSnapshot().character).toEqual(session.getSnapshot().character);
  expect(JSON.parse(storage.getItem(primary) ?? "null")).not.toHaveProperty("attack");
});

test.each(invalidSaves)("%s 備份無法還原，可開新角色", (_case, previousBackup) => {
  const storage = memoryStorage({ [backup]: previousBackup });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);

  expect(session.getSnapshot().loadProblem).toEqual({ status: "recovery", backup: null });
  session.dispatch({ type: "restore-backup" });
  expect(storage.getItem(primary)).toBeNull();

  session.dispatch({ type: "start-new-character" });
  expect(session.getSnapshot().loadProblem).toBeNull();
  expect(new GameSession(saves).getSnapshot().character).toMatchObject({
    inventory: startingInventory,
    ...startingReferences,
  });
  expect(storage.getItem(backup)).toBe(previousBackup);
});

test("要寫入的角色資料驗證失敗時，保留現有主檔和備份", () => {
  const storage = memoryStorage({ [primary]: validBackup, [backup]: legacySave });
  const saves = createCharacterSave(() => storage);
  const { character } = new GameSession(saves).getSnapshot();

  expect(saves.write({ ...character, nextEquipmentId: 1 })).toBe(false);
  expect(storage.getItem(primary)).toBe(validBackup);
  expect(storage.getItem(backup)).toBe(legacySave);
});

test("快捷列指向未學技能時，存檔拒絕未定義等級並保留原檔", () => {
  const storage = memoryStorage({ [primary]: validBackup, [backup]: legacySave });
  const saves = createCharacterSave(() => storage);
  const character = restoreCharacter(ironGuardSave);
  const hotbar: CharacterSaveV4["hotbar"] = {
    ...character.hotbar,
    pages: character.hotbar.pages.map((page, pageNumber) =>
      page.map((entry, slot) =>
        pageNumber === 1 && slot === 2 ? { type: "skill", id: "iron-wall" } : entry,
      ),
    ),
  };

  expect(
    saves.write({
      ...character,
      jobLevel: 8,
      skills: {
        ...character.skills,
        ironGuard: { ...character.skills.ironGuard, "guard-training": 3, "iron-wall": undefined },
      },
      hotbar,
    }),
  ).toBe(false);
  expect(storage.getItem(primary)).toBe(validBackup);
  expect(storage.getItem(backup)).toBe(legacySave);
});

test.each([2, 10])("拒絕 Job 2 的 v4 存檔帶有基本技能 %i 級", (basic) => {
  const storage = memoryStorage({
    [primary]: JSON.stringify({ ...savedProgress, skills: { ...progression.skills, basic } }),
  });
  expect(createCharacterSave(() => storage).load()).toEqual({ status: "recovery", backup: null });
});

/** v2 格式舊存檔，用於測試「舊版存檔，請開新角色」路徑。 */
