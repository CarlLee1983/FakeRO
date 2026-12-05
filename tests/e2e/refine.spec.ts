import { expect, test } from "@playwright/test";
import { mineBladeS1, oldBlade, ore, redPotion, tidePriestCard } from "../../src/domain/items";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import { starterSave } from "./saved-character";

const startingSave = {
  ...starterSave,
  baseLevel: 14,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  money: 149,
  inventory: {
    materials: { [ore.id]: 3 },
    consumables: { [redPotion.id]: 3 },
    cards: {},
    equipment: [
      { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
      { id: 2, kindId: mineBladeS1.id, refine: 0, sockets: [tidePriestCard.id] },
    ],
  },
  equipped: { ...starterSave.equipped, weapon: 2, armor: null },
  nextEquipmentId: 3,
} satisfies CharacterSaveV4;

test("鍵盤可取消或確認精煉所選礦刀［1］，升階後提示還差 1 金", async ({ page }) => {
  await page.addInitScript((stored) => {
    if (!localStorage.getItem("fakero:save")) {
      localStorage.setItem("fakero:save", stored);
    }
  }, JSON.stringify(startingSave));
  await page.goto("./");

  const open = page.getByRole("button", { name: "裝備工作桌" });
  await expect(open).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(open).toBeFocused();
  await page.keyboard.press("Enter");
  const refine = page.getByRole("button", { name: "精煉 +0 礦刀［1］ #2" });
  await refine.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "精煉 +0 礦刀［1］ #2" });
  await expect(dialog).toContainText("+0 → +1");
  await expect(dialog).toContainText("100%");
  await expect(dialog).toContainText("1 礦石");
  await expect(dialog).toContainText("50 金");
  await expect(dialog).toContainText("潮祭卡");
  await expect(dialog.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(refine).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("status")).toContainText("礦刀［1］ #2 升至 +1");
  await expect(dialog.getByRole("button", { name: "完成" })).toBeFocused();
  await page.keyboard.press("Enter");
  const refineAgain = page.getByRole("button", { name: "精煉 +1 礦刀［1］ #2" });
  await expect(refineAgain).toBeFocused();
  await expect(page.getByText("87 → 1", { exact: true })).toBeVisible();

  await page.keyboard.press("Enter");
  const second = page.getByRole("dialog", { name: "精煉 +1 礦刀［1］ #2" });
  await expect(second).toContainText("+1 → +2");
  await expect(second).toContainText("80%");
  await expect(second).toContainText("2 礦石");
  await expect(second).toContainText("100 金");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(second.getByRole("status")).toHaveText("還差 1 金。");

  await page.reload();
  const character = page.getByRole("region", { name: "角色狀態" });
  await expect(character.getByRole("definition")).toContainText(["100", "99", "2"]);
  await open.click();
  await expect(refineAgain).toBeVisible();
  await expect(page.getByRole("region", { name: "目前穿戴" })).toContainText("潮祭卡");
});
