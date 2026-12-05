import Phaser from "phaser";
import type { HuntGround } from "../domain/hunting-ground";
import { ironGuardTrialGround } from "../domain/iron-guard-trial";
import { meadow } from "../domain/meadow";
import { abandonedMine } from "../domain/mine";
import { sunkenTemple } from "../domain/temple";
import { huntCameraBorderPx } from "./hunt-camera";
import { sceneryByField } from "./scenery-data";
import { buildScenery } from "./scenery-layout";

// Cache a colored copy so Canvas and WebGL use the same texels.
function colorTexture(textures: Phaser.Textures.TextureManager, key: string, color: string) {
  const coloredKey = `${key}:colored`;
  if (textures.exists(coloredKey)) return coloredKey;

  const source = textures.get(key).getSourceImage();
  if (!(source instanceof HTMLImageElement)) throw new Error(`Expected terrain image ${key}`);
  const canvas = document.createElement("canvas");
  canvas.width = source.naturalWidth;
  canvas.height = source.naturalHeight;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("無法建立獵場素材的畫布");
  context.drawImage(source, 0, 0);
  context.globalCompositeOperation = "multiply";
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = "destination-in";
  context.drawImage(source, 0, 0);
  context.globalCompositeOperation = "source-over";
  textures.addCanvas(coloredKey, canvas);
  return coloredKey;
}

type TerrainScene = Pick<Phaser.Scene, "add" | "renderer" | "textures">;

// Keep flat terrain below any upright scenery, even in the camera border.
const floorDepth = -huntCameraBorderPx - 2;
const flatSceneryDepth = floorDepth + 1;

const borderPlaceholderByField: Readonly<Record<string, number>> = {
  [meadow.id]: 0x5a7348,
  [ironGuardTrialGround.id]: 0x5a7348,
  [abandonedMine.id]: 0x6b5544,
  [sunkenTemple.id]: 0x3d5c56,
};

function drawBorderStrip(
  add: Phaser.GameObjects.GameObjectFactory,
  { width, height }: HuntGround["world"],
  color: number,
) {
  const pad = huntCameraBorderPx;
  const band = add.graphics().setDepth(floorDepth);
  band.fillStyle(color, 1);
  band.fillRect(-pad, -pad, width + 2 * pad, pad);
  band.fillRect(-pad, height, width + 2 * pad, pad);
  band.fillRect(-pad, 0, pad, height);
  band.fillRect(width, 0, pad, height);
}

function addFloor(
  { add, renderer, textures }: TerrainScene,
  { width, height }: HuntGround["world"],
  key: string,
) {
  const before = renderer.type === Phaser.CANVAS ? new Set(textures.getTextureKeys()) : undefined;
  const floor = add.tileSprite(0, 0, width, height, key).setOrigin(0).setDepth(floorDepth);
  if (!before) return;

  // Canvas TileSprite registers its display canvas under a new key. Its own
  // teardown leaves that texture in the manager, so release it after destruction.
  const displayKeys = textures.getTextureKeys().filter((candidate) => {
    if (before.has(candidate)) return false;
    const texture = textures.get(candidate);
    return (
      texture instanceof Phaser.Textures.CanvasTexture &&
      texture.width === width &&
      texture.height === height
    );
  });
  const [displayKey] = displayKeys;
  if (displayKey && displayKeys.length === 1) {
    floor.once(Phaser.GameObjects.Events.DESTROY, () => {
      if (textures.exists(displayKey)) textures.remove(displayKey);
    });
  }
}

export function drawHuntTerrain(scene: TerrainScene, ground: HuntGround) {
  const { add, textures } = scene;
  const { id, world } = ground;
  const borderColor = borderPlaceholderByField[id];
  if (borderColor !== undefined) drawBorderStrip(add, world, borderColor);
  const floorField = id === ironGuardTrialGround.id ? meadow.id : id;
  const floorKey = `${floorField}/tile-0`;
  // The frozen asset palette has warm greens. Shift them as the texture enters the scene.
  const floorColor =
    floorField === meadow.id ? "#eaffec" : id === sunkenTemple.id ? "#96d0ff" : undefined;
  const floor = floorColor ? colorTexture(textures, floorKey, floorColor) : floorKey;
  addFloor(scene, world, floor);

  const data = sceneryByField[id];
  if (data) {
    for (const fragment of buildScenery(ground, data)) {
      const propKey = fragment.materialKey;
      const prop = id === sunkenTemple.id ? colorTexture(textures, propKey, "#a8e0ff") : propKey;
      const texture = textures.get(prop).getSourceImage();
      const artHeight =
        texture instanceof HTMLImageElement
          ? texture.naturalHeight
          : (texture as HTMLCanvasElement).height;
      const y =
        fragment.layer === "upright" ? fragment.y + fragment.height - artHeight : fragment.y;
      const depth = fragment.layer === "flat" ? flatSceneryDepth : fragment.sortY;
      add.image(fragment.x, y, prop).setOrigin(0).setDepth(depth);
    }
  }
}
