import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { test } from "./gameplay-test";
import { pauseHuntClock } from "./hunt-clock";

const playTimeLabel = /^遊玩時間 \d+:\d{2}$/;
const exportLabel = "匯出試玩紀錄";

async function setDocumentHidden(page: Page, hidden: boolean) {
  // Chromium keeps delivering frames so this verifies the game's visibility handling.
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

test("試玩時在城鎮與獵場顯示遊玩時間，重整後接續", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await pauseHuntClock(page);
  await page.goto("./?playtest");

  const timer = page.getByText(playTimeLabel);
  await expect(timer).toHaveText("遊玩時間 00:00");
  await page.clock.runFor(1000);
  await expect(timer).toHaveText("遊玩時間 00:01");

  await page.getByRole("button", { name: "裝備工作桌" }).click();
  await page.clock.runFor(1000);
  await expect(timer).toHaveText("遊玩時間 00:02");
  await page.getByRole("button", { name: "返回風車鎮" }).click();

  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(1000);
  await expect(timer).toHaveText("遊玩時間 00:03");

  await page.reload();
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  await expect(timer).toHaveText("遊玩時間 00:03");
  await page.clock.runFor(1000);
  await expect(timer).toHaveText("遊玩時間 00:04");
});

test("狩獵暫停與背景重疊時不計時，回城可下載完整試玩紀錄", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await pauseHuntClock(page);
  await page.goto("./?playtest");

  const timer = page.getByText(playTimeLabel);
  const exportButton = page.getByRole("button", { name: exportLabel });
  await expect(exportButton).toBeVisible();
  await page.clock.runFor(1000);
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(1000);
  await expect(timer).toHaveText("遊玩時間 00:02");
  await expect(exportButton).toHaveCount(0);

  await page.getByRole("button", { name: "暫停", exact: true }).click();
  await page.clock.fastForward(4000);
  await expect(timer).toHaveText("遊玩時間 00:02");
  await setDocumentHidden(page, true);
  await page.clock.fastForward(4000);
  await setDocumentHidden(page, false);
  await page.clock.fastForward(4000);
  await expect(timer).toHaveText("遊玩時間 00:02");

  await page.getByRole("button", { name: "繼續狩獵" }).click();
  await page.clock.runFor(1000);
  await expect(timer).toHaveText("遊玩時間 00:03");
  await setDocumentHidden(page, true);
  await page.clock.fastForward(4000);
  await expect(timer).toHaveText("遊玩時間 00:03");
  await setDocumentHidden(page, false);
  await page.clock.runFor(1000);

  await page.getByRole("button", { name: "返回城鎮" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), exportButton.click()]);
  expect(download.suggestedFilename()).toMatch(/\.json$/);
  expect(JSON.parse(await readFile(await download.path(), "utf8"))).toEqual({
    version: 1,
    playTimeMs: 4000,
    baseLevel: 1,
    jobLevel: 1,
    firsts: {
      firstStatAllocation: null,
      firstJob10: null,
      firstBaseLevelUp: null,
      firstSocketedEquipment: null,
      firstRefine: null,
      firstCard: null,
    },
    kills: {
      "grass-rat": 0,
      "thorn-bee": 0,
      "mine-beetle": 0,
      "cave-bat": 0,
      "tide-guard": 0,
      "temple-priest": 0,
      "temple-gatekeeper": 0,
    },
    groundPlayTimeMs: { "windmill-meadow": 3000, "abandoned-mine": 0, "sunken-temple": 0 },
    townVisits: 1,
  });
});

test("一般入口不顯示遊玩時間和匯出按鈕，也不建立試玩紀錄", async ({ page }) => {
  await pauseHuntClock(page);
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  await expect(page.getByRole("button", { name: exportLabel })).toHaveCount(0);
  await expect(page.getByText(playTimeLabel)).toHaveCount(0);

  await page.clock.runFor(1000);
  await setDocumentHidden(page, true);
  expect(await page.evaluate(() => window.gameplayStorage.getItem("fakero:playtest"))).toBeNull();
});
