import { afterEach, expect, test, vi } from "vitest";
import {
  characterAttackIntervalMs,
  createCharacter,
  remainingSkillPoints,
} from "../domain/character";
import { advanceHunt, createHunt, type GroundDrop, type HuntState } from "../domain/hunt";
import { emptyEquipped } from "../domain/inventory";
import {
  beeStinger,
  grassRatCard,
  leatherArmorS1,
  mineBladeS1,
  ore,
  ratTail,
  redPotion,
  tidePriestCard,
} from "../domain/items";
import { grassRat, meadow, thornBee } from "../domain/meadow";
import { abandonedMine } from "../domain/mine";
import { type CharacterSaveV4, restoreCharacter, saveCharacter } from "../domain/save-format";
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
import { townDetails } from "./town-details";

afterEach(() => vi.useRealTimers());

test("只能在城鎮保存後換角，失敗時保留進度供繼續遊玩或重試", () => {
  vi.useFakeTimers();
  const storage = memoryStorage();
  let blocked = true;
  const saves = createCharacterSave(() => ({
    ...storage,
    setItem(key, value) {
      if (blocked) throw new Error("storage is full");
      storage.setItem(key, value);
    },
  }));
  const session = new GameSession(saves);
  const depart = () => session.dispatch({ type: "depart", groundId: meadow.id });
  const returnToTown = () => session.dispatch({ type: "return-to-town" });

  depart();
  killRat(session);
  expect(session.saveForCharacterSelection()).toBe("unavailable");
  returnToTown();
  expect(session.saveForCharacterSelection()).toBe("save-failed");
  expect(session.getSnapshot()).toMatchObject({ map: "town", character: { baseExperience: 5 } });

  depart();
  killRat(session);
  returnToTown();
  blocked = false;
  expect(session.saveForCharacterSelection()).toBe("saved");
  expect(new GameSession(saves).getSnapshot().character.baseExperience).toBe(10);
});

test("進度已保存時換角，保留不同的舊備份", () => {
  const { appearance: _appearance, ...legacy } = saveCharacter(createCharacter());
  const current = JSON.stringify({ ...legacy, baseExperience: 5 });
  const older = JSON.stringify(legacy);
  const storage = memoryStorage({ [primary]: current, [backup]: older });
  const session = new GameSession(createCharacterSave(() => storage));

  expect(session.saveForCharacterSelection()).toBe("saved");
  expect(storage.getItem(primary)).toBe(current);
  expect(storage.getItem(backup)).toBe(older);
});

test("已結束的角色連線取消批次儲存，也不再接收遊戲操作", () => {
  vi.useFakeTimers();
  const storage = memoryStorage();
  const session = new GameSession(createCharacterSave(() => storage));
  session.dispatch({ type: "depart", groundId: meadow.id });
  killRat(session);

  session.dispose();
  session.dispatch({ type: "return-to-town" });
  vi.advanceTimersByTime(2000);

  expect(session.getSnapshot().map).toBe(meadow.id);
  expect(storage.getItem(primary)).toBeNull();
});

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
    appearance: "male",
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
  expect(JSON.parse(storage.getItem(primary) ?? "null")).toEqual({ ...save, appearance: "male" });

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
    appearance: "male",
    jobLevel: 4,
    skills: { ...progression.skills, basic: 1 },
  });
  const { jobLevel, skills } = new GameSession(saves).getSnapshot().character;
  expect(remainingSkillPoints(jobLevel, skills)).toBe(2);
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

test.each([ironGuardSave, activeTrialSave])("v4 保存 $job 的職業、任務、存點與快捷列", (save) => {
  const storage = memoryStorage();
  const saves = createCharacterSave(() => storage);
  expect(saves.write(restoreCharacter(save))).toBe(true);
  expect(JSON.parse(storage.getItem(primary) ?? "null")).toEqual({ ...save, appearance: "male" });
  const { schemaVersion: _, ...progress } = save;
  expect(new GameSession(saves).getSnapshot()).toMatchObject({
    map: "town",
    loadProblem: null,
    character: progress,
  });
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
