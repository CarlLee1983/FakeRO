import type { Page } from "@playwright/test";

// Advance through the entrance into grass rat pursuit range with diagonal input.
export const diagonalWalkMs = 875;
export const combatMs = 2000;

export async function pauseHuntClock(page: Page) {
  const start = new Date("2026-01-01T00:00:00Z");
  await page.clock.install({ time: start });
  await page.clock.pauseAt(start.getTime() + 60_000);
}
