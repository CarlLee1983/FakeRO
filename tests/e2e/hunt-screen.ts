import type { Page } from "@playwright/test";
import type { HuntGround } from "../../src/domain/hunting-ground";
import type { Point } from "../../src/domain/meadow";

import { hudRegion } from "./hud-sampler";

export async function pointOnCanvas(page: Page, { x, y }: Point): Promise<Point> {
  const point = await hudRegion(page, x, y);
  return { x: point.x, y: point.y };
}

export async function clickCanvas(page: Page, at: Point) {
  const { x, y } = await pointOnCanvas(page, at);
  await page.mouse.click(x, y);
}

export function clickWorldPoint(
  page: Page,
  { world }: Pick<HuntGround, "world">,
  player: Point,
  destination: Point,
) {
  // The camera follows the player until its view reaches the map bounds.
  const left = Math.max(0, Math.min(player.x - 480, world.width - 960));
  const top = Math.max(0, Math.min(player.y - 270, world.height - 540));
  const point = { x: destination.x - left, y: destination.y - top };
  if (point.x < 0 || point.x >= 960 || point.y < 0 || point.y >= 540) {
    throw new Error(`目的地不在畫面內：${JSON.stringify({ player, destination, point })}`);
  }
  return clickCanvas(page, point);
}

export interface MonsterOnScreen extends Point {
  readonly curled: boolean;
  readonly injured: boolean;
}

export async function readHuntScreen(page: Page) {
  const image = await page.locator("canvas").screenshot({ scale: "css" });
  // Sample the actual scene colors in canvas coordinates, independent of layout and pixel ratio.
  return page.evaluate(
    async (png) => {
      const bitmap = await createImageBitmap(await (await fetch(png)).blob());
      const { width, height } = bitmap;
      const context = new OffscreenCanvas(width, height).getContext("2d");
      if (!context) throw new Error("無法讀取獵場畫面");
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const { data } = context.getImageData(0, 0, width, height);
      const sx = width / 960;
      const sy = height / 540;
      const touchMode = document.querySelector(".hunt-controls[data-touch-mode]") !== null;
      const baseBarTop = Math.floor((touchMode ? 340 : 453) * sy);
      const baseBarBottom = Math.ceil((touchMode ? 348 : 461) * sy);
      const baseBarLeft = Math.floor(20 * sx);
      const baseBarRight = Math.ceil(214 * sx);
      const tracks = [
        0xffedb0, 0x8857ab, 0x563667, 0x31574a, 0xe9bdff, 0xffc64b, 0xb4594b, 0x66bdb5, 0xcc844d,
        0xf0c451, 0x456047,
      ];
      const masks = new Uint8Array(width * height);

      function color(pixel: number) {
        const offset = pixel * 4;
        return (
          ((data[offset] ?? 0) << 16) | ((data[offset + 1] ?? 0) << 8) | (data[offset + 2] ?? 0)
        );
      }

      const shapes = tracks.map(() => [] as { x: number; y: number; w: number; h: number }[]);
      for (let pixel = 0; pixel < masks.length; pixel += 1) {
        const rgb = color(pixel);
        const track = tracks.indexOf(rgb) + 1;
        const red = rgb >> 16;
        const green = (rgb >> 8) & 0xff;
        const blue = rgb & 0xff;
        // The thin charge line is antialiased when the canvas fits a phone viewport.
        const gold = red >= 180 && green >= 130 && blue <= 105 && green - blue >= 55;
        // The amber Base fill has the same hue as the charge cue.
        const baseBar =
          gold &&
          pixel >= baseBarTop * width &&
          pixel < baseBarBottom * width &&
          pixel % width >= baseBarLeft &&
          pixel % width < baseBarRight;
        masks[pixel] = track || (gold && !baseBar ? tracks.indexOf(0xffc64b) + 1 : 0);
      }
      for (let start = 0; start < masks.length; start += 1) {
        const value = masks[start] ?? 0;
        if (value === 0) continue;
        const stack = [start];
        masks[start] = 0;
        let minX = width;
        let maxX = 0;
        let minY = height;
        let maxY = 0;
        for (let cursor = 0; cursor < stack.length; cursor += 1) {
          const pixel = stack[cursor];
          if (pixel === undefined) break;
          const x = pixel % width;
          const y = Math.floor(pixel / width);
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
          for (const neighbor of [
            x > 0 ? pixel - 1 : -1,
            x < width - 1 ? pixel + 1 : -1,
            pixel - width,
            pixel + width,
          ]) {
            if (masks[neighbor] === value) {
              masks[neighbor] = 0;
              stack.push(neighbor);
            }
          }
        }
        if (stack.length < 20) continue;
        shapes[value - 1]?.push({
          x: (minX + maxX) / (2 * sx),
          y: (minY + maxY) / (2 * sy),
          w: (maxX - minX + 1) / sx,
          h: (maxY - minY + 1) / sy,
        });
      }

      // The camera follows the player horizontally on this stretch. The vertical
      // stripe separates the player's rectangle from the matching entrance border.
      function trackedPlayer() {
        // Attack and telegraph graphics can cut through the sprite while the camera is centered.
        let playerPixels = 0;
        for (let y = Math.round(259 * sy); y <= Math.round(281 * sy); y += 1) {
          for (let x = Math.round(469 * sx); x <= Math.round(491 * sx); x += 1) {
            if (color(y * width + x) === 0xffedb0) playerPixels += 1;
          }
        }
        if (playerPixels > 160 * sx * sy) return { x: 480, y: 270 };

        // Recover the center from the player's visible rows if a label splits its rectangle.
        let top = 0;
        for (let y = Math.round(245 * sy); y <= height; y += 1) {
          let filled = 0;
          for (let x = Math.round(470 * sx); x <= Math.round(490 * sx); x += 1) {
            if (color(y * width + x) === 0xffedb0) filled += 1;
          }
          if (filled >= 6 * sx) {
            top ||= y;
          } else if (top > 0) {
            const rows = y - top;
            if (rows >= 15 * sy && rows < 30 * sy) return { x: 480, y: (top + y) / (2 * sy) };
            top = 0;
          }
        }
        return undefined;
      }

      const [
        characters = [],
        standing = [],
        curled = [],
        safe = [],
        drops = [],
        arrows = [],
        rats = [],
        bats = [],
        gatekeepers = [],
        bees = [],
        pillars = [],
      ] = shapes;
      const player =
        characters.find(({ w, h }) => w > 23 && w < 30 && h > 23 && h < 30) ?? trackedPlayer();
      const onScreen = (
        { x, y }: Point,
        curled: boolean,
        healthProbeOffset = 11,
      ): MonsterOnScreen => ({
        x,
        y,
        curled,
        injured:
          color(Math.round((y - 15) * sy) * width + Math.round((x + healthProbeOffset) * sx)) ===
          0x354b39,
      });
      const beetles = [
        ...standing
          .filter(({ w, h }) => w > 10 && w <= 24 && h > 10 && h <= 20)
          .map((point) => onScreen(point, false)),
        ...curled
          .filter(({ w, h }) => w > 7 && w <= 19 && h > 5 && h <= 16)
          .map((point) => onScreen(point, true)),
      ];

      const healthY = touchMode ? 317 : 421;
      let healthBar = 0;
      for (let x = Math.round(20 * sx); x < Math.round(214 * sx); x += 1) {
        if (color(Math.round(healthY * sy) * width + x) === 0xd8574a) healthBar += 1;
      }

      return {
        player,
        healthBar,
        beetles,
        rats: rats
          .filter(({ w, h }) => w > 10 && w <= 24 && h > 10 && h <= 20)
          .map((point) => onScreen(point, false, 7)),
        bats: bats
          .filter(({ w, h }) => w > 10 && w <= 24 && h > 10 && h <= 20)
          .map((point) => onScreen(point, false)),
        gatekeepers: gatekeepers
          .filter(({ w, h }) => w > 10 && w <= 24 && h > 10 && h <= 20)
          .map((point) => onScreen(point, false)),
        bees: bees.filter(({ w, h }) => w > 14 && w <= 28 && h > 10 && h <= 20),
        pillar: pillars.find(({ w, h }) => w > 250 && h > 100),
        safe: safe.find(({ w, h }) => w > 140 && h > 30),
        drop: drops.find(({ w, h }) => w > 8 && h > 8),
        // A gold mark beyond the windup ring distinguishes the line from the ring itself.
        arrow: beetles.some(
          (beetle) =>
            beetle.curled && arrows.some(({ x, y }) => Math.hypot(x - beetle.x, y - beetle.y) > 28),
        ),
      };
    },
    `data:image/png;base64,${image.toString("base64")}`,
  );
}
