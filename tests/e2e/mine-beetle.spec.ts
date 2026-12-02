import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { keyboardMove, pauseHuntClock } from "./hunt-clock";

test("新角色可從城鎮選廢棄礦坑，自南側安全區入場並原路回城", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await pauseHuntClock(page);
  await page.goto("./");
  await page.clock.runFor(500);
  const mine = page.getByRole("region", { name: "廢棄礦坑" });
  await expect(page.getByRole("button", { name: "出發前往風車草原" })).toBeVisible();
  await expect(mine.getByText("建議 Base Lv.3")).toBeVisible();
  await expect(mine.getByText(/礦甲蟲/)).toBeVisible();
  await mine.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
  await page.clock.runFor(100);
  const returnButton = page.getByRole("button", { name: "返回城鎮" });
  await expect(returnButton).toBeVisible();

  const move = keyboardMove(page, (ms) => page.clock.runFor(ms));
  await move({ x: 0, y: -1, ms: 550 });
  await expect(returnButton).toBeHidden();
  await move({ x: 0, y: 1, ms: 550 });
  await expect(returnButton).toBeVisible();
  await returnButton.click();
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
});

test.describe("礦甲蟲的物理接觸", () => {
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

  test("同一場景的礦甲蟲衝鋒先碰角色則扣血停下，有柱則停在柱前且保護角色", async ({ page }) => {
    const canvas = page.locator("canvas");
    for (const example of [
      { suffix: "", health: "生命 89 / 100", x: 555, y: 592.142857 },
      { suffix: "?pillar", health: "生命 100 / 100", x: 541.666667, y: 595 },
    ]) {
      await page.goto(`./mine-fixture.html${example.suffix}`);
      await expect(canvas).toHaveAttribute("data-beetle-x", "495");
      await expect(canvas).toHaveAttribute("data-beetle-y", "605");
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "前搖" }).click();
      await expect(canvas).toHaveAttribute("data-health", "生命 100 / 100");
      await expect(canvas).toHaveAttribute("data-beetle-x", "495");

      await page.getByRole("button", { name: "結算" }).click();
      await expect(canvas).toHaveAttribute("data-health", example.health);
      expect(Number(await canvas.getAttribute("data-beetle-x"))).toBeCloseTo(example.x);
      expect(Number(await canvas.getAttribute("data-beetle-y"))).toBeCloseTo(example.y);

      await page.getByRole("button", { name: "停留" }).click();
      await expect(canvas).toHaveAttribute("data-health", example.health);
      expect(Number(await canvas.getAttribute("data-beetle-x"))).toBeCloseTo(example.x);
      expect(Number(await canvas.getAttribute("data-beetle-y"))).toBeCloseTo(example.y);
    }
  });

  test("相同 60 Hz 物理步中，角色只有在同時相交時才被衝鋒命中", async ({ page }) => {
    const canvas = page.locator("canvas");
    for (const example of [
      { crossing: "miss", health: "生命 100 / 100", x: 806.666667 },
      { crossing: "hit", health: "生命 89 / 100", x: 803.636364 },
    ]) {
      await page.goto(`./mine-fixture.html?crossing=${example.crossing}`);
      await expect(canvas).toHaveAttribute("data-beetle-x", "800");
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "前搖" }).click();
      await expect(canvas).toHaveAttribute("data-beetle-x", "800");
      await page.getByRole("button", { name: "結算" }).click();
      await expect(canvas).toHaveAttribute("data-health", example.health);
      expect(Number(await canvas.getAttribute("data-beetle-x"))).toBeCloseTo(example.x);
    }
  });

  test("貼著礦柱滑行時，以碰柱前後的實際路徑判定是否接觸衝鋒", async ({ page }) => {
    const canvas = page.locator("canvas");
    for (const example of [
      { crossing: "slide-miss", health: "生命 100 / 100", x: 786.666667 },
      { crossing: "slide-hit", health: "生命 89 / 100", x: 782.879959 },
    ]) {
      await page.goto(`./mine-fixture.html?crossing=${example.crossing}`);
      await expect(canvas).toHaveAttribute("data-beetle-x", "780");
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "前搖" }).click();
      await expect(canvas).toHaveAttribute("data-beetle-x", "780");
      await page.getByRole("button", { name: "結算" }).click();
      await expect(canvas).toHaveAttribute("data-player-y", "733");
      await expect(canvas).toHaveAttribute("data-health", example.health);
      expect(Number(await canvas.getAttribute("data-beetle-x"))).toBeCloseTo(example.x);
    }
  });
});
