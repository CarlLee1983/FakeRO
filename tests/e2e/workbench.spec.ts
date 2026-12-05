import { devices, expect, type Page, test } from "@playwright/test";
import { mineBladeS1, oldBlade, ore, redPotion, tidePriestCard } from "../../src/domain/items";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import { starterSave } from "./saved-character";

const twoBladesSave = {
  ...starterSave,
  baseLevel: 14,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  money: 9,
  inventory: {
    materials: { [ore.id]: 2 },
    consumables: { [redPotion.id]: 4 },
    cards: { [tidePriestCard.id]: 2 },
    equipment: [
      { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
      { id: 2, kindId: mineBladeS1.id, refine: 2, sockets: [tidePriestCard.id] },
      { id: 3, kindId: mineBladeS1.id, refine: 0, sockets: [null] },
    ],
  },
  equipped: { ...starterSave.equipped, weapon: 2, armor: null },
  nextEquipmentId: 4,
} satisfies CharacterSaveV4;
async function openTwoBladesSave(page: Page) {
  await page.addInitScript((stored) => {
    if (!localStorage.getItem("fakero:save")) {
      localStorage.setItem("fakero:save", stored);
    }
  }, JSON.stringify(twoBladesSave));
  await page.goto("./");
  await expect(page.getByRole("button", { name: "裝備工作桌" })).toBeVisible();
}

test("鍵盤開工作桌與背包，可辨認穿戴、同款裝備和堆疊", async ({ page, hasTouch }) => {
  await openTwoBladesSave(page);

  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "裝備工作桌" })).toBeFocused();
  await page.keyboard.press("Enter");
  const workbench = page.getByRole("region", { name: "裝備工作桌" });
  await expect(workbench.getByRole("heading", { name: "裝備工作桌" })).toBeFocused();
  const equipmentPanel = await workbench.getByRole("region", { name: "裝備清單" }).boundingBox();
  const selectedPanel = await workbench
    .getByRole("region", { name: "+2 礦刀［1］ #2" })
    .boundingBox();
  if (!equipmentPanel || !selectedPanel) throw new Error("找不到工作桌區塊");
  if (hasTouch) {
    expect(equipmentPanel.x).toBe(selectedPanel.x);
    expect(equipmentPanel.y).toBeLessThan(selectedPanel.y);
  } else {
    expect(equipmentPanel.x).toBeLessThan(selectedPanel.x);
    expect(equipmentPanel.y).toBe(selectedPanel.y);
  }

  await page.keyboard.press("Tab");
  await expect(workbench.getByRole("button", { name: "背包", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  const bag = workbench.getByRole("region", { name: "背包" });
  await expect(bag).toBeVisible();
  const equipment = bag.getByRole("list", { name: "裝備" }).getByRole("listitem");
  await expect(equipment).toHaveCount(3);
  await expect(equipment).toContainText([
    "+0 舊刀 #1",
    "+2 礦刀［1］ #2 穿戴中",
    "+0 礦刀［1］ #3",
  ]);
  await expect(bag.getByRole("region", { name: "素材" }).getByRole("definition")).toHaveText("2");
  await expect(bag.getByRole("region", { name: "消耗品" }).getByRole("definition")).toHaveText("4");
  await expect(bag.getByRole("region", { name: "未插卡片" }).getByRole("definition")).toHaveText(
    "2",
  );

  await page.keyboard.press("Enter");
  await expect(bag).toBeHidden();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(workbench.getByRole("button", { name: "返回風車鎮" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "裝備工作桌" })).toBeFocused();
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("裝備清單在詳情上方，可點開背包查看起始物品", async ({ page }) => {
    await page.goto("./");
    await page.getByRole("button", { name: "裝備工作桌" }).tap();
    const workbench = page.getByRole("region", { name: "裝備工作桌" });
    const equipmentPanel = await workbench.getByRole("region", { name: "裝備清單" }).boundingBox();
    const selectedPanel = await workbench.getByRole("region", { name: "+0 舊刀 #1" }).boundingBox();
    if (!equipmentPanel || !selectedPanel) throw new Error("找不到工作桌區塊");
    expect(equipmentPanel.y).toBeLessThan(selectedPanel.y);
    expect(equipmentPanel.x).toBe(selectedPanel.x);

    await workbench.getByRole("button", { name: "背包", exact: true }).tap();
    const bag = workbench.getByRole("region", { name: "背包" });
    await expect(bag.getByRole("list", { name: "裝備" })).toContainText("+0 舊刀 #1 穿戴中");
  });

  test("觸控比較維持雙欄，取消後可確認卸下並重開", async ({ page }) => {
    await openTwoBladesSave(page);
    await page.getByRole("button", { name: "裝備工作桌" }).tap();
    const equipment = page.getByRole("region", { name: "裝備清單" });
    const worn = equipment.getByRole("button", { name: /礦刀［1］ #2/ });
    await equipment.getByRole("button", { name: /礦刀［1］ #3/ }).tap();
    const current = page.getByRole("region", { name: "目前穿戴" });
    const after = page.getByRole("region", { name: "換穿後" });
    const left = await current.boundingBox();
    const right = await after.boundingBox();
    if (!left || !right) throw new Error("找不到換裝比較欄");
    expect(left.x + left.width).toBeLessThan(right.x);
    expect(left.y).toBe(right.y);
    await expect(page.getByText("88 → 86", { exact: true })).toBeVisible();

    await worn.tap();
    const unequip = page.getByRole("button", { name: "卸下 +2 礦刀［1］ #2" });
    await unequip.tap();
    const dialog = page.getByRole("dialog", { name: "卸下 +2 礦刀［1］ #2" });
    await dialog.getByRole("button", { name: "取消", exact: true }).tap();
    await expect(unequip).toBeFocused();
    await expect(worn).toContainText("穿戴中");

    await unequip.tap();
    await dialog.getByRole("button", { name: "確認", exact: true }).tap();
    await expect(dialog).toContainText("已卸下 +2 礦刀［1］ #2");
    await dialog.getByRole("button", { name: "完成", exact: true }).tap();
    await expect(page.getByRole("button", { name: "穿戴 +2 礦刀［1］ #2" })).toBeFocused();

    await page.reload();
    await page.getByRole("button", { name: "裝備工作桌" }).tap();
    await expect(worn).not.toContainText("穿戴中");
    await worn.tap();
    await expect(current).toContainText("未穿戴");
    await expect(after).toContainText("潮祭卡");
    await expect(page.getByText("1 → 88", { exact: true })).toBeVisible();
  });
});

test("鍵盤比較同款礦刀［1］、取消或確認換裝，重整保留實例", async ({ page }) => {
  await openTwoBladesSave(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const equipment = page.getByRole("region", { name: "裝備清單" });
  const worn = equipment.getByRole("button", { name: /礦刀［1］ #2/ });
  const spare = equipment.getByRole("button", { name: /礦刀［1］ #3/ });
  const source = equipment.getByRole("button", { name: "查來源 礦刀［1］" });
  await worn.focus();
  await page.keyboard.press("Tab");
  await expect(source.first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(spare).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(spare).toHaveAttribute("aria-pressed", "true");

  const current = page.getByRole("region", { name: "目前穿戴" });
  const after = page.getByRole("region", { name: "換穿後" });
  await expect(current).toContainText("+2 礦刀［1］ #2");
  await expect(current).toContainText("潮祭卡");
  await expect(current).toContainText("對火屬性怪物的傷害 +20%");
  await expect(after).toContainText("+0 礦刀［1］ #3");
  await expect(after).toContainText("空洞");
  await expect(after).not.toContainText("潮祭卡");
  await expect(page.getByText("88 → 86", { exact: true })).toBeVisible();
  await expect(page.getByText("1 → 1", { exact: true })).toBeVisible();
  await expect(worn).toContainText("穿戴中");

  const equip = page.getByRole("button", { name: "穿戴 +0 礦刀［1］ #3" });
  await page.keyboard.press("Tab");
  await expect(source.last()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(equip).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "穿戴 +0 礦刀［1］ #3" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(equip).toBeFocused();
  await expect(worn).toContainText("穿戴中");

  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "確認", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toContainText("已穿戴 +0 礦刀［1］ #3");
  await expect(dialog.getByRole("button", { name: "完成", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "卸下 +0 礦刀［1］ #3" })).toBeFocused();

  await page.reload();
  await page.getByRole("button", { name: "裝備工作桌" }).click();
  await expect(spare).toContainText("穿戴中");
  await worn.click();
  await expect(page.getByText("86 → 88", { exact: true })).toBeVisible();
  await expect(after).toContainText("潮祭卡");
});
