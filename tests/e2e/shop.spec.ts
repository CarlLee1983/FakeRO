import { devices, expect, type Page, test } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { ore } from "../../src/domain/items";
import { saveCharacter } from "../../src/domain/save-format";
import { pauseHuntClock } from "./hunt-clock";

async function seedShopBalance(page: Page) {
  await page.goto("./");
  const starting = createCharacter();
  const saved = saveCharacter({
    ...starting,
    money: 10,
    inventory: { ...starting.inventory, materials: { [ore.id]: 1 } },
  });
  await page.evaluate((save) => localStorage.setItem("fakero:save", JSON.stringify(save)), saved);
  await page.reload();
}

test("鍵盤取消與確認買紅藥，關閉後回到原按鈕並可開下一筆", async ({ page }) => {
  await seedShopBalance(page);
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
  await expect(shop.getByRole("definition")).toHaveText(["10", "3"]);

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "確認" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("status")).toHaveText("已買入 1 瓶紅藥。");
  await expect(dialog.getByRole("button", { name: "完成" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(buy).toBeFocused();
  await expect(shop.getByRole("definition")).toHaveText(["5", "4"]);

  await page.reload();
  await expect(
    page.getByRole("region", { name: "角色狀態" }).getByRole("definition"),
  ).toContainText(["5", "4"]);
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("手機可取消或確認賣礦石，商店立即更新金錢與庫存", async ({ page }) => {
    await seedShopBalance(page);
    await page.getByRole("button", { name: "裝備工作桌" }).tap();
    await page.getByRole("button", { name: "商店", exact: true }).tap();
    const shop = page.getByRole("region", { name: "商店", exact: true });
    const sell = shop.getByRole("button", { name: "賣礦石" });
    const stock = shop
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: "賣礦石" }) });
    const dialog = page.getByRole("dialog", { name: "賣礦石" });

    await sell.tap();
    await dialog.getByRole("button", { name: "取消" }).tap();
    await expect(sell).toBeFocused();
    await expect(stock).toContainText("持有 1");
    await expect(shop.getByRole("definition")).toHaveText(["10", "3"]);

    await sell.tap();
    await expect(dialog).toContainText("賣出 1 個礦石，獲得 5 金。");
    const confirm = dialog.getByRole("button", { name: "確認" });
    await confirm.tap();
    await expect(dialog.getByRole("status")).toHaveText("已賣出 1 個礦石。");
    await dialog.getByRole("button", { name: "完成" }).tap();
    await expect(sell).toBeFocused();
    await expect(stock).toContainText("持有 0");
    await expect(shop.getByRole("definition")).toHaveText(["15", "3"]);

    await sell.tap();
    await confirm.tap();
    await expect(dialog.getByRole("status")).toHaveText("背包沒有這項素材。");
    await dialog.getByRole("button", { name: "完成" }).tap();
    await expect(shop.getByRole("definition")).toHaveText(["15", "3"]);
  });
});

test("交易寫入失敗可繼續，重開先讀舊進度，稍後重試保存當時最新狀態", async ({ page }) => {
  await pauseHuntClock(page);
  await seedShopBalance(page);
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "fakero:save" && sessionStorage.getItem("block-save")) {
        throw new DOMException("Save failed", "QuotaExceededError");
      }
      write.call(this, key, value);
    };
  });
  await page.evaluate(() => sessionStorage.setItem("block-save", "yes"));
  await page.reload();
  await page.clock.runFor(100);

  const enterShop = async () => {
    await page.getByRole("button", { name: "裝備工作桌" }).click();
    await page.getByRole("button", { name: "商店", exact: true }).click();
  };
  const buy = async () => {
    await page.getByRole("button", { name: "買紅藥" }).click();
    const dialog = page.getByRole("dialog", { name: "買紅藥" });
    await dialog.getByRole("button", { name: "確認" }).click();
    await expect(dialog.getByRole("status")).toHaveText("已買入 1 瓶紅藥。");
    await expect(dialog.getByRole("alert")).toHaveText("存檔寫入失敗，最新進度尚未儲存。");
    await dialog.getByRole("button", { name: "完成" }).click();
  };
  const shop = page.getByRole("region", { name: "商店", exact: true });
  const progress = page.getByRole("region", { name: "角色狀態" }).getByRole("definition");

  await enterShop();
  await buy();
  await expect(shop.getByRole("definition")).toHaveText(["5", "4"]);
  await page.reload();
  await page.clock.runFor(100);
  await expect(progress).toContainText(["10", "3"]);

  await enterShop();
  await buy();
  await page.getByRole("button", { name: "賣礦石" }).click();
  const dialog = page.getByRole("dialog", { name: "賣礦石" });
  await dialog.getByRole("button", { name: "確認" }).click();
  await expect(dialog.getByRole("status")).toHaveText("已賣出 1 個礦石。");
  await dialog.getByRole("button", { name: "完成" }).click();
  await expect(shop.getByRole("definition")).toHaveText(["10", "4"]);

  await page.evaluate(() => sessionStorage.removeItem("block-save"));
  await page.clock.runFor(2000);
  await expect(page.getByRole("alert")).toBeEmpty();
  await page.reload();
  await expect(progress).toHaveText(["100", "10", "2", "10", "4", "0", "0", "0"]);
});
