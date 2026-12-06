import { expect } from "@playwright/test";
import { test } from "./gameplay-test";
import { clickCanvas } from "./hunt-canvas";
import { approachMeadowRats, nearestMeadowRat, pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

test.use({ locale: "zh-TW" });

test("玩家以鍵盤逐頁設定存點，結束對話時回到 NPC 按鈕", async ({ page }) => {
  await page.goto("./");
  const entry = page.getByRole("button", { name: "存點 NPC" });
  await entry.focus();
  await page.keyboard.press("Enter");

  const dialogue = page.getByRole("dialog", { name: "存點 NPC" });
  await expect(dialogue).toBeVisible();
  await expect(dialogue.getByRole("button", { name: "設定存點" })).toHaveCount(0);
  await expect(dialogue.getByRole("button", { name: "下一頁" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialogue.getByRole("button", { name: "離開" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialogue.getByRole("button", { name: "設定存點" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialogue.getByRole("status")).toHaveText("風車鎮已設為存點。");
  await page.keyboard.press("Enter");
  await expect(dialogue).toBeHidden();
  await expect(entry).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialogue).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialogue).toBeHidden();
  await expect(entry).toBeFocused();
});

test("玩家從城鎮 NPC 對話進入既有商店與鐵匠服務", async ({ page }) => {
  await page.goto("./");
  for (const [name, service, heading] of [
    ["商店", "查看商品", "商店"],
    ["鐵匠", "開啟裝備工作桌", "裝備清單"],
  ]) {
    const entry = page.getByRole("button", { name, exact: true });
    await entry.click();
    const dialogue = page.getByRole("dialog", { name, exact: true });
    await dialogue.getByRole("button", { name: "下一頁" }).click();
    await dialogue.getByRole("button", { name: service }).click();
    await expect(dialogue).toBeHidden();
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    await page.getByRole("button", { name: "返回風車鎮" }).click();
    await expect(entry).toBeFocused();
  }
});

test("窄幅桌機的任務日誌不會蓋住擊殺進度提示", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 540 });
  await pauseHuntClock(page);
  await page.goto("./?e2e&seed=168");
  const medic = page.getByRole("dialog", { name: "醫護" });
  await page.getByRole("button", { name: "醫護" }).click();
  await medic.getByRole("button", { name: "下一頁" }).click();
  await medic.getByRole("button", { name: "接受任務" }).click();
  await medic.getByRole("button", { name: "離開" }).click();
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  await approachMeadowRats(page);
  await clickCanvas(page, (await nearestMeadowRat(page)).rat);
  await page.getByRole("button", { name: "任務日誌" }).click();
  const journal = page.getByRole("dialog", { name: "任務日誌" });
  await expect(journal).toBeVisible();
  const notice = page.getByRole("status").getByText("急救：擊倒草鼠 1/5", { exact: true });
  // Advance the paused game clock without real-time polling delays between combat steps.
  for (let elapsed = 0; elapsed < 15_000 && (await notice.count()) === 0; elapsed += 300) {
    await page.clock.runFor(300);
  }
  await expect(notice).toHaveCount(1);

  await expect(notice).toHaveCSS("pointer-events", "none");
  const panel = await journal.boundingBox();
  if (!panel) throw new Error("找不到任務日誌");
  const layering = await notice.evaluate((element, panel) => {
    const box = element.getBoundingClientRect();
    const left = Math.max(box.left, panel.x);
    const right = Math.min(box.right, panel.x + panel.width);
    const top = Math.max(box.top, panel.y);
    const bottom = Math.min(box.bottom, panel.y + panel.height);
    if (left >= right || top >= bottom) return "沒有交疊區域";
    // Make this pointer-transparent notice visible to hit testing without changing paint order.
    element.style.pointerEvents = "auto";
    try {
      return element.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
        ? "提示在上層"
        : "提示被遮住";
    } finally {
      element.style.removeProperty("pointer-events");
    }
  }, panel);
  expect(layering).toBe("提示在上層");
});

test.describe("手機橫向", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  test("從獵場頂部檢視任務日誌時戰況持續推進", async ({ page }) => {
    await pauseHuntClock(page);
    await page.goto("./?e2e");
    await page.getByRole("button", { name: "出發前往風車草原" }).tap();
    await page.clock.runFor(100);
    await page.getByRole("button", { name: "任務日誌" }).tap();

    const journal = page.getByRole("dialog", { name: "任務日誌" });
    await expect(journal).toBeVisible();
    await expect(journal.getByRole("heading", { name: "進行中" })).toBeVisible();
    await expect(journal.getByRole("heading", { name: "已完成" })).toBeVisible();
    await expect(journal.getByRole("button", { name: "返回城鎮" })).toBeVisible();
    await expect(page.getByRole("button", { name: "移動搖桿" })).toBeInViewport();
    const box = await journal.boundingBox();
    expect(box?.y).toBe(0);
    expect(box?.height).toBeLessThanOrEqual(390 * 0.4);

    const before = await readHuntProbe(page);
    await page.clock.runFor(100);
    expect((await readHuntProbe(page)).timeMs).toBeGreaterThan(before.timeMs);
    await journal.getByRole("button", { name: "關閉任務日誌視窗" }).tap();
    await expect(journal).toBeHidden();
  });
});
