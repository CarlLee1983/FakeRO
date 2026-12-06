import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./gameplay-test";
import { pauseHuntClock } from "./hunt-clock";
import { keyActivate } from "./mine-playthrough";
import { huntTemple, seedTempleWandering } from "./temple-playthrough";

function value(region: Locator, name: string) {
  return region
    .locator("dt")
    .filter({ hasText: new RegExp(`^${name}$`) })
    .locator("+ dd");
}

let fixtureBundle: Buffer | undefined;

test.use({ screenshot: "only-on-failure", locale: "zh-TW" });

for (const { name, viewport, mobile } of [
  { name: "桌面滑鼠", viewport: { width: 960, height: 540 }, mobile: false },
  { name: "手機橫向觸控", viewport: { width: 844, height: 390 }, mobile: true },
] as const) {
  test.describe(name, () => {
    test.use({ viewport, isMobile: mobile, hasTouch: mobile });

    test("從神殿拾取潮祭卡與潮紋刀，回城反查、插卡換穿並重整", async ({ page, context }, info) => {
      test.setTimeout(150_000);
      const button = (name: string, within: Page | Locator = page) =>
        within.getByRole("button", { name, exact: true });
      const activate = (target: Locator) => (mobile ? target.tap() : keyActivate(page, target));

      fixtureBundle ??= execFileSync(
        "bun",
        [
          "build",
          fileURLToPath(new URL("./fixtures/temple-playthrough.ts", import.meta.url)),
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
      if (!mobile) await seedTempleWandering(page);
      await page.goto("./?e2e");
      await page.clock.runFor(100);
      const town = page.getByRole("region", { name: "角色狀態" });
      await expect(town.getByText("Base 等級 26")).toBeVisible();
      await expect(town.getByText("Job 等級 4")).toBeVisible();
      await expect(town.getByRole("progressbar", { name: "Base 經驗" })).toHaveAttribute(
        "value",
        "0",
      );
      await expect(town.getByRole("progressbar", { name: "Job 經驗" })).toHaveAttribute(
        "value",
        "0",
      );
      await expect(value(town, "錢")).toHaveText("20");
      await expect(value(town, "紅藥")).toHaveText("4");
      const temple = page.getByRole("region", { name: "沉沒神殿" });
      await expect(temple.getByText("建議 Base Lv.5")).toBeVisible();
      await activate(button("出發前往沉沒神殿", temple));
      await huntTemple(page, context, mobile, info);
      await activate(button("返回城鎮"));

      async function checkRewards() {
        const money = value(town, "錢");
        await expect(money).toHaveText("20");
        await expect(value(town, "礦石")).toHaveText("3");
        await expect(value(town, "紅藥")).toHaveText(/^[0-4]$/);
        return {
          money: Number(await money.textContent()),
          potions: Number(await value(town, "紅藥").textContent()),
        };
      }
      const rewards = await checkRewards();

      await activate(button("裝備工作桌"));
      await activate(button("背包"));
      const loose = page.getByRole("region", { name: "未插卡片" });
      await expect(loose.getByText("潮祭卡", { exact: true })).toBeVisible();
      await expect(loose.getByRole("definition")).toHaveText("1");
      const codex = page.getByRole("dialog", { name: "圖鑑" });
      const cardSource = button("查來源 潮祭卡", loose);
      await activate(cardSource);
      const cardEntry = codex.getByRole("region", { name: "潮祭卡", exact: true });
      await expect(cardEntry).toContainText("已擁有");
      await activate(button("祭司 + 沉沒神殿 + 0.5%", cardEntry));
      const priest = codex.getByRole("region", { name: "祭司", exact: true });
      await expect(priest.getByText("沉沒神殿 · 建議 Base Lv.5", { exact: true })).toBeVisible();
      await expect(priest.getByText("主動 · 非近戰", { exact: true })).toBeVisible();
      async function closeCodex(source: Locator, entry: Locator) {
        const close = button("關閉圖鑑", codex);
        if (mobile) {
          await close.tap();
        } else {
          await expect(entry.getByRole("heading", { level: 2 })).toBeFocused();
          for (const target of [button("物品", codex), button("怪物", codex), close]) {
            await page.keyboard.press("Shift+Tab");
            await expect(target).toBeFocused();
          }
          await page.keyboard.press("Enter");
          await expect(source).toBeFocused();
        }
        await expect(codex).toBeHidden();
      }
      await closeCodex(cardSource, priest);
      await activate(button("背包"));

      const equipment = page.getByRole("region", { name: "裝備清單" });
      const bladeSource = button("查來源 潮紋刀", equipment);
      await activate(bladeSource);
      const bladeEntry = codex.getByRole("region", { name: "潮紋刀", exact: true });
      await expect(button("潮衛 + 沉沒神殿 + 1%", bladeEntry)).toBeVisible();
      await expect(button("守門者 + 沉沒神殿 + 25%", bladeEntry)).toBeVisible();
      await closeCodex(bladeSource, bladeEntry);

      await expect(button("+0 舊刀 #1", equipment)).toBeVisible();
      await expect(button("+3 礦刀［1］ #2 穿戴中", equipment)).toBeVisible();
      await expect(button("+3 皮甲［1］ #3 穿戴中", equipment)).toBeVisible();
      await activate(button("+0 潮紋刀 #5", equipment));

      const complete = async (dialog: Locator, result: string) => {
        await activate(button("確認", dialog));
        await expect(dialog.getByRole("status")).toHaveText(result);
        await activate(button("完成", dialog));
      };

      await activate(button("插入潮祭卡"));
      const insert = page.getByRole("dialog", { name: "插入潮祭卡" });
      await expect(insert).toContainText("+0 潮紋刀 #5 · 第 1 洞");
      await expect(insert).toContainText("費用 免費");
      await complete(insert, "已插入潮祭卡。");

      await activate(button("背包"));
      await expect(loose.getByText("無", { exact: true })).toBeVisible();
      await activate(button("背包"));
      await activate(button("+0 潮紋刀 #5", equipment));

      const current = page.getByRole("region", { name: "目前穿戴", exact: true });
      const candidate = page.getByRole("region", { name: "換穿後", exact: true });
      async function checkGear(
        column: Locator,
        label: string,
        attack: string,
        refine: string,
        card: string,
      ) {
        await expect(column.getByText(label, { exact: true })).toBeVisible();
        await expect(value(column, "攻擊")).toHaveText(attack);
        await expect(value(column, "精煉")).toHaveText(refine);
        await expect(value(column, "洞內卡片")).toHaveText(card);
      }
      await checkGear(current, "+3 礦刀［1］ #2", "+88", "+3", "空洞");
      await checkGear(candidate, "+0 潮紋刀 #5", "+55", "+0", "潮祭卡");
      await expect(value(candidate, "效果")).toContainText("對火屬性怪物的傷害 +20%");
      await expect(value(candidate, "效果")).toContainText("攻擊火屬性怪物時");
      const comparison = page.getByRole("region", { name: "武器比較" });
      const left = await current.boundingBox();
      const right = await candidate.boundingBox();
      if (!left || !right) throw new Error("找不到武器比較欄");
      expect(left.x + left.width).toBeLessThan(right.x);
      expect(left.y).toBe(right.y);
      await comparison.screenshot({
        path: info.outputPath("04-weapon-comparison.png"),
        scale: "css",
      });
      await activate(button("穿戴 +0 潮紋刀 #5"));
      const equip = page.getByRole("dialog", { name: "穿戴 +0 潮紋刀 #5" });
      await expect(value(equip, "總攻擊")).toHaveText("131 → 98");
      await expect(value(equip, "總防禦")).toHaveText("24 → 24");
      await complete(equip, "已穿戴 +0 潮紋刀 #5");
      await expect(button("+0 潮紋刀 #5 穿戴中", equipment)).toBeVisible();

      await activate(button("返回風車鎮"));
      expect(await checkRewards()).toEqual(rewards);
      await page.reload();
      await page.clock.runFor(100);
      expect(await checkRewards()).toEqual(rewards);
      await activate(button("裝備工作桌"));
      await expect(button("+0 潮紋刀 #5 穿戴中", equipment)).toBeVisible();
      await expect(button("+3 皮甲［1］ #3 穿戴中", equipment)).toBeVisible();
      await activate(button("+3 礦刀［1］ #2", equipment));
      await checkGear(current, "+0 潮紋刀 #5", "+55", "+0", "潮祭卡");
      await checkGear(candidate, "+3 礦刀［1］ #2", "+88", "+3", "空洞");
      await activate(button("+3 皮甲［1］ #3 穿戴中", equipment));
      await expect(value(current, "洞內卡片")).toHaveText("草鼠卡");
      await expect(value(current, "精煉")).toHaveText("+3");
      await activate(button("+0 鐵盾［1］ #4 穿戴中", equipment));
      await expect(value(current, "洞內卡片")).toHaveText("甲蟲卡");
      await info.attach("神殿路線觀察", {
        contentType: "application/json",
        body: JSON.stringify({
          money: rewards.money,
          ore: 3,
          potionsUsed: 4 - rewards.potions,
          potionsRemaining: rewards.potions,
        }),
      });
    });
  });
}
