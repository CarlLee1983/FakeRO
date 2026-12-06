import { devices, expect, type Page } from "@playwright/test";
import { grassRat, meadow } from "../../src/domain/meadow";
import { test } from "./gameplay-test";
import { hudPixel } from "./hud-sampler";
import { clickCanvas, pointOnCanvas } from "./hunt-canvas";
import { pauseHuntClock, stickMove, stickRadius } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

const fullSp = [79, 143, 216, 255];
const zoomControl = (page: Page) => page.getByRole("button", { name: /^獵場縮放 / });

test.describe("桌機獵場縮放", () => {
  test.use({ viewport: { width: 960, height: 540 }, isMobile: false, hasTouch: false });

  test("用鍵盤和滑鼠調整縮放後，鏡頭跟隨角色且仍可以點地移動", async ({ page }) => {
    test.setTimeout(60_000);
    await pauseHuntClock(page);
    await page.goto("./?e2e&seed=1");
    const depart = page.getByRole("button", { name: "出發前往風車草原" });
    const returnToTown = page.getByRole("button", { name: "返回城鎮", exact: true });
    await depart.click();
    await page.clock.runFor(100);

    const zoom = zoomControl(page);
    await expect(zoom).toHaveAccessibleName("獵場縮放 1×");
    await page.keyboard.press("Tab");
    await expect(returnToTown).toBeFocused();
    const zoomBox = await zoom.boundingBox();
    const canvasBox = await page.locator("canvas").boundingBox();
    if (!zoomBox || !canvasBox) throw new Error("找不到縮放按鈕或獵場畫面");
    expect(zoomBox.x - canvasBox.x, "縮放鈕靠近獵場左緣").toBeLessThan(canvasBox.width * 0.05);
    const initial = await readHuntProbe(page);
    expect(initial.camera.zoom).toBe(1);
    const hotbar = page.getByRole("group", { name: "快捷列" });
    await expect(hotbar).toBeVisible();
    const hotbarBox = await hotbar.boundingBox();
    expect(await hudPixel(page, 924, 518)).toEqual(fullSp);
    // At the meadow spawn, the return seal's east gold dot covers this pixel at 2×.
    const sealDot = [255, 227, 163, 255];
    expect(await hudPixel(page, 428, 270)).not.toEqual(sealDot);

    await zoom.press("Enter");
    await page.clock.runFor(100);
    await expect(zoom).toHaveAccessibleName("獵場縮放 1.5×");
    const { camera, entrance, player } = await readHuntProbe(page);
    expect(camera.zoom).toBe(1.5);
    expect(entrance.w).toBeCloseTo(initial.entrance.w * 1.5);
    expect(entrance.h).toBeCloseTo(initial.entrance.h * 1.5);
    expect(player.world).toEqual(initial.player.world);
    expect(await hotbar.boundingBox()).toEqual(hotbarBox);
    expect(await hudPixel(page, 924, 518)).toEqual(fullSp);
    expect(await hudPixel(page, 428, 270)).not.toEqual(sealDot);

    const destination = { x: 350, y: 570 };
    await clickCanvas(page, {
      x: ((destination.x - camera.x) / camera.width) * 960,
      y: ((destination.y - camera.y) / camera.height) * 540,
    });
    await page.clock.runFor(1000);
    const moved = await readHuntProbe(page);
    expect(Math.abs(moved.player.world.x - destination.x)).toBeLessThan(2);
    expect(Math.abs(moved.player.world.y - destination.y)).toBeLessThan(2);
    expect(moved.camera.x).toBeGreaterThan(camera.x);
    expect(moved.player.canvas.x).toBeCloseTo(480);
    expect(moved.player.canvas.y).toBeCloseTo(270);

    await zoom.click();
    await page.clock.runFor(100);
    await expect(zoom).toHaveAccessibleName("獵場縮放 2×");
    const doubled = await readHuntProbe(page);
    expect(doubled.camera.zoom).toBe(2);
    await expect(returnToTown).toBeHidden();
    await clickCanvas(page, doubled.entrance);
    await page.clock.runFor(1000);
    const atEntrance = (await readHuntProbe(page)).player.world;
    expect(Math.abs(atEntrance.x - meadow.arrival.x)).toBeLessThan(2);
    expect(Math.abs(atEntrance.y - meadow.arrival.y)).toBeLessThan(2);
    await returnToTown.click();
    await depart.click();
    await page.clock.runFor(100);
    await expect(zoom).toHaveAccessibleName("獵場縮放 2×");
    expect((await readHuntProbe(page)).camera.zoom).toBe(2);
    expect(await hudPixel(page, 428, 270)).toEqual(sealDot);

    await zoom.click();
    await page.clock.runFor(100);
    await expect(zoom).toHaveAccessibleName("獵場縮放 1×");
    expect((await readHuntProbe(page)).camera.zoom).toBe(1);
    await returnToTown.click();
    await page.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
    await page.clock.runFor(100);
    await expect(zoom).toHaveAccessibleName("獵場縮放 1×");
    expect(await zoom.boundingBox(), "更換獵場名稱後縮放鈕仍在原位").toEqual(zoomBox);
  });
});

test.describe("手機橫向獵場縮放", () => {
  const phone = devices["iPhone 13 landscape"];
  test.use({
    viewport: phone.viewport,
    isMobile: phone.isMobile,
    hasTouch: phone.hasTouch,
    deviceScaleFactor: phone.deviceScaleFactor,
  });

  test("點按縮放後可用搖桿走動，並點擊畫面上的草鼠攻擊", async ({ page, context }) => {
    test.setTimeout(60_000);
    await pauseHuntClock(page);
    await page.goto("./?e2e&seed=1");
    await page.getByRole("button", { name: "出發前往風車草原" }).tap();
    await page.clock.runFor(100);

    const zoom = zoomControl(page);
    await expect(zoom).toHaveAccessibleName("獵場縮放 1×");
    const stick = page.getByRole("button", { name: "移動搖桿" });
    const attack = page.getByRole("button", { name: "普攻" });
    const hotbar = page.getByRole("group", { name: "快捷列" });
    await expect(stick).toBeVisible();
    await expect(attack).toBeVisible();
    await expect(hotbar).toBeVisible();
    const stickBox = await stick.boundingBox();
    if (!stickBox) throw new Error("找不到觸控搖桿");
    const attackBox = await attack.boundingBox();
    const hotbarBox = await hotbar.boundingBox();
    const initial = await readHuntProbe(page);
    expect(await hudPixel(page, 924, 414)).toEqual(fullSp);

    await zoom.tap();
    await page.clock.runFor(100);
    await expect(zoom).toHaveAccessibleName("獵場縮放 1.5×");
    const zoomed = await readHuntProbe(page);
    expect(zoomed.camera.zoom).toBe(1.5);
    expect(zoomed.entrance.w).toBeCloseTo(initial.entrance.w * 1.5);
    expect(zoomed.player.world).toEqual(initial.player.world);
    expect(await stick.boundingBox()).toEqual(stickBox);
    expect(await attack.boundingBox()).toEqual(attackBox);
    expect(await hotbar.boundingBox()).toEqual(hotbarBox);
    expect(await hudPixel(page, 924, 414)).toEqual(fullSp);

    const touch = await context.newCDPSession(page);
    const thumb = {
      x: Math.round(stickBox.x + stickBox.width / 2),
      y: Math.round(stickBox.y + stickBox.height / 2),
      id: 1,
    };
    const move = stickMove(page, touch, thumb, await stickRadius(stick));
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
    try {
      await move({ x: 1, y: -1, ms: 1900 });
      await move({ x: 0, y: -1, ms: 450 });
    } finally {
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await page.clock.runFor(50);
    const moved = await readHuntProbe(page);
    expect(moved.camera.x).toBeGreaterThan(zoomed.camera.x);
    expect(moved.camera.y).toBeLessThan(zoomed.camera.y);
    expect(moved.player.canvas.x).toBeCloseTo(480);
    expect(moved.player.canvas.y).toBeCloseTo(270);

    const rat = moved.monsters
      .filter(({ kind, onScreen }) => kind === grassRat.id && onScreen)
      .sort((a, b) => a.canvas.y - b.canvas.y)
      .at(-1);
    if (!rat) throw new Error("找不到畫面中的草鼠");
    const body = await pointOnCanvas(page, { x: rat.canvas.x, y: rat.canvas.y - 24 });
    await page.touchscreen.tap(body.x, body.y);
    await page.clock.runFor(1400);
    expect((await readHuntProbe(page)).monsters.find(({ id }) => id === rat.id)?.injured).toBe(
      true,
    );
  });
});
