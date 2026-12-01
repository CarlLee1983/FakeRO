import { devices, expect, type Locator, type Page, test } from "@playwright/test";
import { hudPixel } from "./hud-sampler";
import { combatMs, diagonalWalkMs, pauseHuntClock } from "./hunt-clock";

function townStat(page: Page, name: string) {
  return page
    .getByRole("term")
    .filter({ hasText: new RegExp(`^${name}$`) })
    .locator("..")
    .getByRole("definition");
}

async function expectLevelTwo(page: Page, ratKills: number) {
  await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
  await expect(page.getByText("Base 等級 2", { exact: true })).toBeVisible();
  const base = page.getByRole("progressbar", { name: "Base 經驗" });
  const job = page.getByRole("progressbar", { name: "Job 經驗" });
  await expect(base).toHaveAttribute("value", String(ratKills * 5 - 30));
  await expect(job).toHaveAttribute(
    "value",
    String(ratKills * 2 >= 20 ? ratKills * 2 - 20 : ratKills * 2),
  );
  await expect(townStat(page, "生命上限")).toHaveText("108");
  await expect(townStat(page, "攻擊")).toHaveText("11");
  await expect(townStat(page, "錢")).toHaveText(String(ratKills));
  await expect(townStat(page, "鼠尾")).toHaveText(String(ratKills));
  await expect(townStat(page, "蜂針")).toHaveText("0");
}

async function center(control: Locator) {
  await expect(control).toBeVisible();
  const box = await control.boundingBox();
  if (!box) throw new Error("找不到觸控按鈕");
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

async function expectRatReward(page: Page, kills: number) {
  // Sample just inside the Job bar's fill for the expected two experience per kill.
  const x = 30 + (kills - 0.2) * 19.4;
  await expect
    .poll(() => hudPixel(page, x, 195), { timeout: 8000, intervals: [50] })
    .toEqual([155, 216, 203, 255]);
}

async function startFromTown(page: Page, phone: boolean) {
  await pauseHuntClock(page);
  // Vary the browser's random values for Phaser, keeping each below the rat-tail drop threshold.
  await page.addInitScript(() => {
    let seed = 1;
    Math.random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return (seed >>> 0) / 2 ** 33;
    };
  });
  await page.goto("./");
  await expect(page.getByText("Base 等級 1", { exact: true })).toBeVisible();
  await expect(page.getByText("Job 等級 1", { exact: true })).toBeVisible();
  await expect(townStat(page, "鼠尾")).toHaveText("0");
  await expect(townStat(page, "錢")).toHaveText("0");
  await expect(townStat(page, "紅藥")).toHaveText("3");

  const depart = page.getByRole("button", { name: "出發前往風車草原" });
  const returnButton = page.getByRole("button", { name: "返回城鎮" });
  const activate = (button: Locator) => (phone ? button.tap() : button.click());
  const departFromTown = async () => {
    await page.clock.runFor(100);
    await activate(depart);
    await page.clock.runFor(100);
  };
  const returnToTown = () => activate(returnButton);
  return { departFromTown, returnButton, returnToTown };
}

async function expectProgressOnReentry(
  page: Page,
  hunt: Awaited<ReturnType<typeof startFromTown>>,
  ratKills: number,
) {
  await expectLevelTwo(page, ratKills);
  await page.reload();
  await expectLevelTwo(page, ratKills);

  await hunt.departFromTown();
  await expect(hunt.returnButton).toBeVisible();
  await expect.poll(() => hudPixel(page, 203, 123)).toEqual([230, 121, 112, 255]);
  await expect.poll(() => hudPixel(page, 203, 341)).toEqual([141, 207, 255, 255]);
  await hunt.returnToTown();
  await expectLevelTwo(page, ratKills);
}

async function earnLevelTwo(
  page: Page,
  hunt: Awaited<ReturnType<typeof startFromTown>>,
  fight: (kills: number) => Promise<void>,
  walkHome: () => Promise<void>,
) {
  // Count all rat rewards received by the time the player returns through the safety zone.
  let ratKills = 0;
  for (let trip = 1; trip <= 6 && ratKills < 6; trip += 1) {
    await test.step(`第 ${trip} 趟出發、擊殺並拾取鼠尾`, async () => {
      await hunt.departFromTown();
      await expect(hunt.returnButton).toBeVisible();
      await fight(ratKills + 1);
      await walkHome();
      if (await hunt.returnButton.isVisible()) await hunt.returnToTown();
      await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
      const tails = Number(await townStat(page, "鼠尾").textContent());
      expect(tails).toBeGreaterThan(ratKills);
      await expect(townStat(page, "錢")).toHaveText(String(tails));
      ratKills = tails;
    });
  }
  expect(ratKills).toBeGreaterThanOrEqual(6);
  await expectProgressOnReentry(page, hunt, ratKills);
}

test.describe("桌面", () => {
  test("鍵盤狩獵升到 Base 2，拾取後回城並保留進度", async ({ page }) => {
    test.setTimeout(90_000);
    const hunt = await startFromTown(page, false);
    const { returnButton } = hunt;
    const town = page.getByRole("heading", { name: "風車鎮" });

    async function walk(keyX: string, keyY: string) {
      await page.keyboard.down(keyX);
      await page.keyboard.down(keyY);
      try {
        await page.clock.runFor(diagonalWalkMs);
      } finally {
        await page.keyboard.up(keyX);
        await page.keyboard.up(keyY);
      }
    }

    await earnLevelTwo(
      page,
      hunt,
      async (kills) => {
        await page.keyboard.down("Space");
        try {
          await walk("d", "s");
          await expect(returnButton).toBeHidden();
          await page.clock.runFor(combatMs);
          await expectRatReward(page, kills);
        } finally {
          await page.keyboard.up("Space");
        }
      },
      async () => {
        await walk("a", "w");
        await expect(returnButton.or(town)).toBeVisible();
      },
    );
  });
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("搖桿與普攻狩獵升到 Base 2，拾取後回城並保留進度", async ({ page, context }) => {
    test.setTimeout(90_000);
    const hunt = await startFromTown(page, true);
    const { returnButton } = hunt;
    const town = page.getByRole("heading", { name: "風車鎮" });
    const touch = await context.newCDPSession(page);
    const stick = page.getByRole("button", { name: "移動搖桿" });
    const attack = page.getByRole("button", { name: "普攻" });

    await earnLevelTwo(
      page,
      hunt,
      async (kills) => {
        const thumb = { ...(await center(stick)), id: 1 };
        const sword = { ...(await center(attack)), id: 2 };
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [thumb, sword],
        });
        try {
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ ...thumb, x: thumb.x + 26, y: thumb.y + 26 }, sword],
          });
          await page.clock.runFor(diagonalWalkMs);
          await expect(returnButton).toBeHidden();
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [thumb, sword],
          });
          await page.clock.runFor(combatMs);
          await expectRatReward(page, kills);
        } finally {
          await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        }
      },
      async () => {
        if (await town.isVisible()) return;
        const thumb = { ...(await center(stick)), id: 1 };
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
        try {
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ ...thumb, x: thumb.x - 26, y: thumb.y - 26 }],
          });
          await page.clock.runFor(diagonalWalkMs);
          await expect(returnButton.or(town)).toBeVisible();
        } finally {
          await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        }
      },
    );
  });
});
