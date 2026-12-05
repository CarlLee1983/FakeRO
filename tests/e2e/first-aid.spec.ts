import { type BrowserContext, expect, type Locator, type Page, test } from "@playwright/test";
import { grassRat, type Point } from "../../src/domain/meadow";
import { clickCanvas } from "./hunt-canvas";
import {
  approachMeadowRats,
  pauseHuntClock,
  returnFromMeadowRats,
  visibleProbe,
  walkHomeUntil,
} from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { installCharacterSave, starterSave } from "./saved-character";
import { templeTouchControls } from "./temple-playthrough";

type TouchControls = Awaited<ReturnType<typeof templeTouchControls>>;

function distance(from: Point, to: Point) {
  return Math.hypot(from.x - to.x, from.y - to.y);
}

async function nearbyRats(page: Page) {
  const { player, monsters } = await readHuntProbe(page);
  const rats = monsters
    .filter(
      ({ kind, world, onScreen, animation }) =>
        kind === grassRat.id && world.y > 740 && onScreen && animation.key !== "death",
    )
    .sort(
      (left, right) => distance(player.world, left.world) - distance(player.world, right.world),
    );
  return { player, rats };
}

async function approachRats(page: Page, context: BrowserContext, mobile: boolean) {
  if (!mobile) {
    await approachMeadowRats(page);
    return undefined;
  }
  const touch = await templeTouchControls(page, context);
  await touch.move({ x: 1, y: 1, ms: 1400 });
  return touch;
}

async function attackNearbyRat(page: Page, touch: TouchControls | undefined, stopOnHit = false) {
  const advance = (ms: number) => page.clock.runFor(ms);
  for (let step = 0; step < 90; step += 1) {
    const { player, rats } = await nearbyRats(page);
    const rat = rats[0];
    if (!rat) throw new Error("風車草原西南補生區沒有可攻擊的草鼠");

    if (touch && distance(player.world, rat.world) > 39) {
      const direction = (delta: number) => (delta < -7 ? -1 : delta > 7 ? 1 : 0);
      await touch.move({
        x: direction(rat.world.x - player.world.x),
        y: direction(rat.world.y - player.world.y),
        ms: 100,
      });
      continue;
    }

    if (touch) await touch.attack(stopOnHit ? 32 : 180);
    else await clickCanvas(page, rat.canvas);

    for (let frame = 0; frame < (touch ? 1 : 100); frame += 1) {
      await advance(32);
      const snapshot = await readHuntProbe(page);
      const target = snapshot.monsters.find(({ id }) => id === rat.id);
      if (stopOnHit && target?.injured) {
        if (!touch) {
          // Clear the lock by stepping away from the rat's hit area.
          const at = snapshot.player.canvas;
          const away = at.x < target.canvas.x ? -1 : 1;
          await clickCanvas(page, { x: at.x + away * 38, y: at.y });
        }
        return;
      }
      if (target?.animation.key === "death") {
        expect(stopOnHit, "激怒草鼠後需要留牠反擊").toBe(false);
        return;
      }
    }
  }
  throw new Error("風車草原的草鼠沒有受到指定的普攻結果");
}

async function checkCasting(
  page: Page,
  touch: TouchControls | undefined,
  activate: (button: Locator) => Promise<void>,
) {
  const skills = page.getByRole("button", { name: "技能", exact: true });
  const cast = page.getByRole("button", { name: "施放急救", exact: true });
  const enterSkillWindow = () => activate(skills);
  const tryCast = async (message: RegExp) => {
    await activate(cast);
    await page.clock.runFor(32);
    await expect(page.getByRole("status").filter({ hasText: message })).toBeVisible();
    return readHuntProbe(page);
  };

  const full = await readHuntProbe(page);
  await enterSkillWindow();
  const rejected = await tryCast(/生命已滿/);
  expect(rejected.spLabel).toBe(full.spLabel);
  expect(rejected.healthRatio).toBe(1);
  await activate(page.getByRole("button", { name: "關閉技能視窗", exact: true }));

  await attackNearbyRat(page, touch, true);
  let injured = await readHuntProbe(page);
  for (let frame = 0; frame < 140 && injured.healthRatio > 0.79; frame += 1) {
    await page.clock.runFor(120);
    injured = await readHuntProbe(page);
  }
  expect(injured.healthRatio).toBeGreaterThan(0);
  expect(injured.healthRatio, JSON.stringify(await nearbyRats(page))).toBeLessThanOrEqual(0.79);

  await enterSkillWindow();
  const healed = await tryCast(/急救回復 10 HP/);
  const sp = (label: string) => Number(label.split(" ")[1]);
  expect(sp(healed.spLabel)).toBe(sp(injured.spLabel) - 3);
  expect(healed.healthRatio).toBeGreaterThan(injured.healthRatio);

  const delayed = await tryCast(/技能後延中/);
  expect(delayed.spLabel).toBe(healed.spLabel);
  expect(delayed.healthRatio).toBe(healed.healthRatio);
  await page.clock.runFor(1000);
  const afterDelay = await tryCast(/急救回復 \d+ HP/);
  expect(sp(afterDelay.spLabel)).toBe(sp(healed.spLabel) - 3);
}

test.use({ locale: "zh-TW" });

for (const mobile of [false, true]) {
  test.describe(mobile ? "手機橫向觸控" : "桌面滑鼠", () => {
    test.use({
      viewport: mobile ? { width: 844, height: 390 } : { width: 960, height: 540 },
      hasTouch: mobile,
      isMobile: mobile,
    });

    test("接急救、擊倒五隻草鼠、繳交紅藥、設定存點後重載並施放", async ({ page, context }) => {
      test.setTimeout(90_000);
      // An empty potion stack lets the player attempt turn-in before buying two bottles.
      await installCharacterSave(page, {
        ...starterSave,
        money: 100,
        inventory: { ...starterSave.inventory, consumables: {} },
      });
      await pauseHuntClock(page);
      await page.goto("./?e2e&seed=168");
      await page.clock.runFor(100);

      const button = (name: string, within: Page | Locator = page) =>
        within.getByRole("button", { name, exact: true });
      const activate = (control: Locator) => (mobile ? control.tap() : control.click());
      const select = (name: string, within?: Locator) => activate(button(name, within));
      const dialog = (name: string) => page.getByRole("dialog", { name, exact: true });
      const medic = dialog("醫護");
      const journal = dialog("任務日誌");
      const town = page.getByRole("region", { name: "角色狀態", exact: true });
      const townValue = (label: string) => town.getByText(label, { exact: true }).locator("+ dd");
      const home = button("返回城鎮");
      const depart = async () => {
        await select("出發前往風車草原");
        await page.clock.runFor(100);
        await expect(home).toBeVisible();
      };
      const talkToMedic = async () => {
        await select("醫護");
        await select("下一頁", medic);
      };
      const checkJournal = async (section: string, text: string | RegExp) => {
        await select("任務日誌");
        const entry = journal.getByRole("region", { name: section, exact: true });
        await expect(entry).toContainText("急救");
        await expect(entry).toContainText(text);
        await select("關閉任務日誌視窗", journal);
      };
      const hunt = async (kills: number) => {
        await depart();
        const touch = await approachRats(page, context, mobile);
        for (let kill = 0; kill < kills; kill += 1) await attackNearbyRat(page, touch);
        if (touch) await walkHomeUntil(touch.move, visibleProbe(home));
        else await returnFromMeadowRats(page);
        await activate(home);
        await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
      };

      await talkToMedic();
      await select("接受任務", medic);
      await select("離開", medic);
      await checkJournal("進行中", "0 / 5");

      await hunt(1);
      await page.reload();
      await page.clock.runFor(100);
      await checkJournal("進行中", "1 / 5");
      await talkToMedic();
      await expect(medic).toContainText("1 / 5");
      await expect(button("繳交紅藥", medic)).toHaveCount(0);
      await select("離開", medic);

      await hunt(2);
      await checkJournal("進行中", "3 / 5");
      await hunt(2);
      await checkJournal("進行中", /繳交.*紅藥/);
      await expect(townValue("紅藥")).toHaveText("0");
      await talkToMedic();
      await select("繳交紅藥", medic);
      await expect(medic).toContainText("背包裡沒有紅藥");
      await select("離開", medic);
      await checkJournal("進行中", /繳交.*紅藥/);
      await expect(townValue("紅藥")).toHaveText("0");
      await expect(townValue("錢")).toHaveText("100");

      await select("商店");
      await select("下一頁", dialog("商店"));
      await select("查看商品", dialog("商店"));
      await select("買紅藥");
      const purchase = dialog("買紅藥");
      await select("+", purchase);
      await select("確認", purchase);
      await expect(purchase.getByRole("status")).toContainText("已買入 2 瓶紅藥");
      await select("完成", purchase);
      await select("返回風車鎮");
      await expect(townValue("紅藥")).toHaveText("2");

      await talkToMedic();
      await select("繳交紅藥", medic);
      await expect(medic).toContainText("習得急救");
      await select("離開", medic);
      await expect(townValue("紅藥")).toHaveText("1");
      await checkJournal("已完成", "急救");
      await talkToMedic();
      await expect(button("繳交紅藥", medic)).toHaveCount(0);
      await select("離開", medic);
      await expect(townValue("紅藥")).toHaveText("1");

      const savePoint = dialog("存點 NPC");
      const readSave = (key: string) => page.evaluate((key) => localStorage.getItem(key), key);
      const lastSave = await readSave("fakero:save");
      expect(await readSave("fakero:save-backup")).not.toBe(lastSave);
      await select("存點 NPC");
      await select("下一頁", savePoint);
      await select("設定存點", savePoint);
      await expect(savePoint).toContainText("風車鎮已設為存點");
      // Windmill Town is already the default. Rotation to backup proves that setting it wrote a save.
      expect(await readSave("fakero:save-backup")).toBe(lastSave);
      await select("離開", savePoint);
      await page.reload();
      await page.clock.runFor(100);
      await checkJournal("已完成", "急救");
      await expect(townValue("紅藥")).toHaveText("1");
      await expect
        .poll(() =>
          page.evaluate(() => JSON.parse(localStorage.getItem("fakero:save") ?? "{}").savePoint),
        )
        .toBe("windmill-town");

      await depart();
      await checkCasting(page, await approachRats(page, context, mobile), activate);
    });
  });
}
