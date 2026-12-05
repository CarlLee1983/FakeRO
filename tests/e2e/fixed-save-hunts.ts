import { type BrowserContext, expect, type Page } from "@playwright/test";
import { grassRat, type Point } from "../../src/domain/meadow";
import { abandonedMine, mineBeetle } from "../../src/domain/mine";
import { sunkenTemple, templeGatekeeper } from "../../src/domain/temple";
import { hudPixel } from "./hud-sampler";
import { clickCanvas, clickWorldPoint, pointOnCanvas, worldToLogicalCanvas } from "./hunt-canvas";
import {
  approachMeadowRats,
  type Leg,
  nearestMeadowRat,
  returnFromMeadowRats,
  visibleProbe,
  walkHomeUntil,
} from "./hunt-clock";
import { collectNearbyDrops } from "./hunt-pickup";
import { readHuntProbe } from "./hunt-probe";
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

function nearest(player: Point, targets: readonly { canvas: Point }[]) {
  const distance = ({ canvas }: { canvas: Point }) =>
    Math.hypot(canvas.x - player.x, canvas.y - player.y);
  return [...targets].sort((left, right) => distance(left) - distance(right))[0]?.canvas;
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
  kind: typeof grassRat.id | typeof mineBeetle.id,
  item: string,
) {
  const pickedUp = rarePickup(page, item);
  let frame: Awaited<ReturnType<typeof readHuntProbe>> | undefined;
  for (let step = 0; step < 60 && !(await pickedUp.isVisible()); step += 1) {
    frame = await readHuntProbe(page);
    const { player, drops, entrance, monsters } = frame;
    const huntingBeetles = kind === mineBeetle.id;
    const entranceTop = entrance.y - entrance.h / 2;
    if (huntingBeetles && entranceTop > 510) {
      // Keep the fight in the south when a charge takes a beetle toward the central pillar.
      await move({ x: 0, y: 1, ms: 210 });
      continue;
    }

    const visible = monsters.filter(
      (monster) =>
        monster.kind === kind &&
        monster.onScreen &&
        monster.animation.key !== "death" &&
        monster.canvas.y > 132 &&
        (!huntingBeetles || monster.canvas.y > entranceTop - 270),
    );
    const injured = visible.filter((monster) => monster.injured);
    const at = player.canvas;
    const target = nearest(at, injured) ?? nearest(at, visible);
    const drop = drops.find(({ rare }) => rare);
    if (drop) {
      if (Math.hypot(drop.x - at.x, drop.y - at.y) > 96) await move(stepToward(at, drop));
      else await collectNearbyDrops(page, true);
    } else if (target && Math.hypot(target.x - at.x, target.y - at.y) > 43) {
      await move(stepToward(at, target));
    } else {
      // Let the next attack land before choosing a target again.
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
    await takeRareDropWithTouch(page, controls, grassRat.id, "草鼠卡");
    await walkHomeUntil(controls.move, visibleProbe(home));
  } else {
    await approachMeadowRats(page);
    await clickCanvas(page, (await nearestMeadowRat(page)).rat);
    await page.clock.runFor(2200);
    await collectNearbyDrops(page, false);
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
    await controls.move({ x: 0, y: -1, ms: 900 });
    await takeRareDropWithTouch(page, controls, mineBeetle.id, "礦刀［1］");
    for (let step = 0; step < 16 && !(await home.isVisible()); step += 1) {
      const { entrance } = await readHuntProbe(page);
      const dx = entrance.x - 480;
      await controls.move({ x: Math.abs(dx) > 60 ? direction(dx) : 0, y: 1, ms: 150 });
    }
  } else {
    let { player, monsters } = await readHuntProbe(page);
    await clickWorldPoint(page, abandonedMine, player.world, { x: player.world.x, y: 920 });
    await advance(900);
    ({ player, monsters } = await readHuntProbe(page));
    const beetles = monsters.filter(
      ({ kind, onScreen, animation }) =>
        kind === mineBeetle.id && onScreen && animation.key !== "death",
    );
    const target = nearest(player.canvas, beetles);
    if (!target) throw new Error("找不到南側礦甲蟲");
    await clickCanvas(page, target);

    const pickedUp = rarePickup(page, "礦刀［1］");
    for (let step = 0; step < 12 && !(await pickedUp.isVisible()); step += 1) {
      await advance(450);
      const { drops } = await readHuntProbe(page);
      const drop = drops.find(({ rare }) => rare);
      if (drop) await clickCanvas(page, drop);
    }
    await expect(pickedUp).toBeVisible();
    await collectNearbyDrops(page, false);
    for (let step = 0; step < 4 && !(await home.isVisible()); step += 1) {
      const { entrance } = await readHuntProbe(page);
      // Keep each click above the shortcut bar until the entrance is reachable.
      await clickCanvas(page, { x: entrance.x, y: Math.min(entrance.y, 390) });
      await advance(950);
    }
  }
  await expect(home).toBeVisible();
}

async function defeatGatekeeper(page: Page, controls?: TouchControls) {
  const advance = (ms: number) => page.clock.runFor(ms);
  expect(await hudPixel(page, 480, 42)).toEqual([216, 87, 74, 255]);
  let lastFrame: Awaited<ReturnType<typeof readHuntProbe>> | undefined;
  let usedPotion = false;
  for (let round = 0; round < 28; round += 1) {
    lastFrame = await readHuntProbe(page);
    const { healthRatio, player, monsters } = lastFrame;
    const gatekeeper = monsters.find(({ kind }) => kind === templeGatekeeper.id);
    if (gatekeeper?.animation.key === "death") return;

    // Heal the first wound to exercise the potion control. Save later potions for larger wounds.
    if (healthRatio > 0 && healthRatio < (usedPotion ? 0.89 : 1)) {
      if (controls) await controls.potion();
      else await page.keyboard.press("F1");
      await advance(40);
      usedPotion = true;
    }

    if (
      controls &&
      gatekeeper &&
      Math.hypot(gatekeeper.world.x - player.world.x, gatekeeper.world.y - player.world.y) > 42
    ) {
      await controls.move(stepToward(player.world, gatekeeper.world));
    } else if (controls) {
      await controls.attack(950);
    } else {
      await advance(950);
    }
  }
  const { monsters } = await readHuntProbe(page);
  expect(
    monsters.find(({ kind }) => kind === templeGatekeeper.id)?.animation.key,
    `守門者倒下 ${JSON.stringify(lastFrame)}`,
  ).toBe("death");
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
    await collectNearbyDrops(page, true);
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
    await collectNearbyDrops(page, false);
    await walkInsideTempleHall(page, { x: 800, y: 384 });
    // Ground drags avoid targeting tide guards, and short steps stay above the shortcut bar.
    for (let step = 0; step < 12 && !(await home.isVisible()); step += 1) {
      const { player } = await readHuntProbe(page);
      const from = await pointOnCanvas(page, player.canvas);
      const destination = {
        x: sunkenTemple.arrival.x,
        y: Math.min(sunkenTemple.arrival.y, player.world.y + 100),
      };
      const to = await pointOnCanvas(
        page,
        worldToLogicalCanvas(sunkenTemple.world, player.world, destination),
      );
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      try {
        await page.mouse.move(to.x, to.y);
      } finally {
        await page.mouse.up();
      }
      await page.clock.runFor(650);
    }
  }

  await expect(home).toBeVisible();
}
