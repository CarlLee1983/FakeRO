import { expect, test } from "@playwright/test";
import { huntMineBeetle, keyActivate, openMineFixture } from "./mine-playthrough";

test.use({ screenshot: "only-on-failure" });

test("從南側入口獵礦甲蟲，把新礦刀 #3 和礦石帶回城並重開", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1200, height: 800 });
  await openMineFixture(page);
  const mine = page.getByRole("region", { name: "廢棄礦坑" });
  await expect(mine.getByText("建議 Base Lv.3")).toBeVisible();
  await expect(mine.getByText(/礦甲蟲/)).toBeVisible();
  const drops = mine
    .getByRole("term")
    .filter({ hasText: /^可得物品$/ })
    .locator("+ dd");
  await expect(drops).toBeVisible();
  const names = (await drops.textContent())?.split("、") ?? [];
  expect(names).toEqual(expect.arrayContaining(["礦石", "礦刀", "甲蟲卡"]));
  expect(new Set(names).size).toBe(names.length);
  await keyActivate(page, page.getByRole("button", { name: "裝備工作桌" }));
  await expect(page.getByRole("button", { name: "+0 礦刀 #2", exact: true })).toBeVisible();
  await keyActivate(page, page.getByRole("button", { name: "返回風車鎮" }));
  await keyActivate(page, page.getByRole("button", { name: "出發前往廢棄礦坑" }));
  await huntMineBeetle(page);
  await keyActivate(page, page.getByRole("button", { name: "返回城鎮" }));

  async function checkTownGear() {
    await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
    const stats = page.getByRole("region", { name: "角色狀態" });
    await expect(stats.getByRole("term").filter({ hasText: /^錢$/ }).locator("+ dd")).toHaveText(
      "28",
    );
    await expect(
      stats
        .getByRole("term")
        .filter({ hasText: /^礦石$/ })
        .locator("+ dd"),
    ).toHaveText("5");
    await expect(stats.getByRole("progressbar", { name: "Base 經驗" })).toHaveAttribute(
      "value",
      "12",
    );
    await expect(stats.getByRole("progressbar", { name: "Job 經驗" })).toHaveAttribute(
      "value",
      "5",
    );
    await keyActivate(page, page.getByRole("button", { name: "裝備工作桌" }));
    for (const label of ["+0 礦刀 #2", "+0 礦刀 #3"]) {
      await keyActivate(page, page.getByRole("button", { name: label, exact: true }));
      const preview = page
        .getByRole("region", { name: label })
        .getByRole("region", { name: "換穿後" });
      await expect(preview.getByText(label, { exact: true })).toBeVisible();
      await expect(
        preview
          .getByRole("term")
          .filter({ hasText: /^攻擊$/ })
          .locator("+ dd"),
      ).toHaveText("+8");
      await expect(
        preview
          .getByRole("term")
          .filter({ hasText: /^精煉$/ })
          .locator("+ dd"),
      ).toHaveText("+0");
      await expect(
        preview
          .getByRole("term")
          .filter({ hasText: /^洞數$/ })
          .locator("+ dd"),
      ).toHaveText("1");
      await expect(preview.getByText("空洞", { exact: true })).toBeVisible();
    }
  }

  await checkTownGear();
  await page.reload();
  await page.clock.runFor(100);
  await checkTownGear();
});
