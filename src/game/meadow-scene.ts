import Phaser from "phaser";

const world = { width: 1600, height: 1200 };
const entrance = { x: 80, y: 506, width: 240, height: 188 };
const movementSpeed = 220;

const walls = [
  { x: 576, y: 460, width: 448, height: 280 },
  { x: 1248, y: 786, width: 112, height: 88 },
  { x: 1088, y: 280, width: 108, height: 96 },
];

export const meadowSceneKey = "meadow";

export class MeadowScene extends Phaser.Scene {
  private player!: Phaser.Types.Physics.Arcade.ImageWithDynamicBody;
  private keyboard?: Record<"up" | "left" | "down" | "right", Phaser.Input.Keyboard.Key>;
  private readonly direction = new Phaser.Math.Vector2();

  constructor(private readonly setAtEntrance: (value: boolean) => void) {
    super(meadowSceneKey);
  }

  create(): void {
    this.physics.world.setBounds(0, 0, world.width, world.height);
    this.cameras.main.setBounds(0, 0, world.width, world.height);
    this.drawMeadow();

    this.player = this.physics.add
      .image(entrance.x + entrance.width / 2, entrance.y + entrance.height / 2, "__WHITE")
      .setDisplaySize(26, 26)
      .setTint(0xffedb0)
      .setDepth(1)
      .setCollideWorldBounds(true);

    for (const { x, y, width, height } of walls) {
      const wall = this.physics.add.staticBody(x, y, width, height);
      this.physics.add.collider(this.player, wall);
    }

    const keyboard = this.input.keyboard;
    const { W, A, S, D } = Phaser.Input.Keyboard.KeyCodes;
    if (keyboard) {
      this.keyboard = {
        up: keyboard.addKey(W),
        left: keyboard.addKey(A),
        down: keyboard.addKey(S),
        right: keyboard.addKey(D),
      };
    }

    this.cameras.main.startFollow(this.player);
    this.setAtEntrance(true);
  }

  update(): void {
    if (this.keyboard) {
      const { up, left, down, right } = this.keyboard;
      this.direction
        .set(Number(right.isDown) - Number(left.isDown), Number(down.isDown) - Number(up.isDown))
        .normalize()
        .scale(movementSpeed);
      this.player.setVelocity(this.direction.x, this.direction.y);
    }

    const { x, y } = this.player;
    this.setAtEntrance(
      x >= entrance.x &&
        x <= entrance.x + entrance.width &&
        y >= entrance.y &&
        y <= entrance.y + entrance.height,
    );
  }

  private drawMeadow(): void {
    this.add.rectangle(0, 0, world.width, world.height, 0x5d7954).setOrigin(0);

    const terrain = this.add.graphics();
    terrain.fillStyle(0xa68e65).fillRoundedRect(112, 120, 1376, 960, 180);
    terrain.fillStyle(0x718e5f).fillRoundedRect(288, 252, 1024, 696, 112);
    terrain.fillStyle(0x8a9e68).fillRoundedRect(344, 292, 676, 144, 56);
    terrain.fillRoundedRect(552, 766, 648, 144, 56);
    terrain
      .fillStyle(0x31574a)
      .fillRoundedRect(entrance.x, entrance.y, entrance.width, entrance.height, 16);
    terrain
      .lineStyle(3, 0xffedb0)
      .strokeRoundedRect(entrance.x, entrance.y, entrance.width, entrance.height, 16);

    for (const { x, y, width, height } of walls) {
      terrain.fillStyle(0x354b39).fillRect(x, y, width, height);
      terrain.fillStyle(0x456047).fillRect(x + 8, y + 8, width - 16, height - 16);
    }

    this.add
      .text(entrance.x + entrance.width / 2, entrance.y + 34, "入口安全區", {
        color: "#ffedb0",
        fontFamily: "system-ui",
        fontSize: "22px",
      })
      .setOrigin(0.5);
  }
}
