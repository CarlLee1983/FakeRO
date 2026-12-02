import { devices, expect, type Locator, type Page, test } from "@playwright/test";
import { hudPixel } from "./hud-sampler";
import { keyboardMove, type Move, pauseHuntClock, stickMove } from "./hunt-clock";
import { readHuntScreen } from "./hunt-screen";

// This point is filled at 99/100 HP and empty at 97/100 HP.
const recoveryPixel = (page: Page) => hudPixel(page, 220, 123);
const healthFill = [230, 121, 112, 255];
const emptyBar = [66, 81, 74, 255];

async function enterMeadow(page: Page, activate: (button: Locator) => Promise<void>) {
  await pauseHuntClock(page);
  // Seed normal wander and drop rolls so the same approach reaches the nearest grass rat.
  await page.addInitScript(() => {
    let seed = 1;
    Math.random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return (seed >>> 0) / 2 ** 32;
    };
  });
  await page.goto("./");
  await page.clock.runFor(100);
  await activate(page.getByRole("button", { name: "出發前往風車草原" }));
  await page.clock.runFor(100);
  expect(await recoveryPixel(page)).toEqual(healthFill);
}

async function approachRat(move: Move) {
  // Approach the near side of the southwest pair so the second rat stays unprovoked.
  await move({ x: 1, y: 1, ms: 1310 });
  await move({ x: 0, y: 1, ms: 280 });
}

async function takeOneHit(page: Page, attack: () => Promise<void>) {
  await attack();
  await page.clock.runFor(625);
  expect(await recoveryPixel(page)).toEqual(emptyBar);

  // Finish the rat while its next attack is on cooldown, then sit safely.
  await attack();
  await page.clock.runFor(50);
  expect(await hudPixel(page, 42, 159)).toEqual([240, 192, 105, 255]);
  expect(await recoveryPixel(page)).toEqual(emptyBar);
}

async function sitAndRecover(page: Page, toggleSit: () => Promise<void>) {
  const badgePixel = () => hudPixel(page, 165, 214);
  const standing = await badgePixel();
  await toggleSit();
  // This is still less than six seconds after entering the meadow.
  await page.clock.runFor(3100);
  expect(await recoveryPixel(page)).toEqual(healthFill);
  expect(await badgePixel()).toEqual([56, 87, 73, 255]);

  await toggleSit();
  await page.clock.runFor(50);
  expect(await badgePixel()).toEqual(standing);
}

test("桌面按 X 坐下後，狩獵受傷的角色回復生命", async ({ page }) => {
  await enterMeadow(page, (button) => button.click());
  await approachRat(keyboardMove(page, (ms) => page.clock.runFor(ms)));
  await takeOneHit(page, () => page.keyboard.press("Space"));

  await sitAndRecover(page, () => page.keyboard.press("x"));
});

test("草鼠追出補生區後放棄追擊，角色才坐下回血", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await enterMeadow(page, (button) => button.click());
  const move = keyboardMove(page, (ms) => page.clock.runFor(ms));
  await approachRat(move);
  await page.keyboard.press("Space");
  await page.clock.runFor(625);
  expect(await recoveryPixel(page)).toEqual(emptyBar);

  // Run east along the south bank, stopping short of the southeast bee's notice range.
  await move({ x: 1, y: -1, ms: 160 });
  await move({ x: 1, y: 0, ms: 2730 });
  const samples: number[] = [];
  for (let step = 0; step < 14; step += 1) {
    const { rats } = await readHuntScreen(page);
    const rat = rats.find(({ injured }) => injured);
    if (rat) samples.push(rat.x);
    await page.clock.runFor(150);
  }
  const first = samples[0];
  const peak = Math.max(...samples);
  const last = samples.at(-1);
  if (first === undefined || last === undefined) throw new Error("找不到受傷但仍存活的草鼠");
  expect(peak - first, `活著的草鼠持續右移追擊 ${samples}`).toBeGreaterThan(35);
  expect(peak - last, `角色停住後草鼠轉向左方的補生區 ${samples}`).toBeGreaterThan(35);
  expect(await recoveryPixel(page)).toEqual(emptyBar);

  await sitAndRecover(page, () => page.keyboard.press("x"));
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("點坐下後，狩獵受傷的角色回復生命", async ({ page, context }) => {
    await enterMeadow(page, (button) => button.tap());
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
    await sitAndRecover(page, () => sit.tap());
  });
});
