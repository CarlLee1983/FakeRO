import { devices, expect, type Locator, type Page } from "@playwright/test";
import { test } from "./gameplay-test";
import { hudPixel, hudRegion } from "./hud-sampler";
import { readHuntProbe } from "./hunt-probe";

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

const spPixel = (page: Page) => hudPixel(page, 924, 414);

test("手機橫向可同時推搖桿移動並普攻", async ({ page, context }) => {
  await page.goto("./?e2e");
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();
  const entrance = page.getByRole("button", { name: "返回城鎮" });
  await expect(entrance).toBeVisible();
  const stick = page.getByRole("button", { name: "移動搖桿" });
  const attack = page.getByRole("button", { name: "普攻" });
  await expect(stick).toBeVisible();
  await expect(attack).toBeVisible();
  await expect(page.getByRole("button", { name: "迴旋斬" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "普攻" })).toBeVisible();
  await expect(page.getByRole("button", { name: "F1 紅藥", exact: true })).toBeVisible();
  expect(await spPixel(page)).toEqual([79, 143, 216, 255]);
  const stickBox = await stick.boundingBox();
  if (!stickBox) throw new Error("找不到觸控搖桿");
  for (const y of [344, 371]) {
    const bar = await hudRegion(page, 20, y - 4, 194, 8);
    expect(bar.y + bar.height).toBeLessThanOrEqual(stickBox.y);
    expect(await hudPixel(page, 26, y)).toEqual([201, 180, 138, 255]);
  }

  const touch = await context.newCDPSession(page);
  const thumb = { ...(await center(stick)), id: 1 };
  const action = { ...(await center(attack)), id: 2 };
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
    await expect.poll(async () => (await readHuntProbe(page)).player.animation.key).toBe("attack");
    expect(await spPixel(page)).toEqual([79, 143, 216, 255]);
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

test("角色與技能鈕接受點按和鍵盤，拖出或取消觸控時不開啟", async ({ page, context }) => {
  await page.goto("./");
  const depart = page.getByRole("button", { name: "出發前往風車草原" });
  const role = page.getByRole("button", { name: "角色", exact: true });
  const character = page.getByRole("dialog", { name: "角色素質" });
  await depart.tap();
  await expect(role).toBeVisible();
  const point = await center(role);
  const touch = await context.newCDPSession(page);

  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: point.x - 150, y: point.y }],
  });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(character).toHaveCount(0);

  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await expect(character).toHaveCount(0);

  // Model a touch that reaches the button without a compatibility click reaching the app.
  await role.evaluate((button) => {
    const swallow = (event: Event) => event.stopImmediatePropagation();
    Reflect.set(button, "__swallowClick", swallow);
    button.addEventListener("click", swallow, { capture: true });
  });
  await role.tap();
  await expect(character).toBeVisible();
  await role.evaluate((button) => {
    const swallow = Reflect.get(button, "__swallowClick") as EventListener | undefined;
    if (swallow) button.removeEventListener("click", swallow, { capture: true });
  });

  // A normal tap closes once without double-toggling from a follow-up click.
  await role.tap();
  await expect(character).toBeHidden();

  await role.press("Enter");
  await expect(character).toBeVisible();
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

async function setDocumentHidden(page: Page, hidden: boolean) {
  // Keep Chromium rendering frames so a stopped clock must come from the game.
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

test("選單和背景皆暫停獵場，恢復可見後繼續", async ({ page }) => {
  await page.goto("./?e2e");
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();
  await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();
  await page.getByRole("button", { name: "暫停", exact: true }).tap();
  const menu = page.getByRole("dialog", { name: "遊戲暫停" });
  await expect(menu).toBeVisible();
  const atMenuOpen = (await readHuntProbe(page)).timeMs;
  await page.waitForTimeout(250);
  expect((await readHuntProbe(page)).timeMs).toBe(atMenuOpen);

  await setDocumentHidden(page, true);
  await menu.getByRole("button", { name: "繼續狩獵" }).tap();
  const inBackground = (await readHuntProbe(page)).timeMs;
  await page.waitForTimeout(250);
  expect((await readHuntProbe(page)).timeMs).toBe(inBackground);

  await setDocumentHidden(page, false);
  await expect.poll(async () => (await readHuntProbe(page)).timeMs).toBeGreaterThan(inBackground);
});

test("觸控模式的 Q 不觸發攻擊", async ({ page }) => {
  await page.goto("./?e2e");
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();
  await expect(page.getByRole("button", { name: "普攻" })).toBeVisible();
  await page.keyboard.press("q");
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const frame = await readHuntProbe(page);
  expect(frame.player.animation.key).toBe("idle");
  expect(frame.spLabel).toBe("SP 13 / 13");
});

test("較矮的手機橫向畫面仍可讀取 Job 條和 SP 條", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 240 });
  await page.goto("./");
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();

  const stick = await page.getByRole("button", { name: "移動搖桿" }).boundingBox();
  const attack = page.getByRole("button", { name: "普攻" });
  const action = await attack.boundingBox();
  if (!stick || !action) throw new Error("找不到觸控按鈕");
  const job = await hudRegion(page, 20, 367, 194, 8);
  expect(job.y + job.height).toBeLessThanOrEqual(stick.y);
  expect(await hudPixel(page, 26, 371)).toEqual([201, 180, 138, 255]);

  const sp = await hudRegion(page, 746, 398, 194, 8);
  expect(sp.y + sp.height).toBeLessThanOrEqual(action.y);
  expect(await hudPixel(page, 924, 402)).toEqual([79, 143, 216, 255]);
});
