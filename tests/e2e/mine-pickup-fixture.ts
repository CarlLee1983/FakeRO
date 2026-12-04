import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { BrowserContext, Page } from "@playwright/test";
import { clickCanvas } from "./hunt-canvas";
import { readHuntProbe } from "./hunt-probe";

let fixtureBundle: Buffer | undefined;
const gameStyles = readFileSync(new URL("../../src/ui/style.css", import.meta.url), "utf8");

export async function routeMinePickupFixture(page: Page) {
  fixtureBundle ??= execFileSync(
    "bun",
    [
      "build",
      fileURLToPath(new URL("./fixtures/mine-pickup.tsx", import.meta.url)),
      "--target=browser",
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  await page.route("**/pickup-fixture.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: fixtureBundle }),
  );
  await page.route("**/pickup-fixture.html*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <style>${gameStyles}
          .fixture-steps { position: fixed; inset: auto auto 0 0; z-index: 1; }
        </style>
        <div class="fixture-steps">
          <button id="ready-attack">等待普攻</button>
          <button id="step">一個物理步</button><button id="double-step">兩個物理步</button>
        </div>
        <div id="game-shell"></div><script type="module" src="./pickup-fixture.js"></script>`,
    }),
  );
}

export async function defeatBeetlesForPickup(page: Page, hasTouch: boolean) {
  const step = page.getByRole("button", { name: "一個物理步" });
  for (let id = 0; id < 2; id += 1) {
    if (hasTouch) await page.getByRole("button", { name: "普攻", exact: true }).tap();
    else {
      const beetle = (await readHuntProbe(page)).monsters.find((monster) => monster.id === id);
      if (!beetle) throw new Error("找不到固定位置的礦甲蟲");
      await clickCanvas(page, beetle.canvas);
    }
    await step.press("Enter");
    if (id === 0) await page.getByRole("button", { name: "等待普攻" }).press("Enter");
  }
}

// Keep native touch input held while the fixture advances discrete physics steps.
export async function whileMovingEast(
  context: BrowserContext,
  page: Page,
  hasTouch: boolean,
  advance: () => Promise<void>,
) {
  if (!hasTouch) {
    await clickCanvas(page, { x: 560, y: 270 });
    await advance();
    return;
  }

  const stick = await page.getByRole("button", { name: "移動搖桿" }).boundingBox();
  if (!stick) throw new Error("找不到觸控搖桿");
  const thumb = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2 };
  const touch = await context.newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
  try {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...thumb, x: thumb.x + stick.width / 3 }],
    });
    await advance();
  } finally {
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await touch.detach();
  }
}
