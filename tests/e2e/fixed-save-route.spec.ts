import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page } from "@playwright/test";
import {
  returnAfterGatekeeper,
  returnWithMeadowCard,
  returnWithMineBlade,
} from "./fixed-save-hunts";
import { test } from "./gameplay-test";
import { pauseHuntClock } from "./hunt-clock";

function value(region: Locator, name: string) {
  return region
    .locator("dt")
    .filter({ hasText: new RegExp(`^${name}$`) })
    .locator("+ dd");
}

function button(within: Page | Locator, name: string) {
  return within.getByRole("button", { name, exact: true });
}

let fixtureBundle: Buffer | undefined;

async function openFixedSave(page: Page) {
  fixtureBundle ??= execFileSync(
    "bun",
    [
      "build",
      fileURLToPath(new URL("./fixtures/fixed-save-route.ts", import.meta.url)),
      "--target=browser",
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  await page.route(
    "**/assets/index-*.js",
    (route) => route.fulfill({ contentType: "text/javascript", body: fixtureBundle }),
    { times: 1 },
  );
  await pauseHuntClock(page);
  await page.goto("./?e2e&seed=7");
  await page.clock.runFor(100);
}

test.use({ screenshot: "only-on-failure", locale: "zh-TW" });

for (const { name, viewport, mobile } of [
  { name: "桌面滑鼠", viewport: { width: 960, height: 540 }, mobile: false },
  { name: "手機橫向觸控", viewport: { width: 844, height: 390 }, mobile: true },
] as const) {
  test.describe(name, () => {
    test.use({ viewport, isMobile: mobile, hasTouch: mobile });

    test("走完三張獵場並保留 +1 礦刀［1］與插卡皮甲［1］", async ({ page, context }, info) => {
      test.setTimeout(120_000);
      await openFixedSave(page);
      const activate = (target: Locator) => (mobile ? target.tap() : target.click());
      const select = (name: string, within: Page | Locator = page) =>
        activate(button(within, name));
      const town = page.getByRole("region", { name: "角色狀態" });
      const equipment = page.getByRole("region", { name: "裝備清單" });
      const home = () => select("返回城鎮");

      const initialEquipment = ["+0 舊刀 #1 穿戴中", "+0 皮甲［1］ #2 穿戴中"];
      const finalEquipment = ["+0 舊刀 #1", "+0 皮甲［1］ #2 穿戴中", "+1 礦刀［1］ #3 穿戴中"];

      async function checkTown(money: number, ore: number, potions: number | RegExp) {
        await expect(value(town, "錢")).toHaveText(String(money));
        await expect(value(town, "礦石")).toHaveText(String(ore));
        const count = value(town, "紅藥");
        await expect(count).toHaveText(typeof potions === "number" ? String(potions) : potions);
        return Number(await count.textContent());
      }

      async function checkGear(labels: readonly string[]) {
        await expect(equipment.getByRole("listitem")).toHaveCount(labels.length);
        for (const label of labels) await expect(button(equipment, label)).toBeVisible();
      }

      async function checkBackpack({
        ore,
        potions,
        card,
      }: {
        ore: number;
        potions: number;
        card: boolean;
      }) {
        await select("背包");
        const pack = page.getByRole("region", { name: "背包", exact: true });
        const materials = pack.getByRole("region", { name: "素材", exact: true });
        const consumables = pack.getByRole("region", { name: "消耗品", exact: true });
        const cards = pack.getByRole("region", { name: "未插卡片", exact: true });
        for (const { section, item, count } of [
          { section: materials, item: "礦石", count: ore },
          { section: consumables, item: "紅藥", count: potions },
          { section: cards, item: "草鼠卡", count: card ? 1 : 0 },
        ]) {
          if (count === 0) {
            await expect(section.getByText("無", { exact: true })).toBeVisible();
          } else {
            await expect(section.getByText(item, { exact: true })).toBeVisible();
            await expect(section.getByRole("definition")).toHaveText([String(count)]);
          }
        }
        await select("背包");
      }

      async function transact(title: string, result: string) {
        await select(title);
        const dialog = page.getByRole("dialog", { name: title, exact: true });
        await select("確認", dialog);
        await expect(dialog.getByRole("status")).toHaveText(result);
        await select("完成", dialog);
      }

      await test.step("固定開局存檔", async () => {
        await expect(town.getByText("Base 等級 26", { exact: true })).toBeVisible();
        await expect(town.getByText("Job 等級 4", { exact: true })).toBeVisible();
        for (const name of ["Base 經驗", "Job 經驗"]) {
          await expect(town.getByRole("progressbar", { name })).toHaveAttribute("value", "0");
        }
        await checkTown(80, 0, 4);
        await select("裝備工作桌");
        await checkGear(initialEquipment);
        await checkBackpack({ ore: 0, potions: 4, card: false });
        await select("返回風車鎮");
      });

      await test.step("風車草原取得草鼠卡", async () => {
        await select("出發前往風車草原");
        await returnWithMeadowCard(page, context, mobile);
        await home();
        await checkTown(80, 0, 4);
        await select("裝備工作桌");
        await checkGear(initialEquipment);
        await checkBackpack({ ore: 0, potions: 4, card: true });
        await select("返回風車鎮");
      });

      await test.step("廢棄礦坑取得礦刀［1］與一個礦石，回城精煉、插卡、穿戴", async () => {
        await select("出發前往廢棄礦坑");
        await returnWithMineBlade(page, context, mobile);
        await home();
        await checkTown(80, 1, 4);
        await select("裝備工作桌");
        await checkGear([...initialEquipment, "+0 礦刀［1］ #3"]);
        await checkBackpack({ ore: 1, potions: 4, card: true });
        await select("+0 礦刀［1］ #3", equipment);
        await transact("精煉 +0 礦刀［1］ #3", "礦刀［1］ #3 升至 +1。");
        await transact("穿戴 +1 礦刀［1］ #3", "已穿戴 +1 礦刀［1］ #3");
        await select("+0 皮甲［1］ #2 穿戴中", equipment);
        await transact("插入草鼠卡", "已插入草鼠卡。");
        await select("返回風車鎮");
        await checkTown(30, 0, 4);
      });

      async function checkFinal(potions: number) {
        await select("裝備工作桌");
        await checkGear(finalEquipment);
        await select("+0 皮甲［1］ #2 穿戴中", equipment);
        const worn = page.getByRole("region", { name: "目前穿戴", exact: true });
        await expect(value(worn, "洞內卡片")).toHaveText("草鼠卡");
        await checkBackpack({ ore: 3, potions, card: false });
        await select("返回風車鎮");
      }

      const potions = await test.step("沉沒神殿擊倒守門者，帶三個礦石回城", async () => {
        await select("出發前往沉沒神殿");
        await returnAfterGatekeeper(page, context, mobile);
        await home();
        const remaining = await checkTown(30, 3, /^[0-3]$/);
        await checkFinal(remaining);
        return remaining;
      });

      await test.step("重整後保留完整裝備與背包", async () => {
        await page.reload();
        await page.clock.runFor(100);
        await checkTown(30, 3, potions);
        await checkFinal(potions);
      });

      await info.attach("固定存檔路線觀察", {
        contentType: "application/json",
        body: JSON.stringify({
          money: 30,
          ore: 3,
          potionsUsed: 4 - potions,
          potionsRemaining: potions,
        }),
      });
    });
  });
}
