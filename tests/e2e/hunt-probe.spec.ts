import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { meadow, type Point } from "../../src/domain/meadow";
import { sunkenTemple } from "../../src/domain/temple";
import { hudPixel, hudRegion } from "./hud-sampler";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

import { clickCanvas, clickWorldPoint, readHuntScreen } from "./hunt-screen";
import { seedTempleWandering } from "./temple-playthrough";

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
  expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
  const depart = page.getByRole("button", { name: "出發前往風車草原" });
  await depart.click();
  await page.clock.runFor(100);
  expect((await readHuntProbe(page)).player.world).toEqual(meadow.arrival);

  await page.getByRole("button", { name: "返回城鎮" }).click();
  await page.clock.runFor(100);
  expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
  await depart.click();
  await page.clock.runFor(100);
  const reentry = await readHuntProbe(page);
  expect(reentry.player.world).toEqual(meadow.arrival);
  expect(reentry.damageNumbers).toHaveLength(0);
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

  const { player, rats } = await readHuntScreen(page);
  if (!player) throw new Error("灰盒畫面沒有找到角色");
  const [rat] = rats
    .filter(({ y }) => y > 236 && y < 460)
    .sort(
      (a, b) =>
        Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y),
    );
  if (!rat) throw new Error("灰盒畫面沒有找到草鼠");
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
  expect(defeated?.onScreen).toBe(false);
  expect(
    aftermath.damageNumbers.some(({ appearedAtMs }) => appearedAtMs === hit.appearedAtMs),
  ).toBe(false);
});

test("祭司的直射可見時仍維持出手動畫與鎖定朝向", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await pauseHuntClock(page);
  await seedTempleWandering(page);
  await page.goto("./?e2e");
  await page.clock.runFor(100);
  await page.getByRole("button", { name: "出發前往沉沒神殿" }).click();
  await page.clock.runFor(100);
  await clickWorldPoint(page, sunkenTemple, sunkenTemple.arrival, { x: 350, y: 1080 });
  await page.clock.runFor(1500);

  const southwestPriest = async () =>
    (await readHuntProbe(page)).monsters.find(
      ({ kind, world }) => kind === "temple-priest" && world.x < 500 && world.y > 800,
    );
  let priest = await southwestPriest();
  for (let tick = 0; tick < 80 && !priest?.windup; tick += 1) {
    await page.clock.runFor(25);
    priest = await southwestPriest();
  }
  if (!priest?.windup) throw new Error("找不到祭司的前搖");
  expect(priest.windup.kind).toBe("beam");
  const locked = priest.windup.facing;
  const facing = priest.facing;

  for (let tick = 0; tick < 45 && priest?.windup; tick += 1) {
    await page.clock.runFor(25);
    priest = await southwestPriest();
  }
  if (!priest) throw new Error("找不到祭司");
  expect(priest.windup).toBeNull();
  const beamX = priest.canvas.x + locked.x * 50;
  const beamY = priest.canvas.y + locked.y * 50;
  const [red, , blue] = await hudPixel(page, beamX, beamY);
  // Permit the first frame of fading while still recognizing the cream-colored beam.
  expect(red).toBeGreaterThan(230);
  expect(blue).toBeGreaterThan(175);
  expect(priest.animation.key).toBe("attack");
  expect(priest.facing).toBe(facing);
  await page.clock.runFor(210);
  expect((await southwestPriest())?.animation.key).not.toBe("attack");
  expect((await hudPixel(page, beamX, beamY))[2]).toBeLessThan(175);
});

async function routeProbeFixture(
  page: Page,
  fixture: string,
  extension: "ts" | "tsx",
  body: string,
) {
  const entry = fileURLToPath(new URL(`./fixtures/${fixture}.${extension}`, import.meta.url));
  const bundle = execFileSync("bun", ["build", entry, "--target=browser"], {
    maxBuffer: 8 * 1024 * 1024,
  });
  await page.route("**/hunt-probe-fixture.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: bundle }),
  );
  await page.route("**/hunt-probe-fixture.html*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8">${body}
        <script type="module" src="./hunt-probe-fixture.js"></script>`,
    }),
  );
}

test.describe("手動推進衝鋒場景", () => {
  test.use({ hasTouch: true });

  test("凍結的牆上時間不影響傷害數字到期", async ({ page }) => {
    await routeProbeFixture(
      page,
      "mine-charge",
      "ts",
      '<button id="windup">前搖</button><button id="settle">結算</button><button id="hold">停留</button>',
    );
    await pauseHuntClock(page);
    await page.goto("./hunt-probe-fixture.html");
    await page.clock.runFor(100);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-health", "生命 100 / 100");
    expect(await page.evaluate(() => "__huntProbe" in window)).toBe(false);

    await page.goto("./hunt-probe-fixture.html?e2e");
    await page.clock.runFor(100);
    await expect(canvas).toHaveAttribute("data-health", "生命 100 / 100");
    const start = await readHuntProbe(page);
    const wallTime = await page.evaluate(() => Date.now());
    await page.getByRole("button", { name: "前搖" }).tap();
    const windup = await readHuntProbe(page);
    expect(windup.timeMs - start.timeMs).toBe(817);
    expect(windup.damageNumbers).toHaveLength(0);

    await page.getByRole("button", { name: "結算" }).tap();
    const attack = await readHuntProbe(page);
    expect(attack.damageNumbers).toContainEqual({
      target: "player",
      value: 11,
      appearedAtMs: attack.timeMs,
    });
    const hold = page.getByRole("button", { name: "停留" });
    for (let count = 0; count < 3; count += 1) await hold.tap();
    expect((await readHuntProbe(page)).damageNumbers).toHaveLength(0);
    expect(await page.evaluate(() => Date.now())).toBe(wallTime);
  });
});

test("手動推進拾取場景可用同一探針觀測稀有掉落", async ({ page }) => {
  await routeProbeFixture(
    page,
    "mine-pickup",
    "tsx",
    '<button id="step">一個物理步</button><div id="game-shell"></div>',
  );
  await page.goto("./hunt-probe-fixture.html?e2e");
  await expect(page.locator("canvas")).toHaveAttribute("data-ready", "true");
  expect((await readHuntProbe(page)).drops).toHaveLength(0);
  await page.keyboard.press("F1");
  await page.getByRole("button", { name: "一個物理步" }).click();
  expect((await readHuntProbe(page)).drops.filter(({ rare }) => rare)).toHaveLength(2);
});
