import { expect, type Locator, test } from "@playwright/test";
import { experienceRequired } from "../../src/domain/character";
import { noviceJobCurve } from "../../src/domain/character-progression";
import { abandonedMine } from "../../src/domain/mine";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock, returnFromMeadowRats, visibleProbe, walkHomeUntil } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { enterIronGuardTrial, finishIronGuardTrial } from "./iron-guard-playthrough";
import { approachRats, attackNearbyRat } from "./meadow-rat-playthrough";
import { installCharacterSave, starterSave } from "./saved-character";
import { templeTouchControls } from "./temple-playthrough";

for (const mobile of [false, true]) {
  test.describe(mobile ? "M7 手機橫向" : "M7 桌機", () => {
    test.use({
      locale: "zh-TW",
      viewport: mobile ? { width: 844, height: 390 } : { width: 960, height: 540 },
      hasTouch: mobile,
      isMobile: mobile,
    });
    test("急救、試煉重試、轉職後出獵與復活共用同一個角色", async ({ page, context }) => {
      test.setTimeout(180_000);
      await installCharacterSave(page, {
        ...starterSave,
        baseLevel: 7,
        jobLevel: 9,
        jobExperience: experienceRequired(noviceJobCurve, 9) - 1,
        skills: { ...starterSave.skills, basic: 8 },
      });
      await pauseHuntClock(page);
      await page.goto("./?e2e&seed=168");
      const button = (name: string | RegExp) =>
        page.getByRole("button", { name, exact: typeof name === "string" });
      const act = (item: Locator) => (mobile ? item.tap() : item.click());
      const press = (name: string | RegExp) => act(button(name));
      const talk = async (npc: string) => {
        await press(npc);
        await press("下一頁");
      };
      const huntRats = async (count: number, collect: boolean) => {
        await press("出發前往風車草原");
        await page.clock.runFor(120);
        const touch = await approachRats(page, context, mobile);
        let picked = false;
        for (let kill = 0; kill < count; kill++) {
          await attackNearbyRat(page, touch);
          const frame = await readHuntProbe(page);
          const drop = frame.drops[0];
          if (collect && drop) {
            if (mobile) await press("拾取");
            else await clickCanvas(page, drop);
            await page.clock.runFor(800);
            picked ||= (await readHuntProbe(page)).drops.length < frame.drops.length;
          }
        }
        const home = button("返回城鎮");
        if (touch) await walkHomeUntil(touch.move, visibleProbe(home));
        else await returnFromMeadowRats(page);
        await act(home);
        return picked;
      };
      await talk("醫護");
      await press("接受任務");
      await press("離開");
      await huntRats(2, false);
      await huntRats(2, false);
      await huntRats(1, false);
      await talk("醫護");
      await press("繳交紅藥");
      await expect(page.getByRole("dialog", { name: "醫護" })).toContainText("習得急救");
      await press("離開");
      await talk("存點 NPC");
      await press("設定存點");
      await press("離開");
      await press("技能");
      await press("學習基本技能");
      await press("關閉技能視窗");
      await enterIronGuardTrial(page, mobile);
      await page.reload();
      await page.clock.runFor(120);
      await enterIronGuardTrial(page, mobile);
      await finishIronGuardTrial(page, context, mobile);
      await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
      await press("背包");
      await act(
        page.getByRole("list", { name: "裝備" }).getByRole("button", { name: /^\+0 直劍/ }),
      );
      await press(/^穿戴 \+0 直劍/);
      await press("關閉背包視窗");
      const firstPickup = await huntRats(2, true);
      const nextPickup = await huntRats(2, true);
      expect(firstPickup || nextPickup).toBe(true);
      await press("技能");
      await press(/學習.*武裝訓練/);
      await press("關閉技能視窗");

      await press("出發前往廢棄礦坑");
      await page.clock.runFor(120);
      if (mobile) {
        const touch = await templeTouchControls(page, context);
        await touch.move({ x: 0, y: -1, ms: 1000 });
      } else {
        await clickWorldPoint(page, abandonedMine, abandonedMine.arrival, { x: 800, y: 945 });
        await page.clock.runFor(1000);
      }
      // Mine beetles pursue the character outside the safe zone. Stay in their range.
      const before = await readHuntProbe(page);
      const beetle = before.monsters.find((m) => m.kind === "mine-beetle" && m.onScreen);
      expect(beetle).toBeDefined();
      if (beetle && !mobile) await clickCanvas(page, beetle.canvas);
      const revive = button("回到存點");
      for (let frame = 0; frame < 100 && (await readHuntProbe(page)).healthRatio > 0.85; frame++)
        await page.clock.runFor(180);
      await press("技能");
      await press("施放急救");
      await expect(page.getByRole("status").filter({ hasText: /急救回復/ })).toBeVisible();
      await press("關閉技能視窗");
      for (let second = 0; second < 150 && !(await revive.isVisible()); second++)
        await page.clock.runFor(1000);
      await expect(revive).toBeVisible();
      await act(revive);
      await page.reload();
      await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
      await press("角色");
      await expect(page.getByRole("dialog", { name: "角色" })).toContainText("鐵衛");
    });
  });
}
