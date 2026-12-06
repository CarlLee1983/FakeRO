import { expect, type Page } from "@playwright/test";
import { mineBladeS1, redPotion, tidePriestCard } from "../../src/domain/items";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import { test } from "./gameplay-test";
import { gameplaySaveKey, starterSave } from "./saved-character";

const save = {
  ...starterSave,
  baseLevel: 14,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  money: 25,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 3 },
    cards: {},
    equipment: [
      { id: 2, kindId: mineBladeS1.id, refine: 2, sockets: [tidePriestCard.id] },
      { id: 3, kindId: mineBladeS1.id, refine: 0, sockets: [null] },
    ],
  },
  equipped: { ...starterSave.equipped, weapon: 2, armor: null },
  nextEquipmentId: 4,
} satisfies CharacterSaveV4;

const saveWarning = "存檔寫入失敗，最新進度尚未儲存。";

async function openWorkbench(page: Page, { money = 25, fail = false } = {}) {
  await page.addInitScript(
    ({ key: primary, stored, fail }) => {
      if (localStorage.getItem(primary) === null) localStorage.setItem(primary, stored);

      if (fail && sessionStorage.getItem("allow-save") === null) {
        const write = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key: string, value: string) {
          if (key === primary && this === localStorage && !sessionStorage.getItem("allow-save")) {
            throw new DOMException("Test write failure", "QuotaExceededError");
          }
          write.call(this, key, value);
        };
      }
    },
    { key: gameplaySaveKey, stored: JSON.stringify({ ...save, money }), fail },
  );
  await page.goto("./");
  await page.getByRole("button", { name: "裝備工作桌" }).click();
}

async function confirmUnsocket(page: Page) {
  await page.getByRole("button", { name: "拔卡", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "拔出潮祭卡" });
  await dialog.getByRole("button", { name: "確認", exact: true }).click();
  return dialog;
}

test("鍵盤可先看費用與對象再取消，拔回後完成可轉插到另一把礦刀［1］", async ({ page }) => {
  await openWorkbench(page);
  const unsocket = page.getByRole("button", { name: "拔卡", exact: true });
  const dialog = page.getByRole("dialog", { name: "拔出潮祭卡" });
  const worn = page.getByRole("region", { name: "目前穿戴" });

  await unsocket.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toContainText("+2 礦刀［1］ #2 · 第 1 洞");
  await expect(dialog).toContainText("費用 10 金");
  await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(unsocket).toBeFocused();
  await expect(worn).toContainText("對火屬性怪物的傷害 +20%");

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("status")).toHaveText("已拔回潮祭卡，花費 10 金。");
  await expect(dialog.getByRole("button", { name: "完成", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(unsocket).toBeFocused();
  await expect(unsocket).toBeDisabled();
  await expect(unsocket).toHaveAccessibleDescription("這個洞沒有卡片。");
  await expect(worn).toContainText("空洞");

  await page.getByRole("button", { name: /礦刀［1］ #3/ }).click();
  const insert = page.getByRole("button", { name: "插入潮祭卡", exact: true });
  await insert.click();
  const insertion = page.getByRole("dialog", { name: "插入潮祭卡" });
  await insertion.getByRole("button", { name: "確認", exact: true }).click();
  await expect(insertion.getByRole("status")).toHaveText("已插入潮祭卡。");
  await insertion.getByRole("button", { name: "完成", exact: true }).click();
  await expect(worn).toContainText("空洞");
  await expect(page.getByRole("region", { name: "換穿後" })).toContainText("潮祭卡");
});

test("費用不足時保留穿戴卡與金額", async ({ page }) => {
  await openWorkbench(page, { money: 9 });
  const dialog = await confirmUnsocket(page);
  await expect(dialog.getByRole("status")).toHaveText("還差 1 金。");
  await dialog.getByRole("button", { name: "完成", exact: true }).click();
  await expect(page.getByRole("region", { name: "目前穿戴" })).toContainText("潮祭卡");
  await page.getByRole("button", { name: "商店", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "商店" }).getByText("9", { exact: true }),
  ).toBeVisible();
});

test("拔卡寫入失敗時顯示結算與警告，重試前重開會載入上次存檔", async ({ page }) => {
  await openWorkbench(page, { fail: true });
  const dialog = await confirmUnsocket(page);
  await expect(dialog.getByRole("status")).toHaveText("已拔回潮祭卡，花費 10 金。");
  await expect(dialog.getByRole("alert")).toHaveText(saveWarning);
  await dialog.getByRole("button", { name: "完成", exact: true }).click();
  await page.getByRole("button", { name: "背包", exact: true }).click();
  const cards = page.getByRole("region", { name: "未插卡片" });
  await expect(cards).toContainText("潮祭卡");
  await expect(cards.getByRole("definition")).toHaveText("1");
  await page.getByRole("button", { name: "商店", exact: true }).click();
  const shop = page.getByRole("region", { name: "商店" });
  await expect(shop.getByText("15", { exact: true })).toBeVisible();

  // Leave the fault enabled through the outgoing page's visibility and pagehide flushes.
  await page.reload();
  await page.getByRole("button", { name: "裝備工作桌" }).click();
  await expect(page.getByRole("region", { name: "目前穿戴" })).toContainText("潮祭卡");
  await page.getByRole("button", { name: "背包", exact: true }).click();
  await expect(cards).toHaveText("未插卡片無");
  await page.getByRole("button", { name: "商店", exact: true }).click();
  await expect(shop.getByText("25", { exact: true })).toBeVisible();
});

test("拔卡寫入失敗後仍可買藥，自動重試成功再重開會載入兩筆結果", async ({ page }) => {
  await openWorkbench(page, { fail: true, money: 70 });
  const removal = await confirmUnsocket(page);
  await expect(removal.getByRole("status")).toHaveText("已拔回潮祭卡，花費 10 金。");
  await expect(removal.getByRole("alert")).toHaveText(saveWarning);
  await removal.getByRole("button", { name: "完成", exact: true }).click();

  await page.getByRole("button", { name: "商店", exact: true }).click();
  await page.getByRole("button", { name: "買紅藥", exact: true }).click();
  const purchase = page.getByRole("dialog", { name: "買紅藥" });
  await purchase.getByRole("button", { name: "確認", exact: true }).click();
  await expect(purchase.getByRole("status")).toHaveText("已買入 1 瓶紅藥，花費 50 金。");
  await expect(purchase.getByRole("alert")).toHaveText(saveWarning);

  await page.evaluate(() => sessionStorage.setItem("allow-save", "true"));
  await expect(purchase.getByRole("alert")).toBeHidden();

  await page.reload();
  await page.getByRole("button", { name: "裝備工作桌" }).click();
  await expect(page.getByRole("region", { name: "目前穿戴" })).toContainText("空洞");
  await page.getByRole("button", { name: "背包", exact: true }).click();
  const cards = page.getByRole("region", { name: "未插卡片" });
  await expect(cards).toContainText("潮祭卡");
  await expect(cards.getByRole("definition")).toHaveText("1");
  await page.getByRole("button", { name: "商店", exact: true }).click();
  const shop = page.getByRole("region", { name: "商店" });
  await expect(shop.getByText("10", { exact: true })).toBeVisible();
  await expect(shop.getByText("4", { exact: true })).toBeVisible();
});
