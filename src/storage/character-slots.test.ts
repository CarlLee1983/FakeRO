import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { straightSword } from "../domain/items";
import { createPlaytestRecord } from "../domain/playtest";
import { saveCharacter } from "../domain/save-format";
import { createCharacterSave } from "./character-save";
import {
  type CharacterAccess,
  type CharacterIdentity,
  createCharacterSlots,
} from "./character-slots";
import { createPlayerPreferences } from "./player-preferences";
import { createPlaytestStorage } from "./playtest-record";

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

test("將轉職且倒地的舊角色遷入第一欄，保留原進度與備份", async () => {
  const { open, storage } = memoryStorage();
  const legacy = createCharacterSave(() => storage);
  const legacyPlaytest = createPlaytestStorage(() => storage);
  const original = createCharacter();
  const ironGuard = {
    ...original,
    job: "iron-guard",
    baseLevel: 12,
    jobLevel: 5,
    skills: { ...original.skills, basic: 9, firstAid: true },
    quests: { firstAid: { status: "completed" }, ironGuardTrial: { status: "completed" } },
    money: 777,
    inventory: {
      ...original.inventory,
      equipment: original.inventory.equipment.map((item) =>
        item.id === original.equipped.weapon
          ? { ...item, kindId: straightSword.id, refine: 2 as const }
          : item,
      ),
    },
  } as const;
  const downed = { remainingSp: 4, experienceLoss: { base: 36, job: 2 } };
  expect(legacy.writeNewCharacter?.(original)).toBe(true);
  expect(legacy.write(ironGuard, downed)).toBe(true);
  const { appearance: _appearance, ...oldSave } = saveCharacter(ironGuard, downed);
  storage.setItem("fakero:save", JSON.stringify(oldSave));
  const record = { ...createPlaytestRecord(ironGuard), playTimeMs: 850 };
  expect(legacyPlaytest.write({ identity: { generation: 1, character: ironGuard }, record })).toBe(
    true,
  );

  const roster = open();
  expect(roster.inspectLegacySave()).toMatchObject({ status: "loaded", downed });
  expect(roster.list()[0]).toEqual({ slot: 1, status: "empty" });
  const result = await roster.migrateLegacy("老獵人", "primary");
  if (result.status !== "migrated") throw new Error("遷移失敗");
  expect(result.character).toMatchObject({ slot: 1, name: "老獵人" });
  const loaded = await inCharacter(open(), result.character, ({ save }) => save.load());
  if (loaded.status !== "loaded") throw new Error("讀檔失敗");
  expect(loaded.character.appearance).toBe("male");
  expect(saveCharacter(loaded.character, loaded.downed)).toEqual(saveCharacter(ironGuard, downed));
  expect(
    await inCharacter(open(), result.character, ({ save, playtest }) =>
      playtest.load({ generation: save.generation?.() ?? -1, character: loaded.character }),
    ),
  ).toEqual({ status: "loaded", record });
  expect(storage.getItem("fakero:save")).toBe(JSON.stringify(oldSave));
  storage.setItem(`fakero:slot:1:${result.character.id}:fakero:save`, "{");
  const recovery = await inCharacter(open(), result.character, ({ save }) => save.load());
  expect(recovery).toMatchObject({ status: "recovery", backup: original });
});

test("舊主檔損壞時，備份須經確認才可遷移並可在之後補名", async () => {
  const { open, storage } = memoryStorage();
  const legacy = createCharacterSave(() => storage);
  const backup = { ...createCharacter(), money: 185 };
  const downed = { remainingSp: 2, experienceLoss: { base: 0, job: 0 } };
  expect(legacy.write(backup, downed)).toBe(true);
  expect(legacy.write({ ...backup, money: 198 })).toBe(true);
  storage.setItem("fakero:save", "{");

  const roster = open();
  expect(roster.inspectLegacySave()).toEqual({ status: "recovery", backup, downed });
  expect(await roster.migrateLegacy("", "primary")).toEqual({ status: "changed" });
  expect(await roster.discardLegacy()).toEqual({ status: "changed" });
  expect(roster.list()[0]).toEqual({ slot: 1, status: "empty" });
  expect(legacy.load()).toEqual({ status: "recovery", backup, downed });

  const result = await roster.migrateLegacy("", "backup");
  if (result.status !== "migrated") throw new Error("遷移失敗");
  expect(result.character.name).toBe("");
  expect(await inCharacter(open(), result.character, ({ save }) => save.load())).toEqual({
    status: "loaded",
    character: backup,
    downed,
  });
  expect(await roster.rename(result.character, "補上名字")).toEqual({ status: "renamed" });
  expect(open().list()[0]).toMatchObject({ name: "補上名字", status: "occupied" });
});

test("主檔損壞但備份可用時，另行確認後仍可選擇開新角色", async () => {
  const { open, storage, onWrite } = memoryStorage();
  const legacy = createCharacterSave(() => storage);
  expect(legacy.write(createCharacter())).toBe(true);
  expect(legacy.write({ ...createCharacter(), money: 84 })).toBe(true);
  storage.setItem("fakero:save", "{");

  expect(await open().discardLegacy()).toEqual({ status: "changed" });
  expect(open().inspectLegacySave()).toMatchObject({ status: "recovery" });
  const staged = await open().discardLegacy({ confirmUsableBackup: true });
  if (staged.status !== "discard-staged") throw new Error("無法準備替換");
  expect(open().inspectLegacySave()).toMatchObject({
    status: "recovery",
    backup: createCharacter(),
  });
  expect(await open().create(1, "新角", createCharacter())).toEqual({ status: "legacy-pending" });
  onWrite((_key, raw) => {
    if (JSON.parse(raw).name === "新角") throw new Error("名冊無法寫入");
  });
  expect(await open().create(1, "新角", createCharacter(), undefined, staged.replacement)).toEqual({
    status: "write-failed",
  });
  expect(legacy.load()).toMatchObject({ status: "recovery", backup: createCharacter() });
  onWrite(undefined);
  expect(
    await open().create(1, "新角", createCharacter(), undefined, staged.replacement),
  ).toMatchObject({ status: "created" });
  expect(open().inspectLegacySave()).toEqual({ status: "empty" });
  expect(legacy.load()).toMatchObject({ status: "recovery", backup: createCharacter() });
  expect(open().list()[0]).toMatchObject({ slot: 1, status: "occupied", name: "新角" });
});

test("另一分頁更新舊檔後，先前確認的替換不能移除更新後的進度", async () => {
  const { open, storage } = memoryStorage();
  storage.setItem("fakero:save", "{");
  const staged = await open().discardLegacy();
  if (staged.status !== "discard-staged") throw new Error("無法準備替換");
  const legacy = createCharacterSave(() => storage);
  expect(legacy.write({ ...createCharacter(), money: 219 })).toBe(true);
  expect(await open().create(1, "新角", createCharacter(), undefined, staged.replacement)).toEqual({
    status: "legacy-pending",
  });
  expect(legacy.load()).toMatchObject({ status: "loaded", character: { money: 219 } });
  expect(open().list()[0]).toEqual({ slot: 1, status: "empty" });
});

test("遷移在公布欄位前中斷可以重開重試，遷移與刪除完成後都不會重複匯入", async () => {
  const { open, storage, onWrite, onRemove } = memoryStorage();
  const legacy = createCharacterSave(() => storage);
  const original = { ...createCharacter(), money: 274 };
  const other = await open().create(2, "其他角色", { ...createCharacter(), money: 48 });
  if (other.status !== "created") throw new Error("建角失敗");
  expect(legacy.write(original)).toBe(true);
  onWrite((key, value) => {
    if (key === "fakero:slot:1" && JSON.parse(value).status === "occupied") {
      throw new Error("公布前中斷");
    }
  });
  onRemove(() => {
    throw new Error("中斷後無法清理");
  });

  expect(await open().migrateLegacy("老獵人", "primary")).toEqual({ status: "write-failed" });
  expect(open().list()[0]).toEqual({ slot: 1, status: "empty" });
  expect(open().inspectLegacySave()).toEqual({ status: "loaded", character: original });
  onWrite(undefined);
  onRemove(undefined);

  const migrated = await open().migrateLegacy("老獵人", "primary");
  if (migrated.status !== "migrated") throw new Error("遷移失敗");
  expect(open().inspectLegacySave()).toEqual({ status: "empty" });
  expect(await open().migrateLegacy("重試", "primary")).toEqual({ status: "changed" });
  expect(
    open()
      .list()
      .filter(({ status }) => status === "occupied"),
  ).toEqual([
    { ...migrated.character, status: "occupied" },
    { ...other.character, status: "occupied" },
  ]);
  expect(await inCharacter(open(), other.character, ({ save }) => save.load())).toMatchObject({
    status: "loaded",
    character: { money: 48 },
  });
  expect(await open().rename(migrated.character, "改名後")).toEqual({ status: "renamed" });
  expect(await open().delete(migrated.character)).toEqual({ status: "deleted" });
  const replacement = await open().create(1, "接手", createCharacter());
  if (replacement.status !== "created") throw new Error("建角失敗");
  expect(await open().delete(replacement.character)).toEqual({ status: "deleted" });
  expect(open().inspectLegacySave()).toEqual({ status: "empty" });
  expect(await open().migrateLegacy("重試", "primary")).toEqual({ status: "changed" });
});

test("替舊角色補名時沿用其他角色的命名限制，仍可略過", async () => {
  const { open, storage } = memoryStorage();
  const legacy = createCharacterSave(() => storage);
  expect(legacy.write(createCharacter())).toBe(true);
  expect(await open().create(2, "Guard", createCharacter())).toMatchObject({ status: "created" });
  expect(await open().migrateLegacy("guARD", "primary")).toEqual({ status: "duplicate-name" });
  expect(await open().migrateLegacy("!", "primary")).toEqual({ status: "invalid-name" });
  expect(await open().migrateLegacy("", "primary")).toMatchObject({
    status: "migrated",
    character: { name: "" },
  });
});

test("已使用冒險者時不能以同名略過，未命名角色也保留此顯示名稱", async () => {
  const { open, storage } = memoryStorage();
  const legacy = createCharacterSave(() => storage);
  expect(legacy.write(createCharacter())).toBe(true);
  const other = await open().create(2, "冒險者", createCharacter());
  if (other.status !== "created") throw new Error("建角失敗");
  expect(await open().migrateLegacy("", "primary")).toEqual({ status: "duplicate-name" });
  expect(await open().rename(other.character, "另一人")).toEqual({ status: "renamed" });
  expect(await open().migrateLegacy("", "primary")).toMatchObject({ status: "migrated" });
  expect(await open().rename(other.character, "冒險者")).toEqual({ status: "duplicate-name" });
});

test("舊檔等待處理時第一欄無法建角，遷移後舊分頁寫入的資料不會被清掉", async () => {
  const { open, storage } = memoryStorage();
  const legacy = createCharacterSave(() => storage);
  expect(legacy.write({ ...createCharacter(), money: 293 })).toBe(true);
  expect(await open().create(1, "新角", createCharacter())).toEqual({ status: "legacy-pending" });
  const migrated = await open().migrateLegacy("舊角色", "primary");
  if (migrated.status !== "migrated") throw new Error("遷移失敗");

  expect(legacy.write({ ...createCharacter(), money: 418 })).toBe(true);
  expect(await inCharacter(open(), migrated.character, ({ save }) => save.load())).toMatchObject({
    status: "loaded",
    character: { money: 293 },
  });
  expect(await open().delete(migrated.character)).toEqual({ status: "deleted" });
  expect(legacy.load()).toMatchObject({ status: "loaded", character: { money: 418 } });
  expect(open().inspectLegacySave()).toEqual({ status: "empty" });
});

test("已建立的角色失去主檔及備份時需要復原", async () => {
  const { open, storage } = memoryStorage();
  const roster = open();
  const created = await roster.create(2, "新角", createCharacter());
  if (created.status !== "created") throw new Error("建角失敗");
  storage.removeItem(`fakero:slot:2:${created.character.id}:fakero:save`);
  const recovery = { status: "recovery", backup: null };
  expect(roster.preview(created.character)).toEqual(recovery);
  expect(await inCharacter(roster, created.character, ({ save }) => save.load())).toEqual(recovery);
});

test("永久刪除清除已遷移角色的全部欄位資料，保留舊版封存且不再匯入", async () => {
  const { open, storage, onRemove } = memoryStorage();
  const legacy = createCharacterSave(() => storage);
  const oldCharacter = { ...createCharacter(), money: 274 };
  expect(legacy.writeNewCharacter?.(createCharacter())).toBe(true);
  expect(legacy.write(oldCharacter)).toBe(true);
  expect(
    createPlaytestStorage(() => storage).write({
      identity: { generation: 1, character: oldCharacter },
      record: createPlaytestRecord(oldCharacter),
    }),
  ).toBe(true);
  const result = await open().migrateLegacy("舊角色", "primary");
  if (result.status !== "migrated") throw new Error("遷移失敗");
  const oldKeys = [
    "fakero:save",
    "fakero:save-backup",
    "fakero:character-generation",
    "fakero:playtest",
  ];
  const archive = oldKeys.map((key) => storage.getItem(key));
  const scopedKeys = oldKeys.map((key) => `fakero:slot:1:${result.character.id}:${key}`);
  expect(scopedKeys.map((key) => storage.getItem(key))).toEqual(archive);
  let removed = 0;
  onRemove(() => {
    removed += 1;
    if (removed === 2) throw new Error("瀏覽器拒絕刪除");
  });
  expect(await open().delete(result.character)).toEqual({ status: "cleanup-pending" });
  expect(open().list()[0]).toEqual({ ...result.character, status: "delete-pending" });
  expect(oldKeys.map((key) => storage.getItem(key))).toEqual(archive);
  onRemove(undefined);
  expect(await open().delete(result.character)).toEqual({ status: "deleted" });
  expect(scopedKeys.map((key) => storage.getItem(key))).toEqual([null, null, null, null]);
  expect(oldKeys.map((key) => storage.getItem(key))).toEqual(archive);
  expect(open().inspectLegacySave()).toEqual({ status: "empty" });
  expect(await open().migrateLegacy("重試", "primary")).toEqual({ status: "changed" });
});

test("前一版的遷移名冊仍可進入角色與刪除欄位，舊版存檔保留", async () => {
  const { open, storage } = memoryStorage();
  const legacy = createCharacterSave(() => storage);
  const original = { ...createCharacter(), money: 26 };
  expect(legacy.write(original)).toBe(true);
  const migrated = await open().migrateLegacy("舊角色", "primary");
  if (migrated.status !== "migrated") throw new Error("遷移失敗");
  const { slot, id, name } = migrated.character;
  const previousRecord = {
    id,
    name,
    legacyHandled: true,
    legacyArchive: ["fingerprint", null, null, null],
  };
  storage.setItem("fakero:slot:1", JSON.stringify({ ...previousRecord, status: "occupied" }));
  expect(await inCharacter(open(), migrated.character, ({ save }) => save.load())).toEqual({
    status: "loaded",
    character: original,
  });
  storage.setItem("fakero:slot:1", JSON.stringify({ ...previousRecord, status: "deleting" }));
  expect(await open().delete(migrated.character)).toEqual({ status: "deleted" });
  expect(storage.getItem(`fakero:slot:${slot}:${id}:fakero:save`)).toBeNull();
  expect(legacy.load()).toEqual({ status: "loaded", character: original });
});

test.each([
  ["不支援的舊存檔", '{"schemaVersion":3}', { status: "legacy-save" }],
  ["損壞且無備份的舊存檔", "{", { status: "recovery", backup: null }],
])("%s沿用復原判定，玩家確認開新角色後才結束遷移", async (_label, raw, problem) => {
  const { open, storage } = memoryStorage();
  storage.setItem("fakero:save", raw);
  expect(open().inspectLegacySave()).toEqual(problem);
  expect(await open().migrateLegacy("舊角色", "primary")).toEqual({ status: "changed" });
  expect(storage.getItem("fakero:save")).toBe(raw);
  const staged = await open().discardLegacy();
  if (staged.status !== "discard-staged") throw new Error("無法準備替換");
  expect(open().inspectLegacySave()).toEqual(problem);
  expect(
    await open().create(1, "新角", createCharacter(), undefined, staged.replacement),
  ).toMatchObject({ status: "created" });
  expect(open().inspectLegacySave()).toEqual({ status: "empty" });
  expect(open().list()[0]).toMatchObject({ slot: 1, status: "occupied", name: "新角" });
});

test("瀏覽器暫時拒絕讀取時可重試，仍可找到舊角色", () => {
  const { storage } = memoryStorage();
  const legacy = createCharacterSave(() => storage);
  expect(legacy.write(createCharacter())).toBe(true);
  let canRead = false;
  const roster = createCharacterSlots(() => {
    if (!canRead) throw new Error("無法讀取");
    return storage;
  });
  expect(roster.inspectLegacySave()).toEqual({ status: "read-failed" });
  canRead = true;
  expect(roster.inspectLegacySave()).toMatchObject({ status: "loaded" });
});

test("第一欄名冊損壞時，其他角色仍可使用而舊存檔保留", async () => {
  const { open, storage } = memoryStorage();
  const entry = await open().create(2, "其他角色", createCharacter());
  if (entry.status !== "created") throw new Error("建角失敗");
  storage.setItem("fakero:slot:1", "{");
  const legacy = createCharacterSave(() => storage);
  expect(legacy.write(createCharacter())).toBe(true);
  expect(open().inspectLegacySave()).toEqual({ status: "empty" });
  expect(legacy.load()).toMatchObject({ status: "loaded" });
  expect(open().list()[0]).toEqual({ slot: 1, status: "read-failed" });
  expect(await inCharacter(open(), entry.character, ({ save }) => save.load())).toMatchObject({
    status: "loaded",
  });
});

test("第九欄名冊損壞時仍可在健康欄位建角與改名", async () => {
  const { open, storage } = memoryStorage();
  storage.setItem("fakero:slot:9", "{");
  const created = await open().create(1, "首位", createCharacter());
  if (created.status !== "created") throw new Error("建角失敗");
  expect(await open().rename(created.character, "改名")).toEqual({ status: "renamed" });
  expect(await open().create(9, "第九位", createCharacter())).toEqual({ status: "write-failed" });
  expect(open().list()[8]).toEqual({ status: "read-failed", slot: 9 });
});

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

test("主檔更新與備份回寫都失敗時，仍保有不同於主檔的舊備份", async () => {
  const { open, storage, onWrite } = memoryStorage();
  const fresh = createCharacter();
  const created = await open().create(1, "有備份", { ...fresh, money: 50 });
  if (created.status !== "created") throw new Error("建角失敗");
  const primary = `fakero:slot:1:${created.character.id}:fakero:save`;
  expect(
    await inCharacter(open(), created.character, ({ save }) => save.write({ ...fresh, money: 95 })),
  ).toBe(true);
  let primaryFailed = false;
  onWrite((key) => {
    if (primaryFailed) throw new Error("備份無法回寫");
    if (key === primary) {
      primaryFailed = true;
      throw new Error("主檔無法寫入");
    }
  });
  expect(
    await inCharacter(open(), created.character, ({ save }) =>
      save.write({ ...fresh, money: 100 }),
    ),
  ).toBe(false);
  expect(open().preview(created.character)).toMatchObject({
    status: "loaded",
    character: { money: 95 },
  });
  onWrite(undefined);
  storage.setItem(primary, "{");
  expect(open().preview(created.character)).toMatchObject({
    status: "recovery",
    backup: { money: 50 },
  });
});

test("主檔已更新但備份輪替尚未收尾時，重開可接續存檔與復原", async () => {
  const { open, storage, onWrite } = memoryStorage();
  const fresh = createCharacter();
  const created = await open().create(1, "有備份", { ...fresh, money: 50 });
  if (created.status !== "created") throw new Error("建角失敗");
  const primary = `fakero:slot:1:${created.character.id}:fakero:save`;
  const backup = `${primary}-backup`;
  const writeMoney = (money: number) =>
    inCharacter(open(), created.character, ({ save }) => save.write({ ...fresh, money }));
  expect(await writeMoney(95)).toBe(true);
  let backupWrites = 0;
  onWrite((key) => {
    if (key === backup && ++backupWrites === 2) throw new Error("無法完成備份輪替");
  });
  expect(await writeMoney(100)).toBe(true);
  expect(open().preview(created.character)).toMatchObject({
    status: "loaded",
    character: { money: 100 },
  });

  onWrite((key) => {
    if (key === primary) throw new Error("主檔無法寫入");
  });
  expect(await writeMoney(105)).toBe(false);
  onWrite(undefined);
  storage.setItem(primary, "{");
  expect(open().preview(created.character)).toMatchObject({
    status: "recovery",
    backup: { money: 95 },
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
  expect(await open().delete(a.character)).toEqual({ status: "cleanup-pending" });
  expect(open().list()[0]).toEqual({ ...a.character, status: "delete-pending" });
  expect(await open().create(1, "新角色", fresh)).toEqual({ status: "cleanup-pending" });
  expect(await open().withCharacter(a.character, () => "unexpected")).toEqual({
    status: "missing",
  });

  onRemove(undefined);
  expect(await open().delete(a.character)).toEqual({ status: "deleted" });
  expect(await open().create(1, "新角色", fresh)).toMatchObject({ status: "created" });
});

test("建角與改名保存去除頭尾空白的有效名稱", async () => {
  const { open } = memoryStorage();
  const roster = open();
  const created = await roster.create(1, " \t𠮷Alice123456\n", createCharacter());
  expect(created).toMatchObject({ status: "created", character: { name: "𠮷Alice123456" } });
  if (created.status !== "created") throw new Error("建角失敗");

  expect(await roster.rename(created.character, "  鐵衛B2  ")).toEqual({ status: "renamed" });
  expect(open().list()[0]).toEqual({ ...created.character, status: "occupied", name: "鐵衛B2" });
});

test.each(["  ", "𠮷Alice1234567", "A B", "Alice!", "Alice😊", "Ａlice", "かな"])(
  "建角與改名拒絕無效名稱 %j",
  async (name) => {
    const { open } = memoryStorage();
    const roster = open();
    const fresh = createCharacter();
    expect(await roster.create(1, name, fresh)).toEqual({ status: "invalid-name" });
    const created = await roster.create(1, "原名", fresh);
    if (created.status !== "created") throw new Error("建角失敗");

    expect(await roster.rename(created.character, name)).toEqual({ status: "invalid-name" });
    expect(open().list()[0]).toEqual({ ...created.character, status: "occupied" });
  },
);

test("跨分頁建角與改名同時取名時，只有一名角色能取得該名稱", async () => {
  const { open, onWrite } = memoryStorage();
  const firstTab = open();
  const secondTab = open();
  const fresh = createCharacter();
  const other = await secondTab.create(2, "乙", fresh);
  if (other.status !== "created") throw new Error("建角失敗");

  let competingRename: ReturnType<typeof secondTab.rename> | undefined;
  onWrite((_key, raw) => {
    if (JSON.parse(raw).name !== "Alice") return;
    onWrite(undefined);
    competingRename = secondTab.rename(other.character, "ALICE");
  });
  const created = await firstTab.create(1, "Alice", fresh);
  if (created.status !== "created" || !competingRename) throw new Error("未觸發同時取名");

  expect(["busy", "duplicate-name"]).toContain((await competingRename).status);
  expect(await secondTab.rename(other.character, "ALICE")).toEqual({ status: "duplicate-name" });
  expect(await secondTab.create(3, " alice ", fresh)).toEqual({ status: "duplicate-name" });
  expect(await secondTab.rename(created.character, " aLiCe ")).toEqual({ status: "renamed" });
  expect(open().list().slice(0, 3)).toEqual([
    { ...created.character, status: "occupied", name: "aLiCe" },
    { ...other.character, status: "occupied" },
    { slot: 3, status: "empty" },
  ]);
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
