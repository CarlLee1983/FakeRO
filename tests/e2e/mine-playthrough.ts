import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page } from "@playwright/test";
import { grassRatCard, mineBlade, oldBlade, ore, redPotion } from "../../src/domain/items";
import type { Point } from "../../src/domain/meadow";
import type { CharacterSaveV2 } from "../../src/domain/save-format";
import { type Move, pauseHuntClock } from "./hunt-clock";
import { clickCanvas, readHuntScreen } from "./hunt-screen";

export const initialMineSave = {
  schemaVersion: 2,
  baseLevel: 3,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  money: 25,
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
} satisfies CharacterSaveV2;

let fixtureBundle: Buffer | undefined;

export async function openMineFixture(
  page: Page,
  {
    refineRolls,
    save = initialMineSave,
  }: {
    refineRolls?: readonly number[];
    save?: CharacterSaveV2;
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
  await page.goto(refineRolls ? `./?refine-rolls=${refineRolls.join(",")}` : "./");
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

export async function huntMineBeetleWithMouse(page: Page) {
  const advance = (ms: number) => page.clock.runFor(ms);
  const entrance = page.getByRole("button", { name: "返回城鎮" });
  const pickup = page.getByRole("status").filter({ hasText: "拾取稀有物品 礦刀" });
  const startedAt = await page.evaluate(() => performance.now());
  await advance(100);
  await expect(entrance).toBeVisible();
  const initial = await readHuntScreen(page);
  if (!initial.player) throw new Error("找不到入口角色");
  const nearest = (player: Point, beetles: readonly Point[]) =>
    [...beetles].sort((left, right) => distance(player, left) - distance(player, right))[0];
  const target = nearest(initial.player, initial.beetles);
  if (!target) throw new Error("找不到南側礦甲蟲");
  await clickCanvas(page, target);

  let windup = await readHuntScreen(page);
  for (let tick = 0; tick < 24 && !windup.arrow; tick += 1) {
    await advance(80);
    windup = await readHuntScreen(page);
  }
  const curled = windup.beetles.find((beetle) => beetle.curled);
  const player = windup.player;
  if (!windup.arrow || !player || !curled) throw new Error("礦甲蟲尚未亮出前搖方向");

  const gap = distance(player, curled);
  const sideways = { x: ((player.y - curled.y) * 92) / gap, y: ((curled.x - player.x) * 92) / gap };
  await clickCanvas(page, { x: player.x + sideways.x, y: player.y + sideways.y });
  await advance(1250);
  const aftermath = await readHuntScreen(page);
  expect(windup.healthBar, "前搖時生命條可見").toBeGreaterThan(0);
  expect(aftermath.healthBar, "點地面側移避開直衝").toBe(windup.healthBar);
  // Only the beetle that charged toward the entrance has crossed south of its spawn zone.
  const [charged] = [...aftermath.beetles].sort((a, b) => b.y - a.y);
  if (!charged || charged.curled) {
    throw new Error(`找不到衝鋒後的礦甲蟲 ${JSON.stringify(aftermath)}`);
  }
  await clickCanvas(page, charged);

  // Watch the final hits one frame at a time so the automatic pickup cannot hide the drop.
  await advance(2300);
  let loot = await readHuntScreen(page);
  for (let frame = 0; frame < 86 && !loot.drop; frame += 1) {
    await advance(16);
    loot = await readHuntScreen(page);
  }
  if (!loot.drop || !loot.player || !loot.safe) {
    throw new Error(`找不到尚未拾取的礦刀 ${JSON.stringify(loot)}`);
  }
  await expect(pickup).toBeHidden();
  await clickCanvas(page, loot.drop);
  await advance(125);
  const afterPickup = await readHuntScreen(page);
  if (!afterPickup.safe) throw new Error("找不到拾取後的南側入口");
  // The camera tracks x here, so the entrance shifting in the opposite direction shows movement.
  const approachDistance = Math.max(
    axis(loot.drop.x - loot.player.x) * (loot.safe.x - afterPickup.safe.x),
    axis(loot.drop.y - loot.player.y) * (loot.safe.y - afterPickup.safe.y),
  );
  expect(approachDistance, "玩家朝地面礦刀移動").toBeGreaterThan(4);
  await expect(pickup).toHaveText("拾取稀有物品 礦刀");
  const pickedUpAt = await page.evaluate(() => performance.now());

  await clickCanvas(page, afterPickup.safe);
  await advance(1900);
  await expect(entrance).toBeVisible();
  const returnedAt = await page.evaluate(() => performance.now());
  const { healthBar } = await readHuntScreen(page);
  return {
    approachDistance,
    pickupMs: pickedUpAt - startedAt,
    returnMs: returnedAt - startedAt,
    remainingHealthPercent: Math.round((healthBar / initial.healthBar) * 100),
  };
}

export async function huntMineBeetle(page: Page, controls: MineControls) {
  const { move, attack } = controls;
  const advance = (ms: number) => page.clock.runFor(ms);
  const entrance = page.getByRole("button", { name: "返回城鎮" });
  const pickup = page.getByRole("status").filter({ hasText: "拾取稀有物品 礦刀" });
  const startedAt = await page.evaluate(() => performance.now());
  await advance(100);
  await expect(entrance).toBeVisible();
  const initialHealthBar = (await readHuntScreen(page)).healthBar;

  let dodged = false;
  let approachDistance: number | undefined;
  let lastFrame: Awaited<ReturnType<typeof readHuntScreen>> | undefined;
  for (let step = 0; step < 48 && !(await pickup.isVisible()); step += 1) {
    const frame = await readHuntScreen(page);
    lastFrame = frame;
    const { player, beetles } = frame;
    if (!player) {
      // The telegraph and damage text can briefly cover part of the character.
      await advance(33);
      continue;
    }
    const visible = beetles
      .filter((beetle) => beetle.y > 100)
      .sort((left, right) => distance(player, left) - distance(player, right));
    const target =
      visible.find(({ curled }) => !dodged && curled) ??
      visible.find(({ injured }) => injured) ??
      visible[0];
    if (!target) {
      await advance(33);
      continue;
    }
    if (!dodged && target.curled && frame.arrow) {
      // Step perpendicular to the locked charge line and let the beetle finish its dash.
      const horizontal = Math.abs(target.y - player.y) >= Math.abs(target.x - player.x);
      await move({
        x: horizontal ? (player.x >= target.x ? 1 : -1) : 0,
        y: horizontal ? 0 : 1,
        ms: 380,
      });
      await advance(850);
      expect(frame.healthBar, "前搖時生命條可見").toBeGreaterThan(0);
      expect((await readHuntScreen(page)).healthBar, "側移避開直衝").toBe(frame.healthBar);
      dodged = true;
      continue;
    }
    const gap = distance(player, target);
    if (gap < 44 && visible[0] === target) {
      await attack();
      // A basic hit already lands within pickup range. Watch for the rare marker
      // on the kill frame, then move toward it before advancing the pickup update.
      for (let frame = 0; frame < 3; frame += 1) {
        await advance(15);
        const before = await readHuntScreen(page);
        if (before.drop) {
          expect(await pickup.isVisible(), "看見礦刀掉落時還沒有拾取提示").toBe(false);
          const from = before.player ?? player;
          const dx = before.drop.x - from.x;
          const dy = before.drop.y - from.y;
          await move({ x: axis(dx), y: axis(dy), ms: 105 });
          const after = await readHuntScreen(page);
          if (!before.safe || !after.safe) {
            throw new Error(`無法從南側入口量測拾取時的位移 ${JSON.stringify({ before, after })}`);
          }
          // The camera tracks x through this stretch even if the combat text
          // covers the sprite. The entrance is a stationary world reference.
          // y is read from the sprite; when damage text hides it on the kill
          // frame, `from` holds its position from before the attack.
          const movedX = before.safe.x - after.safe.x;
          const screenY = after.player ? after.player.y - from.y : 0;
          const beforeTop = before.safe.y - before.safe.h / 2;
          const afterTop = after.safe.y - after.safe.h / 2;
          const movedY = screenY + beforeTop - afterTop;
          approachDistance = Math.max(axis(dx) * movedX, axis(dy) * movedY);
          expect(approachDistance, "玩家往地面礦刀的方向移動").toBeGreaterThan(4);
          break;
        }
      }
      if (await pickup.isVisible()) break;
      if (dodged) await advance(540);
    } else {
      await move({
        x: axis(target.x - player.x),
        y: axis(target.y - player.y),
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
    const { safe } = await readHuntScreen(page);
    // The camera follows the player's x on this route, even when a pickup label covers the sprite.
    const dx = safe ? safe.x - 480 : 0;
    await move({ x: Math.abs(dx) > 60 ? axis(dx) : 0, y: 1, ms: 150 });
  }
  await expect(entrance).toBeVisible();
  const returnedAt = await page.evaluate(() => performance.now());
  const { healthBar } = await readHuntScreen(page);
  return {
    approachDistance,
    pickupMs: pickedUpAt - startedAt,
    returnMs: returnedAt - startedAt,
    remainingHealthPercent: Math.round((healthBar / initialHealthBar) * 100),
  };
}
