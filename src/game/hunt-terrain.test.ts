import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { readImage, unionBounds } from "../cli/art/images";
import { huntingGrounds } from "../domain/hunting-grounds";

for (const ground of huntingGrounds) {
  test(`${ground.name}的每種障礙物素材與碰撞尺寸相同`, async () => {
    const footprints = new Set(ground.obstacles.map(({ width, height }) => `${width}x${height}`));
    for (const footprint of footprints) {
      const filename = fileURLToPath(
        new URL(`../../assets/art/terrain/${ground.id}/prop-${footprint}.png`, import.meta.url),
      );
      const prop = await readImage(filename);
      expect(`${prop.width}x${prop.height}`).toBe(footprint);
      expect(unionBounds([prop], filename)).toEqual({
        left: 0,
        top: 0,
        width: prop.width,
        height: prop.height,
      });
    }
  });
}
