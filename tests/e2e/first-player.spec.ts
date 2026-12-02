import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const manual = readFileSync(new URL("../../docs/playtest/milestone-4.md", import.meta.url), "utf8");
const commands = Array.from(
  manual.matchAll(/^```js\r?\n(localStorage\.setItem\(\s*"fakero:save",[\s\S]*?)^```\r?$/gm),
  ([, command]) => command,
);

async function loadStage(page: Page, stage: number, baseLevel: number) {
  const command = commands[stage - 1];
  if (!command) throw new Error(`手冊缺少第 ${stage} 段的載入指令`);
  await Promise.all([page.waitForEvent("framenavigated"), page.evaluate(command)]);
  await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
  await expect(page.getByText(`Base 等級 ${baseLevel}`, { exact: true })).toBeVisible();
}

async function openBackpack(page: Page) {
  await page.getByRole("button", { name: "裝備工作桌" }).click();
  await page.getByRole("button", { name: "背包", exact: true }).click();
  return page.getByRole("region", { name: "背包", exact: true });
}

test("手冊指令可從一般入口切換首次玩家測試存檔", async ({ page }) => {
  expect(commands).toHaveLength(3);
  await page.goto("./?e2e");
  await test.step("第一段載入全新角色", async () => {
    await loadStage(page, 1, 1);
    await expect(page.getByText("Job 等級 1", { exact: true })).toBeVisible();
    const money = page.getByRole("term").filter({ hasText: /^錢$/ });
    await expect(money.locator("..").getByRole("definition")).toHaveText("0");
    const bag = await openBackpack(page);
    const equipment = bag.getByRole("list", { name: "裝備" }).getByRole("listitem");
    await expect(equipment).toHaveCount(1);
    await expect(equipment).toContainText("+0 舊刀 #1 穿戴中");
    await expect(bag.getByRole("region", { name: "消耗品" }).getByRole("definition")).toHaveText(
      "3",
    );
  });

  await test.step("第二段載入有礦石且無洞裝的角色", async () => {
    await loadStage(page, 2, 3);
    const bag = await openBackpack(page);
    const equipment = bag.getByRole("list", { name: "裝備" }).getByRole("listitem");
    await expect(equipment).toHaveCount(1);
    await expect(equipment).toContainText("+0 舊刀 #1 穿戴中");
    const materials = bag.getByRole("region", { name: "素材" });
    await expect(materials.getByText("礦石", { exact: true })).toBeVisible();
    await expect(materials.getByRole("definition")).toHaveText("2");
  });

  await test.step("第三段載入穿戴 +1 空洞礦刀且有未插草鼠卡的角色", async () => {
    await loadStage(page, 3, 5);
    const bag = await openBackpack(page);
    await expect(bag.getByRole("list", { name: "裝備" })).toContainText("+1 礦刀 #2 穿戴中");
    const looseCards = bag.getByRole("region", { name: "未插卡片" });
    await expect(looseCards.getByText("草鼠卡", { exact: true })).toBeVisible();
    await expect(looseCards.getByRole("definition")).toHaveText("1");
    await page.getByRole("button", { name: "背包", exact: true }).click();
    await expect(page.getByRole("region", { name: "目前穿戴" })).toContainText("空洞");
  });
});
