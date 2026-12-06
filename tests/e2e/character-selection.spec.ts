import { expect, test } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { saveCharacter } from "../../src/domain/save-format";

const starterSave = saveCharacter(createCharacter());

test("鍵盤選欄，確認角色名字及造型後進入風車鎮", async ({ page }) => {
  await page.goto("./");

  const first = page.getByRole("button", { name: "第 1 欄：空欄" });
  await expect(first).toBeFocused();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "第 2 欄：空欄" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");

  const name = page.getByRole("textbox", { name: "角色名字" });
  await expect(name).toBeFocused();
  await name.fill("  風車01  ");
  await page.keyboard.press("Enter");
  await page.getByRole("radio", { name: "女型" }).check();
  const body = page.locator('[data-paper-doll-part="body"]');
  await expect(body).toHaveAttribute("data-paper-doll-appearance", "hero-female");
  await expect(body).toHaveAttribute("data-paper-doll-frame", "south/idle/0");
  await page.getByRole("button", { name: "側面" }).click();
  await expect(page.getByRole("button", { name: "側面" })).toHaveAttribute("aria-pressed", "true");
  await expect(body).toHaveAttribute("data-paper-doll-frame", "east/idle/0");
  await page.getByRole("button", { name: "背面" }).click();
  await expect(page.getByRole("button", { name: "背面" })).toHaveAttribute("aria-pressed", "true");
  await expect(body).toHaveAttribute("data-paper-doll-frame", "north/idle/0");
  await page.getByRole("button", { name: "下一步" }).click();

  await expect(page.getByRole("heading", { name: "確認角色" })).toBeFocused();
  await expect(page.getByText("風車01", { exact: true })).toBeVisible();
  await expect(page.getByText("女型", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "返回修改" }).click();
  await expect(page.getByRole("radio", { name: "女型" })).toBeChecked();
  await page.getByRole("button", { name: "下一步" }).click();
  await page.getByRole("button", { name: "建立角色並進城" }).click();
  await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
  await expect(page.getByText("Base 等級 1", { exact: true })).toBeVisible();

  await page.reload();
  const occupied = page.getByRole("button", { name: /第 1 欄：風車01/ });
  await expect(occupied).toBeFocused();
  await expect(occupied).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "進入城鎮" }).click();
  await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
});

test.describe("手機橫向", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test("觸控可選九欄，滿欄後仍能換到既有角色", async ({ page }) => {
    await page.addInitScript((save) => {
      if (localStorage.getItem("fakero:slot:1")) return;
      for (let slot = 1; slot <= 8; slot += 1) {
        const id = crypto.randomUUID();
        const key = `fakero:slot:${slot}`;
        localStorage.setItem(
          key,
          JSON.stringify({ status: "occupied", id, name: `Hunter${slot}` }),
        );
        localStorage.setItem(`${key}:${id}:fakero:save`, JSON.stringify(save));
      }
    }, starterSave);
    await page.goto("./");

    const slots = page.getByRole("group", { name: "角色欄" }).getByRole("button");
    await expect(slots).toHaveCount(9);
    for (const slot of await slots.all()) {
      await expect(slot).toBeInViewport();
      await slot.tap();
      await expect(slot).toHaveAttribute("aria-pressed", "true");
    }

    await page.getByRole("button", { name: "建立角色", exact: true }).tap();
    const name = page.getByRole("textbox", { name: "角色名字" });
    const next = page.getByRole("button", { name: "下一步" });
    await name.fill("1234567890123");
    await next.tap();
    await expect(page.getByRole("alert")).toHaveText("請輸入 1–12 個中文、英文字母或數字。");
    await name.fill(" hunter1 ");
    await next.tap();
    await expect(page.getByRole("alert")).toHaveText("此名字已被使用。");
    await name.fill("Hunter9");
    await next.tap();
    await next.tap();
    await page.getByRole("button", { name: "建立角色並進城" }).tap();
    const town = page.getByRole("heading", { name: "風車鎮", exact: true });
    await expect(town).toBeVisible();

    const returnToSelection = page.getByRole("button", { name: "返回選角" });
    await returnToSelection.tap();
    await expect(page.getByRole("status")).toHaveText("角色欄已滿");
    await expect(page.getByRole("button", { name: "第 9 欄：Hunter9" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const other = page.getByRole("button", { name: "第 2 欄：Hunter2" });
    await other.tap();
    await page.getByRole("button", { name: "進入城鎮" }).tap();
    await expect(town).toBeVisible();

    await page.reload();
    await expect(other).toHaveAttribute("aria-pressed", "true");
  });
});

test("取消放棄後仍可還原舊備份，略過名字的角色以冒險者登入", async ({ page }) => {
  await page.addInitScript((save) => {
    if (sessionStorage.getItem("legacy-seeded")) return;
    sessionStorage.setItem("legacy-seeded", "true");
    localStorage.setItem("fakero:save", "broken");
    localStorage.setItem("fakero:save-backup", JSON.stringify(save));
  }, starterSave);
  await page.goto("./");

  await expect(page.getByRole("heading", { name: "存檔需要復原" })).toBeVisible();
  await page.getByRole("button", { name: "開新角色" }).click();
  await expect(page.getByRole("heading", { name: "以新角色取代舊角色？" })).toBeFocused();
  await page.getByRole("button", { name: "取消" }).click();
  await page.getByRole("button", { name: "開新角色" }).click();
  await page.getByRole("button", { name: "放棄還原並開新角色" }).click();
  await expect(page.getByRole("heading", { name: "建立角色" })).toBeVisible();
  await page.getByRole("button", { name: "返回選角" }).click();
  await page.getByRole("button", { name: "從備份還原" }).click();
  await expect(page.getByRole("heading", { name: "舊角色已找到" })).toBeVisible();
  await page.getByRole("button", { name: "略過，以冒險者繼續" }).click();
  await expect(page.getByRole("button", { name: "第 1 欄：冒險者" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "進入城鎮" }).click();
  await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
});

test("另一分頁完成舊角色遷移後，選角入口會更新", async ({ page, context }) => {
  await page.addInitScript((save) => {
    localStorage.setItem("fakero:save", JSON.stringify(save));
  }, starterSave);
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "舊角色已找到" })).toBeVisible();

  const second = await context.newPage();
  await second.goto("./");
  await second.getByRole("textbox", { name: "角色名字" }).fill("IronGuard");
  await second.getByRole("button", { name: "儲存名字" }).click();

  await expect(page.getByRole("button", { name: "第 1 欄：IronGuard" })).toBeVisible();
});

for (const competingTab of [false, true]) {
  test(
    competingTab
      ? "存檔時保留另一分頁較新的上次角色"
      : "首次記錄上次角色失敗，存檔後直接重載仍會預選該角色",
    async ({ page, context }) => {
      await page.addInitScript((save) => {
        if (sessionStorage.getItem("roster-seeded")) return;
        sessionStorage.setItem("roster-seeded", "true");
        for (const slot of [1, 2]) {
          const id = crypto.randomUUID();
          const key = `fakero:slot:${slot}`;
          localStorage.setItem(
            key,
            JSON.stringify({ status: "occupied", id, name: `Hunter${slot}` }),
          );
          localStorage.setItem(`${key}:${id}:fakero:save`, JSON.stringify(save));
        }
        const setItem = Storage.prototype.setItem;
        let blockNext = true;
        Storage.prototype.setItem = function (key, value) {
          if (this === localStorage && key === "fakero:last-played" && blockNext) {
            blockNext = false;
            throw new DOMException("暫時無法寫入", "QuotaExceededError");
          }
          setItem.call(this, key, value);
        };
      }, starterSave);
      await page.goto("./");

      const second = page.getByRole("button", { name: "第 2 欄：Hunter2" });
      await second.click();
      await page.getByRole("button", { name: "進入城鎮" }).click();
      await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
      if (competingTab) {
        const other = await context.newPage();
        await other.goto("./");
        await other.getByRole("button", { name: "進入城鎮" }).click();
        await expect(other.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
      }

      await page.getByRole("button", { name: "存點 NPC" }).click();
      const savePoint = page.getByRole("dialog", { name: "存點 NPC" });
      await savePoint.getByRole("button", { name: "下一頁" }).click();
      await savePoint.getByRole("button", { name: "設定存點" }).click();
      await expect(savePoint.getByRole("status")).toHaveText("風車鎮已設為存點。");

      await page.reload();
      const expected = competingTab
        ? page.getByRole("button", { name: "第 1 欄：Hunter1" })
        : second;
      await expect(expected).toHaveAttribute("aria-pressed", "true");
    },
  );
}
