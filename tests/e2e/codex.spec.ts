import { devices, expect, type Locator, type Page, test } from "@playwright/test";

async function tabTo(page: Page, target: Locator) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

test("圖鑑顯示七隻怪物的等級、屬性等級、體型與掉落百分比", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "圖鑑", exact: true }).click();
  const codex = page.getByRole("dialog", { name: "圖鑑" });
  const index = codex.getByRole("navigation", { name: "怪物清單" });
  const monsters = [
    { name: "草鼠", level: 3, element: "無 1 級", size: "小型" },
    { name: "刺蜂", level: 7, element: "無 1 級", size: "小型" },
    { name: "礦甲蟲", level: 15, element: "地 2 級", size: "中型" },
    { name: "穴蝠", level: 12, element: "暗 1 級", size: "小型" },
    { name: "潮衛", level: 22, element: "水 2 級", size: "中型" },
    { name: "祭司", level: 24, element: "水 1 級", size: "中型" },
    { name: "守門者", level: 28, element: "水 3 級", size: "大型" },
  ];
  for (const { name, level, element, size } of monsters) {
    await index.getByRole("button", { name, exact: true }).click();
    const details = codex.getByRole("region", { name, exact: true });
    await expect(details).toContainText(`等級 ${level}`);
    await expect(details).toContainText(`屬性 ${element}`);
    await expect(details).toContainText(`體型 ${size}`);
  }

  await index.getByRole("button", { name: "礦甲蟲", exact: true }).click();
  const beetle = codex.getByRole("region", { name: "礦甲蟲", exact: true });
  // Mine beetle's drop table lists 6500, 150, and 40 chances per ten thousand.
  await expect(beetle.getByRole("button")).toHaveText(["礦石 65%", "礦刀 1.5%", "甲蟲卡 0.4%"]);
});

test("用 Tab 和 Enter 瀏覽圖鑑、雙向反查，再回到城鎮或工作桌", async ({ page }) => {
  await page.goto("./");
  const entry = page.getByRole("button", { name: "圖鑑", exact: true });
  await expect(entry).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(entry).toBeFocused();
  await page.keyboard.press("Enter");

  const codex = page.getByRole("dialog", { name: "圖鑑" });
  const close = codex.getByRole("button", { name: "關閉圖鑑" });
  await expect(close).toBeFocused();
  const rat = codex.getByRole("region", { name: "草鼠", exact: true });
  await expect(rat).toContainText("風車草原");
  await expect(rat).toContainText("建議 Base Lv.1");
  await expect(rat).toContainText("被動");
  await expect(rat).toContainText("近戰");
  await tabTo(page, rat.getByRole("button", { name: "草鼠卡 0.13%" }));
  await page.keyboard.press("Enter");

  const card = codex.getByRole("region", { name: "草鼠卡", exact: true });
  await expect(card.getByRole("heading", { name: "草鼠卡" })).toBeFocused();
  await expect(card).toContainText("尚未擁有");
  await tabTo(page, card.getByRole("button", { name: "草鼠 + 風車草原 + 0.13%" }));
  await page.keyboard.press("Enter");
  await expect(rat.getByRole("heading", { name: "草鼠", exact: true })).toBeFocused();

  await tabTo(page, close);
  await page.keyboard.press("Enter");
  await expect(entry).toBeFocused();
  const workbenchButton = page.getByRole("button", { name: "裝備工作桌" });
  await tabTo(page, workbenchButton);
  await page.keyboard.press("Enter");
  const lookup = page
    .getByRole("region", { name: "裝備清單" })
    .getByRole("button", { name: "查來源 舊刀" });
  await tabTo(page, lookup);
  await page.keyboard.press("Enter");
  const blade = codex.getByRole("region", { name: "舊刀", exact: true });
  await expect(blade).toContainText("開局裝備");
  await expect(blade).toContainText("已擁有");
  await tabTo(page, close);
  await page.keyboard.press("Enter");
  await expect(lookup).toBeFocused();
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("點選背包追溯卡片掉落並可回到背包，狩獵期間關閉圖鑑入口", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "fakero:save",
        JSON.stringify({
          schemaVersion: 3,
          baseLevel: 1,
          baseExperience: 0,
          jobLevel: 1,
          jobExperience: 0,
          stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
          money: 0,
          inventory: {
            materials: {},
            consumables: { "red-potion": 1 },
            cards: { "grass-rat-card": 1 },
            equipment: [{ id: 1, kindId: "old-blade", refine: 0, sockets: [] }],
          },
          equipped: { weapon: 1, armor: null },
          nextEquipmentId: 2,
        }),
      );
    });
    await page.goto("./");
    await page.getByRole("button", { name: "裝備工作桌" }).tap();
    await page.getByRole("button", { name: "背包", exact: true }).tap();
    const bag = page.getByRole("region", { name: "背包" });
    await bag.getByRole("button", { name: "查來源 草鼠卡" }).tap();

    const codex = page.getByRole("dialog", { name: "圖鑑" });
    const card = codex.getByRole("region", { name: "草鼠卡", exact: true });
    await expect(card).toContainText("已擁有");
    await card.getByRole("button", { name: "草鼠 + 風車草原 + 0.13%" }).tap();
    await codex
      .getByRole("region", { name: "草鼠", exact: true })
      .getByRole("button", { name: "草鼠卡 0.13%" })
      .tap();
    await expect(card).toBeVisible();
    await codex.getByRole("button", { name: "關閉圖鑑" }).tap();
    await expect(bag).toBeVisible();
    await bag.getByRole("button", { name: "查來源 舊刀" }).tap();
    await expect(codex.getByRole("region", { name: "舊刀", exact: true })).toBeVisible();
    await codex.getByRole("button", { name: "關閉圖鑑" }).tap();

    await page.getByRole("button", { name: "返回風車鎮" }).tap();
    await page.getByRole("button", { name: "出發前往風車草原" }).tap();
    await expect(page.getByRole("button", { name: "暫停" })).toBeVisible();
    await expect(page.getByRole("button", { name: "圖鑑", exact: true })).toHaveCount(0);
  });
});
