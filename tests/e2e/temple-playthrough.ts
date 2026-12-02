import {
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";
import type { Point } from "../../src/domain/meadow";
import { sunkenTemple } from "../../src/domain/temple";
import { hudPixel } from "./hud-sampler";
import { type Move, stickMove, stickRadius } from "./hunt-clock";
import { clickCanvas, clickWorldPoint, readHuntScreen } from "./hunt-screen";

async function center(button: Locator, id: number) {
  const box = await button.boundingBox();
  if (!box) throw new Error(`找不到觸控按鈕 ${button}`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), id };
}

export async function templeTouchControls(page: Page, context: BrowserContext) {
  const advance = (ms: number) => page.clock.runFor(ms);
  const touch = await context.newCDPSession(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const stick = button("移動搖桿");
  const thumb = await center(stick, 1);
  const sword = await center(button("普攻"), 2);
  const steer = stickMove(page, touch, thumb, await stickRadius(stick));

  async function hold(point: typeof thumb, action: () => Promise<void>) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    try {
      await action();
    } finally {
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
  }

  return {
    move: (leg: Parameters<Move>[0]) => hold(thumb, () => steer(leg)),
    attack: (ms: number) => hold(sword, () => advance(ms)),
    spin: () => button("迴旋斬").tap(),
    potion: () => button("紅藥").tap(),
  };
}

type TouchControls = Awaited<ReturnType<typeof templeTouchControls>>;

export async function seedTempleWandering(page: Page) {
  await page.addInitScript(() => {
    let seed = 1;
    Math.random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return (seed >>> 0) / 2 ** 32;
    };
  });
}

export function walkTempleFrom(page: Page, start: Point = sunkenTemple.arrival) {
  let at = start;
  return async (destination: Point) => {
    const distance = Math.hypot(destination.x - at.x, destination.y - at.y);
    await clickWorldPoint(page, sunkenTemple, at, destination);
    await page.clock.runFor(Math.ceil((distance / sunkenTemple.playerMovementSpeed) * 1000) + 100);
    at = destination;
  };
}

export async function lockGatekeeper(page: Page) {
  const { gatekeepers } = await readHuntScreen(page);
  const [gatekeeper] = gatekeepers;
  if (!gatekeeper) throw new Error("找不到守門者");
  await clickCanvas(page, gatekeeper);
}

export async function walkInsideTempleHall(page: Page, destination: Point) {
  const { partition } = await readTempleScreen(page);
  if (!partition) throw new Error("找不到守門者廳門口");
  // The west partition's visible inner corner is at world (692, 368).
  await clickCanvas(page, {
    x: partition.x + destination.x - 692,
    y: partition.y + destination.y - 368,
  });
  await page.clock.runFor(1500);
}

async function readTempleScreen(page: Page) {
  const image = await page.locator("canvas").screenshot({ scale: "css" });
  return page.evaluate(async (png) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${png}`)).blob(),
    );
    const { width, height } = bitmap;
    const context = new OffscreenCanvas(width, height).getContext("2d");
    if (!context) throw new Error("無法讀取神殿畫面");
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const { data } = context.getImageData(0, 0, width, height);
    const sx = width / 960;
    const sy = height / 540;

    function isPillar(x: number, y: number) {
      const offset = (y * width + x) * 4;
      return data[offset] === 69 && data[offset + 1] === 96 && data[offset + 2] === 71;
    }

    // A long horizontal run distinguishes the west partition from the smaller pillars.
    function westPartition() {
      for (let y = Math.floor(220 * sy); y < Math.floor(390 * sy); y += 1) {
        let run = 0;
        for (let x = Math.floor(80 * sx); x < Math.floor(480 * sx); x += 1) {
          if (isPillar(x, y)) run += 1;
          else if (run < 100 * sx) run = 0;
          else return { x: x / sx, y: y / sy };
        }
      }
      return undefined;
    }

    function sprite(
      matches: (red: number, green: number, blue: number) => boolean,
      bottom: number,
      minimumWidth: number,
    ) {
      let left = width;
      let right = 0;
      let top = height;
      let lower = 0;
      // The southwest route keeps both sprites west of the pillars and clear of the left HUD.
      for (let y = Math.floor(130 * sy); y < Math.floor(bottom * sy); y += 1) {
        let run = 0;
        for (let x = Math.floor(276 * sx); x < Math.floor(449 * sx); x += 1) {
          const offset = (y * width + x) * 4;
          run = matches(data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0)
            ? run + 1
            : 0;
          // Thin beam center lines can share the player's color.
          if (run < minimumWidth * sx) continue;
          left = Math.min(left, x - run + 1);
          right = Math.max(right, x);
          top = Math.min(top, y);
          lower = Math.max(lower, y);
        }
      }
      if (right - left < minimumWidth * sx - 1 || lower - top < 4 * sy) return undefined;
      return { x: (left + right) / (2 * sx), y: (top + lower) / (2 * sy) };
    }

    // The camera has not begun tracking horizontally. The lower pillar at
    // world (560, 860) gives a stationary reference for vertical camera motion.
    let pillarBottom = 0;
    for (let y = 0; y < height; y += 1) {
      if (isPillar(Math.floor(560 * sx), y)) {
        pillarBottom = y / sy;
      }
    }
    const pillarCenter = pillarBottom - 39.5;
    const player = sprite(
      (r, g, b) => r >= 251 && g >= 212 && g <= 237 && b >= 142 && b <= 176,
      539,
      11,
    );
    const priest = sprite(
      (r, g, b) => r >= 175 && r <= 225 && g >= 155 && g <= 178 && b >= 155 && b <= 222,
      pillarCenter + 45,
      6,
    );
    return {
      player,
      priest,
      partition: westPartition(),
      playerWorldY: player && pillarBottom ? player.y + 860 - pillarCenter : undefined,
    };
  }, image.toString("base64"));
}

function direction(delta: number): -1 | 0 | 1 {
  return delta < -7 ? -1 : delta > 7 ? 1 : 0;
}

async function huntTempleWithTouch(page: Page, controls: TouchControls, info: TestInfo) {
  const { move, attack, spin, potion } = controls;
  const advance = (ms: number) => page.clock.runFor(ms);
  const home = page.getByRole("button", { name: "返回城鎮", exact: true });
  const pickup = (item: string) =>
    page.getByRole("status").getByText(`拾取稀有物品 ${item}`, { exact: true });
  const capture = (state: string) =>
    page.screenshot({ path: info.outputPath(`${state}.png`), scale: "css" });

  await advance(100);
  await expect(home).toBeVisible();
  // Travel south of the pillar at (560, 860), staying clear of the central tide guards.
  await move({ x: -1, y: 0, ms: 2040 });
  await move({ x: 0, y: -1, ms: 1110 });
  await expect(home).toBeHidden();

  const card = pickup("潮祭卡");
  for (let step = 0; step < 22 && !(await card.isVisible()); step += 1) {
    const frame = await readTempleScreen(page);
    if (!frame.priest || !frame.player) {
      // Move the southwest zone out from behind the HUD. Brief flashes can
      // obscure either sprite, so hold this position once the zone is visible.
      if (frame.playerWorldY !== undefined && frame.playerWorldY > 829 && !frame.priest) {
        await move({ x: 0, y: -1, ms: 115 });
      } else {
        await advance(160);
      }
      continue;
    }
    const dx = frame.priest.x - frame.player.x;
    const dy = frame.priest.y - frame.player.y;
    if (Math.hypot(dx, dy) > 38) {
      await move({
        x: direction(dx),
        y: direction(dy),
        ms: 120,
      });
    } else {
      await attack(625);
    }
  }
  await expect(card).toBeVisible({ timeout: 1500 });
  await capture("01-priest-pickup");

  // Use the south wall to recover a known y before lining up with the gate from the west wing.
  await move({ x: 0, y: 1, ms: 1640 });
  const { player } = await readTempleScreen(page);
  if (!player) throw new Error("找不到南牆旁的角色");
  await move({ x: 1, y: 0, ms: Math.round(((800 - player.x) / 220) * 1000) });
  await move({ x: 0, y: -1, ms: 3920 });

  // Let the first beam lock at the door, then pass around the south side
  // of the west pillar to break line of sight before engaging the gatekeeper.
  expect(await hudPixel(page, 480, 42)).toEqual([216, 87, 74, 255]);
  await move({ x: -1, y: 0, ms: 1040 });
  await move({ x: 0, y: -1, ms: 410 });
  await capture("02-gatekeeper-hall");
  await move({ x: 0, y: 1, ms: 250 });
  await move({ x: 1, y: 0, ms: 940 });
  await move({ x: 0, y: -1, ms: 360 });

  const blade = pickup("潮紋刀");
  for (let round = 0; round < 6 && !(await blade.isVisible()); round += 1) {
    await spin();
    await attack(1550);
    if (await blade.isVisible()) break;
    await potion();
    await attack(450);
  }
  await expect(blade).toBeVisible({ timeout: 1500 });
  await capture("03-gatekeeper-pickup");

  // Return south through the central opening and down the main aisle.
  await move({ x: 0, y: 1, ms: 3850 });
  await expect(home).toBeVisible();
}

async function huntTempleWithMouse(page: Page, info: TestInfo) {
  const advance = (ms: number) => page.clock.runFor(ms);
  const home = page.getByRole("button", { name: "返回城鎮", exact: true });
  const pickup = (item: string) =>
    page.getByRole("status").getByText(`拾取稀有物品 ${item}`, { exact: true });
  const capture = (state: string) =>
    page.screenshot({ path: info.outputPath(`${state}.png`), scale: "css" });

  await advance(100);
  await expect(home).toBeVisible();
  const walkFromEntrance = walkTempleFrom(page);
  // Stay south of the lower pillar on the way to the southwest priest.
  await walkFromEntrance({ x: 350, y: 1080 });
  await walkFromEntrance({ x: 350, y: 945 });
  await expect(home).toBeHidden();

  const card = pickup("潮祭卡");
  const { priest } = await readTempleScreen(page);
  if (!priest) throw new Error("找不到西南祭司");
  await clickCanvas(page, priest);
  await advance(2500);
  await expect(card).toBeVisible({ timeout: 1500 });
  await capture("01-priest-pickup");

  const { player, playerWorldY } = await readTempleScreen(page);
  if (!player || playerWorldY === undefined) throw new Error("找不到祭司旁的角色");
  const walk = walkTempleFrom(page, { x: player.x, y: playerWorldY });
  // Keep to the south wall while crossing back to the main aisle.
  await walk({ x: player.x, y: 1050 });
  await walk({ x: 800, y: 1050 });
  // Stop between the tide guard zones so the ground clicks stay clear of wandering guards.
  await walk({ x: 800, y: 935 });
  await walk({ x: 800, y: 745 });
  await walk({ x: 800, y: 555 });
  await walk({ x: 800, y: 330 });

  // Break the first beam behind the west pillar before locking on.
  expect(await hudPixel(page, 480, 42)).toEqual([216, 87, 74, 255]);
  await walk({ x: 570, y: 330 });
  await walk({ x: 570, y: 240 });
  await capture("02-gatekeeper-hall");
  await walk({ x: 570, y: 295 });
  await walk({ x: 775, y: 295 });
  await lockGatekeeper(page);

  const blade = pickup("潮紋刀");
  for (let round = 0; round < 6 && !(await blade.isVisible()); round += 1) {
    await page.keyboard.press("F1");
    await advance(1550);
    if (await blade.isVisible()) break;
    await page.keyboard.press("F2");
    await advance(450);
  }
  await expect(blade).toBeVisible({ timeout: 1500 });
  await capture("03-gatekeeper-pickup");

  await walkInsideTempleHall(page, { x: 800, y: 384 });
  const walkHome = walkTempleFrom(page, { x: 800, y: 384 });
  // Keep the next point above the shortcuts while the camera follows south.
  await walkHome({ x: 800, y: 555 });
  await walkHome({ x: 800, y: 745 });
  await walkHome({ x: 800, y: 935 });
  await walkHome({ x: 800, y: 1060 });
  await expect(home).toBeVisible();
}

export async function huntTemple(
  page: Page,
  context: BrowserContext,
  mobile: boolean,
  info: TestInfo,
) {
  if (mobile) await huntTempleWithTouch(page, await templeTouchControls(page, context), info);
  else await huntTempleWithMouse(page, info);
}
