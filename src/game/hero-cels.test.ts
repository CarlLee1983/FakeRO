import { expect, test } from "vitest";
import { heroPaperDollLayers, installPaperDollAtlas, paperDollImage } from "./hero-cels";

test("預覽從與獵場相同的西向圖層取得圖集裁切與鏡像錨點", () => {
  installPaperDollAtlas(
    "hero",
    {
      meta: { size: { w: 56, h: 56 } },
      frames: {
        "east/idle/0": {
          frame: { x: 0, y: 0, w: 56, h: 56 },
          pivot: { x: 0.5, y: 55 / 56 },
          anchor: { head: { x: 24, y: 5 } },
        },
      },
    },
    "/hero.png",
  );
  installPaperDollAtlas(
    "leather-cap",
    {
      meta: { size: { w: 36, h: 25 } },
      frames: {
        side: {
          frame: { x: 12, y: 0, w: 12, h: 25 },
          pivot: { x: 0.25, y: 0.2 },
        },
      },
    },
    "/leather-cap.png",
  );

  const layers = heroPaperDollLayers({ head: "leather-cap" }, "west", "idle", 0);
  expect(layers.map(paperDollImage)).toEqual([
    { imageUrl: "/hero.png", atlasWidth: 56, frame: { x: 0, y: 0, w: 56, h: 56 }, x: -28, y: -55 },
    {
      imageUrl: "/leather-cap.png",
      atlasWidth: 36,
      frame: { x: 12, y: 0, w: 12, h: 25 },
      x: -5,
      y: -55,
    },
  ]);
});
