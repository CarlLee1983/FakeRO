import {
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";
import type { Point } from "../../src/domain/meadow";
import { sunkenTemple, templeGatekeeper, templePriest } from "../../src/domain/temple";
import { hudPixel } from "./hud-sampler";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { type Move, stickMove, stickRadius } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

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
  const { monsters } = await readHuntProbe(page);
  const gatekeeper = monsters.find(
    ({ kind, onScreen, animation }) =>
      kind === templeGatekeeper.id && onScreen && animation.key !== "death",
  );
  if (!gatekeeper) throw new Error("找不到守門者");
  await clickCanvas(page, gatekeeper.canvas);
}

export async function walkInsideTempleHall(page: Page, destination: Point) {
  const { player } = await readHuntProbe(page);
  await clickCanvas(page, {
    x: player.canvas.x + destination.x - player.world.x,
    y: player.canvas.y + destination.y - player.world.y,
  });
  await page.clock.runFor(1500);
}

function southwestPriest({ monsters }: Awaited<ReturnType<typeof readHuntProbe>>) {
  return monsters.find(
    ({ kind, onScreen, world, animation }) =>
      kind === templePriest.id &&
      onScreen &&
      animation.key !== "death" &&
      world.x < 500 &&
      world.y > 800,
  );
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
    const frame = await readHuntProbe(page);
    const priest = southwestPriest(frame);
    const { world: player } = frame.player;
    if (!priest) {
      if (player.y > 829) await move({ x: 0, y: -1, ms: 115 });
      else await advance(160);
      continue;
    }
    const dx = priest.world.x - player.x;
    const dy = priest.world.y - player.y;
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
  const { player } = await readHuntProbe(page);
  await move({
    x: 1,
    y: 0,
    ms: Math.round(((800 - player.world.x) / sunkenTemple.playerMovementSpeed) * 1000),
  });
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

  // The boss can pull the player east of the opening. Line up before returning south.
  const { player: afterFight } = await readHuntProbe(page);
  const dx = sunkenTemple.arrival.x - afterFight.world.x;
  if (direction(dx)) {
    await move({
      x: direction(dx),
      y: 0,
      ms: Math.round((Math.abs(dx) / sunkenTemple.playerMovementSpeed) * 1000),
    });
  }
  for (let leg = 0; leg < 14 && !(await home.isVisible()); leg += 1) {
    await move({ x: 0, y: 1, ms: 350 });
  }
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
  const priest = southwestPriest(await readHuntProbe(page));
  if (!priest) throw new Error("找不到西南祭司");
  await clickCanvas(page, priest.canvas);
  await advance(2500);
  await expect(card).toBeVisible({ timeout: 1500 });
  await capture("01-priest-pickup");

  const { player } = await readHuntProbe(page);
  const walk = walkTempleFrom(page, player.world);
  // Keep to the south wall while crossing back to the main aisle.
  await walk({ x: player.world.x, y: 1050 });
  await walk({ x: 800, y: 1050 });
  // Navigate via x=650 (east of the x=[512,608] pillars, west of guard zones at
  // x=[720,880]; dx≈70 >> halfWidth+pad 36.5) so clicks stay clear of wandering guards.
  // The left partition wall (x=[112,700]) blocks at y=[360,400]: stop at y=401, then
  // cut east through the gap (x=[700,900]) to reach the gatekeeper hall.
  await walk({ x: 650, y: 1050 });
  await walk({ x: 650, y: 710 });
  await walk({ x: 650, y: 440 });
  await walk({ x: 650, y: 401 });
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
  // Return via x=650 (west of guard zones; diagonal from (800,384) crosses the
  // partition gap at x≈791 so the partition wall never blocks the path south).
  await walkHome({ x: 650, y: 653 });
  await walkHome({ x: 650, y: 922 });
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
