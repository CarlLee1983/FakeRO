import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { readImage } from "../cli/art/images";
import type { Rectangle } from "../domain/hunting-ground";
import { abandonedMine } from "../domain/mine";
import { huntCameraBounds } from "./hunt-camera";
import { sceneryByField } from "./scenery-data";
import { buildScenery, type SceneryFragment } from "./scenery-layout";

const data = sceneryByField[abandonedMine.id];
if (!data) throw new Error("廢棄礦坑缺少佈景");
const fragments = buildScenery(abandonedMine, data);
const walkable = { x: 0, y: 0, ...abandonedMine.world };

function overlaps(a: Rectangle, b: Rectangle) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function loadArt({ materialKey }: Pick<SceneryFragment, "materialKey">) {
  return readImage(
    fileURLToPath(new URL(`../../assets/art/terrain/${materialKey}.png`, import.meta.url)),
  );
}

test("廢棄礦坑的岩壁覆蓋外圍四側，支架留在可走範圍外", () => {
  const { x, y, width } = huntCameraBounds(abandonedMine.world);
  const strips = fragments.filter(({ materialKey }) => materialKey.includes("/border-"));
  for (const border of [
    { x, y, width, height: -y },
    { x, y: 0, width: -x, height: walkable.height },
    { x: walkable.width, y: 0, width: -x, height: walkable.height },
    { x, y: walkable.height, width, height: -y },
  ]) {
    expect(
      strips.some(
        (strip) =>
          strip.layer === "flat" &&
          strip.x <= border.x &&
          strip.y <= border.y &&
          strip.x + strip.width >= border.x + border.width &&
          strip.y + strip.height >= border.y + border.height,
      ),
    ).toBe(true);
  }
  const portals = fragments.filter(({ materialKey }) => materialKey.endsWith("/decoration-portal"));
  expect(portals).toHaveLength(8);
  for (const portal of portals) {
    expect(portal).toMatchObject({ layer: "upright", sortY: portal.y + portal.height });
    expect(overlaps(portal, walkable)).toBe(false);
  }
});

test("礦坑散佈可重現，矮裝飾物在礦道、入口與障礙物腳底之外", () => {
  expect(buildScenery(abandonedMine, data)).toEqual(fragments);
  const scatter = fragments.filter(({ materialKey }) =>
    materialKey.includes("/decoration-scatter-"),
  );
  expect(new Set(scatter.map(({ materialKey }) => materialKey))).toEqual(
    new Set([
      "abandoned-mine/decoration-scatter-gravel",
      "abandoned-mine/decoration-scatter-timber",
      "abandoned-mine/decoration-scatter-shale",
    ]),
  );
  const route = [
    { x: 744, y: 790, width: 112, height: 390 }, // Southern approach
    { x: 525, y: 645, width: 70, height: 55 }, // West branch
    { x: 1200, y: 473, width: 65, height: 75 }, // East branch
  ];
  for (const piece of scatter) {
    expect(piece).toMatchObject({ layer: "flat", sortY: Number.NEGATIVE_INFINITY });
    expect(piece.x).toBeGreaterThanOrEqual(0);
    expect(piece.y).toBeGreaterThanOrEqual(0);
    expect(piece.x + piece.width).toBeLessThanOrEqual(walkable.width);
    expect(piece.y + piece.height).toBeLessThanOrEqual(walkable.height);
    for (const area of [abandonedMine.entrance, ...abandonedMine.obstacles, ...route]) {
      expect(overlaps(piece, area), `散佈 ${piece.x},${piece.y}`).toBe(false);
    }
  }
});

test("可走範圍內的三張礦柱素材以既有碰撞矩形下緣為腳底", async () => {
  const props = fragments.filter((piece) => piece.layer === "upright" && overlaps(piece, walkable));
  expect(props).toEqual([
    {
      materialKey: "abandoned-mine/prop-112x112",
      x: 424,
      y: 474,
      width: 112,
      height: 112,
      layer: "upright",
      sortY: 586,
    },
    {
      materialKey: "abandoned-mine/prop-112x112",
      x: 1064,
      y: 474,
      width: 112,
      height: 112,
      layer: "upright",
      sortY: 586,
    },
    {
      materialKey: "abandoned-mine/prop-224x320",
      x: 688,
      y: 400,
      width: 224,
      height: 320,
      layer: "upright",
      sortY: 720,
    },
  ]);
  for (const prop of props) {
    const texture = await loadArt(prop);
    expect(texture.width).toBe(prop.width);
    expect(texture.height).toBeGreaterThan(prop.height);
    expect(
      Array.from(
        { length: texture.width },
        (_, x) => texture.data[((texture.height - 1) * texture.width + x) * 4 + 3],
      ),
    ).toContain(255);
  }
});

test("礦坑地坪在入口和南側坑道沒有斷開", async () => {
  const floor = fragments.find(({ materialKey }) => materialKey.endsWith("/overlay-floor"));
  if (!floor) throw new Error("廢棄礦坑缺少地坪");
  expect(floor).toMatchObject({ layer: "flat", sortY: Number.NEGATIVE_INFINITY });
  const art = await loadArt(floor);
  expect(art).toMatchObject({ width: floor.width, height: floor.height });
  const alpha = (x: number, y: number) =>
    art.data[((y - floor.y) * art.width + x - floor.x) * 4 + 3];
  for (let y = 1000; y < 1360; y++) {
    expect(alpha(800, y), `南側通道 y=${y}`).toBe(255);
  }
  expect(alpha(550, 1240)).toBe(0);
  expect(alpha(1050, 1240)).toBe(0);
});
