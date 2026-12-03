import { expect, type Page, test } from "@playwright/test";
import { grassRatCard, mineBlade, redPotion } from "../../src/domain/items";
import { meadow as meadowGround, type Point, thornBee } from "../../src/domain/meadow";
import { abandonedMine } from "../../src/domain/mine";
import type { CharacterSaveV2 } from "../../src/domain/save-format";
import type { HuntSceneSnapshot } from "../../src/game/hunt-probe";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

const save = {
  schemaVersion: 2,
  baseLevel: 2,
  baseExperience: 0,
  jobLevel: 2,
  jobExperience: 0,
  money: 9,
  equipped: { weapon: 2, armor: null },
  nextEquipmentId: 4,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 3 },
    cards: { [grassRatCard.id]: 2 },
    equipment: [
      { id: 2, kindId: mineBlade.id, refine: 2, sockets: [grassRatCard.id] },
      { id: 3, kindId: mineBlade.id, refine: 0, sockets: [null] },
    ],
  },
} satisfies CharacterSaveV2;

async function openHuntPlaytest(page: Page, character = save) {
  await pauseHuntClock(page);
  // Reproduce drops without installing a production test hook.
  await page.addInitScript(() => {
    let seed = 1;
    Math.random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return ((seed >>> 0) / 2 ** 32) * 0.08;
    };
  });
  await page.goto("./?e2e");
  await page.evaluate(
    (data) => localStorage.setItem("fakero:save", data),
    JSON.stringify(character),
  );
  await page.reload();
}

test("狩獵拾取短刀後死亡回城，重開保留兩把礦刀並接續發號", async ({ page }, info) => {
  test.setTimeout(120_000);
  await openHuntPlaytest(page);

  const meadow = page.getByRole("region", { name: "風車草原" });
  const pickup = page.getByRole("status");
  const southBank = { x: 225, y: 825 };
  const eastBank = { x: 900, y: 825 };
  const farBank = { x: 1080, y: 825 };

  async function walkMeadow(from: Point, destination: Point, ms: number) {
    await clickWorldPoint(page, meadowGround, from, destination);
    await page.clock.runFor(ms);
  }

  async function huntBee() {
    await page.clock.runFor(100);
    await meadow.getByRole("button", { name: "出發前往風車草原" }).click();
    await page.clock.runFor(100);
    await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();
    await walkMeadow(meadowGround.arrival, southBank, 1200);
    await walkMeadow(southBank, eastBank, 3200);
    await walkMeadow(eastBank, farBank, 1000);
    const {
      monsters,
      player: { canvas: player },
    } = await readHuntProbe(page);
    const [bee] = monsters
      .filter(
        ({ kind, onScreen, animation }) =>
          kind === thornBee.id && onScreen && animation.key !== "death",
      )
      .map(({ canvas }) => canvas)
      .sort(
        (a, b) =>
          Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y),
      );
    if (!bee) throw new Error("找不到刺蜂");
    await clickCanvas(page, bee);
    await page.clock.runFor(2600);
    await expect(pickup).toHaveText("拾取稀有物品 短刀");
  }

  await expect(meadow.getByText("鼠尾、草鼠卡、蜂針、短刀")).toBeVisible();
  await huntBee();
  await test.step("回城後到礦坑，讓入口外的兩隻礦甲蟲擊倒角色", async () => {
    const { player } = await readHuntProbe(page);
    // Head west past the drop location, then go around the southwest corner of the pillar.
    await clickCanvas(page, { x: 90, y: player.canvas.y });
    await page.clock.runFor(2300);
    const midBank = await readHuntProbe(page);
    await clickCanvas(page, { x: 150, y: midBank.player.canvas.y - 55 });
    await page.clock.runFor(2100);
    const { entrance } = await readHuntProbe(page);
    await clickCanvas(page, { x: 270, y: entrance.y });
    await page.clock.runFor(1400);
    await page.getByRole("button", { name: "返回城鎮" }).click();
    await page.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
    await page.clock.runFor(100);
    await clickWorldPoint(page, abandonedMine, abandonedMine.arrival, { x: 800, y: 870 });
    await page.clock.runFor(1200);
    await page.keyboard.press("F1");
    let frame = await readHuntProbe(page);
    for (let elapsed = 0; elapsed < 24_000 && frame.healthRatio > 0.01; elapsed += 100) {
      await page.clock.runFor(100);
      frame = await readHuntProbe(page);
    }
    expect(frame.healthRatio).toBeLessThanOrEqual(0.01);

    // Both injured beetles are already close enough to connect at the end of their windup.
    for (
      let elapsed = 0;
      elapsed < 1_300 && !frame.monsters.some(({ windup }) => windup);
      elapsed += 16
    ) {
      await page.clock.runFor(16);
      frame = await readHuntProbe(page);
    }
    expect(frame.monsters.some(({ windup }) => windup?.kind === "charge")).toBe(true);
    await page.clock.runFor(768);
    await page.keyboard.press("F1");
    const castAt = await page.evaluate(() => performance.now());
    await page.clock.runFor(16);
    const cast = await readHuntProbe(page);
    expect(cast.player.animation).toEqual({ key: "attack", frame: 0 });
    expect(cast.healthRatio).toBeLessThanOrEqual(0.01);
    expect(cast.damageNumbers).toHaveLength(0);

    const town = page.getByRole("heading", { name: "風車鎮" });
    const atCastAge = async (age: number) => {
      const now = await page.evaluate(() => performance.now());
      await page.clock.runFor(age - (now - castAt));
    };
    // Read the existing probe synchronously when the real overlay is attached.
    await page.evaluate(() => {
      const host = document.querySelector(".game-canvas");
      if (!host) throw new Error("找不到遊戲容器");
      const append = host.append;
      host.append = (...nodes) => {
        append.apply(host, nodes);
        for (const node of nodes) {
          if (
            !(node instanceof HTMLCanvasElement) ||
            !node.classList.contains("hero-death-overlay")
          ) {
            continue;
          }
          Reflect.deleteProperty(host, "append");
          node.dataset.terminalHuntProbe = JSON.stringify(window.__huntProbe?.() ?? null);
          node.dataset.townAtHandoff = String(document.querySelector(".town") !== null);
        }
      };
    });
    // Observe the first town frame after the last live hunt frame.
    let beforeHandoff = cast;
    for (let elapsed = 16; elapsed < 96 && !(await town.isVisible()); elapsed += 16) {
      beforeHandoff = await readHuntProbe(page);
      await page.clock.runFor(16);
    }
    await expect(town).toBeVisible();
    expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
    const overlay = page.locator("canvas.hero-death-overlay");
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveAttribute("data-town-at-handoff", "false");
    const terminal = JSON.parse(
      (await overlay.getAttribute("data-terminal-hunt-probe")) ?? "null",
    ) as HuntSceneSnapshot | null;
    const attackers = beforeHandoff.monsters.filter(
      ({ id, windup }) =>
        windup?.kind === "charge" &&
        terminal?.monsters.some((monster) => monster.id === id && monster.windup === null),
    );
    expect(attackers).toHaveLength(1);
    const attacker = terminal?.monsters.find(({ id }) => id === attackers[0]?.id);
    if (!attacker) throw new Error("找不到致死攻擊的礦甲蟲");
    expect(attacker.animation).toEqual({ key: "attack", frame: 1 });
    expect(attacker.facing).toBe(attackers[0]?.facing);
    expect(terminal?.player.animation).toEqual({ key: "death", frame: 0 });
    expect(terminal?.damageNumbers).toContainEqual({
      target: "player",
      value: 11,
      appearedAtMs: terminal?.timeMs,
    });
    const sampleOverlay = () =>
      overlay.evaluate((element: HTMLCanvasElement) => {
        const context = element.getContext("2d");
        if (!context) throw new Error("無法取樣倒地畫面");
        const { data } = context.getImageData(0, 0, element.width, element.height);
        let damagePixels = 0;
        let hitPixels = 0;
        let flashPixels = 0;
        let visiblePixels = 0;
        const posePixels: number[] = [];
        for (let pixel = 0; pixel < data.length; pixel += 4) {
          const [r, g, b, a] = data.subarray(pixel, pixel + 4);
          if (a) visiblePixels += 1;
          if (a !== 255) continue;
          if (r === 255 && g === 192 && b === 175) damagePixels += 1;
          if (r === 255 && g === 244 && b === 189) hitPixels += 1;
          if (r === 255 && g === 255 && b === 255) flashPixels += 1;
          // These outline colors belong to the hero atlas and cannot come from the number.
          if ((r === 34 && g === 11 && b === 32) || (r === 39 && g === 0 && b === 43)) {
            posePixels.push(pixel);
          }
        }
        return { damagePixels, hitPixels, flashPixels, visiblePixels, pose: posePixels.join(",") };
      });
    if (!terminal) throw new Error("找不到倒地前的場景快照");
    const contactPixels = await overlay.evaluate(
      async (element: HTMLCanvasElement, { attacker, player }) => {
        const context = element.getContext("2d");
        if (!context) throw new Error("無法取樣倒地畫面");
        const loadAtlas = async (name: string) => {
          const path = `assets/art/atlases/${name}`;
          const [metadata, image] = await Promise.all([
            fetch(`${path}.json`).then((response) => response.json()),
            fetch(`${path}.png`).then(async (response) => createImageBitmap(await response.blob())),
          ]);
          return { metadata, image };
        };
        const [beetle, hero] = await Promise.all([loadAtlas("mine-beetle"), loadAtlas("hero")]);
        const reference = document.createElement("canvas");
        reference.width = element.width;
        reference.height = element.height;
        const painter = reference.getContext("2d");
        if (!painter) throw new Error("無法取樣倒地圖集");
        const pixels = (surface: CanvasRenderingContext2D) =>
          new Uint32Array(surface.getImageData(0, 0, element.width, element.height).data.buffer);
        const drawCel = (
          atlas: typeof beetle,
          name: string,
          canvas: Point,
          rotation: number,
          flipX: boolean,
        ) => {
          const { frame, pivot } = atlas.metadata.frames[name];
          painter.save();
          painter.imageSmoothingEnabled = false;
          painter.translate(canvas.x, canvas.y);
          painter.rotate(rotation);
          if (flipX) painter.scale(-1, 1);
          const { x, y, w, h } = frame;
          painter.drawImage(atlas.image, x, y, w, h, -pivot.x * w, -pivot.y * h, w, h);
          painter.restore();
        };
        const beetleRow = attacker.facing === "north" ? "north" : "south";
        const rotation = attacker.facing === "east" ? 0.22 : attacker.facing === "west" ? -0.22 : 0;
        const beetleCel = (index: number) => {
          painter.clearRect(0, 0, reference.width, reference.height);
          drawCel(
            beetle,
            `${beetleRow}/attack/${index}`,
            attacker.canvas,
            rotation,
            attacker.facing === "west",
          );
          return pixels(painter);
        };
        const windup = beetleCel(0);
        const contact = beetleCel(1);
        const recovery = beetleCel(2);
        const heroRow = {
          south: "south",
          southeast: "south-east",
          southwest: "south-east",
          east: "east",
          west: "east",
          north: "north",
          northeast: "north-east",
          northwest: "north-east",
        }[player.facing];
        const heroCels = [0, 1, 2].map((index) => {
          painter.clearRect(0, 0, reference.width, reference.height);
          drawCel(
            hero,
            `${heroRow}/death/${index}`,
            player.canvas,
            0,
            player.facing.endsWith("west"),
          );
          return pixels(painter);
        });
        const rendered = pixels(context);
        beetle.image.close();
        hero.image.close();
        // A contact pixel can cover the fallen hero. Discard it only if another cel has the same color there.
        const matches: [number, number][] = [];
        for (const [index, pixel] of contact.entries()) {
          if (
            pixel >>> 24 === 255 &&
            pixel === rendered[index] &&
            pixel !== windup[index] &&
            pixel !== recovery[index] &&
            heroCels.every((cel) => pixel !== cel[index])
          ) {
            matches.push([index, pixel]);
          }
        }
        return matches;
      },
      { attacker, player: terminal.player },
    );
    const first = await sampleOverlay();
    expect(contactPixels.length).toBeGreaterThan(15);
    expect(first.damagePixels).toBeGreaterThan(12);
    expect(first.hitPixels).toBe(0);
    expect(first.flashPixels).toBe(0);
    const cels = new Set<string>();
    async function recordCel(index: number, pose: string) {
      cels.add(pose);
      const image = await overlay.screenshot({ scale: "css" });
      await info.attach(`hero-death-${index}`, { body: image, contentType: "image/png" });
    }
    await recordCel(0, first.pose);
    await atCastAge(96);
    expect((await sampleOverlay()).hitPixels).toBe(0);
    await atCastAge(128);
    const hit = await sampleOverlay();
    expect(hit.hitPixels).toBeGreaterThan(20);
    expect(hit.flashPixels).toBeGreaterThan(100);
    await info.attach("final-monster-hit", {
      body: await overlay.screenshot({ scale: "css" }),
      contentType: "image/png",
    });
    await atCastAge(208);
    expect((await sampleOverlay()).flashPixels).toBeGreaterThan(100);
    await atCastAge(260);
    const afterFlash = await sampleOverlay();
    const remainingContactPixels = await overlay.evaluate(
      (element: HTMLCanvasElement, contactPixels) => {
        const context = element.getContext("2d");
        if (!context) throw new Error("無法取樣倒地畫面");
        const { data } = context.getImageData(0, 0, element.width, element.height);
        const pixels = new Uint32Array(data.buffer);
        return contactPixels.filter(([index, pixel]) => pixels[index] === pixel).length;
      },
      contactPixels,
    );
    expect(remainingContactPixels).toBe(0);
    expect(afterFlash.hitPixels).toBeGreaterThan(20);
    expect(afterFlash.flashPixels).toBe(0);
    await recordCel(1, afterFlash.pose);
    await atCastAge(380);
    await recordCel(2, (await sampleOverlay()).pose);
    expect(cels.size).toBe(3);

    // The last monster numbers outlive the hero's immediate lethal number.
    await atCastAge(976);
    expect((await sampleOverlay()).visiblePixels).toBeGreaterThan(20);
    await atCastAge(1040);
    await expect(overlay).toHaveCount(0);

    await page.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
    await page.clock.runFor(50);
    await expect(overlay).toHaveCount(0);
    const reentry = await readHuntProbe(page);
    expect(reentry.healthRatio).toBe(1);
    expect(reentry.player.animation.key).toBe("idle");
  });
  await page.reload();

  async function expectBag(blades: string[]) {
    await page.getByRole("button", { name: "裝備工作桌" }).click();
    const worn = page.getByRole("region", { name: "+2 礦刀 #2" });
    await expect(worn.getByRole("region", { name: "目前穿戴" }).getByText("草鼠卡")).toBeVisible();
    await page.getByRole("button", { name: "+0 礦刀 #3", exact: true }).click();
    const spare = page.getByRole("region", { name: "+0 礦刀 #3" });
    await expect(spare.getByRole("region", { name: "換穿後" }).getByText("空洞")).toBeVisible();
    await page.getByRole("button", { name: blades[0], exact: true }).click();
    const picked = page.getByRole("region", { name: blades[0] });
    await expect(picked.getByRole("region", { name: "換穿後" }).getByText("無洞")).toBeVisible();
    await page.getByRole("button", { name: "背包", exact: true }).click();
    const equipment = page.getByRole("list", { name: "裝備" }).getByRole("listitem");
    await expect(equipment).toHaveCount(2 + blades.length);
    await expect(equipment).toContainText(["+2 礦刀 #2 穿戴中", "+0 礦刀 #3", ...blades]);
  }

  await expectBag(["+0 短刀 #4"]);
  await page.getByRole("button", { name: "返回風車鎮" }).click();
  await huntBee();
  await page.reload();
  await expectBag(["+0 短刀 #4", "+0 短刀 #5"]);
});

test("回城時較早的受傷數字繼續播放，並可立即出發", async ({ page }) => {
  // The lower HP makes the second of two staggered charges lethal.
  await openHuntPlaytest(page, { ...save, baseLevel: 1 });
  const depart = page.getByRole("button", { name: "出發前往廢棄礦坑" });
  await depart.click();
  await page.clock.runFor(100);
  const entry = await readHuntProbe(page);
  const beetle = entry.monsters.find(({ id }) => id === 0);
  if (!beetle) throw new Error("找不到入口外的礦甲蟲");
  await clickWorldPoint(page, abandonedMine, entry.player.world, {
    x: beetle.world.x,
    y: beetle.world.y + 35,
  });
  await page.clock.runFor(1400);
  await page.keyboard.press("F1");

  const chargeDamageRatio = 0.11;
  let last = await readHuntProbe(page);
  for (let remaining = 24_000; remaining > 0; ) {
    const oneHitFromDeath = last.healthRatio <= chargeDamageRatio;
    const twoHitsFromDeath = last.healthRatio <= 2 * chargeDamageRatio;
    const chargeWindingUp = last.monsters.some(({ windup }) => windup?.kind === "charge");
    // Coarse steps are shorter than the 800 ms windup. Sample each frame once a pair
    // of charges can be lethal, so the movement input lands between the two hits.
    const step = Math.min(
      remaining,
      oneHitFromDeath || (twoHitsFromDeath && chargeWindingUp) ? 16 : 256,
    );
    remaining -= step;
    await page.clock.runFor(step);
    const frame = await page.evaluate(() => window.__huntProbe?.());
    if (!frame) break;
    if (!oneHitFromDeath && frame.healthRatio <= chargeDamageRatio) {
      // Give the next number a lower origin so the two readable glyphs don't cover each other.
      await clickCanvas(page, { x: frame.player.canvas.x, y: frame.player.canvas.y + 48 });
    }
    last = frame;
  }
  await expect(depart).toBeVisible();
  expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
  expect(last.damageNumbers).toHaveLength(1);
  expect(last.damageNumbers[0]).toMatchObject({ target: "player", value: 11 });
  const overlay = page.locator("canvas.hero-death-overlay");
  await expect(overlay).toBeVisible();
  await page.clock.runFor(176);
  // Once both glyphs finish scaling, movement and rise separate their outer rows.
  // The lethal glyph starts 71 px above the feet, and the earlier one ends 61 px above.
  const { earlierPixels, lethalPixels } = await overlay.evaluate(
    (element: HTMLCanvasElement, footY) => {
      const { width, height } = element;
      const context = element.getContext("2d");
      if (!context) throw new Error("無法取樣倒地畫面");
      const { data } = context.getImageData(0, 0, width, height);
      let earlierPixels = 0;
      let lethalPixels = 0;
      for (let pixel = 0; pixel < data.length; pixel += 4) {
        if (
          data[pixel] !== 255 ||
          data[pixel + 1] !== 192 ||
          data[pixel + 2] !== 175 ||
          data[pixel + 3] !== 255
        )
          continue;
        const row = Math.floor(pixel / 4 / width);
        if (row <= footY - 76) earlierPixels += 1;
        if (row >= footY - 58) lethalPixels += 1;
      }
      return { earlierPixels, lethalPixels };
    },
    last.player.canvas.y,
  );
  expect(lethalPixels).toBeGreaterThan(10);
  expect(earlierPixels).toBeGreaterThan(5);
  await depart.click();
  await page.clock.runFor(50);
  await expect(overlay).toHaveCount(0);
  expect((await readHuntProbe(page)).healthRatio).toBe(1);
});
