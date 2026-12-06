import { expect } from "@playwright/test";
import { abandonedMine, mineBeetle } from "../../src/domain/mine";
import { test } from "./gameplay-test";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { initialMineSave, openMineFixture } from "./mine-playthrough";
import { installCharacterSave, starterSave } from "./saved-character";

test.use({ viewport: { width: 960, height: 540 }, locale: "zh-TW" });

test("商店購買皮帽，進獵場穿戴後重整仍保留", async ({ page }) => {
  await pauseHuntClock(page);
  await installCharacterSave(page, { ...starterSave, money: 180 });
  await page.goto("./?e2e&seed=168");
  const button = (name: string) => page.getByRole("button", { name, exact: true });

  await button("裝備工作桌").click();
  const bench = page.getByRole("region", { name: "裝備工作桌" });
  const gear = bench.getByRole("region", { name: "裝備清單" });
  await expect(gear.getByRole("button", { name: "+0 舊刀 #1 穿戴中" })).toBeVisible();
  await expect(gear.getByRole("button", { name: "+0 麻衣 #2 穿戴中" })).toBeVisible();

  await bench.getByRole("button", { name: "商店", exact: true }).click();
  const shop = bench.getByRole("region", { name: "商店", exact: true });
  await expect(shop.getByRole("button", { name: "買礦刀", exact: true })).toBeVisible();
  await expect(shop.getByRole("button", { name: "買礦刀［1］", exact: true })).toHaveCount(0);

  for (const name of ["買皮帽", "買直劍"]) {
    await shop.getByRole("button", { name, exact: true }).click();
    const purchase = page.getByRole("dialog", { name });
    await purchase.getByRole("button", { name: "確認", exact: true }).click();
    await expect(purchase.getByRole("status")).toContainText("已買");
    await purchase.getByRole("button", { name: "完成", exact: true }).click();
  }
  await expect(shop.getByRole("definition")).toContainText(["0", "3"]);

  await bench.getByRole("button", { name: "商店", exact: true }).click();
  await gear.getByRole("button", { name: "+0 直劍 #4", exact: true }).click();
  const selection = bench.getByRole("region", { name: "+0 直劍 #4", exact: true });
  const restricted = selection.getByRole("button", { name: "穿戴 +0 直劍 #4", exact: true });
  await expect(restricted).toBeDisabled();
  await expect(restricted).toHaveAccessibleDescription("需要 Base 2。");
  await expect(selection.getByRole("region", { name: "換穿後", exact: true })).toHaveCount(0);
  await expect(selection.getByText("總攻擊", { exact: true })).toHaveCount(0);

  await button("返回風車鎮").click();
  await button("出發前往風車草原").click();
  await page.clock.runFor(100);
  const character = page.getByRole("dialog", { name: "角色素質" });
  const defense = character.locator("dt").filter({ hasText: /^DEF$/ }).locator("+ dd");
  await page.keyboard.press("Alt+KeyA");
  await expect(defense).toHaveText("2 + 1");
  await page.keyboard.press("Alt+KeyA");
  await page.keyboard.press("Alt+KeyE");
  const bag = page.getByRole("dialog", { name: "背包", exact: true });
  const worn = bag.getByRole("group", { name: "目前穿戴" });
  await expect(worn.getByRole("button")).toHaveCount(8);
  for (const name of ["武器", "頭", "身體", "盾", "披肩", "鞋", "飾品 1", "飾品 2"]) {
    await expect(worn.getByRole("button", { name: new RegExp(`^${name} · `) })).toBeVisible();
  }
  await bag.getByRole("button", { name: "+0 直劍 #4", exact: true }).click();
  const blocked = bag.getByRole("button", { name: "穿戴 +0 直劍 #4", exact: true });
  await expect(blocked).toBeDisabled();
  await expect(blocked).toHaveAccessibleDescription("需要 Base 2。");
  await bag.getByRole("button", { name: "+0 皮帽 #3", exact: true }).click();
  await bag.getByRole("button", { name: "穿戴 +0 皮帽 #3", exact: true }).click();
  await expect(bag.getByRole("button", { name: "+0 皮帽 #3 穿戴中", exact: true })).toBeVisible();
  await page.keyboard.press("Alt+KeyE");
  await page.keyboard.press("Alt+KeyA");
  await expect(defense).toHaveText("3 + 1");

  await page.reload();
  await page.clock.runFor(100);
  await button("裝備工作桌").click();
  await expect(gear.getByRole("button", { name: "+0 皮帽 #3 穿戴中" })).toBeVisible();
  await expect(gear.getByRole("button", { name: "+0 舊刀 #1 穿戴中" })).toBeVisible();
  await expect(gear.getByRole("button", { name: "+0 麻衣 #2 穿戴中" })).toBeVisible();
});

test("礦甲蟲掉落有洞鐵盾和甲蟲卡，可向鐵匠插卡並穿戴", async ({ page }) => {
  await openMineFixture(page, {
    shieldDrops: true,
    save: {
      ...initialMineSave,
      baseLevel: 16,
      stats: { ...initialMineSave.stats, str: 27, dex: 15 },
      equipped: { ...initialMineSave.equipped, weapon: 2 },
    },
  });

  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("出發前往廢棄礦坑").click();
  await page.clock.runFor(100);
  const entry = await readHuntProbe(page);
  await clickWorldPoint(page, abandonedMine, entry.player.world, {
    x: entry.player.world.x,
    y: 920,
  });
  await page.clock.runFor(900);
  const { player, monsters } = await readHuntProbe(page);
  const [target] = monsters
    .filter(({ kind, onScreen }) => kind === mineBeetle.id && onScreen)
    .sort(
      (left, right) =>
        Math.hypot(left.canvas.x - player.canvas.x, left.canvas.y - player.canvas.y) -
        Math.hypot(right.canvas.x - player.canvas.x, right.canvas.y - player.canvas.y),
    );
  if (!target) throw new Error("找不到南側礦甲蟲");
  await clickCanvas(page, target.canvas);

  const pickup = page.getByRole("status").filter({ hasText: "拾取稀有物品" });
  const shieldPickup = pickup.filter({ hasText: "鐵盾［1］" });
  for (let step = 0; step < 20 && !(await shieldPickup.isVisible()); step += 1) {
    await page.clock.runFor(200);
    const drop = (await readHuntProbe(page)).drops.find(({ rare }) => rare);
    if (drop) await clickCanvas(page, drop);
  }
  await expect(pickup).toContainText("甲蟲卡、鐵盾［1］");

  const home = button("返回城鎮");
  for (let step = 0; step < 6 && !(await home.isVisible()); step += 1) {
    const { entrance } = await readHuntProbe(page);
    await clickCanvas(page, { x: entrance.x, y: Math.min(entrance.y - entrance.h / 3, 440) });
    await page.clock.runFor(600);
  }
  await expect(home, JSON.stringify((await readHuntProbe(page)).player)).toBeVisible();
  await button("返回城鎮").click();
  await button("裝備工作桌").click();
  await button("+0 鐵盾［1］ #3").click();

  for (const { title, result } of [
    { title: "插入甲蟲卡", result: "已插入甲蟲卡。" },
    { title: "穿戴 +0 鐵盾［1］ #3", result: "已穿戴 +0 鐵盾［1］ #3" },
  ]) {
    await button(title).click();
    const dialog = page.getByRole("dialog", { name: title, exact: true });
    await dialog.getByRole("button", { name: "確認", exact: true }).click();
    await expect(dialog.getByRole("status")).toHaveText(result);
    await dialog.getByRole("button", { name: "完成", exact: true }).click();
  }

  await page.reload();
  await page.clock.runFor(100);
  await button("裝備工作桌").click();
  await button("+0 鐵盾［1］ #3 穿戴中").click();
  const worn = page.getByRole("region", { name: "目前穿戴", exact: true });
  await expect(worn).toContainText("甲蟲卡");
  await expect(worn).toContainText("15%");
});
