import { type Rng, seededRng } from "../domain/rng";

export const systemRng: Rng = { next: () => Math.random() };

export function rngForSeed(value: string | null): Rng {
  const seed = value?.trim() ? Number(value) : NaN;
  return Number.isSafeInteger(seed) ? seededRng(seed) : systemRng;
}
