// [DEBUG-b7c1] temporary repro, delete before merge
import { devices, expect, test } from "@playwright/test";
import { stickMove, stickRadius } from "./hunt-clock";
import { openMineFixture } from "./mine-playthrough";

const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

for (const waitMs of [0, 600]) {
  test(`debug tap after stick release wait=${waitMs}`, async ({ page, context }) => {
    await openMineFixture(page);
    await page.getByRole("button", { name: "出發前往廢棄礦坑" }).tap();
    await page.clock.runFor(100);
    const back = page.getByRole("button", { name: "返回城鎮" });
    await expect(back).toBeVisible();
    const touch = await context.newCDPSession(page);
    const stick = page.getByRole("button", { name: "移動搖桿" });
    const box = await stick.boundingBox();
    if (!box) throw new Error("no stick");
    const thumb = {
      x: Math.round(box.x + box.width / 2),
      y: Math.round(box.y + box.height / 2),
      id: 1,
    };
    const steer = stickMove(page, touch, thumb, await stickRadius(stick));
    for (const x of [1, -1, 1, -1] as const) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
      await steer({ x, y: 0, ms: 150 });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await expect(back).toBeVisible();
    await page.evaluate(() => {
      (window as unknown as { __clicks: number }).__clicks = 0;
      document.addEventListener(
        "click",
        () => {
          (window as unknown as { __clicks: number }).__clicks += 1;
        },
        true,
      );
    });
    if (waitMs) await page.waitForTimeout(waitMs);
    await back.tap();
    await page.waitForTimeout(300);
    const clicks = await page.evaluate(() => (window as unknown as { __clicks: number }).__clicks);
    console.log("[DEBUG-b7c1] variant", waitMs, "clicks", clicks);
    expect(clicks).toBe(1);
  });
}
