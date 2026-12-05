import { devices, expect, test } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { saveCharacter } from "../../src/domain/save-format";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

const phone = devices["iPhone 13 landscape"];
const viewport = { width: 844, height: 390 };
test.use({
  locale: "zh-TW",
  viewport,
  isMobile: phone.isMobile,
  hasTouch: phone.hasTouch,
  deviceScaleFactor: phone.deviceScaleFactor,
});

test("手機橫向開著角色或技能視窗，仍可操作戰鬥", async ({ page, context }) => {
  await page.addInitScript(
    (save) => {
      localStorage.setItem("fakero:save", JSON.stringify(save));
    },
    saveCharacter({
      ...createCharacter(),
      jobLevel: 5,
      skills: { ...createCharacter().skills, basic: 3 },
    }),
  );
  await pauseHuntClock(page);
  await page.goto("./?e2e");
  await page.getByRole("button", { name: "出發前往風車草原" }).tap();
  await page.clock.runFor(100);

  const stick = page.getByRole("button", { name: "移動搖桿" });
  const attack = page.getByRole("button", { name: "普攻" });
  const potion = page.getByRole("button", { name: "F1 紅藥", exact: true });
  const sit = page.getByRole("button", { name: "坐下", exact: true });
  const touch = await context.newCDPSession(page);

  for (const [toggle, title] of [
    ["角色", "角色素質"],
    ["技能", "技能"],
  ]) {
    await page.getByRole("button", { name: toggle, exact: true }).tap();
    const panel = page.getByRole("dialog", { name: title, exact: true });
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    const stickBox = await stick.boundingBox();
    if (!panelBox || !stickBox) throw new Error("找不到視窗或觸控搖桿");
    expect(panelBox.y).toBe(0);
    expect(panelBox.height).toBeLessThanOrEqual(viewport.height * 0.4);

    const before = await readHuntProbe(page);
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: stickBox.x + stickBox.width * 0.82, y: stickBox.y + stickBox.height / 2 }],
    });
    try {
      await page.clock.runFor(100);
      const after = await readHuntProbe(page);
      expect(after.player.world.x).toBeGreaterThan(before.player.world.x);
      expect(after.timeMs).toBeGreaterThan(before.timeMs);
    } finally {
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }

    for (const action of [attack, potion]) {
      await sit.tap();
      await page.clock.runFor(50);
      expect((await readHuntProbe(page)).player.animation.key).toBe("sit");
      await action.tap();
      await page.clock.runFor(50);
      expect((await readHuntProbe(page)).player.animation.key).not.toBe("sit");
    }
    await expect(panel).toBeVisible();
  }
});

test("手機從頂部視窗確認素質、學技能、暫停及回城", async ({ page }) => {
  await page.addInitScript(
    (save) => {
      if (!localStorage.getItem("fakero:save")) {
        localStorage.setItem("fakero:save", JSON.stringify(save));
      }
    },
    saveCharacter({ ...createCharacter(), jobLevel: 2 }),
  );

  await page.goto("./");
  const depart = page.getByRole("button", { name: "出發前往風車草原" });
  await depart.tap();

  const role = page.getByRole("button", { name: "角色", exact: true });
  const skill = page.getByRole("button", { name: "技能", exact: true });
  const characterPanel = page.getByRole("dialog", { name: "角色素質", exact: true });
  const skillPanel = page.getByRole("dialog", { name: "技能", exact: true });
  const pauseMenu = page.getByRole("dialog", { name: "遊戲暫停" });

  await role.tap();
  await expect(role).toHaveAttribute("aria-expanded", "true");
  const pause = characterPanel.getByRole("button", { name: "暫停", exact: true });
  await expect(pause).toBeVisible();
  await expect(page.getByRole("button", { name: "暫停", exact: true })).toHaveCount(1);
  await expect(characterPanel.getByRole("button", { name: "返回城鎮", exact: true })).toBeVisible();
  await pause.tap();
  await expect(pauseMenu).toBeVisible();
  await pauseMenu.getByRole("button", { name: "繼續狩獵" }).tap();
  await expect(characterPanel).toBeVisible();

  const agi = characterPanel.getByRole("row", { name: /^AGI / });
  await agi.getByRole("button", { name: "增加 AGI" }).tap();
  await expect(agi.getByText("1 → 2", { exact: true })).toBeVisible();
  await expect(characterPanel.getByText("ASPD", { exact: true })).toBeInViewport({ ratio: 1 });
  // Exercise a wider font without depending on the CI runner's fonts.
  await page.addStyleTag({ content: ".character-derived { font-family: monospace; }" });
  await expect(characterPanel.locator("dl")).toBeInViewport({ ratio: 1 });
  await expect(characterPanel.getByText("剩餘素質點 48", { exact: true })).toBeVisible();
  await characterPanel.getByRole("button", { name: "確認加點" }).tap();
  await expect(characterPanel.getByText("剩餘素質點 46", { exact: true })).toBeVisible();

  await skill.tap();
  await expect(characterPanel).toBeHidden();
  await expect(skill).toHaveAttribute("aria-expanded", "true");
  await expect(skillPanel).toBeVisible();
  await skillPanel.getByRole("button", { name: "學習基本技能" }).tap();
  await expect(skillPanel).toContainText("基本技能 1 / 9");
  await expect(skillPanel).toContainText("剩餘技能點 0");
  await skill.tap();
  await expect(skillPanel).toBeHidden();
  await skill.tap();
  await skillPanel.getByRole("button", { name: "返回城鎮", exact: true }).tap();
  await expect(depart).toBeVisible();

  await page.reload();
  await depart.tap();
  await role.tap();
  await expect(characterPanel.getByText("剩餘素質點 46", { exact: true })).toBeVisible();
  await expect(agi.getByText("2 + 0", { exact: true })).toBeVisible();
  await skill.tap();
  await expect(skillPanel).toContainText("基本技能 1 / 9");
});
