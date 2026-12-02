import { type BrowserContext, expect, type Page } from "@playwright/test";
import type { Point } from "../../src/domain/meadow";
import { hudPixel } from "./hud-sampler";
import {
  approachMeadowRats,
  type Leg,
  nearestMeadowRat,
  returnFromMeadowRats,
  visibleProbe,
  walkHomeUntil,
} from "./hunt-clock";
import { clickCanvas, readHuntScreen } from "./hunt-screen";
import {
  lockGatekeeper,
  templeTouchControls,
  walkInsideTempleHall,
  walkTempleFrom,
} from "./temple-playthrough";

function homeButton(page: Page) {
  return page.getByRole("button", { name: "返回城鎮", exact: true });
}

function rarePickup(page: Page, item: string) {
  return page.getByRole("status").getByText(`拾取稀有物品 ${item}`, { exact: true });
}

function nearest(player: Point, targets: readonly Point[]) {
  const distance = (target: Point) => Math.hypot(target.x - player.x, target.y - player.y);
  return [...targets].sort((left, right) => distance(left) - distance(right))[0];
}

function direction(delta: number): Leg["x"] {
  return delta < -6 ? -1 : delta > 6 ? 1 : 0;
}

function stepToward(player: Point, target: Point): Leg {
  const dx = target.x - player.x;
  const dy = target.y - player.y;
  return {
    x: direction(dx),
    y: direction(dy),
    ms: Math.max(50, Math.min(200, ((Math.hypot(dx, dy) - 30) / 220) * 1000)),
  };
}

type TouchControls = Awaited<ReturnType<typeof templeTouchControls>>;

async function takeRareDropWithTouch(
  page: Page,
  { move, attack }: TouchControls,
  kind: "rats" | "beetles",
  item: string,
) {
  const pickedUp = rarePickup(page, item);
  let frame: Awaited<ReturnType<typeof readHuntScreen>> | undefined;
  for (let step = 0; step < 60 && !(await pickedUp.isVisible()); step += 1) {
    frame = await readHuntScreen(page);
    const { player, drop, safe } = frame;
    if (kind === "beetles" && !safe) {
      // Keep the fight in the south when a charge takes a beetle toward the central pillar.
      await move({ x: 0, y: 1, ms: 210 });
      continue;
    }

    const entranceTop = safe ? safe.y - safe.h / 2 : 540;
    const visible = frame[kind].filter(
      ({ y }) => y > 132 && (kind === "rats" || y > entranceTop - 270),
    );
    const injured = visible.filter((monster) => monster.injured);
    const target = player && (nearest(player, injured) ?? nearest(player, visible));
    if (player && drop) {
      await move(stepToward(player, drop));
    } else if (player && target && Math.hypot(target.x - player.x, target.y - player.y) > 43) {
      await move(stepToward(player, target));
    } else {
      // Let the next attack land before re-reading moving or overlapping sprites.
      await attack(550);
    }
  }
  await expect(pickedUp, JSON.stringify(frame)).toBeVisible();
}

export async function returnWithMeadowCard(page: Page, context: BrowserContext, mobile: boolean) {
  const home = homeButton(page);
  await page.clock.runFor(100);

  if (mobile) {
    const controls = await templeTouchControls(page, context);
    await controls.move({ x: 1, y: 1, ms: 1400 });
    await takeRareDropWithTouch(page, controls, "rats", "草鼠卡");
    await walkHomeUntil(controls.move, visibleProbe(home));
  } else {
    await approachMeadowRats(page);
    await clickCanvas(page, (await nearestMeadowRat(page)).rat);
    await page.clock.runFor(2200);
    await expect(rarePickup(page, "草鼠卡")).toBeVisible();
    await returnFromMeadowRats(page);
  }
  await expect(home).toBeVisible();
}

export async function returnWithMineBlade(page: Page, context: BrowserContext, mobile: boolean) {
  const home = homeButton(page);
  const advance = (ms: number) => page.clock.runFor(ms);
  await advance(100);

  if (mobile) {
    const controls = await templeTouchControls(page, context);
    await takeRareDropWithTouch(page, controls, "beetles", "礦刀");
    for (let step = 0; step < 16 && !(await home.isVisible()); step += 1) {
      const { safe } = await readHuntScreen(page);
      const dx = (safe?.x ?? 480) - 480;
      await controls.move({ x: Math.abs(dx) > 60 ? direction(dx) : 0, y: 1, ms: 150 });
    }
  } else {
    const { player, beetles } = await readHuntScreen(page);
    const target = player && nearest(player, beetles);
    if (!target) throw new Error("找不到南側礦甲蟲");
    await clickCanvas(page, target);

    const pickedUp = rarePickup(page, "礦刀");
    for (let step = 0; step < 12 && !(await pickedUp.isVisible()); step += 1) {
      await advance(450);
      const { drop } = await readHuntScreen(page);
      if (drop) await clickCanvas(page, drop);
    }
    await expect(pickedUp).toBeVisible();
    const { safe } = await readHuntScreen(page);
    if (!safe) throw new Error("找不到礦坑入口");
    await clickCanvas(page, safe);
    await advance(1700);
  }
  await expect(home).toBeVisible();
}

async function defeatGatekeeper(page: Page, controls?: TouchControls) {
  const advance = (ms: number) => page.clock.runFor(ms);
  // The bar starts red. The blue progress starting from its left edge shows the respawn timer.
  const bar = (x: number) => hudPixel(page, x, 42);
  expect(await bar(480)).toEqual([224, 90, 78, 255]);
  const respawning = async () => (await bar(405)).join(",") === "155,216,203,255";
  let lastFrame: Awaited<ReturnType<typeof readHuntScreen>> | undefined;
  for (let round = 0; round < 28; round += 1) {
    if (await respawning()) return;

    lastFrame = await readHuntScreen(page);
    const {
      healthBar,
      player,
      gatekeepers: [gatekeeper],
    } = lastFrame;
    // Heal once the character has lost enough health for most of the potion to count.
    if (healthBar > 0 && healthBar < 152) {
      if (controls) await controls.potion();
      else await page.keyboard.press("F2");
      await advance(40);
    }

    if (
      controls &&
      player &&
      gatekeeper &&
      Math.hypot(gatekeeper.x - player.x, gatekeeper.y - player.y) > 42
    ) {
      await controls.move(stepToward(player, gatekeeper));
    } else if (controls) {
      await controls.spin();
      await controls.attack(950);
    } else {
      await page.keyboard.press("F1");
      await advance(950);
    }
  }
  expect(await respawning(), `守門者開始補生倒數 ${JSON.stringify(lastFrame)}`).toBe(true);
}

export async function returnAfterGatekeeper(page: Page, context: BrowserContext, mobile: boolean) {
  await page.clock.runFor(100);
  const home = homeButton(page);
  await expect(home).toBeVisible();

  if (mobile) {
    const controls = await templeTouchControls(page, context);
    // The center aisle enters the hall between the two partitions.
    await controls.move({ x: 0, y: -1, ms: 3540 });
    await defeatGatekeeper(page, controls);
    // Stop inside the entrance instead of passing through it to the south wall.
    for (let leg = 0; leg < 14 && !(await home.isVisible()); leg += 1) {
      await controls.move({ x: 0, y: 1, ms: 350 });
    }
  } else {
    const walk = walkTempleFrom(page);
    // Stop between the tide guard zones so the clicks select ground as they cross the aisle.
    for (const y of [935, 745, 555, 330]) await walk({ x: 800, y });
    await lockGatekeeper(page);
    await defeatGatekeeper(page);
    await walkInsideTempleHall(page, { x: 800, y: 384 });
    const walkHome = walkTempleFrom(page, { x: 800, y: 384 });
    for (const y of [555, 745, 935, 1060]) await walkHome({ x: 800, y });
  }

  await expect(home).toBeVisible();
}
