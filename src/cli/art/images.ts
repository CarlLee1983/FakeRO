import sharp from "sharp";
import { z } from "zod";

export const positiveInt = z.int().positive();
export const sheetName = z.string().regex(/^[a-z0-9][a-z0-9-]*\.png$/);
export const assetId = z.string().regex(/^[a-z0-9][a-z0-9-]*$/);
// The ground extension follows the original swatches in palette.json.
export const basePaletteSize = 32;
export const paletteSchema = z
  .array(z.string().regex(/^#[0-9A-F]{6}$/))
  .length(41)
  .refine((colors) => new Set(colors).size === colors.length, "Expected 41 distinct colors");

export type RGB = readonly [number, number, number];
export type Image = { data: Buffer; width: number; height: number };
export type Rect = { left: number; top: number; width: number; height: number };

export function color(hex: string): RGB {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

export async function readImage(path: string): Promise<Image> {
  const { data, info } = await sharp(path)
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

export function readPixel(data: Buffer, offset: number): RGB {
  return [data.readUInt8(offset), data.readUInt8(offset + 1), data.readUInt8(offset + 2)];
}

function raw({ data, width, height }: Image) {
  return sharp(data, { raw: { width, height, channels: 4 } });
}

export function png(image: Image) {
  return raw(image).png().toBuffer();
}

export async function resize(image: Image, width: number, height: number): Promise<Image> {
  const data = await raw(image)
    .resize(width, height, { fit: "fill", kernel: "lanczos3" })
    .raw()
    .toBuffer();
  return { data, width, height };
}

export function canvas(width: number, height: number): Image {
  return { data: Buffer.alloc(width * height * 4), width, height };
}

export function blit(source: Image, destination: Image, x: number, y: number) {
  for (let row = 0; row < source.height; row++) {
    const start = row * source.width * 4;
    source.data.copy(
      destination.data,
      ((row + y) * destination.width + x) * 4,
      start,
      start + source.width * 4,
    );
  }
}

export function crop(source: Image, rect: Rect): Image {
  const result = canvas(rect.width, rect.height);
  for (let y = 0; y < rect.height; y++) {
    const start = ((y + rect.top) * source.width + rect.left) * 4;
    source.data.copy(result.data, y * rect.width * 4, start, start + rect.width * 4);
  }
  return result;
}

export function removeMagenta({ data }: Image) {
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = readPixel(data, i);
    // Also key the nearly magenta edge pixels in image generations.
    if (r > 170 && b > 170 && g < 110) data.fill(0, i, i + 4);
  }
}

export function unionBounds(images: Image[], label: string): Rect {
  let left = Infinity;
  let top = Infinity;
  let right = 0;
  let bottom = 0;
  for (const image of images) {
    let visible = false;
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        if (!image.data[(y * image.width + x) * 4 + 3]) continue;
        visible = true;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + 1);
        bottom = Math.max(bottom, y + 1);
      }
    }
    if (!visible) throw new Error(`${label}: blank source frame`);
  }
  return { left, top, width: right - left, height: bottom - top };
}

export function colorDistance([r1, g1, b1]: RGB, [r2, g2, b2]: RGB) {
  return (r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2;
}

export function quantize(image: Image, palette: RGB[]) {
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    if (data.readUInt8(i + 3) <= 110) {
      data.fill(0, i, i + 4);
      continue;
    }
    const pixel = readPixel(data, i);
    let bestDistance = Infinity;
    for (const [r, g, b] of palette) {
      const distance = colorDistance(pixel, [r, g, b]);
      if (distance >= bestDistance) continue;
      bestDistance = distance;
      data.set([r, g, b, 255], i);
    }
  }
}

export function outline(image: Image): Image {
  const padded = canvas(image.width + 2, image.height + 2);
  const ink = color("#220B20");
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (!image.data[(y * image.width + x) * 4 + 3]) continue;
      for (let dy = 0; dy < 3; dy++) {
        for (let dx = 0; dx < 3; dx++) {
          padded.data.set([...ink, 255], ((y + dy) * padded.width + x + dx) * 4);
        }
      }
    }
  }
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const offset = (y * image.width + x) * 4;
      if (image.data[offset + 3]) {
        const target = ((y + 1) * padded.width + x + 1) * 4;
        image.data.copy(padded.data, target, offset, offset + 4);
      }
    }
  }
  return padded;
}

export function checkPixels(image: Image, palette: RGB[], label: string, opaque = false) {
  const colors = new Set(palette.map((rgb) => rgb.join(",")));
  for (let i = 0; i < image.data.length; i += 4) {
    const alpha = image.data.readUInt8(i + 3);
    if (!opaque && alpha === 0) continue;
    if (alpha !== 255)
      throw new Error(`${label}: expected ${opaque ? "opaque" : "binary alpha"} pixels`);
    if (!colors.has(readPixel(image.data, i).join(","))) {
      const pixel = i / 4;
      throw new Error(
        `${label}: color outside the frozen palette at ${pixel % image.width},${Math.floor(pixel / image.width)}`,
      );
    }
  }
}
