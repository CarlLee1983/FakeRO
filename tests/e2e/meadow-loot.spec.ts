import { expect, test } from "@playwright/test";
import { grassRatCard, mineBlade, redPotion } from "../../src/domain/items";
import type { CharacterSaveV2 } from "../../src/domain/save-format";
import { keyboardMove, pauseHuntClock } from "./hunt-clock";

const save = {
  schemaVersion: 2,
  baseLevel: 2,
  baseExperience: 0,
  jobLevel: 2,
  jobExperience: 0,
  money: 9,
  equipped: { weapon: 2, armor: null },
  nextEquipmentId: 4,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 3 },
    cards: { [grassRatCard.id]: 2 },
    equipment: [
      { id: 2, kindId: mineBlade.id, refine: 2, sockets: [grassRatCard.id] },
      { id: 3, kindId: mineBlade.id, refine: 0, sockets: [null] },
    ],
  },
} satisfies CharacterSaveV2;

test("狩獵拾取短刀後死亡回城，重開保留兩把礦刀並接續發號", async ({ page }) => {
  test.setTimeout(90_000);
  await pauseHuntClock(page);
  // Reproduce drops without installing a production test hook.
  await page.addInitScript(() => {
    let seed = 1;
    Math.random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return ((seed >>> 0) / 2 ** 32) * 0.08;
    };
  });
  await page.goto("./");
  await page.evaluate((data) => localStorage.setItem("fakero:save", data), JSON.stringify(save));
  await page.reload();

  const meadow = page.getByRole("region", { name: "風車草原" });
  const pickup = page.getByRole("status");
  const move = keyboardMove(page, (ms) => page.clock.runFor(ms));

  async function huntBee() {
    await page.clock.runFor(100);
    await meadow.getByRole("button", { name: "出發前往風車草原" }).click();
    await page.clock.runFor(100);
    await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();
    await move({ x: 0, y: 1, ms: 1450 });
    await move({ x: 1, y: 0, ms: 3910 });
    await page.clock.runFor(1800);
    await page.keyboard.press("q");
    await page.clock.runFor(33);
    await move({ x: 1, y: 0, ms: 210 });
    await expect(pickup).toHaveText("拾取稀有物品 短刀");
  }

  await expect(meadow.getByText("鼠尾、草鼠卡、蜂針、短刀")).toBeVisible();
  await huntBee();
  // The second bee remains alive. Leave it in range until combat returns the character to town.
  await move({ x: 1, y: 0, ms: 1450 });
  await move({ x: 0, y: -1, ms: 1850 });
  await page.clock.runFor(43_000);
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  await page.reload();

  async function expectBag(blades: string[]) {
    await page.getByRole("button", { name: "裝備工作桌" }).click();
    const worn = page.getByRole("region", { name: "+2 礦刀 #2" });
    await expect(worn.getByText("草鼠卡")).toBeVisible();
    await page.getByRole("button", { name: "+0 礦刀 #3", exact: true }).click();
    const spare = page.getByRole("region", { name: "+0 礦刀 #3" });
    await expect(spare.getByText("空洞")).toBeVisible();
    await page.getByRole("button", { name: "背包", exact: true }).click();
    await expect(page.getByRole("list", { name: "裝備" }).getByRole("listitem")).toHaveText([
      "+2 礦刀 #2 穿戴中",
      "+0 礦刀 #3",
      ...blades,
    ]);
  }

  await expectBag(["+0 短刀 #4"]);
  await page.getByRole("button", { name: "返回風車鎮" }).click();
  await huntBee();
  await page.reload();
  await expectBag(["+0 短刀 #4", "+0 短刀 #5"]);
});
