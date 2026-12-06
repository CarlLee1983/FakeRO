import { expect, type Page, type Route } from "@playwright/test";
import sharp from "sharp";
import { enterTownButton, test } from "./gameplay-test";
import { pauseHuntClock } from "./hunt-clock";

test.use({ autoEnter: false });

async function routeGameAsset(page: Page, path: string, handle: (route: Route) => Promise<void>) {
  const resourceType = path === "runtime-assets.json" ? "fetch" : "xhr";
  // The roster fetches atlas JSON and displays images before Phaser loads the game assets via XHR.
  await page.route(`**/${path}`, (route) =>
    route.request().resourceType() === resourceType ? handle(route) : route.fallback(),
  );
}

function gate() {
  let open = () => {};
  const closed = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { closed, open };
}

test("先顯示素材載入進度，全部載好才進城鎮", async ({ page }) => {
  const module = gate();
  const atlas = gate();
  await page.route("**/assets/index-*.js", async (route) => {
    await module.closed;
    await route.continue();
  });
  await routeGameAsset(page, "assets/art/atlases/hero.json", async (route) => {
    await atlas.closed;
    await route.continue();
  });
  const progress = page.getByRole("progressbar", { name: "正在載入素材" });
  const town = page.getByRole("heading", { name: "風車鎮" });
  await page.goto("./", { waitUntil: "commit" });

  try {
    await expect(progress).toBeVisible();
    await expect(town).toHaveCount(0);
    module.open();
    await enterTownButton(page).click();
    await expect(progress).toHaveAttribute("value", /0\.\d*[1-9]/);
    await expect(town).toHaveCount(0);
  } finally {
    module.open();
    atlas.open();
  }

  await expect(town).toBeVisible();
  await expect(progress).toHaveCount(0);
});

for (const { path, failure, body, status } of [
  { path: "assets/art/atlases/hero.png", failure: "圖片連線中斷" },
  { path: "assets/art/atlases/hero.json", failure: "atlas 資料不存在", status: 404 },
  { path: "assets/art/atlases/hero.json", failure: "atlas 資料損壞", body: "{" },
  { path: "assets/audio/pickup.wav", failure: "音效無法解碼", body: "broken wav" },
  {
    path: "runtime-assets.json",
    failure: "素材清單沒有素材",
    body: JSON.stringify({ atlases: [], images: [], sounds: [] }),
  },
]) {
  test(`${failure}時顯示錯誤，重新載入後可以進城鎮`, async ({ page }) => {
    await routeGameAsset(page, path, (route) =>
      body !== undefined || status !== undefined
        ? route.fulfill({ status: status ?? 200, body })
        : route.abort(),
    );

    await expectAssetFailureAndReload(page);
  });
}

test("atlas 資料缺少幀時顯示錯誤，重新載入後可以進城鎮", async ({ page }) => {
  await routeGameAsset(page, "assets/art/atlases/hero.json", async (route) => {
    const response = await route.fetch();
    const atlas = await response.json();
    delete atlas.frames["south/idle/0"];
    await route.fulfill({ response, json: atlas });
  });

  await expectAssetFailureAndReload(page);
});

test("主角圖片仍是上一版時顯示錯誤，重新載入後可以進城鎮", async ({ page }) => {
  const response = await page.request.get("./assets/art/atlases/hero.png");
  expect(response.ok()).toBe(true);
  const hero = sharp(await response.body());
  const { height } = await hero.metadata();
  const atlas = await (await page.request.get("./assets/art/atlases/hero.json")).json();
  // A cached atlas from before the seated frames were appended.
  const seatedAt = atlas.frames["south/sit/0"].frame.x;
  const cachedHero = await hero.extract({ left: 0, top: 0, width: seatedAt, height }).toBuffer();
  await routeGameAsset(page, "assets/art/atlases/hero.png", (route) =>
    route.fulfill({ contentType: "image/png", body: cachedHero }),
  );

  await expectAssetFailureAndReload(page);
});

async function expectAssetFailureAndReload(page: Page) {
  await page.goto("./");
  await enterTownButton(page).click();
  const error = page.getByText("素材載入失敗", { exact: true });
  const town = page.getByRole("heading", { name: "風車鎮" });
  await expect(error).toHaveRole("alert");
  await expect(error).toBeVisible();
  await expect(town).toHaveCount(0);

  await page.unrouteAll({ behavior: "wait" });
  const reloaded = page.waitForEvent("framenavigated", (frame) => frame === page.mainFrame());
  await page.getByRole("button", { name: "重新載入" }).click();
  await reloaded;
  expect(
    await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.toJSON().type),
  ).toBe("reload");
  await enterTownButton(page).click();
  await expect(town).toBeVisible();
  await expect(error).toHaveCount(0);
}

for (const truncated of ["素材清單漏列角色與音效", "素材清單與 atlas 同時只保留一幀"]) {
  test(`${truncated}時顯示錯誤，重新載入後可以進城鎮`, async ({ page }) => {
    const missingAssets = truncated === "素材清單漏列角色與音效";
    await page.route(
      "**/runtime-assets.json",
      async (route) => {
        const response = await route.fetch();
        const manifest = await response.json();
        if (missingAssets) {
          manifest.atlases = manifest.atlases.filter(({ key }: { key: string }) => key === "hero");
          manifest.sounds = ["pickup"];
        } else {
          const hero = manifest.atlases.find(({ key }: { key: string }) => key === "hero");
          hero.frames = hero.frames.slice(0, 1);
        }
        await route.fulfill({ response, json: manifest });
      },
      { times: 1 },
    );
    if (!missingAssets) {
      await routeGameAsset(page, "assets/art/atlases/hero.json", async (route) => {
        const response = await route.fetch();
        const atlas = await response.json();
        atlas.frames = Object.fromEntries(Object.entries(atlas.frames).slice(0, 1));
        await route.fulfill({ response, json: atlas });
      });
    }

    await expectAssetFailureAndReload(page);
  });
}

test("素材清單逾時可重新載入，等待與失敗期間不計入試玩時間", async ({ page }) => {
  await pauseHuntClock(page);
  await page.route("**/runtime-assets.json", () => {}, { times: 1 });
  const manifestRequested = page.waitForRequest("**/runtime-assets.json");
  await page.goto("./?playtest");
  await enterTownButton(page).click();
  await page.clock.runFor(100);
  await manifestRequested;
  await expect(page.getByRole("progressbar", { name: "正在載入素材" })).toBeVisible();

  await page.clock.fastForward(30_000);
  await expect(page.getByText("素材載入失敗", { exact: true })).toBeVisible();
  await page.clock.fastForward(15_000);
  await page.getByRole("button", { name: "重新載入" }).click();
  await enterTownButton(page).click();
  await page.clock.runFor(100);

  const timer = page.getByText(/^遊玩時間 /);
  await expect(timer).toHaveText("遊玩時間 00:00");
  await page.clock.runFor(1000);
  await expect(timer).toHaveText("遊玩時間 00:01");
});
