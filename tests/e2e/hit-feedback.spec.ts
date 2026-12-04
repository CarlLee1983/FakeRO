import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { meadow, type Point } from "../../src/domain/meadow";
import { sunkenTemple } from "../../src/domain/temple";
import { hudRegion } from "./hud-sampler";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

type HuntFrame = Awaited<ReturnType<typeof readHuntProbe>>;

async function nextFrameWhile(page: Page, waiting: (frame: HuntFrame) => boolean) {
  let frame = await readHuntProbe(page);
  for (let tick = 0; tick < 125 && waiting(frame); tick += 1) {
    await page.clock.runFor(16);
    frame = await readHuntProbe(page);
  }
  expect(waiting(frame), "找不到符合條件的獵場影格").toBe(false);
  return frame;
}

async function startMeadow(page: Page) {
  await pauseHuntClock(page);
  await page.addInitScript(() => {
    let seed = 1;
    Math.random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return (seed >>> 0) / 2 ** 32;
    };
  });
  await page.goto("./?e2e");
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();
}

test.describe("桌面打擊回饋", () => {
  test.use({ viewport: { width: 960, height: 540 } });

  test("普攻先結算，命中幀顯示整隻閃白和傷害數字", async ({ page }) => {
    await startMeadow(page);
    await clickWorldPoint(page, meadow, meadow.arrival, { x: 415, y: 750 });
    await page.clock.runFor(1300);
    const before = await readHuntProbe(page);
    const distance = ({ canvas }: HuntFrame["monsters"][number]) =>
      Math.hypot(canvas.x - before.player.canvas.x, canvas.y - before.player.canvas.y);
    const [rat] = before.monsters
      .filter(
        ({ kind, onScreen, canvas }) =>
          kind === "grass-rat" && onScreen && canvas.y > 236 && canvas.y < 460,
      )
      .sort((a, b) => distance(a) - distance(b));
    if (!rat) throw new Error("畫面上找不到草鼠");
    await clickCanvas(page, rat.canvas);

    const actor = (frame: HuntFrame) => frame.monsters.find(({ id }) => id === rat.id);
    const numbers = (frame: HuntFrame) =>
      frame.damageNumbers.filter(({ target }) => target === rat.id);
    const settled = await nextFrameWhile(page, (frame) => !actor(frame)?.injured);
    expect(settled.player.animation.key).toBe("attack");
    expect(actor(settled)?.flashing).toBe(false);
    expect(numbers(settled)).toHaveLength(0);

    await page.getByRole("button", { name: "暫停", exact: true }).click();
    await page.clock.runFor(34);
    const paused = await readHuntProbe(page);
    await page.clock.runFor(350);
    expect(await readHuntProbe(page)).toEqual(paused);
    await page.getByRole("button", { name: "繼續狩獵" }).click();

    const beforeContact = await nextFrameWhile(page, (frame) => frame.timeMs - settled.timeMs < 90);
    expect(beforeContact.timeMs - settled.timeMs).toBeLessThan(110);
    expect(actor(beforeContact)?.flashing).toBe(false);
    expect(numbers(beforeContact)).toHaveLength(0);

    const contact = await nextFrameWhile(page, (frame) => !numbers(frame).length);
    expect(contact.timeMs - settled.timeMs).toBeGreaterThanOrEqual(110);
    expect(contact.timeMs - settled.timeMs).toBeLessThan(127);
    expect(contact.player.animation).toEqual({ key: "attack", frame: 1 });
    expect(actor(contact)?.flashing).toBe(true);
    expect(numbers(contact)).toEqual([
      { target: rat.id, value: expect.any(Number), appearedAtMs: contact.timeMs },
    ]);

    const restored = await nextFrameWhile(page, (frame) => actor(frame)?.flashing === true);
    expect(restored.timeMs - contact.timeMs).toBeGreaterThanOrEqual(120);
    expect(restored.timeMs - contact.timeMs).toBeLessThan(137);

    const firstNumber = (frame: HuntFrame) =>
      numbers(frame).some(({ appearedAtMs }) => appearedAtMs === contact.timeMs);
    const expired = await nextFrameWhile(page, firstNumber);
    expect(expired.timeMs - contact.timeMs).toBeGreaterThanOrEqual(900);
    expect(expired.timeMs - contact.timeMs).toBeLessThan(917);
  });
});

test("固定種子的普攻顯示 Miss、Lucky 與爆擊數字", async ({ page }) => {
  await pauseHuntClock(page);
  await routeHitFixture(page);
  await page.goto("./hit-feedback-fixture.html?e2e&seed=172");
  await page.clock.runFor(100);
  await expect(page.locator("#game")).toHaveAttribute("data-ready", "true");

  const seen = { miss: false, lucky: false, critical: false };
  for (let turn = 0; turn < 10; turn += 1) {
    await page.getByRole("button", { name: "普攻", exact: true }).click();
    await page.clock.runFor(600);
    for (const result of (await readHuntProbe(page)).damageNumbers) {
      if (result.value === "Miss" && result.target === 0) seen.miss = true;
      if (result.value === "Lucky" && result.target === "player") seen.lucky = true;
      if (result.critical && typeof result.value === "number") seen.critical = true;
    }
    if (Object.values(seen).every(Boolean)) break;
  }
  expect(seen).toEqual({ miss: true, lucky: true, critical: true });
});

test("同一段 Playwright 時鐘內，AGI 20 的初心者比 AGI 1 多出手一次", async ({ page }) => {
  await pauseHuntClock(page);
  await routeHitFixture(page);

  const countAttacks = async (agi: number) => {
    await page.goto(`./hit-feedback-fixture.html?e2e&agi=${agi}`);
    await page.clock.runFor(100);
    await expect(page.locator("#game")).toHaveAttribute("data-ready", "true");
    await page.clock.runFor(34);
    await page.getByRole("button", { name: "連續普攻" }).click();
    const first = await nextFrameWhile(page, (frame) => frame.damageNumbers.length === 0);
    const count = new Set(first.damageNumbers.map(({ appearedAtMs }) => appearedAtMs));
    await page.clock.runFor(1250);
    const later = await readHuntProbe(page);
    for (const { appearedAtMs } of later.damageNumbers) count.add(appearedAtMs);
    expect(later.timeMs - first.timeMs).toBeGreaterThanOrEqual(1234);
    expect(later.timeMs - first.timeMs).toBeLessThanOrEqual(1266);
    return count.size;
  };

  expect(await countAttacks(1)).toBe(1);
  expect(await countAttacks(20)).toBe(2);
});

test("祭司在普攻範圍內被立柱遮擋時不出手，走出遮擋才扣血", async ({ page }) => {
  await pauseHuntClock(page);
  await routeHitFixture(page);
  await page.goto("./hit-feedback-fixture.html?e2e&priest");
  await page.clock.runFor(100);
  await expect(page.locator("#game")).toHaveAttribute("data-ready", "true");
  await page.clock.runFor(34);
  const start = await readHuntProbe(page);
  const caster = start.monsters[0];
  if (!caster) throw new Error("缺少固定位置的祭司");
  expect(caster.kind).toBe("temple-priest");
  expect(
    Math.hypot(caster.world.x - start.player.world.x, caster.world.y - start.player.world.y),
  ).toBeLessThan(320);

  await page.clock.runFor(4100);
  const blocked = await readHuntProbe(page);
  expect(blocked.healthRatio).toBe(1);
  expect(blocked.damageNumbers).toEqual([]);
  expect(blocked.monsters[0]?.windup).toBeNull();
  await clickWorldPoint(page, sunkenTemple, blocked.player.world, { x: 640, y: 435 });
  await page.clock.runFor(700);
  const exposed = await readHuntProbe(page);
  expect(exposed.healthRatio).toBeLessThan(1);
  expect(exposed.damageNumbers).toContainEqual(
    expect.objectContaining({ target: "player", value: expect.any(Number) }),
  );
});

async function routeHitFixture(page: Page) {
  const entry = fileURLToPath(new URL("./fixtures/hit-feedback.ts", import.meta.url));
  const bundle = execFileSync("bun", ["build", entry, "--target=browser"], {
    maxBuffer: 8 * 1024 * 1024,
  });
  await page.route("**/hit-feedback-fixture.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: bundle }),
  );
  await page.route("**/hit-feedback-fixture.html*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html>
        <meta charset="utf-8">
        <style>
          body { margin: 0; }
          #game { width: 100vw; height: 100vh; }
          nav { position: absolute; z-index: 1; }
        </style>
        <nav>
          <button id="basic">普攻</button><button id="hold">連續普攻</button>
          <button id="spin">迴旋斬</button>
          <button id="combo">同時攻擊</button>
          <button id="approach">走近草鼠</button>
          <button id="exit">離開獵場</button>
          <button id="start">重新出發</button>
        </nav>
        <div id="game"></div>
        <script type="module" src="./hit-feedback-fixture.js"></script>`,
    }),
  );
}

async function observeAudioPlayback(page: Page) {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      if (!this.buffer || this.context.state !== "running") return;
      const { dataset } = document.documentElement;
      // The three Kenney WAVs have distinct lengths after decoding.
      dataset.audio = `${dataset.audio ?? ""}${Math.round(this.buffer.duration * 1000)},`;
    };
  });
}

function playedSounds(page: Page) {
  return page.evaluate(() =>
    (document.documentElement.dataset.audio ?? "").split(",").filter(Boolean).map(Number),
  );
}

async function whitePixels(page: Page, { x, y }: Point) {
  const clip = await hudRegion(page, x - 14, y - 29, 28, 29);
  const image = (await page.screenshot({ scale: "css", clip })).toString("base64");
  return page.evaluate(async (png) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${png}`)).blob(),
    );
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
    if (!context) throw new Error("無法取樣草鼠精靈");
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    bitmap.close();
    let white = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 255 && data[i + 1] === 255 && data[i + 2] === 255) white += 1;
    }
    return white;
  }, image);
}

for (const { name, viewport, hasTouch, renderer } of [
  { name: "桌面", viewport: { width: 960, height: 540 }, hasTouch: false, renderer: "" },
  {
    name: "橫向觸控",
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    renderer: "&canvas",
  },
]) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch });

    test("迴旋斬逐隻顯示閃白，補生不留舊閃白，並播放三種音效", async ({ page }) => {
      await pauseHuntClock(page);
      await routeHitFixture(page);
      await observeAudioPlayback(page);
      await page.goto(`./hit-feedback-fixture.html?e2e${renderer}`);
      await page.clock.runFor(100);
      await expect(page.locator("#game")).toHaveAttribute("data-ready", "true");
      await page.clock.runFor(34);
      const press = (name: string) => {
        const button = page.getByRole("button", { name, exact: true });
        return hasTouch ? button.tap() : button.click();
      };

      const [sturdy, fragile] = (await readHuntProbe(page)).monsters;
      if (!sturdy || !fragile) throw new Error("找不到兩隻固定位置的草鼠");
      expect(await whitePixels(page, sturdy.canvas)).toBeLessThan(10);
      const monster = (frame: HuntFrame, id: number) => frame.monsters.find((m) => m.id === id);
      const flashed = (frame: HuntFrame, id: number) => monster(frame, id)?.flashing ?? false;

      await press("普攻");
      const basic = await nextFrameWhile(page, (frame) => !monster(frame, sturdy.id)?.injured);
      expect(basic.damageNumbers).toHaveLength(0);
      expect(await playedSounds(page)).toEqual([]);

      await page.clock.runFor(34);
      await press("迴旋斬");
      const spin = await nextFrameWhile(
        page,
        (frame) => monster(frame, fragile.id)?.animation.key !== "death",
      );
      expect(spin.damageNumbers).toHaveLength(0);
      expect(flashed(spin, fragile.id)).toBe(false);

      const first = await nextFrameWhile(page, (frame) => !frame.damageNumbers.length);
      expect(first.timeMs - basic.timeMs).toBeGreaterThanOrEqual(110);
      expect(first.timeMs - basic.timeMs).toBeLessThan(127);
      expect(first.player.animation).toEqual({ key: "attack", frame: 1 });
      expect(first.damageNumbers).toEqual([
        { target: sturdy.id, value: 8, appearedAtMs: first.timeMs },
      ]);
      expect(flashed(first, sturdy.id)).toBe(true);
      expect(flashed(first, fragile.id)).toBe(false);
      expect(await whitePixels(page, sturdy.canvas)).toBeGreaterThan(50);
      expect((await playedSounds(page)).filter((ms) => ms === 240)).toHaveLength(1);

      const combined = await nextFrameWhile(page, (frame) => frame.damageNumbers.length < 3);
      expect(combined.timeMs - spin.timeMs).toBeGreaterThanOrEqual(110);
      expect(combined.timeMs - spin.timeMs).toBeLessThan(127);
      expect(combined.player.animation).toEqual({ key: "attack", frame: 1 });
      expect(combined.damageNumbers).toEqual([
        { target: sturdy.id, value: 8, appearedAtMs: first.timeMs },
        { target: sturdy.id, value: 25, appearedAtMs: combined.timeMs },
        { target: fragile.id, value: 25, appearedAtMs: combined.timeMs },
      ]);
      expect(flashed(combined, sturdy.id)).toBe(true);
      expect(flashed(combined, fragile.id)).toBe(true);
      expect(await whitePixels(page, fragile.canvas)).toBeGreaterThan(20);
      // The deterministic lethal hit leaves one ordinary drop and one card in pickup range.
      expect(combined.drops).toHaveLength(0);
      expect((await playedSounds(page)).filter((ms) => ms === 290)).toHaveLength(2);

      const respawned = await nextFrameWhile(
        page,
        (frame) => monster(frame, fragile.id)?.animation.key === "death",
      );
      expect(respawned.timeMs - combined.timeMs).toBeLessThan(120);
      expect(flashed(respawned, sturdy.id)).toBe(true);
      expect(flashed(respawned, fragile.id)).toBe(false);
      expect(monster(respawned, fragile.id)?.injured).toBe(false);
      expect(await whitePixels(page, fragile.canvas)).toBeLessThan(10);

      const pastFirstFlash = await nextFrameWhile(
        page,
        (frame) => frame.timeMs < first.timeMs + 120,
      );
      expect(flashed(pastFirstFlash, sturdy.id)).toBe(true);
      const restored = await nextFrameWhile(page, (frame) => flashed(frame, sturdy.id));
      expect(restored.timeMs - combined.timeMs).toBeGreaterThanOrEqual(120);
      expect(restored.timeMs - combined.timeMs).toBeLessThan(137);
      expect(await whitePixels(page, sturdy.canvas)).toBeLessThan(10);

      await press("走近草鼠");
      const hurt = await nextFrameWhile(page, (frame) => frame.healthRatio === 1);
      expect(hurt.damageNumbers).toContainEqual({
        target: "player",
        value: 3,
        appearedAtMs: hurt.timeMs,
      });
      expect(hurt.player.flashing).toBe(false);
      expect(await playedSounds(page)).toEqual([290, 290, 240, 415]);

      const expired = await nextFrameWhile(page, (frame) =>
        frame.damageNumbers.some(({ appearedAtMs }) => appearedAtMs === combined.timeMs),
      );
      expect(expired.timeMs - combined.timeMs).toBeGreaterThanOrEqual(900);
      expect(expired.timeMs - combined.timeMs).toBeLessThan(917);
    });

    test("同一物理步的普攻與迴旋斬同步顯示在出手第 2 幀", async ({ page }) => {
      await pauseHuntClock(page);
      await routeHitFixture(page);
      await page.goto(`./hit-feedback-fixture.html?e2e${renderer}`);
      await page.clock.runFor(100);
      await expect(page.locator("#game")).toHaveAttribute("data-ready", "true");
      await page.clock.runFor(34);
      const combo = page.getByRole("button", { name: "同時攻擊" });
      if (hasTouch) await combo.tap();
      else await combo.click();

      const settled = await nextFrameWhile(
        page,
        (frame) => !frame.monsters.some(({ animation }) => animation.key === "death"),
      );
      expect(settled.player.animation).toEqual({ key: "attack", frame: 0 });
      expect(settled.monsters.every(({ injured, flashing }) => injured && !flashing)).toBe(true);
      expect(settled.damageNumbers).toHaveLength(0);

      const contact = await nextFrameWhile(page, (frame) => !frame.damageNumbers.length);
      expect(contact.player.animation).toEqual({ key: "attack", frame: 1 });
      expect(contact.timeMs - settled.timeMs).toBeGreaterThanOrEqual(110);
      expect(contact.timeMs - settled.timeMs).toBeLessThan(127);
      expect(contact.damageNumbers).toEqual([
        { target: 0, value: 8, appearedAtMs: contact.timeMs },
        { target: 0, value: 25, appearedAtMs: contact.timeMs },
        { target: 1, value: 25, appearedAtMs: contact.timeMs },
      ]);
      expect(contact.monsters.every(({ flashing }) => flashing)).toBe(true);
    });

    test("重新出發時清除上一趟已顯示及等候中的命中", async ({ page }) => {
      await pauseHuntClock(page);
      await routeHitFixture(page);
      await observeAudioPlayback(page);
      await page.goto(`./hit-feedback-fixture.html?e2e${renderer}`);
      await page.clock.runFor(100);
      await expect(page.locator("#game")).toHaveAttribute("data-ready", "true");
      await page.clock.runFor(34);
      const press = (name: string) => {
        const button = page.getByRole("button", { name, exact: true });
        return hasTouch ? button.tap() : button.click();
      };
      await press("迴旋斬");
      const active = await nextFrameWhile(page, (frame) => !frame.damageNumbers.length);
      expect(active.damageNumbers).toHaveLength(2);
      expect(active.monsters.every(({ flashing }) => flashing)).toBe(true);
      await press("普攻");
      const swinging = await nextFrameWhile(page, ({ player }) => player.animation.frame !== 0);
      expect(swinging.player.animation).toEqual({ key: "attack", frame: 0 });
      expect(swinging.damageNumbers).toEqual(active.damageNumbers);

      await press("離開獵場");
      await page.clock.runFor(17);
      expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
      await press("重新出發");
      await page.clock.runFor(210);
      const nextHunt = await readHuntProbe(page);
      expect(nextHunt.damageNumbers).toHaveLength(0);
      expect(nextHunt.monsters.every(({ injured, flashing }) => !injured && !flashing)).toBe(true);
      expect(await playedSounds(page)).toEqual([290, 290]);
    });
  });
}
