import { expect, type Locator, type Page } from "@playwright/test";
import { changeEquipment, createCharacter } from "../../src/domain/character";
import { leatherCap, thickBackGreatsword, woodenShield } from "../../src/domain/items";
import { meadow } from "../../src/domain/meadow";
import { saveCharacter } from "../../src/domain/save-format";
import { test } from "./gameplay-test";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { moveBesideRat, pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { installCharacterSave, starterSave } from "./saved-character";

test.use({ locale: "zh-TW", viewport: { width: 960, height: 540 } });

async function departForMeadow(page: Page) {
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
}

async function enterMeadow(page: Page, query = "e2e") {
  await pauseHuntClock(page);
  await page.goto(`./?${query}`);
  await page.clock.runFor(100);
  await departForMeadow(page);
}

function weaponLayer(layers: { part: string; flipX: boolean }[]) {
  return layers.find((layer) => layer.part === "weapon");
}

async function changeBagEquipment(bag: Locator, item: string, action: "穿戴" | "卸下") {
  const selected = action === "穿戴" ? item : `${item} 穿戴中`;
  await bag.getByRole("button", { name: selected, exact: true }).click();
  await bag.getByRole("button", { name: `${action} ${item}`, exact: true }).click();
}

async function installIronGuardSave(page: Page) {
  await installCharacterSave(page, {
    ...starterSave,
    baseLevel: 5,
    job: "iron-guard",
    skills: { ...starterSave.skills, basic: 9 },
    quests: { ...starterSave.quests, ironGuardTrial: { status: "completed" } },
    inventory: {
      ...starterSave.inventory,
      equipment: [
        ...starterSave.inventory.equipment,
        { id: 3, kindId: thickBackGreatsword.id, refine: 0, sockets: [] },
      ],
    },
    nextEquipmentId: 4,
  });
}

test("在獵場換穿雙手劍與短劍會切換武器外觀，卸下則隱藏武器層", async ({ page }) => {
  await installIronGuardSave(page);
  await enterMeadow(page);
  const { player: starting } = await readHuntProbe(page);
  expect(starting.appearances).toEqual({ weapon: "dagger", head: null, shield: null });
  expect(weaponLayer(starting.layers)).toMatchObject({ texture: "dagger" });

  const bag = page.getByRole("dialog", { name: "背包", exact: true });
  for (const { item, appearance } of [
    { item: "+0 厚背大劍 #3", appearance: "two-hand-sword" },
    { item: "+0 舊刀 #1", appearance: "dagger" },
  ]) {
    await page.keyboard.press("Alt+KeyE");
    await changeBagEquipment(bag, item, "穿戴");
    await page.keyboard.press("Alt+KeyE");
    await page.clock.runFor(100);
    const { player } = await readHuntProbe(page);
    expect(player.appearances.weapon).toBe(appearance);
    expect(weaponLayer(player.layers)).toMatchObject({ texture: appearance });
  }

  await page.keyboard.press("Alt+KeyE");
  await changeBagEquipment(bag, "+0 舊刀 #1", "卸下");
  await page.keyboard.press("Alt+KeyE");
  await page.clock.runFor(100);
  const { player: unarmed } = await readHuntProbe(page);
  expect(unarmed.appearances.weapon).toBeNull();
  expect(weaponLayer(unarmed.layers)).toBeUndefined();

  await page.getByRole("button", { name: "返回城鎮" }).click();
  await page.clock.runFor(100);
  await departForMeadow(page);
  const { player: reentered } = await readHuntProbe(page);
  expect(reentered.appearances.weapon).toBeNull();
  expect(weaponLayer(reentered.layers)).toBeUndefined();
});

test("鐵衛普攻顯示連續的全身動作，換穿武器後使用對應的動作", async ({ page }) => {
  await installIronGuardSave(page);
  await page.addInitScript(() => {
    let seed = 1;
    Math.random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return (seed >>> 0) / 2 ** 32;
    };
  });
  await enterMeadow(page, "e2e&seed=1");

  const bag = page.getByRole("dialog", { name: "背包", exact: true });
  await page.keyboard.press("Alt+KeyE");
  await changeBagEquipment(bag, "+0 厚背大劍 #3", "穿戴");
  await page.keyboard.press("Alt+KeyE");
  const targetPoint = await moveBesideRat(page);
  let frame = await readHuntProbe(page);
  const target = frame.monsters.find(
    ({ canvas }) => canvas.x === targetPoint.x && canvas.y === targetPoint.y,
  );
  if (!target) throw new Error("找不到要攻擊的草鼠");
  await clickCanvas(page, targetPoint);

  for (let tick = 0; tick < 40 && frame.player.animation.key !== "attack"; tick += 1) {
    await page.clock.runFor(16);
    frame = await readHuntProbe(page);
  }
  expect(frame.player.animation).toEqual({ key: "attack", frame: 0 });
  expect(frame.player.facing).toBe("east");
  expect(frame.player.appearances.weapon).toBe("two-hand-sword");
  const greatswordCels = new Set<string>();
  for (let tick = 0; tick < 16 && frame.player.animation.key === "attack"; tick += 1) {
    expect(frame.player.layers).toEqual([
      expect.objectContaining({
        part: "body",
        texture: "armed-melee",
        frame: expect.stringMatching(/^6\//),
      }),
    ]);
    const body = frame.player.layers[0];
    if (body) greatswordCels.add(body.frame);
    if (frame.damageNumbers.some((number) => number.target === target.id)) break;
    await page.clock.runFor(16);
    frame = await readHuntProbe(page);
  }
  expect(frame.damageNumbers).toContainEqual(
    expect.objectContaining({ target: target.id, value: expect.any(Number) }),
  );
  expect(frame.player.animation).toEqual({ key: "attack", frame: 1 });
  expect(frame.player.layers[0]?.frame).toBe("6/5");
  expect(greatswordCels.size).toBeGreaterThanOrEqual(3);

  await page.keyboard.press("Alt+KeyE");
  await changeBagEquipment(bag, "+0 舊刀 #1", "穿戴");
  await page.keyboard.press("Alt+KeyE");
  await page.clock.runFor(16);
  const { player: swapped } = await readHuntProbe(page);
  expect(swapped.animation.key).toBe("attack");
  expect(swapped.appearances.weapon).toBe("dagger");
  expect(swapped.layers).toEqual([
    expect.objectContaining({
      part: "body",
      texture: "armed-melee",
      frame: expect.stringMatching(/^4\//),
    }),
  ]);

  await page.clock.runFor(250);
  const { player: standing } = await readHuntProbe(page);
  expect(standing.animation.key).toBe("idle");
  expect(standing.layers).toEqual([
    expect.objectContaining({ part: "body", texture: "iron-guard" }),
    expect.objectContaining({ part: "weapon", texture: "dagger" }),
  ]);
});

test("皮帽坐下仍顯示，木盾起身才恢復，卸下後兩個圖層都消失", async ({ page }) => {
  await installCharacterSave(page, {
    ...starterSave,
    baseLevel: 5,
    jobLevel: 4,
    skills: { ...starterSave.skills, basic: 3 },
    inventory: {
      ...starterSave.inventory,
      equipment: [
        ...starterSave.inventory.equipment,
        { id: 3, kindId: leatherCap.id, refine: 0, sockets: [] },
        { id: 4, kindId: woodenShield.id, refine: 0, sockets: [] },
      ],
    },
    nextEquipmentId: 5,
  });
  await pauseHuntClock(page);
  await page.goto("./?e2e");
  await page.clock.runFor(100);
  const bag = page.getByRole("dialog", { name: "背包", exact: true });
  const cap = "+0 皮帽 #3";
  const shield = "+0 木盾 #4";
  await page.getByRole("button", { name: "背包", exact: true }).click();
  await changeBagEquipment(bag, cap, "穿戴");
  await changeBagEquipment(bag, shield, "穿戴");
  await bag.getByRole("button", { name: "關閉背包視窗" }).click();
  await departForMeadow(page);

  const headLayer = expect.objectContaining({ part: "head", texture: "leather-cap" });
  const shieldLayer = expect.objectContaining({ part: "shield", texture: "wooden-shield" });
  const { player: standing } = await readHuntProbe(page);
  expect(standing.appearances).toMatchObject({ head: "leather-cap", shield: "wooden-shield" });
  expect(standing.layers).toEqual(expect.arrayContaining([headLayer, shieldLayer]));

  await page.keyboard.press("Insert");
  await page.clock.runFor(50);
  const { player: seated } = await readHuntProbe(page);
  expect(seated.animation.key).toBe("sit");
  expect(seated.appearances).toEqual(standing.appearances);
  expect(seated.layers).toContainEqual(headLayer);
  expect(seated.layers.map(({ part }) => part)).not.toContain("shield");

  await page.keyboard.press("Insert");
  await page.clock.runFor(50);
  const { player: upright } = await readHuntProbe(page);
  expect(upright.animation.key).toBe("idle");
  expect(upright.layers).toContainEqual(shieldLayer);

  await page.keyboard.press("Alt+KeyE");
  await changeBagEquipment(bag, cap, "卸下");
  await page.clock.runFor(100);
  const { player: shieldOnly } = await readHuntProbe(page);
  expect(shieldOnly.appearances).toMatchObject({ head: null, shield: "wooden-shield" });
  expect(shieldOnly.layers.map(({ part }) => part)).not.toContain("head");
  expect(shieldOnly.layers).toContainEqual(shieldLayer);

  await changeBagEquipment(bag, shield, "卸下");
  await page.keyboard.press("Alt+KeyE");
  await page.clock.runFor(100);
  const { player: withoutGear } = await readHuntProbe(page);
  expect(withoutGear.appearances).toMatchObject({ head: null, shield: null });
  const parts = withoutGear.layers.map(({ part }) => part);
  expect(parts).not.toContain("head");
  expect(parts).not.toContain("shield");
});

test("坐下時武器層隱藏，起身後恢復", async ({ page }) => {
  await installCharacterSave(
    page,
    saveCharacter({
      ...createCharacter(),
      jobLevel: 4,
      skills: { ...createCharacter().skills, basic: 3 },
    }),
  );
  await enterMeadow(page);
  await page.keyboard.press("Insert");
  await page.clock.runFor(50);
  const seated = await readHuntProbe(page);
  expect(seated.player.animation).toEqual({ key: "sit", frame: 0 });
  expect(seated.player.appearances.weapon).toBe("dagger");
  expect(weaponLayer(seated.player.layers)).toBeUndefined();

  await page.keyboard.press("Insert");
  await page.clock.runFor(50);
  const standing = await readHuntProbe(page);
  expect(standing.player.animation.key).toBe("idle");
  expect(weaponLayer(standing.player.layers)?.part).toBe("weapon");
});

test("往西時身體與武器層都翻轉", async ({ page }) => {
  await enterMeadow(page);
  const start = await readHuntProbe(page);
  await clickWorldPoint(page, meadow, start.player.world, {
    x: start.player.world.x - 80,
    y: start.player.world.y,
  });
  await page.clock.runFor(800);
  const moving = await readHuntProbe(page);
  expect(moving.player.facing).toBe("west");
  expect(moving.player.layers.map((layer) => layer.part)).toEqual(["body", "weapon"]);
  expect(moving.player.layers.every((layer) => layer.flipX)).toBe(true);
});

test("重新整理後，已穿的短劍仍在", async ({ page }) => {
  const save = saveCharacter(createCharacter());
  await installCharacterSave(page, save);
  await enterMeadow(page);
  expect((await readHuntProbe(page)).player.appearances.weapon).toBe("dagger");

  await page.reload();
  await page.clock.runFor(100);
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  const { player } = await readHuntProbe(page);
  expect(player.appearances.weapon).toBe("dagger");
  expect(weaponLayer(player.layers)?.part).toBe("weapon");
});

test("重新整理後，卸下的武器不會回到預設的短劍", async ({ page }) => {
  const save = saveCharacter(changeEquipment(createCharacter(), 1, "unequip"));
  await installCharacterSave(page, save);
  await enterMeadow(page);
  expect((await readHuntProbe(page)).player.appearances.weapon).toBeNull();

  await page.reload();
  await page.clock.runFor(100);
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  const { player } = await readHuntProbe(page);
  expect(player.appearances.weapon).toBeNull();
  expect(weaponLayer(player.layers)).toBeUndefined();
});

test("?swap=none 在實機卸下已穿的單手劍", async ({ page }) => {
  await enterMeadow(page, "e2e&swap=none");
  const { player } = await readHuntProbe(page);
  expect(player.appearances.weapon).toBeNull();
  expect(weaponLayer(player.layers)).toBeUndefined();
});

test("?swap=one-hand-sword 給空手角色換上單手劍", async ({ page }) => {
  const bare = saveCharacter(changeEquipment(createCharacter(), 1, "unequip"));
  await installCharacterSave(page, bare);
  await enterMeadow(page, "e2e&swap=one-hand-sword");
  const { player } = await readHuntProbe(page);
  expect(player.appearances.weapon).toBe("one-hand-sword");
  expect(weaponLayer(player.layers)?.part).toBe("weapon");
});
