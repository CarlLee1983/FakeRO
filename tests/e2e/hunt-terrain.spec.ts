import { expect, type Locator, type Page, test } from "@playwright/test";
import sharp from "sharp";
import { huntingGrounds } from "../../src/domain/hunting-grounds";
import { sunkenTemple } from "../../src/domain/temple";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

const desktopViewport = { width: 960, height: 540 };

test.beforeEach(async ({ page }) => {
  if (!test.info().project.use.viewport) await page.setViewportSize(desktopViewport);
});

async function openTown(page: Page, url: string, hasTouch: boolean, forceCanvas = false) {
  await page.addInitScript((forceCanvas) => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(getContext, canvas, args) {
        const [type, options] = args;
        if (["webgl", "webgl2", "experimental-webgl"].includes(type)) {
          if (forceCanvas) return null;
          // Keep the renderer's last frame available for pixel sampling after presentation.
          return Reflect.apply(getContext, canvas, [
            type,
            { ...options, preserveDrawingBuffer: true },
          ]);
        }
        return Reflect.apply(getContext, canvas, args);
      },
    });
  }, forceCanvas);
  await pauseHuntClock(page);
  await page.goto(url);
  await page.clock.runFor(100);
  const viewport = test.info().project.use.viewport ?? desktopViewport;
  const actual = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    touch: navigator.maxTouchPoints > 0,
  }));
  expect(actual).toEqual({ ...viewport, touch: hasTouch });
  await test.info().attach("browser-viewport", {
    body: JSON.stringify(actual),
    contentType: "application/json",
  });
}

function activate(button: Locator, hasTouch: boolean) {
  return hasTouch ? button.tap() : button.press("Enter");
}

async function readCanvasFrame(page: Page) {
  // Sample at game coordinates while the browser displays the canvas at its responsive CSS size.
  const png = await page
    .locator("canvas")
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  return Buffer.from(png.slice("data:image/png;base64,".length), "base64");
}

for (const ground of huntingGrounds) {
  test(`${ground.name}的地面連續鋪滿，障礙物落在碰撞邊界內`, async ({ page, hasTouch }) => {
    await openTown(page, "./?e2e", hasTouch);
    await activate(page.getByRole("button", { name: `出發前往${ground.name}` }), hasTouch);
    await page.clock.runFor(100);
    const frame = await readCanvasFrame(page);
    const { obstacles } = await readHuntProbe(page);
    const screenshot = await page.locator("canvas").screenshot({ scale: "css" });
    await test.info().attach(ground.id, { body: screenshot, contentType: "image/png" });
    const { data, info } = await sharp(frame)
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
    // The meadow obstacle's center is behind the energy panel in the touch layout.
    const x = visible.x - visible.w / 4;
    const bottom = visible.y + visible.h / 2;
    expect(colors.has(pixel(x, bottom - 1))).toBe(false);
    expect(colors.has(pixel(x, bottom))).toBe(true);
  });
}

for (const renderer of ["Canvas", "WebGL"]) {
  test.describe(renderer, () => {
    test("沉沒神殿啟動時的石板與立柱維持青綠色", async ({ page, hasTouch }) => {
      await openTown(page, "./", hasTouch, renderer === "Canvas");
      await activate(page.getByRole("button", { name: "出發前往沉沒神殿" }), hasTouch);
      await page.clock.runFor(100);

      const canvas = page.locator("canvas");
      expect(
        await canvas.evaluate((element: HTMLCanvasElement) => !!element.getContext("2d")),
      ).toBe(renderer === "Canvas");
      const frame = await readCanvasFrame(page);
      const screenshot = await canvas.screenshot({ scale: "css" });
      await test.info().attach(`sunken-temple-${renderer.toLowerCase()}`, {
        body: screenshot,
        contentType: "image/png",
      });
      const { data, info } = await sharp(frame)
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

test("Canvas 多次進出沉沒神殿後會釋放地板畫布", async ({ page, hasTouch }) => {
  await page.addInitScript(({ width, height }) => {
    const floorImages: WeakRef<ImageData>[] = [];
    Reflect.set(window, "floorImages", floorImages);
    const readImageData = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (...args) {
      const data = readImageData.apply(this, args);
      if (data.width === width && data.height === height) floorImages.push(new WeakRef(data));
      return data;
    };
  }, sunkenTemple.world);
  await openTown(page, "./", hasTouch, true);
  const depart = page.getByRole("button", { name: "出發前往沉沒神殿" });
  const returnToTown = page.getByRole("button", { name: "返回城鎮" });

  let floor: Buffer | undefined;
  for (let visit = 0; visit < 3; visit++) {
    await activate(depart, hasTouch);
    await page.clock.runFor(100);
    const frame = await readCanvasFrame(page);
    const sample = await sharp(frame)
      .extract({ left: 336, top: 168, width: 32, height: 32 })
      .removeAlpha()
      .raw()
      .toBuffer();
    if (floor) expect(sample.equals(floor)).toBe(true);
    else floor = sample;
    await activate(returnToTown, hasTouch);
    await page.clock.runFor(100);
  }

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("HeapProfiler.collectGarbage");
  const images = await page.evaluate(() => {
    const floorImages: WeakRef<ImageData>[] = Reflect.get(window, "floorImages");
    return {
      allocated: floorImages.length,
      retained: floorImages.filter((image) => image.deref()).length,
    };
  });
  await test.info().attach("canvas-floor-images", {
    body: JSON.stringify(images),
    contentType: "application/json",
  });
  expect(images.retained).toBe(0);
});
