import type { Page } from "@playwright/test";
import { clickCanvas } from "./hunt-canvas";
import { readHuntProbe } from "./hunt-probe";

export function pickupButton(page: Page) {
  return page.getByRole("button", { name: "拾取", exact: true });
}

export async function collectNearbyDrops(page: Page, touch: boolean) {
  let frame = await readHuntProbe(page);
  for (let remaining = frame.drops.length; remaining > 0; remaining -= 1) {
    const { canvas: player } = frame.player;
    const distance = ({ x, y }: { x: number; y: number }) => Math.hypot(x - player.x, y - player.y);
    const [drop] = [...frame.drops].sort((a, b) => distance(a) - distance(b));
    if (!drop || distance(drop) > 96) return;
    if (touch) await pickupButton(page).tap();
    else await clickCanvas(page, drop);
    await page.clock.runFor(450);
    const next = await readHuntProbe(page);
    if (next.drops.length >= frame.drops.length) return;
    frame = next;
  }
}
