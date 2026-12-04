import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page } from "@playwright/test";
import { grassRatCard, mineBlade, oldBlade, ore, redPotion } from "../../src/domain/items";
import type { Point } from "../../src/domain/meadow";
import { abandonedMine, mineBeetle } from "../../src/domain/mine";
import type { CharacterSaveV3 } from "../../src/domain/save-format";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { type Move, pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

export const initialMineSave = {
  schemaVersion: 3,
  baseLevel: 3,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  stats: { str: 9, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  money: 250,
  equipped: { weapon: 1, armor: null },
  nextEquipmentId: 3,
  inventory: {
    materials: { [ore.id]: 4 },
    consumables: { [redPotion.id]: 3 },
    cards: { [grassRatCard.id]: 1 },
    equipment: [
      { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
      { id: 2, kindId: mineBlade.id, refine: 0, sockets: [null] },
    ],
  },
} satisfies CharacterSaveV3;

let fixtureBundle: Buffer | undefined;

export async function openMineFixture(
  page: Page,
  {
    refineRolls,
    save = initialMineSave,
  }: {
    refineRolls?: readonly number[];
    save?: CharacterSaveV3;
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
  await page.goto(refineRolls ? `./?e2e&refine-rolls=${refineRolls.join(",")}` : "./?e2e");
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

export async function huntMineBeetleWithMouse(page: Page) {
  const advance = (ms: number) => page.clock.runFor(ms);
  const entrance = page.getByRole("button", { name: "返回城鎮" });
  const pickup = page.getByRole("status").filter({ hasText: "拾取稀有物品 礦刀" });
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

  let windup = await visibleMineBeetles(page);
  let charge = windup.beetles.find(({ windup }) => windup?.kind === "charge");
  for (let tick = 0; tick < 24 && !charge; tick += 1) {
    await advance(80);
    windup = await visibleMineBeetles(page);
    charge = windup.beetles.find(({ windup }) => windup?.kind === "charge");
  }
  if (!charge?.windup) throw new Error("礦甲蟲尚未亮出前搖方向");

  const { x, y } = windup.player.canvas;
  const facing = charge.windup.facing;
  await clickCanvas(page, { x: x + facing.y * 92, y: y - facing.x * 92 });
  await advance(1250);
  const aftermath = await visibleMineBeetles(page);
  expect(windup.healthRatio, "前搖時仍有生命").toBeGreaterThan(0);
  expect(aftermath.healthRatio, "點地面側移避開直衝").toBe(windup.healthRatio);
  // Only the beetle that charged toward the entrance has crossed south of its spawn zone.
  const [charged] = aftermath.beetles.sort((a, b) => b.world.y - a.world.y);
  if (!charged || charged.windup?.kind === "charge") {
    throw new Error(`找不到衝鋒後的礦甲蟲 ${JSON.stringify(aftermath)}`);
  }
  await clickCanvas(page, charged.canvas);

  // Watch the final hits one frame at a time so the automatic pickup cannot hide the drop.
  await advance(2300);
  let loot = await readHuntProbe(page);
  let drop = loot.drops.find(({ rare }) => rare);
  for (let frame = 0; frame < 86 && !drop; frame += 1) {
    await advance(16);
    loot = await readHuntProbe(page);
    drop = loot.drops.find(({ rare }) => rare);
  }
  if (!drop) throw new Error(`找不到尚未拾取的礦刀 ${JSON.stringify(loot)}`);
  await expect(pickup).toBeHidden();
  await clickCanvas(page, drop);
  await advance(125);
  const afterPickup = await readHuntProbe(page);
  const approachDistance = movementToward(drop, loot.player, afterPickup.player);
  expect(approachDistance, "玩家朝地面礦刀移動").toBeGreaterThan(4);
  await expect(pickup).toHaveText("拾取稀有物品 礦刀");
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
  const pickup = page.getByRole("status").filter({ hasText: "拾取稀有物品 礦刀" });
  const startedAt = await page.evaluate(() => performance.now());
  await advance(100);
  await expect(entrance).toBeVisible();
  const entry = await readHuntProbe(page);
  await move({ x: 0, y: -1, ms: 900 });
  const initialHealthRatio = entry.healthRatio;

  let dodged = false;
  let approachDistance: number | undefined;
  let lastFrame: Awaited<ReturnType<typeof visibleMineBeetles>> | undefined;
  for (let step = 0; step < 48 && !(await pickup.isVisible()); step += 1) {
    const frame = await visibleMineBeetles(page);
    lastFrame = frame;
    const player = frame.player.canvas;
    const visible = frame.beetles
      .filter(({ canvas }) => canvas.y > 100)
      .sort((a, b) => distance(player, a.canvas) - distance(player, b.canvas));
    const target =
      visible.find(({ windup }) => !dodged && windup?.kind === "charge") ??
      visible.find(({ injured }) => injured) ??
      visible[0];
    if (!target) {
      await advance(33);
      continue;
    }
    if (!dodged && target.windup?.kind === "charge") {
      // Step perpendicular to the locked charge line and let the beetle finish its dash.
      const { x, y } = target.windup.facing;
      const horizontal = Math.abs(y) >= Math.abs(x);
      await move({
        x: horizontal ? (player.x >= target.canvas.x ? 1 : -1) : 0,
        y: horizontal ? 0 : 1,
        ms: 380,
      });
      await advance(850);
      expect(frame.healthRatio, "前搖時仍有生命").toBeGreaterThan(0);
      expect((await readHuntProbe(page)).healthRatio, "側移避開直衝").toBe(frame.healthRatio);
      dodged = true;
      continue;
    }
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
          expect(await pickup.isVisible(), "看見礦刀掉落時還沒有拾取提示").toBe(false);
          const dx = drop.x - before.player.canvas.x;
          const dy = drop.y - before.player.canvas.y;
          await move({ x: axis(dx), y: axis(dy), ms: 105 });
          const after = await readHuntProbe(page);
          approachDistance = movementToward(drop, before.player, after.player);
          expect(approachDistance, "玩家往地面礦刀的方向移動").toBeGreaterThan(4);
          break;
        }
      }
      if (await pickup.isVisible()) break;
      if (dodged) await advance(540);
    } else {
      await move({
        x: axis(target.canvas.x - player.x),
        y: axis(target.canvas.y - player.y),
        ms: Math.max(60, Math.min(180, ((gap - 27) / 220) * 1000)),
      });
    }
  }
  expect(dodged, `礦甲蟲縮殼並亮出方向後才側移 ${JSON.stringify(lastFrame)}`).toBe(true);
  expect(approachDistance, "看見稀有掉落後以原生輸入朝它移動").toBeDefined();
  expect(await pickup.isVisible(), JSON.stringify(lastFrame)).toBe(true);
  await expect(pickup).toHaveText("拾取稀有物品 礦刀");
  const pickedUpAt = await page.evaluate(() => performance.now());

  for (let step = 0; step < 16 && !(await entrance.isVisible()); step += 1) {
    const { entrance, player } = await readHuntProbe(page);
    const dx = entrance.x - player.canvas.x;
    await move({ x: Math.abs(dx) > 60 ? axis(dx) : 0, y: 1, ms: 150 });
  }
  await expect(entrance).toBeVisible();
  const returnedAt = await page.evaluate(() => performance.now());
  const { healthRatio } = await readHuntProbe(page);
  return {
    approachDistance,
    pickupMs: pickedUpAt - startedAt,
    returnMs: returnedAt - startedAt,
    remainingHealthPercent: Math.round((healthRatio / initialHealthRatio) * 100),
  };
}
