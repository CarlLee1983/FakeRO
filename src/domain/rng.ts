export interface Rng {
  /** Uniform draw in [0, 1). */
  next(): number;
}

export const systemRng: Rng = { next: () => Math.random() };

export function seededRng(seed: number): Rng {
  return {
    // Mulberry32 uses 32-bit integer arithmetic.
    next() {
      seed = (seed + 0x6d2b79f5) | 0;
      let mixed = Math.imul(seed ^ (seed >>> 15), seed | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
    },
  };
}

export function rngForSeed(value: string | null): Rng {
  const seed = value?.trim() ? Number(value) : NaN;
  return Number.isSafeInteger(seed) ? seededRng(seed) : systemRng;
}
