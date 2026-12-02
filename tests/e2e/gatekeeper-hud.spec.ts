import { expect, test } from "@playwright/test";
import {
  grassRatCard,
  leatherArmor,
  mineBlade,
  oreBeetleCard,
  redPotion,
} from "../../src/domain/items";
import type { CharacterSaveV2 } from "../../src/domain/save-format";
import { hudPixel } from "./hud-sampler";
import { keyboardMove, pauseHuntClock } from "./hunt-clock";

const save = {
  schemaVersion: 2,
  baseLevel: 5,
  baseExperience: 0,
  jobLevel: 4,
  jobExperience: 0,
  money: 20,
  equipped: { weapon: 1, armor: 2 },
  nextEquipmentId: 3,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 4 },
    cards: {},
    equipment: [
      { id: 1, kindId: mineBlade.id, refine: 3, sockets: [grassRatCard.id] },
      { id: 2, kindId: leatherArmor.id, refine: 3, sockets: [oreBeetleCard.id] },
    ],
  },
} satisfies CharacterSaveV2;

const health = [224, 90, 78, 255];
const track = [66, 81, 74, 255];
const respawn = [155, 216, 203, 255];
for (const { name, viewport, isMobile } of [
  { name: "桌面", viewport: { width: 960, height: 540 }, isMobile: false },
  { name: "手機橫向", viewport: { width: 844, height: 390 }, isMobile: true },
] as const) {
  test.describe(name, () => {
    test.use({ viewport, isMobile, hasTouch: isMobile });

    test("守門者條隨所在位置、血量和補生進度更新", async ({ page }, testInfo) => {
      // Playwright renders the whole 60-second countdown, including under parallel CI load.
      test.setTimeout(180_000);
      await pauseHuntClock(page);
      await page.addInitScript((character) => {
        localStorage.setItem("fakero:save", JSON.stringify(character));
      }, save);
      await page.goto("./");
      await page.clock.runFor(500);
      await page.getByRole("button", { name: "出發前往沉沒神殿" }).click();
      await page.clock.runFor(100);

      const capture = (state: string) =>
        page.screenshot({ path: testInfo.outputPath(`${state}.png`), scale: "css" });
      // Read the center of the rendered fill in logical canvas coordinates.
      const barPixel = (x = 480) => hudPixel(page, x, 42);
      expect(await barPixel()).not.toEqual(health);
      if (isMobile) {
        await expect(page.getByRole("button", { name: "移動搖桿" })).toBeVisible();
        await expect(page.getByRole("button", { name: "普攻" })).toBeVisible();
      }
      const move = keyboardMove(page, (ms) => page.clock.runFor(ms));
      await move({ x: 0, y: -1, ms: 3370 });
      expect(await barPixel()).toEqual(health);
      await capture("01-beam");
      await move({ x: 0, y: 1, ms: 450 });
      expect(await barPixel()).not.toEqual(health);
      await capture("02-outside-hall");
      await move({ x: 0, y: -1, ms: 800 });
      await move({ x: -1, y: 0, ms: 230 });

      await page.keyboard.down("Space");
      try {
        await page.clock.runFor(450);
        await capture("03-sweep");
        await page.keyboard.press("q");
        await page.clock.runFor(100);
        expect(await barPixel(550)).toEqual(track);

        for (let potion = 0; potion < 4; potion += 1) {
          await page.clock.runFor(2100);
          if ((await barPixel(404))[0] === track[0]) break;
          await page.keyboard.press("e");
          await page.keyboard.press("q");
        }
      } finally {
        await page.keyboard.up("Space");
      }

      expect(await barPixel(404)).toEqual(track);
      await capture("04-kill");
      // Wait inside the hall's southern edge, far enough to allow the spawn clearance.
      await move({ x: 1, y: 1, ms: 660 });
      await page.clock.runFor(28_000);
      expect(await barPixel(440)).toEqual(respawn);
      expect(await barPixel(520)).toEqual(track);
      await capture("05-countdown");
      // Find the first rendered full health bar while the respawn notice is still visible.
      await page.clock.runFor(29_600);
      for (let frames = 0; frames < 12 && (await barPixel())[0] !== health[0]; frames += 1) {
        await page.clock.runFor(200);
      }
      expect(await barPixel()).toEqual(health);
      await capture("06-respawn");
    });
  });
}
