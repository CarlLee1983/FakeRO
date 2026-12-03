import { expect, type Page, type TestInfo, test } from "@playwright/test";
import { templeGatekeeper, templePriest, tideGuard } from "../../src/domain/temple";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { expectLiveMonster } from "./live-monster";
import { expectMonsterPoses } from "./monster-poses";
import { seedTempleWandering, templeTouchControls, walkTempleFrom } from "./temple-playthrough";

const templeMonsters = [tideGuard, templePriest, templeGatekeeper];

async function captureMonster(page: Page, info: TestInfo, kind: string) {
  const { monsters, player } = await readHuntProbe(page);
  const candidates = monsters.filter((monster) => monster.kind === kind);
  const subject = candidates.find(
    (monster) =>
      monster.onScreen &&
      monster.canvas.x > 80 &&
      monster.canvas.x < 880 &&
      monster.canvas.y > 115 &&
      monster.canvas.y < 430,
  );
  if (!subject) {
    throw new Error(
      `找不到可比對的 ${kind}：${JSON.stringify({ player: player.world, candidates })}`,
    );
  }
  await expectLiveMonster(page, subject);
  await page.screenshot({ path: info.outputPath(`${kind}.png`), scale: "css" });
}

for (const { name, viewport, hasTouch } of [
  { name: "桌面", viewport: { width: 960, height: 540 }, hasTouch: false },
  { name: "橫向觸控", viewport: { width: 844, height: 390 }, hasTouch: true },
]) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch, isMobile: hasTouch });

    for (const monster of templeMonsters) {
      test(`${monster.name}在四向移動並呈現待機、移動、出手與死亡姿勢`, async ({ page }) => {
        await expectMonsterPoses(page, monster.id, hasTouch);
      });
    }

    test("神殿載入潮衛、祭司與守門者圖集，並在正常狩獵路線可見", async ({
      page,
      context,
    }, info) => {
      const loadedAtlases = new Set<string>();
      page.on("response", (response) => {
        const match = new URL(response.url()).pathname.match(/\/art\/atlases\/([^/]+\.png)$/);
        if (match?.[1] && response.ok()) loadedAtlases.add(match[1]);
      });
      await pauseHuntClock(page);
      await seedTempleWandering(page);
      await page.goto("./?e2e");
      await page.clock.runFor(500);
      const depart = page.getByRole("button", { name: "出發前往沉沒神殿" });
      if (hasTouch) await depart.tap();
      else await depart.click();
      await page.clock.runFor(100);

      expect([...loadedAtlases]).toEqual(
        expect.arrayContaining(templeMonsters.map(({ id }) => `${id}.png`)),
      );
      await captureMonster(page, info, tideGuard.id);
      if (hasTouch) {
        const touch = await templeTouchControls(page, context);
        await touch.move({ x: -1, y: 0, ms: 2000 });
        await captureMonster(page, info, templePriest.id);
        await touch.move({ x: 1, y: 0, ms: 2000 });
        await touch.move({ x: 0, y: -1, ms: 3760 });
      } else {
        const walk = walkTempleFrom(page);
        await walk({ x: 365, y: 1080 });
        await captureMonster(page, info, templePriest.id);
        await walk({ x: 800, y: 1080 });
        // Navigate via x=650 (east of the x=[512,608] pillars, west of guard zones
        // at x=[720,880]; dx≈70 >> halfWidth+pad 36.5) so clicks never land on a guard.
        // The left partition wall (x=[112,700]) blocks at y=[360,400]: stop just south
        // at y=401, then cut east through the gap (x=[700,900]) to reach the hall.
        await walk({ x: 650, y: 1080 });
        await walk({ x: 650, y: 710 });
        await walk({ x: 650, y: 440 });
        await walk({ x: 650, y: 401 });
        await walk({ x: 800, y: 270 });
      }
      await captureMonster(page, info, templeGatekeeper.id);
    });
  });
}
