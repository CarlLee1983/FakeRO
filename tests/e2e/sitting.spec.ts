import { devices, expect, type Locator, type Page, test } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { grassRat } from "../../src/domain/meadow";
import { saveCharacter } from "../../src/domain/save-format";
import { hudPixel } from "./hud-sampler";
import { clickCanvas } from "./hunt-canvas";
import { type Move, moveBesideRat, pauseHuntClock, stickMove } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

// This point is filled at 99/100 HP and empty at 97/100 HP.
const recoveryPixel = (page: Page, touchMode = false) => hudPixel(page, 210, touchMode ? 317 : 421);
const healthFill = [216, 87, 74, 255];
const emptyBar = [201, 180, 138, 255];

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

async function takeOneHit(page: Page, attack: () => Promise<void>) {
  await attack();
  await page.clock.runFor(625);
  expect(await recoveryPixel(page, true)).toEqual(emptyBar);

  // Finish the rat while its next attack is on cooldown, then sit safely.
  await attack();
  await page.clock.runFor(50);
  expect(await hudPixel(page, 32, 344)).toEqual([224, 160, 48, 255]);
  expect(await recoveryPixel(page, true)).toEqual(emptyBar);
}

async function sitAndRecover(page: Page, toggleSit: () => Promise<void>, touchMode = false) {
  const badgePixel = () => hudPixel(page, 155, touchMode ? 384 : 510);
  const standing = await badgePixel();
  await toggleSit();
  // A sitting recovery tick takes three seconds.
  await page.clock.runFor(3100);
  expect(await recoveryPixel(page, touchMode)).toEqual(healthFill);
  expect(await badgePixel()).toEqual([217, 197, 149, 255]);

  await toggleSit();
  await page.clock.runFor(50);
  expect(await badgePixel()).toEqual(standing);
}

test("桌面按 Insert 坐下後，狩獵受傷的角色回復生命", async ({ page }) => {
  test.setTimeout(60_000);
  await enterMeadow(page, (button) => button.click());
  await clickCanvas(page, await moveBesideRat(page));
  await page.clock.runFor(900);
  expect(await hudPixel(page, 32, 457)).toEqual([224, 160, 48, 255]);
  expect(await recoveryPixel(page)).toEqual(emptyBar);

  await sitAndRecover(page, () => page.keyboard.press("Insert"));
});

test("草鼠追出補生區後放棄追擊，角色才坐下回血", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1200, height: 800 });
  // Bare-handed basic attacks leave the rat alive after two hits.
  const save = saveCharacter(createCharacter());
  const unarmed = { ...save, equipped: { ...save.equipped, weapon: null } };
  await page.addInitScript((stored) => {
    localStorage.setItem("fakero:save", stored);
  }, JSON.stringify(unarmed));
  await enterMeadow(page, (button) => button.click());
  const fullHealth = (await readHuntProbe(page)).healthRatio;
  await clickCanvas(page, await moveBesideRat(page));
  await page.clock.runFor(800);
  expect(await recoveryPixel(page)).toEqual(emptyBar);

  // Cancel the lock and retreat along the southern bank, away from the rat's spawn zone.
  await clickCanvas(page, { x: 745, y: 270 });
  await page.clock.runFor(1700);
  // Stop beyond the rat's leash and short of the bee's notice range.
  await clickCanvas(page, { x: 750, y: 270 });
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
  const beforeSitting = (await readHuntProbe(page)).healthRatio;
  expect(beforeSitting).toBeLessThan(fullHealth);
  await sitAndRecover(page, () => page.keyboard.press("Insert"));
  expect((await readHuntProbe(page)).healthRatio).toBeGreaterThan(beforeSitting);
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("點坐下後，狩獵受傷的角色回復生命", async ({ page, context }) => {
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

    await takeOneHit(page, () => attack.tap());

    const actionButtons = page.locator(".touch-actions").getByRole("button");
    await expect(actionButtons.nth(3)).toHaveAccessibleName("坐下");
    const sit = page.getByRole("button", { name: "坐下" });
    await sitAndRecover(page, () => sit.tap(), true);
  });
});
