import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { meadow } from "../../src/domain/meadow";
import { saveCharacter } from "../../src/domain/save-format";
import { sunkenTemple } from "../../src/domain/temple";
import { test } from "./gameplay-test";
import { hudPixel } from "./hud-sampler";
import { clickCanvas, clickWorldPoint, pointOnCanvas } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { defeatBeetlesForPickup, routeMinePickupFixture } from "./mine-pickup-fixture";
import { installCharacterSave } from "./saved-character";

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

test("探針觀測風車草原的移動、即時普攻、命中與擊倒", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await pauseHuntClock(page);
  const probeSave = saveCharacter({
    ...createCharacter(),
    stats: { str: 4, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  });
  await installCharacterSave(page, probeSave);
  await page.goto("./?e2e&seed=1");
  await page.clock.runFor(100);
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();

  const start = await readHuntProbe(page);
  expect(start.player.animation.key).toBe("idle");
  const westBank = { x: 365, y: 680 };
  await clickWorldPoint(page, meadow, meadow.arrival, westBank);
  await page.clock.runFor(200);
  const moving = await readHuntProbe(page);
  expect(moving.player.animation.key).toBe("move");
  expect(moving.player.facing).toBe("southeast");
  // The snapshot time is quantized to the last rendered frame.
  expect(Math.abs(moving.timeMs - start.timeMs - 200)).toBeLessThan(17);
  await page.clock.runFor(700);
  const destination = { x: 415, y: 750 };
  await clickWorldPoint(page, meadow, (await readHuntProbe(page)).player.world, destination);

  const center = { x: 480, y: 270 };
  const near = (point: typeof destination, target: typeof destination) =>
    Math.abs(point.x - target.x) < 0.5 && Math.abs(point.y - target.y) < 0.5;
  let before = await readHuntProbe(page);
  // The position and the rendered camera can settle on different frames.
  for (let tick = 0; tick < 32; tick += 1) {
    if (near(before.player.world, destination) && near(before.player.canvas, center)) break;
    await page.clock.runFor(32);
    before = await readHuntProbe(page);
  }
  expect(before.player.world.x).toBeCloseTo(destination.x, 0);
  expect(before.player.world.y).toBeCloseTo(destination.y, 0);
  expect(before.player.canvas.x).toBeCloseTo(center.x, 0);
  expect(before.player.canvas.y).toBeCloseTo(center.y, 0);
  const distance = ({ canvas }: (typeof before.monsters)[number]) =>
    Math.hypot(canvas.x - before.player.canvas.x, canvas.y - before.player.canvas.y);
  const [observed] = before.monsters
    .filter(
      ({ kind, onScreen, canvas }) =>
        kind === "grass-rat" && onScreen && canvas.y > 236 && canvas.y < 460,
    )
    .sort((a, b) => distance(a) - distance(b));
  if (!observed) throw new Error("探針沒有找到畫面上的草鼠");
  expect(observed.windup).toBeNull();

  await clickCanvas(page, observed.canvas);
  let frame = await readHuntProbe(page);
  for (let tick = 0; tick < 24 && frame.player.animation.key !== "attack"; tick += 1) {
    await page.clock.runFor(25);
    frame = await readHuntProbe(page);
  }
  const attacking = frame.monsters.find(({ id }) => id === observed.id);
  if (!attacking) throw new Error("探針沒有找到鎖定的草鼠");
  expect(attacking.windup).toBeNull();
  expect(attacking.flashing).toBe(false);
  expect(frame.player.animation).toEqual({ key: "attack", frame: 0 });
  const hasHit = (snapshot: typeof frame) =>
    snapshot.damageNumbers.some(
      ({ target, value }) => target === observed.id && typeof value === "number",
    );
  expect(hasHit(frame)).toBe(false);
  for (let tick = 0; tick < 12 && !hasHit(frame); tick += 1) {
    await page.clock.runFor(16);
    frame = await readHuntProbe(page);
  }
  expect(frame.player.animation).toEqual({ key: "attack", frame: 1 });
  expect(frame.monsters.find(({ id }) => id === observed.id)?.flashing).toBe(true);
  const hit = frame.damageNumbers.find(
    ({ target, value }) => target === observed.id && typeof value === "number",
  );
  expect(hit).toMatchObject({ target: observed.id, value: expect.any(Number) });
  if (!hit) throw new Error("探針沒有找到草鼠的傷害數字");
  expect(hit.appearedAtMs).toBeGreaterThan(before.timeMs);
  expect(hit.appearedAtMs).toBeLessThanOrEqual(frame.timeMs);
  await page.evaluate((id) => {
    const snapshot = window.__huntProbe?.();
    const monster = snapshot?.monsters.find((candidate) => candidate.id === id);
    const damage = snapshot?.damageNumbers.find(({ target }) => target === id);
    if (!snapshot || !monster || !damage) throw new Error("找不到可驗證的場景快照");
    Reflect.set(snapshot.player.world, "x", 0);
    Reflect.set(monster.world, "x", 99);
    Reflect.set(damage, "value", 99);
    Reflect.set(snapshot.monsters, "length", 0);
  }, observed.id);
  expect(await readHuntProbe(page)).toEqual(frame);

  await page.clock.runFor(760);
  const aftermath = await readHuntProbe(page);
  const containsFirstHit = (snapshot: typeof frame) =>
    snapshot.damageNumbers.some(({ appearedAtMs }) => appearedAtMs === hit.appearedAtMs);
  expect(containsFirstHit(aftermath)).toBe(true);
  await page.clock.runFor(170);
  expect(containsFirstHit(await readHuntProbe(page))).toBe(false);

  const defeatedActor = async () =>
    (await readHuntProbe(page)).monsters.find(({ id }) => id === observed.id);
  let defeated = await defeatedActor();
  for (let tick = 0; tick < 20 && defeated?.animation.key !== "death"; tick += 1) {
    await page.clock.runFor(100);
    defeated = await defeatedActor();
  }
  expect(defeated?.animation.key).toBe("death");
  expect(defeated?.windup).toBeNull();
  expect(defeated?.onScreen).toBe(true);
  await page.clock.runFor(200);
  expect((await defeatedActor())?.animation.frame).toBeGreaterThan(0);
});

test("祭司完成前搖後維持出手動畫與鎖定朝向", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await pauseHuntClock(page);
  await page.goto("./?e2e&seed=7");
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
  const facing = priest.facing;

  for (let tick = 0; tick < 45 && priest?.windup; tick += 1) {
    await page.clock.runFor(25);
    priest = await southwestPriest();
  }
  if (!priest) throw new Error("找不到祭司");
  expect(priest.windup).toBeNull();
  expect(priest.animation.key).toBe("attack");
  expect(priest.facing).toBe(facing);
  for (let tick = 0; tick < 32 && priest.animation.key === "attack"; tick += 1) {
    await page.clock.runFor(16);
    const next = await southwestPriest();
    if (!next) throw new Error("找不到祭司");
    priest = next;
  }
  expect(priest.animation.key).not.toBe("attack");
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

const templeOverlayControls = `<style>
  body { margin: 0; }
  #game { width: 100vw; height: 100vh; }
  #controls { position: absolute; z-index: 1; }
</style>
<div id="controls">
  <button data-frames="18">前搖</button>
  <button data-frames="49">直射</button>
  <button data-frames="13">淡出</button>
  <button data-frames="34">再推進</button>
</div>
<div id="game"></div>`;

for (const { name, viewport, hasTouch } of [
  { name: "桌面", viewport: { width: 960, height: 540 }, hasTouch: false },
  { name: "橫向觸控", viewport: { width: 844, height: 390 }, hasTouch: true },
]) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch });

    test("前搖、扇掃範圍與直射確實畫在獵場", async ({ page }) => {
      await routeProbeFixture(page, "temple-overlays", "ts", templeOverlayControls);
      await page.goto("./hunt-probe-fixture.html");
      await expect(page.locator("#game")).toHaveAttribute("data-ready", "true");

      // Samples are hunt-canvas logical pixels (camera scroll is already baked into rendering).
      const pixel = async (x: number, y: number) =>
        page.screenshot({
          scale: "css",
          clip: { ...(await pointOnCanvas(page, { x, y })), width: 1, height: 1 },
        });
      const line = () => pixel(435, 210);
      const besideLine = () => pixel(435, 234);
      const insideSweep = () => pixel(475, 280);
      const pastSweepRange = () => pixel(500, 290);
      const pastSweepAngle = () => pixel(415, 300);
      const floor = {
        line: await line(),
        besideLine: await besideLine(),
        insideSweep: await insideSweep(),
        pastSweepRange: await pastSweepRange(),
        pastSweepAngle: await pastSweepAngle(),
      };

      const advance = (name: string) => {
        const control = page.getByRole("button", { name, exact: true });
        return hasTouch ? control.tap() : control.click();
      };
      await test.step("前搖線亮起", async () => {
        await advance("前搖");
        expect(await line()).not.toEqual(floor.line);
        expect(await besideLine()).toEqual(floor.besideLine);
      });
      await test.step("直射出現後淡出", async () => {
        const windup = await line();
        await advance("直射");
        expect(await line()).not.toEqual(floor.line);
        expect(await line()).not.toEqual(windup);
        expect(await besideLine()).toEqual(floor.besideLine);

        await advance("淡出");
        expect(await line()).toEqual(floor.line);
      });
      await test.step("扇掃只填滿扇形範圍", async () => {
        await advance("再推進");
        expect(await insideSweep()).not.toEqual(floor.insideSweep);
        expect(await pastSweepRange()).toEqual(floor.pastSweepRange);
        expect(await pastSweepAngle()).toEqual(floor.pastSweepAngle);
        await advance("再推進");
        expect(await insideSweep()).toEqual(floor.insideSweep);
      });
    });

    test("守門者的前搖與直射穿過血量條時仍看得見", async ({ page }) => {
      await routeProbeFixture(page, "temple-overlays", "ts", templeOverlayControls);
      await page.goto("./hunt-probe-fixture.html?across-hud");
      await expect(page.locator("#game")).toHaveAttribute("data-ready", "true");

      // The boss aims north through the middle of the full health bar.
      const advance = (name: string) => {
        const control = page.getByRole("button", { name, exact: true });
        return hasTouch ? control.tap() : control.click();
      };
      const center = () => hudPixel(page, 480, 42);
      const besideBeam = () => hudPixel(page, 500, 42);
      const health = [216, 87, 74, 255];
      expect(await center()).toEqual(health);

      await advance("前搖");
      const windup = await center();
      expect(windup).not.toEqual(health);
      expect(await besideBeam()).toEqual(health);

      await advance("直射");
      const beam = await center();
      expect(beam).not.toEqual(windup);
      expect(beam).not.toEqual(health);
      expect(await besideBeam()).toEqual(health);

      await advance("淡出");
      expect(await center()).toEqual(health);
    });
  });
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
    await expect(canvas).toHaveAttribute("data-health", "生命 50 / 50");
    expect(await page.evaluate(() => "__huntProbe" in window)).toBe(false);

    await page.goto("./hunt-probe-fixture.html?e2e");
    await page.clock.runFor(100);
    await expect(canvas).toHaveAttribute("data-health", "生命 50 / 50");
    const start = await readHuntProbe(page);
    const wallTime = await page.evaluate(() => Date.now());
    await page.getByRole("button", { name: "前搖" }).tap();
    const windup = await readHuntProbe(page);
    expect(windup.timeMs - start.timeMs).toBeCloseTo(817 + 4 * (1000 / 60));
    expect(windup.damageNumbers.filter(({ target }) => target === "player")).toHaveLength(0);

    await page.getByRole("button", { name: "結算" }).tap();
    const attack = await readHuntProbe(page);
    const impact = {
      target: "player",
      value: 10,
      appearedAtMs: attack.timeMs,
    };
    expect(attack.damageNumbers).toContainEqual(impact);
    const hold = page.getByRole("button", { name: "停留" });
    for (let count = 0; count < 5; count += 1) await hold.tap();
    const expired = await readHuntProbe(page);
    expect(expired.timeMs - attack.timeMs).toBeGreaterThanOrEqual(900);
    expect(expired.damageNumbers).not.toContainEqual(impact);
    expect(await page.evaluate(() => Date.now())).toBe(wallTime);
  });
});

test("手動推進拾取場景可用同一探針觀測稀有掉落", async ({ page, hasTouch }) => {
  await routeMinePickupFixture(page);
  await page.goto("./pickup-fixture.html?e2e");
  await expect(page.locator("canvas")).toHaveAttribute("data-ready", "true");
  expect((await readHuntProbe(page)).drops).toHaveLength(0);
  await defeatBeetlesForPickup(page, hasTouch);
  expect((await readHuntProbe(page)).drops.filter(({ rare }) => rare)).toHaveLength(2);
});
