import { type BrowserContext, expect, type Page } from "@playwright/test";
import { grassRat, type Point } from "../../src/domain/meadow";
import { clickCanvas } from "./hunt-canvas";
import { approachMeadowRats } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { templeTouchControls } from "./temple-playthrough";

type TouchControls = Awaited<ReturnType<typeof templeTouchControls>>;

function distance(from: Point, to: Point) {
  return Math.hypot(from.x - to.x, from.y - to.y);
}

export async function nearbyRats(page: Page) {
  const { player, monsters } = await readHuntProbe(page);
  const rats = monsters
    .filter(
      ({ kind, world, onScreen, animation }) =>
        kind === grassRat.id && world.y > 740 && onScreen && animation.key !== "death",
    )
    .sort(
      (left, right) => distance(player.world, left.world) - distance(player.world, right.world),
    );
  return { player, rats };
}

export async function approachRats(page: Page, context: BrowserContext, mobile: boolean) {
  if (!mobile) {
    await approachMeadowRats(page);
    return undefined;
  }
  const touch = await templeTouchControls(page, context);
  await touch.move({ x: 1, y: 1, ms: 1400 });
  return touch;
}

export async function attackNearbyRat(
  page: Page,
  touch: TouchControls | undefined,
  stopOnHit = false,
) {
  const advance = (ms: number) => page.clock.runFor(ms);
  for (let step = 0; step < 90; step += 1) {
    const { player, rats } = await nearbyRats(page);
    const rat = rats[0];
    if (!rat) throw new Error("風車草原西南補生區沒有可攻擊的草鼠");

    if (touch && distance(player.world, rat.world) > 39) {
      const direction = (delta: number) => (delta < -7 ? -1 : delta > 7 ? 1 : 0);
      await touch.move({
        x: direction(rat.world.x - player.world.x),
        y: direction(rat.world.y - player.world.y),
        ms: 100,
      });
      continue;
    }

    if (touch) await touch.attack(stopOnHit ? 32 : 180);
    else await clickCanvas(page, rat.canvas);

    for (let frame = 0; frame < (touch ? 1 : 100); frame += 1) {
      await advance(32);
      const snapshot = await readHuntProbe(page);
      const target = snapshot.monsters.find(({ id }) => id === rat.id);
      if (stopOnHit && target?.injured) {
        if (!touch) {
          // Clear the lock by stepping away from the rat's hit area.
          const at = snapshot.player.canvas;
          const away = at.x < target.canvas.x ? -1 : 1;
          await clickCanvas(page, { x: at.x + away * 38, y: at.y });
        }
        return;
      }
      if (target?.animation.key === "death") {
        expect(stopOnHit, "激怒草鼠後需要留牠反擊").toBe(false);
        return;
      }
    }
  }
  throw new Error("風車草原的草鼠沒有受到指定的普攻結果");
}
