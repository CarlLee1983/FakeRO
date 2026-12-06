import { devices, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { test } from "./gameplay-test";

import { hudRegion } from "./hud-sampler";
import { clickCanvas, pointOnCanvas } from "./hunt-canvas";
import { moveBesideRat, pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { approachRats, nearbyRats } from "./meadow-rat-playthrough";
import { installCharacterSave, starterSave } from "./saved-character";

const meadow = "出發前往風車草原";
test.use({ viewport: { width: 960, height: 540 }, locale: "zh-TW" });
test.setTimeout(90_000);

test("桌機配置、翻頁、移動及清除快捷列，重載保留兩頁", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: meadow }).click();
  await page.keyboard.press("Alt+e");
  const inventory = page.getByRole("dialog", { name: "背包" });
  await expect(inventory).toBeVisible();
  const hotbar = page.getByRole("group", { name: "快捷列" });
  await expect(hotbar.getByRole("button", { name: /^F[1-9] / })).toHaveCount(9);
  await page.keyboard.press("F12");
  await inventory
    .getByRole("button", { name: "配置紅藥" })
    .dragTo(hotbar.getByRole("button", { name: "F2 空格", exact: true }));
  const redPotion = hotbar.getByRole("button", { name: "F2 紅藥", exact: true });
  await expect(redPotion).toBeVisible();
  await redPotion.dragTo(hotbar.getByRole("button", { name: "F3 空格", exact: true }));
  await expect(redPotion).toHaveCount(0);
  await expect(hotbar.getByRole("button", { name: "F3 紅藥", exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: meadow }).click();
  await expect(hotbar.getByRole("button", { name: "F3 紅藥", exact: true })).toBeVisible();
  await hotbar.getByRole("button", { name: "清除快捷格" }).click();
  await hotbar.getByRole("button", { name: "F3 紅藥", exact: true }).click();
  await expect(hotbar.getByRole("button", { name: "F3 空格", exact: true })).toBeVisible();
  await hotbar.getByRole("button", { name: "切換快捷列頁面" }).click();
  await expect(hotbar.getByRole("button", { name: "F1 紅藥", exact: true })).toBeVisible();
});

async function startWithActiveSkills(page: Page, touch = false) {
  await installCharacterSave(page, {
    ...starterSave,
    baseLevel: 8,
    job: "iron-guard",
    jobLevel: 10,
    skills: {
      ...starterSave.skills,
      basic: 9,
      ironGuard: {
        "weapon-training": 3,
        "guard-training": 3,
        "guard-break": 1,
        "ground-shock": 1,
        "iron-wall": 1,
      },
    },
    quests: { ...starterSave.quests, ironGuardTrial: { status: "completed" } },
  });
  await pauseHuntClock(page);
  await page.goto("./?e2e&seed=168");
  const depart = page.getByRole("button", { name: meadow });
  if (touch) await depart.tap();
  else await depart.click();
  await page.clock.runFor(150);
}

async function currentSp(page: Page) {
  return Number((await readHuntProbe(page)).spLabel.match(/SP (\d+) /)?.[1]);
}

test("桌機指定期間戰況繼續，Esc、右鍵與同一格都能取消", async ({ page }) => {
  await startWithActiveSkills(page);
  await page.keyboard.press("Alt+s");
  const skill = page.getByRole("dialog", { name: "技能" });
  const bar = page.getByRole("group", { name: "快捷列" });
  for (const [name, slot] of [
    ["破勢擊", 2],
    ["踏地震擊", 3],
    ["鐵壁", 4],
  ] as const) {
    await skill
      .getByRole("button", { name: `配置${name}` })
      .dragTo(bar.getByRole("button", { name: `F${slot} 空格`, exact: true }));
  }
  const report = page.locator(".hunt-pickup");
  const baseline = await readHuntProbe(page);
  const sp = await currentSp(page);
  await page.keyboard.press("F2");
  await expect(report).toContainText("點選怪物");
  await page.clock.runFor(60);
  expect((await readHuntProbe(page)).timeMs).toBeGreaterThan(baseline.timeMs);
  await skill.getByRole("heading", { name: "技能" }).click();
  await expect(report).toContainText("點選怪物");
  expect((await readHuntProbe(page)).player.world).toEqual(baseline.player.world);
  await page.keyboard.press("Escape");
  await expect(report).not.toContainText("點選怪物");

  await page.keyboard.press("F3");
  await expect(report).toContainText("點選地面");
  const point = await pointOnCanvas(page, baseline.player.canvas);
  await page.mouse.click(point.x, point.y, { button: "right" });
  await expect(report).not.toContainText("點選地面");

  await page.keyboard.press("F3");
  await clickCanvas(page, { x: 120, y: 310 });
  await expect(report).toContainText("超出距離");
  await page.keyboard.press("F3");
  expect(await currentSp(page)).toBe(sp);
  await expect(report).not.toContainText("超出距離");

  await page.keyboard.press("F4");
  await page.clock.runFor(20);
  expect(await currentSp(page)).toBe(sp - 6);
  await expect(report).toContainText("施放 鐵壁");

  await page.keyboard.press("Alt+s");
  await page.clock.runFor(720);
  const rat = await moveBesideRat(page);
  const before = await currentSp(page);
  await page.keyboard.press("F2");
  await clickCanvas(page, rat);
  await page.clock.runFor(20);
  expect(await currentSp(page)).toBe(before - 5);
  await expect(report).toContainText("施放 破勢擊");
});

test.describe("手機橫向快捷列", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("用點按配置當頁六格", async ({ page }) => {
    await page.goto("./");
    await page.getByRole("button", { name: meadow }).tap();
    await page.getByRole("button", { name: "背包", exact: true }).tap();
    const hotbar = page.getByRole("group", { name: "快捷列" });
    await expect(hotbar.getByRole("button", { name: /^F[1-9] / })).toHaveCount(6);
    await hotbar.getByRole("button", { name: "切換快捷列頁面" }).tap();
    await page.getByRole("button", { name: "配置紅藥" }).tap();
    await hotbar.getByRole("button", { name: "F6 空格", exact: true }).tap();
    await expect(hotbar.getByRole("button", { name: "F6 紅藥", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "拾取", exact: true })).toBeVisible();
  });

  for (const height of [310, 320]) {
    test(`568×${height} 獵場背包開啟時仍可取消配置及切換視窗`, async ({ page }) => {
      await page.setViewportSize({ width: 568, height });
      await page.goto("./");
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      await button(meadow).tap();
      await button("背包").tap();
      const inventory = page.getByRole("dialog", { name: "背包", exact: true });
      await expect(inventory).toBeVisible();

      await button("配置紅藥").tap();
      await button("取消配置").tap({ timeout: 2000 });
      await expect(button("取消配置")).toHaveCount(0);
      await button("技能").tap({ timeout: 2000 });
      await expect(inventory).toBeHidden();
      await expect(page.getByRole("dialog", { name: "技能", exact: true })).toBeVisible();
    });
  }

  test("自身與無鎖定地面技能可施放，單體檢查鎖定目標與距離", async ({ page, context }) => {
    await startWithActiveSkills(page, true);
    await page.getByRole("button", { name: "技能", exact: true }).tap();
    const skill = page.getByRole("dialog", { name: "技能" });
    const bar = page.getByRole("group", { name: "快捷列" });
    for (const [name, slot] of [
      ["破勢擊", 2],
      ["踏地震擊", 3],
      ["鐵壁", 4],
    ] as const) {
      await skill.getByRole("button", { name: `配置${name}` }).tap();
      await bar.getByRole("button", { name: `F${slot} 空格`, exact: true }).tap();
    }
    await skill.getByRole("button", { name: "關閉技能視窗" }).tap();
    const report = page.locator(".hunt-pickup");
    const sp = await currentSp(page);
    await bar.getByRole("button", { name: "F2 破勢擊" }).tap();
    await expect(report).toContainText("目標無效");
    expect(await currentSp(page)).toBe(sp);
    await bar.getByRole("button", { name: "F3 踏地震擊" }).tap();
    await page.clock.runFor(20);
    await expect(report).toContainText("施放 踏地震擊");
    expect(await currentSp(page)).toBe(sp - 8);
    await page.clock.runFor(920);
    const before = await currentSp(page);
    await bar.getByRole("button", { name: "F4 鐵壁" }).tap();
    await page.clock.runFor(20);
    await expect(report).toContainText("施放 鐵壁");
    expect(await currentSp(page)).toBe(before - 6);
    await page.clock.runFor(800);

    const touch = await approachRats(page, context, true);
    if (!touch) throw new Error("未啟用觸控搖桿");
    const initial = await nearbyRats(page);
    const [nearRat, farRat] = initial.rats;
    if (!nearRat || !farRat) throw new Error("需有兩隻草鼠驗證換鎖定");
    const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.hypot(a.x - b.x, a.y - b.y);
    const ratPositions = async () => {
      const { player, monsters } = await readHuntProbe(page);
      const near = monsters.find(({ id }) => id === nearRat.id);
      const far = monsters.find(({ id }) => id === farRat.id);
      if (!near || !far) throw new Error("找不到已選的草鼠");
      return { player, near, far };
    };
    for (let step = 0; step < 25; step += 1) {
      const { player, near, far } = await ratPositions();
      const gap = distance(player.world, near.world);
      if (gap >= 51 && gap <= 59 && distance(player.world, far.world) > 70) break;
      const separation = distance(near.world, far.world);
      const direction = (delta: number) => (delta < -3 ? -1 : delta > 3 ? 1 : 0);
      const target = {
        x: near.world.x + ((near.world.x - far.world.x) / separation) * 55,
        y: near.world.y + ((near.world.y - far.world.y) / separation) * 55,
      };
      await touch.move({
        x: direction(target.x - player.world.x),
        y: direction(target.y - player.world.y),
        ms: distance(target, player.world) > 25 ? 75 : 28,
      });
    }
    const { player, near, far } = await ratPositions();
    expect(distance(player.world, near.world)).toBeGreaterThan(48);
    expect(distance(player.world, near.world)).toBeLessThan(64);
    expect(distance(player.world, far.world)).toBeGreaterThan(64);
    const visibleTargetAt = (canvas: typeof player.canvas) =>
      page.locator("canvas").evaluate((surface, marker) => {
        const bounds = surface.getBoundingClientRect();
        // Each monster's canvas position is its feet, with most of the sprite above.
        return [-18, -28, 0, 6]
          .map((offset) => ({
            x: Math.round(bounds.left + (marker.x / 960) * bounds.width),
            y: Math.round(bounds.top + ((marker.y + offset) / 540) * bounds.height),
          }))
          .find(({ x, y }) => document.elementFromPoint(x, y) === surface);
      }, canvas);
    const lock = async ({ x, y }: { x: number; y: number }) => {
      await page.touchscreen.tap(x, y);
      await page.clock.runFor(20);
    };
    const farTarget = await visibleTargetAt(far.canvas);
    if (!farTarget) throw new Error("遠處草鼠被快捷列或視窗按鈕擋住");
    await lock(farTarget);
    const nearSp = await currentSp(page);
    await bar.getByRole("button", { name: "F2 破勢擊" }).tap();
    await expect(report).toContainText("超出距離");
    expect(await currentSp(page)).toBe(nearSp);

    let nearTarget: Awaited<ReturnType<typeof visibleTargetAt>>;
    for (let step = 0; step < 20; step += 1) {
      const { player, near } = await ratPositions();
      const gap = distance(player.world, near.world);
      nearTarget = gap > 48 && gap < 64 ? await visibleTargetAt(near.canvas) : undefined;
      if (nearTarget) break;

      // Approach from north when the overlay covers the first viewing angle.
      const direction = (delta: number) => (delta < -4 ? -1 : delta > 4 ? 1 : 0);
      const dx = near.world.x - player.world.x;
      const dy = near.world.y - 55 - player.world.y;
      await touch.move({
        x: direction(dx),
        y: direction(dy),
        ms: Math.hypot(dx, dy) > 20 ? 85 : 28,
      });
    }
    if (!nearTarget) throw new Error("找不到距離足夠且未被介面遮住的草鼠");
    const nearShowsLockRing = async () => {
      const { near } = await ratPositions();
      const { x, y } = near.canvas;
      const clip = await hudRegion(page, x - 19, y - 8, 38, 16);
      const screenshot = await page.screenshot({ clip, scale: "css" });
      const pixels = await sharp(screenshot).removeAlpha().raw().toBuffer();
      for (let offset = 0; offset < pixels.length; offset += 3) {
        const [red, green, blue] = pixels.subarray(offset, offset + 3);
        if (red === 255 && green === 192 && blue === 128) return true;
      }
      return false;
    };
    const beforeSwitch = await currentSp(page);
    expect(await nearShowsLockRing()).toBe(false);
    await lock(nearTarget);
    expect(await nearShowsLockRing()).toBe(true);

    const beforeCast = (await readHuntProbe(page)).timeMs;
    await bar.getByRole("button", { name: "F2 破勢擊" }).tap();
    await page.clock.runFor(150);
    await expect(report).toContainText("施放 破勢擊");
    expect(await currentSp(page)).toBe(beforeSwitch - 5);
    const { damageNumbers } = await readHuntProbe(page);
    expect(damageNumbers.filter(({ appearedAtMs }) => appearedAtMs > beforeCast)).toMatchObject([
      { target: nearRat.id },
    ]);
  });
});
