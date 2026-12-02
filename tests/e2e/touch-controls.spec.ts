import { devices, expect, type Locator, type Page, test } from "@playwright/test";
import { hudPixel, hudRegion, hudScreenshot } from "./hud-sampler";

const phone = devices["iPhone 13 landscape"];
test.use({
  viewport: phone.viewport,
  isMobile: phone.isMobile,
  hasTouch: phone.hasTouch,
  deviceScaleFactor: phone.deviceScaleFactor,
});

async function center(control: Locator) {
  const box = await control.boundingBox();
  if (!box) throw new Error("找不到觸控按鈕");
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

const energyPixel = (page: Page) => hudPixel(page, 924, 414);

test("手機橫向可同時推搖桿移動並施放迴旋斬", async ({ page, context }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();
  const entrance = page.getByRole("button", { name: "返回城鎮" });
  await expect(entrance).toBeVisible();
  const stick = page.getByRole("button", { name: "移動搖桿" });
  const spin = page.getByRole("button", { name: "迴旋斬" });
  await expect(stick).toBeVisible();
  await expect(spin).toBeVisible();
  await expect(page.getByRole("button", { name: "普攻" })).toBeVisible();
  await expect(page.getByRole("button", { name: "紅藥" })).toBeVisible();
  expect(await energyPixel(page)).toEqual([79, 143, 216, 255]);
  const stickBox = await stick.boundingBox();
  if (!stickBox) throw new Error("找不到觸控搖桿");
  for (const y of [344, 371]) {
    const bar = await hudRegion(page, 20, y - 4, 194, 8);
    expect(bar.y + bar.height).toBeLessThanOrEqual(stickBox.y);
    expect(await hudPixel(page, 26, y)).toEqual([201, 180, 138, 255]);
  }

  const touch = await context.newCDPSession(page);
  const thumb = { ...(await center(stick)), id: 1 };
  const action = { ...(await center(spin)), id: 2 };
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ ...thumb, x: thumb.x + 36 }],
  });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ ...thumb, x: thumb.x + 36 }, action],
  });
  try {
    await expect.poll(() => energyPixel(page)).toEqual([201, 180, 138, 255]);
    await expect(entrance).toBeHidden();
  } finally {
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
});

test("回城接受點按和鍵盤，拖出按鈕或取消觸控時留在獵場", async ({ page, context }) => {
  await page.goto("./");
  const depart = page.getByRole("button", { name: "出發前往風車草原" });
  const home = page.getByRole("button", { name: "返回城鎮", exact: true });
  await depart.tap();
  await expect(home).toBeVisible();
  const point = await center(home);
  const touch = await context.newCDPSession(page);

  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: point.x - 150, y: point.y }],
  });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(home).toBeVisible();

  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await expect(home).toBeVisible();

  // Model a touch that reaches the button without a compatibility click reaching the app.
  await home.evaluate((button) => {
    button.addEventListener("click", (event) => event.stopImmediatePropagation(), {
      capture: true,
      once: true,
    });
  });
  await home.tap();
  await expect(depart).toBeVisible();
  await expect(page.getByRole("region", { name: "角色狀態" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await depart.tap();
  await home.press("Enter");
  await expect(depart).toBeVisible();
});

test("手機直向會提示轉為橫向，轉回橫向後可以出發", async ({ page }) => {
  await page.setViewportSize({ width: phone.viewport.height, height: phone.viewport.width });
  await page.goto("./");
  await expect(page.getByText("請轉為橫向")).toBeVisible();
  await expect(page.getByRole("button", { name: "出發前往風車草原" })).toHaveCount(0);

  await page.setViewportSize(phone.viewport);
  await expect(page.getByText("請轉為橫向")).toBeHidden();
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();
  await expect(page.getByRole("button", { name: "移動搖桿" })).toBeVisible();
});

const energyBar = (page: Page) => hudScreenshot(page, 746, 414, 194);

async function setDocumentHidden(page: Page, hidden: boolean) {
  // Keep Chromium rendering frames so a stopped clock must come from the game.
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

test("選單與背景暫停能量回復和戰鬥輸入，恢復可見後繼續", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();
  const entrance = page.getByText("返回城鎮");
  await expect(entrance).toBeVisible();
  await page.getByRole("button", { name: "迴旋斬" }).tap();
  await expect.poll(() => energyPixel(page)).toEqual([201, 180, 138, 255]);
  await page.getByRole("button", { name: "暫停", exact: true }).tap();
  await expect(page.getByRole("dialog", { name: "遊戲暫停" })).toBeVisible();
  const atMenuOpen = await energyBar(page);

  // Hold movement long enough to walk out of the entrance in an active hunt.
  await page.keyboard.down("d");
  try {
    await page.waitForTimeout(800);
    expect(await energyBar(page)).toEqual(atMenuOpen);
    await expect(entrance).toBeVisible();
  } finally {
    await page.keyboard.up("d");
  }

  await setDocumentHidden(page, true);
  await page.getByRole("button", { name: "繼續狩獵" }).tap();
  await expect(page.getByRole("dialog")).toBeHidden();
  const inBackground = await energyBar(page);
  await page.waitForTimeout(800);
  expect(await energyBar(page)).toEqual(inBackground);

  await setDocumentHidden(page, false);
  await expect.poll(() => energyBar(page)).not.toEqual(inBackground);
  await expect(entrance).toBeVisible();
});

test("暫停期間按住 Q，恢復時的按鍵重複不會施放迴旋斬", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();
  await expect.poll(() => energyPixel(page)).toEqual([79, 143, 216, 255]);
  await page.getByRole("button", { name: "暫停", exact: true }).tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.down("q");
  try {
    await page.getByRole("button", { name: "繼續狩獵" }).tap();
    await expect(page.getByRole("button", { name: "迴旋斬" })).toBeVisible();
    await page.keyboard.down("q");
    await page.waitForTimeout(200);
    expect(await energyPixel(page)).toEqual([79, 143, 216, 255]);
  } finally {
    await page.keyboard.up("q");
  }
  await page.keyboard.press("q");
  await expect.poll(() => energyPixel(page)).toEqual([201, 180, 138, 255]);
  await page.getByRole("button", { name: "返回城鎮" }).tap();
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();
  await expect.poll(() => energyPixel(page)).toEqual([79, 143, 216, 255]);
});

test("暫停期間按下 Q，恢復後同一幀放開也不會施放", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();
  await expect.poll(() => energyPixel(page)).toEqual([79, 143, 216, 255]);

  await page.evaluate(() => {
    // Pause, resume, and release in one browser task before the next game tick.
    const options = { code: "KeyQ", key: "q", keyCode: 81, bubbles: true };
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new KeyboardEvent("keydown", options));
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new KeyboardEvent("keyup", options));
  });
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  expect(await energyPixel(page)).toEqual([79, 143, 216, 255]);
  await page.keyboard.press("q");
  await expect.poll(() => energyPixel(page)).toEqual([201, 180, 138, 255]);
});

test("較矮的手機橫向畫面仍可讀取 Job 條和迴旋斬冷卻", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 240 });
  await page.goto("./");
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();

  const stick = await page.getByRole("button", { name: "移動搖桿" }).boundingBox();
  const spin = page.getByRole("button", { name: "迴旋斬" });
  const action = await spin.boundingBox();
  if (!stick || !action) throw new Error("找不到觸控按鈕");
  const job = await hudRegion(page, 20, 367, 194, 8);
  expect(job.y + job.height).toBeLessThanOrEqual(stick.y);
  expect(await hudPixel(page, 26, 371)).toEqual([201, 180, 138, 255]);

  const cooldown = await hudRegion(page, 746, 387, 194, 20);
  expect(cooldown.y + cooldown.height).toBeLessThanOrEqual(action.y);
  expect(await hudPixel(page, 924, 381)).toEqual([79, 143, 216, 255]);
  await spin.tap();
  await expect.poll(() => hudPixel(page, 924, 381)).toEqual([201, 180, 138, 255]);
});
