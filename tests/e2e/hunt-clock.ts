import { type CDPSession, expect, type Locator, type Page } from "@playwright/test";
import { grassRat, meadow, type Point } from "../../src/domain/meadow";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { readHuntProbe } from "./hunt-probe";

export interface Leg {
  readonly x: -1 | 0 | 1;
  readonly y: -1 | 0 | 1;
  readonly ms: number;
}

export type Move = (leg: Leg) => Promise<void>;
/** 回報目標是否達成，並附上取樣值，失敗訊息才看得出當時畫面。 */
export type Probe = () => Promise<{ reached: boolean; sample: string }>;

const maxLegMs = 400;
const stepMs = 150;
const restLeg: Leg = { x: 0, y: 0, ms: 400 };
// 從補生區（x ≤ 700）往左走到撞世界邊界所需時間，含餘裕。
const leftEdgeMs = durationFor(770);
// 從獵場任何位置往上走到撞世界邊界所需時間（世界高 1200 px），含餘裕。
const topEdgeMs = durationFor(1276);
// 靠左邊界後依序嘗試不同的右移距離，容納觸控與預期的偏差。
const enterEntranceMs = [242, 132, 330, 66].map((distance) => durationFor(distance));
// 普攻範圍 48 px：掃描列距取 72 px，上下各留 48 px 觸及，列與列之間不留空隙。
const sweepRowGap = 72;

// 草鼠是被動怪，角色得自己走過去：選離入口最近的草鼠補生區。
const entranceCenter = {
  x: meadow.entrance.x + meadow.entrance.width / 2,
  y: meadow.entrance.y + meadow.entrance.height / 2,
};
const ratZone = meadow.spawnZones
  .filter(({ kind }) => kind.id === grassRat.id)
  .reduce((nearest, zone) =>
    Math.hypot(zone.x - entranceCenter.x, zone.y - entranceCenter.y) <
    Math.hypot(nearest.x - entranceCenter.x, nearest.y - entranceCenter.y)
      ? zone
      : nearest,
  );

function durationFor(distance: number, speed: number = meadow.playerMovementSpeed): number {
  return Math.round((distance / speed) * 1000);
}

function axisLegs(x: Leg["x"], y: Leg["y"], distance: number, chunkMs = maxLegMs): Leg[] {
  // 斜走時方向向量長度限制為 1，每軸速度除以 √2。
  const speed = meadow.playerMovementSpeed / (x !== 0 && y !== 0 ? Math.SQRT2 : 1);
  const total = durationFor(distance, speed);
  const legs: Leg[] = [];
  for (let left = total; left > 0; left -= chunkMs) {
    legs.push({ x, y, ms: Math.min(left, chunkMs) });
  }
  return legs;
}

// 先斜走再走直線。
function pathLegs(from: Point, to: Point, chunkMs = maxLegMs): Leg[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const diagonal = Math.min(Math.abs(dx), Math.abs(dy));
  const sx = Math.sign(dx) as Leg["x"];
  const sy = Math.sign(dy) as Leg["y"];
  const restX = Math.abs(dx) - diagonal;
  const restY = Math.abs(dy) - diagonal;
  return [
    ...axisLegs(sx, sy, diagonal, chunkMs),
    ...axisLegs(restX > 0 ? sx : 0, restY > 0 ? sy : 0, Math.max(restX, restY), chunkMs),
  ];
}

// 蛇行掃過整個補生區：掃描線離上下緣各 36 px，上緣的草鼠也在 48 px 觸及內。
// 每移動一小段就停一下：激怒的草鼠追擊速度（128 px/s）比角色慢，要停下來才吃得到第二下普攻。
function sweepLegs(): Leg[] {
  const edge = sweepRowGap / 2;
  const rows = Math.max(2, Math.ceil((ratZone.height - 2 * edge) / sweepRowGap) + 1);
  const spacing = (ratZone.height - 2 * edge) / (rows - 1);
  const stepped = (x: Leg["x"], y: Leg["y"], distance: number) =>
    axisLegs(x, y, distance, stepMs).flatMap((leg) => [leg, restLeg]);
  const legs: Leg[] = [];
  for (let row = 0; row < rows; row += 1) {
    if (row > 0) legs.push(...stepped(0, 1, spacing));
    legs.push(...stepped(row % 2 === 0 ? 1 : -1, 0, ratZone.width));
  }
  legs.push(...axisLegs(0, -1, ratZone.height - 2 * edge));
  if ((rows - 1) % 2 === 0) legs.push(...axisLegs(-1, 0, ratZone.width));
  return legs;
}

export async function walkToRats(move: Move) {
  const start = { x: ratZone.x, y: ratZone.y + sweepRowGap / 2 };
  for (const leg of pathLegs(entranceCenter, start, Number.POSITIVE_INFINITY)) await move(leg);
}

export async function sweepUntil(move: Move, done: Probe, rounds = 6) {
  let last = "尚未取樣";
  for (let round = 0; round < rounds; round += 1) {
    for (const leg of sweepLegs()) {
      await move(leg);
      const probe = await done();
      if (probe.reached) {
        // 站定一下，讓拾取在離開前處理完。
        await move(restLeg);
        return;
      }
      last = probe.sample;
    }
  }
  throw new Error(`繞了補生區 ${rounds} 圈仍沒有擊殺草鼠，最後取樣：${last}`);
}

// 不靠推算位置（搖桿與草鼠追擊都會讓位置偏離預期）：靠世界的左、上邊界歸零，
// 右移進入口的 x 範圍後由上往下走並逐步取樣，碰到入口安全區就停。
// 右移的距離拿不準（觸控移動量與預期有出入），所以換不同的右移時間再試。
export async function walkHomeUntil(move: Move, atHome: Probe) {
  let sample = "尚未取樣";
  // 先試最便宜的：補生區在入口右下方，朝左上斜走並取樣，鍵盤幾乎都在這一步就到。
  for (let step = 0; step < 45; step += 1) {
    const probe = await atHome();
    sample = probe.sample;
    if (probe.reached) return;
    await move({ x: -1, y: -1, ms: 100 });
  }
  for (const enterMs of enterEntranceMs) {
    await move({ x: -1, y: 0, ms: leftEdgeMs });
    await move({ x: 0, y: -1, ms: topEdgeMs });
    await move({ x: 1, y: 0, ms: enterMs });
    for (let step = 0; step < 60; step += 1) {
      const probe = await atHome();
      sample = probe.sample;
      if (probe.reached) return;
      await move({ x: 0, y: 1, ms: 100 });
    }
  }
  throw new Error(
    `改了 ${enterEntranceMs.length} 種右移時間仍沒回到入口安全區，最後取樣：${sample}`,
  );
}

export async function stickRadius(stick: Locator) {
  const box = await stick.boundingBox();
  if (!box) throw new Error("找不到觸控搖桿");
  return box.width / 3;
}

export function visibleProbe(button: Locator): Probe {
  return async () => {
    const reached = await button.isVisible();
    return { reached, sample: `返回城鎮按鈕${reached ? "可見" : "不可見"}` };
  };
}

export async function approachMeadowRats(page: Page) {
  // Leave the entrance above the shortcut bar before heading south toward the rats.
  const westBank = { x: 365, y: 680 };
  await clickWorldPoint(page, meadow, meadow.arrival, westBank);
  await page.clock.runFor(900);
  await clickWorldPoint(page, meadow, (await readHuntProbe(page)).player.world, { x: 415, y: 750 });
  await page.clock.runFor(450);
}

export async function nearestMeadowRat(page: Page) {
  const {
    player: { canvas: player },
    monsters,
  } = await readHuntProbe(page);
  // Pick the closest visible rat within the playable area beside the southwest spawn zone.
  const rats = monsters
    .filter(
      ({ kind, onScreen, animation }) =>
        kind === grassRat.id && onScreen && animation.key !== "death",
    )
    .map(({ canvas }) => canvas);
  const [rat] = rats
    .filter(({ y }) => y > 236 && y < 460)
    .sort(
      (a, b) =>
        Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y),
    );
  if (!rat) throw new Error(`找不到風車草原上的草鼠：${JSON.stringify({ player, rats })}`);
  return { player, rat };
}

export async function moveBesideRat(page: Page) {
  await approachMeadowRats(page);
  const { player, rat } = await nearestMeadowRat(page);
  const offset = player.x < rat.x ? -28 : 28;
  await clickCanvas(page, { x: rat.x + offset, y: rat.y });
  await page.clock.runFor(680);
  return (await nearestMeadowRat(page)).rat;
}

export async function returnFromMeadowRats(page: Page) {
  const entranceCenter = {
    x: meadow.entrance.x + meadow.entrance.width / 2,
    y: meadow.entrance.y + meadow.entrance.height / 2,
  };
  const travelMs = (from: Point, to: Point) =>
    Math.min(
      6500,
      Math.round((Math.hypot(from.x - to.x, from.y - to.y) / meadow.playerMovementSpeed) * 1000) +
        350,
    );

  for (let leg = 0; leg < 4; leg += 1) {
    const { player } = await readHuntProbe(page);
    const blend = leg === 0 ? 0.45 : leg === 1 ? 0.75 : 1;
    const target =
      leg >= 3
        ? entranceCenter
        : {
            x: player.world.x + (entranceCenter.x - player.world.x) * blend,
            y: player.world.y + (entranceCenter.y - player.world.y) * blend,
          };
    await clickWorldPoint(page, meadow, player.world, target);
    await page.clock.runFor(travelMs(player.world, target));
    const arrived = (await readHuntProbe(page)).player.world;
    const inEntrance =
      arrived.x >= meadow.entrance.x &&
      arrived.x <= meadow.entrance.x + meadow.entrance.width &&
      arrived.y >= meadow.entrance.y &&
      arrived.y <= meadow.entrance.y + meadow.entrance.height;
    if (inEntrance) return;
  }
}

export function stickMove(
  page: Page,
  touch: CDPSession,
  thumb: { x: number; y: number; id: number },
  radius: number,
  held: readonly { x: number; y: number; id: number }[] = [],
): Move {
  const knob = page.getByRole("button", { name: "移動搖桿" }).locator("span");
  // 搖桿超過半徑即滿速，斜向每軸取 0.75 倍半徑讓合成長度 ≥ 1，與鍵盤滿速相同。
  return async ({ x, y, ms }) => {
    const reach = x !== 0 && y !== 0 ? radius * 0.75 : radius;
    // 停止時微偏 2 px（在 0.15 死區內）而不是回到正中央，否則 pointermove 不會更新搖桿。
    const drift = x === 0 && y === 0 ? 2 : 0;
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...thumb, x: thumb.x + x * reach + drift, y: thumb.y + y * reach }, ...held],
    });
    // Chromium 有時在 CDP 回覆後才派送 pointermove。先等畫面上的搖桿跟上，再推進遊戲時間。
    await expect
      .poll(() =>
        knob.evaluate((element) => {
          const [horizontal = 0, vertical = 0] = (element as HTMLElement).style.translate
            .split(" ")
            .map(Number.parseFloat);
          // 忽略座標取整帶來的微量偏差。
          const direction = (offset: number) => (Math.abs(offset) < 5 ? 0 : Math.sign(offset));
          return { x: direction(horizontal), y: direction(vertical) };
        }),
      )
      .toEqual({ x, y });
    await page.clock.runFor(ms);
  };
}

export async function pauseHuntClock(page: Page) {
  const start = new Date("2026-01-01T00:00:00Z");
  await page.clock.install({ time: start });
  await page.clock.pauseAt(start.getTime() + 60_000);
}
