import { expect, type Page } from "@playwright/test";
import { test } from "./gameplay-test";
import { clickCanvas } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { pickupButton } from "./hunt-pickup";
import { readHuntProbe } from "./hunt-probe";
import {
  defeatBeetlesForPickup,
  routeMinePickupFixture,
  whileMovingEast,
} from "./mine-pickup-fixture";

test.beforeEach(async ({ page }) => {
  await routeMinePickupFixture(page);
});

async function pickDrop(page: Page, hasTouch: boolean, index: number) {
  if (hasTouch) {
    await pickupButton(page).tap();
  } else {
    const drop = (await readHuntProbe(page)).drops[index];
    if (!drop) throw new Error("找不到即將拾取的掉落物");
    await clickCanvas(page, drop);
  }
  const step = page.getByRole("button", { name: "一個物理步" });
  for (let frame = 0; frame < 7; frame += 1) await step.press("Enter");
}

for (const full of [false, true]) {
  test(
    full ? "背包滿時同一畫面可看到兩個拾取失敗原因" : "依序拾取兩件物品後同時顯示稀有拾取",
    async ({ page, context, hasTouch }) => {
      await page.goto(`./pickup-fixture.html?e2e${full ? "&full" : ""}`);
      await expect(page.locator("canvas")).toHaveAttribute("data-ready", "true");
      const step = page.getByRole("button", { name: "一個物理步" });
      const notices = page.locator(".hunt-pickup");
      await defeatBeetlesForPickup(page, hasTouch);
      expect((await readHuntProbe(page)).drops.some(({ rare }) => rare)).toBe(true);
      await expect(notices).toBeEmpty();

      await whileMovingEast(context, page, hasTouch, async () => {
        await step.press("Enter");
        await step.press("Enter");
        await step.press("Enter");
      });
      expect((await readHuntProbe(page)).drops).toHaveLength(2);
      await expect(notices).toBeEmpty();
      await pickDrop(page, hasTouch, 0);
      if (full && hasTouch) {
        await whileMovingEast(context, page, true, async () => {
          for (let frame = 0; frame < 12; frame += 1) await step.press("Enter");
        });
      }
      await pickDrop(page, hasTouch, full ? 1 : 0);

      if (full) {
        await expect(notices).toContainText("無法拾取 甲蟲卡（堆疊已滿）");
        await expect(notices).toContainText("無法拾取 礦刀［1］（裝備編號已達上限）");
        expect((await readHuntProbe(page)).drops.some(({ rare }) => rare)).toBe(true);
        await expect(notices).toBeEmpty({ timeout: 4000 });
      } else {
        await expect(notices).toHaveText("拾取稀有物品 甲蟲卡、礦刀［1］");
        expect((await readHuntProbe(page)).drops.some(({ rare }) => rare)).toBe(false);
      }
      await page.getByRole("button", { name: "返回城鎮" }).click();
      await expect(notices).toBeEmpty();
      await page.getByRole("button", { name: "裝備工作桌" }).click();
      const equipment = page.getByRole("region", { name: "裝備清單" });
      await expect(equipment.getByRole("button", { name: "+0 礦刀［1］ #3" })).toHaveCount(
        full ? 0 : 1,
      );
      await page.getByRole("button", { name: "背包", exact: true }).click();
      const cards = page.getByRole("region", { name: "未插卡片" });
      await expect(cards.getByRole("definition")).toHaveText(full ? "9007199254740991" : "1");
    },
  );
}

test("先拾取甲蟲卡再遇到裝備上限，提示各自到期且回城清空", async ({ page, hasTouch }) => {
  await pauseHuntClock(page);

  const notices = page.locator(".hunt-pickup");
  const cardNotice = "拾取稀有物品 甲蟲卡";
  const bladeNotice = "無法拾取 礦刀［1］（裝備編號已達上限）";

  async function collectInSeparateFrames() {
    await page.goto("./pickup-fixture.html?e2e&mixed");
    await page.clock.runFor(500);
    await expect(page.locator("canvas")).toHaveAttribute("data-ready", "true");
    await defeatBeetlesForPickup(page, hasTouch);
    await expect(notices).toBeEmpty();

    await pickDrop(page, hasTouch, 0);
    await page.clock.runFor(100);
    await expect(notices).toHaveText(cardNotice);
    await page.clock.runFor(1000);

    await pickDrop(page, hasTouch, 0);
    await page.clock.runFor(100);
    await expect(notices.getByText(cardNotice, { exact: true })).toBeVisible({ timeout: 1000 });
    await expect(notices.getByText(bladeNotice, { exact: true })).toBeVisible();
    await expect(notices.locator("p")).toHaveCount(2);
  }

  await collectInSeparateFrames();
  await page.clock.runFor(2000);
  await expect(notices).toHaveText(bladeNotice);
  await page.clock.runFor(1100);
  await expect(notices).toBeEmpty();

  await collectInSeparateFrames();
  await page.getByRole("button", { name: "返回城鎮" }).click();
  await expect(notices).toBeEmpty();
  await page.clock.runFor(3100);
  await expect(notices).toBeEmpty();
});
