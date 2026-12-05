import { type CDPSession, devices, expect, type Locator, type Page, test } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { grassRat, meadow, type Point } from "../../src/domain/meadow";
import { saveCharacter } from "../../src/domain/save-format";
import { hudPixel, hudRegion } from "./hud-sampler";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import {
  type Move,
  moveBesideRat,
  nearestMeadowRat,
  pauseHuntClock,
  returnFromMeadowRats,
  stickMove,
  visibleProbe,
  walkHomeUntil,
} from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

// This point is filled at 47/50 HP and empty at 46/50 HP.
const recoveryPixel = (page: Page, touchMode = false) => hudPixel(page, 200, touchMode ? 317 : 421);
const healthFill = [216, 87, 74, 255];
const _emptyBar = [201, 180, 138, 255];
const seatedBadge = [217, 197, 149, 255];
const sittingBadgePixel = (page: Page, touchMode = false) =>
  hudPixel(page, 155, touchMode ? 384 : 510);

async function heroPixels(page: Page, { x, y }: Point) {
  return page.screenshot({ scale: "css", clip: await hudRegion(page, x - 34, y - 60, 68, 60) });
}

test.use({ locale: "zh-TW" });

async function enableSitting(page: Page) {
  await page.addInitScript(
    (save) => {
      localStorage.setItem("fakero:save", JSON.stringify(save));
    },
    saveCharacter({
      ...createCharacter(),
      jobLevel: 4,
      skills: { ...createCharacter().skills, basic: 3 },
    }),
  );
}

async function enterMeadow(
  page: Page,
  activate: (button: Locator) => Promise<void>,
  touchMode = false,
) {
  await pauseHuntClock(page);
  // Seed normal wander and drop rolls so the same approach reaches the nearest grass rat.
  await page.addInitScript(() => {
    let seed = 1;
    Math.random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return (seed >>> 0) / 2 ** 32;
    };
  });
  await page.goto("./?e2e");
  await page.clock.runFor(100);
  await activate(page.getByRole("button", { name: "出發前往風車草原" }));
  await page.clock.runFor(100);
  expect(await recoveryPixel(page, touchMode)).toEqual(healthFill);
}

async function approachRat(move: Move) {
  // Approach the near side of the southwest pair so the second rat stays unprovoked.
  await move({ x: 1, y: 1, ms: 1310 });
  await move({ x: 0, y: 1, ms: 280 });
}

async function provokeRat(page: Page, attackOnce: () => Promise<void>) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await attackOnce();
    const rat = (await readHuntProbe(page)).monsters.find(
      ({ kind, injured, animation }) =>
        kind === grassRat.id && injured && animation.key !== "death",
    );
    if (rat) return rat.id;
    await page.clock.runFor(1300);
  }
  throw new Error("草鼠沒有被激怒");
}

async function waitForInjury(page: Page) {
  for (let step = 0; step < 25; step += 1) {
    await page.clock.runFor(100);
    if ((await readHuntProbe(page)).healthRatio < 1) return;
  }
  throw new Error("草鼠沒有命中角色");
}

async function recoverAndStand(page: Page, toggleSit: () => Promise<void>, touchMode = false) {
  // A sitting recovery tick takes three seconds.
  const wounded = (await readHuntProbe(page)).healthRatio;
  expect(wounded).toBeLessThan(1);
  await page.clock.runFor(3100);
  expect((await readHuntProbe(page)).healthRatio).toBeGreaterThan(wounded);
  expect(await sittingBadgePixel(page, touchMode)).toEqual(seatedBadge);
  expect((await readHuntProbe(page)).player.animation).toEqual({ key: "sit", frame: 0 });

  await toggleSit();
  await page.clock.runFor(50);
  expect(await sittingBadgePixel(page, touchMode)).not.toEqual(seatedBadge);
  expect((await readHuntProbe(page)).player.animation.key).toBe("idle");
}

async function checkPoseToggle(page: Page, toggleSit: () => Promise<void>, touchMode = false) {
  const { player: standing } = await readHuntProbe(page);
  const standingPixels = await heroPixels(page, standing.canvas);
  const standingBadge = await sittingBadgePixel(page, touchMode);
  expect(standing.animation).toEqual({ key: "idle", frame: 0 });

  await toggleSit();
  await page.clock.runFor(34);
  const { player: seated } = await readHuntProbe(page);
  expect(seated.world).toEqual(standing.world);
  expect(seated.canvas).toEqual(standing.canvas);
  expect(seated.facing).toBe(standing.facing);
  expect(await sittingBadgePixel(page, touchMode)).toEqual(seatedBadge);
  expect(
    (await heroPixels(page, seated.canvas)).equals(standingPixels),
    "坐下後角色輪廓應改變",
  ).toBe(false);
  expect(seated.animation).toEqual({ key: "sit", frame: 0 });

  await toggleSit();
  await page.clock.runFor(34);
  const { player: upright } = await readHuntProbe(page);
  expect(upright.world).toEqual(standing.world);
  expect(upright.animation).toEqual(standing.animation);
  expect(await sittingBadgePixel(page, touchMode)).toEqual(standingBadge);
  expect((await heroPixels(page, upright.canvas)).equals(standingPixels)).toBe(true);
}

const insertAsHelp = { key: "Help", code: "Insert" };
const ignoredInsertEvents = [
  { ...insertAsHelp, modifiers: 8 }, // Shift in CDP's modifier bit field.
  { ...insertAsHelp, autoRepeat: true },
];

async function pressPhysicalKey(
  input: CDPSession,
  { autoRepeat, ...key }: { key: string; code: string; modifiers?: number; autoRepeat?: boolean },
) {
  await input.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...key, autoRepeat });
  await input.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
}

test("桌面快速按實體 Insert，角色坐姿與 HUD 隨同一次切換", async ({ page, context }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await enableSitting(page);
  await enterMeadow(page, (button) => button.click());
  const input = await context.newCDPSession(page);
  const standingBadge = await sittingBadgePixel(page);
  for (const ignored of [
    { key: "Help", code: "Help" },
    { key: "0", code: "Numpad0" },
    ...ignoredInsertEvents,
  ]) {
    await pressPhysicalKey(input, ignored);
    await page.clock.runFor(34);
    expect((await readHuntProbe(page)).player.animation.key, JSON.stringify(ignored)).toBe("idle");
    expect(await sittingBadgePixel(page)).toEqual(standingBadge);
  }
  await checkPoseToggle(page, () => pressPhysicalKey(input, insertAsHelp));

  await pressPhysicalKey(input, { key: "Insert", code: "Numpad0" });
  await page.clock.runFor(34);
  const { player: seated } = await readHuntProbe(page);
  expect(seated.animation.key).toBe("sit");

  await clickCanvas(page, { x: seated.canvas.x + 80, y: seated.canvas.y });
  await page.clock.runFor(100);
  const { player: walking } = await readHuntProbe(page);
  expect(walking.world.x).toBeGreaterThan(seated.world.x);
  expect(walking.animation.key).toBe("move");
  expect(await sittingBadgePixel(page)).not.toEqual(seatedBadge);
});

test("桌面按 Insert 坐下後，狩獵受傷的角色回復生命", async ({ page }) => {
  test.setTimeout(60_000);
  const save = saveCharacter({
    ...createCharacter(),
    jobLevel: 4,
    skills: { ...createCharacter().skills, basic: 3 },
    stats: { str: 4, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  });
  await page.addInitScript((stored) => {
    localStorage.setItem("fakero:save", stored);
  }, JSON.stringify(save));
  await enterMeadow(page, (button) => button.click());
  await moveBesideRat(page);
  const ratId = await provokeRat(page, async () => {
    await clickCanvas(page, (await nearestMeadowRat(page)).rat);
    await page.clock.runFor(150);
    await clickCanvas(page, (await readHuntProbe(page)).player.canvas);
  });
  await waitForInjury(page);
  const rat = (await readHuntProbe(page)).monsters.find(({ id }) => id === ratId);
  if (!rat) throw new Error("找不到激怒的草鼠");
  await clickCanvas(page, rat.canvas);
  for (let step = 0; step < 40; step += 1) {
    if ((await readHuntProbe(page)).monsters.some(({ animation }) => animation.key === "death"))
      break;
    await page.clock.runFor(100);
  }
  expect(
    (await readHuntProbe(page)).monsters.some(({ animation }) => animation.key === "death"),
  ).toBe(true);

  await returnFromMeadowRats(page);
  await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();
  await page.keyboard.press("Insert");
  await recoverAndStand(page, () => page.keyboard.press("Insert"));
});

test("草鼠追出補生區後放棄追擊，角色才坐下回血", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1200, height: 800 });
  // Bare-handed basic attacks leave the rat alive after two hits.
  const save = saveCharacter({
    ...createCharacter(),
    jobLevel: 4,
    skills: { ...createCharacter().skills, basic: 3 },
  });
  const unarmed = { ...save, equipped: { ...save.equipped, weapon: null } };
  await page.addInitScript((stored) => {
    localStorage.setItem("fakero:save", stored);
  }, JSON.stringify(unarmed));
  await enterMeadow(page, (button) => button.click());
  const fullHealth = (await readHuntProbe(page)).healthRatio;
  await clickCanvas(page, await moveBesideRat(page));
  await waitForInjury(page);

  // Walk below the central obstacle and beyond the southwest rats' leash.
  let { player } = await readHuntProbe(page);
  await clickWorldPoint(page, meadow, player.world, { x: 800, y: 1070 });
  await page.clock.runFor(2300);
  ({ player } = await readHuntProbe(page));
  await clickWorldPoint(page, meadow, player.world, { x: 1000, y: 1120 });
  await page.clock.runFor(1350);
  const samples: number[] = [];
  for (let step = 0; step < 36; step += 1) {
    const { monsters } = await readHuntProbe(page);
    const rat = monsters.find(
      ({ kind, injured, onScreen, animation }) =>
        kind === grassRat.id && injured && onScreen && animation.key !== "death",
    );
    if (rat) {
      samples.push(rat.world.x);
      if (Math.max(...samples) - rat.world.x > 35) break;
    }
    await page.clock.runFor(175);
  }
  const first = samples[0];
  const peak = Math.max(...samples);
  const last = samples.at(-1);
  if (first === undefined || last === undefined) throw new Error("找不到受傷但仍存活的草鼠");
  expect(peak - first, `活著的草鼠持續右移追擊 ${samples}`).toBeGreaterThan(35);
  expect(peak - last, `角色停住後草鼠轉向左方的補生區 ${samples}`).toBeGreaterThan(35);
  await page.clock.runFor(800);
  const beforeSitting = (await readHuntProbe(page)).healthRatio;
  expect(beforeSitting).toBeLessThan(fullHealth);
  await page.keyboard.press("Insert");
  await page.clock.runFor(3100);
  const recovered = await readHuntProbe(page);
  expect(recovered.player.animation.key).toBe("sit");
  expect(recovered.healthRatio).toBeGreaterThan(beforeSitting);
  await page.keyboard.press("Insert");
  await page.clock.runFor(50);
  expect((await readHuntProbe(page)).player.animation.key).toBe("idle");
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("新角色的觸控坐下鍵停用，點擊不會坐下", async ({ page }) => {
    await enterMeadow(page, (button) => button.tap(), true);
    const sit = page.getByRole("button", { name: "坐下" });
    await expect(sit).toBeDisabled();
    const box = await sit.boundingBox();
    if (!box) throw new Error("找不到觸控坐下鍵");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.clock.runFor(50);
    expect((await readHuntProbe(page)).player.animation.key).toBe("idle");
  });

  test("觸控點坐下與起身，角色姿勢與 HUD 同步", async ({ page }) => {
    await enableSitting(page);
    await enterMeadow(page, (button) => button.tap(), true);
    const sit = page.getByRole("button", { name: "坐下" });
    await checkPoseToggle(page, () => sit.tap(), true);
  });

  test("混合輸入裝置收到實體 Insert 時切回桌面並坐下", async ({ page, context }) => {
    // Emulate an attached fine pointer alongside Chromium's emulated touch.
    await page.addInitScript(() => {
      const query = window.matchMedia.bind(window);
      window.matchMedia = (media) => {
        const result = query(media);
        if (media === "(any-pointer: fine)") {
          Object.defineProperty(result, "matches", { value: true });
        }
        return result;
      };
    });
    await enableSitting(page);
    await enterMeadow(page, (button) => button.tap(), true);
    const stick = page.getByRole("button", { name: "移動搖桿" });
    await expect(stick).toBeVisible();
    const input = await context.newCDPSession(page);
    for (const ignored of ignoredInsertEvents) {
      await pressPhysicalKey(input, ignored);
      await page.clock.runFor(34);
      const event = JSON.stringify(ignored);
      await expect(stick, event).toBeVisible();
      expect((await readHuntProbe(page)).player.animation.key, event).toBe("idle");
    }

    await pressPhysicalKey(input, insertAsHelp);
    await page.clock.runFor(34);
    await expect(stick).toBeHidden();
    expect((await readHuntProbe(page)).player.animation).toEqual({ key: "sit", frame: 0 });
    expect(await sittingBadgePixel(page)).toEqual(seatedBadge);

    await pressPhysicalKey(input, insertAsHelp);
    await page.clock.runFor(34);
    expect((await readHuntProbe(page)).player.animation.key).toBe("idle");
    expect(await sittingBadgePixel(page)).not.toEqual(seatedBadge);
  });

  test("點坐下後，狩獵受傷的角色回復生命", async ({ page, context }) => {
    test.setTimeout(60_000);
    const save = saveCharacter({
      ...createCharacter(),
      jobLevel: 4,
      skills: { ...createCharacter().skills, basic: 3 },
      stats: { str: 4, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
    });
    await page.addInitScript((stored) => {
      localStorage.setItem("fakero:save", stored);
    }, JSON.stringify(save));
    await enterMeadow(page, (button) => button.tap(), true);
    const touch = await context.newCDPSession(page);
    const stick = page.getByRole("button", { name: "移動搖桿" });
    const attack = page.getByRole("button", { name: "普攻" });
    await expect(stick).toBeVisible();
    const box = await stick.boundingBox();
    if (!box) throw new Error("找不到觸控搖桿");
    const thumb = {
      x: Math.round(box.x + box.width / 2),
      y: Math.round(box.y + box.height / 2),
      id: 1,
    };
    const moveStick = stickMove(page, touch, thumb, box.width / 3);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
    try {
      await approachRat(moveStick);
    } finally {
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }

    await provokeRat(page, async () => {
      await attack.tap();
      await page.clock.runFor(50);
    });
    await waitForInjury(page);
    for (let attackCount = 0; attackCount < 8; attackCount += 1) {
      if ((await readHuntProbe(page)).monsters.some(({ animation }) => animation.key === "death"))
        break;
      await attack.tap();
      await page.clock.runFor(720);
    }
    const wounded = await readHuntProbe(page);
    expect(wounded.monsters.some(({ animation }) => animation.key === "death")).toBe(true);
    expect(wounded.healthRatio).toBeLessThan(1);

    const home = page.getByRole("button", { name: "返回城鎮" });
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
    try {
      await walkHomeUntil(moveStick, visibleProbe(home));
    } finally {
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }

    const actionButtons = page.locator(".touch-actions").getByRole("button");
    await expect(actionButtons.nth(2)).toHaveAccessibleName("坐下");
    const sit = page.getByRole("button", { name: "坐下" });
    await sit.tap();
    await page.clock.runFor(240);
    expect((await readHuntProbe(page)).player.animation).toEqual({ key: "sit", frame: 0 });
    expect(await sittingBadgePixel(page, true)).toEqual(seatedBadge);
    await recoverAndStand(page, () => sit.tap(), true);
  });
});
