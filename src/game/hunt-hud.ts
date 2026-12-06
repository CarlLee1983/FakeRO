import type Phaser from "phaser";
import { type Character, experienceRequired, levelCurves } from "../domain/character";
import { jobLevelCurve } from "../domain/character-progression";
import type { HuntMonster, HuntState } from "../domain/hunt";
import { gatekeeperHallSouthEdge } from "../domain/temple";

const wood = 0x6b4a2b;
const track = 0xc9b48a;
const healthFill = 0xd8574a;
const jobFill = 0x4fa89a;
const barHeight = 8;
const barWidth = 194;
const panelWidth = 222;

export const hudTextColor = "#4a3020";
export const hudSecondaryTextColor = "#7a5a3a";

export function drawHudPanel(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  graphics
    .fillStyle(0xeedfb8, 0.96)
    .fillRoundedRect(x, y, width, height, 4)
    .lineStyle(2, wood)
    .strokeRoundedRect(x, y, width, height, 4)
    .lineStyle(1, 0xfff6dc)
    .strokeRoundedRect(x + 3, y + 3, width - 6, height - 6, 2);
}

const textStyle = {
  color: hudTextColor,
  fontFamily: "system-ui",
  fontSize: "15px",
};

const gatekeeperBarWidth = 156;

function positionHudPanel(
  panel: Phaser.GameObjects.Container,
  screenX: number,
  screenY: number,
  zoom: number,
): void {
  // Scroll factor zero fixes the scroll offset. Zoom still scales around the camera origin.
  const camera = panel.scene.cameras.main;
  const originX = camera.width * camera.originX;
  const originY = camera.height * camera.originY;
  panel.setPosition(originX + (screenX - originX) / zoom, originY + (screenY - originY) / zoom);
  panel.setScale(1 / zoom);
}

export class GatekeeperHud {
  private readonly panel: Phaser.GameObjects.Container;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;

  constructor(
    scene: Phaser.Scene,
    private readonly respawnDelayMs: number,
  ) {
    this.bar = scene.add.graphics();
    this.label = scene.add.text(0, 3, "", { ...textStyle, fontSize: "18px" });
    this.label.setOrigin(0.5, 0);
    this.panel = scene.add
      .container(scene.scale.gameSize.width / 2, 10, [this.bar, this.label])
      .setScrollFactor(0)
      // Keep the bar above actor sprites (depth ≤ world height ≈ 1200) and
      // world-space attack cues (depth 2001) above the bar.
      .setDepth(1500)
      .setVisible(false);
  }

  setCameraZoom(zoom: number): void {
    positionHudPanel(this.panel, this.panel.scene.scale.gameSize.width / 2, 10, zoom);
  }

  update(monster: HuntMonster | undefined, playerY: number): void {
    const visible = monster !== undefined && playerY < gatekeeperHallSouthEdge;
    this.panel.setVisible(visible);
    if (!visible) return;

    const { health, kind, respawnRemainingMs } = monster;
    const remaining = respawnRemainingMs ?? this.respawnDelayMs;
    const alive = health > 0;
    const progress = alive ? health / kind.health : 1 - remaining / this.respawnDelayMs;
    this.label.setText(alive ? kind.name : `${kind.name}重生 ${Math.ceil(remaining / 1000)} 秒`);
    const left = -gatekeeperBarWidth / 2;
    this.bar.clear();
    drawHudPanel(this.bar, left - 10, 0, gatekeeperBarWidth + 20, 46);
    this.bar
      .fillStyle(track)
      .fillRect(left, 28, gatekeeperBarWidth, barHeight)
      .fillStyle(alive ? healthFill : jobFill)
      .fillRect(left, 28, gatekeeperBarWidth * progress, barHeight);
  }
}

export class HuntHud {
  private readonly panel: Phaser.GameObjects.Container;
  private readonly bars: Phaser.GameObjects.Graphics;
  private readonly health: Phaser.GameObjects.Text;
  private readonly base: Phaser.GameObjects.Text;
  private readonly job: Phaser.GameObjects.Text;
  private readonly potion: Phaser.GameObjects.Text;
  private readonly money: Phaser.GameObjects.Text;
  private readonly sitting: Phaser.GameObjects.Text;
  private drawnHealthRatio = 1;
  private screenY = 386;

  get healthRatio(): number {
    return this.drawnHealthRatio;
  }

  constructor(scene: Phaser.Scene) {
    this.bars = scene.add.graphics();
    this.health = scene.add.text(14, 9, "", textStyle);
    this.base = scene.add.text(14, 45, "", textStyle);
    this.job = scene.add.text(14, 81, "", textStyle);
    this.money = scene.add.text(14, 117, "", textStyle);
    this.sitting = scene.add.text(177, 124, "坐下中", textStyle).setOrigin(0.5);
    this.potion = scene.add.text(238, 85, "", textStyle);
    this.panel = scene.add
      .container(6, this.screenY, [
        this.bars,
        this.health,
        this.base,
        this.job,
        this.money,
        this.sitting,
        this.potion,
      ])
      .setScrollFactor(0)
      .setDepth(3000);
  }

  setCameraZoom(zoom: number): void {
    positionHudPanel(this.panel, 6, this.screenY, zoom);
  }

  update(
    { health, potions }: HuntState,
    character: Character,
    touchMode: boolean,
    seated: boolean,
  ): void {
    const baseRequired = experienceRequired(levelCurves.base, character.baseLevel);
    const jobRequired = experienceRequired(jobLevelCurve(character.job), character.jobLevel);
    this.health.setText(`生命 ${health} / ${character.maxHealth}`);
    this.base.setText(
      `Base ${character.baseLevel}　${baseRequired ? `${character.baseExperience} / ${baseRequired}` : "MAX"}`,
    );
    this.job.setText(
      `Job ${character.jobLevel}　${jobRequired ? `${character.jobExperience} / ${jobRequired}` : "MAX"}`,
    );
    this.sitting.setVisible(seated);
    this.money.setText(`錢 ${character.money}`);
    // Leave space beneath the compact touch layout for the DOM joystick and action buttons.
    const labelY = touchMode ? 3 : 9;
    const rowHeight = touchMode ? 27 : 36;
    const firstBarY = touchMode ? 23 : 31;
    const moneyY = labelY + rowHeight * 3;
    this.screenY = touchMode ? 290 : 386;
    this.setCameraZoom(this.panel.scene.cameras.main.zoom);
    this.health.setY(labelY);
    this.base.setY(labelY + rowHeight);
    this.job.setY(labelY + rowHeight * 2);
    this.money.setY(moneyY);
    this.sitting.setY(moneyY + 7);

    this.bars.clear();
    drawHudPanel(this.bars, 0, 0, panelWidth, touchMode ? 112 : 142);
    this.potion.setVisible(touchMode);
    if (touchMode) {
      this.potion.setText(`紅藥 ${potions}`);
      drawHudPanel(this.bars, 230, 76, 128, 36);
    }
    if (seated) this.bars.fillStyle(0xd9c595).fillRoundedRect(146, moneyY - 5, 62, 24, 4);
    this.drawnHealthRatio = health / character.maxHealth;
    this.drawBar(firstBarY, this.drawnHealthRatio, healthFill);
    this.drawBar(
      firstBarY + rowHeight,
      baseRequired ? character.baseExperience / baseRequired : 1,
      0xe0a030,
    );
    this.drawBar(
      firstBarY + rowHeight * 2,
      jobRequired ? character.jobExperience / jobRequired : 1,
      jobFill,
    );
  }

  private drawBar(y: number, ratio: number, color: number): void {
    this.bars.fillStyle(track).fillRect(14, y, barWidth, barHeight);
    this.bars.fillStyle(color).fillRect(14, y, barWidth * ratio, barHeight);
  }
}

export class SpHud {
  private readonly panel: Phaser.GameObjects.Container;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly spLabel: Phaser.GameObjects.Text;
  private screenY = 485;

  constructor(scene: Phaser.Scene) {
    this.bar = scene.add.graphics();
    this.spLabel = scene.add.text(14, 7, "", textStyle);
    this.panel = scene.add
      .container(732, this.screenY, [this.bar, this.spLabel])
      .setScrollFactor(0)
      .setDepth(3000);
  }

  get label(): string {
    return this.spLabel.text;
  }

  setCameraZoom(zoom: number): void {
    positionHudPanel(this.panel, 732, this.screenY, zoom);
  }

  update(sp: number, maxSp: number, touchMode: boolean): void {
    this.spLabel.setText(`SP ${sp} / ${maxSp}`);
    const panelHeight = 43;
    const { displaySize, gameSize } = this.panel.scene.scale;
    // The touch buttons reserve 44 CSS pixels plus the bottom padding.
    const actionClearance = Math.ceil((55 * gameSize.height) / displaySize.height);
    this.screenY = touchMode
      ? Math.min(381, gameSize.height - panelHeight - actionClearance - 4)
      : 485;
    this.setCameraZoom(this.panel.scene.cameras.main.zoom);
    this.bar.clear();
    drawHudPanel(this.bar, 0, 0, panelWidth, panelHeight);
    this.bar.fillStyle(track).fillRect(14, 29, barWidth, barHeight);
    this.bar.fillStyle(0x4f8fd8).fillRect(14, 29, barWidth * (sp / maxSp), barHeight);
  }
}
