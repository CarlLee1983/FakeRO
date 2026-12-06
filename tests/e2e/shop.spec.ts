import { devices, expect, type Page } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { ore, ratTail } from "../../src/domain/items";
import { saveCharacter } from "../../src/domain/save-format";
import { test } from "./gameplay-test";
import { pauseHuntClock } from "./hunt-clock";

async function seedShopBalance(page: Page, { money = 100, materials = { [ore.id]: 1 } } = {}) {
  await page.goto("./");
  const starting = createCharacter();
  const saved = saveCharacter({
    ...starting,
    money,
    inventory: { ...starting.inventory, materials },
  });
  await page.evaluate(
    (save) => window.gameplayStorage.setItem("fakero:save", JSON.stringify(save)),
    saved,
  );
  await page.reload();
  await expect(page.getByRole("button", { name: "裝備工作桌" })).toBeVisible();
}

async function enterShop(page: Page) {
  await page.getByRole("button", { name: "裝備工作桌" }).click();
  await page.getByRole("button", { name: "商店", exact: true }).click();
  return page.getByRole("region", { name: "商店", exact: true });
}

test("鍵盤可調整數量並出售多個鼠尾，完成後回到出售按鈕", async ({ page }) => {
  await seedShopBalance(page, { money: 0, materials: { [ratTail.id]: 7 } });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const workbench = page.getByRole("region", { name: "裝備工作桌" });
  await expect(workbench).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(workbench.getByRole("button", { name: "商店", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");

  const shop = workbench.getByRole("region", { name: "商店", exact: true });
  const sell = page.getByRole("button", { name: "賣鼠尾" });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(sell).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "賣鼠尾" });
  await expect(dialog).toContainText("賣出 1 個鼠尾，獲得 8 金，剩下 6 個。");
  await expect(dialog.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "+", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(dialog).toContainText("賣出 3 個鼠尾，獲得 24 金，剩下 4 個。");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "確認" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("status")).toHaveText("已賣出 3 個鼠尾，獲得 24 金。");
  await expect(dialog.getByRole("button", { name: "完成" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sell).toBeFocused();
  await expect(shop.getByRole("listitem").filter({ has: sell })).toContainText("持有 4");
  await expect(shop.getByRole("definition")).toHaveText(["24", "3"]);
});

test("鍵盤取消與確認買紅藥，關閉後回到原按鈕並可開下一筆", async ({ page }) => {
  await seedShopBalance(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const workbench = page.getByRole("region", { name: "裝備工作桌" });
  const shopButton = workbench.getByRole("button", { name: "商店", exact: true });
  await expect(shopButton).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(shopButton).toBeFocused();
  await page.keyboard.press("Enter");

  const shop = workbench.getByRole("region", { name: "商店", exact: true });
  const buy = shop.getByRole("button", { name: "買紅藥" });
  await page.keyboard.press("Tab");
  await expect(buy).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "買紅藥" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(buy).toBeFocused();
  await expect(shop.getByRole("definition")).toHaveText(["100", "3"]);

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "確認" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("status")).toHaveText("已買入 1 瓶紅藥，花費 50 金。");
  await expect(dialog.getByRole("button", { name: "完成" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(buy).toBeFocused();
  await expect(shop.getByRole("definition")).toHaveText(["50", "4"]);

  await page.reload();
  await expect(
    page.getByRole("region", { name: "角色狀態" }).getByRole("definition"),
  ).toContainText(["50", "4"]);
});

test("買紅藥可選買得起的最大數量並預覽總價", async ({ page }) => {
  await seedShopBalance(page, { money: 203 });
  const shop = await enterShop(page);
  await shop.getByRole("button", { name: "買紅藥" }).click();
  const dialog = page.getByRole("dialog", { name: "買紅藥" });
  await expect(dialog).toContainText("花 50 金，買入 1 瓶紅藥。");
  await dialog.getByRole("button", { name: "最大" }).click();
  await expect(dialog).toContainText("花 200 金，買入 4 瓶紅藥。");
  await dialog.getByRole("button", { name: "確認" }).click();
  await expect(dialog.getByRole("status")).toHaveText("已買入 4 瓶紅藥，花費 200 金。");
  await dialog.getByRole("button", { name: "完成" }).click();
  await expect(shop.getByRole("definition")).toHaveText(["3", "7"]);
});

test("錢不夠一瓶時數量維持 1，確認後顯示還差 1 金", async ({ page }) => {
  await seedShopBalance(page, { money: 49 });
  const shop = await enterShop(page);
  const buy = shop.getByRole("button", { name: "買紅藥" });
  await buy.click();
  const dialog = page.getByRole("dialog", { name: "買紅藥" });
  await dialog.getByRole("button", { name: "最大" }).click();
  await dialog.getByRole("button", { name: "+", exact: true }).click();
  await expect(dialog).toContainText("花 50 金，買入 1 瓶紅藥。");
  await dialog.getByRole("button", { name: "確認" }).click();
  await expect(dialog.getByRole("status")).toHaveText("還差 1 金。");
  await dialog.getByRole("button", { name: "完成" }).click();
  await expect(buy).toBeFocused();
  await expect(shop.getByRole("definition")).toHaveText(["49", "3"]);
});

test("精確預覽大量礦石的總價，超出金錢上限時整筆拒絕", async ({ page }) => {
  const money = Number.MAX_SAFE_INTEGER - 10;
  const count = Number.MAX_SAFE_INTEGER;
  await seedShopBalance(page, { money, materials: { [ore.id]: count } });
  const shop = await enterShop(page);
  const sell = page.getByRole("button", { name: "賣礦石" });
  await sell.click();
  const dialog = page.getByRole("dialog", { name: "賣礦石" });
  await dialog.getByRole("button", { name: "最大" }).click();
  await expect(dialog).toContainText(
    "賣出 9007199254740991 個礦石，獲得 90071992547409910 金，剩下 0 個。",
  );
  await dialog.getByRole("button", { name: "確認" }).click();
  await expect(dialog.getByRole("status")).toHaveText("金錢數量會超出上限，最多可賣 1 個。");
  await dialog.getByRole("button", { name: "完成" }).click();
  await expect(shop.getByRole("listitem").filter({ has: sell })).toContainText(`持有 ${count}`);
  await expect(shop.getByRole("definition")).toHaveText([String(money), "3"]);
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("觸控可取消或一次賣光礦石，重開後仍保留結算", async ({ page }) => {
    await seedShopBalance(page, { money: 25, materials: { [ore.id]: 4 } });
    await page.getByRole("button", { name: "裝備工作桌" }).tap();
    await page.getByRole("button", { name: "商店", exact: true }).tap();
    const shop = page.getByRole("region", { name: "商店", exact: true });
    const sell = page.getByRole("button", { name: "賣礦石" });
    const stock = shop.getByRole("listitem").filter({ has: sell });
    const dialog = page.getByRole("dialog", { name: "賣礦石" });

    await sell.tap();
    await dialog.getByRole("button", { name: "取消" }).tap();
    await expect(sell).toBeFocused();
    await expect(stock).toContainText("持有 4");
    await expect(shop.getByRole("definition")).toHaveText(["25", "3"]);

    await sell.tap();
    await dialog.getByRole("button", { name: "−", exact: true }).tap();
    await expect(dialog).toContainText("賣出 1 個礦石，獲得 10 金，剩下 3 個。");
    await dialog.getByRole("button", { name: "最大" }).tap();
    await expect(dialog).toContainText("賣出 4 個礦石，獲得 40 金，剩下 0 個。");
    await dialog.getByRole("button", { name: "+", exact: true }).tap();
    await expect(dialog).toContainText("賣出 4 個礦石，獲得 40 金，剩下 0 個。");
    await dialog.getByRole("button", { name: "確認" }).tap();
    await expect(dialog.getByRole("status")).toHaveText("已賣出 4 個礦石，獲得 40 金。");
    await dialog.getByRole("button", { name: "完成" }).tap();
    await expect(shop.getByRole("heading", { name: "商店" })).toBeFocused();
    await expect(sell).toHaveCount(0);
    await expect(shop.getByRole("definition")).toHaveText(["65", "3"]);

    await page.reload();
    await page.getByRole("button", { name: "裝備工作桌" }).tap();
    await page.getByRole("button", { name: "商店", exact: true }).tap();
    await expect(shop.getByRole("definition")).toHaveText(["65", "3"]);
    await expect(sell).toHaveCount(0);
  });
});

test("交易寫入失敗可繼續，重開先讀舊進度，稍後重試保存當時最新狀態", async ({ page }) => {
  await pauseHuntClock(page);
  await seedShopBalance(page);
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (
        key === window.gameplayStorage.keyFor("fakero:save") &&
        sessionStorage.getItem("block-save")
      ) {
        throw new DOMException("Save failed", "QuotaExceededError");
      }
      write.call(this, key, value);
    };
  });
  await page.evaluate(() => sessionStorage.setItem("block-save", "yes"));
  await page.reload();
  await page.clock.runFor(100);

  const buy = async () => {
    await page.getByRole("button", { name: "買紅藥" }).click();
    const dialog = page.getByRole("dialog", { name: "買紅藥" });
    await dialog.getByRole("button", { name: "確認" }).click();
    await expect(dialog.getByRole("status")).toHaveText("已買入 1 瓶紅藥，花費 50 金。");
    await expect(dialog.getByRole("alert")).toHaveText("存檔寫入失敗，最新進度尚未儲存。");
    await dialog.getByRole("button", { name: "完成" }).click();
  };
  const progress = page.getByRole("region", { name: "角色狀態" }).getByRole("definition");

  const shop = await enterShop(page);
  await buy();
  await expect(shop.getByRole("definition")).toHaveText(["50", "4"]);
  await page.reload();
  await page.clock.runFor(100);
  await expect(progress).toContainText(["100", "3"]);

  await enterShop(page);
  await buy();
  await page.getByRole("button", { name: "賣礦石" }).click();
  const dialog = page.getByRole("dialog", { name: "賣礦石" });
  await dialog.getByRole("button", { name: "確認" }).click();
  await expect(dialog.getByRole("status")).toHaveText("已賣出 1 個礦石，獲得 10 金。");
  await dialog.getByRole("button", { name: "完成" }).click();
  await expect(shop.getByRole("definition")).toHaveText(["60", "4"]);

  await page.evaluate(() => sessionStorage.removeItem("block-save"));
  await page.clock.runFor(2000);
  await expect(page.getByRole("alert")).toBeEmpty();
  await page.reload();
  await expect(progress).toContainText(["48", "60", "4"]);
});
