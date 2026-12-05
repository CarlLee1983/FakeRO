import { afterEach, expect, test, vi } from "vitest";
import { characterAttackIntervalMs, remainingSkillPoints } from "../domain/character";
import { createDefaultProgression } from "../domain/character-progression";
import { firstAid } from "../domain/first-aid";
import { advanceHunt, createHunt, type GroundDrop, type HuntState } from "../domain/hunt";
import { emptyEquipped } from "../domain/inventory";
import {
  beeStinger,
  grassRatCard,
  ironShieldS1,
  leatherArmorS1,
  linenClothes,
  mineBladeS1,
  oldBlade,
  ore,
  oreBeetleCard,
  ratTail,
  redPotion,
  thickBackGreatsword,
  tidePriestCard,
} from "../domain/items";
import { grassRat, meadow, thornBee } from "../domain/meadow";
import { abandonedMine } from "../domain/mine";
import { type CharacterSaveV4, restoreCharacter } from "../domain/save-format";
import { createCharacterSave } from "../storage/character-save";
import { GameSession } from "./game-session";
import { townDetails } from "./town-details";

const primary = "fakero:save";
const backup = "fakero:save-backup";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

function killRat(session: GameSession) {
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
}

const startingEquipment = { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] } as const;
const progression = createDefaultProgression();
const startingLinen = { id: 2, kindId: linenClothes.id, refine: 0, sockets: [] } as const;
const startingInventory = {
  materials: {},
  consumables: { [redPotion.id]: 3 },
  cards: {},
  equipment: [startingEquipment, startingLinen],
};
const startingReferences = {
  equipped: { ...emptyEquipped, weapon: 1, armor: 2 },
  nextEquipmentId: 3,
};

afterEach(() => vi.useRealTimers());

test("狩獵進度從首次變動起等兩秒，合併期間的擊殺", () => {
  vi.useFakeTimers();
  const storage = memoryStorage();
  const session = new GameSession(createCharacterSave(() => storage));

  session.dispatch({ type: "depart", groundId: meadow.id });
  killRat(session);
  vi.advanceTimersByTime(1000);
  killRat(session);
  vi.advanceTimersByTime(999);
  expect(storage.getItem(primary)).toBeNull();

  vi.advanceTimersByTime(1);
  expect(JSON.parse(storage.getItem(primary) ?? "null")).toEqual({
    schemaVersion: 4,
    ...progression,
    stats: defaultStats,
    baseLevel: 1,
    baseExperience: 10,
    jobLevel: 1,
    jobExperience: 12,
    money: 0,
    inventory: startingInventory,
    ...startingReferences,
  });
  expect(storage.getItem(backup)).toBeNull();
});

test.each(["return-to-town", "death", "hidden"] as const)(
  "%s 立即儲存，取消舊的批次而且保留上一次存檔",
  (reason) => {
    vi.useFakeTimers();
    const storage = memoryStorage();
    const saves = createCharacterSave(() => storage);
    const session = new GameSession(saves);
    session.dispatch({ type: "depart", groundId: meadow.id });
    killRat(session);
    vi.advanceTimersByTime(2000);
    const previous = storage.getItem(primary);
    killRat(session);
    vi.advanceTimersByTime(100);

    if (reason === "return-to-town") {
      session.dispatch({ type: "return-to-town" });
    } else if (reason === "death") {
      session.dispatch({
        type: "hunt-events",
        events: [
          { type: "player-death", attacker: { id: 0, facing: { x: 1, y: 0 } } },
          { type: "potion-used" },
          {
            type: "pickup",
            drop: { item: { category: "material", ...ratTail }, position: { x: 0, y: 0 } },
          },
        ],
      });
    } else {
      session.dispatch({ type: "visibility-changed", hidden: true });
    }

    const reloaded = new GameSession(saves).getSnapshot();
    expect(reloaded.map).toBe("town");
    expect(reloaded.character).toMatchObject({
      baseExperience: 10,
      jobExperience: 12,
      money: 0,
      inventory: {
        consumables: { [redPotion.id]: reason === "death" ? 2 : 3 },
        materials: reason === "death" ? { [ratTail.id]: 1 } : {},
      },
    });
    expect(storage.getItem(backup)).toBe(previous);

    session.dispatch({ type: "visibility-changed", hidden: true });
    vi.advanceTimersByTime(2000);
    expect(storage.getItem(backup)).toBe(previous);
  },
);

test.each([backup, primary])("寫入 %s 失敗時通知玩家，重試保存最新進度", (failedKey) => {
  vi.useFakeTimers();
  const storage = memoryStorage();
  let fail = false;
  const saves = createCharacterSave(() => ({
    ...storage,
    setItem(key, value) {
      if (fail && key === failedKey) {
        throw new Error("QuotaExceededError");
      }
      storage.setItem(key, value);
    },
  }));
  const session = new GameSession(saves);
  const notices: boolean[] = [];
  session.subscribe(() => notices.push(session.getSnapshot().saveFailed));
  session.dispatch({ type: "depart", groundId: meadow.id });
  killRat(session);
  vi.advanceTimersByTime(2000);
  const previous = storage.getItem(primary);

  fail = true;
  killRat(session);
  vi.advanceTimersByTime(2000);
  expect(session.getSnapshot().saveFailed).toBe(true);
  expect(notices.at(-1)).toBe(true);
  expect(storage.getItem(primary)).toBe(previous);
  expect(storage.getItem(backup)).toBe(failedKey === primary ? previous : null);

  fail = false;
  killRat(session);
  vi.advanceTimersByTime(2000);
  expect(session.getSnapshot().saveFailed).toBe(false);
  expect(notices.at(-1)).toBe(false);
  expect(new GameSession(saves).getSnapshot().character.baseExperience).toBe(15);
  expect(storage.getItem(backup)).toBe(previous);
});

test("切到背景時寫入失敗，回到前景後恢復儲存", () => {
  vi.useFakeTimers();
  const storage = memoryStorage();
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

  session.dispatch({ type: "depart", groundId: meadow.id });
  killRat(session);
  session.dispatch({ type: "visibility-changed", hidden: true });
  expect(session.getSnapshot().saveFailed).toBe(true);

  fail = false;
  vi.advanceTimersByTime(4000);
  expect(storage.getItem(primary)).toBeNull();
  session.dispatch({ type: "visibility-changed", hidden: false });
  vi.advanceTimersByTime(2000);
  expect(session.getSnapshot().saveFailed).toBe(false);
  expect(new GameSession(saves).getSnapshot().character.baseExperience).toBe(5);
});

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
const defaultStats = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 } as const;

const savedProgress = {
  schemaVersion: 4,
  ...progression,
  stats: defaultStats,
  baseLevel: 2,
  baseExperience: 16,
  jobLevel: 2,
  jobExperience: 4,
  money: 9,
  inventory: {
    ...startingInventory,
    materials: { [ratTail.id]: 2, [beeStinger.id]: 1 },
    consumables: { [redPotion.id]: 1 },
    cards: { [grassRatCard.id]: 2 },
    equipment: [
      startingEquipment,
      { id: 2, kindId: mineBladeS1.id, refine: 2, sockets: [tidePriestCard.id] },
    ],
  },
  equipped: { ...emptyEquipped, weapon: 1, armor: null },
  nextEquipmentId: 3,
} satisfies CharacterSaveV4;

test("存檔只保留六維基礎值，剩餘素質點由 Base 等級與已花點數重算", () => {
  const storage = memoryStorage();
  const saves = createCharacterSave(() => storage);
  // Base 2 有 51 點，STR 從 1 加到 21 花費 50 點。
  const save = {
    ...savedProgress,
    stats: { ...defaultStats, str: 21 },
    skills: { ...progression.skills, basic: 0 },
  };
  expect(saves.write(restoreCharacter(save))).toBe(true);
  expect(JSON.parse(storage.getItem(primary) ?? "null")).toEqual(save);

  const session = new GameSession(saves);
  expect(townDetails(session.getSnapshot().character).statPanel.remainingPoints).toBe(1);
});

test("v4 存檔可學基本技能，只保存已學等級並重算剩餘技能點", () => {
  const storage = memoryStorage({ [primary]: JSON.stringify({ ...savedProgress, jobLevel: 4 }) });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);
  session.dispatch({ type: "learn-basic-skill", level: 2 });
  session.dispatch({ type: "learn-basic-skill", level: 1 });
  session.dispatch({ type: "learn-basic-skill", level: 1 });

  expect(JSON.parse(storage.getItem(primary) ?? "null")).toEqual({
    ...savedProgress,
    jobLevel: 4,
    skills: { ...progression.skills, basic: 1 },
  });
  const { jobLevel, skills } = new GameSession(saves).getSnapshot().character;
  expect(remainingSkillPoints(jobLevel, skills)).toBe(2);
});

test.each([2, 10])("拒絕 Job 2 的 v4 存檔帶有基本技能 %i 級", (basic) => {
  const storage = memoryStorage({
    [primary]: JSON.stringify({ ...savedProgress, skills: { ...progression.skills, basic } }),
  });
  expect(createCharacterSave(() => storage).load()).toEqual({ status: "recovery", backup: null });
});

/** v2 格式舊存檔，用於測試「舊版存檔，請開新角色」路徑。 */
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

test("死亡回城重開後保留同款礦刀、已拾物與下一個裝備號，清除戰況和未拾物", () => {
  vi.useFakeTimers();
  const equipment = [
    { id: 2, kindId: mineBladeS1.id, refine: 2, sockets: [tidePriestCard.id] },
    { id: 3, kindId: mineBladeS1.id, refine: 0, sockets: [null] },
  ];
  const save = {
    ...savedProgress,
    baseLevel: 14,
    inventory: { ...savedProgress.inventory, equipment },
    equipped: { ...emptyEquipped, weapon: 2, armor: null },
    nextEquipmentId: 4,
  };
  const storage = memoryStorage({ [primary]: JSON.stringify(save) });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);
  const random = { next: () => 0.5 };
  const loot = { roll: () => 0 };
  const beePosition = { x: 1300, y: 405 };
  const ratPosition = { x: 1300, y: 475 };

  function advance(session: GameSession, state: HuntState, x: number, y: number, attack = false) {
    const { character } = session.getSnapshot();
    const result = advanceHunt(
      state,
      characterAttackIntervalMs(character),
      {
        character,
        positions: { player: { x, y }, monsters: { 0: ratPosition, 8: beePosition } },
        pickupCandidates: !attack ? new Set(state.groundDrops) : undefined,
        intent: { basicAttack: attack },
      },
      random,
      loot,
    );
    session.dispatch({ type: "hunt-events", events: result.events });
    return result.state;
  }

  session.dispatch({ type: "depart", groundId: meadow.id });
  const initial = createHunt(session.getSnapshot().character, meadow);
  const beeDown = advance(session, initial, 1260, 405, true);
  expect(beeDown.groundDrops.map(({ item }) => item.id)).toEqual(["bee-stinger"]);
  expect(session.getSnapshot().character).toMatchObject({
    money: 9,
    baseExperience: 24,
    jobExperience: 14,
    nextEquipmentId: 4,
    inventory: { equipment },
  });

  const outside = advance(session, beeDown, 1235, 405);
  expect(outside.groundDrops).toHaveLength(1);
  const picked = advance(session, outside, 1236, 405);
  expect(picked.groundDrops).toEqual([]);
  const mineBladeDrop = {
    item: { category: "equipment", ...mineBladeS1 },
    position: beePosition,
  } as const;
  session.dispatch({ type: "hunt-events", events: [{ type: "pickup", drop: mineBladeDrop }] });
  expect(session.getSnapshot().character.nextEquipmentId).toBe(5);
  expect(session.getSnapshot().pickupNotices).toEqual([{ type: "rare", name: "礦刀［1］" }]);
  const newBlade = { id: 4, kindId: mineBladeS1.id, refine: 0, sockets: [null] };
  expect(session.getSnapshot().character.inventory.equipment).toEqual([...equipment, newBlade]);
  const ratDown = advance(session, picked, 1260, 475, true);
  expect(advance(session, ratDown, 1236, 475).groundDrops).toEqual([]);
  expect(session.getSnapshot().character.inventory.cards).toEqual({ [grassRatCard.id]: 3 });

  // Take another grass rat out with a basic attack and leave its drops on the ground.
  const unpicked = advance(
    session,
    createHunt(session.getSnapshot().character, meadow),
    1260,
    475,
    true,
  );
  expect(unpicked.groundDrops).toHaveLength(2);
  session.dispatch({
    type: "hunt-events",
    events: [{ type: "player-death", attacker: { id: 0, facing: { x: 1, y: 0 } } }],
  });
  expect(session.getSnapshot()).toMatchObject({ map: meadow.id, pickupNotices: [] });

  const reloaded = new GameSession(saves);
  expect(reloaded.getSnapshot()).toMatchObject({
    map: "town",
    character: {
      money: 9,
      attack: 88,
      equipped: { ...emptyEquipped, weapon: 2, armor: null },
      nextEquipmentId: 5,
      inventory: {
        equipment: [...equipment, newBlade],
        materials: { [ratTail.id]: 3, [beeStinger.id]: 2 },
        cards: { [grassRatCard.id]: 3 },
      },
    },
  });
  reloaded.dispatch({ type: "return-to-save-point" });
  reloaded.dispatch({ type: "depart", groundId: meadow.id });
  const fresh = createHunt(reloaded.getSnapshot().character, meadow);
  expect(fresh.groundDrops).toEqual([]);
  expect(fresh.monsters[8]?.health).toBe(thornBee.health);
  const secondBee = advance(reloaded, fresh, 1260, 405, true);
  advance(reloaded, secondBee, 1236, 405);
  reloaded.dispatch({ type: "hunt-events", events: [{ type: "pickup", drop: mineBladeDrop }] });
  expect(reloaded.getSnapshot().character.inventory.equipment.at(-1)).toEqual({
    ...newBlade,
    id: 5,
  });
  expect(reloaded.getSnapshot().character.nextEquipmentId).toBe(6);
});

const validBackup = JSON.stringify(savedProgress);

const ironGuardSave: CharacterSaveV4 = {
  ...savedProgress,
  job: "iron-guard",
  baseLevel: 16,
  jobLevel: 5,
  jobExperience: 0,
  skills: { basic: 9, firstAid: true, ironGuard: { "weapon-training": 3, "guard-break": 1 } },
  quests: { firstAid: { status: "completed" }, ironGuardTrial: { status: "completed" } },
  hotbar: {
    page: 1,
    pages: progression.hotbar.pages.map((page, pageNumber) =>
      page.map((entry, position) => {
        if (pageNumber !== 1) return entry;
        if (position === 0) return { type: "skill", id: firstAid.id };
        if (position === 1) return { type: "skill", id: "guard-break" };
        return null;
      }),
    ),
  },
  inventory: {
    ...savedProgress.inventory,
    consumables: {},
    equipment: [
      ...savedProgress.inventory.equipment,
      { id: 3, kindId: ironShieldS1.id, refine: 0, sockets: [oreBeetleCard.id] },
      { id: 4, kindId: thickBackGreatsword.id, refine: 0, sockets: [] },
    ],
  },
  equipped: { ...emptyEquipped, weapon: 2, shield: 3 },
  nextEquipmentId: 5,
};

const activeTrialSave: CharacterSaveV4 = {
  ...savedProgress,
  jobLevel: 10,
  jobExperience: 0,
  skills: { ...progression.skills, basic: 9 },
  quests: {
    firstAid: { status: "in-progress", step: "defeat-grass-rats", kills: 3 },
    ironGuardTrial: { status: "in-progress", step: "clear-trial" },
  },
};

test.each([ironGuardSave, activeTrialSave])("v4 保存 $job 的職業、任務、存點與快捷列", (save) => {
  const storage = memoryStorage();
  const saves = createCharacterSave(() => storage);
  expect(saves.write(restoreCharacter(save))).toBe(true);
  expect(JSON.parse(storage.getItem(primary) ?? "null")).toEqual(save);
  const { schemaVersion: _, ...progress } = save;
  expect(new GameSession(saves).getSnapshot()).toMatchObject({
    map: "town",
    loadProblem: null,
    character: progress,
  });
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

test("用完最後一瓶紅藥會移除堆疊，重開後仍為零", () => {
  const storage = memoryStorage({ [primary]: validBackup });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);

  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({ type: "hunt-events", events: [{ type: "potion-used" }] });
  session.dispatch({ type: "return-to-town" });

  expect(JSON.parse(storage.getItem(primary) ?? "null").inventory.consumables).toEqual({});
  expect(new GameSession(saves).getSnapshot().character.inventory.consumables).toEqual({});
});

test("下一號用到安全整數上限，仍可保存及重開", () => {
  const stored = JSON.stringify({ ...savedProgress, nextEquipmentId: Number.MAX_SAFE_INTEGER });
  const storage = memoryStorage({ [primary]: stored });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);

  expect(session.getSnapshot().loadProblem).toBeNull();
  session.dispatch({ type: "depart", groundId: meadow.id });
  killRat(session);
  session.dispatch({ type: "return-to-town" });

  expect(new GameSession(saves).getSnapshot().character).toMatchObject({
    nextEquipmentId: Number.MAX_SAFE_INTEGER,
    money: 9,
  });
  expect(storage.getItem(backup)).toBe(stored);
});

test.each([0, 1])("容量剩 %i 時，同一步的掉落只會拾取可入帳的物品", (remaining) => {
  const maximum = Number.MAX_SAFE_INTEGER;
  const storage = memoryStorage({
    [primary]: JSON.stringify({
      ...savedProgress,
      inventory: { ...savedProgress.inventory, materials: { [ore.id]: maximum - remaining } },
      nextEquipmentId: maximum - remaining,
    }),
  });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);
  expect(session.getSnapshot().loadProblem).toBeNull();
  session.dispatch({ type: "depart", groundId: abandonedMine.id });

  const position = { x: 800, y: 925 };
  const groundDrops: readonly GroundDrop[] = [
    { item: { category: "equipment", ...mineBladeS1 }, position },
    { item: { category: "material", ...ore }, position },
    { item: { category: "equipment", ...mineBladeS1 }, position: { x: 810, y: 920 } },
    { item: { category: "material", ...ore }, position: { x: 810, y: 920 } },
  ];
  const initial = session.getSnapshot().character;
  const hunt = { ...createHunt(initial, abandonedMine), groundDrops };
  const advance = (previous: HuntState) => {
    const result = advanceHunt(
      previous,
      16,
      {
        character: session.getSnapshot().character,
        positions: { player: position, monsters: {} },
        pickupCandidates: new Set(previous.groundDrops),
        intent: {},
      },
      { next: () => 0.5 },
    );
    session.dispatch({ type: "hunt-events", events: result.events });
    return result;
  };

  const first = advance(hunt);
  const unaccepted = groundDrops.slice(remaining * 2);
  expect(first.state.groundDrops).toEqual(unaccepted);
  for (const [index, drop] of unaccepted.entries()) {
    expect(first.state.groundDrops[index]).toBe(drop);
  }
  expect(first.events.filter(({ type }) => type === "pickup")).toHaveLength(remaining * 2);
  expect(first.events).toContainEqual(
    expect.objectContaining({ type: "pickup-blocked", reason: "equipment-id-exhausted" }),
  );
  expect(first.events).toContainEqual(
    expect.objectContaining({ type: "pickup-blocked", reason: "stack-full" }),
  );
  const latest = session.getSnapshot().character;
  expect(latest.inventory.equipment).toHaveLength(initial.inventory.equipment.length + remaining);
  if (remaining > 0) expect(latest.inventory.equipment.at(-1)?.id).toBe(maximum - 1);
  expect(latest.inventory.materials[ore.id]).toBe(maximum);
  expect(latest.nextEquipmentId).toBe(maximum);
  const { pickupNotices } = session.getSnapshot();
  expect(pickupNotices.filter(({ type }) => type === "rare")).toEqual(
    remaining ? [{ type: "rare", name: mineBladeS1.name }] : [],
  );
  expect(pickupNotices).toEqual(
    expect.arrayContaining([
      { type: "blocked", name: mineBladeS1.name, reason: "equipment-id-exhausted" },
      { type: "blocked", name: ore.name, reason: "stack-full" },
    ]),
  );

  const stillNearby = advance(first.state);
  expect(stillNearby.state.groundDrops).toEqual(unaccepted);
  expect(stillNearby.events).toEqual([]);
  session.dispatch({ type: "hunt-events", events: first.events });
  expect(session.getSnapshot().character).toBe(latest);
  session.dispatch({ type: "return-to-town" });
  expect(new GameSession(saves).getSnapshot().character).toEqual(latest);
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

test("以實例換裝後立即存檔，保留同款裝備各自的精煉與卡片", () => {
  const equippedBlade = {
    id: 2,
    kindId: mineBladeS1.id,
    refine: 2,
    sockets: [tidePriestCard.id],
  } as const;
  const spareBlade = { id: 3, kindId: mineBladeS1.id, refine: 0, sockets: [null] } as const;
  const armor = { id: 4, kindId: leatherArmorS1.id, refine: 0, sockets: [null] } as const;
  const equipment = [spareBlade, armor, equippedBlade];
  const storage = memoryStorage({
    [primary]: JSON.stringify({
      ...savedProgress,
      baseLevel: 14,
      inventory: { ...savedProgress.inventory, equipment },
      equipped: { ...emptyEquipped, weapon: 2, armor: 4 },
      nextEquipmentId: 5,
    } satisfies CharacterSaveV4),
  });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);

  session.dispatch({ type: "set-equipment", equipmentId: 3, action: "equip" });
  session.dispatch({ type: "set-equipment", equipmentId: 2, action: "unequip" });
  session.dispatch({ type: "set-equipment", equipmentId: 99, action: "equip" });

  // 未精煉的礦刀和皮甲各加 85 ATK 和 3 DEF，素質各加 1。
  expect(session.getSnapshot().character).toMatchObject({
    attack: 86,
    defense: 4,
    equipped: { ...emptyEquipped, weapon: 3, armor: 4 },
    inventory: { equipment },
  });
  expect(new GameSession(saves).getSnapshot().character).toEqual(session.getSnapshot().character);

  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({ type: "set-equipment", equipmentId: 3, action: "unequip" });
  expect(new GameSession(saves).getSnapshot().character.equipped).toEqual({
    ...emptyEquipped,
    armor: 4,
  });
});

test("v4 存檔可載入已穿戴的潮紋刀，精煉後保留原編號與洞", () => {
  // tideBlade: attack=55; statusAtk(1,1,1)=1; total attack=56; +1 after refine=57
  const blade = { id: 2, kindId: "tide-blade", refine: 0, sockets: [null] };
  const storage = memoryStorage({
    [primary]: JSON.stringify({
      schemaVersion: 4,
      ...progression,
      stats: defaultStats,
      baseLevel: 5,
      baseExperience: 0,
      jobLevel: 4,
      jobExperience: 0,
      money: 50,
      inventory: {
        ...startingInventory,
        materials: { ore: 1 },
        equipment: [startingEquipment, blade],
      },
      equipped: { ...emptyEquipped, weapon: 2, armor: null },
      nextEquipmentId: 3,
    }),
  });
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves, { next: () => 0 });

  expect(session.getSnapshot()).toMatchObject({
    loadProblem: null,
    character: { attack: 56, equipped: { ...emptyEquipped, weapon: 2 } },
  });
  expect(session.confirmTransaction(Symbol(), { type: "refine", equipmentId: 2, from: 0 })).toEqual(
    { type: "refined", refine: 1 },
  );
  expect(new GameSession(saves).getSnapshot()).toMatchObject({
    loadProblem: null,
    saveFailed: false,
    character: {
      attack: 57,
      money: 0,
      equipped: { ...emptyEquipped, weapon: 2, armor: null },
      inventory: {
        materials: {},
        equipment: [startingEquipment, { ...blade, refine: 1 }],
      },
    },
  });
});

test("急救跨獵場保留草鼠計數，錯誤繳交不扣物，完成與存點可重載", () => {
  const storage = memoryStorage();
  const saves = createCharacterSave(() => storage);
  let session = new GameSession(saves);

  session.dispatch({ type: "depart", groundId: meadow.id });
  killRat(session);
  expect(session.acceptFirstAid("medic")).toBe("unavailable");
  expect(session.setSavePoint()).toBe("unavailable");
  session.dispatch({ type: "return-to-town" });
  expect(session.acceptFirstAid("medic")).toBe("accepted");
  session.dispatch({ type: "depart", groundId: meadow.id });
  killRat(session);
  expect(session.getSnapshot().questProgressNotices).toEqual(["急救：擊倒草鼠 1/5"]);
  const firstNotice = session.getSnapshot().questProgressNotices;
  killRat(session);
  session.clearQuestProgressNotices(firstNotice);
  expect(session.getSnapshot().questProgressNotices).toHaveLength(2);
  session.clearQuestProgressNotices();
  expect(session.getSnapshot().questProgressNotices).toEqual([]);

  session = new GameSession(saves);
  expect(session.getSnapshot().character.quests.firstAid).toEqual({
    status: "in-progress",
    step: "defeat-grass-rats",
    kills: 2,
  });
  session.dispatch({ type: "depart", groundId: abandonedMine.id });
  killRat(session);
  killRat(session);
  killRat(session);
  expect(session.getSnapshot().questProgressNotices).toContain("急救：擊倒草鼠 5/5");
  expect(session.turnInFirstAid("medic", redPotion.id)).toBe("unavailable");

  session = new GameSession(saves);
  expect(session.getSnapshot().character.quests.firstAid).toEqual({
    status: "in-progress",
    step: "turn-in",
  });
  expect(session.turnInFirstAid("instructor", redPotion.id)).toBe("wrong-npc");
  expect(session.turnInFirstAid("medic", ratTail.id)).toBe("wrong-item");
  expect(session.getSnapshot().character.inventory.consumables).toEqual({ [redPotion.id]: 3 });
  expect(session.turnInFirstAid("medic", redPotion.id)).toBe("completed");
  expect(session.turnInFirstAid("medic", redPotion.id)).toBe("not-ready");
  expect(session.setSavePoint()).toBe("saved");
  expect(new GameSession(saves).getSnapshot().character).toMatchObject({
    savePoint: "windmill-town",
    quests: { firstAid: { status: "completed" } },
    skills: { firstAid: true, basic: 0 },
    inventory: { consumables: { [redPotion.id]: 2 } },
  });
});

test("新角色設定預設存點時也能建立存檔", () => {
  const storage = memoryStorage();
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);
  expect(saves.load()).toEqual({ status: "empty" });
  expect(session.setSavePoint()).toBe("saved");
  expect(saves.load()).toMatchObject({
    status: "loaded",
    character: { savePoint: "windmill-town" },
  });
});

test("和角色倒下同一幀的第五次擊倒仍保存為待繳交", () => {
  const storage = memoryStorage();
  const saves = createCharacterSave(() => storage);
  const session = new GameSession(saves);
  session.acceptFirstAid("medic");
  session.dispatch({ type: "depart", groundId: meadow.id });
  for (let index = 0; index < 4; index += 1) killRat(session);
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
      { type: "player-death", attacker: { id: 1, facing: { x: 1, y: 0 } } },
    ],
  });

  expect(session.getSnapshot().downed).not.toBeNull();
  expect(saves.load()).toMatchObject({
    status: "loaded",
    character: { quests: { firstAid: { status: "in-progress", step: "turn-in" } } },
  });
});

test("存點寫入期間再次設定會回報無法設定且不排入另一筆寫入", () => {
  vi.useFakeTimers();
  const storage = memoryStorage();
  const saves = createCharacterSave(() => storage);
  let nestedResult: ReturnType<GameSession["setSavePoint"]> | undefined;
  const write = vi.fn(saves.write).mockImplementationOnce((character) => {
    nestedResult = session.setSavePoint();
    return saves.write(character);
  });
  write.mockReturnValue(false);
  const session = new GameSession({ ...saves, write });

  const result = session.setSavePoint();
  expect(nestedResult).toBe("unavailable");
  expect(result).toBe("saved");
  vi.advanceTimersByTime(2000);
  expect(write).toHaveBeenCalledTimes(1);
  expect(saves.load()).toMatchObject({
    status: "loaded",
    character: { savePoint: "windmill-town" },
  });
});
