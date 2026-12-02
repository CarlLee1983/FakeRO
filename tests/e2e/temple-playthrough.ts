import {
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";
import { hudPixel } from "./hud-sampler";
import { keyboardMove, type Move, stickMove, stickRadius } from "./hunt-clock";

async function center(button: Locator, id: number) {
  const box = await button.boundingBox();
  if (!box) throw new Error(`找不到觸控按鈕 ${button}`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), id };
}

export async function templeControls(page: Page, context: BrowserContext, mobile: boolean) {
  const advance = (ms: number) => page.clock.runFor(ms);
  if (!mobile) {
    return {
      move: keyboardMove(page, advance),
      attack: async (ms: number) => {
        await page.keyboard.down("Space");
        try {
          await advance(ms);
        } finally {
          await page.keyboard.up("Space");
        }
      },
      spin: () => page.keyboard.press("q"),
      potion: () => page.keyboard.press("e"),
    };
  }

  const touch = await context.newCDPSession(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const stick = button("移動搖桿");
  const thumb = await center(stick, 1);
  const sword = await center(button("普攻"), 2);
  const steer = stickMove(page, touch, thumb, await stickRadius(stick));

  async function hold(point: typeof thumb, action: () => Promise<void>) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    try {
      await action();
    } finally {
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
  }

  return {
    move: (leg: Parameters<Move>[0]) => hold(thumb, () => steer(leg)),
    attack: (ms: number) => hold(sword, () => advance(ms)),
    spin: () => button("迴旋斬").tap(),
    potion: () => button("紅藥").tap(),
  };
}

type Controls = Awaited<ReturnType<typeof templeControls>>;

async function readSouthwest(page: Page) {
  const image = await page.locator("canvas").screenshot({ scale: "css" });
  return page.evaluate(async (png) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${png}`)).blob(),
    );
    const { width, height } = bitmap;
    const context = new OffscreenCanvas(width, height).getContext("2d");
    if (!context) throw new Error("無法讀取神殿畫面");
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const { data } = context.getImageData(0, 0, width, height);
    const sx = width / 960;
    const sy = height / 540;

    function sprite(
      matches: (red: number, green: number, blue: number) => boolean,
      bottom: number,
      minimumWidth: number,
    ) {
      let left = width;
      let right = 0;
      let top = height;
      let lower = 0;
      // The southwest route keeps both sprites west of the pillars and clear of the left HUD.
      for (let y = Math.floor(130 * sy); y < Math.floor(bottom * sy); y += 1) {
        let run = 0;
        for (let x = Math.floor(276 * sx); x < Math.floor(449 * sx); x += 1) {
          const offset = (y * width + x) * 4;
          run = matches(data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0)
            ? run + 1
            : 0;
          // Thin beam center lines can share the player's color.
          if (run < minimumWidth * sx) continue;
          left = Math.min(left, x - run + 1);
          right = Math.max(right, x);
          top = Math.min(top, y);
          lower = Math.max(lower, y);
        }
      }
      if (right - left < minimumWidth * sx - 1 || lower - top < 4 * sy) return undefined;
      return { x: (left + right) / (2 * sx), y: (top + lower) / (2 * sy) };
    }

    // The camera has not begun tracking horizontally. The lower pillar at
    // world (560, 860) gives a stationary reference for vertical camera motion.
    let pillarBottom = 0;
    for (let y = 0; y < height; y += 1) {
      const offset = (y * width + Math.floor(560 * sx)) * 4;
      if (data[offset] === 69 && data[offset + 1] === 96 && data[offset + 2] === 71) {
        pillarBottom = y / sy;
      }
    }
    const pillarCenter = pillarBottom - 39.5;
    const player = sprite(
      (r, g, b) => r >= 251 && g >= 212 && g <= 237 && b >= 142 && b <= 176,
      539,
      11,
    );
    const priest = sprite(
      (r, g, b) => r >= 175 && r <= 225 && g >= 155 && g <= 178 && b >= 155 && b <= 222,
      pillarCenter + 45,
      6,
    );
    return {
      player,
      priest,
      playerWorldY: player && pillarBottom ? player.y + 860 - pillarCenter : undefined,
    };
  }, image.toString("base64"));
}

function direction(delta: number): -1 | 0 | 1 {
  return delta < -7 ? -1 : delta > 7 ? 1 : 0;
}

export async function huntTemple(page: Page, controls: Controls, info: TestInfo) {
  const { move, attack, spin, potion } = controls;
  const advance = (ms: number) => page.clock.runFor(ms);
  const home = page.getByRole("button", { name: "返回城鎮", exact: true });
  const pickup = (item: string) =>
    page.getByRole("status").getByText(`拾取稀有物品 ${item}`, { exact: true });
  const capture = (state: string) =>
    page.screenshot({ path: info.outputPath(`${state}.png`), scale: "css" });

  await advance(100);
  await expect(home).toBeVisible();
  // Travel south of the pillar at (560, 860), staying clear of the central tide guards.
  await move({ x: -1, y: 0, ms: 2040 });
  await move({ x: 0, y: -1, ms: 1110 });
  await expect(home).toBeHidden();

  const card = pickup("潮祭卡");
  for (let step = 0; step < 22 && !(await card.isVisible()); step += 1) {
    const frame = await readSouthwest(page);
    if (!frame.priest || !frame.player) {
      // Move the southwest zone out from behind the HUD. Brief flashes can
      // obscure either sprite, so hold this position once the zone is visible.
      if (frame.playerWorldY !== undefined && frame.playerWorldY > 829 && !frame.priest) {
        await move({ x: 0, y: -1, ms: 115 });
      } else {
        await advance(160);
      }
      continue;
    }
    const dx = frame.priest.x - frame.player.x;
    const dy = frame.priest.y - frame.player.y;
    if (Math.hypot(dx, dy) > 38) {
      await move({
        x: direction(dx),
        y: direction(dy),
        ms: 120,
      });
    } else {
      await attack(625);
    }
  }
  await expect(card).toBeVisible({ timeout: 1500 });
  await capture("01-priest-pickup");

  // Use the south wall to recover a known y before lining up with the gate from the west wing.
  await move({ x: 0, y: 1, ms: 1640 });
  const { player } = await readSouthwest(page);
  if (!player) throw new Error("找不到南牆旁的角色");
  await move({ x: 1, y: 0, ms: Math.round(((800 - player.x) / 220) * 1000) });
  await move({ x: 0, y: -1, ms: 3920 });

  // Let the first beam lock at the door, then pass around the south side
  // of the west pillar to break line of sight before engaging the gatekeeper.
  expect(await hudPixel(page, 480, 42)).toEqual([224, 90, 78, 255]);
  await move({ x: -1, y: 0, ms: 1040 });
  await move({ x: 0, y: -1, ms: 410 });
  await capture("02-gatekeeper-hall");
  await move({ x: 0, y: 1, ms: 250 });
  await move({ x: 1, y: 0, ms: 940 });
  await move({ x: 0, y: -1, ms: 360 });

  const blade = pickup("潮紋刀");
  for (let round = 0; round < 6 && !(await blade.isVisible()); round += 1) {
    await spin();
    await attack(1550);
    if (await blade.isVisible()) break;
    await potion();
    await attack(450);
  }
  await expect(blade).toBeVisible({ timeout: 1500 });
  await capture("03-gatekeeper-pickup");

  // Return south through the central opening and down the main aisle.
  await move({ x: 0, y: 1, ms: 3850 });
  await expect(home).toBeVisible();
}
