import { expect, test } from "@playwright/test";
import { oldBlade, redPotion } from "../../src/domain/items";
import type { CharacterSaveV2 } from "../../src/domain/save-format";
import { keyboardMove, pauseHuntClock } from "./hunt-clock";

const save = {
  schemaVersion: 2,
  baseLevel: 3,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  money: 0,
  equipped: { weapon: 1, armor: null },
  nextEquipmentId: 2,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 3 },
    cards: {},
    equipment: [{ id: 1, kindId: oldBlade.id, refine: 0, sockets: [] }],
  },
} satisfies CharacterSaveV2;

for (const route of [
  { name: "左", direction: -1 },
  { name: "右", direction: 1 },
] as const) {
  test(`由礦柱${route.name}側通道深入，舊刀三擊拾取皮甲，再走回城鎮`, async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 800 });
    await pauseHuntClock(page);
    await page.addInitScript((character) => {
      if (!localStorage.getItem("fakero:save")) {
        localStorage.setItem("fakero:save", JSON.stringify(character));
      }
      let seed = 1;
      Math.random = () => {
        seed = Math.imul(seed, 1664525) + 1013904223;
        return ((seed >>> 0) / 2 ** 32) * 0.1;
      };
    }, save);
    await page.goto("./");
    await page.clock.runFor(500);

    const mine = page.getByRole("region", { name: "廢棄礦坑" });
    await expect(mine.getByText("礦甲蟲、穴蝠")).toBeVisible();
    await expect(mine.getByText(/礦石.*皮甲/)).toBeVisible();
    await mine.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
    await page.clock.runFor(100);
    const move = keyboardMove(page, (ms) => page.clock.runFor(ms));
    const reverse = route.direction === 1 ? -1 : 1;
    const returnButton = page.getByRole("button", { name: "返回城鎮" });
    await expect(returnButton).toBeVisible();

    await move({ x: route.direction, y: 0, ms: 860 });
    await move({ x: 0, y: -1, ms: 3200 });
    await expect(returnButton).toBeHidden();
    await move({ x: route.direction, y: 0, ms: 430 });
    await page.clock.runFor(1400);

    const notice = page.getByRole("status");
    for (let attack = 0; attack < 3; attack += 1) {
      await page.keyboard.press("Space");
      await page.clock.runFor(570);
      if (attack < 2) await expect(notice).not.toHaveText("拾取稀有物品 皮甲");
    }
    await expect(notice).toHaveText("拾取稀有物品 皮甲");

    await move({ x: reverse, y: 0, ms: 430 });
    await move({ x: 0, y: 1, ms: 3200 });
    await move({ x: reverse, y: 0, ms: 860 });
    await expect(returnButton).toBeVisible();
    await returnButton.click();
    await page.reload();
    await page.getByRole("button", { name: "裝備工作桌" }).click();
    await page.getByRole("button", { name: "+0 皮甲 #2", exact: true }).click();
    const armor = page.getByRole("region", { name: "+0 皮甲 #2" });
    const candidate = armor.getByRole("region", { name: "換穿後" });
    await expect(candidate.getByText("空洞")).toBeVisible();
    await expect(candidate.getByText("+3", { exact: true })).toBeVisible();
    await expect(armor.getByText("2 → 5")).toBeVisible();
  });
}
