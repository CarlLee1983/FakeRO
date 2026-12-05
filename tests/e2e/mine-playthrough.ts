import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page } from "@playwright/test";
import { grassRatCard, mineBladeS1, oldBlade, ore, redPotion } from "../../src/domain/items";
import type { Point } from "../../src/domain/meadow";
import { abandonedMine, mineBeetle } from "../../src/domain/mine";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { type Move, pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { starterSave } from "./saved-character";

export const initialMineSave = {
  ...starterSave,
  baseLevel: 3,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  stats: { str: 9, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  money: 250,
  equipped: { ...starterSave.equipped, weapon: 1, armor: null },
  nextEquipmentId: 3,
  inventory: {
    materials: { [ore.id]: 4 },
    consumables: { [redPotion.id]: 3 },
    cards: { [grassRatCard.id]: 1 },
    equipment: [
      { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
      { id: 2, kindId: mineBladeS1.id, refine: 0, sockets: [null] },
    ],
  },
} satisfies CharacterSaveV4;

let fixtureBundle: Buffer | undefined;

export async function openMineFixture(
  page: Page,
  {
    refineRolls,
    save = initialMineSave,
    shieldDrops = false,
  }: {
    refineRolls?: readonly number[];
    save?: CharacterSaveV4;
    shieldDrops?: boolean;
  } = {},
) {
  fixtureBundle ??= execFileSync(
    "bun",
    [
      "build",
      fileURLToPath(new URL("./fixtures/mine-playthrough.ts", import.meta.url)),
      "--target=browser",
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  await page.route("**/assets/index-*.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: fixtureBundle }),
  );
  await page.addInitScript((save) => {
    if (localStorage.getItem("fakero:save") === null) localStorage.setItem("fakero:save", save);
  }, JSON.stringify(save));
  await pauseHuntClock(page);
  const query = new URLSearchParams({ e2e: "" });
  if (refineRolls) query.set("refine-rolls", refineRolls.join(","));
  if (shieldDrops) query.set("shield-drops", "");
  await page.goto(`./?${query}`);
  await page.clock.runFor(100);
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
}

export async function keyActivate(page: Page, target: Locator) {
  for (let tab = 0; tab < 40; tab += 1) {
    if (await target.evaluate((element) => document.activeElement === element)) break;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
  await page.keyboard.press("Enter");
}

const distance = (from: Point, to: Point) => Math.hypot(from.x - to.x, from.y - to.y);
const axis = (delta: number) => (delta < -3 ? -1 : delta > 3 ? 1 : 0);

export interface MineControls {
  readonly move: Move;
  readonly attack: () => Promise<void>;
}

export async function visibleMineBeetles(page: Page) {
  const snapshot = await readHuntProbe(page);
  const beetles = snapshot.monsters.filter(
    ({ kind, onScreen, animation }) =>
      kind === mineBeetle.id && onScreen && animation.key !== "death",
  );
  return { ...snapshot, beetles };
}

type MineFrame = Awaited<ReturnType<typeof visibleMineBeetles>>;
type MineBeetle = MineFrame["beetles"][number];

async function waitForMineCharge(
  page: Page,
  targetId: number,
  reposition: (from: Point, to: Point) => Promise<void>,
) {
  let frame = await visibleMineBeetles(page);
  for (let step = 0; step < 125; step += 1) {
    const target = frame.beetles.find(({ id }) => id === targetId);
    if (!target) throw new Error("失去已激怒的礦甲蟲");
    if (target.windup?.kind === "charge") return { frame, facing: target.windup.facing };

    // The charge only rolls while this beetle chases within 64–128 px.
    const gap = distance(frame.player.world, target.world);
    if (step === 0 || gap < 82 || gap > 118) {
      const { x, y } = target.world;
      const destination = [
        { x: x - 108, y },
        { x: x + 108, y },
        { x, y: y - 108 },
        { x, y: y + 108 },
      ]
        .filter(({ y }) => y > 750 && y < abandonedMine.entrance.y - 22)
        .sort(
          (left, right) => distance(frame.player.world, left) - distance(frame.player.world, right),
        )[0];
      if (!destination) throw new Error("找不到礦坑入口外的直衝距離");
      await reposition(frame.player.world, destination);
    }
    await page.clock.runFor(80);
    frame = await visibleMineBeetles(page);
  }
  throw new Error(`礦甲蟲尚未亮出前搖方向 ${JSON.stringify(frame)}`);
}

function dodgeDestination(player: Point, facing: Point): Point {
  const y = player.y + facing.x * 92;
  const sign = y < abandonedMine.entrance.y - 12 && y > 745 ? 1 : -1;
  return { x: player.x - facing.y * 92 * sign, y: player.y + facing.x * 92 * sign };
}

export async function huntMineBeetleWithMouse(page: Page) {
  const advance = (ms: number) => page.clock.runFor(ms);
  const entrance = page.getByRole("button", { name: "返回城鎮" });
  const pickup = page.getByRole("status").filter({ hasText: "拾取稀有物品 礦刀［1］" });
  const startedAt = await page.evaluate(() => performance.now());
  await advance(100);
  await expect(entrance).toBeVisible();
  const entry = await readHuntProbe(page);
  await clickWorldPoint(page, abandonedMine, entry.player.world, {
    x: entry.player.world.x,
    y: 920,
  });
  await advance(900);
  const initial = await visibleMineBeetles(page);
  const [target] = initial.beetles.sort(
    (a, b) => distance(initial.player.canvas, a.canvas) - distance(initial.player.canvas, b.canvas),
  );
  if (!target) throw new Error("找不到南側礦甲蟲");
  await clickCanvas(page, target.canvas);

  let provoked = await visibleMineBeetles(page);
  for (
    let step = 0;
    step < 100 && !provoked.beetles.some(({ id, injured }) => id === target.id && injured);
    step += 1
  ) {
    await advance(32);
    provoked = await visibleMineBeetles(page);
  }
  expect(provoked.beetles.find(({ id }) => id === target.id)?.injured).toBe(true);

  const walkTo = (from: Point, to: Point) => clickWorldPoint(page, abandonedMine, from, to);
  const { frame: windup, facing } = await waitForMineCharge(page, target.id, walkTo);
  await walkTo(windup.player.world, dodgeDestination(windup.player.world, facing));
  await advance(1250);
  const aftermath = await visibleMineBeetles(page);
  expect(windup.healthRatio, "前搖時仍有生命").toBeGreaterThan(0);
  expect(aftermath.healthRatio, "點地面側移避開直衝").toBe(windup.healthRatio);
  const charged = aftermath.beetles.find(({ id }) => id === target.id);
  if (!charged || charged.windup?.kind === "charge") throw new Error("找不到衝鋒後的礦甲蟲");
  await clickCanvas(page, charged.canvas);

  // Watch the final hits one frame at a time so the automatic pickup cannot hide the drop.
  let loot = await readHuntProbe(page);
  let drop = loot.drops.find(({ rare }) => rare);
  for (let frame = 0; frame < 430 && !drop; frame += 1) {
    await advance(16);
    loot = await readHuntProbe(page);
    drop = loot.drops.find(({ rare }) => rare);
  }
  if (!drop) throw new Error(`找不到尚未拾取的礦刀［1］ ${JSON.stringify(loot)}`);
  await expect(pickup).toBeHidden();
  await clickCanvas(page, drop);
  await advance(125);
  const afterPickup = await readHuntProbe(page);
  const approachDistance = movementToward(drop, loot.player, afterPickup.player);
  expect(approachDistance, "玩家朝地面礦刀［1］移動").toBeGreaterThan(4);
  await expect(pickup).toHaveText("拾取稀有物品 礦刀［1］");
  const pickedUpAt = await page.evaluate(() => performance.now());

  await clickCanvas(page, afterPickup.entrance);
  await advance(1900);
  await expect(entrance).toBeVisible();
  const returnedAt = await page.evaluate(() => performance.now());
  const { healthRatio } = await readHuntProbe(page);
  return {
    approachDistance,
    pickupMs: pickedUpAt - startedAt,
    returnMs: returnedAt - startedAt,
    remainingHealthPercent: Math.round((healthRatio / initial.healthRatio) * 100),
  };
}

type PlayerPosition = { readonly canvas: Point; readonly world: Point };

function movementToward(drop: Point, from: PlayerPosition, to: PlayerPosition) {
  return Math.max(
    axis(drop.x - from.canvas.x) * (to.world.x - from.world.x),
    axis(drop.y - from.canvas.y) * (to.world.y - from.world.y),
  );
}

export async function huntMineBeetle(page: Page, controls: MineControls) {
  const { move, attack } = controls;
  const advance = (ms: number) => page.clock.runFor(ms);
  const entrance = page.getByRole("button", { name: "返回城鎮" });
  const pickup = page.getByRole("status").filter({ hasText: "拾取稀有物品 礦刀［1］" });
  const startedAt = await page.evaluate(() => performance.now());
  await advance(100);
  await expect(entrance).toBeVisible();
  const entry = await readHuntProbe(page);
  await move({ x: 0, y: -1, ms: 900 });
  const initialHealthRatio = entry.healthRatio;

  const steerTo = (from: Point, to: Point) =>
    move({
      x: axis(to.x - from.x),
      y: axis(to.y - from.y),
      ms: Math.max(
        33,
        Math.min(190, (distance(from, to) * 1000) / abandonedMine.playerMovementSpeed),
      ),
    });

  let target: MineBeetle | undefined;
  for (let step = 0; step < 36 && !target; step += 1) {
    const { player, beetles } = await visibleMineBeetles(page);
    target = beetles.find(({ injured }) => injured);
    if (target) break;
    const nearest = beetles.sort(
      (a, b) => distance(player.world, a.world) - distance(player.world, b.world),
    )[0];
    if (!nearest) throw new Error("找不到南側礦甲蟲");
    if (distance(player.world, nearest.world) < 43) {
      await attack();
      await advance(85);
    } else {
      await steerTo(player.world, nearest.world);
    }
  }
  if (!target) throw new Error("普攻未激怒礦甲蟲");
  const targetId = target.id;
  const { frame: windup, facing } = await waitForMineCharge(page, targetId, steerTo);
  const destination = dodgeDestination(windup.player.world, facing);
  const horizontal = Math.abs(facing.y) >= Math.abs(facing.x);
  await move({
    x: horizontal ? axis(destination.x - windup.player.world.x) : 0,
    y: horizontal ? 0 : axis(destination.y - windup.player.world.y),
    ms: 390,
  });
  await advance(850);
  expect((await readHuntProbe(page)).healthRatio, "側移避開直衝").toBe(windup.healthRatio);

  let approachDistance: number | undefined;
  let lastFrame: Awaited<ReturnType<typeof visibleMineBeetles>> | undefined;
  for (let step = 0; step < 48 && !(await pickup.isVisible()); step += 1) {
    const frame = await visibleMineBeetles(page);
    lastFrame = frame;
    const player = frame.player.canvas;
    const visible = frame.beetles
      .filter(({ canvas }) => canvas.y > 100)
      .sort((a, b) => distance(player, a.canvas) - distance(player, b.canvas));
    const target = visible.find(({ id }) => id === targetId);
    if (!target) throw new Error("找不到衝鋒後的礦甲蟲");
    const gap = distance(player, target.canvas);
    if (gap < 44 && visible[0] === target) {
      await attack();
      // A basic hit already lands within pickup range. Watch for the rare marker
      // on the kill frame, then move toward it before advancing the pickup update.
      for (let frame = 0; frame < 3; frame += 1) {
        await advance(15);
        const before = await readHuntProbe(page);
        const drop = before.drops.find(({ rare }) => rare);
        if (drop) {
          expect(await pickup.isVisible(), "看見礦刀［1］掉落時還沒有拾取提示").toBe(false);
          const dx = drop.x - before.player.canvas.x;
          const dy = drop.y - before.player.canvas.y;
          await move({ x: axis(dx), y: axis(dy), ms: 105 });
          const after = await readHuntProbe(page);
          approachDistance = movementToward(drop, before.player, after.player);
          expect(approachDistance, "玩家往地面礦刀［1］的方向移動").toBeGreaterThan(4);
          break;
        }
      }
      if (await pickup.isVisible()) break;
      await advance(540);
    } else {
      await move({
        x: axis(target.canvas.x - player.x),
        y: axis(target.canvas.y - player.y),
        ms: Math.max(60, Math.min(180, ((gap - 27) / 220) * 1000)),
      });
    }
  }
  expect(approachDistance, "看見稀有掉落後以原生輸入朝它移動").toBeDefined();
  expect(await pickup.isVisible(), JSON.stringify(lastFrame)).toBe(true);
  await expect(pickup).toHaveText("拾取稀有物品 礦刀［1］");
  const pickedUpAt = await page.evaluate(() => performance.now());

  for (let step = 0; step < 24 && !(await entrance.isVisible()); step += 1) {
    const { player } = await readHuntProbe(page);
    await steerTo(player.world, abandonedMine.arrival);
  }
  const returned = await readHuntProbe(page);
  await expect(entrance, `角色位置 ${JSON.stringify(returned.player.world)}`).toBeVisible();
  const returnedAt = await page.evaluate(() => performance.now());
  const { healthRatio } = await readHuntProbe(page);
  return {
    approachDistance,
    pickupMs: pickedUpAt - startedAt,
    returnMs: returnedAt - startedAt,
    remainingHealthPercent: Math.round((healthRatio / initialHealthRatio) * 100),
  };
}
