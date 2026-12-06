import { expect } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { saveCharacter } from "../../src/domain/save-format";
import { test } from "./gameplay-test";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { installCharacterSave } from "./saved-character";

test.use({ locale: "zh-TW", viewport: { width: 960, height: 540 } });

test("桌機在城鎮與獵場切換視窗，基本技能到 3 級才可坐下", async ({ page, isMobile }) => {
  test.skip(isMobile, "手機視窗由另一張 ticket 驗收");
  await pauseHuntClock(page);
  await installCharacterSave(page, saveCharacter({ ...createCharacter(), jobLevel: 4 }));
  await page.goto("./?e2e");
  const skillButton = page.getByRole("button", { name: "技能", exact: true });
  const skillPanel = page.getByRole("dialog", { name: "技能" });
  const characterPanel = page.getByRole("dialog", { name: "角色素質" });
  await expect(skillButton).toBeVisible();
  await page.keyboard.press("Alt+KeyS");
  await expect(skillPanel).toContainText("剩餘技能點 3");
  await page.keyboard.press("Alt+KeyA");
  await expect(skillPanel).toBeHidden();
  await expect(characterPanel).toBeVisible();
  await skillButton.click();
  await expect(characterPanel).toBeHidden();
  await expect(skillPanel).toBeVisible();
  await page.keyboard.press("Alt+KeyS");
  await expect(skillPanel).toBeHidden();

  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  await page.keyboard.press("Insert");
  await page.clock.runFor(50);
  expect((await readHuntProbe(page)).player.animation.key).toBe("idle");

  await page.keyboard.press("Alt+KeyS");
  const learn = skillPanel.getByRole("button", { name: "學習基本技能" });
  await learn.click();
  await learn.click();
  await expect(skillPanel).toContainText("基本技能 2 / 9");
  await page.keyboard.press("Insert");
  await page.clock.runFor(50);
  expect((await readHuntProbe(page)).player.animation.key).toBe("idle");

  await learn.click();
  await expect(skillPanel).toContainText("基本技能 3 / 9");
  await expect(skillPanel).toContainText("剩餘技能點 0");
  await expect(learn).toBeDisabled();
  await page.keyboard.press("Alt+KeyS");
  await page.keyboard.press("Insert");
  await page.clock.runFor(50);
  expect((await readHuntProbe(page)).player.animation.key).toBe("sit");

  await page.reload();
  await expect(skillButton).toBeVisible();
  await skillButton.click();
  await expect(skillPanel).toContainText("基本技能 3 / 9");
});

test("基本技能 9 級顯示技能已達轉職所需等級", async ({ page, isMobile }) => {
  test.skip(isMobile, "桌面技能視窗");
  await installCharacterSave(
    page,
    saveCharacter({
      ...createCharacter(),
      jobLevel: 10,
      skills: { ...createCharacter().skills, basic: 9 },
    }),
  );
  await page.goto("./");
  await page.getByRole("button", { name: "技能", exact: true }).click();
  const skills = page.getByRole("dialog", { name: "技能" });
  await expect(skills).toContainText("基本技能已達轉職所需等級");
  await expect(skills.getByRole("button", { name: "學習基本技能" })).toBeDisabled();
});
