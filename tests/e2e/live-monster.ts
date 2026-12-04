import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import sharp from "sharp";
import type { HuntSceneSnapshot } from "../../src/game/hunt-probe";

type Monster = HuntSceneSnapshot["monsters"][number];

interface Cel {
  frame: { x: number; y: number; w: number; h: number };
  pivot: { x: number; y: number };
}

async function atlasCel(monster: Monster) {
  const { kind, facing, animation } = monster;
  const row = facing === "north" ? "north" : "south";
  const state = animation.key === "move" ? "walk" : animation.key;
  const name = `${row}/${state}/${animation.frame}`;
  const atlas = new URL(`../../assets/art/atlases/${kind}.json`, import.meta.url);
  const { frames }: { frames: Record<string, Cel> } = JSON.parse(await readFile(atlas, "utf8"));
  const cel = frames[name];
  if (!cel) throw new Error(`${kind} 缺少影格 ${name}`);
  const { x, y, w, h } = cel.frame;
  const png = new URL(`./${kind}.png`, atlas);
  const rgba = await sharp(await readFile(png))
    .extract({ left: x, top: y, width: w, height: h })
    .ensureAlpha()
    .raw()
    .toBuffer();
  return { name, rgba, w, h, pivot: cel.pivot };
}

export async function expectLiveMonster(
  page: Page,
  monster: Monster,
  screenshot?: Buffer,
  minMatch = 0.4,
) {
  expect(monster.onScreen).toBe(true);
  expect(monster.flashing, "閃白時無法比對怪物原色").toBe(false);
  expect(["north", "south", "east", "west"]).toContain(monster.facing);
  const { name, rgba, w, h, pivot } = await atlasCel(monster);
  const box = await page.locator("canvas").boundingBox();
  if (!box) throw new Error("找不到遊戲畫面");
  screenshot ??= await page.screenshot({ scale: "css" });
  const { data, info } = await sharp(screenshot)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const sx = box.width / 960;
  const sy = box.height / 540;
  const x = box.x + monster.canvas.x * sx;
  const y = box.y + monster.canvas.y * sy;
  const turn = monster.facing === "east" ? 0.22 : monster.facing === "west" ? -0.22 : 0;
  const flip = monster.facing === "west" ? -1 : 1;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const samples: { x: number; y: number; rgbaOffset: number }[] = [];
  for (let row = 1; row < h - 1; row += 1) {
    for (let column = 1; column < w - 1; column += 1) {
      const rgbaOffset = (row * w + column) * 4;
      // Transparent edges and dark outlines can match nearby terrain or actors.
      if (
        rgba[rgbaOffset + 3] !== 255 ||
        rgba[rgbaOffset - 1] !== 255 ||
        rgba[rgbaOffset + 7] !== 255 ||
        rgba[rgbaOffset - w * 4 + 3] !== 255 ||
        rgba[rgbaOffset + w * 4 + 3] !== 255 ||
        (rgba[rgbaOffset] === 34 && rgba[rgbaOffset + 1] === 11 && rgba[rgbaOffset + 2] === 32)
      )
        continue;
      const u = flip * (column + 0.5 - pivot.x * w);
      const v = row + 0.5 - pivot.y * h;
      samples.push({
        x: Math.floor(x + (u * cos - v * sin) * sx),
        y: Math.floor(y + (u * sin + v * cos) * sy),
        rgbaOffset,
      });
    }
  }
  expect(samples.length, `${monster.kind} ${name} 著色的內部像素`).toBeGreaterThan(30);

  // Allow a small common offset for the renderer and CSS to round fractional coordinates.
  let best = 0;
  for (const dy of [-1, 0, 1]) {
    for (const dx of [-1, 0, 1]) {
      const matching = samples.filter(({ x, y, rgbaOffset }) => {
        const pixelX = x + dx;
        const pixelY = y + dy;
        if (pixelX < 0 || pixelX >= info.width || pixelY < 0 || pixelY >= info.height) return false;
        const offset = (pixelY * info.width + pixelX) * 3;
        return [0, 1, 2].every(
          (channel) =>
            Math.abs((data[offset + channel] ?? -255) - (rgba[rgbaOffset + channel] ?? 0)) <= 16,
        );
      }).length;
      best = Math.max(best, matching / samples.length);
    }
  }
  // Fractional landscape scaling can mix neighboring atlas colors in the screenshot.
  expect(
    best,
    `${monster.kind} #${monster.id} ${monster.facing} ${name} 目標色塊符合比例`,
  ).toBeGreaterThan(minMatch);
}
