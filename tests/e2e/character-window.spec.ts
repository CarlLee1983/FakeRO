import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { saveCharacter } from "../../src/domain/save-format";
import { clickCanvas } from "./hunt-canvas";
import { moveBesideRat, pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

test.use({ viewport: { width: 960, height: 540 } });

test("桌機預覽與取消加點，確認才扣點並留下首次加點紀錄", async ({ page, isMobile }) => {
  test.skip(isMobile, "手機版面由另一張 ticket 驗收");
  await pauseHuntClock(page);
  await page.goto("./?playtest");
  const openPanel = page.getByRole("button", { name: "角色", exact: true });
  await expect(openPanel).toBeVisible();

  const panel = page.getByRole("dialog", { name: "角色素質" });
  const plus = panel.getByRole("button", { name: "增加 STR", exact: true });
  const confirm = panel.getByRole("button", { name: "確認加點" });
  await page.keyboard.press("Alt+KeyA");
  await expect(panel).toBeVisible();
  await plus.click();
  await expect(panel.getByText("剩餘素質點 48")).toBeVisible();
  await expect(panel.getByText("1 → 2", { exact: true })).toBeVisible();
  await expect(panel.getByText("35 → 36", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "取消預覽" }).click();
  await expect(panel.getByText("35 → 36", { exact: true })).toHaveCount(0);
  await expect(confirm).toBeDisabled();
  await page.keyboard.press("Alt+KeyA");
  await expect(panel).toBeHidden();
  await openPanel.click();

  for (let index = 0; index < 19; index += 1) await plus.click();
  await expect(plus).toBeDisabled();
  await expect(panel.getByText("剩餘素質點 48")).toBeVisible();
  await expect(panel.getByText("預覽花費 47 點")).toBeVisible();
  await page.clock.runFor(1250);
  await confirm.click();
  await expect(panel.getByText("剩餘素質點 1", { exact: true })).toBeVisible();

  await page.reload();
  await expect(openPanel).toBeVisible();
  await page.keyboard.press("Alt+KeyA");
  await expect(panel.getByText("剩餘素質點 1", { exact: true })).toBeVisible();
  await expect(panel.getByText("20 + 0", { exact: true })).toBeVisible();
  await expect(plus).toBeDisabled();
  await page.keyboard.press("Alt+KeyA");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "匯出試玩紀錄" }).click(),
  ]);
  expect(JSON.parse(await readFile(await download.path(), "utf8")).firsts.firstStatAllocation).toBe(
    1250,
  );
});

test("獵場可開關角色視窗，開著時草鼠仍移動和出手", async ({ page, isMobile }) => {
  test.skip(isMobile, "手機版面由另一張 ticket 驗收");
  await pauseHuntClock(page);
  // Bare hands leave the rat alive long enough to retaliate.
  const save = saveCharacter(createCharacter());
  await page.addInitScript(
    (stored) => {
      if (!localStorage.getItem("fakero:save")) {
        localStorage.setItem("fakero:save", JSON.stringify(stored));
      }
    },
    { ...save, equipped: { ...save.equipped, weapon: null } },
  );
  await page.goto("./?e2e&seed=1");
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  const rat = await moveBesideRat(page);
  const before = await readHuntProbe(page);
  await page.keyboard.press("Alt+KeyA");
  const panel = page.getByRole("dialog", { name: "角色素質" });
  await expect(panel).toBeVisible();
  await clickCanvas(page, rat);
  // A hit, Miss, or Lucky on the player proves the monster completed an attack.
  const ratAttacked = (frame: typeof before) =>
    frame.damageNumbers.some(
      ({ target, appearedAtMs }) => target === "player" && appearedAtMs > before.timeMs,
    );
  let after = before;
  for (let step = 0; step < 40 && !ratAttacked(after); step += 1) {
    await page.clock.runFor(100);
    after = await readHuntProbe(page);
  }
  expect(ratAttacked(after)).toBe(true);
  expect(after.monsters.map(({ world }) => world)).not.toEqual(
    before.monsters.map(({ world }) => world),
  );
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "增加 AGI", exact: true }).click();
  await panel.getByRole("button", { name: "確認加點" }).click();
  await expect(panel.getByText("剩餘素質點 46", { exact: true })).toBeVisible();
  await page.keyboard.press("Alt+KeyA");
  await expect(panel).toBeHidden();

  await page.reload();
  await page.getByRole("button", { name: "角色", exact: true }).click();
  await expect(panel.getByText("剩餘素質點 46", { exact: true })).toBeVisible();
  await expect(
    panel.getByRole("row", { name: /^AGI / }).getByText("2 + 0", { exact: true }),
  ).toBeVisible();
});

test("Base 1 花完 48 點時仍能查看角色素質", async ({ page, isMobile }) => {
  test.skip(isMobile, "手機版面由另一張 ticket 驗收");
  const character = createCharacter();
  const save = saveCharacter({ ...character, stats: { ...character.stats, str: 19, agi: 3 } });
  await page.addInitScript((save) => {
    localStorage.setItem("fakero:save", JSON.stringify(save));
  }, save);
  await page.goto("./");
  await page.getByRole("button", { name: "角色", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "角色素質" });
  await expect(panel.getByText("剩餘素質點 0", { exact: true })).toBeVisible();
  const plusButtons = panel.getByRole("button", { name: /^增加 / });
  await expect(plusButtons).toHaveCount(6);
  for (const plus of await plusButtons.all()) await expect(plus).toBeDisabled();
  await expect(panel.getByRole("button", { name: "確認加點" })).toBeDisabled();
});
