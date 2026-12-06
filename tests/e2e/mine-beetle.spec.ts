import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import { abandonedMine } from "../../src/domain/mine";
import { test } from "./gameplay-test";
import { clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

test("新角色可從城鎮選廢棄礦坑，自南側安全區入場並原路回城", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await pauseHuntClock(page);
  await page.goto("./?e2e");
  await page.clock.runFor(500);
  const mine = page.getByRole("region", { name: "廢棄礦坑" });
  await expect(page.getByRole("button", { name: "出發前往風車草原" })).toBeVisible();
  await expect(mine.getByText("建議 Base Lv.3")).toBeVisible();
  await expect(mine.getByText(/礦甲蟲/)).toBeVisible();
  await mine.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
  await page.clock.runFor(100);
  const returnButton = page.getByRole("button", { name: "返回城鎮" });
  await expect(returnButton).toBeVisible();

  let { player } = await readHuntProbe(page);
  await clickWorldPoint(page, abandonedMine, player.world, { x: player.world.x, y: 980 });
  await page.clock.runFor(550);
  await expect(returnButton).toBeHidden();
  ({ player } = await readHuntProbe(page));
  const { x, y, width, height } = abandonedMine.entrance;
  await clickWorldPoint(page, abandonedMine, player.world, { x: x + width / 2, y: y + height / 2 });
  await page.clock.runFor(550);
  await expect(returnButton).toBeVisible();
  await returnButton.click();
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
});

async function readChargeFixture(page: Page) {
  const { monsters, player, healthRatio } = await readHuntProbe(page);
  const [beetle] = monsters;
  if (!beetle) throw new Error("找不到前搖場景的礦甲蟲");
  return { beetle: beetle.world, player: player.world, healthRatio, animation: beetle.animation };
}

test.describe("礦甲蟲的物理接觸", () => {
  test.use({ hasTouch: true });

  test.beforeEach(async ({ page }) => {
    const entry = fileURLToPath(new URL("./fixtures/mine-charge.ts", import.meta.url));
    const bundle = execFileSync("bun", ["build", entry, "--target=browser"], {
      maxBuffer: 8 * 1024 * 1024,
    });
    await page.route("**/mine-fixture.js", (route) =>
      route.fulfill({ contentType: "text/javascript", body: bundle }),
    );
    await page.route("**/mine-fixture.html*", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta charset="utf-8"><button id="windup">前搖</button>
        <button id="settle">結算</button><button id="hold">停留</button>
        <script type="module" src="./mine-fixture.js"></script>`,
      }),
    );
  });

  test("直衝以前搖結束時的路徑判定傷害，礦柱擋下傷害及移動", async ({ page }) => {
    for (const example of [
      { suffix: "", healthRatio: 0.8, x: 555, y: 592.142857 },
      { suffix: "&pillar", healthRatio: 1, x: 541.666667, y: 595 },
    ]) {
      await page.goto(`./mine-fixture.html?e2e${example.suffix}`);
      await expect(async () => {
        expect((await readChargeFixture(page)).beetle).toEqual({ x: 495, y: 605 });
      }).toPass({ timeout: 5000 });
      await page.getByRole("button", { name: "前搖" }).tap();
      const windup = await readChargeFixture(page);
      expect(windup.healthRatio).toBe(1);
      expect(windup.beetle.x).toBe(495);

      for (const action of ["結算", "停留"]) {
        await page.getByRole("button", { name: action }).click();
        const frame = await readChargeFixture(page);
        expect(frame.healthRatio).toBe(example.healthRatio);
        expect(frame.beetle.x).toBeCloseTo(example.x);
        expect(frame.beetle.y).toBeCloseTo(example.y);
      }
    }
  });

  test("前搖結束後才切入直衝路徑會攔住礦甲蟲，角色不扣血", async ({ page }) => {
    for (const example of [
      { crossing: "miss", healthRatio: 1, x: 806.666667 },
      { crossing: "hit", healthRatio: 1, x: 803.636364 },
    ]) {
      await page.goto(`./mine-fixture.html?e2e&crossing=${example.crossing}`);
      await expect(async () => {
        expect((await readChargeFixture(page)).beetle.x).toBe(800);
      }).toPass({ timeout: 5000 });
      await page.getByRole("button", { name: "前搖" }).tap();
      expect((await readChargeFixture(page)).beetle.x).toBe(800);
      await page.getByRole("button", { name: "結算" }).click();
      const frame = await readChargeFixture(page);
      expect(frame.healthRatio).toBe(example.healthRatio);
      expect(frame.beetle.x).toBeCloseTo(example.x);
      expect(frame.animation).toEqual({ key: "attack", frame: 1 });
    }
  });

  test("貼柱滑行時，直衝以放招位置判定傷害，並依實際滑行路徑決定是否停下", async ({ page }) => {
    for (const example of [
      { crossing: "slide-miss", healthRatio: 0.8, x: 786.666667 },
      { crossing: "slide-hit", healthRatio: 0.8, x: 782.879959 },
    ]) {
      await page.goto(`./mine-fixture.html?e2e&crossing=${example.crossing}`);
      await expect(async () => {
        expect((await readChargeFixture(page)).beetle.x).toBe(780);
      }).toPass({ timeout: 5000 });
      await page.getByRole("button", { name: "前搖" }).tap();
      expect((await readChargeFixture(page)).beetle.x).toBe(780);
      await page.getByRole("button", { name: "結算" }).click();
      const frame = await readChargeFixture(page);
      expect(frame.player.y).toBe(733);
      expect(frame.healthRatio).toBe(example.healthRatio);
      expect(frame.beetle.x).toBeCloseTo(example.x);
    }
  });
});
