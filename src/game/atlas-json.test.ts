import { expect, test } from "vitest";
import { atlasJsonForPhaser } from "./atlas-json";

test("hero JSON given to Phaser keeps the foot pivot and omits paper-doll markers", () => {
  const data = {
    frames: {
      "south/idle/0": {
        pivot: { x: 0.5, y: 0.98 },
        anchor: { hand: { x: 13, y: 41 } },
      },
    },
  };

  expect(atlasJsonForPhaser("hero", data).frames["south/idle/0"]).toEqual({
    pivot: { x: 0.5, y: 0.98 },
  });
  expect(data.frames["south/idle/0"]?.anchor).toEqual({ hand: { x: 13, y: 41 } });
});

test("other atlases keep a Texture Packer anchor", () => {
  const data = { frames: { a: { anchor: { x: 0.5, y: 1 } } } };

  expect(atlasJsonForPhaser("grass-rat", data)).toBe(data);
});
