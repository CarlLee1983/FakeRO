import { devices, expect, type Locator, type Page, test } from "@playwright/test";

async function delayAutosave(page: Page) {
  await page.addInitScript(() => {
    // Leave rendering and input clocks running while isolating the 2-second autosave timer.
    const schedule = window.setTimeout.bind(window);
    Object.defineProperty(window, "setTimeout", {
      configurable: true,
      value: (handler: TimerHandler, delay?: number, ...args: unknown[]) =>
        schedule(handler, delay === 2000 ? 60_000 : delay, ...args),
    });
  });
}

async function hasHuntExperience(page: Page) {
  const frame = await page.locator("canvas").screenshot({
    scale: "css",
    // The mobile joystick overlays the canvas HUD without changing the rendered experience bar.
    style: ".touch-controls { opacity: 0 !important; }",
  });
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
  await delayAutosave(page);
  await page.goto("./");
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  const returnButton = page.getByRole("button", { name: "返回城鎮" });
  await expect(returnButton).toBeVisible();

  await page.keyboard.down("d");
  await page.keyboard.down("s");
  await page.keyboard.down("Space");
  try {
    // Walk southeast out of the entrance and toward the southern grass rats.
    await expect(returnButton).toBeHidden();
    await page.keyboard.up("d");
    await page.keyboard.up("s");
    await expect.poll(() => hasHuntExperience(page), { timeout: 8000 }).toBe(true);
  } finally {
    await page.keyboard.up("d");
    await page.keyboard.up("s");
    await page.keyboard.up("Space");
  }
  expect(await page.evaluate(() => localStorage.getItem("fakero:save"))).toBeNull();

  await page.reload();
  const progress = await readTownProgress(page);
  expect(progress.base).toBeGreaterThan(0);
  expect(progress.job).toBeGreaterThan(0);
  expect(progress.money).toBeGreaterThan(0);
});

async function readTownProgress(page: Page) {
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  const base = page.getByRole("progressbar", { name: "Base 經驗" });
  const job = page.getByRole("progressbar", { name: "Job 經驗" });
  const money = page
    .getByRole("term")
    .filter({ hasText: /^錢$/ })
    .locator("..")
    .getByRole("definition");
  return {
    base: Number(await base.getAttribute("value")),
    job: Number(await job.getAttribute("value")),
    money: Number(await money.textContent()),
  };
}

async function center(control: Locator) {
  const box = await control.boundingBox();
  if (!box) throw new Error("找不到觸控按鈕");
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("觸控擊殺後，暫停選單開啟時切到背景也會儲存", async ({ context, page }) => {
    await delayAutosave(page);
    await page.goto("./");
    await page.getByRole("button", { name: "出發前往風車草原" }).tap();
    const returnButton = page.getByRole("button", { name: "返回城鎮" });
    await expect(returnButton).toBeVisible();
    const stick = page.getByRole("button", { name: "移動搖桿" });
    const attack = page.getByRole("button", { name: "普攻" });
    await expect(stick).toBeVisible();
    await expect(attack).toBeVisible();

    const touch = await context.newCDPSession(page);
    const thumb = { ...(await center(stick)), id: 1 };
    const sword = { ...(await center(attack)), id: 2 };
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [thumb, sword],
    });
    try {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ ...thumb, x: thumb.x + 26, y: thumb.y + 26 }, sword],
      });
      await expect(returnButton).toBeHidden();
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [thumb, sword],
      });
      await expect.poll(() => hasHuntExperience(page), { timeout: 8000 }).toBe(true);
    } finally {
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }

    await page.getByRole("button", { name: "暫停", exact: true }).tap();
    const menu = page.getByRole("dialog", { name: "遊戲暫停" });
    await expect(menu).toBeVisible();
    const saves = await page.evaluate(() => {
      const before = localStorage.getItem("fakero:save");
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
      const after = localStorage.getItem("fakero:save");
      Reflect.deleteProperty(document, "hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      return { before, after };
    });
    expect(saves.before).toBeNull();
    expect(saves.after).not.toBeNull();
    await expect(menu).toBeVisible();
    await page.getByRole("button", { name: "繼續狩獵" }).tap();
    await expect(stick).toBeVisible();

    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
    try {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ ...thumb, x: thumb.x - 26, y: thumb.y - 26 }],
      });
      await expect(returnButton).toBeVisible();
    } finally {
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await returnButton.tap();
    const progress = await readTownProgress(page);
    expect(progress.base).toBeGreaterThan(0);
    expect(progress.job).toBeGreaterThan(0);
    expect(progress.money).toBeGreaterThan(0);
    await page.reload();
    expect(await readTownProgress(page)).toEqual(progress);
  });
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
