import { expect, test } from "vitest";
import { oneHandSwordReview } from "./appearance-review";

const sword = {
  image: "../appearances/one-hand-sword.png",
  cell: { width: 11, height: 11 },
  grip: { x: 5, y: 5 },
};

test("審查頁把單手劍疊在站立格的手上，坐下不顯示", () => {
  const html = oneHandSwordReview(
    "hero",
    [
      {
        key: "south/idle/0",
        frame: { x: 0, y: 0, w: 61, h: 56 },
        anchor: { hand: { x: 20, y: 39 }, weaponAngle: 2, weaponInFront: true },
      },
      {
        key: "north/idle/0",
        frame: { x: 0, y: 112, w: 61, h: 56 },
        anchor: { hand: { x: 18, y: 35 }, weaponAngle: 6, weaponInFront: false },
      },
      {
        key: "east/sit/0",
        frame: { x: 0, y: 56, w: 61, h: 56 },
        anchor: { head: { x: 7, y: 8 } },
      },
    ],
    sword,
  );

  expect(html).toContain('data-frame="south/idle/0" data-weapon="2" data-weapon-in-front="true"');
  expect(html).toContain("left:15px;top:34px;width:11px;height:11px");
  expect(html).toContain("background-position:-22px 0");
  expect(html).toContain('data-frame="north/idle/0" data-weapon="6" data-weapon-in-front="false"');
  expect(html).toContain('class="weapon behind"');
  expect(html).toContain("../appearances/one-hand-sword.png");
  expect(html).toContain('data-frame="east/sit/0"');
  expect(html).not.toContain('data-frame="east/sit/0" data-weapon');
  expect(html).toContain("坐下，不顯示武器");
});
