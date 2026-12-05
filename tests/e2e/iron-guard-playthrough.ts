import { type BrowserContext, expect, type Locator, type Page } from "@playwright/test";
import {
  ironGuardTrialFinish,
  ironGuardTrialGates,
  ironGuardTrialGround,
} from "../../src/domain/iron-guard-trial";
import type { Point } from "../../src/domain/meadow";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import type { Move } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { templeTouchControls } from "./temple-playthrough";

const distance = (from: Point, to: Point) => Math.hypot(from.x - to.x, from.y - to.y);
const press = (button: Locator, mobile: boolean) => (mobile ? button.tap() : button.click());

export async function instructorDialogue(page: Page, mobile = false) {
  await press(page.getByRole("button", { name: "鐵衛教官" }), mobile);
  const dialogue = page.getByRole("dialog", { name: "鐵衛教官" });
  await press(dialogue.getByRole("button", { name: "下一頁" }), mobile);
  return dialogue;
}

export async function enterIronGuardTrial(page: Page, mobile = false) {
  let dialogue = await instructorDialogue(page, mobile);
  const accept = dialogue.getByRole("button", { name: "接受試煉" });
  if (await accept.isVisible()) {
    await press(accept, mobile);
    await press(dialogue.getByRole("button", { name: "離開" }), mobile);
    dialogue = await instructorDialogue(page, mobile);
  }
  await press(dialogue.getByRole("button", { name: "進入試煉" }), mobile);
  await page.clock.runFor(100);
  await expect(page.getByRole("timer", { name: "試煉剩餘時間" })).toHaveText("剩餘 5:00");
}

async function verifyClosedGate(page: Page, move: Move, gateX: number) {
  const playerX = async () => (await readHuntProbe(page)).player.world.x;
  const start = await playerX();
  const approachMs = Math.ceil(((gateX - start) / ironGuardTrialGround.playerMovementSpeed) * 1000);
  await move({ x: 1, y: 0, ms: approachMs });
  const atGate = await playerX();
  expect(atGate, "角色必須真的走到路障前").toBeGreaterThan(Math.max(start + 20, gateX - 32));
  expect(atGate).toBeLessThan(gateX);

  await move({ x: 1, y: 0, ms: 450 });
  const afterPush = await playerX();
  expect(afterPush, "搖桿向右持續推進仍不能穿過關閉的路障").toBeLessThan(gateX);
  expect(afterPush).toBeGreaterThan(gateX - 32);
}

export async function finishIronGuardTrial(
  page: Page,
  context: BrowserContext,
  mobile: boolean,
  { verifyClosedGates = false } = {},
) {
  const touch = mobile ? await templeTouchControls(page, context) : undefined;
  const status = (text: string) => page.getByRole("status").getByText(text, { exact: true });
  const moveToward = async (from: Point, to: Point) => {
    if (!touch) {
      await clickWorldPoint(page, ironGuardTrialGround, from, to);
      await page.clock.runFor(
        Math.ceil((distance(from, to) / ironGuardTrialGround.playerMovementSpeed) * 1000) + 200,
      );
      return;
    }
    const direction = (delta: number) => (delta < -8 ? -1 : delta > 8 ? 1 : 0);
    await touch.move({ x: direction(to.x - from.x), y: direction(to.y - from.y), ms: 90 });
  };
  for (const [index, gate] of ironGuardTrialGates.entries()) {
    if (touch && verifyClosedGates) {
      await verifyClosedGate(page, touch.move, gate.x);
    }
    for (let step = 0; step < 140; step += 1) {
      const { player, monsters, healthRatio } = await readHuntProbe(page);
      const [monster] = monsters
        .filter(({ world, animation }) => world.x < gate.x && animation.key !== "death")
        .sort((a, b) => distance(player.world, a.world) - distance(player.world, b.world));
      if (!monster) break;
      if (healthRatio < 0.55) {
        const potion = page.getByRole("button", { name: "F1 紅藥" });
        if (touch && (await potion.isEnabled())) await potion.tap();
        if (!touch) await page.keyboard.press("F1");
      }
      if (touch && distance(player.world, monster.world) <= 40) {
        await touch.attack(500);
      } else if (!touch && monster.onScreen) {
        await clickCanvas(page, monster.canvas);
        await page.clock.runFor(650);
      } else {
        await moveToward(player.world, monster.world);
      }
    }
    await expect(
      status(index === 0 ? "第 2 段 · 剩餘 3 隻怪物" : "道路已打通，請前往終點"),
    ).toBeVisible();
  }
  const { x, y, width, height } = ironGuardTrialFinish;
  const finish = { x: x + width / 2, y: y + height / 2 };
  const town = page.getByRole("heading", { name: "風車鎮", exact: true });
  for (let step = 0; step < 70 && !(await town.isVisible()); step += 1) {
    await moveToward((await readHuntProbe(page)).player.world, finish);
  }
  await expect(town).toBeVisible();
  await expect(
    page.getByRole("status").getByText("你已通過試煉，成為鐵衛。直劍已放入背包。"),
  ).toBeVisible();
}
