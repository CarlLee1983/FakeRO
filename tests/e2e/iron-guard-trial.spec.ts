import { expect } from "@playwright/test";
import { ironGuardTrialGround } from "../../src/domain/iron-guard-trial";
import { test } from "./gameplay-test";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import {
  enterIronGuardTrial,
  finishIronGuardTrial,
  instructorDialogue,
} from "./iron-guard-playthrough";
import { installCharacterSave, starterSave } from "./saved-character";

test.use({ locale: "zh-TW", viewport: { width: 960, height: 540 } });

const qualifiedSave = { ...starterSave, jobLevel: 10, skills: { ...starterSave.skills, basic: 9 } };
const wellEquippedNovice = {
  ...qualifiedSave,
  baseLevel: 12,
  baseExperience: 17,
  money: 80,
  stats: { ...qualifiedSave.stats, str: 13, vit: 12, dex: 12 },
};

test("初心者達到 Job 10 且學滿基本技能後才可向教官接受試煉", async ({ page }) => {
  await installCharacterSave(page, {
    ...starterSave,
    jobLevel: 10,
    skills: { ...starterSave.skills, basic: 8 },
  });
  await page.goto("./");
  const instructor = await instructorDialogue(page);
  await expect(instructor).toContainText("初心者需要達到 Job 10，並將基本技能學到 9 級");
  await expect(instructor.getByRole("button", { name: "接受試煉" })).toHaveCount(0);
  await instructor.getByRole("button", { name: "離開" }).click();

  await page.getByRole("button", { name: "技能", exact: true }).click();
  const skills = page.getByRole("dialog", { name: "技能" });
  await skills.getByRole("button", { name: "學習" }).click();
  await skills.getByRole("button", { name: "關閉技能視窗" }).click();

  await instructorDialogue(page);
  await instructor.getByRole("button", { name: "接受試煉" }).click();
  await expect(instructor.getByRole("status")).toContainText("已接受鐵衛試煉");
  await instructor.getByRole("button", { name: "離開" }).click();
  await page.getByRole("button", { name: "任務日誌" }).click();
  const activeTrial = page
    .getByRole("region", { name: "進行中" })
    .getByText("鐵衛試煉", { exact: true });
  await expect(activeTrial).toBeVisible();
  await page.getByRole("button", { name: "放棄試煉" }).click();
  await expect(activeTrial).toHaveCount(0);
  await page.getByRole("button", { name: "關閉任務日誌視窗" }).click();
  await instructorDialogue(page);
  await expect(instructor.getByRole("button", { name: "接受試煉" })).toBeVisible();
});

test("離場、重整與五分鐘逾時後回城，每次都能免費重試", async ({ page }) => {
  await pauseHuntClock(page);
  await installCharacterSave(page, qualifiedSave);
  await page.goto("./?e2e&seed=168");

  await enterIronGuardTrial(page);
  await page.clock.runFor(1100);
  await expect(page.getByRole("timer")).toHaveText("剩餘 4:59");
  await page.getByRole("button", { name: "離開試煉" }).click();
  await expect(
    page.getByRole("status").getByText("你已離開鐵衛試煉。可向教官免費重試。"),
  ).toBeVisible();

  await enterIronGuardTrial(page);
  await page.reload();
  await expect(
    page.getByRole("status").getByText("重新載入後，尚未完成的鐵衛試煉可向教官免費重試。"),
  ).toBeVisible();

  await enterIronGuardTrial(page);
  await page.getByRole("button", { name: "暫停" }).click();
  await page.clock.fastForward(299_000);
  await expect(page.getByRole("timer", { includeHidden: true })).toHaveText("剩餘 0:01");
  await page.clock.runFor(900);
  await expect(
    page.getByRole("status").getByText("鐵衛試煉時間到了。可向教官免費重試。"),
  ).toBeVisible();

  await enterIronGuardTrial(page);
});

test("試煉中倒下須按回到存點才復活，之後可免費重試", async ({ page }) => {
  test.setTimeout(60_000);
  await pauseHuntClock(page);
  await installCharacterSave(page, {
    ...qualifiedSave,
    equipped: { ...qualifiedSave.equipped, weapon: null, armor: null },
  });
  await page.goto("./?e2e&seed=168");
  await enterIronGuardTrial(page);
  const bee = (await readHuntProbe(page)).monsters.find(({ kind }) => kind === "thorn-bee");
  if (!bee) throw new Error("找不到第一段的刺蜂");
  await clickCanvas(page, bee.canvas);
  // 刺蜂受到攻擊才會追擊。空手打中一次後移開，讓刺蜂還手。
  await page.clock.runFor(600);
  let provoked = false;
  for (let elapsed = 600; elapsed < 5000; elapsed += 160) {
    await page.clock.runFor(160);
    const { player, monsters } = await readHuntProbe(page);
    if (monsters.some(({ id, injured }) => id === bee.id && injured)) {
      await clickWorldPoint(page, ironGuardTrialGround, player.world, {
        x: player.world.x,
        y: Math.min(player.world.y + 80, 365),
      });
      provoked = true;
      break;
    }
  }
  expect(provoked, "先空手打傷刺蜂，讓牠反擊").toBe(true);
  const downed = page.getByRole("dialog", { name: "角色已倒下" });
  const revival = downed.getByRole("button", { name: "回到存點" });
  const instructor = page.getByRole("button", { name: "鐵衛教官" });
  for (let elapsed = 0; elapsed < 32_000 && !(await downed.isVisible()); elapsed += 2000) {
    await page.clock.runFor(2000);
  }
  await expect(downed).toHaveAccessibleDescription(
    "鐵衛試煉已因倒下而結束。回到存點後，可向教官免費重試。",
  );
  await expect(instructor).toHaveCount(0);
  await page.reload();
  await expect(downed).toHaveAccessibleDescription(
    "鐵衛試煉已因倒下而結束。回到存點後，可向教官免費重試。",
  );
  await expect(instructor).toHaveCount(0);
  await revival.click();
  await expect(
    page.getByRole("status").getByText("你在鐵衛試煉中倒下了。可向教官免費重試。"),
  ).toBeVisible();
  await enterIronGuardTrial(page);
});

test("兩段路障清完後走到終點才轉職，重整後仍有鐵衛與一把直劍", async ({ page, context }) => {
  test.setTimeout(60_000);
  await pauseHuntClock(page);
  await installCharacterSave(page, wellEquippedNovice);
  await page.goto("./?e2e&seed=168");
  await enterIronGuardTrial(page);
  await expect(page.getByRole("status").getByText("第 1 段 · 剩餘 3 隻怪物")).toBeVisible();
  await clickWorldPoint(page, ironGuardTrialGround, ironGuardTrialGround.arrival, {
    x: 460,
    y: 192,
  });
  await page.clock.runFor(2600);
  expect((await readHuntProbe(page)).player.world.x).toBeLessThan(350);
  await finishIronGuardTrial(page, context, false);

  await page.reload();
  await expect(page.getByText("Base 等級 12", { exact: true })).toBeVisible();
  await expect(page.getByText("Job 等級 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Base 經驗" })).toHaveAttribute("value", "17");
  await expect(page.getByRole("progressbar", { name: "Job 經驗" })).toHaveAttribute("value", "0");
  await page.getByRole("button", { name: "角色", exact: true }).click();
  const character = page.getByRole("dialog", { name: "角色素質" });
  await expect(character.getByText("鐵衛 Job 1", { exact: true })).toBeVisible();
  await character.getByRole("button", { name: "關閉角色視窗" }).click();
  const instructor = await instructorDialogue(page);
  await expect(instructor).toContainText("你已通過鐵衛試煉");
  await expect(instructor.getByRole("button", { name: "進入試煉" })).toHaveCount(0);
  await instructor.getByRole("button", { name: "離開" }).click();
  await page.getByRole("button", { name: "任務日誌" }).click();
  await expect(page.getByRole("region", { name: "已完成" }).getByText("鐵衛試煉")).toBeVisible();
  await page.getByRole("button", { name: "關閉任務日誌視窗" }).click();
  await page.getByRole("button", { name: "裝備工作桌" }).click();
  await expect(
    page.getByRole("region", { name: "裝備清單" }).getByRole("button", { name: /^\+0 直劍 #\d+$/ }),
  ).toHaveCount(1);
});

test.describe("手機橫向", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  test("搖桿在兩道關閉的路障前都受阻，清怪後才能通過", async ({ page, context }) => {
    test.setTimeout(60_000);
    await pauseHuntClock(page);
    await installCharacterSave(page, wellEquippedNovice);
    await page.goto("./?e2e&seed=168");
    await enterIronGuardTrial(page, true);
    await finishIronGuardTrial(page, context, true, { verifyClosedGates: true });
  });
});
