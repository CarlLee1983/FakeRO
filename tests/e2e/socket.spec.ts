import { devices, expect, type Page, test } from "@playwright/test";
import {
  grassRatCard,
  leatherArmorS1,
  mineBladeS1,
  oldBlade,
  oreBeetleCard,
  redPotion,
  tideBlade,
  tidePriestCard,
} from "../../src/domain/items";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import { starterSave } from "./saved-character";

const socketSave = {
  ...starterSave,
  baseLevel: 14,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  money: 12,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 3 },
    cards: { [tidePriestCard.id]: 1 },
    equipment: [
      { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
      { id: 2, kindId: mineBladeS1.id, refine: 0, sockets: [null] },
      { id: 3, kindId: mineBladeS1.id, refine: 0, sockets: [null] },
    ],
  },
  equipped: { ...starterSave.equipped, weapon: 2, armor: null },
  nextEquipmentId: 4,
} satisfies CharacterSaveV4;

async function openSocketSave(page: Page, save: CharacterSaveV4 = socketSave) {
  await page.addInitScript((stored) => {
    if (!localStorage.getItem("fakero:save")) localStorage.setItem("fakero:save", stored);
  }, JSON.stringify(save));
  await page.goto("./");
}

test("鍵盤可取消或免費插入指定同款礦刀［1］，重開仍保留裝備身分和洞內卡片", async ({ page }) => {
  await openSocketSave(page);

  const equipment = page.getByRole("region", { name: "裝備清單" });
  const worn = equipment.getByRole("button", { name: /礦刀［1］ #2/ });
  const spare = equipment.getByRole("button", { name: /礦刀［1］ #3/ });
  const insert = page.getByRole("button", { name: "插入潮祭卡", exact: true });
  const dialog = page.getByRole("dialog", { name: "插入潮祭卡" });
  await expect(page.getByRole("button", { name: "裝備工作桌" })).toBeVisible();

  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await spare.focus();
  await page.keyboard.press("Enter");
  await expect(insert).toBeVisible({ timeout: 3000 });
  await insert.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toContainText("+0 礦刀［1］ #3");
  await expect(dialog).toContainText("潮祭卡");
  await expect(dialog).toContainText("免費");
  await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(insert).toBeFocused();
  await expect(page.getByRole("region", { name: "換穿後" })).toContainText("空洞");

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(dialog).toContainText("已插入潮祭卡");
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
  await expect(page.getByRole("region", { name: "換穿後" })).toContainText("潮祭卡");
  await expect(insert).toHaveAccessibleDescription(
    "這個洞已有潮祭卡。拔卡需 10 金，或改插另一件有空洞的武器。",
  );
  await page.getByRole("button", { name: "背包", exact: true }).click();
  await expect(page.getByRole("region", { name: "未插卡片" })).toContainText("無");
});

test("選擇空洞礦刀［1］時，背包已有的甲蟲卡會顯示適用部位", async ({ page }) => {
  await openSocketSave(page, {
    ...socketSave,
    inventory: { ...socketSave.inventory, cards: { [oreBeetleCard.id]: 1 } },
  });
  await page.getByRole("button", { name: "裝備工作桌" }).click();

  const incompatible = page.getByRole("button", { name: "插入甲蟲卡" });
  await expect(incompatible).toBeDisabled({ timeout: 3000 });
  await expect(incompatible).toHaveAccessibleDescription("甲蟲卡只能插在盾上。");
  await incompatible.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "插入甲蟲卡" })).toBeHidden();
});

test("身體與武器各自顯示所插卡片效果，插卡確認與圖鑑也顯示適用情境", async ({ page }) => {
  await openSocketSave(page, {
    ...socketSave,
    equipped: { ...socketSave.equipped, armor: 4 },
    nextEquipmentId: 5,
    inventory: {
      ...socketSave.inventory,
      cards: { [tidePriestCard.id]: 1 },
      equipment: [
        { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
        { id: 2, kindId: mineBladeS1.id, refine: 0, sockets: [null] },
        { id: 3, kindId: tideBlade.id, refine: 0, sockets: [null] },
        { id: 4, kindId: leatherArmorS1.id, refine: 0, sockets: [grassRatCard.id] },
      ],
    },
  });
  await page.getByRole("button", { name: "裝備工作桌" }).click();
  await page.getByRole("button", { name: /潮紋刀 #3/ }).click();
  await page.getByRole("button", { name: "插入潮祭卡" }).click();
  const dialog = page.getByRole("dialog", { name: "插入潮祭卡" });
  const effect = "對火屬性怪物的傷害 +20%";
  const scenario = "攻擊火屬性怪物時";
  await expect(dialog).toContainText("+0 潮紋刀 #3 · 第 1 洞");
  await expect(dialog).toContainText("費用 免費");
  await expect(dialog.getByText(effect, { exact: true })).toBeVisible();
  await expect(dialog.getByText(scenario, { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "確認", exact: true }).click();
  await dialog.getByRole("button", { name: "完成", exact: true }).click();

  const current = page.getByRole("region", { name: "目前穿戴" });
  const candidate = page.getByRole("region", { name: "換穿後" });
  await expect(candidate.getByText(effect, { exact: true })).toBeVisible();
  await expect(candidate.getByText(scenario, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "查來源 潮祭卡", exact: true }).click();
  const card = page.getByRole("region", { name: "潮祭卡", exact: true });
  await expect(card.getByText(effect, { exact: true })).toBeVisible();
  await expect(card.getByText(scenario, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "關閉圖鑑" }).click();

  await page.getByRole("button", { name: /皮甲［1］ #4/ }).click();
  await expect(current.getByText("VIT +1、HP 上限 +100", { exact: true })).toBeVisible();
  await expect(current.getByText("提高生存能力", { exact: true })).toBeVisible();
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("觸控可取消與插卡，重開仍顯示原穿戴實例與卡片效果", async ({ page }) => {
    await openSocketSave(page);
    const workbench = page.getByRole("button", { name: "裝備工作桌" });
    await workbench.tap();
    const equipment = page.getByRole("region", { name: "裝備清單" });
    const worn = equipment.getByRole("button", { name: /礦刀［1］ #2/ });
    const insert = page.getByRole("button", { name: "插入潮祭卡", exact: true });
    const dialog = page.getByRole("dialog", { name: "插入潮祭卡" });
    const current = page.getByRole("region", { name: "目前穿戴" });

    await insert.tap();
    await expect(dialog).toContainText("+0 礦刀［1］ #2");
    await dialog.getByRole("button", { name: "取消", exact: true }).tap();
    await expect(insert).toBeFocused();
    await expect(current).toContainText("空洞");

    await insert.tap();
    await dialog.getByRole("button", { name: "確認", exact: true }).tap();
    await expect(dialog).toContainText("已插入潮祭卡");
    await dialog.getByRole("button", { name: "完成", exact: true }).tap();
    await expect(insert).toBeFocused();
    await expect(current).toContainText("對火屬性怪物的傷害 +20%");

    await page.reload();
    await workbench.tap();
    await expect(worn).toHaveAttribute("aria-pressed", "true");
    await expect(worn).toContainText("穿戴中");
    await expect(current).toContainText("潮祭卡");
    await equipment.getByRole("button", { name: /礦刀［1］ #3/ }).tap();
    await expect(page.getByRole("region", { name: "換穿後" })).toContainText("空洞");
  });
});

test("穿戴中的皮甲［1］插入草鼠卡後，角色視窗顯示 VIT 與 HP 上限加成", async ({ page }) => {
  await openSocketSave(page, {
    ...socketSave,
    inventory: {
      ...socketSave.inventory,
      cards: { [grassRatCard.id]: 1 },
      equipment: [
        ...socketSave.inventory.equipment.slice(0, 2),
        { id: 3, kindId: leatherArmorS1.id, refine: 0, sockets: [null] },
      ],
    },
    equipped: { ...starterSave.equipped, weapon: 2, armor: 3 },
  });
  const character = page.getByRole("dialog", { name: "角色素質" });
  await page.getByRole("button", { name: "角色", exact: true }).click();
  await expect(character.getByRole("row", { name: /^VIT/ })).toContainText("1 + 0");
  await expect(character.getByText("HP 上限 181", { exact: true })).toBeVisible();
  await character.getByRole("button", { name: "關閉角色視窗" }).click();

  await page.getByRole("button", { name: "裝備工作桌" }).click();
  await page.getByRole("button", { name: /皮甲［1］ #3/ }).click();
  await page.getByRole("button", { name: "插入草鼠卡" }).click();
  const dialog = page.getByRole("dialog", { name: "插入草鼠卡" });
  await dialog.getByRole("button", { name: "確認", exact: true }).click();
  await dialog.getByRole("button", { name: "完成", exact: true }).click();

  await page.getByRole("button", { name: "返回風車鎮" }).click();
  await page.getByRole("button", { name: "角色", exact: true }).click();
  await expect(character.getByRole("row", { name: /^VIT/ })).toContainText("1 + 1");
  await expect(character.getByText("HP 上限 283", { exact: true })).toBeVisible();
});
