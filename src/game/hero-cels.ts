import type { CelAnchor } from "./paper-doll";

export interface HeroCel {
  readonly width: number;
  readonly height: number;
  readonly anchor: CelAnchor;
}

const cels = new Map<string, HeroCel>();

export function installHeroCels(
  frames: Record<string, { frame?: { w?: number; h?: number }; anchor?: CelAnchor }>,
) {
  cels.clear();
  for (const [key, value] of Object.entries(frames)) {
    cels.set(key, {
      width: value.frame?.w ?? 0,
      height: value.frame?.h ?? 0,
      anchor: value.anchor ?? {},
    });
  }
}

export function heroCel(key: string): HeroCel | undefined {
  return cels.get(key);
}
