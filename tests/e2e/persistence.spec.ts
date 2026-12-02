import { devices, expect, type Locator, type Page, test } from "@playwright/test";
import { oldBlade, redPotion } from "../../src/domain/items";
import type { CharacterSaveV2 } from "../../src/domain/save-format";
import { hudPixel } from "./hud-sampler";
import {
  keyboardMove,
  pauseHuntClock,
  stickMove,
  stickRadius,
  sweepUntil,
  visibleProbe,
  walkHomeUntil,
  walkToRats,
} from "./hunt-clock";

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

const baseExperiencePixel = (page: Page) => hudPixel(page, 36, 159);
const hasBaseExperience = async (page: Page) => {
  const sample = (await baseExperiencePixel(page)).join();
  return { reached: sample === [240, 192, 105, 255].join(), sample };
};

test("空白鍵短按可擊殺，立即重新整理後保留經驗與錢", async ({ page }) => {
  test.setTimeout(60_000);
  await delayAutosave(page);
  await pauseHuntClock(page);
  await page.goto("./");
  await page.clock.runFor(100);
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  const returnButton = page.getByRole("button", { name: "返回城鎮" });
  await expect(returnButton).toBeVisible();

  const taps = await page.evaluate(() =>
    window.setInterval(() => {
      // Release during the same browser task, before a hunt frame can poll key state.
      const options = { code: "Space", key: " ", keyCode: 32, bubbles: true };
      window.dispatchEvent(new KeyboardEvent("keydown", options));
      window.dispatchEvent(new KeyboardEvent("keyup", options));
    }, 75),
  );
  try {
    const move = keyboardMove(page, (ms) => page.clock.runFor(ms));
    await walkToRats(move);
    await expect(returnButton).toBeHidden();
    await sweepUntil(move, () => hasBaseExperience(page));
  } finally {
    await page.evaluate((interval) => window.clearInterval(interval), taps);
  }
  expect(await page.evaluate(() => localStorage.getItem("fakero:save"))).toBeNull();

  await page.reload();
  const progress = await readTownProgress(page);
  expect(progress.base).toBeGreaterThan(0);
  expect(progress.job).toBeGreaterThan(0);
  expect(progress.money).toBeGreaterThan(0);
});

test("瀏覽器拒絕讀取存檔時，可選擇不存檔遊玩", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage blocked", "SecurityError");
      },
    });
  });
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "無法讀取存檔" })).toBeVisible();
  await page.getByRole("button", { name: "不存檔遊玩" }).click();
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText("目前不存檔，離開網頁後此次進度會消失。");
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.getByRole("button", { name: "返回城鎮" }).click();
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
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
    test.setTimeout(60_000);
    await pauseHuntClock(page);
    await page.goto("./");
    await page.clock.runFor(100);
    await page.getByRole("button", { name: "出發前往風車草原" }).tap();
    await page.clock.runFor(100);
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
      const move = stickMove(page, touch, thumb, await stickRadius(stick), [sword]);
      await walkToRats(move);
      await expect(returnButton).toBeHidden();
      await sweepUntil(move, () => hasBaseExperience(page));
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
      await walkHomeUntil(
        stickMove(page, touch, thumb, await stickRadius(stick)),
        visibleProbe(returnButton.or(page.getByRole("heading", { name: "風車鎮" }))),
      );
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
  const backup = {
    schemaVersion: 2,
    baseLevel: 1,
    baseExperience: 5,
    jobLevel: 1,
    jobExperience: 2,
    money: 1,
    inventory: {
      materials: {},
      consumables: { [redPotion.id]: 3 },
      cards: {},
      equipment: [{ id: 1, kindId: oldBlade.id, refine: 0, sockets: [] }],
    },
    equipped: { weapon: 1, armor: null },
    nextEquipmentId: 2,
  } satisfies CharacterSaveV2;
  await page.evaluate((stored) => {
    localStorage.setItem("fakero:save", "{");
    localStorage.setItem("fakero:save-backup", stored);
  }, JSON.stringify(backup));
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

test("舊版主備檔進入復原，開新角色後可從工作桌確認初始配裝", async ({ page }) => {
  const legacy = JSON.stringify({
    schemaVersion: 1,
    baseLevel: 1,
    baseExperience: 5,
    jobLevel: 1,
    jobExperience: 2,
    money: 1,
    materials: {},
    potions: 3,
  });
  await page.addInitScript((stored) => {
    localStorage.setItem("fakero:save", stored);
    localStorage.setItem("fakero:save-backup", stored);
  }, legacy);
  await page.goto("./");

  await expect(page.getByRole("heading", { name: "存檔需要復原" })).toBeVisible();
  await expect(page.getByRole("button", { name: "從備份還原" })).toHaveCount(0);
  await page.getByRole("button", { name: "開新角色" }).click();
  await page.getByRole("button", { name: "裝備工作桌" }).click();
  await page.getByRole("button", { name: "背包", exact: true }).click();
  const bag = page.getByRole("region", { name: "背包" });
  const equipment = bag.getByRole("list", { name: "裝備" }).getByRole("listitem");
  await expect(equipment).toHaveCount(1);
  await expect(equipment).toContainText("+0 舊刀 #1 穿戴中");
  await expect(bag.getByRole("region", { name: "消耗品" }).getByRole("definition")).toHaveText("3");
});
