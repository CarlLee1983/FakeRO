import { devices, expect, type Locator, type Page, test } from "@playwright/test";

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

async function energyPixel(page: Page) {
  const frame = await page.locator("canvas").screenshot({ scale: "css" });
  return page.evaluate(async (image) => {
    const blob = await (await fetch(`data:image/png;base64,${image}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("無法讀取遊戲畫面");
    context.drawImage(bitmap, 0, 0);
    const x = Math.round((208 / 960) * bitmap.width);
    const y = Math.round((341 / 540) * bitmap.height);
    return Array.from(context.getImageData(x, y, 1, 1).data);
  }, frame.toString("base64"));
}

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
  expect(await energyPixel(page)).toEqual([141, 207, 255, 255]);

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
    await expect.poll(() => energyPixel(page)).toEqual([66, 81, 74, 255]);
    await expect(entrance).toBeHidden();
  } finally {
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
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

async function energyBar(page: Page) {
  const box = await page.locator("canvas").boundingBox();
  if (!box) throw new Error("找不到遊戲畫面");
  return page.screenshot({
    scale: "css",
    clip: {
      x: Math.round(box.x + (30 / 960) * box.width),
      y: Math.round(box.y + (341 / 540) * box.height),
      width: Math.floor((194 / 960) * box.width),
      height: 1,
    },
  });
}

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
  await expect.poll(() => energyPixel(page)).toEqual([66, 81, 74, 255]);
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
