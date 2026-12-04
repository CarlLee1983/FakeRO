import { devices, expect, type Locator, type Page, test } from "@playwright/test";
import { grassRat } from "../../src/domain/meadow";
import { hudPixel } from "./hud-sampler";
import { clickCanvas } from "./hunt-canvas";
import {
  approachMeadowRats,
  nearestMeadowRat,
  pauseHuntClock,
  returnFromMeadowRats,
  stickMove,
  stickRadius,
  sweepUntil,
  visibleProbe,
  walkHomeUntil,
  walkToRats,
} from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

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
  await expect(job).toHaveAttribute("value", String(ratKills * 5 - 20));
  await expect(townStat(page, "HP 上限")).toHaveText("60");
  await expect(townStat(page, "剩餘素質點")).toHaveText("51");
  await expect(townStat(page, "素質攻擊")).toHaveText("1");
  await expect(townStat(page, "錢")).toHaveText("0");
  await expect(townStat(page, "鼠尾")).toHaveText(String(ratKills));
  await expect(townStat(page, "蜂針")).toHaveText("0");
}

async function center(control: Locator) {
  await expect(control).toBeVisible();
  const box = await control.boundingBox();
  if (!box) throw new Error("找不到觸控按鈕");
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

async function hasRatKill(page: Page) {
  const { monsters } = await readHuntProbe(page);
  const reached = monsters.some(
    ({ kind, animation }) => kind === grassRat.id && animation.key === "death",
  );
  return { reached, sample: reached ? "草鼠已倒下" : "草鼠仍存活" };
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
  await page.goto("./?e2e");
  await expect(page.getByText("Base 等級 1", { exact: true })).toBeVisible();
  await expect(page.getByText("Job 等級 1", { exact: true })).toBeVisible();
  await expect(townStat(page, "剩餘素質點")).toHaveText("48");
  await expect(townStat(page, "鼠尾")).toHaveText("0");
  await expect(townStat(page, "錢")).toHaveText("0");
  await expect(townStat(page, "紅藥")).toHaveText("3");

  const meadowPreview = page.getByRole("region", { name: "風車草原" });
  await expect(meadowPreview.getByText("草鼠、刺蜂")).toBeVisible();
  await expect(meadowPreview.getByText("鼠尾、草鼠卡、蜂針、短刀")).toBeVisible();
  const depart = meadowPreview.getByRole("button", { name: "出發前往風車草原" });
  const returnButton = page.getByRole("button", { name: "返回城鎮" });
  const departFromTown = async () => {
    await page.clock.runFor(100);
    if (phone) {
      await depart.tap();
    } else {
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "裝備工作桌" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "圖鑑", exact: true })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "角色", exact: true })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "技能", exact: true })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(depart).toBeFocused();
      await page.keyboard.press("Enter");
    }
    await page.clock.runFor(100);
    await expect(page.getByText("風車草原", { exact: true })).toBeVisible();
  };
  const returnToTown = async () => {
    if (phone) {
      await returnButton.tap();
    } else {
      await page.keyboard.press("Tab");
      await expect(returnButton).toBeFocused();
      await page.keyboard.press("Enter");
    }
  };
  return { departFromTown, returnButton, returnToTown, phone };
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
  await expect.poll(() => hudPixel(page, 193, hunt.phone ? 317 : 421)).toEqual([216, 87, 74, 255]);
  await expect.poll(() => hudPixel(page, 919, hunt.phone ? 414 : 518)).toEqual([79, 143, 216, 255]);
  await hunt.returnToTown();
  await expectLevelTwo(page, ratKills);
}

async function earnLevelTwo(
  page: Page,
  hunt: Awaited<ReturnType<typeof startFromTown>>,
  fight: () => Promise<void>,
  walkHome: () => Promise<void>,
) {
  // Count all rat rewards received by the time the player returns through the safety zone.
  let ratKills = 0;
  for (let trip = 1; trip <= 6 && ratKills < 6; trip += 1) {
    await test.step(`第 ${trip} 趟出發、擊殺並拾取鼠尾`, async () => {
      await hunt.departFromTown();
      await expect(hunt.returnButton).toBeVisible();
      await fight();
      await walkHome();
      if (await hunt.returnButton.isVisible()) await hunt.returnToTown();
      await expect(page.getByRole("heading", { name: "風車鎮" })).toBeVisible();
      const tails = Number(await townStat(page, "鼠尾").textContent());
      expect(tails).toBeGreaterThan(ratKills);
      await expect(townStat(page, "錢")).toHaveText("0");
      ratKills = tails;
    });
  }
  expect(ratKills).toBeGreaterThanOrEqual(6);
  await expectProgressOnReentry(page, hunt, ratKills);
}

test.describe("桌面", () => {
  test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test("點擊草鼠狩獵升到 Base 2，拾取後回城並保留進度", async ({ page }) => {
    test.setTimeout(120_000);
    const hunt = await startFromTown(page, false);

    await earnLevelTwo(
      page,
      hunt,
      async () => {
        await approachMeadowRats(page);
        await expect(hunt.returnButton).toBeHidden();
        const { rat } = await nearestMeadowRat(page);
        await clickCanvas(page, rat);
        await page.clock.runFor(2200);
        expect((await hasRatKill(page)).reached).toBe(true);
      },
      () => returnFromMeadowRats(page),
    );

    await page.getByRole("button", { name: "角色", exact: true }).click();
    const stats = page.getByRole("dialog", { name: "角色素質" });
    await expect(stats.getByText("剩餘素質點 51", { exact: true })).toBeVisible();
    await stats.getByRole("button", { name: "增加 STR", exact: true }).click();
    await stats.getByRole("button", { name: "確認加點" }).click();
    await expect(stats.getByText("剩餘素質點 49", { exact: true })).toBeVisible();
  });
});

test.describe("手機橫向", () => {
  const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 13 landscape"];
  test.use({ viewport, isMobile, hasTouch, deviceScaleFactor });

  test("搖桿走向草鼠並普攻狩獵升到 Base 2，拾取後回城並保留進度", async ({ page, context }) => {
    test.setTimeout(120_000);
    const hunt = await startFromTown(page, true);
    const { returnButton } = hunt;
    const touch = await context.newCDPSession(page);
    const stick = page.getByRole("button", { name: "移動搖桿" });
    const attack = page.getByRole("button", { name: "普攻" });

    await earnLevelTwo(
      page,
      hunt,
      async () => {
        const thumb = { ...(await center(stick)), id: 1 };
        const sword = { ...(await center(attack)), id: 2 };
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [thumb, sword],
        });
        try {
          const move = stickMove(page, touch, thumb, await stickRadius(stick), [sword]);
          await walkToRats(move);
          await expect(returnButton).toBeHidden();
          await sweepUntil(move, () => hasRatKill(page));
        } finally {
          await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        }
      },
      async () => {
        const thumb = { ...(await center(stick)), id: 1 };
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
        try {
          await walkHomeUntil(
            stickMove(page, touch, thumb, await stickRadius(stick)),
            visibleProbe(returnButton.or(page.getByRole("heading", { name: "風車鎮" }))),
          );
        } finally {
          await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        }
      },
    );
  });
});
