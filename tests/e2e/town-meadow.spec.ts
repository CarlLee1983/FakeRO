import { expect } from "@playwright/test";
import { meadow } from "../../src/domain/meadow";
import { test } from "./gameplay-test";
import { clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

test("新角色出發後可在風車草原走動，並從入口回城", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await pauseHuntClock(page);
  await page.goto("./?e2e");
  await page.clock.runFor(100);

  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Base 經驗" })).toHaveAttribute("max", "30");
  await expect(page.getByRole("progressbar", { name: "Job 經驗" })).toHaveAttribute("max", "20");
  await expect(page.getByText("草鼠、刺蜂")).toBeVisible();
  await expect(page.getByText("鼠尾、草鼠卡、蜂針")).toBeVisible();

  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  const canvas = page.locator("canvas");
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute("width", "960");
  await expect(canvas).toHaveAttribute("height", "540");
  await expect.poll(() => canvas.boundingBox()).toMatchObject({ width: 1200, height: 675 });

  const returnButton = page.getByRole("button", { name: "返回城鎮" });
  await expect(returnButton).toBeVisible();
  let { player } = await readHuntProbe(page);
  await clickWorldPoint(page, meadow, player.world, { x: 420, y: 750 });
  await page.clock.runFor(1100);
  await expect(returnButton).toBeHidden();

  ({ player } = await readHuntProbe(page));
  await clickWorldPoint(page, meadow, player.world, meadow.arrival);
  await page.clock.runFor(1100);
  await expect(returnButton).toBeVisible();
  await returnButton.click();
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
});
