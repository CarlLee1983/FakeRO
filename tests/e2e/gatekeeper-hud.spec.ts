import { expect, test } from "@playwright/test";
import sharp from "sharp";
import {
  ironShieldS1,
  leatherArmorS1,
  mineBladeS1,
  oreBeetleCard,
  redPotion,
} from "../../src/domain/items";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import { sunkenTemple, templeGatekeeper } from "../../src/domain/temple";
import { hudPixel, hudRegion } from "./hud-sampler";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { starterSave } from "./saved-character";
import {
  lockGatekeeper,
  templeTouchControls,
  walkInsideTempleHall,
  walkTempleFrom,
} from "./temple-playthrough";

const save = {
  ...starterSave,
  baseLevel: 26,
  baseExperience: 0,
  jobLevel: 4,
  jobExperience: 0,
  stats: { str: 30, agi: 5, vit: 13, int: 1, dex: 22, luk: 1 },
  money: 20,
  equipped: { ...starterSave.equipped, weapon: 1, armor: 2, shield: 3 },
  nextEquipmentId: 4,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 4 },
    cards: {},
    equipment: [
      { id: 1, kindId: mineBladeS1.id, refine: 3, sockets: [null] },
      { id: 2, kindId: leatherArmorS1.id, refine: 3, sockets: [null] },
      { id: 3, kindId: ironShieldS1.id, refine: 0, sockets: [oreBeetleCard.id] },
    ],
  },
} satisfies CharacterSaveV4;

const health = [216, 87, 74, 255];
const track = [201, 180, 138, 255];
const respawn = [79, 168, 154, 255];
for (const { name, viewport, isMobile } of [
  { name: "桌面", viewport: { width: 960, height: 540 }, isMobile: false },
  { name: "手機橫向", viewport: { width: 844, height: 390 }, isMobile: true },
] as const) {
  test.describe(name, () => {
    test.use({ viewport, isMobile, hasTouch: isMobile, locale: "zh-TW" });

    test("守門者條隨所在位置、血量和十分鐘補生進度更新", async ({ page, context }, testInfo) => {
      // 擊倒首領與確認倒數會推進多段遊戲時鐘。
      test.setTimeout(180_000);
      await pauseHuntClock(page);
      await page.addInitScript((character) => {
        localStorage.setItem("fakero:save", JSON.stringify(character));
      }, save);
      await page.goto("./?e2e&seed=7");
      await page.clock.runFor(500);
      const departure = page.getByRole("button", { name: "出發前往沉沒神殿" });
      if (isMobile) await departure.tap();
      else await departure.click();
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
      const touch = isMobile ? await templeTouchControls(page, context) : undefined;
      const walk = walkTempleFrom(page);
      if (touch) {
        await touch.move({ x: 0, y: -1, ms: 3370 });
      } else {
        await walk({ x: 800, y: 935 });
        await walk({ x: 800, y: 745 });
        await walk({ x: 800, y: 555 });
        await walk({ x: 800, y: 340 });
      }
      expect(await barPixel()).toEqual(health);
      await capture("01-full-health");
      // The live boss rises into the panel here. Read its full interior HP strip,
      // including the bottom row where the sprite can cover the fill.
      const fill = await page.screenshot({
        clip: await hudRegion(page, 404, 39, 152, 7),
        scale: "css",
      });
      const pixels = await sharp(fill).removeAlpha().raw().toBuffer();
      let obscured = 0;
      for (let offset = 0; offset < pixels.length; offset += 3) {
        if (
          pixels[offset] !== health[0] ||
          pixels[offset + 1] !== health[1] ||
          pixels[offset + 2] !== health[2]
        ) {
          obscured += 1;
        }
      }
      expect(obscured, "守門者遮住滿血條的像素數").toBe(0);
      if (touch) await touch.move({ x: 0, y: 1, ms: 450 });
      else await walk({ x: 850, y: 405 });
      expect(await barPixel()).not.toEqual(health);
      await capture("02-outside-hall");
      if (touch) {
        await touch.move({ x: 0, y: -1, ms: 800 });
        await touch.move({ x: -1, y: 0, ms: 230 });
      } else {
        await walk({ x: 800, y: 300 });
        await lockGatekeeper(page);
      }

      if (touch) {
        for (let attempt = 0; attempt < 14; attempt += 1) {
          const { player, monsters } = await readHuntProbe(page);
          const boss = monsters.find(({ kind }) => kind === templeGatekeeper.id);
          if (!boss) throw new Error("找不到守門者");
          const dx = boss.world.x - player.world.x;
          const dy = boss.world.y - player.world.y;
          if (Math.hypot(dx, dy) < 36) break;
          const x = dx < -8 ? -1 : dx > 8 ? 1 : 0;
          const y = dy < -8 ? -1 : dy > 8 ? 1 : 0;
          await touch.move({ x, y, ms: 100 });
        }
      }
      const potion = touch?.potion ?? (() => page.keyboard.press("F1"));
      const attack = touch?.attack ?? ((ms: number) => page.clock.runFor(ms));
      await attack(1200);
      expect(await barPixel(550)).toEqual(track);
      await capture("03-injured");

      let gatekeeperDefeated = false;
      for (let round = 0; round < 14; round += 1) {
        await attack(2100);
        const { healthRatio, monsters } = await readHuntProbe(page);
        gatekeeperDefeated = monsters.some(
          ({ kind, animation }) => kind === templeGatekeeper.id && animation.key === "death",
        );
        if (gatekeeperDefeated) break;
        if (healthRatio < 0.75) await potion();
      }

      // The last red pixels can end before any fixed interior sample while the boss is alive.
      expect(gatekeeperDefeated, "守門者應已死亡").toBe(true);
      await capture("04-kill");
      await potion();
      // Wait inside the hall's southern edge, far enough to allow the spawn clearance.
      if (touch) {
        const { player } = await readHuntProbe(page);
        const dy = 330 - player.world.y;
        const dx = 560 - player.world.x;
        const duration = (distance: number) =>
          Math.round((Math.abs(distance) / sunkenTemple.playerMovementSpeed) * 1000);
        // Keep the hero on the hall side of the wall during the countdown.
        if (Math.abs(dy) > 4) await touch.move({ x: 0, y: dy > 0 ? 1 : -1, ms: duration(dy) });
        if (Math.abs(dx) > 4) await touch.move({ x: dx > 0 ? 1 : -1, y: 0, ms: duration(dx) });
      } else {
        // Wait in the west wing, beyond the tide guards' pursuit range.
        const westDoor = { x: 570, y: 335 };
        await walkInsideTempleHall(page, westDoor);
        await walkTempleFrom(page, westDoor)({ x: 250, y: 335 });
      }
      await page.clock.runFor(24_000);
      expect(await barPixel(405)).toEqual(respawn);
      expect(await barPixel(520)).toEqual(track);
      await capture("05-countdown");
    });
  });
}
