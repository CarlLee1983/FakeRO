import { expect } from "@playwright/test";
import { abandonedMine, mineBeetle } from "../../src/domain/mine";
import { test } from "./gameplay-test";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { initialMineSave } from "./mine-playthrough";
import { installCharacterSave } from "./saved-character";

test.use({ locale: "zh-TW" });

test("紅藥在 100 ms 內不重複使用，時間一到可再次補血", async ({ page }) => {
  test.setTimeout(60_000);
  const save = { ...initialMineSave, baseLevel: 12 };
  await installCharacterSave(page, save);
  await pauseHuntClock(page);
  await page.goto("./?e2e&seed=168");
  await page.clock.runFor(100);
  await page.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
  await page.clock.runFor(100);
  await clickWorldPoint(page, abandonedMine, abandonedMine.arrival, { x: 800, y: 920 });
  await page.clock.runFor(900);

  const { monsters, player } = await readHuntProbe(page);
  const target = monsters
    .filter(({ kind, onScreen }) => kind === mineBeetle.id && onScreen)
    .sort(
      (a, b) =>
        Math.hypot(a.canvas.x - player.canvas.x, a.canvas.y - player.canvas.y) -
        Math.hypot(b.canvas.x - player.canvas.x, b.canvas.y - player.canvas.y),
    )[0];
  if (!target) throw new Error("找不到礦甲蟲");
  await clickCanvas(page, target.canvas);

  let injured = await readHuntProbe(page);
  for (let tick = 0; tick < 60 && injured.healthRatio === 1; tick += 1) {
    await page.clock.runFor(80);
    injured = await readHuntProbe(page);
  }
  expect(injured.healthRatio).toBeLessThan(1);
  await clickCanvas(page, injured.player.canvas);

  // Take enough damage for the first bottle to leave room for a second.
  for (let tick = 0; tick < 50 && injured.healthRatio > 0.65; tick += 1) {
    await page.clock.runFor(320);
    injured = await readHuntProbe(page);
  }
  expect(injured.healthRatio).toBeGreaterThan(0);
  expect(injured.healthRatio).toBeLessThanOrEqual(0.65);

  await page.keyboard.press("F1");
  await page.clock.runFor(32);
  const first = await readHuntProbe(page);
  expect(first.healthRatio).toBeGreaterThan(injured.healthRatio);
  expect(first.healthRatio).toBeLessThan(1);

  await page.keyboard.press("F1");
  await page.clock.runFor(32);
  expect((await readHuntProbe(page)).healthRatio).toBe(first.healthRatio);

  await page.clock.runFor(64);
  await page.keyboard.press("F1");
  await page.clock.runFor(32);
  expect((await readHuntProbe(page)).healthRatio).toBeGreaterThan(first.healthRatio);
});
