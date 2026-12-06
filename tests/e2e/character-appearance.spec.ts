import { expect, test as rosterTest } from "@playwright/test";
import { test } from "./gameplay-test";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { enterIronGuardTrial, finishIronGuardTrial } from "./iron-guard-playthrough";
import { installCharacterSave, starterSave } from "./saved-character";

test.use({ locale: "zh-TW", viewport: { width: 960, height: 540 } });

for (const path of ["atlases/hero.json", "appearances/dagger.png"]) {
  rosterTest(`造型預覽素材 ${path} 載入失敗後可重試`, async ({ page }) => {
    await page.route(`**/assets/art/${path}`, (route) => route.abort(), { times: 1 });
    await page.goto("./");
    await page.getByRole("button", { name: "建立角色", exact: true }).click();
    await page.getByRole("textbox", { name: "角色名字" }).fill("風車旅人");
    await page.getByRole("button", { name: "下一步" }).click();

    await expect(page.getByRole("status").getByText("角色外觀暫時無法顯示")).toBeVisible();
    await page.getByRole("button", { name: "重試預覽" }).click();
    await expect(page.getByRole("img", { name: "角色外觀" })).toBeVisible();
    await expect
      .poll(() =>
        page
          .locator('[data-paper-doll-part="weapon"] img')
          .evaluate((image) => (image instanceof HTMLImageElement ? image.naturalWidth : 0)),
      )
      .toBeGreaterThan(0);
  });
}

test.describe("角色欄預覽", () => {
  test.use({ autoEnter: false });

  test("素材失敗時，可從選角按鈕用鍵盤前往重試", async ({ page }) => {
    await page.route("**/assets/art/atlases/hero.json", (route) => route.abort(), { times: 1 });
    await page.goto("./");
    const slot = page.getByRole("button", { name: "第 1 欄：試玩者" });
    const retry = page.getByRole("button", { name: "重試預覽" });
    await expect(slot).toBeFocused();
    await expect(retry).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(retry).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(slot.locator('[data-paper-doll-part="body"]')).toBeVisible();
  });
});

test("女型初心者在試煉中保留造型，轉職後在獵場顯示女型鐵衛", async ({ page, context }) => {
  test.setTimeout(60_000);
  await pauseHuntClock(page);
  await installCharacterSave(page, {
    ...starterSave,
    appearance: "female",
    baseLevel: 12,
    jobLevel: 10,
    skills: { ...starterSave.skills, basic: 9 },
    stats: { ...starterSave.stats, str: 13, vit: 12, dex: 12 },
  });

  await page.goto("./?e2e&seed=168");
  await enterIronGuardTrial(page);
  const trainee = (await readHuntProbe(page)).player;
  expect(trainee.layers).toContainEqual(
    expect.objectContaining({ part: "body", texture: "hero-female" }),
  );

  await finishIronGuardTrial(page, context, false);
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  const promoted = (await readHuntProbe(page)).player;
  expect(promoted.layers).toContainEqual(
    expect.objectContaining({ part: "body", texture: "iron-guard-female" }),
  );
});
