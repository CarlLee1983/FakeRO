import { devices, expect, type Page, test } from "@playwright/test";
import {
  grassRatCard,
  mineBlade,
  oldBlade,
  oreBeetleCard,
  redPotion,
} from "../../src/domain/items";
import type { CharacterSaveV2 } from "../../src/domain/save-format";

const socketSave = {
  schemaVersion: 2,
  baseLevel: 1,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  money: 12,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 3 },
    cards: { [grassRatCard.id]: 1 },
    equipment: [
      { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
      { id: 2, kindId: mineBlade.id, refine: 0, sockets: [null] },
      { id: 3, kindId: mineBlade.id, refine: 0, sockets: [null] },
    ],
  },
  equipped: { weapon: 2, armor: null },
  nextEquipmentId: 4,
} satisfies CharacterSaveV2;

async function openSocketSave(page: Page, save: CharacterSaveV2 = socketSave) {
  await page.addInitScript((stored) => {
    if (!localStorage.getItem("fakero:save")) localStorage.setItem("fakero:save", stored);
  }, JSON.stringify(save));
  await page.goto("./");
}

test("鍵盤可取消或免費插入指定同款礦刀，重開仍保留裝備身分和洞內卡片", async ({ page }) => {
  await openSocketSave(page);

  const equipment = page.getByRole("region", { name: "裝備清單" });
  const worn = equipment.getByRole("button", { name: /礦刀 #2/ });
  const spare = equipment.getByRole("button", { name: /礦刀 #3/ });
  const insert = page.getByRole("button", { name: "插入草鼠卡", exact: true });
  const dialog = page.getByRole("dialog", { name: "插入草鼠卡" });

  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await spare.focus();
  await page.keyboard.press("Enter");
  await expect(insert).toBeVisible({ timeout: 3000 });
  await insert.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toContainText("+0 礦刀 #3");
  await expect(dialog).toContainText("草鼠卡");
  await expect(dialog).toContainText("免費");
  await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(insert).toBeFocused();
  await expect(page.getByRole("region", { name: "換穿後" })).toContainText("空洞");

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(dialog).toContainText("已插入草鼠卡");
  await expect(dialog.getByRole("button", { name: "完成", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(insert).toBeFocused();
  await expect(worn).toContainText("穿戴中");
  await expect(spare).not.toContainText("穿戴中");

  await page.reload();
  await page.getByRole("button", { name: "裝備工作桌" }).click();
  await spare.click();
  await expect(worn).toContainText("穿戴中");
  await expect(page.getByRole("region", { name: "目前穿戴" })).toContainText("空洞");
  await expect(page.getByRole("region", { name: "換穿後" })).toContainText("草鼠卡");
  await expect(page.getByText("這個洞已有草鼠卡。")).toBeVisible();
  await page.getByRole("button", { name: "背包", exact: true }).click();
  await expect(page.getByRole("region", { name: "未插卡片" })).toContainText("無");
});

test("選擇空洞礦刀時，背包已有的甲蟲卡會顯示適用部位", async ({ page }) => {
  await openSocketSave(page, {
    ...socketSave,
    inventory: { ...socketSave.inventory, cards: { [oreBeetleCard.id]: 1 } },
  });
  await page.getByRole("button", { name: "裝備工作桌" }).click();

  const incompatible = page.getByRole("button", { name: "插入甲蟲卡" });
  await expect(incompatible).toBeDisabled({ timeout: 3000 });
  await expect(incompatible).toHaveAccessibleDescription("甲蟲卡只能插在防具上。");
  await incompatible.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "插入甲蟲卡" })).toBeHidden();
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("觸控可取消與插卡，重開仍顯示原穿戴實例與卡片效果", async ({ page }) => {
    await openSocketSave(page);
    const workbench = page.getByRole("button", { name: "裝備工作桌" });
    await workbench.tap();
    const equipment = page.getByRole("region", { name: "裝備清單" });
    const worn = equipment.getByRole("button", { name: /礦刀 #2/ });
    const insert = page.getByRole("button", { name: "插入草鼠卡", exact: true });
    const dialog = page.getByRole("dialog", { name: "插入草鼠卡" });
    const current = page.getByRole("region", { name: "目前穿戴" });

    await insert.tap();
    await expect(dialog).toContainText("+0 礦刀 #2");
    await dialog.getByRole("button", { name: "取消", exact: true }).tap();
    await expect(insert).toBeFocused();
    await expect(current).toContainText("空洞");

    await insert.tap();
    await dialog.getByRole("button", { name: "確認", exact: true }).tap();
    await expect(dialog).toContainText("已插入草鼠卡");
    await dialog.getByRole("button", { name: "完成", exact: true }).tap();
    await expect(insert).toBeFocused();
    await expect(current).toContainText("每次擊殺回復 2 能量");

    await page.reload();
    await workbench.tap();
    await expect(worn).toHaveAttribute("aria-pressed", "true");
    await expect(worn).toContainText("穿戴中");
    await expect(current).toContainText("草鼠卡");
    await equipment.getByRole("button", { name: /礦刀 #3/ }).tap();
    await expect(page.getByRole("region", { name: "換穿後" })).toContainText("空洞");
  });
});
