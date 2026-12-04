import type { Page } from "@playwright/test";
import { grassRat } from "../../src/domain/meadow";
import { readHuntProbe } from "./hunt-probe";

export async function waitForRatKill(page: Page) {
  for (let step = 0; step < 40; step += 1) {
    await page.clock.runFor(200);
    const { monsters } = await readHuntProbe(page);
    if (monsters.some(({ kind, animation }) => kind === grassRat.id && animation.key === "death")) {
      return;
    }
  }
  throw new Error("普攻 8 秒後草鼠仍存活");
}
