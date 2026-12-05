import { type BrowserContext, expect, type Locator, type Page } from "@playwright/test";
import { grassRat, meadow, type Point } from "../../src/domain/meadow";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import {
  approachMeadowRats,
  returnFromMeadowRats,
  visibleProbe,
  walkHomeUntil,
} from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { templeTouchControls } from "./temple-playthrough";

type TouchControls = Awaited<ReturnType<typeof templeTouchControls>>;

function distance(from: Point, to: Point) {
  return Math.hypot(from.x - to.x, from.y - to.y);
}

type RatPack = "southwest" | "northwest";

export async function nearbyRats(page: Page, pack: RatPack = "southwest") {
  const { player, monsters } = await readHuntProbe(page);
  const rats = monsters
    .filter(
      ({ kind, world, onScreen, animation }) =>
        kind === grassRat.id &&
        (pack === "northwest" ? world.x < 700 && world.y < 440 : world.y > 740) &&
        onScreen &&
        animation.key !== "death",
    )
    .sort(
      (left, right) => distance(player.world, left.world) - distance(player.world, right.world),
    );
  return { player, rats };
}

export async function moveBetweenWestRatPacks(
  page: Page,
  destination: Point,
  touch?: TouchControls,
) {
  const direction = (delta: number) => (delta < -12 ? -1 : delta > 12 ? 1 : 0);
  for (let step = 0; step < 12; step += 1) {
    const {
      player: { world },
    } = await readHuntProbe(page);
    const dx = destination.x - world.x;
    const dy = destination.y - world.y;
    const gap = Math.hypot(dx, dy);
    if (gap < 22) return;

    if (touch) {
      const x = direction(dx);
      const y = direction(dy);
      const travel =
        x && y
          ? Math.min(Math.abs(dx), Math.abs(dy)) * Math.SQRT2
          : Math.max(Math.abs(dx), Math.abs(dy));
      await touch.move({ x, y, ms: Math.round((travel / meadow.playerMovementSpeed) * 1000) });
    } else {
      // Keep the ground click below the HUD and inside the active viewport.
      const distance = Math.min(170, gap);
      await clickWorldPoint(page, meadow, world, {
        x: world.x + (dx / gap) * distance,
        y: world.y + (dy / gap) * distance,
      });
      await page.clock.runFor(Math.ceil((distance / meadow.playerMovementSpeed) * 1000) + 55);
    }
  }
  throw new Error(`未抵達草原西側路線目標 ${destination.x}, ${destination.y}`);
}

export async function approachRats(
  page: Page,
  context: BrowserContext,
  mobile: boolean,
  previousTouch?: TouchControls,
) {
  if (!mobile) {
    await approachMeadowRats(page);
    return undefined;
  }
  const touch = previousTouch ?? (await templeTouchControls(page, context));
  await touch.move({ x: 1, y: 1, ms: 1400 });
  return touch;
}

export async function returnFromRats(page: Page, home: Locator, touch?: TouchControls) {
  if (!touch) {
    await returnFromMeadowRats(page);
    return;
  }

  // The southeast edge of the town entrance can be reached directly from the southwest rats.
  const destination = { x: 288, y: 668 };
  const direction = (delta: number) => (delta < -8 ? -1 : delta > 8 ? 1 : 0);
  for (let leg = 0; leg < 5 && !(await home.isVisible()); leg += 1) {
    const { player } = await readHuntProbe(page);
    const dx = destination.x - player.world.x;
    const dy = destination.y - player.world.y;
    const x = direction(dx);
    const y = direction(dy);
    const diagonal = x !== 0 && y !== 0;
    const travel = diagonal
      ? Math.min(Math.abs(dx), Math.abs(dy)) * Math.SQRT2
      : Math.max(Math.abs(dx), Math.abs(dy));
    const ms = Math.max(35, Math.round((travel / meadow.playerMovementSpeed) * 1000));
    await touch.move({ x, y, ms });
  }
  if (!(await home.isVisible())) await walkHomeUntil(touch.move, visibleProbe(home));
}

export async function attackNearbyRat(
  page: Page,
  touch: TouchControls | undefined,
  stopOnHit = false,
  pack: RatPack = "southwest",
) {
  const advance = (ms: number) => page.clock.runFor(ms);
  for (let step = 0; step < 90; step += 1) {
    const { player, rats } = await nearbyRats(page, pack);
    const rat = rats[0];
    if (!rat) {
      throw new Error(`風車草原西${pack === "northwest" ? "北" : "南"}補生區沒有可攻擊的草鼠`);
    }

    const moving = touch && distance(player.world, rat.world) > 39;
    if (moving) {
      const direction = (delta: number) => (delta < -7 ? -1 : delta > 7 ? 1 : 0);
      await touch.move({
        x: direction(rat.world.x - player.world.x),
        y: direction(rat.world.y - player.world.y),
        ms: 100,
      });
    } else if (touch) {
      await touch.attack(stopOnHit ? 32 : 180);
    } else {
      await clickCanvas(page, rat.canvas);
    }

    const sampleMs = touch || stopOnHit ? 32 : 96;
    const samples = touch ? 1 : Math.ceil(3200 / sampleMs);
    for (let frame = 0; frame < samples; frame += 1) {
      if (!moving) await advance(sampleMs);
      const snapshot = await readHuntProbe(page);
      const target = snapshot.monsters.find(({ id }) => id === rat.id);
      if (stopOnHit && target?.injured) {
        if (touch) {
          // The pickup control releases the selected monster before the next attack.
          await page.getByRole("button", { name: "拾取", exact: true }).tap();
          await advance(32);
        } else {
          // Clear the lock by stepping away from the rat's hit area.
          const at = snapshot.player.canvas;
          const away = at.x < target.canvas.x ? -1 : 1;
          await clickCanvas(page, { x: at.x + away * 38, y: at.y });
        }
        return;
      }
      // A touch lock can land its next hit while moving into range.
      if (
        snapshot.monsters.some(
          ({ id, animation }) => animation.key === "death" && rats.some((rat) => rat.id === id),
        )
      ) {
        expect(stopOnHit, "激怒草鼠後需要留牠反擊").toBe(false);
        return;
      }
    }
  }
  throw new Error("風車草原的草鼠沒有受到指定的普攻結果");
}
