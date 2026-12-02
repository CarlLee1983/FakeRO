import { devices, expect, test } from "@playwright/test";
import { grassRatCard, mineBlade, oldBlade, ore, redPotion } from "../../src/domain/items";
import type { CharacterSaveV2 } from "../../src/domain/save-format";

test("鍵盤開工作桌與背包，可辨認穿戴、同款裝備和堆疊", async ({ page }) => {
  const save = {
    schemaVersion: 2,
    baseLevel: 1,
    baseExperience: 0,
    jobLevel: 1,
    jobExperience: 0,
    money: 9,
    inventory: {
      materials: { [ore.id]: 2 },
      consumables: { [redPotion.id]: 4 },
      cards: { [grassRatCard.id]: 2 },
      equipment: [
        { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
        { id: 2, kindId: mineBlade.id, refine: 2, sockets: [grassRatCard.id] },
        { id: 3, kindId: mineBlade.id, refine: 0, sockets: [null] },
      ],
    },
    equipped: { weapon: 2, armor: null },
    nextEquipmentId: 4,
  } satisfies CharacterSaveV2;
  await page.addInitScript(
    (stored) => localStorage.setItem("fakero:save", stored),
    JSON.stringify(save),
  );
  await page.goto("./");

  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "裝備工作桌" })).toBeFocused();
  await page.keyboard.press("Enter");
  const workbench = page.getByRole("region", { name: "裝備工作桌" });
  await expect(workbench.getByRole("heading", { name: "裝備工作桌" })).toBeFocused();
  const equipmentPanel = await workbench.getByRole("region", { name: "裝備清單" }).boundingBox();
  const selectedPanel = await workbench.getByRole("region", { name: "+2 礦刀 #2" }).boundingBox();
  if (!equipmentPanel || !selectedPanel) throw new Error("找不到工作桌區塊");
  expect(equipmentPanel.x).toBeLessThan(selectedPanel.x);
  expect(equipmentPanel.y).toBe(selectedPanel.y);

  await page.keyboard.press("Tab");
  await expect(workbench.getByRole("button", { name: "背包", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  const bag = workbench.getByRole("region", { name: "背包" });
  await expect(bag).toBeVisible();
  const equipment = bag.getByRole("list", { name: "裝備" });
  await expect(equipment.getByRole("listitem")).toHaveText([
    "+0 舊刀 #1",
    "+2 礦刀 #2 穿戴中",
    "+0 礦刀 #3",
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
    await expect(bag.getByRole("list", { name: "裝備" })).toHaveText("+0 舊刀 #1 穿戴中");
  });
});
