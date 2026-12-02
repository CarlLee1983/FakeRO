import { expect, test } from "vitest";
import { describeShopOutcome } from "./shop";

test("批量買紅藥超出上限時顯示最多可買瓶數，即使目前一瓶也買不起", () => {
  const outcome = { type: "potion-capacity", maximum: 0 } as const;
  expect(describeShopOutcome(outcome, "", 2)).toBe("紅藥數量會超出上限，最多可買 0 瓶。");
});

test("嘗試買一瓶紅藥卻沒有空間時顯示原本的上限提示", () => {
  const outcome = { type: "potion-capacity", maximum: 0 } as const;
  expect(describeShopOutcome(outcome, "", 1)).toBe("紅藥數量已達上限。");
});
