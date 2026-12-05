import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { oldBlade, redPotion } from "../../src/domain/items";
import { abandonedMine, caveBat } from "../../src/domain/mine";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { collectNearbyDrops } from "./hunt-pickup";
import { readHuntProbe } from "./hunt-probe";
import { starterSave } from "./saved-character";

const save = {
  ...starterSave,
  baseLevel: 3,
  baseExperience: 0,
  jobLevel: 1,
  jobExperience: 0,
  stats: { str: 9, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  money: 0,
  equipped: { ...starterSave.equipped, weapon: 1, armor: null },
  nextEquipmentId: 2,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 3 },
    cards: {},
    equipment: [{ id: 1, kindId: oldBlade.id, refine: 0, sockets: [] }],
  },
} satisfies CharacterSaveV4;

let fixtureBundle: Buffer | undefined;

for (const route of [
  { name: "左", direction: -1 },
  { name: "右", direction: 1 },
] as const) {
  test(`由礦柱${route.name}側通道深入，舊刀普攻擊倒穴蝠並拾取皮甲［1］，再走回城鎮`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1200, height: 800 });
    await pauseHuntClock(page);
    await page.addInitScript((character) => {
      if (!localStorage.getItem("fakero:save")) {
        localStorage.setItem("fakero:save", JSON.stringify(character));
      }
    }, save);
    fixtureBundle ??= execFileSync(
      "bun",
      [
        "build",
        fileURLToPath(new URL("./fixtures/mine-bat.ts", import.meta.url)),
        "--target=browser",
      ],
      { maxBuffer: 8 * 1024 * 1024 },
    );
    await page.route(
      "**/assets/index-*.js",
      (route) => route.fulfill({ contentType: "text/javascript", body: fixtureBundle }),
      { times: 1 },
    );
    await page.goto("./?e2e");
    await page.clock.runFor(500);

    const mine = page.getByRole("region", { name: "廢棄礦坑" });
    await expect(mine.getByText("礦甲蟲、穴蝠")).toBeVisible();
    await expect(mine.getByText(/礦石.*皮甲［1］/)).toBeVisible();
    await mine.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
    await page.clock.runFor(100);
    const returnButton = page.getByRole("button", { name: "返回城鎮" });
    await expect(returnButton).toBeVisible();

    const walk = async (waypoint: { x: number; y: number }) => {
      const { player } = await readHuntProbe(page);
      await clickWorldPoint(page, abandonedMine, player.world, waypoint);
      const distance = Math.hypot(waypoint.x - player.world.x, waypoint.y - player.world.y);
      await page.clock.runFor(
        Math.ceil((1000 * distance) / abandonedMine.playerMovementSpeed) + 300,
      );
      const { player: arrived } = await readHuntProbe(page);
      expect(
        Math.hypot(waypoint.x - arrived.world.x, waypoint.y - arrived.world.y),
        JSON.stringify({ waypoint, arrived: arrived.world }),
      ).toBeLessThan(12);
    };
    const passageX = 800 + route.direction * 190;
    for (const waypoint of [
      { x: passageX, y: 860 },
      { x: passageX, y: 760 },
      { x: passageX, y: 560 },
      { x: passageX, y: 376 },
      { x: passageX + route.direction * 160, y: 376 },
    ]) {
      await walk(waypoint);
    }
    await expect(returnButton).toBeHidden();

    const {
      player: { canvas: player },
      monsters,
    } = await readHuntProbe(page);
    const bats = monsters.filter(
      ({ kind, onScreen, animation }) =>
        kind === caveBat.id && onScreen && animation.key !== "death",
    );
    const distance = ({ x, y }: { x: number; y: number }) => Math.hypot(x - player.x, y - player.y);
    const [bat] = bats.sort((a, b) => distance(a.canvas) - distance(b.canvas));
    if (!bat) throw new Error("找不到穴蝠");
    await clickCanvas(page, bat.canvas);

    const notice = page.getByRole("status");
    await page.clock.runFor(600);
    await expect(notice).not.toHaveText("拾取稀有物品 皮甲［1］");
    for (let strike = 0; strike < 8; strike += 1) {
      await page.clock.runFor(500);
      await collectNearbyDrops(page, false);
      if ((await notice.allTextContents())[0] === "拾取稀有物品 皮甲［1］") break;
    }
    await expect(notice).toHaveText("拾取稀有物品 皮甲［1］");

    // Return through the same side of the pillar, keeping each click above the shortcut bar.
    for (const y of [376, 496, 616, 736, 856]) {
      await walk({ x: passageX, y });
    }
    await walk({ x: 800, y: 976 });
    await walk(abandonedMine.arrival);
    await expect(returnButton).toBeVisible();
    await returnButton.click();
    await page.reload();
    await page.getByRole("button", { name: "裝備工作桌" }).click();
    await page.getByRole("button", { name: "+0 皮甲［1］ #2", exact: true }).click();
    const armor = page.getByRole("region", { name: "+0 皮甲［1］ #2" });
    const candidate = armor.getByRole("region", { name: "換穿後" });
    await expect(candidate.getByText("空洞")).toBeVisible();
    await expect(candidate.getByText("+3", { exact: true })).toBeVisible();
    await expect(armor.getByText("1 → 4")).toBeVisible();
  });
}
