import { expect, test } from "vitest";
import { appearanceReview, bodyAppearanceReview } from "./appearance-review";

const frames = [
  {
    key: "south/idle/0",
    frame: { x: 0, y: 0, w: 61, h: 56 },
    anchor: {
      hand: { x: 20, y: 39 },
      head: { x: 26, y: 1 },
      weaponAngle: 2,
      weaponInFront: true,
      shieldInFront: true,
    },
  },
  {
    key: "north/idle/0",
    frame: { x: 0, y: 112, w: 61, h: 56 },
    anchor: {
      hand: { x: 18, y: 35 },
      head: { x: 26, y: 1 },
      weaponAngle: 6,
      weaponInFront: false,
      shieldInFront: false,
    },
  },
  {
    key: "east/sit/0",
    frame: { x: 0, y: 56, w: 61, h: 56 },
    anchor: { head: { x: 7, y: 8 } },
  },
] as const;

function artwork(cell: number, size: number, x: number, y: number) {
  return {
    frame: { x: cell * size, y: 0, w: size, h: size },
    pivot: { x: x / size, y: y / size },
  };
}

test("審查頁把單手劍疊在站立格的手上，坐下不顯示", () => {
  const html = appearanceReview(frames, {
    id: "one-hand-sword",
    kind: "weapon",
    frames: { "2": artwork(2, 11, 5, 5), "6": artwork(6, 11, 5, 5) },
  });

  expect(html).toContain('data-frame="south/idle/0" data-weapon="2" data-weapon-in-front="true"');
  expect(html).toContain("left:15px;top:34px;width:11px;height:11px");
  expect(html).toContain("background-position:-22px 0");
  expect(html).toContain('data-frame="north/idle/0" data-weapon="6" data-weapon-in-front="false"');
  expect(html).toContain('class="overlay behind"');
  expect(html).toContain("../appearances/one-hand-sword.png");
  expect(html).toContain('data-frame="east/sit/0">');
  expect(html).toContain("坐下，不顯示武器");
});

test("審查頁讓頭飾沿用坐姿頭錨點，讓盾對到副手並依朝向疊放", () => {
  const views = {
    front: artwork(0, 12, 6, 2),
    side: artwork(1, 12, 6, 2),
    back: artwork(2, 12, 6, 2),
  };
  const cap = appearanceReview(frames, { id: "leather-cap", kind: "head", frames: views });
  expect(cap).toContain('data-frame="east/sit/0" data-head="side" data-head-in-front="true"');
  expect(cap).toContain("left:1px;top:6px;width:12px;height:12px");
  const shield = appearanceReview(frames, { id: "wooden-shield", kind: "shield", frames: views });
  expect(shield).toContain(
    'data-frame="south/idle/0" data-shield="front" data-shield-in-front="true"',
  );
  expect(shield).toContain("left:35px;top:37px;width:12px;height:12px");
  expect(shield).toContain(
    'data-frame="north/idle/0" data-shield="back" data-shield-in-front="false"',
  );
  expect(shield).toContain('data-frame="east/sit/0">');
  expect(shield).toContain("坐下，不顯示盾");
});

test("角色審查以遊戲尺寸鏡射整組圖層，坐下只保留頭飾", () => {
  const actionFrames = [...frames, { ...frames[0], key: "east/idle/0" }];
  const helm = {
    id: "iron-helm",
    kind: "head",
    frames: { front: artwork(0, 12, 6, 2), side: artwork(1, 12, 5, 2) },
  } as const;
  const sword = {
    id: "one-hand-sword",
    kind: "weapon",
    frames: { "2": artwork(2, 11, 5, 5), "6": artwork(6, 11, 5, 5) },
  } as const;
  const shield = {
    id: "iron-shield",
    kind: "shield",
    frames: { front: artwork(0, 12, 6, 2), side: artwork(1, 12, 6, 2), back: artwork(2, 12, 6, 2) },
  } as const;
  const html = bodyAppearanceReview("iron-guard-female", actionFrames, [sword, helm, shield]);

  expect(html).toContain("../atlases/iron-guard-female.png");
  expect(html).toContain("zoom: 2");
  expect(html).toContain("#zoom:checked) .cel { zoom: 4; }");
  const west = html.split('data-facing="west"')[1];
  expect(west).toContain('data-flip="true"');
  expect(west).toContain('data-layer="weapon" data-art-frame="2" data-order="1"');
  expect(west).toContain("left:35px;top:34px");
  const seat = west?.split('data-frame="east/sit/0"')[1]?.split("</figure>")[0];
  expect(seat).toContain('data-layer="head"');
  expect(seat).not.toMatch(/data-layer="(weapon|shield)"/);
  const north = html.split('data-facing="north"')[1]?.split("</figure>")[0];
  expect(north).toContain('data-layer="shield" data-art-frame="back" data-order="-2"');
});
