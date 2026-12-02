import { expect, test } from "@playwright/test";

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
  await page.route("**/assets/art/atlases/hero.json", async (route) => {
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
  { path: "art/atlases/hero.png", failure: "圖片連線中斷" },
  { path: "art/atlases/hero.json", failure: "atlas 資料不存在", status: 404 },
  { path: "art/atlases/hero.json", failure: "atlas 資料損壞", body: "{" },
  { path: "audio/pickup.wav", failure: "音效無法解碼", body: "broken wav" },
]) {
  test(`${failure}時顯示錯誤，重新載入後可以進城鎮`, async ({ page }) => {
    await page.route(
      `**/assets/${path}`,
      (route) =>
        body !== undefined || status !== undefined
          ? route.fulfill({ status: status ?? 200, body })
          : route.abort(),
      { times: 1 },
    );

    await page.goto("./");
    const error = page.getByText("素材載入失敗", { exact: true });
    const town = page.getByRole("heading", { name: "風車鎮" });
    await expect(error).toHaveRole("alert");
    await expect(error).toBeVisible();
    await expect(town).toHaveCount(0);

    const reloaded = page.waitForEvent("framenavigated", (frame) => frame === page.mainFrame());
    await page.getByRole("button", { name: "重新載入" }).click();
    await reloaded;
    expect(
      await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.toJSON().type),
    ).toBe("reload");
    await expect(town).toBeVisible();
    await expect(error).toHaveCount(0);
  });
}
