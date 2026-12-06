import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page } from "@playwright/test";
import sharp, { type Sharp } from "sharp";
import { huntingGrounds } from "../../src/domain/hunting-grounds";
import { meadow, type Point } from "../../src/domain/meadow";
import { abandonedMine } from "../../src/domain/mine";
import { sunkenTemple } from "../../src/domain/temple";
import { huntCameraScroll } from "../../src/game/hunt-camera";
import { test } from "./gameplay-test";
import { clickCanvas, clickWorldPoint, worldToLogicalCanvas } from "./hunt-canvas";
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

for (const ground of huntingGrounds.filter(({ id }) => id !== sunkenTemple.id)) {
  test(`${ground.name}的地面連續鋪滿，障礙物落在碰撞邊界內`, async ({ page, hasTouch }) => {
    await openTown(page, "./?e2e", hasTouch);
    await activate(page.getByRole("button", { name: `出發前往${ground.name}` }), hasTouch);
    await page.clock.runFor(100);
    let { obstacles, player } = await readHuntProbe(page);
    if (
      ground.id === abandonedMine.id &&
      !obstacles.some(
        ({ x, y, w, h }) => x - w / 2 < 920 && x + w / 2 > 40 && y - h / 2 < 430 && y + h / 2 > 55,
      )
    ) {
      await clickWorldPoint(page, ground, player.world, { x: player.world.x, y: 900 });
      await page.clock.runFor(1000);
      ({ obstacles, player } = await readHuntProbe(page));
    }
    const frame = await readCanvasFrame(page);
    const screenshot = await page.locator("canvas").screenshot({ scale: "css" });
    await test.info().attach(ground.id, { body: screenshot, contentType: "image/png" });
    const visible = obstacles.find(
      ({ x, y, w, h }) => x - w / 2 < 920 && x + w / 2 > 40 && y - h / 2 < 430 && y + h / 2 > 55,
    );
    if (!visible) throw new Error("入口視野沒有可抽查的障礙物");
    const bottom = visible.y + visible.h / 2;

    const { scrollX, scrollY } = huntCameraScroll(ground.world, player.world);
    if (ground.id === meadow.id) {
      const terrain = "../../assets/art/terrain/windmill-meadow/";
      const turf = sharp(fileURLToPath(new URL(`${terrain}overlay-turf.png`, import.meta.url)));
      const mound = sharp(fileURLToPath(new URL(`${terrain}prop-448x280.png`, import.meta.url)));
      const readOpaqueRegion = async (
        image: Sharp,
        region: { left: number; top: number; width: number; height: number },
      ) => {
        const pixels = await image.clone().extract(region).ensureAlpha().raw().toBuffer();
        for (let alpha = 3; alpha < pixels.length; alpha += 4) {
          if (pixels[alpha] !== 255) throw new Error("Expected an opaque meadow source region");
        }
        return image.clone().extract(region).removeAlpha().raw().toBuffer();
      };
      const readFrameRegion = (
        png: Buffer,
        left: number,
        top: number,
        width: number,
        height: number,
      ) => sharp(png).extract({ left, top, width, height }).removeAlpha().raw().toBuffer();

      // The painted turf covers both formerly tiled squares southwest of the fork.
      const floor = { x: 368, y: 744 };
      const turfOrigin = { x: -164, y: -12 };
      const expectedFloor = await readOpaqueRegion(turf, {
        left: floor.x - turfOrigin.x,
        top: floor.y - turfOrigin.y,
        width: 64,
        height: 32,
      });
      expect(
        (await readFrameRegion(frame, floor.x - scrollX, floor.y - scrollY, 64, 32)).equals(
          expectedFloor,
        ),
        "painted turf",
      ).toBe(true);

      // The mound has transparent padding along most of its bottom row. Pan far
      // enough to see the opaque foot on its right side.
      await clickWorldPoint(page, ground, player.world, { x: 530, y: 770 });
      await page.clock.runFor(2000);
      const { player: moved } = await readHuntProbe(page);
      const footLeft = 362;
      const width = 7;
      const foot = {
        x: visible.x - visible.w / 2 + scrollX + footLeft,
        y: bottom + scrollY,
      };
      const boundary = worldToLogicalCanvas(ground.world, moved.world, foot);
      const boundaryFrame = await readCanvasFrame(page);
      const { height } = await mound.metadata();
      const expectedMound = await readOpaqueRegion(mound, {
        left: footLeft,
        top: height - 1,
        width,
        height: 1,
      });
      const expectedGround = await readOpaqueRegion(turf, {
        left: foot.x - turfOrigin.x,
        top: foot.y - turfOrigin.y,
        width,
        height: 1,
      });
      expect(expectedMound.equals(expectedGround)).toBe(false);
      const boundaryX = Math.round(boundary.x);
      const boundaryY = Math.round(boundary.y);
      expect(
        (await readFrameRegion(boundaryFrame, boundaryX, boundaryY - 1, width, 1)).equals(
          expectedMound,
        ),
        "last mound row inside the collision boundary",
      ).toBe(true);
      expect(
        (await readFrameRegion(boundaryFrame, boundaryX, boundaryY, width, 1)).equals(
          expectedGround,
        ),
        "painted turf immediately outside the collision boundary",
      ).toBe(true);
      return;
    }

    const { data, info } = await sharp(frame)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => {
      const start = (y * info.width + x) * info.channels;
      return data.subarray(start, start + info.channels).toString("hex");
    };

    if (ground.id === abandonedMine.id) {
      const terrain = "../../assets/art/terrain/abandoned-mine/";
      const floor = sharp(fileURLToPath(new URL(`${terrain}overlay-floor.png`, import.meta.url)));
      const foothold = sharp(fileURLToPath(new URL(`${terrain}prop-224x320.png`, import.meta.url)));
      const floorPixel = async (worldX: number, worldY: number) =>
        (
          await floor
            .clone()
            .extract({ left: worldX + 12, top: worldY + 12, width: 1, height: 1 })
            .removeAlpha()
            .raw()
            .toBuffer()
        ).toString("hex");
      const worldPixel = (x: number, y: number) =>
        pixel(Math.round(x - scrollX), Math.round(y - scrollY));
      for (const point of [
        { x: 980, y: 900 },
        { x: 1055, y: 919 },
        { x: 988, y: 963 },
      ]) {
        expect(worldPixel(point.x, point.y)).toBe(await floorPixel(point.x, point.y));
      }

      const { data: prop, info: propSize } = await foothold
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const row = (propSize.height - 1) * propSize.width * 4;
      const footX = Array.from({ length: propSize.width }, (_, x) => x).find(
        (x) => prop[row + x * 4 + 3] === 255,
      );
      if (footX === undefined) throw new Error("主礦柱缺少貼地的腳底像素");
      const worldX = 688 + footX;
      const groundY = 720;
      const propPixel = prop.subarray(row + footX * 4, row + footX * 4 + 3).toString("hex");
      expect(worldPixel(worldX, groundY - 1)).toBe(propPixel);
      expect(worldPixel(worldX, groundY)).toBe(await floorPixel(worldX, groundY));
      return;
    }

    const sampleX = Math.round(
      Math.min(ground.world.width - 64, Math.max(64, player.world.x + 32)) - scrollX,
    );
    const sampleY = Math.round(
      Math.min(ground.world.height - 64, Math.max(64, player.world.y - 32)) - scrollY,
    );
    // Two adjacent 32 px squares in clear floor beside the entrance.
    const colors = new Set<string>();
    let repeatedPixels = 0;
    for (let offsetY = 0; offsetY < 32; offsetY++) {
      for (let offsetX = 0; offsetX < 32; offsetX++) {
        const x = sampleX + offsetX;
        const y = sampleY + offsetY;
        const floor = pixel(x, y);
        colors.add(floor);
        if (pixel(x + 32, y) === floor) repeatedPixels += 1;
      }
    }
    expect(repeatedPixels).toBe(32 * 32);
    expect(colors.size).toBeGreaterThan(1);

    const x = visible.x - visible.w / 4;
    expect(colors.has(pixel(x, bottom - 1))).toBe(false);
    expect(colors.has(pixel(x, bottom))).toBe(true);
  });
}

test("角色走到草原北側時能看見密林前的風車", async ({ page, hasTouch }) => {
  test.setTimeout(60_000);
  await openTown(page, "./?e2e", hasTouch);
  await activate(page.getByRole("button", { name: "出發前往風車草原" }), hasTouch);
  await page.clock.runFor(150);

  const north = { x: 780, y: 142 };
  for (const to of [{ x: 468, y: 610 }, { x: 457, y: 410 }, { x: 440, y: 155 }, north]) {
    const { player } = await readHuntProbe(page);
    await clickWorldPoint(page, meadow, player.world, to);
    await page.clock.runFor(2500);
  }
  const { player } = await readHuntProbe(page);
  expect(Math.hypot(player.world.x - north.x, player.world.y - north.y)).toBeLessThan(2);

  // The wooden wall at the center of the mill has a light tan patch.
  const { x, y } = worldToLogicalCanvas(meadow.world, player.world, { x: 909, y: -43 });
  const frame = await readCanvasFrame(page);
  await test.info().attach("meadow-windmill", { body: frame, contentType: "image/png" });
  const pixels = await sharp(frame)
    .extract({ left: Math.round(x), top: Math.round(y), width: 3, height: 3 })
    .removeAlpha()
    .raw()
    .toBuffer();
  expect(pixels.includes(Buffer.from("cdac8c", "hex"))).toBe(true);
});

test("角色走到岩丘北側時部分被遮住，走到南側時在岩丘前方", async ({ page, hasTouch }) => {
  await openTown(page, "./?e2e", hasTouch);
  await activate(page.getByRole("button", { name: "出發前往風車草原" }), hasTouch);
  await page.clock.runFor(100);

  const move = async (to: Point) => {
    const { player } = await readHuntProbe(page);
    const distance = Math.hypot(to.x - player.world.x, to.y - player.world.y);
    const travelMs = Math.ceil((distance * 1000) / meadow.playerMovementSpeed);
    await clickWorldPoint(page, meadow, player.world, to);
    await page.clock.runFor(travelMs + 50);
    const { player: arrived } = await readHuntProbe(page);
    expect(Math.hypot(arrived.world.x - to.x, arrived.world.y - to.y)).toBeLessThan(2);
  };
  const sample = async (at: Point) => {
    const { player } = await readHuntProbe(page);
    const { x, y } = worldToLogicalCanvas(meadow.world, player.world, at);
    const frame = await readCanvasFrame(page);
    const row = (offset: number) =>
      sharp(frame)
        .extract({ left: Math.round(x) - 12, top: Math.round(y) + offset, width: 24, height: 16 })
        .removeAlpha()
        .raw()
        .toBuffer();
    return { head: await row(-48), body: await row(-21) };
  };
  const north = { x: 700, y: 443 };
  await move({ x: 440, y: north.y });
  const northBefore = await sample(north);
  await move(north);
  const northAfter = await sample(north);
  await test.info().attach("meadow-mound-north", {
    body: await readCanvasFrame(page),
    contentType: "image/png",
  });
  expect(northAfter.head.equals(northBefore.head)).toBe(false);
  expect(northAfter.body.equals(northBefore.body)).toBe(true);

  const south = { x: 700, y: 754 };
  await move({ x: 500, y: north.y });
  await move({ x: 500, y: 595 });
  await move({ x: 500, y: south.y });
  const southBefore = await sample(south);
  await move(south);
  const southAfter = await sample(south);
  await test.info().attach("meadow-mound-south", {
    body: await readCanvasFrame(page),
    contentType: "image/png",
  });
  expect(southAfter.head.equals(southBefore.head)).toBe(false);
  expect(southAfter.body.equals(southBefore.body)).toBe(false);
});

test("沉沒神殿的石板穿過入口，立柱延伸至原碰撞腳底上方", async ({ page, hasTouch }) => {
  await openTown(page, "./?e2e", hasTouch);
  await activate(page.getByRole("button", { name: "出發前往沉沒神殿" }), hasTouch);
  await page.clock.runFor(100);
  const { player: start } = await readHuntProbe(page);
  await clickWorldPoint(page, sunkenTemple, start.world, { x: 800, y: 971 });
  await page.clock.runFor(600);
  const { player, obstacles } = await readHuntProbe(page);
  const column = worldToLogicalCanvas(sunkenTemple.world, player.world, { x: 560, y: 860 });
  expect(obstacles).toContainEqual({ ...column, w: 96, h: 96 });

  const frame = await readCanvasFrame(page);
  const pixel = async (world: Point) => {
    const canvas = worldToLogicalCanvas(sunkenTemple.world, player.world, world);
    return (
      await sharp(frame)
        .extract({ left: Math.round(canvas.x), top: Math.round(canvas.y), width: 1, height: 1 })
        .removeAlpha()
        .raw()
        .toBuffer()
    ).toString("hex");
  };

  // The tinted outline's red channel rounds to 22 or 23 depending on Chromium's renderer.
  // The 1 px outline must end exactly at the original south face.
  const outlineColors = ["160a20", "170a20"];
  expect(outlineColors).toContain(await pixel({ x: 552, y: 907 }));
  expect(outlineColors).not.toContain(await pixel({ x: 552, y: 908 }));
  // The shaft is visible north of the original collision rectangle.
  expect(await pixel({ x: 550, y: 799 })).not.toBe(await pixel({ x: 520, y: 799 }));
  expect(await pixel({ x: 820, y: 1054 })).not.toBe(await pixel({ x: 651, y: 1054 }));
  await test.info().attach("sunken-temple-stone-avenue", {
    body: frame,
    contentType: "image/png",
  });
});

for (const { ground, at, color, edge } of [
  // The lane continues through the western forest gap into the camera border.
  { ground: meadow, at: { x: 64, y: 270 }, color: "c3a685", edge: { x: 13, y: 600 } },
  // Sample the southern rock face beside the open timber portal.
  { ground: abandonedMine, at: { x: 620, y: 460 }, color: "53423d", edge: { x: 940, y: 1187 } },
  { ground: sunkenTemple, at: { x: 613, y: 460 }, color: "373a3d", edge: { x: 933, y: 1187 } },
]) {
  test(`${ground.name}顯示世界外邊界帶，點擊後角色停在可站立的邊緣`, async ({ page, hasTouch }) => {
    await openTown(page, "./?e2e", hasTouch);
    await activate(page.getByRole("button", { name: `出發前往${ground.name}` }), hasTouch);
    await page.clock.runFor(100);
    const { player: before } = await readHuntProbe(page);
    const frame = await readCanvasFrame(page);
    const pixel = await sharp(frame)
      .extract({ left: at.x, top: at.y, width: 1, height: 1 })
      .removeAlpha()
      .raw()
      .toBuffer();
    expect(pixel.toString("hex")).toBe(color);
    expect(before.world).toEqual(ground.arrival);

    // Ground clicks use the mouse input mode on hybrid devices.
    await clickCanvas(page, at);
    await page.clock.runFor(1500);
    const { player: arrived } = await readHuntProbe(page);
    expect(Math.abs(arrived.world.x - edge.x)).toBeLessThan(3);
    expect(Math.abs(arrived.world.y - edge.y)).toBeLessThan(3);
    expect(arrived.world.x).toBeGreaterThanOrEqual(13);
    expect(arrived.world.y).toBeLessThanOrEqual(1187);
  });
}

for (const renderer of ["Canvas", "WebGL"]) {
  test.describe(renderer, () => {
    test("沉沒神殿的濕地、石板路與立柱色調一致", async ({ page, hasTouch }) => {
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
      // Wet stone beside the causeway, an exposed paver, the left column's base, and the return seal.
      for (const [x, y, color] of [
        [345, 181, "3c5447"],
        [510, 280, "68766a"],
        [243, 86, "5c5854"],
        [510, 305, "123b38"],
      ] as const) {
        const offset = (y * info.width + x) * info.channels;
        expect(data.subarray(offset, offset + 3).toString("hex")).toBe(color);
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
