import { expect, type Page, test } from "@playwright/test";

async function hasHuntExperience(page: Page) {
  const frame = await page.locator("canvas").screenshot({ scale: "css" });
  return page.evaluate(async (image) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${image}`)).blob(),
    );
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("無法讀取遊戲畫面");
    context.drawImage(bitmap, 0, 0);
    // Sample inside the left edge of the Base experience bar at logical 960×540.
    const x = Math.round((36 / 960) * bitmap.width);
    const y = Math.round((451 / 540) * bitmap.height);
    const [red, green, blue] = context.getImageData(x, y, 1, 1).data;
    return red === 240 && green === 192 && blue === 105;
  }, frame.toString("base64"));
}

test("狩獵擊殺後立即重新整理，經驗與錢仍在城鎮", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  const returnButton = page.getByRole("button", { name: "返回城鎮" });
  await expect(returnButton).toBeVisible();

  await page.keyboard.down("d");
  await page.keyboard.down("s");
  await page.keyboard.down("Space");
  try {
    // Walk southeast out of the entrance and toward the southern grass rats.
    await page.waitForTimeout(1200);
    await page.keyboard.up("d");
    await page.keyboard.up("s");
    await expect(returnButton).toBeHidden();
    await expect.poll(() => hasHuntExperience(page)).toBe(true);
  } finally {
    await page.keyboard.up("d");
    await page.keyboard.up("s");
    await page.keyboard.up("Space");
  }
  expect(await page.evaluate(() => localStorage.getItem("fakero:save"))).toBeNull();

  await page.reload();
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  const base = page.getByRole("progressbar", { name: "Base 經驗" });
  const job = page.getByRole("progressbar", { name: "Job 經驗" });
  expect(Number(await base.getAttribute("value"))).toBeGreaterThan(0);
  expect(Number(await job.getAttribute("value"))).toBeGreaterThan(0);
  const money = page
    .getByRole("term")
    .filter({ hasText: /^錢$/ })
    .locator("..")
    .getByRole("definition");
  expect(Number(await money.textContent())).toBeGreaterThan(0);
});

test("主存檔毀損時可從備份還原，寫入失敗後可以重試", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => {
    localStorage.setItem("fakero:save", "{");
    localStorage.setItem(
      "fakero:save-backup",
      JSON.stringify({
        schemaVersion: 1,
        baseLevel: 1,
        baseExperience: 5,
        jobLevel: 1,
        jobExperience: 2,
        money: 1,
        materials: {},
        potions: 3,
      }),
    );
  });
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "fakero:save") {
        Storage.prototype.setItem = setItem;
        throw new DOMException("Save failed", "QuotaExceededError");
      }
      setItem.call(this, key, value);
    };
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "存檔需要復原" })).toBeVisible();
  await expect(page.getByRole("button", { name: "開新角色" })).toBeVisible();
  const restore = page.getByRole("button", { name: "從備份還原" });
  await restore.click();
  await expect(page.getByRole("alert")).toHaveText("存檔寫入失敗，最新進度尚未儲存。");
  await restore.click();
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  await expect(page.getByRole("alert")).toBeEmpty();
  await expect(page.getByRole("progressbar", { name: "Base 經驗" })).toHaveAttribute("value", "5");
});
