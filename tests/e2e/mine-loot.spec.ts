import {
  type BrowserContext,
  devices,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";
import { mineBlade, ore } from "../../src/domain/items";
import { abandonedMine } from "../../src/domain/mine";
import { clickCanvas } from "./hunt-canvas";
import { stickMove, stickRadius } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import {
  huntMineBeetle,
  huntMineBeetleWithMouse,
  initialMineSave,
  keyActivate,
  type MineControls,
  openMineFixture,
  visibleMineBeetles,
} from "./mine-playthrough";

test.use({ screenshot: "only-on-failure" });

type Activate = (target: Locator) => Promise<void>;

function value(region: Locator, name: string) {
  return region
    .locator("dt")
    .filter({ hasText: new RegExp(`^${name}$`) })
    .locator("+ dd");
}

async function playMineRoute(
  page: Page,
  activate: Activate,
  mobileControls?: () => Promise<MineControls>,
) {
  const mobile = Boolean(mobileControls);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const stats = page.getByRole("region", { name: "角色狀態" });
  const equipment = page.getByRole("region", { name: "裝備清單" });
  const oldBlade = equipment.getByRole("button", { name: "+0 舊刀 #1 穿戴中", exact: true });
  const spare = equipment.getByRole("button", { name: "+0 礦刀 #2", exact: true });
  const acquired = equipment.getByRole("button", { name: /礦刀 #3/ });
  const current = page.getByRole("region", { name: "目前穿戴" });
  const next = page.getByRole("region", { name: "換穿後" });
  const workbench = button("裝備工作桌");
  const leaveWorkbench = button("返回風車鎮");
  const bagButton = button("背包");

  async function checkBalances(money: number, ore: number) {
    await expect(value(stats, "錢")).toHaveText(String(money));
    await expect(value(stats, "紅藥")).toHaveText("3");
    await expect(value(stats, "礦石")).toHaveText(String(ore));
  }

  async function checkLooseCards(count: 0 | 1) {
    await activate(bagButton);
    const cards = page.getByRole("region", { name: "未插卡片" });
    if (count === 0) await expect(cards.getByText("無", { exact: true })).toBeVisible();
    else {
      await expect(cards.getByText("草鼠卡", { exact: true })).toBeVisible();
      await expect(cards.getByRole("definition")).toHaveText("1");
    }
    await activate(bagButton);
  }

  async function checkBlade(column: Locator, label: string, attack: string, card: string) {
    await expect(column.getByText(label, { exact: true })).toBeVisible();
    await expect(value(column, "攻擊")).toHaveText(attack);
    await expect(value(column, "精煉")).toHaveText(label.split(" ")[0] ?? "");
    await expect(value(column, "洞數")).toHaveText("1");
    await expect(value(column, "洞內卡片")).toHaveText(card);
  }

  async function checkSideBySide() {
    const left = await current.boundingBox();
    const right = await next.boundingBox();
    if (!left || !right) throw new Error("找不到換裝比較欄");
    expect(left.x + left.width).toBeLessThan(right.x);
    expect(left.y).toBe(right.y);
  }

  async function selectAfterBalance(money: number, ore: number) {
    await activate(leaveWorkbench);
    await checkBalances(money, ore);
    await activate(workbench);
    await expect(oldBlade).toBeVisible();
    await activate(acquired);
  }

  async function refine(from: 0 | 1, result: string) {
    const title = `精煉 +${from} 礦刀 #3`;
    await activate(button(title));
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog).toContainText(from === 0 ? "+0 → +1，成功率 100%" : "+1 → +2，成功率 80%");
    await expect(dialog).toContainText(from === 0 ? "花 1 礦石、50 金" : "花 2 礦石、100 金");
    await activate(dialog.getByRole("button", { name: "確認", exact: true }));
    await expect(dialog.getByRole("status")).toHaveText(`礦刀 #3 ${result}。`);
    await activate(dialog.getByRole("button", { name: "完成", exact: true }));
  }

  async function insertCard(refinement: 1 | 2) {
    await activate(button("插入草鼠卡"));
    const dialog = page.getByRole("dialog", { name: "插入草鼠卡" });
    await expect(dialog).toContainText(`+${refinement} 礦刀 #3 · 第 1 洞`);
    await expect(dialog).toContainText("費用 免費");
    await activate(dialog.getByRole("button", { name: "確認", exact: true }));
    await expect(dialog.getByRole("status")).toHaveText("已插入草鼠卡。");
    await activate(dialog.getByRole("button", { name: "完成", exact: true }));
    await checkLooseCards(0);
  }

  await openMineFixture(page, { refineRolls: mobile ? [0.1, 0.9, 0.1] : [0.1, 0.1] });
  await expect(stats.getByText("Base 等級 3")).toBeVisible();
  await expect(stats.getByText("Job 等級 1")).toBeVisible();
  await expect(stats.getByRole("progressbar", { name: "Base 經驗" })).toHaveAttribute("value", "0");
  await expect(stats.getByRole("progressbar", { name: "Job 經驗" })).toHaveAttribute("value", "0");
  await checkBalances(250, 4);
  await activate(workbench);
  await expect(oldBlade).toBeVisible();
  await expect(acquired).toHaveCount(0);
  await activate(spare);
  await checkBlade(next, "+0 礦刀 #2", "+8", "空洞");
  await expect(
    value(page.getByRole("region", { name: "+0 礦刀 #2", exact: true }), "防具"),
  ).toHaveText("未穿戴");
  await checkLooseCards(1);
  await activate(leaveWorkbench);

  const mine = page.getByRole("region", { name: "廢棄礦坑" });
  await expect(mine.getByText("建議 Base Lv.3")).toBeVisible();
  await expect(value(mine, "主要怪物")).toContainText("礦甲蟲");
  const drops = (await value(mine, "可得物品").textContent())?.split("、") ?? [];
  expect(drops).toEqual(expect.arrayContaining(["礦石", "礦刀", "甲蟲卡"]));
  expect(new Set(drops).size).toBe(drops.length);
  await activate(button("出發前往廢棄礦坑"));
  const observation = mobileControls
    ? await huntMineBeetle(page, await mobileControls())
    : await huntMineBeetleWithMouse(page);
  await test.info().attach("礦坑路線觀察", {
    contentType: "application/json",
    body: JSON.stringify(observation),
  });
  await activate(button("返回城鎮"));
  if (
    mobile &&
    !(await stats.waitFor({ timeout: 1000 }).then(
      () => true,
      () => false,
    ))
  ) {
    // CI's Chromium has delivered this emulated tap to the button (touch and pointer events,
    // none prevented) without synthesizing its click. Tap again only while still in the mine.
    await button("返回城鎮").tap();
  }

  if (!mobile) {
    // Preserve the return-save check before a town transaction can save the same loot.
    const saved = await page.evaluate(() => localStorage.getItem("fakero:save"));
    expect(JSON.parse(saved ?? "null")).toMatchObject({
      schemaVersion: 3,
      money: 250,
      baseExperience: 12,
      jobExperience: 8,
      inventory: {
        materials: { [ore.id]: 5 },
        equipment: expect.arrayContaining([
          { id: 2, kindId: mineBlade.id, refine: 0, sockets: [null] },
          { id: 3, kindId: mineBlade.id, refine: 0, sockets: [null] },
        ]),
      },
    });
  }

  await checkBalances(250, 5);
  await expect(stats.getByRole("progressbar", { name: "Base 經驗" })).toHaveAttribute(
    "value",
    "12",
  );
  await expect(stats.getByRole("progressbar", { name: "Job 經驗" })).toHaveAttribute("value", "8");
  await activate(workbench);
  await checkLooseCards(1);
  await activate(spare);
  await checkBlade(next, "+0 礦刀 #2", "+8", "空洞");
  await activate(acquired);
  await checkBlade(next, "+0 礦刀 #3", "+8", "空洞");
  const list = await equipment.boundingBox();
  const selection = await page
    .getByRole("region", { name: "+0 礦刀 #3", exact: true })
    .boundingBox();
  if (!list || !selection) throw new Error("找不到工作桌區塊");
  if (mobile) {
    expect(list.y + list.height).toBeLessThan(selection.y);
    expect(list.x).toBe(selection.x);
  } else {
    expect(list.x + list.width).toBeLessThan(selection.x);
    expect(list.y).toBe(selection.y);
  }

  await refine(0, "升至 +1");
  await selectAfterBalance(200, 4);
  await checkBlade(next, "+1 礦刀 #3", "+9", "空洞");
  if (mobile) {
    await insertCard(1);
    await selectAfterBalance(200, 4);
    await refine(1, "未升階，維持 +1");
    await selectAfterBalance(100, 2);
    await checkBlade(next, "+1 礦刀 #3", "+9", "草鼠卡");
  }

  const finalMoney = mobile ? 0 : 100;
  const finalOre = mobile ? 0 : 2;
  await refine(1, "升至 +2");
  await selectAfterBalance(finalMoney, finalOre);
  if (!mobile) await insertCard(2);

  await checkSideBySide();
  await expect(current.getByText("+0 舊刀 #1", { exact: true })).toBeVisible();
  await checkBlade(next, "+2 礦刀 #3", "+10", "草鼠卡");
  const equip = button("穿戴 +2 礦刀 #3");
  await activate(equip);
  const equipDialog = page.getByRole("dialog", { name: "穿戴 +2 礦刀 #3" });
  await expect(value(equipDialog, "總攻擊")).toHaveText("13 → 19");
  await expect(value(equipDialog, "總防禦")).toHaveText("1 → 1");
  await activate(equipDialog.getByRole("button", { name: "確認", exact: true }));
  await expect(equipDialog.getByRole("status")).toHaveText("已穿戴 +2 礦刀 #3");
  await activate(equipDialog.getByRole("button", { name: "完成", exact: true }));

  async function checkWornBlade() {
    await expect(acquired).toHaveText("+2 礦刀 #3 穿戴中");
    await activate(spare);
    await checkSideBySide();
    await checkBlade(current, "+2 礦刀 #3", "+10", "草鼠卡");
    const effect = value(current, "效果");
    await expect(effect.getByText("每次擊殺回復 2 能量，上限 30", { exact: true })).toBeVisible();
    await expect(effect.getByText("續航：連續擊殺時補迴旋斬的能量", { exact: true })).toBeVisible();
    await checkBlade(next, "+0 礦刀 #2", "+8", "空洞");
    await expect(value(next, "效果")).toHaveText("無");
    const details = page.getByRole("region", { name: "+0 礦刀 #2", exact: true });
    await expect(value(details, "總攻擊")).toHaveText("19 → 17");
    await expect(value(details, "總防禦")).toHaveText("1 → 1");
    await checkLooseCards(0);
  }
  await checkWornBlade();
  await activate(leaveWorkbench);
  await checkBalances(finalMoney, finalOre);
  await page.reload();
  await page.clock.runFor(100);
  await checkBalances(finalMoney, finalOre);
  await expect(stats.getByRole("progressbar", { name: "Base 經驗" })).toHaveAttribute(
    "value",
    "12",
  );
  await expect(stats.getByRole("progressbar", { name: "Job 經驗" })).toHaveAttribute("value", "8");
  await activate(workbench);
  await checkWornBlade();
}

test.describe("桌面滑鼠", () => {
  test.use({
    viewport: { width: 1200, height: 800 },
    isMobile: false,
    hasTouch: false,
    deviceScaleFactor: 1,
  });

  test("點礦甲蟲鎖定並側移閃避，精煉穿戴礦刀 #3 後重整", async ({ page }) => {
    test.setTimeout(90_000);
    await playMineRoute(page, (target) => keyActivate(page, target));
  });
});

async function mineTouchControls(page: Page, context: BrowserContext): Promise<MineControls> {
  const touch = await context.newCDPSession(page);
  const stick = page.getByRole("button", { name: "移動搖桿" });
  const attack = page.getByRole("button", { name: "普攻", exact: true });
  await expect(stick).toBeVisible();
  const box = await stick.boundingBox();
  if (!box) throw new Error("找不到觸控搖桿");
  const thumb = {
    x: Math.round(box.x + box.width / 2),
    y: Math.round(box.y + box.height / 2),
    id: 1,
  };
  const steer = stickMove(page, touch, thumb, await stickRadius(stick));
  return {
    move: async (leg) => {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [thumb],
      });
      try {
        await steer(leg);
      } finally {
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
      }
    },
    attack: () => attack.tap(),
  };
}

test("迴旋斬可從拾取半徑外擊倒礦甲蟲，走入 64 px 後才取得礦刀", async ({
  page,
  context,
  hasTouch,
}) => {
  await openMineFixture(page, {
    save: {
      ...initialMineSave,
      baseLevel: 15,
      jobLevel: 5,
      // str=17 gives statusAtk=18; mineBlade(+3)=11; total=29; spin(×2.0)-def(4)=54 ≥ beetle HP 52.
      stats: { str: 17, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
      equipped: { weapon: 2, armor: null },
      inventory: {
        ...initialMineSave.inventory,
        equipment: initialMineSave.inventory.equipment.map((item) =>
          item.id === 2 ? { ...item, refine: 3 } : item,
        ),
      },
    },
  });
  const activate = (button: Locator) => (hasTouch ? button.tap() : button.click());
  await activate(page.getByRole("button", { name: "出發前往廢棄礦坑" }));
  await page.clock.runFor(100);
  const touch = hasTouch ? await mineTouchControls(page, context) : undefined;
  const speed = abandonedMine.playerMovementSpeed;

  async function moveBy(dx: number, dy: number) {
    if (touch) {
      // Use the nearest of the eight joystick directions. Read the actual position after each move.
      const largest = Math.max(Math.abs(dx), Math.abs(dy));
      const axis = (delta: number) => (Math.abs(delta) < largest / 2 ? 0 : delta < 0 ? -1 : 1);
      const x = axis(dx);
      const y = axis(dy);
      const distance = Math.abs(dx * x + dy * y) / Math.hypot(x, y);
      await touch.move({ x, y, ms: Math.max(17, Math.round((distance / speed) * 1000)) });
    } else {
      const { player } = await readHuntProbe(page);
      await clickCanvas(page, { x: player.canvas.x + dx, y: player.canvas.y + dy });
      await page.clock.runFor((Math.hypot(dx, dy) / speed) * 1000 + 80);
    }
  }

  let positioned = false;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const {
      player: { canvas: player },
      beetles,
    } = await visibleMineBeetles(page);
    const [nearest] = beetles
      .map(({ canvas }) => ({ dx: canvas.x - player.x, dy: canvas.y - player.y }))
      .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
    if (!nearest) throw new Error("找不到礦甲蟲");
    const { dx, dy } = nearest;
    const distance = Math.hypot(dx, dy);
    if (distance >= 70 && distance <= 76) {
      positioned = true;
      break;
    }
    const step = (distance - 73) / distance;
    await moveBy(dx * step, dy * step);
  }
  expect(positioned, "角色停在 64 px 外、80 px 技能半徑內").toBe(true);
  if (hasTouch) await page.getByRole("button", { name: "迴旋斬", exact: true }).tap();
  else await page.keyboard.press("F1");
  await page.clock.runFor(450);

  const pickup = page.getByRole("status").filter({ hasText: "拾取稀有物品 礦刀" });
  const { player, drops } = await readHuntProbe(page);
  const drop = drops.find(({ rare }) => rare);
  if (!drop) throw new Error("站定後應仍看到角色與尚未拾取的礦刀");
  const dx = drop.x - player.canvas.x;
  const dy = drop.y - player.canvas.y;
  const gap = Math.hypot(dx, dy);
  expect(gap).toBeGreaterThan(64);
  expect(gap).toBeLessThanOrEqual(80);
  await expect(pickup).toBeHidden();
  const inward = 30 / gap;
  await moveBy(dx * inward, dy * inward);
  await page.clock.runFor(100);
  await expect(pickup).toHaveText("拾取稀有物品 礦刀");
  const pickedUp = await readHuntProbe(page);
  expect(pickedUp.drops.some(({ rare }) => rare)).toBe(false);
  const { x: pickedX, y: pickedY } = pickedUp.player.world;
  expect(
    Math.hypot(dx - (pickedX - player.world.x), dy - (pickedY - player.world.y)),
  ).toBeLessThanOrEqual(64);

  const returnButton = page.getByRole("button", { name: "返回城鎮" });
  // Aim just inside the near edge so the desktop shortcut bar cannot intercept the click.
  const returnPoint = { x: abandonedMine.arrival.x, y: abandonedMine.entrance.y + 24 };
  for (let attempt = 0; attempt < 4 && !(await returnButton.isVisible()); attempt += 1) {
    const {
      player: { world },
    } = await readHuntProbe(page);
    await moveBy(returnPoint.x - world.x, returnPoint.y - world.y);
  }
  await expect(returnButton).toBeVisible();
  await activate(returnButton);
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  await activate(page.getByRole("button", { name: "裝備工作桌" }));
  await expect(page.getByRole("button", { name: "+0 礦刀 #3", exact: true })).toBeVisible();
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("用搖桿與普攻取得新礦刀 #3，未升階後另行確認再精煉，穿戴並重整", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await playMineRoute(
      page,
      (target) => target.tap(),
      () => mineTouchControls(page, context),
    );
  });
});
