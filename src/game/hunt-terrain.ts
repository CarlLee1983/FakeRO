import type Phaser from "phaser";
import type { HuntGround } from "../domain/hunting-ground";
import { meadow } from "../domain/meadow";
import { abandonedMine } from "../domain/mine";
import { sunkenTemple } from "../domain/temple";

export function drawHuntTerrain(add: Phaser.GameObjects.GameObjectFactory, ground: HuntGround) {
  const { id, world, entrance } = ground;
  const floor = add.tileSprite(0, 0, world.width, world.height, `${id}/tile-0`).setOrigin(0);
  // The frozen asset palette has warm greens. Shift these at render time.
  if (id === meadow.id) floor.setTint(0xeaffec);
  if (id === sunkenTemple.id) floor.setTint(0x96d0ff);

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
    const prop = add.image(x, y, `${id}/prop-${width}x${height}`).setOrigin(0);
    if (id === sunkenTemple.id) prop.setTint(0xa8e0ff);
  }

  add
    .text(entrance.x + entrance.width / 2, entrance.y + 34, "入口安全區", {
      color: "#ffedb0",
      fontFamily: "system-ui",
      fontSize: "22px",
    })
    .setOrigin(0.5);
}
