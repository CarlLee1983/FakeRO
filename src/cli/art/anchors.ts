import type { Image } from "./images";

export interface AnchorPoint {
  readonly x: number;
  readonly y: number;
}

/** 身體格錨點。角度 0 朝東，每加 1 順時針 45°，共 8 個預先畫好的角度。 */
export interface StandingAnchor {
  readonly hand: AnchorPoint;
  readonly head: AnchorPoint;
  readonly weaponAngle: number;
  readonly weaponInFront: boolean;
  readonly shieldInFront: boolean;
}

/** 坐姿只記頭的位置。 */
export interface SittingAnchor {
  readonly head: AnchorPoint;
}

const facingAngle: Record<string, number> = {
  south: 2,
  "south-east": 1,
  east: 0,
  "north-east": 7,
  north: 6,
};

interface Pixel {
  readonly x: number;
  readonly y: number;
}

function opaquePixels(image: Image): Pixel[] {
  const pixels: Pixel[] = [];
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4 + 3] === 0) continue;
      pixels.push({ x, y });
    }
  }
  if (pixels.length === 0) throw new Error("cannot guess an anchor on a blank frame");
  return pixels;
}

function pick(pixels: readonly Pixel[], score: (pixel: Pixel) => number): AnchorPoint {
  let best = pixels[0] as Pixel;
  let bestScore = score(best);
  for (const pixel of pixels) {
    const value = score(pixel);
    if (value >= bestScore) continue;
    best = pixel;
    bestScore = value;
  }
  return { x: best.x, y: best.y };
}

function guessHead(image: Image): AnchorPoint {
  const pixels = opaquePixels(image);
  const bandTop = image.height * 0.35;
  const band = pixels.filter((pixel) => pixel.y < bandTop);
  const candidates = band.length > 0 ? band : pixels.filter((pixel) => pixel.y === pixels[0]?.y);
  const center = candidates.reduce((sum, pixel) => sum + pixel.x, 0) / candidates.length;
  return pick(candidates, (pixel) => Math.abs(pixel.x - center) * 1000 + pixel.y);
}

function weaponOnImageRight(direction: string): boolean {
  return direction === "east" || direction === "south-east" || direction === "north-east";
}

function guessHand(image: Image, direction: string): AnchorPoint {
  const pixels = opaquePixels(image);
  const bandTop = image.height * 0.45;
  const bandBottom = image.height * 0.8;
  const band = pixels.filter((pixel) => pixel.y >= bandTop && pixel.y < bandBottom);
  const candidates = band.length > 0 ? band : pixels;
  const mid = (bandTop + bandBottom) / 2;
  const towardRight = weaponOnImageRight(direction);
  return pick(
    candidates,
    (pixel) => (towardRight ? -pixel.x : pixel.x) * 1000 + Math.abs(pixel.y - mid),
  );
}

function weaponAngle(direction: string, action: string, index: number): number {
  if (action === "death") return 4;
  const base = facingAngle[direction] ?? 0;
  return action === "attack" ? (base + index) % 8 : base;
}

export function isStandingAnchor(anchor: StandingAnchor | SittingAnchor): anchor is StandingAnchor {
  return "weaponAngle" in anchor;
}

export function guessStandingAnchor(
  image: Image,
  direction: string,
  action: string,
  index: number,
): StandingAnchor {
  return {
    hand: guessHand(image, direction),
    head: guessHead(image),
    weaponAngle: weaponAngle(direction, action, index),
    weaponInFront: direction === "south" || direction === "south-east" || direction === "east",
    shieldInFront: direction === "south" || direction === "south-east",
  };
}

export function guessSittingAnchor(image: Image): SittingAnchor {
  return { head: guessHead(image) };
}
