import { expect, type Page, test } from "@playwright/test";
import { meadow, type Point } from "../../src/domain/meadow";
import { hudRegion } from "./hud-sampler";
import { nearestMeadowRat, pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

import { clickCanvas, clickWorldPoint } from "./hunt-screen";

function expectNear(observed: Point, drawn: Point) {
  expect(Math.hypot(observed.x - drawn.x, observed.y - drawn.y)).toBeLessThan(3);
}

async function hasRatWindupRing(page: Page, point: Point) {
  const clip = await hudRegion(page, point.x - 43, point.y - 43, 86, 86);
  const png = await page.screenshot({ scale: "css", clip });
  return page.evaluate(async (image) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${image}`)).blob(),
    );
    const { width, height } = bitmap;
    const context = new OffscreenCanvas(width, height).getContext("2d");
    if (!context) throw new Error("無法讀取獵場畫面");
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const { data } = context.getImageData(0, 0, width, height);
    let ringPixels = 0;
    for (let offset = 0; offset < data.length; offset += 4) {
      const pixel = offset / 4;
      const radius = Math.hypot(
        (pixel % width) - width / 2,
        Math.floor(pixel / width) - height / 2,
      );
      if (
        radius > 36 &&
        radius < 43 &&
        data[offset] === 255 &&
        data[offset + 1] === 163 &&
        data[offset + 2] === 83
      )
        ringPixels += 1;
    }
    return ringPixels > 10;
  }, png.toString("base64"));
}

test("場景探針只在網址帶 e2e 時開啟", async ({ page }) => {
  await pauseHuntClock(page);
  await page.goto("./?playtest");
  await page.clock.runFor(100);
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  expect(await page.evaluate(() => "__huntProbe" in window)).toBe(false);
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();
  expect(await page.evaluate(() => "__huntProbe" in window)).toBe(false);

  await page.goto("./?e2e");
  await page.clock.runFor(100);
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  expect(await page.evaluate(() => typeof Reflect.get(window, "__huntProbe"))).toBe("function");
});

test("灰盒探針與風車草原的角色、怪物及前搖畫面一致", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await pauseHuntClock(page);
  await page.addInitScript(() => {
    let seed = 1;
    Math.random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return (seed >>> 0) / 2 ** 32;
    };
  });
  await page.goto("./?e2e");
  await page.clock.runFor(100);
  expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();

  const start = await readHuntProbe(page);
  expect(start.player.animation.key).toBe("idle");
  await clickWorldPoint(page, meadow, meadow.arrival, { x: 415, y: 750 });
  await page.clock.runFor(200);
  const moving = await readHuntProbe(page);
  expect(moving.player.animation.key).toBe("move");
  expect(moving.player.facing).toBe("southeast");
  // The snapshot time is quantized to the last rendered frame.
  expect(Math.abs(moving.timeMs - start.timeMs - 200)).toBeLessThan(17);
  await page.clock.runFor(1100);

  const { player, rat } = await nearestMeadowRat(page);
  const before = await readHuntProbe(page);
  expectNear(before.player.canvas, player);
  const observed = before.monsters.find(
    (monster) =>
      monster.kind === "grass-rat" &&
      monster.onScreen &&
      Math.hypot(monster.canvas.x - rat.x, monster.canvas.y - rat.y) < 3,
  );
  if (!observed) throw new Error("探針沒有找到畫面上的草鼠");
  expect(observed.windup).toBeNull();
  expect(await hasRatWindupRing(page, rat)).toBe(false);

  await clickCanvas(page, rat);
  let frame = await readHuntProbe(page);
  for (
    let tick = 0;
    tick < 24 && !frame.monsters.find(({ id }) => id === observed.id)?.windup;
    tick += 1
  ) {
    await page.clock.runFor(25);
    frame = await readHuntProbe(page);
  }
  const attacking = frame.monsters.find(({ id }) => id === observed.id);
  if (!attacking) throw new Error("探針沒有找到鎖定的草鼠");
  expect(attacking.animation.key).toBe("attack");
  expect(attacking.windup?.kind).toBe("melee");
  expect(await hasRatWindupRing(page, attacking.canvas)).toBe(true);
  expect(attacking.flashing).toBe(false);
  expect(frame.player.animation.key).toBe("attack");
  const hit = frame.damageNumbers.find(({ target }) => target === observed.id);
  expect(hit).toEqual({ target: observed.id, value: 10, appearedAtMs: expect.any(Number) });
  if (!hit) throw new Error("探針沒有找到草鼠的傷害數字");
  expect(hit.appearedAtMs).toBeGreaterThan(before.timeMs);
  expect(hit.appearedAtMs).toBeLessThanOrEqual(frame.timeMs);
  await page.evaluate((id) => {
    const snapshot = window.__huntProbe?.();
    const monster = snapshot?.monsters.find((candidate) => candidate.id === id);
    const damage = snapshot?.damageNumbers.find(({ target }) => target === id);
    if (!snapshot || !monster?.windup || !damage) throw new Error("找不到可驗證的場景快照");
    Reflect.set(snapshot.player.world, "x", 0);
    Reflect.set(monster.windup.facing, "x", 99);
    Reflect.set(damage, "value", 99);
    Reflect.set(snapshot.monsters, "length", 0);
  }, observed.id);
  expect(await readHuntProbe(page)).toEqual(frame);

  await page.clock.runFor(650);
  const aftermath = await readHuntProbe(page);
  const defeated = aftermath.monsters.find(({ id }) => id === observed.id);
  expect(defeated?.animation.key).toBe("death");
  expect(defeated?.windup).toBeNull();
  expect(
    aftermath.damageNumbers.some(({ appearedAtMs }) => appearedAtMs === hit.appearedAtMs),
  ).toBe(false);
});
