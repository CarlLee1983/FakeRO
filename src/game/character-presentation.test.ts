import { expect, test } from "vitest";
import { refineCharacterCel } from "../../assets/art/character-pixels.mjs";

test("角色圖格的近色明暗在 2× 像素間漸變", () => {
  const rgba = new Uint8ClampedArray([100, 60, 30, 255, 132, 92, 62, 255]);
  const refined = refineCharacterCel(rgba, 2, 1);
  const row = [100, 60, 30, 255, 108, 68, 38, 255, 124, 84, 54, 255, 132, 92, 62, 255];
  expect([...refined]).toEqual([...row, ...row]);
});

test("角色圖格保留輪廓對比與透明處，不把隱藏色混進邊緣", () => {
  const outline = refineCharacterCel(
    new Uint8ClampedArray([0, 0, 0, 255, 240, 240, 240, 255]),
    2,
    1,
  );
  expect(outline.subarray(4, 12)).toEqual(
    new Uint8ClampedArray([22, 22, 22, 255, 218, 218, 218, 255]),
  );

  const edge = refineCharacterCel(new Uint8ClampedArray([192, 96, 48, 255, 0, 0, 255, 0]), 2, 1);
  expect(edge.subarray(4, 12)).toEqual(new Uint8ClampedArray([192, 96, 48, 204, 192, 96, 48, 51]));
  expect(edge.subarray(12, 16)).toEqual(new Uint8ClampedArray(4));
});
