import { devices, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { type HuntGround, isInside } from "../../src/domain/hunting-ground";
import { meadow, type Point } from "../../src/domain/meadow";
import { abandonedMine } from "../../src/domain/mine";
import { sunkenTemple } from "../../src/domain/temple";
import { test } from "./gameplay-test";
import { hudPixel, hudRegion } from "./hud-sampler";
import { clickWorldPoint, worldToLogicalCanvas } from "./hunt-canvas";
import { pauseHuntClock, stickMove, stickRadius } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

const sealFillColor = [18, 59, 56];
const plaqueColor = [27, 38, 34, 255];

async function sampleMarker(page: Page, ground: HuntGround, marker: Point, plaque: Point) {
  const { player } = await readHuntProbe(page);
  const at = worldToLogicalCanvas(ground.world, player.world, marker);
  // The hero can cover part of the ground seal while crossing the entrance.
  const seal = await page.screenshot({
    clip: await hudRegion(page, at.x - 36, at.y - 18, 72, 36),
    scale: "css",
  });
  const pixels = await sharp(seal).removeAlpha().raw().toBuffer();
  let fillPixels = 0;
  for (let offset = 0; offset < pixels.length; offset += 3) {
    if (sealFillColor.every((channel, index) => pixels[offset + index] === channel)) {
      fillPixels += 1;
    }
  }
  return {
    sealFillFraction: fillPixels / (pixels.length / 3),
    plaque: await hudPixel(page, at.x + plaque.x, at.y + plaque.y),
  };
}

const phone = devices["iPhone 13 landscape"];
const routes = [
  {
    ground: meadow,
    marker: { x: 140, y: 600 },
    plaque: { x: 39, y: -58 },
    axis: "x",
    outside: 370,
  },
  ...[abandonedMine, sunkenTemple].map((ground) => ({
    ground,
    marker: { x: 800, y: 1124 },
    plaque: { x: 134, y: -8 },
    axis: "y" as const,
    outside: 960,
    // Both painted lanes remain walkable past the actual return area.
    beyond: 1195,
  })),
] as const;

for (const mobile of [false, true]) {
  test.describe(mobile ? "手機橫向" : "桌機", () => {
    test.use({
      viewport: mobile ? phone.viewport : { width: 1200, height: 675 },
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: 1,
    });

    for (const { ground, marker, plaque, axis, outside, ...route } of routes) {
      test(`${ground.name}沿路找到回城標記並返回風車鎮`, async ({ page, context }, info) => {
        await pauseHuntClock(page);
        await page.goto("./?e2e");
        await page.clock.runFor(100);
        const depart = page.getByRole("button", { name: `出發前往${ground.name}` });
        const home = page.getByRole("button", { name: "返回城鎮", exact: true });
        if (mobile) await depart.tap();
        else await depart.click();
        await page.clock.runFor(100);

        async function checkEntrance(inside: boolean) {
          const { player } = await readHuntProbe(page);
          expect(isInside(player.world, ground.entrance)).toBe(inside);
          if (inside) await expect(home).toBeVisible();
          else await expect(home).toBeHidden();
          const sample = await sampleMarker(page, ground, marker, plaque);
          expect(sample.sealFillFraction).toBeGreaterThan(0.05);
          if (inside) expect(sample.plaque).toEqual(plaqueColor);
          else expect(sample.plaque).not.toEqual(plaqueColor);
        }

        const walkTo = async (coordinate: number) => {
          const { player } = await readHuntProbe(page);
          const distance = coordinate - player.world[axis];
          const timeMs = Math.ceil((Math.abs(distance) * 1000) / ground.playerMovementSpeed);
          if (!mobile) {
            await clickWorldPoint(page, ground, player.world, {
              ...player.world,
              [axis]: coordinate,
            });
            await page.clock.runFor(timeMs + 100);
            return;
          }

          const stick = page.getByRole("button", { name: "移動搖桿" });
          const box = await stick.boundingBox();
          if (!box) throw new Error("找不到移動搖桿");
          const thumb = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
          const touch = await context.newCDPSession(page);
          const move = stickMove(page, touch, thumb, await stickRadius(stick));
          const direction = distance < 0 ? -1 : 1;
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [thumb],
          });
          try {
            await move({
              x: axis === "x" ? direction : 0,
              y: axis === "y" ? direction : 0,
              ms: timeMs,
            });
          } finally {
            await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
            await touch.detach();
          }
        };

        expect(isInside(marker, ground.entrance)).toBe(true);
        await checkEntrance(true);
        await page.screenshot({ path: info.outputPath("arrival.png"), scale: "css" });

        await walkTo(outside);
        await checkEntrance(false);
        await walkTo(ground === meadow ? ground.arrival[axis] : marker[axis] - 20);
        await checkEntrance(true);
        await page.screenshot({ path: info.outputPath("back-at-marker.png"), scale: "css" });

        if ("beyond" in route) {
          await walkTo(route.beyond);
          await checkEntrance(false);
          await page.screenshot({ path: info.outputPath("beyond-entrance.png"), scale: "css" });
          await walkTo(marker[axis] + 15);
          await checkEntrance(true);
        }

        if (mobile) await home.tap();
        else await home.click();
        await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
        await page.screenshot({ path: info.outputPath("back-in-town.png"), scale: "css" });
      });
    }
  });
}
