import { expect, test } from "vitest";
import armedMeleeAtlas from "../../assets/art/atlases/armed-melee.json";
import { armedMeleeFrames, armedMeleeTexture } from "./armed-melee";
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

test("持械近戰圖集提供每格腳底、頭飾及可用副手錨點", () => {
  const { frames, meta } = armedMeleeAtlas;
  const phaser = atlasJsonForPhaser(armedMeleeTexture, armedMeleeAtlas);
  const twoHandedRows = new Set(["6", "7", "8", "12", "13", "14"]);
  expect(Object.keys(frames)).toEqual(armedMeleeFrames);
  for (const [key, cel] of Object.entries(frames)) {
    const { frame, pivot, anchor } = cel;
    expect(frame.x + frame.w, key).toBeLessThanOrEqual(meta.size.w);
    expect(frame.y + frame.h, key).toBeLessThanOrEqual(meta.size.h);
    expect(pivot.x, key).toBeGreaterThan(0);
    expect(pivot.x, key).toBeLessThan(1);
    expect(pivot.y, key).toBeGreaterThan(0.95);
    expect(pivot.y, key).toBeLessThan(1);
    expect(anchor.head.x, key).toBeGreaterThanOrEqual(0);
    expect(anchor.head.x, key).toBeLessThan(frame.w);
    expect(anchor.head.y, key).toBeGreaterThanOrEqual(0);
    expect(anchor.head.y, key).toBeLessThan(frame.h);
    expect("shield" in anchor, key).toBe(!twoHandedRows.has(key.slice(0, key.indexOf("/"))));
    if ("shield" in anchor) {
      expect(anchor.shield.x, key).toBeGreaterThanOrEqual(0);
      expect(anchor.shield.x, key).toBeLessThan(frame.w);
      expect(anchor.shield.y, key).toBeGreaterThanOrEqual(0);
      expect(anchor.shield.y, key).toBeLessThan(frame.h);
      expect(typeof anchor.shieldInFront, key).toBe("boolean");
    }
  }
  expect(Object.values(phaser.frames).every((cel) => !("anchor" in cel))).toBe(true);
});
