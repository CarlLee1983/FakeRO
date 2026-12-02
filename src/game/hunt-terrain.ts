import type Phaser from "phaser";
import type { HuntGround } from "../domain/hunting-ground";
import { meadow } from "../domain/meadow";
import { abandonedMine } from "../domain/mine";
import { sunkenTemple } from "../domain/temple";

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

export function drawHuntTerrain(
  { add, textures }: Pick<Phaser.Scene, "add" | "textures">,
  ground: HuntGround,
) {
  const { id, world, entrance } = ground;
  const floorKey = `${id}/tile-0`;
  // The frozen asset palette has warm greens. Shift them as the texture enters the scene.
  const floorColor = id === meadow.id ? "#eaffec" : id === sunkenTemple.id ? "#96d0ff" : undefined;
  const floor = floorColor ? colorTexture(textures, floorKey, floorColor) : floorKey;
  add.tileSprite(0, 0, world.width, world.height, floor).setOrigin(0);

  const terrain = add.graphics();
  terrain.fillStyle(id === abandonedMine.id ? 0x574953 : 0x8a9e68, 0.2);
  for (const { x, y, width, height } of ground.spawnZones) {
    terrain.fillRoundedRect(x, y, width, height, 40);
  }
  terrain
    .fillStyle(0x31574a)
    .fillRoundedRect(entrance.x, entrance.y, entrance.width, entrance.height, 16);
  terrain
    .lineStyle(3, 0xffedb0)
    .strokeRoundedRect(entrance.x, entrance.y, entrance.width, entrance.height, 16);

  for (const { x, y, width, height } of ground.obstacles) {
    const propKey = `${id}/prop-${width}x${height}`;
    const prop = id === sunkenTemple.id ? colorTexture(textures, propKey, "#a8e0ff") : propKey;
    add.image(x, y, prop).setOrigin(0);
  }

  add
    .text(entrance.x + entrance.width / 2, entrance.y + 34, "入口安全區", {
      color: "#ffedb0",
      fontFamily: "system-ui",
      fontSize: "22px",
    })
    .setOrigin(0.5);
}
