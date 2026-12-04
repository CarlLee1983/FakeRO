import { expect, type Page, test } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { grassRat, meadow } from "../../src/domain/meadow";
import { abandonedMine } from "../../src/domain/mine";
import { saveCharacter } from "../../src/domain/save-format";
import { huntCameraScroll } from "../../src/game/hunt-camera";
import { hudPixel, hudRegion } from "./hud-sampler";
import { clickCanvas, clickWorldPoint, pointOnCanvas } from "./hunt-canvas";
import {
  approachMeadowRats,
  moveBesideRat,
  nearestMeadowRat,
  pauseHuntClock,
  returnFromMeadowRats,
  stickMove,
  stickRadius,
} from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { initialMineSave } from "./mine-playthrough";

const fullEnergy = [79, 143, 216, 255];
const energy = (page: Page) => hudPixel(page, 924, 518);

async function enterMeadow(page: Page) {
  await pauseHuntClock(page);
  await page.addInitScript(() => {
    let seed = 1;
    Math.random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return (seed >>> 0) / 2 ** 32;
    };
  });
  await page.goto("./?e2e");
  await page.clock.runFor(100);
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();
}

test("點立柱後方的地面會自動繞到另一側", async ({ page }) => {
  await enterMeadow(page);
  const before = { x: 540, y: 600 };
  await clickWorldPoint(page, meadow, meadow.arrival, before);
  await page.clock.runFor(1700);
  await clickWorldPoint(page, meadow, before, { x: 660, y: 780 });
  await page.clock.runFor(1600);

  const { obstacles, player } = await readHuntProbe(page);
  const pillar = obstacles.find(({ w, h }) => w > 250 && h > 100);
  if (!pillar) throw new Error("找不到立柱");
  expect(player.onScreen).toBe(true);
  expect(player.canvas.x - (pillar.x - pillar.w / 2)).toBeGreaterThan(60);
  expect(player.canvas.y - (pillar.y + pillar.h / 2)).toBeGreaterThan(30);
});

for (const source of ["按鍵", "點格子"] as const) {
  test(`用${source}觸發 F1 旋風斬和 F2 紅藥`, async ({ page }) => {
    test.setTimeout(60_000);
    await enterMeadow(page);
    const activate = (key: "F1" | "F2") =>
      source === "按鍵"
        ? page.keyboard.press(key)
        : clickCanvas(page, { x: key === "F1" ? 264 : 318, y: 497 });

    const fullHealth = (await readHuntProbe(page)).healthRatio;
    expect(await energy(page)).toEqual(fullEnergy);
    expect(await hudPixel(page, 297, 516)).toEqual([226, 181, 160, 255]);
    expect(await hudPixel(page, 351, 516)).toEqual([205, 187, 146, 255]);
    await activate("F1");
    await page.clock.runFor(100);
    expect(await energy(page)).toEqual([201, 180, 138, 255]);
    expect(await hudPixel(page, 243, 516)).toEqual([140, 111, 75, 255]);

    await activate("F1");
    await page.clock.runFor(100);
    expect(await hudPixel(page, 866, 518)).toEqual(fullEnergy);
    await page.clock.runFor(3100);
    expect(await hudPixel(page, 243, 516)).toEqual([217, 197, 149, 255]);
    await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();

    await clickCanvas(page, await moveBesideRat(page));
    await page.clock.runFor(900);
    const injured = await readHuntProbe(page);
    expect(injured.healthRatio).toBeLessThan(fullHealth);
    expect(injured.player.onScreen).toBe(true);
    await activate("F2");
    await page.clock.runFor(50);
    const healed = await readHuntProbe(page);
    expect(healed.healthRatio).toBe(fullHealth);
    expect(healed.player.world).toEqual(injured.player.world);

    await returnFromMeadowRats(page);
    await page.getByRole("button", { name: "返回城鎮" }).click();
    await expect(
      page
        .getByRole("term")
        .filter({ hasText: /^紅藥$/ })
        .locator("..")
        .getByRole("definition"),
    ).toHaveText("2");
  });
}

test("WASD、空白鍵、Q、E、X 不再觸發桌機操作", async ({ page }) => {
  await enterMeadow(page);
  await expect
    .poll(async () => {
      await page.clock.runFor(50);
      return energy(page);
    })
    .toEqual(fullEnergy);
  const { player, healthRatio: fullHealth } = await readHuntProbe(page);
  expect(player.onScreen).toBe(true);
  for (const key of ["w", "a", "s", "d"]) {
    await page.keyboard.down(key);
    await page.clock.runFor(50);
    await page.keyboard.up(key);
    expect((await readHuntProbe(page)).player.world).toEqual(player.world);
  }
  for (const key of ["q", "e", "x"]) await page.keyboard.press(key);
  await page.clock.runFor(50);
  expect(await energy(page)).toEqual(fullEnergy);
  expect(await hudPixel(page, 155, 510)).not.toEqual([217, 197, 149, 255]);

  await moveBesideRat(page);
  const { player: nearby, rat } = await nearestMeadowRat(page);
  expect(Math.hypot(nearby.x - rat.x, nearby.y - rat.y)).toBeLessThan(45);
  await page.keyboard.down("Space");
  await page.clock.runFor(200);
  await page.keyboard.up("Space");
  await page.clock.runFor(500);
  const afterSpace = await readHuntProbe(page);
  expect(afterSpace.player.canvas).toEqual(nearby);
  expect(afterSpace.monsters.some(({ kind, injured }) => kind === grassRat.id && injured)).toBe(
    false,
  );
  expect(afterSpace.healthRatio).toBe(fullHealth);
  expect(await hudPixel(page, 26, 457)).toEqual([201, 180, 138, 255]);

  const target = await nearestMeadowRat(page);
  await clickCanvas(page, target.rat);
  let counterattack = await readHuntProbe(page);
  for (
    let tick = 0;
    tick < 90 &&
    !counterattack.monsters.some(({ kind, injured }) => kind === grassRat.id && injured);
    tick += 1
  ) {
    await page.clock.runFor(40);
    counterattack = await readHuntProbe(page);
  }
  expect(counterattack.monsters.some(({ kind, injured }) => kind === grassRat.id && injured)).toBe(
    true,
  );
  await clickCanvas(page, counterattack.player.canvas);
  // Allow the provoked rat to reach melee range and retry if its first swing misses.
  for (let tick = 0; tick < 90 && counterattack.healthRatio === fullHealth; tick += 1) {
    await page.clock.runFor(40);
    counterattack = await readHuntProbe(page);
  }
  const injured = counterattack.healthRatio;
  expect(injured).toBeLessThan(fullHealth);
  const countRegion = await hudRegion(page, 324, 504, 18, 17);
  const potionCount = await page.screenshot({ clip: countRegion, scale: "css" });
  await page.keyboard.press("e");
  await page.clock.runFor(50);
  expect(await page.screenshot({ clip: countRegion, scale: "css" })).toEqual(potionCount);
  expect((await readHuntProbe(page)).healthRatio).toBeLessThanOrEqual(injured);
});

test("暫停選單開啟時點擊地面，繼續狩獵後仍留在入口", async ({ page }) => {
  await enterMeadow(page);
  await page.getByRole("button", { name: "暫停", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "遊戲暫停" });
  await expect(menu).toBeVisible();

  await clickCanvas(page, { x: 830, y: 265 });
  await page.clock.runFor(500);
  await menu.getByRole("button", { name: "繼續狩獵" }).click();
  await page.clock.runFor(1100);
  await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();
});

test("草鼠只在身體和點擊邊距內可以鎖定", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await enterMeadow(page);
  await approachMeadowRats(page);
  const { rat } = await nearestMeadowRat(page);
  const target = (await readHuntProbe(page)).monsters.find(
    ({ canvas }) => canvas.x === rat.x && canvas.y === rat.y,
  );
  if (!target) throw new Error("找不到畫面中的草鼠");
  expect(target.facing).toBe("south");
  expect(target.animation.key).toBe("idle");

  // Grass rat sprite: 35×38 px, pivot y = 37/38 ≈ 0.97.
  // Visual hit zone (8 px padding): y ∈ [foot−45, foot+9], x ∈ [±25.5]. (#120)
  const forehead = { x: rat.x, y: rat.y - 23 }; // opaque body, inside visual zone

  // The forehead pixel is opaque (body colour).
  expect(await hudPixel(page, forehead.x, forehead.y)).toEqual([189, 196, 132, 255]);

  // A point above the entire visual hit zone (foot−50 > foot−45) shows no crosshair.
  const aboveSprite = await pointOnCanvas(page, { x: rat.x, y: rat.y - 50 });
  await page.mouse.move(aboveSprite.x, aboveSprite.y);
  await page.clock.runFor(20);
  await expect(page.locator("canvas")).toHaveCSS("cursor", "auto");

  // Hovering over the opaque forehead now shows the attack crosshair. (#120 fix)
  const head = await pointOnCanvas(page, forehead);
  await page.mouse.move(head.x, head.y);
  await page.clock.runFor(20);
  await expect(page.locator("canvas")).toHaveCSS("cursor", "crosshair");

  // Clicking the forehead locks the rat and triggers an attack. (#120 fix)
  await page.mouse.click(head.x, head.y);
  await page.clock.runFor(900);
  const afterHeadClick = await readHuntProbe(page);
  const ratAfterHead = afterHeadClick.monsters.find(({ id }) => id === target.id);
  if (!ratAfterHead) throw new Error("找不到畫面中的草鼠");
  expect(ratAfterHead.injured).toBe(true);

  // A point below the feet outside the hit zone (foot+15 > foot+9) does not lock.
  const groundBelow = await pointOnCanvas(page, { x: rat.x, y: rat.y + 15 });
  await page.mouse.move(groundBelow.x, groundBelow.y);
  await page.clock.runFor(20);
  await expect(page.locator("canvas")).toHaveCSS("cursor", "auto");
});

test("游標指向草鼠會變成攻擊樣式，按住地面拖過牠不會鎖定", async ({ page }) => {
  await enterMeadow(page);
  await approachMeadowRats(page);
  const { player, rat } = await nearestMeadowRat(page);
  const ratPoint = await pointOnCanvas(page, rat);
  await page.mouse.move(ratPoint.x, ratPoint.y);
  await page.clock.runFor(30);
  await expect(page.locator("canvas")).toHaveCSS("cursor", "crosshair");

  const ground = await pointOnCanvas(page, { x: player.x - 40, y: player.y });
  await page.mouse.move(ground.x, ground.y);
  await page.mouse.down();
  let turnWorldX: number;
  try {
    await page.clock.runFor(250);
    const current = await nearestMeadowRat(page);
    turnWorldX = (await readHuntProbe(page)).player.world.x;
    const overRat = await pointOnCanvas(page, current.rat);
    await page.mouse.move(overRat.x, overRat.y);
    await page.clock.runFor(600);
  } finally {
    await page.mouse.up();
  }

  const { player: moved, monsters } = await readHuntProbe(page);
  expect(moved.world.x).toBeGreaterThan(turnWorldX + 20);
  expect(monsters.some(({ kind, injured }) => kind === grassRat.id && injured)).toBe(false);
  expect(await hudPixel(page, 26, 457)).toEqual([201, 180, 138, 255]);
});

test("從草鼠身上按住滑鼠拖向空地時，角色跟隨游標且不出手", async ({ page }) => {
  await enterMeadow(page);
  const rat = await moveBesideRat(page);
  const startPlayer = await readHuntProbe(page);
  const { player } = await nearestMeadowRat(page);
  const target = await pointOnCanvas(page, rat);
  const ground = await pointOnCanvas(page, { x: player.x - 120, y: player.y - 40 });

  await page.mouse.move(target.x, target.y);
  await page.mouse.down();
  try {
    // Let hunt frames run before moving so that an attack on button-down is observable.
    await page.clock.runFor(100);
    await page.mouse.move(ground.x, ground.y);
    await page.clock.runFor(900);
    expect(await hudPixel(page, 26, 457)).toEqual([201, 180, 138, 255]);
    const { player: moved, monsters } = await readHuntProbe(page);
    expect(monsters.some(({ kind, injured }) => kind === grassRat.id && injured)).toBe(false);
    expect(moved.world.x).toBeLessThan(startPlayer.player.world.x - 60);
  } finally {
    await page.mouse.up();
  }
});

for (const origin of ["草鼠", "空地"] as const) {
  test(`在同一影格內從${origin}拖曳放開，角色走到放開的位置`, async ({ page }) => {
    await enterMeadow(page);
    const rat = await moveBesideRat(page);
    const { player } = await nearestMeadowRat(page);
    const worldStart = await readHuntProbe(page);
    const start = await pointOnCanvas(
      page,
      origin === "草鼠" ? rat : { x: player.x - 20, y: player.y },
    );
    const intermediate = await pointOnCanvas(page, { x: player.x - 55, y: player.y });
    const destination = {
      x: worldStart.player.world.x - 140,
      y: worldStart.player.world.y,
    };
    const { scrollX, scrollY } = huntCameraScroll(meadow.world, worldStart.player.world);
    const end = await pointOnCanvas(page, {
      x: destination.x - scrollX,
      y: destination.y - scrollY,
    });

    // Deliver the whole gesture before advancing the paused game clock.
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    try {
      await page.mouse.move(intermediate.x, intermediate.y);
      await page.mouse.move(end.x, end.y);
    } finally {
      await page.mouse.up();
    }
    await page.clock.runFor(1000);

    const arrived = (await readHuntProbe(page)).player.world;
    expect(Math.abs(arrived.x - destination.x)).toBeLessThan(3);
  });
}

test.describe("同時使用滑鼠與觸控的裝置", () => {
  test.use({ hasTouch: true });

  test("可用滑鼠點地面、按 F1，並切回搖桿與觸控動作鍵", async ({ page, context }) => {
    // Chromium reports only a coarse pointer when touch emulation is enabled.
    // Report an attached fine pointer while keeping native mouse and touch events.
    await page.addInitScript(() => {
      const query = window.matchMedia.bind(window);
      window.matchMedia = (media) => {
        const result = query(media);
        if (media === "(any-pointer: fine)") {
          Object.defineProperty(result, "matches", { value: true });
        }
        return result;
      };
    });
    await page.addInitScript(
      (save) => {
        localStorage.setItem("fakero:save", JSON.stringify(save));
      },
      saveCharacter({ ...createCharacter(), jobLevel: 4, skills: { basic: 3 } }),
    );
    await enterMeadow(page);
    const returnButton = page.getByRole("button", { name: "返回城鎮" });
    const stick = page.getByRole("button", { name: "移動搖桿" });
    const beforeWalk = (await readHuntProbe(page)).player.world;
    const groundWorld = { x: beforeWalk.x + 280, y: beforeWalk.y };
    const scroll = huntCameraScroll(meadow.world, beforeWalk);
    const ground = await pointOnCanvas(page, {
      x: groundWorld.x - scroll.scrollX,
      y: groundWorld.y - scroll.scrollY,
    });
    await clickWorldPoint(page, meadow, beforeWalk, groundWorld);
    await page.clock.runFor(700);
    await expect(returnButton).toBeHidden();
    const moving = (await readHuntProbe(page)).player.world;
    expect(moving.x).toBeGreaterThan(beforeWalk.x + 60);
    expect(moving.x).toBeLessThan(beforeWalk.x + 240);

    await page.touchscreen.tap(ground.x, ground.y);
    await page.clock.runFor(100);
    await expect(stick).toBeVisible();
    const stopped = (await readHuntProbe(page)).player.world;
    expect(stopped.x).toBeCloseTo(moving.x, 0);

    // Only F1 switches back to desktop: it casts without renewing the interrupted walk.
    await page.keyboard.press("F1");
    await page.clock.runFor(1200);
    await expect(stick).toBeHidden();
    expect(await energy(page)).toEqual([201, 180, 138, 255]);
    expect((await readHuntProbe(page)).player.world).toEqual(stopped);

    await page.touchscreen.tap(ground.x, ground.y);
    await page.getByRole("button", { name: "坐下" }).tap();
    await page.clock.runFor(50);
    expect(await hudPixel(page, 155, 384)).toEqual([217, 197, 149, 255]);

    const box = await stick.boundingBox();
    if (!box) throw new Error("找不到觸控搖桿");
    const thumb = {
      x: Math.round(box.x + box.width / 2),
      y: Math.round(box.y + box.height / 2),
      id: 1,
    };
    const touch = await context.newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
    try {
      await stickMove(page, touch, thumb, await stickRadius(stick))({ x: -1, y: 0, ms: 800 });
    } finally {
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await expect(returnButton).toBeVisible();
    expect(await hudPixel(page, 155, 384)).not.toEqual([217, 197, 149, 255]);

    const leaveEntrance = (await readHuntProbe(page)).player.world;
    await clickWorldPoint(page, meadow, leaveEntrance, {
      x: meadow.entrance.x + meadow.entrance.width + 90,
      y: leaveEntrance.y,
    });
    await page.clock.runFor(1200);
    await expect(returnButton).toBeHidden();
  });
});

test("入口安全區下緣的角色仍完整可見，快捷列也能點選", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await pauseHuntClock(page);
  await page.addInitScript(
    (save) => localStorage.setItem("fakero:save", JSON.stringify(save)),
    initialMineSave,
  );
  await page.goto("./?e2e");
  await page.clock.runFor(100);
  await page.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
  await page.clock.runFor(100);

  const footPatch = async (footY: number) =>
    page.screenshot({ clip: await hudRegion(page, 474, footY - 8, 12, 20), scale: "css" });
  const walkToWorld = async (worldY: number) => {
    let { player } = await readHuntProbe(page);
    await clickWorldPoint(page, abandonedMine, player.world, { x: player.world.x, y: worldY });
    await page.clock.runFor(500);
    await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();
    ({ player } = await readHuntProbe(page));
    expect(player.world.y).toBeCloseTo(worldY, 0);
  };

  // Both positions share the south camera limit. Sample the same world patch
  // before and after the hero steps to the lower edge of the entrance.
  await walkToWorld(1105);
  const background = await footPatch(303);
  await walkToWorld(1155);
  const { player } = await readHuntProbe(page);
  expect(player).toMatchObject({ facing: "south", animation: { key: "idle" } });
  expect(player.canvas.y).toBeCloseTo(335, 0);
  expect(await footPatch(303)).not.toEqual(background);

  await clickCanvas(page, { x: 264, y: 497 });
  await page.clock.runFor(100);
  expect(await energy(page)).toEqual([201, 180, 138, 255]);
});

test("快捷列顯示能量不足，且與空格有不同標記", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 960, height: 540 });
  await enterMeadow(page);
  for (let cast = 0; cast < 5; cast += 1) {
    await page.keyboard.press("F1");
    await page.clock.runFor(3050);
  }
  expect(await hudPixel(page, 243, 510)).toEqual([107, 74, 43, 255]);
  expect(await hudPixel(page, 351, 510)).toEqual([205, 187, 146, 255]);
});
