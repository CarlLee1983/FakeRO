import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { createPlaytestRecord } from "../domain/playtest";
import { saveCharacter } from "../domain/save-format";
import {
  type CharacterAccess,
  type CharacterIdentity,
  createCharacterSlots,
} from "./character-slots";
import { createPlayerPreferences } from "./player-preferences";

function memoryStorage(maxKeys = Infinity) {
  const stored = new Map<string, string>();
  let interceptWrite: ((key: string, value: string) => void) | undefined;
  let interceptRemove: (() => void) | undefined;
  const storage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => {
      interceptWrite?.(key, value);
      if (!stored.has(key) && stored.size >= maxKeys) throw new Error("儲存空間已滿");
      stored.set(key, value);
    },
    removeItem: (key: string) => {
      interceptRemove?.();
      stored.delete(key);
    },
  };
  const held = new Set<string>();
  const open = () =>
    createCharacterSlots(
      () => storage,
      async (key, run) => {
        if (held.has(key)) return null;
        held.add(key);
        try {
          return await run();
        } finally {
          held.delete(key);
        }
      },
    );
  return {
    open,
    storage,
    onRemove: (handler: typeof interceptRemove) => {
      interceptRemove = handler;
    },
    onWrite: (handler: typeof interceptWrite) => {
      interceptWrite = handler;
    },
  };
}

async function inCharacter<Value>(
  roster: ReturnType<typeof createCharacterSlots>,
  identity: CharacterIdentity,
  run: (access: CharacterAccess) => Value | Promise<Value>,
): Promise<Value> {
  const result = await roster.withCharacter(identity, run);
  if (result.status !== "opened") throw new Error(`無法取得角色寫入權：${result.status}`);
  return result.value;
}

test("九個固定角色欄全數開放，滿欄時不會覆寫已建立的角色", async () => {
  const { open } = memoryStorage();
  const roster = open();
  const slots = roster.list();
  expect(slots.map(({ slot }) => slot)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(slots.every(({ status }) => status === "empty")).toBe(true);

  const created = [];
  for (const { slot } of slots) {
    const result = await roster.create(slot, `角色${slot}`, createCharacter());
    expect(result.status).toBe("created");
    if (result.status !== "created") throw new Error("建角失敗");
    created.push(result.character);
  }
  expect(new Set(created.map(({ id }) => id)).size).toBe(9);
  expect(await roster.create(1, "覆寫", createCharacter())).toEqual({ status: "occupied" });
  expect(open().list()).toEqual(created.map((character) => ({ ...character, status: "occupied" })));
});

test("交替保存兩名角色後重開，各自讀回完整進度與倒地紀錄", async () => {
  const { open } = memoryStorage();
  const roster = open();
  const fresh = createCharacter();
  const a = await roster.create(1, "鐵衛", fresh);
  const b = await roster.create(2, "初心者", fresh);
  if (a.status !== "created" || b.status !== "created") throw new Error("建角失敗");

  const ironGuard = {
    ...fresh,
    job: "iron-guard",
    skills: { ...fresh.skills, basic: 9, firstAid: true },
    quests: { firstAid: { status: "completed" }, ironGuardTrial: { status: "completed" } },
    baseLevel: 4,
    baseExperience: 54,
    jobLevel: 5,
    money: 777,
    inventory: { ...fresh.inventory, materials: { "rat-tail": 5 } },
    equipped: { ...fresh.equipped, weapon: null },
  } as const;
  const downed = { remainingSp: 4, experienceLoss: { base: 36, job: 2 } };
  const novice = {
    ...fresh,
    baseLevel: 2,
    jobLevel: 3,
    skills: { ...fresh.skills, basic: 2 },
    quests: {
      ...fresh.quests,
      firstAid: { status: "in-progress", step: "defeat-grass-rats", kills: 1 },
    },
    money: 25,
    equipped: { ...fresh.equipped, armor: null },
  } as const;

  expect(await inCharacter(roster, a.character, ({ save }) => save.write(ironGuard, downed))).toBe(
    true,
  );
  expect(await inCharacter(roster, b.character, ({ save }) => save.write(novice))).toBe(true);
  for (const [identity, progress, death] of [
    [b.character, novice, undefined],
    [a.character, ironGuard, downed],
    [b.character, novice, undefined],
  ] as const) {
    const loaded = await inCharacter(open(), identity, ({ save }) => save.load());
    expect(loaded.status).toBe("loaded");
    if (loaded.status !== "loaded") throw new Error("讀檔失敗");
    expect(saveCharacter(loaded.character, loaded.downed)).toEqual(saveCharacter(progress, death));
  }
});

test("刪除後在原欄重建，舊角色的讀檔、存檔與備份復原不能碰到新角色", async () => {
  const { open, storage, onWrite } = memoryStorage();
  const roster = open();
  const fresh = createCharacter();
  const a = await roster.create(1, "同一名字", fresh);
  const other = await roster.create(2, "保留", { ...fresh, money: 45 });
  if (a.status !== "created" || other.status !== "created") throw new Error("建角失敗");

  let primary = "";
  onWrite((key, value) => {
    if (JSON.parse(value).money === 215) primary = key;
  });
  const { previous, corrupt } = await inCharacter(roster, a.character, ({ save }) => {
    expect(save.write({ ...fresh, money: 215 })).toBe(true);
    onWrite(undefined);
    expect(primary).not.toBe("");
    storage.setItem(primary, "{");
    expect(save.writeNewCharacter?.(fresh)).toBe(false);
    return { previous: save, corrupt: save.load() };
  });
  expect(corrupt).toMatchObject({ status: "recovery", backup: { money: 0 } });
  if (corrupt.status !== "recovery" || !corrupt.backup) throw new Error("備份無法復原");

  expect(await open().delete(a.character)).toEqual({ status: "deleted" });
  expect(open().list()[0]).toEqual({ slot: 1, status: "empty" });
  const b = await open().create(1, "同一名字", { ...fresh, money: 720 });
  if (b.status !== "created") throw new Error("重建失敗");
  expect(b.character.id).not.toBe(a.character.id);
  expect(previous.load()).toEqual({ status: "read-failed" });
  expect(previous.write({ ...fresh, money: 215 })).toBe(false);
  expect(previous.write(corrupt.backup, corrupt.downed)).toBe(false);
  expect(await roster.delete(a.character)).toEqual({ status: "missing" });
  const wrongSlot = { ...a.character, slot: 2 } as const;
  expect(await roster.withCharacter(wrongSlot, () => "unexpected")).toEqual({ status: "missing" });
  expect(await roster.withCharacter(a.character, () => "unexpected")).toEqual({
    status: "missing",
  });
  expect(await roster.delete(wrongSlot)).toEqual({ status: "missing" });
  expect(await inCharacter(open(), b.character, ({ save }) => save.load())).toMatchObject({
    status: "loaded",
    character: { money: 720 },
  });
  expect(await inCharacter(open(), other.character, ({ save }) => save.load())).toMatchObject({
    status: "loaded",
    character: { money: 45 },
  });
});

test.each([
  { scenario: "一般寫入失敗", cleanupInterrupted: false },
  { scenario: "清理中斷", cleanupInterrupted: true },
])("建角發佈失敗（$scenario）後重開可在有限空間重試", async ({ cleanupInterrupted }) => {
  const { open, onRemove, onWrite } = memoryStorage(2);
  const fresh = createCharacter();
  onWrite((_key, value) => {
    if (JSON.parse(value).name === "未完成") throw new Error("名冊寫入失敗");
  });
  if (cleanupInterrupted) {
    onRemove(() => {
      throw new Error("清理中斷");
    });
  }
  expect(await open().create(1, "未完成", fresh)).toEqual({ status: "write-failed" });
  expect(open().list()[0]).toEqual({ slot: 1, status: "empty" });

  onWrite(undefined);
  onRemove(undefined);
  const retried = await open().create(1, "重試", { ...fresh, money: 75 });
  if (retried.status !== "created") throw new Error("重開後仍無法建角");
  expect(await inCharacter(open(), retried.character, ({ save }) => save.load())).toMatchObject({
    status: "loaded",
    character: { money: 75 },
  });
});

test("同一角色重新取得寫入權後，舊會話不能覆寫新的主檔或備份", async () => {
  const { open, onWrite, storage } = memoryStorage();
  const firstTab = open();
  const secondTab = open();
  const fresh = createCharacter();
  const a = await firstTab.create(1, "甲", fresh);
  if (a.status !== "created") throw new Error("建角失敗");

  const stale = await inCharacter(firstTab, a.character, ({ save }) => {
    expect(save.write({ ...fresh, money: 20 })).toBe(true);
    return save;
  });
  let primary = "";
  onWrite((key, raw) => {
    if (JSON.parse(raw).money === 30) primary = key;
  });

  await inCharacter(secondTab, a.character, ({ save }) => {
    expect(save.write({ ...fresh, money: 30 })).toBe(true);
    expect(stale.write({ ...fresh, money: 10 })).toBe(false);
    expect(save.load()).toMatchObject({ status: "loaded", character: { money: 30 } });
  });
  expect(primary).not.toBe("");
  onWrite(undefined);
  storage.setItem(primary, "{");
  expect(await inCharacter(open(), a.character, ({ save }) => save.load())).toMatchObject({
    status: "recovery",
    backup: { money: 20 },
  });
});

test("改名保留角色身分，讀寫角色不影響全域偏好", async () => {
  const { open, storage } = memoryStorage();
  const preferenceStorage = createPlayerPreferences(() => storage);
  expect(preferenceStorage.setVolume(0.5)).toBe(true);
  expect(preferenceStorage.setLocale("zh-TW")).toBe(true);
  const roster = open();
  const a = await roster.create(1, "舊名", createCharacter());
  const b = await roster.create(9, "另一名", createCharacter());
  if (a.status !== "created" || b.status !== "created") throw new Error("建角失敗");

  expect(
    await inCharacter(roster, a.character, ({ save }) => {
      expect(preferenceStorage.loadVolume()).toEqual({ status: "loaded", value: 0.5 });
      expect(preferenceStorage.loadLocale()).toEqual({ status: "loaded", value: "zh-TW" });
      return save.write({ ...createCharacter(), money: 275 });
    }),
  ).toBe(true);
  expect(await open().rename(a.character, "新名")).toEqual({ status: "renamed" });
  expect(open().list()[0]).toEqual({ ...a.character, status: "occupied", name: "新名" });
  expect(await inCharacter(open(), a.character, ({ save }) => save.load())).toMatchObject({
    status: "loaded",
    character: { money: 275 },
  });
  await inCharacter(open(), b.character, ({ save }) => {
    expect(save.load()).toMatchObject({ status: "loaded", character: { money: 0 } });
    const reopened = createPlayerPreferences(() => storage);
    expect(reopened.loadVolume()).toEqual({ status: "loaded", value: 0.5 });
    expect(reopened.loadLocale()).toEqual({ status: "loaded", value: "zh-TW" });
  });
});

test("進度相同的角色仍各自恢復試玩紀錄，刪除後過期紀錄不能占用儲存空間", async () => {
  const { open } = memoryStorage(6);
  const roster = open();
  const character = createCharacter();
  const a = await roster.create(1, "甲", character);
  const b = await roster.create(2, "乙", character);
  if (a.status !== "created" || b.status !== "created") throw new Error("建角失敗");

  const identity = { character, generation: 0 };
  const recordA = { ...createPlaytestRecord(character), playTimeMs: 500 };
  const recordB = { ...createPlaytestRecord(character), playTimeMs: 900 };
  const stale = await inCharacter(roster, a.character, ({ playtest }) => {
    expect(playtest.write({ identity, record: recordA })).toBe(true);
    return playtest;
  });
  expect(
    await inCharacter(roster, b.character, ({ playtest }) =>
      playtest.write({ identity, record: recordB }),
    ),
  ).toBe(true);
  expect(await inCharacter(open(), a.character, ({ playtest }) => playtest.load(identity))).toEqual(
    {
      status: "loaded",
      record: recordA,
    },
  );
  expect(await inCharacter(open(), b.character, ({ playtest }) => playtest.load(identity))).toEqual(
    {
      status: "loaded",
      record: recordB,
    },
  );

  expect(await open().delete(a.character)).toEqual({ status: "deleted" });
  const c = await open().create(1, "丙", character);
  if (c.status !== "created") throw new Error("重建失敗");
  expect(stale.write({ identity, record: recordA })).toBe(false);
  await inCharacter(open(), c.character, ({ playtest }) => {
    expect(playtest.load(identity)).toEqual({ status: "empty" });
    expect(playtest.write({ identity, record: recordB })).toBe(true);
  });
});

test("主檔寫入失敗時重開仍保有倒地進度，重試後可讀取新進度與先前備份", async () => {
  const { open, storage, onWrite } = memoryStorage();
  const fresh = createCharacter();
  const downed = { remainingSp: 1, experienceLoss: { base: 0, job: 0 } };
  const a = await open().create(1, "待復活", { ...fresh, money: 50 }, downed);
  if (a.status !== "created") throw new Error("建角失敗");

  const progress = { ...fresh, money: 95 };
  let primary = "";
  onWrite((key, raw) => {
    if (JSON.parse(raw).money !== 95) return;
    primary = key;
    throw new Error("主檔無法寫入");
  });
  expect(await inCharacter(open(), a.character, ({ save }) => save.write(progress))).toBe(false);
  expect(await inCharacter(open(), a.character, ({ save }) => save.load())).toMatchObject({
    status: "loaded",
    character: { money: 50 },
    downed,
  });

  expect(primary).not.toBe("");
  onWrite(undefined);
  expect(await inCharacter(open(), a.character, ({ save }) => save.write(progress))).toBe(true);
  expect(await inCharacter(open(), a.character, ({ save }) => save.load())).toEqual({
    status: "loaded",
    character: progress,
  });

  storage.setItem(primary, "{");
  expect(await inCharacter(open(), a.character, ({ save }) => save.load())).toMatchObject({
    status: "recovery",
    backup: { money: 50 },
    downed,
  });
});

test("撤銷欄位失敗時角色仍可讀，撤銷成功後重開可接續清理並重用欄位", async () => {
  const { open, onRemove, onWrite } = memoryStorage(2);
  const fresh = createCharacter();
  const a = await open().create(1, "舊角色", fresh);
  if (a.status !== "created") throw new Error("建角失敗");

  onWrite(() => {
    throw new Error("欄位無法寫入");
  });
  expect(await open().delete(a.character)).toEqual({ status: "write-failed" });
  expect(await inCharacter(open(), a.character, ({ save }) => save.load())).toMatchObject({
    status: "loaded",
  });

  onWrite(undefined);
  onRemove(() => {
    throw new Error("資料無法清理");
  });
  expect(await open().delete(a.character)).toEqual({ status: "deleted" });
  expect(open().list()[0]).toEqual({ slot: 1, status: "empty" });
  expect(await open().withCharacter(a.character, () => "unexpected")).toEqual({
    status: "missing",
  });

  onRemove(undefined);
  expect(await open().create(1, "新角色", fresh)).toMatchObject({ status: "created" });
});

test("欄位拒絕異常名稱，後續仍可建立及讀取原角色", async () => {
  const { open } = memoryStorage();
  const roster = open();
  const fresh = createCharacter();
  // 模擬沒有經過 TypeScript 的呼叫端。
  // @ts-expect-error runtime boundary test
  expect(await roster.create(1, null, fresh)).toEqual({ status: "write-failed" });
  const created = await roster.create(1, "原名", fresh);
  if (created.status !== "created") throw new Error("正常名稱無法建立");
  // @ts-expect-error runtime boundary test
  expect(await roster.rename(created.character, null)).toEqual({ status: "write-failed" });
  expect(roster.list()[0]).toEqual({ ...created.character, status: "occupied" });
});

test("一個分頁持有角色寫入權時，同欄的會話與刪除回報忙碌，其他欄仍可進行", async () => {
  const { open } = memoryStorage();
  const firstTab = open();
  const secondTab = open();
  const character = createCharacter();
  const a = await firstTab.create(1, "甲", character);
  if (a.status !== "created") throw new Error("建角失敗");

  let release = () => {};
  const finishing = new Promise<void>((resolve) => {
    release = resolve;
  });
  const holding = firstTab.withCharacter(a.character, async ({ save, playtest }) => {
    const progressed = { ...character, money: 80 };
    const checkpoint = {
      identity: { character: progressed, generation: 0 },
      record: { ...createPlaytestRecord(progressed), playTimeMs: 800 },
    };
    expect(playtest.write(null, checkpoint)).toBe(true);
    expect(save.write(progressed)).toBe(true);
    await finishing;
    expect(playtest.write(checkpoint)).toBe(true);
  });
  try {
    expect(await secondTab.withCharacter(a.character, () => "unexpected")).toEqual({
      status: "busy",
    });
    expect(await secondTab.delete(a.character)).toEqual({ status: "busy" });
    expect(await secondTab.create(1, "乙", character)).toEqual({ status: "busy" });
    expect(await secondTab.rename(a.character, "改名")).toEqual({ status: "busy" });
    expect(await secondTab.create(2, "其他欄", character)).toMatchObject({ status: "created" });
  } finally {
    release();
    await holding;
  }
  expect(
    await secondTab.withCharacter(a.character, ({ save, playtest }) => ({
      saved: save.load(),
      record: playtest.load({ character: { ...character, money: 80 }, generation: 0 }),
    })),
  ).toMatchObject({
    status: "opened",
    value: {
      saved: { status: "loaded", character: { money: 80 } },
      record: { status: "loaded", record: { playTimeMs: 800 } },
    },
  });
});

test("會話拋錯會釋放欄位，舊回呼不能再讀寫", async () => {
  const { open } = memoryStorage();
  const roster = open();
  const character = createCharacter();
  const a = await roster.create(1, "甲", character);
  if (a.status !== "created") throw new Error("建角失敗");

  const failure = new Error("會話中斷");
  let escaped: CharacterAccess | undefined;
  await expect(
    roster.withCharacter(a.character, async (access) => {
      escaped = access;
      throw failure;
    }),
  ).rejects.toBe(failure);
  if (!escaped) throw new Error("未開啟會話");
  expect(escaped.save.write({ ...character, money: 15 })).toBe(false);
  expect(escaped.save.load()).toEqual({ status: "read-failed" });
  expect(await inCharacter(open(), a.character, ({ save }) => save.load())).toMatchObject({
    status: "loaded",
    character: { money: 0 },
  });
});
