import { devices, expect, type Page, test } from "@playwright/test";
import { isInside } from "../../src/domain/hunting-ground";
import { meadow } from "../../src/domain/meadow";
import { hudPixel } from "./hud-sampler";
import { clickWorldPoint, worldToLogicalCanvas } from "./hunt-canvas";
import { pauseHuntClock, stickMove, stickRadius } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

const marker = { x: 140, y: 600 };
const fieldColor = [18, 59, 56, 255];
const plaqueColor = [27, 38, 34, 255];

async function sampleMarker(page: Page) {
  const { player } = await readHuntProbe(page);
  const { x, y } = worldToLogicalCanvas(meadow.world, player.world, marker);
  return {
    ground: await hudPixel(page, x + 23, y + 3),
    plaque: await hudPixel(page, x + 39, y - 58),
  };
}

const phone = devices["iPhone 13 landscape"];
for (const mobile of [false, true]) {
  test.describe(mobile ? "手機橫向" : "桌機", () => {
    test.use({
      viewport: mobile ? phone.viewport : { width: 1200, height: 675 },
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: 1,
    });

    test("草原入口保留回城標記，進入安全區才顯示目的地並能回城", async ({
      page,
      context,
    }, info) => {
      await pauseHuntClock(page);
      await page.goto("./?e2e");
      await page.clock.runFor(100);
      const depart = page.getByRole("button", { name: "出發前往風車草原" });
      const home = page.getByRole("button", { name: "返回城鎮", exact: true });
      if (mobile) await depart.tap();
      else await depart.click();
      await page.clock.runFor(100);
      await expect(home).toBeVisible();
      expect(await sampleMarker(page)).toEqual({ ground: fieldColor, plaque: plaqueColor });
      await page.screenshot({ path: info.outputPath("arrival.png"), scale: "css" });

      async function checkOutside() {
        const { player } = await readHuntProbe(page);
        expect(isInside(player.world, meadow.entrance)).toBe(false);
        await expect(home).toBeHidden();
        const outside = await sampleMarker(page);
        expect(outside.ground).toEqual(fieldColor);
        expect(outside.plaque).not.toEqual(plaqueColor);
      }

      if (mobile) {
        const stick = page.getByRole("button", { name: "移動搖桿" });
        const box = await stick.boundingBox();
        if (!box) throw new Error("找不到移動搖桿");
        const thumb = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
        const touch = await context.newCDPSession(page);
        const move = stickMove(page, touch, thumb, await stickRadius(stick));
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
        try {
          await move({ x: 1, y: 0, ms: 1200 });
          await checkOutside();
          await move({ x: -1, y: 0, ms: 1200 });
        } finally {
          await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        }
      } else {
        await clickWorldPoint(page, meadow, meadow.arrival, { x: 370, y: 600 });
        await page.clock.runFor(1300);
        await checkOutside();
        const { player } = await readHuntProbe(page);
        await clickWorldPoint(page, meadow, player.world, meadow.arrival);
        await page.clock.runFor(1300);
      }

      const { player } = await readHuntProbe(page);
      expect(isInside(player.world, meadow.entrance)).toBe(true);
      await expect(home).toBeVisible();
      expect(await sampleMarker(page)).toEqual({ ground: fieldColor, plaque: plaqueColor });
      await page.screenshot({ path: info.outputPath("back-at-marker.png"), scale: "css" });
      if (mobile) await home.tap();
      else await home.click();
      await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath("back-in-town.png"), scale: "css" });
    });
  });
}
