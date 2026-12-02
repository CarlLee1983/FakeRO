import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { huntingGrounds } from "../../src/domain/hunting-grounds";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

test.use({ viewport: { width: 960, height: 540 } });

for (const ground of huntingGrounds) {
  test(`${ground.name}的地面連續鋪滿，障礙物落在碰撞邊界內`, async ({ page }) => {
    await pauseHuntClock(page);
    await page.goto("./?e2e");
    await page.clock.runFor(100);
    await page.getByRole("button", { name: `出發前往${ground.name}` }).click();
    await page.clock.runFor(100);
    const { obstacles } = await readHuntProbe(page);
    const screenshot = await page.locator("canvas").screenshot({ scale: "css" });
    const { data, info } = await sharp(screenshot)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => {
      const start = (y * info.width + x) * info.channels;
      return data.subarray(start, start + info.channels).toString("hex");
    };

    // Two adjacent 32 px squares in clear floor visible from each entrance.
    const colors = new Set<string>();
    let repeatedPixels = 0;
    for (let y = 168; y < 200; y++) {
      for (let x = 336; x < 368; x++) {
        const floor = pixel(x, y);
        colors.add(floor);
        if (pixel(x + 32, y) === floor) repeatedPixels += 1;
      }
    }
    expect(repeatedPixels).toBe(32 * 32);
    expect(colors.size).toBeGreaterThan(1);

    const visible = obstacles.find(
      ({ x, y, h }) => x > 40 && x < 920 && y + h / 2 >= 55 && y + h / 2 <= 430,
    );
    if (!visible) throw new Error("入口視野沒有可抽查的障礙物");
    const x = visible.x;
    const bottom = visible.y + visible.h / 2;
    expect(colors.has(pixel(x, bottom - 1))).toBe(false);
    expect(colors.has(pixel(x, bottom))).toBe(true);
    await test.info().attach(ground.id, { body: screenshot, contentType: "image/png" });
  });
}

for (const renderer of ["Canvas", "WebGL"]) {
  test.describe(renderer, () => {
    test("沉沒神殿啟動時的石板與立柱維持青綠色", async ({ page }) => {
      if (renderer === "Canvas") {
        await page.addInitScript(() => {
          HTMLCanvasElement.prototype.getContext = new Proxy(
            HTMLCanvasElement.prototype.getContext,
            {
              apply(getContext, canvas, args) {
                if (["webgl", "webgl2", "experimental-webgl"].includes(args[0])) return null;
                return Reflect.apply(getContext, canvas, args);
              },
            },
          );
        });
      }
      await pauseHuntClock(page);
      await page.goto("./");
      await page.clock.runFor(100);
      await page.getByRole("button", { name: "出發前往沉沒神殿" }).click();
      await page.clock.runFor(100);

      const canvas = page.locator("canvas");
      expect(
        await canvas.evaluate((element: HTMLCanvasElement) => !!element.getContext("2d")),
      ).toBe(renderer === "Canvas");
      const screenshot = await canvas.screenshot({ scale: "css" });
      await test.info().attach(`sunken-temple-${renderer.toLowerCase()}`, {
        body: screenshot,
        contentType: "image/png",
      });
      const { data, info } = await sharp(screenshot)
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      // An exposed floor slab and the lit cap of the left column.
      for (const [x, y] of [
        [345, 181],
        [240, 172],
      ] as const) {
        const offset = (y * info.width + x) * info.channels;
        const red = data.readUInt8(offset);
        const green = data.readUInt8(offset + 1);
        const blue = data.readUInt8(offset + 2);
        expect(blue).toBeGreaterThan(red);
        expect(green).toBeGreaterThan(blue);
      }
    });
  });
}
