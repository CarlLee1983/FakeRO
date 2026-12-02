import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { hudRegion } from "./hud-sampler";

let bundle: Buffer | undefined;

export async function expectMonsterPoses(page: Page, kind: string, hasTouch: boolean) {
  bundle ??= execFileSync(
    "bun",
    [
      "build",
      fileURLToPath(new URL("./fixtures/monster-poses.ts", import.meta.url)),
      "--target=browser",
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  const fixture = bundle;
  await page.route("**/monster-poses.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: fixture }),
  );
  await page.route("**/monster-poses.html?*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8">
        <style>body { margin: 0; } #game { width: 100vw; height: 100vh; }
        #step { position: absolute; z-index: 1; }</style>
        <button id="step">切換姿勢</button><div id="game"></div>
        <script type="module" src="./monster-poses.js"></script>`,
    }),
  );
  await page.goto(`./monster-poses.html?kind=${encodeURIComponent(kind)}`);

  const host = page.locator("#game");
  await expect(host).toHaveAttribute("data-ready", "true");
  const control = page.getByRole("button", { name: "切換姿勢" });
  const clip = await hudRegion(page, 360, 188, 240, 142);
  const poses = new Map<string, Buffer>();
  async function check(action: string, facing: string, key: string, frame: number) {
    await control.evaluate((button: HTMLButtonElement, value) => {
      button.value = value;
    }, action);
    if (hasTouch) await control.tap();
    else await control.click();
    const pose: unknown = JSON.parse((await host.getAttribute("data-pose")) ?? "null");
    expect(pose).toMatchObject({ facing, animation: { key, frame } });

    const pixels = await page.screenshot({ clip, scale: "css" });
    const rgb = await sharp(pixels).removeAlpha().raw().toBuffer();
    let drawn = 0;
    for (let offset = 0; offset < rgb.length; offset += 3) {
      if (rgb[offset] !== 25 || rgb[offset + 1] !== 41 || rgb[offset + 2] !== 35) drawn += 1;
    }
    expect(drawn, `${kind} ${facing}/${key}/${frame} pixels above the foot anchor`).toBeGreaterThan(
      60,
    );
    const name = `${facing}/${key}/${frame}`;
    for (const [other, previous] of poses) {
      expect(rgb.equals(previous), `${kind} ${name} versus ${other}`).toBe(false);
    }
    poses.set(name, rgb);
  }

  for (const facing of ["south", "north"]) {
    await check(facing, facing, "idle", 0);
    await check("idle", facing, "idle", 1);
    await check("move", facing, "move", 0);
    for (let frame = 1; frame < 4; frame += 1) {
      await check("stride", facing, "move", frame);
    }
    if (facing === "south") {
      await check("east", "east", "move", 3);
      await check("west", "west", "move", 3);
    }
    await check("windup", facing, "attack", 0);
    await check("contact", facing, "attack", 1);
    await check("recovery", facing, "attack", 2);
    await check("death", facing, "death", 0);
    await check("collapse", facing, "death", 1);
    await check("collapse", facing, "death", 2);
  }
}
