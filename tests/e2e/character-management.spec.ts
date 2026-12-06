import { expect, type Locator, type Page, test } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { straightSword } from "../../src/domain/items";
import { createCharacterSlots } from "../../src/storage/character-slots";
import { approachRats, attackNearbyRat, returnFromRats } from "./meadow-rat-playthrough";
import { starterSave } from "./saved-character";

const { appearance: _appearance, ...legacySave } = starterSave;
const oldGuard = {
  ...legacySave,
  job: "iron-guard",
  baseLevel: 16,
  jobLevel: 5,
  money: 180,
  skills: { ...legacySave.skills, basic: 9 },
  quests: {
    firstAid: { status: "in-progress", step: "defeat-grass-rats", kills: 3 },
    ironGuardTrial: { status: "completed" },
  },
  inventory: {
    ...legacySave.inventory,
    equipment: legacySave.inventory.equipment.map((item) =>
      item.id === legacySave.equipped.weapon ? { ...item, kindId: straightSword.id } : item,
    ),
  },
};

test("九欄全滿可刪除指定角色，清理中斷後可重開並重試", async ({ page }) => {
  const data = new Map<string, string>();
  const slots = createCharacterSlots(
    () => ({
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    }),
    (_key, run) => Promise.resolve(run()),
  );
  for (const { slot } of slots.list()) {
    const result = await slots.create(slot, `角色${slot}`, createCharacter());
    expect(result.status).toBe("created");
  }
  await page.addInitScript(
    (entries) => {
      if (sessionStorage.getItem("full-roster-seeded")) return;
      for (const [key, value] of entries) localStorage.setItem(key, value);
      sessionStorage.setItem("full-roster-seeded", "yes");
    },
    [...data],
  );
  await page.goto("./");

  const slot = (number: number, title: string) =>
    page.getByRole("button", { name: `第 ${number} 欄：${title}`, exact: true });
  await expect(page.getByRole("status")).toHaveText("角色欄已滿");
  await slot(6, "角色6").click();
  await page.getByRole("button", { name: "管理角色", exact: true }).click();
  await page.getByRole("button", { name: "刪除角色", exact: true }).click();
  await page.getByRole("textbox", { name: "輸入「角色6」確認" }).fill("角色6");
  await page.evaluate(() => {
    const remove = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (key) {
      if (key.startsWith("fakero:slot:6:") && key.endsWith(":fakero:save")) {
        throw new DOMException("Cannot delete save", "SecurityError");
      }
      remove.call(this, key);
    };
  });
  await page.getByRole("button", { name: "永久刪除", exact: true }).click();
  const cleanup = page.getByRole("dialog", { name: "完成刪除", exact: true });
  await expect(cleanup.getByRole("alert")).toHaveText("無法完成存檔清理。請重試。");

  await page.reload();
  await page.getByRole("button", { name: /^第 6 欄：/ }).click();
  await expect(page.getByRole("button", { name: "進入城鎮", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "完成刪除", exact: true }).click();
  await cleanup.getByRole("button", { name: "重試刪除", exact: true }).click();

  for (let number = 1; number <= 9; number += 1) {
    await expect(slot(number, number === 6 ? "空欄" : `角色${number}`)).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "建立角色", exact: true })).toBeVisible();
});

for (const mobile of [false, true]) {
  test.describe(mobile ? "手機橫向觸控" : "桌面鍵盤", () => {
    test.use({
      locale: "zh-TW",
      viewport: mobile ? { width: 844, height: 390 } : { width: 960, height: 540 },
      hasTouch: mobile,
      isMobile: mobile,
    });

    test("舊鐵衛和女型初心者各自保存，換角失敗可繼續或重試，角色可改名及刪除", async ({
      page,
      context,
    }) => {
      test.setTimeout(100_000);
      await page.addInitScript((save) => {
        if (sessionStorage.getItem("old-guard-seeded")) return;
        localStorage.setItem("fakero:save", JSON.stringify(save));
        sessionStorage.setItem("old-guard-seeded", "yes");
      }, oldGuard);
      await page.clock.install();
      await page.goto("./?e2e&seed=168");
      const activate = (control: Locator) =>
        mobile ? control.tap({ timeout: 8_000 }) : control.press("Enter", { timeout: 8_000 });
      const button = (name: string | RegExp, within: Page | Locator = page) =>
        within.getByRole("button", { name, exact: true });
      const use = (name: string | RegExp, within?: Locator) => activate(button(name, within));
      const heading = (name: string) => page.getByRole("heading", { name, exact: true });
      const dialog = (name: string) => page.getByRole("dialog", { name, exact: true });
      const oldSlot = (name = "老鐵衛") => button(`第 1 欄：${name}`);
      const newSlot = button("第 2 欄：小風");
      const leave = button("返回選角");
      const exp = page.getByRole("progressbar", { name: "Base 經驗", exact: true });
      const saveError = dialog("無法儲存進度");
      const appearance = (where: Locator, texture: string) =>
        where.locator(`[data-paper-doll-part="body"][data-paper-doll-appearance="${texture}"]`);

      await expect(heading("舊角色已找到")).toBeVisible();
      await page.getByRole("textbox", { name: "角色名字" }).fill("老鐵衛");
      await use("儲存名字");
      await expect(oldSlot()).toHaveAccessibleDescription(/鐵衛 · Base 16 · Job 5/);
      await expect(appearance(oldSlot(), "iron-guard")).toBeVisible();

      if (mobile) await use("第 2 欄：空欄");
      else await oldSlot().press("ArrowRight");
      await use("建立角色");
      await page.getByRole("textbox", { name: "角色名字" }).fill("小風");
      await use("下一步");
      const female = page.getByRole("radio", { name: "女型" });
      if (mobile) await female.tap();
      else await female.press("Space");
      await expect(female).toBeChecked();
      await use("下一步");
      await expect(heading("確認角色")).toBeVisible();
      await expect(
        appearance(page.getByRole("region", { name: "確認角色" }), "hero-female"),
      ).toBeVisible();
      await use("建立角色並進城");
      await expect(heading("風車鎮")).toBeVisible();
      // Roster previews and save notifications use real frames. Step the clock only for combat.
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));

      await page.evaluate(() => {
        const write = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (
            key.startsWith("fakero:slot:") &&
            key.endsWith(":fakero:save") &&
            sessionStorage.getItem("reject-character-save")
          ) {
            throw new DOMException("Save failed", "QuotaExceededError");
          }
          write.call(this, key, value);
        };
        sessionStorage.setItem("reject-character-save", "yes");
      });
      await use("出發前往風車草原");
      await page.clock.runFor(100);
      await expect(leave).toHaveCount(0);
      const touch = await approachRats(page, context, mobile);
      await attackNearbyRat(page, touch);
      const home = button("返回城鎮");
      await returnFromRats(page, home, touch);
      await activate(home);
      await page.clock.resume();
      await expect(exp).toHaveAttribute("value", "5");
      await activate(leave);
      await expect(saveError).toBeVisible();
      await use("繼續遊玩", saveError);
      await expect(heading("風車鎮")).toBeVisible();
      await expect(exp).toHaveAttribute("value", "5");
      await activate(leave);
      await expect(saveError).toBeVisible();
      await page.evaluate(() => sessionStorage.removeItem("reject-character-save"));
      await use("重試儲存", saveError);
      await expect(newSlot).toHaveAttribute("aria-pressed", "true");
      await expect(appearance(newSlot, "hero-female")).toBeVisible();

      if (mobile) await activate(oldSlot());
      else await newSlot.press("ArrowLeft");
      await use("管理角色");
      await use("改名", dialog("管理角色"));
      await dialog("改名").getByRole("textbox", { name: "新名字" }).fill("鐵衛阿風");
      await use("儲存新名字", dialog("改名"));
      await expect(oldSlot("鐵衛阿風")).toHaveAccessibleDescription(/鐵衛 · Base 16 · Job 5/);
      await use("進入城鎮");
      await activate(leave);

      await page.reload();
      await expect(oldSlot("鐵衛阿風")).toHaveAttribute("aria-pressed", "true");
      await expect(appearance(oldSlot("鐵衛阿風"), "iron-guard")).toBeVisible();
      await use("進入城鎮");
      await use("任務日誌");
      const journal = dialog("任務日誌");
      await expect(journal.getByRole("region", { name: "進行中" })).toContainText("3 / 5");
      await use("關閉任務日誌視窗", journal);
      await use("背包");
      const bag = dialog("背包");
      await expect(button("+0 直劍 #1 穿戴中", bag)).toBeVisible();
      await use("關閉背包視窗", bag);
      await activate(leave);

      if (mobile) await activate(newSlot);
      else await oldSlot("鐵衛阿風").press("ArrowRight");
      await expect(appearance(newSlot, "hero-female")).toBeVisible();
      await use("進入城鎮");
      await expect(exp).toHaveAttribute("value", "5");
      await activate(leave);

      await use("管理角色");
      await use("刪除角色", dialog("管理角色"));
      const remove = dialog("永久刪除角色");
      await expect(remove).toContainText("初心者 · Base 1 / Job 1");
      await expect(remove.getByRole("img", { name: "角色外觀" })).toBeVisible();
      const confirmation = remove.getByRole("textbox", { name: "輸入「小風」確認" });
      await confirmation.fill("小風 ");
      await expect(button("永久刪除", remove)).toBeDisabled();
      await use("取消", remove);
      await use("關閉", dialog("管理角色"));
      await expect(dialog("管理角色")).toBeHidden();
      await expect(newSlot).toBeVisible();
      await use("管理角色");
      await use("刪除角色", dialog("管理角色"));
      await confirmation.fill("小風");
      await use("永久刪除", remove);
      await expect(button("第 2 欄：空欄")).toBeVisible();
      await expect(oldSlot("鐵衛阿風")).toBeVisible();

      if (mobile) await use("第 2 欄：空欄");
      else await oldSlot("鐵衛阿風").press("ArrowRight");
      await use("建立角色");
      await page.getByRole("textbox", { name: "角色名字" }).fill("新風");
      await use("下一步");
      await use("下一步");
      await use("建立角色並進城");
      await expect(exp).toHaveAttribute("value", "0");
      await activate(leave);
      await page.reload();
      await expect(button("第 2 欄：新風")).toHaveAttribute("aria-pressed", "true");
      await use("進入城鎮");
      await expect(exp).toHaveAttribute("value", "0");
    });
  });
}
