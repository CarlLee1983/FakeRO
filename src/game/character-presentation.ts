import type Phaser from "phaser";
import { refineCharacterCel } from "../../assets/art/character-pixels.mjs";

export const heroPresentationScale = 2;

interface CharacterFrame {
  readonly frame: Phaser.Textures.Frame;
  readonly scale: number;
}

const prepared = new WeakMap<Phaser.Textures.TextureManager, Map<string, CharacterFrame>>();

export function characterRenderFrame(
  textures: Phaser.Textures.TextureManager,
  key: string,
  name: string,
): CharacterFrame {
  const frames = prepared.get(textures) ?? new Map<string, CharacterFrame>();
  prepared.set(textures, frames);
  const id = `${key}/${name}`;
  const cached = frames.get(id);
  if (cached) return cached;

  const original = textures.get(key).get(name);
  const fallback = { frame: original, scale: heroPresentationScale };
  frames.set(id, fallback);

  try {
    const frame = refineFrame(textures, id, original);
    if (frame) {
      const refined = { frame, scale: 1 };
      frames.set(id, refined);
      return refined;
    }
  } catch {
    // Readback and texture creation are optional. Keep the authored cel on a failed attempt.
  }
  return fallback;
}

function refineFrame(
  textures: Phaser.Textures.TextureManager,
  id: string,
  original: Phaser.Textures.Frame,
): Phaser.Textures.Frame | undefined {
  const { cutX, cutY, cutWidth, cutHeight, source, name, customPivot, pivotX, pivotY } = original;
  if (!source.image) return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = cutWidth;
  canvas.height = cutHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return undefined;
  context.drawImage(source.image, cutX, cutY, cutWidth, cutHeight, 0, 0, cutWidth, cutHeight);
  const pixels = context.getImageData(0, 0, cutWidth, cutHeight);
  const refined = refineCharacterCel(pixels.data, cutWidth, cutHeight);
  canvas.width = cutWidth * heroPresentationScale;
  canvas.height = cutHeight * heroPresentationScale;
  context.putImageData(new ImageData(refined, canvas.width, canvas.height), 0, 0);

  const texture = textures.addCanvas(`__character/${id}`, canvas);
  const frame = texture?.add(name, 0, 0, 0, canvas.width, canvas.height);
  if (!frame) return undefined;
  frame.customPivot = customPivot;
  frame.pivotX = pivotX;
  frame.pivotY = pivotY;
  return frame;
}
