import { expect, type Page, type TestInfo } from "@playwright/test";
import { createCharacter, withCharacterStats } from "../../src/domain/character";
import { saveCharacter } from "../../src/domain/save-format";
import { templeGatekeeper, templePriest, tideGuard } from "../../src/domain/temple";
import { test } from "./gameplay-test";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { expectLiveMonster } from "./live-monster";
import { expectMonsterPoses } from "./monster-poses";
import { installCharacterSave } from "./saved-character";
import { templeTouchControls, walkTempleFrom } from "./temple-playthrough";

const templeMonsters = [tideGuard, templePriest, templeGatekeeper];

async function captureMonster(page: Page, info: TestInfo, kind: string) {
  const { monsters, player } = await readHuntProbe(page);
  const candidates = monsters.filter((monster) => monster.kind === kind);
  const subject = candidates.find(
    (monster) =>
      monster.onScreen &&
      monster.canvas.x > 80 &&
      monster.canvas.x < 880 &&
      monster.canvas.y > 95 &&
      monster.canvas.y < 430,
  );
  if (!subject) {
    throw new Error(
      `找不到可比對的 ${kind}：${JSON.stringify({ player: player.world, candidates })}`,
    );
  }
  const screenshot = await page.screenshot({ path: info.outputPath(`${kind}.png`), scale: "css" });
  await expectLiveMonster(page, subject, screenshot);
}

for (const { name, viewport, hasTouch } of [
  { name: "桌面", viewport: { width: 960, height: 540 }, hasTouch: false },
  { name: "橫向觸控", viewport: { width: 844, height: 390 }, hasTouch: true },
]) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch, isMobile: hasTouch, locale: "zh-TW" });

    for (const monster of templeMonsters) {
      test(`${monster.name}在四向移動並呈現待機、移動、出手與死亡姿勢`, async ({ page }) => {
        await expectMonsterPoses(page, monster.id, hasTouch);
      });
    }

    test("神殿載入潮衛、祭司與守門者圖集，並在正常狩獵路線可見", async ({
      page,
      context,
    }, info) => {
      test.setTimeout(60_000);
      const loadedAtlases = new Set<string>();
      page.on("response", (response) => {
        const match = new URL(response.url()).pathname.match(/\/art\/atlases\/([^/]+\.png)$/);
        if (match?.[1] && response.ok()) loadedAtlases.add(match[1]);
      });
      if (hasTouch) {
        await page.addInitScript(() => {
          const query = window.matchMedia.bind(window);
          window.matchMedia = (media) => {
            const result = query(media);
            if (media === "(pointer: coarse)") {
              Object.defineProperty(result, "matches", { value: true });
            }
            return result;
          };
        });
      }
      await pauseHuntClock(page);
      const novice = createCharacter();
      const save = saveCharacter(
        withCharacterStats({
          ...novice,
          baseLevel: 25,
          stats: { ...novice.stats, vit: 26 },
        }),
      );
      await installCharacterSave(page, save);
      await page.goto("./?e2e&seed=7");
      await page.clock.runFor(500);
      const depart = page.getByRole("button", { name: "出發前往沉沒神殿" });
      if (hasTouch) await depart.tap();
      else await depart.click();
      await page.clock.runFor(100);

      expect([...loadedAtlases]).toEqual(
        expect.arrayContaining(templeMonsters.map(({ id }) => `${id}.png`)),
      );
      if (hasTouch) {
        const touch = await templeTouchControls(page, context);
        // Stop near the desktop waypoint, before the guards close in.
        await touch.move({ x: 0, y: -1, ms: 680 });
        await captureMonster(page, info, tideGuard.id);
        await touch.move({ x: -1, y: 0, ms: 2000 });
        await captureMonster(page, info, templePriest.id);
      } else {
        const walk = walkTempleFrom(page);
        await walk({ x: 800, y: 940 });
        await captureMonster(page, info, tideGuard.id);
        await walk({ x: 365, y: 880 });
        await captureMonster(page, info, templePriest.id);
        await walk({ x: 800, y: 1080 });
      }
      const walkToGatekeeper = walkTempleFrom(page, (await readHuntProbe(page)).player.world);
      await walkToGatekeeper({ x: 650, y: 1080 });
      await walkToGatekeeper({ x: 650, y: 710 });
      await walkToGatekeeper({ x: 650, y: 440 });
      await walkToGatekeeper({ x: 650, y: 401 });
      await walkToGatekeeper({ x: 800, y: 270 });
      // Move farther through the doorway so the boss sprite is below its HUD health bar.
      const walkInsideHall = walkTempleFrom(page, (await readHuntProbe(page)).player.world);
      await walkInsideHall({ x: 800, y: 310 });
      await captureMonster(page, info, templeGatekeeper.id);
    });
  });
}
