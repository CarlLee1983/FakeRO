import { expect, type Locator, type Page } from "@playwright/test";
import { experienceRequired } from "../../src/domain/character";
import { noviceJobCurve, windmillTownId } from "../../src/domain/character-progression";
import { ratTail, straightSword } from "../../src/domain/items";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import { sunkenTemple } from "../../src/domain/temple";
import { test } from "./gameplay-test";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { enterIronGuardTrial, finishIronGuardTrial } from "./iron-guard-playthrough";
import {
  approachRats,
  attackNearbyRat,
  moveBetweenWestRatPacks,
  nearbyRats,
  returnFromRats,
} from "./meadow-rat-playthrough";
import { installCharacterSave, starterSave } from "./saved-character";
import { templeTouchControls } from "./temple-playthrough";

const readSavedCharacter = (page: Page): Promise<CharacterSaveV4> =>
  page.evaluate(() => JSON.parse(window.gameplayStorage.getItem("fakero:save") ?? "null"));

for (const mobile of [false, true]) {
  test.describe(mobile ? "M7 手機橫向" : "M7 桌機", () => {
    test.use({
      locale: "zh-TW",
      viewport: mobile ? { width: 844, height: 390 } : { width: 960, height: 540 },
      hasTouch: mobile,
      isMobile: mobile,
    });
    test("急救、試煉重試、轉職後出獵與復活共用同一個角色", async ({ page, context }, info) => {
      // The full playthrough renders over two minutes of game time on headless CI.
      test.setTimeout(480_000);
      const fixture = {
        ...starterSave,
        baseLevel: 7,
        jobLevel: 9,
        jobExperience: experienceRequired(noviceJobCurve, 9) - 1,
        stats: { ...starterSave.stats, str: 12, agi: 12, dex: 9 },
        skills: { ...starterSave.skills, basic: 8 },
      };
      const seed = 168;
      await installCharacterSave(page, fixture);
      await pauseHuntClock(page);
      await page.goto(`./?e2e&seed=${seed}`);
      const started = await page.evaluate(() => Date.now());
      const milestones: {
        milestone: string;
        elapsedGameMs: number;
        details?: Record<string, number>;
      }[] = [];
      const record = async (milestone: string, details?: Record<string, number>) => {
        const elapsedGameMs = (await page.evaluate(() => Date.now())) - started;
        milestones.push({ milestone, elapsedGameMs, details });
        await info.attach(milestone, {
          body: JSON.stringify({ elapsedGameMs, details }),
          contentType: "application/json",
        });
      };
      const button = (name: string | RegExp) =>
        page.getByRole("button", { name, exact: typeof name === "string" });
      const act = (item: Locator) => (mobile ? item.tap() : item.click());
      const press = (name: string | RegExp) => act(button(name));
      const flipHotbar = () => (mobile ? press("切換快捷列頁面") : page.keyboard.press("F12"));
      const configureSkill = async (name: string, slot: number) => {
        const source = button(`配置${name}`);
        const destination = button(`F${slot} 空格`);
        if (mobile) {
          await source.tap();
          await destination.tap();
        } else {
          await source.dragTo(destination);
        }
        await expect(button(`F${slot} ${name}`)).toBeVisible();
      };
      const talk = async (npc: string) => {
        await press(npc);
        await press("下一頁");
      };
      let pickedUpRatTail = false;
      const pickUpRatTail = async () => {
        if (pickedUpRatTail) return;
        const initial = await readHuntProbe(page);
        if (initial.drops.length === 0) return;

        // Let the scene advance without pickup input before measuring the action.
        await page.clock.runFor(120);
        const before = await readHuntProbe(page);
        expect(before.drops).toHaveLength(initial.drops.length);
        const distance = ({ x, y }: { x: number; y: number }) =>
          Math.hypot(x - before.player.canvas.x, y - before.player.canvas.y);
        const [nearest] = [...before.drops].sort((a, b) => distance(a) - distance(b));
        if (!nearest || nearest.rare || distance(nearest) > 96) return;

        if (mobile) await press("拾取");
        else await clickCanvas(page, nearest);
        await page.clock.runFor(450);
        pickedUpRatTail = (await readHuntProbe(page)).drops.length < before.drops.length;
      };
      let ratTouch: Awaited<ReturnType<typeof approachRats>>;
      const huntRats = async (count: number, afterKill?: (kill: number) => Promise<void>) => {
        await press("出發前往風車草原");
        await page.clock.runFor(120);
        ratTouch = await approachRats(page, context, mobile, ratTouch);
        for (let kill = 0; kill < count; kill++) {
          await attackNearbyRat(page, ratTouch);
          await afterKill?.(kill);
        }
        const home = button("返回城鎮");
        await returnFromRats(page, home, ratTouch);
        await act(home);
      };
      const huntWestRatPacks = async (collect: boolean) => {
        await press("出發前往風車草原");
        await page.clock.runFor(120);
        ratTouch = await approachRats(page, context, mobile, ratTouch);
        for (let kill = 0; kill < 2; kill += 1) {
          await attackNearbyRat(page, ratTouch);
          if (collect) await pickUpRatTail();
        }

        await moveBetweenWestRatPacks(page, { x: 420, y: 252 }, ratTouch);
        // A desktop click along the approach can lock and defeat a rat on the path.
        while ((await nearbyRats(page, "northwest")).rats.length > 0) {
          await attackNearbyRat(page, ratTouch, false, "northwest");
          if (collect) await pickUpRatTail();
        }
        await moveBetweenWestRatPacks(page, { x: 288, y: 560 }, ratTouch);
        await press("返回城鎮");
      };
      await test.step("接急救、達到 Job 10、完成急救與設定存點", async () => {
        await talk("醫護");
        await press("接受任務");
        await press("離開");
        await huntRats(2, async (kill) => {
          if (kill !== 0) return;
          expect((await readSavedCharacter(page)).jobLevel).toBe(10);
          await record("Job 10");
        });
        await huntRats(2);
        await huntRats(1);
        await talk("醫護");
        await press("繳交紅藥");
        await expect(page.getByRole("dialog", { name: "醫護" })).toContainText("習得急救");
        await press("離開");
        await record("習得急救");
        await talk("存點 NPC");
        await press("設定存點");
        await expect(page.getByRole("dialog", { name: "存點 NPC" })).toContainText(
          "風車鎮已設為存點",
        );
        await press("離開");
        await press("技能");
        await press("學習基本技能");
        await press("關閉技能視窗");
      });
      await test.step("試煉重整、免費重試、過關轉職", async () => {
        await enterIronGuardTrial(page, mobile);
        await record("首次進入試煉");
        await page.reload();
        await page.clock.runFor(120);
        await expect(
          page.getByRole("status").filter({ hasText: /重新載入後.*免費重試/ }),
        ).toBeVisible();
        await record("重整中斷首次試煉");
        await enterIronGuardTrial(page, mobile);
        await record("重試入場");
        await finishIronGuardTrial(page, context, mobile);
        await record("通關轉職");
      });
      await test.step("穿戴直劍、明確拾取，在草原練到鐵衛 Job 5", async () => {
        await press("背包");
        await act(
          page.getByRole("list", { name: "裝備" }).getByRole("button", { name: /^\+0 直劍/ }),
        );
        await press(/^穿戴 \+0 直劍/);
        await press("關閉背包視窗");
        const tailsBefore = (await readSavedCharacter(page)).inventory.materials[ratTail.id] ?? 0;
        await huntWestRatPacks(true);
        expect(pickedUpRatTail, "拾取操作必須讓地面掉落消失").toBe(true);
        const tailsAfter = (await readSavedCharacter(page)).inventory.materials[ratTail.id] ?? 0;
        expect(tailsAfter).toBeGreaterThan(tailsBefore);
        await record("回城確認主動拾取入袋");

        let { jobLevel, jobExperience } = await readSavedCharacter(page);
        // 每趟巡狩走草原西側，以實際存下的 Job 進度判斷何時停止。
        for (let outing = 0; outing < 11 && (jobLevel < 5 || jobExperience === 0); outing += 1) {
          await huntWestRatPacks(false);
          ({ jobLevel, jobExperience } = await readSavedCharacter(page));
        }
        expect(jobLevel).toBe(5);
        expect(jobExperience).toBeGreaterThan(0);
        await record("鐵衛 Job 5", { jobExperience });
      });
      await test.step("學鐵壁、配置兩頁快捷列並施放", async () => {
        await press("技能");
        for (let level = 0; level < 3; level += 1) await press(/學習.*守勢訓練/);
        await press(/學習.*鐵壁/);
        await expect(page.getByRole("dialog", { name: "技能" })).toContainText("鐵壁 1 / 10");
        await press("關閉技能視窗");
        await press("出發前往風車草原");
        await page.clock.runFor(120);
        await press("技能");
        await configureSkill("急救", 2);
        await flipHotbar();
        await configureSkill("鐵壁", 3);
        await press("關閉技能視窗");

        const sp = async () => Number((await readHuntProbe(page)).spLabel.match(/SP (\d+) /)?.[1]);
        const before = await sp();
        if (mobile) await press("F3 鐵壁");
        else await page.keyboard.press("F3");
        await page.clock.runFor(32);
        await expect(page.getByRole("status").filter({ hasText: /施放 鐵壁/ })).toBeVisible();
        const spentSp = before - (await sp());
        expect(spentSp).toBe(6);
        await record("首次施放鐵壁", { spentSp });
        await press("返回城鎮");
      });

      await test.step("首次有效施放急救、倒下並返回存點", async () => {
        const before = await readSavedCharacter(page);
        await press("出發前往沉沒神殿");
        await page.clock.runFor(120);
        if (mobile) {
          const touch = await templeTouchControls(page, context);
          await touch.move({ x: 0, y: -1, ms: 850 });
        } else {
          await clickWorldPoint(page, sunkenTemple, sunkenTemple.arrival, { x: 825, y: 900 });
          await page.clock.runFor(900);
        }
        // 潮衛會主動追擊。停留在牠們附近，不出手。
        let frame = await readHuntProbe(page);
        for (let elapsed = 0; elapsed < 12_000 && frame.healthRatio > 0.8; elapsed += 330) {
          await page.clock.runFor(330);
          frame = await readHuntProbe(page);
        }
        expect(frame.healthRatio, JSON.stringify(frame.player.world)).toBeLessThanOrEqual(0.8);
        expect(frame.healthRatio).toBeGreaterThan(0);
        await flipHotbar();
        if (mobile) await press("F2 急救");
        else await page.keyboard.press("F2");
        await page.clock.runFor(32);
        await expect(page.getByRole("status").filter({ hasText: /急救回復 10 HP/ })).toBeVisible();
        await record("有效施放急救", { recoveredHp: 10 });
        await flipHotbar();

        const revive = button("回到存點");
        for (let elapsed = 0; elapsed < 40_000 && !(await revive.isVisible()); elapsed += 1000) {
          await page.clock.runFor(1000);
        }
        const after = await readSavedCharacter(page);
        expect(after.downed?.experienceLoss.base).toBeGreaterThan(0);
        expect(after.downed?.experienceLoss.job).toBeGreaterThan(0);
        await expect(page.getByRole("dialog", { name: "角色已倒下" })).toContainText(
          `損失 Base ${before.baseExperience - after.baseExperience}、Job ${before.jobExperience - after.jobExperience} 經驗`,
        );
        await record("倒下", {
          baseExperienceLoss: before.baseExperience - after.baseExperience,
          jobExperienceLoss: before.jobExperience - after.jobExperience,
        });
        await act(revive);
        await record("回到存點復活");
      });
      await page.reload();
      await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
      await press("角色");
      await expect(page.getByRole("dialog", { name: "角色" })).toContainText("鐵衛");
      const finalSave = await readSavedCharacter(page);
      expect(finalSave).toMatchObject({
        job: "iron-guard",
        savePoint: windmillTownId,
        skills: { basic: 9, firstAid: true, ironGuard: { "guard-training": 3, "iron-wall": 1 } },
        quests: { firstAid: { status: "completed" }, ironGuardTrial: { status: "completed" } },
      });
      expect(finalSave.downed).toBeUndefined();
      expect(
        finalSave.inventory.equipment.find(({ id }) => id === finalSave.equipped.weapon)?.kindId,
      ).toBe(straightSword.id);
      await press("關閉角色視窗");
      await press("背包");
      const equipped = page.getByRole("group", { name: "目前穿戴", exact: true });
      await expect(equipped.getByRole("button", { name: /^武器 · \+0 直劍 #\d+$/ })).toBeVisible();
      await press("關閉背包視窗");
      await press("出發前往風車草原");
      await page.clock.runFor(120);
      await expect(button("F3 鐵壁")).toBeVisible();
      await flipHotbar();
      await expect(button("F1 紅藥")).toBeVisible();
      await expect(button("F2 急救")).toBeVisible();
      await record("重整驗證");
      await info.attach("M7 縮短流程里程碑", {
        body: JSON.stringify(
          {
            seed,
            device: mobile ? "手機橫向" : "桌機",
            startingState: {
              baseLevel: fixture.baseLevel,
              jobLevel: fixture.jobLevel,
              jobExperience: fixture.jobExperience,
              stats: fixture.stats,
              basicSkillLevel: fixture.skills.basic,
            },
            milestones,
          },
          null,
          2,
        ),
        contentType: "application/json",
      });
    });
  });
}
