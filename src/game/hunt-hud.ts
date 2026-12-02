import type Phaser from "phaser";
import { type Character, experienceRequired, levelCurves } from "../domain/character";
import { energyRules, type HuntMonster, type HuntState, spinAttack } from "../domain/hunt";
import { gatekeeperHallSouthEdge } from "../domain/temple";
import { drawPanel, hudTheme, textStyleFor } from "./hud-theme-prototype";

const textStyle = textStyleFor(15);

const gatekeeperBarWidth = 156;

export class GatekeeperHud {
  private readonly panel: Phaser.GameObjects.Container;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;

  constructor(
    scene: Phaser.Scene,
    private readonly respawnDelayMs: number,
  ) {
    this.bar = scene.add.graphics();
    this.label = scene.add.text(0, 3, "", { ...textStyle, fontSize: "18px", color: "#ffd98a" });
    this.label.setOrigin(0.5, 0);
    this.panel = scene.add
      .container(scene.scale.gameSize.width / 2, 10, [this.bar, this.label])
      .setScrollFactor(0)
      // Keep attack cues legible if their world-space shapes reach the top of the screen.
      .setDepth(0.5)
      .setVisible(false);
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
    this.bar
      .clear()
      .fillStyle(0x16251d, 0.94)
      .fillRoundedRect(left - 10, 0, gatekeeperBarWidth + 20, 46, 8)
      .fillStyle(0x42514a)
      .fillRect(left, 28, gatekeeperBarWidth, 8)
      .fillStyle(alive ? 0xe05a4e : 0x9bd8cb)
      .fillRect(left, 28, gatekeeperBarWidth * progress, 8);
  }
}

export class HuntHud {
  private readonly bars: Phaser.GameObjects.Graphics;
  private readonly health: Phaser.GameObjects.Text;
  private readonly base: Phaser.GameObjects.Text;
  private readonly job: Phaser.GameObjects.Text;
  private readonly potion: Phaser.GameObjects.Text;
  private readonly money: Phaser.GameObjects.Text;
  private readonly sitting: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    this.bars = scene.add.graphics();
    this.health = scene.add.text(14, 9, "", textStyle);
    this.base = scene.add.text(14, 45, "", textStyle);
    this.job = scene.add.text(14, 81, "", textStyle);
    this.money = scene.add.text(14, 117, "", textStyle);
    this.sitting = scene.add.text(177, 124, "坐下中", textStyle).setOrigin(0.5);
    this.potion = scene.add.text(238, 115, "", textStyle);
    scene.add
      .container(hudTheme.hudAt.x, hudTheme.hudAt.y, [
        this.bars,
        this.health,
        this.base,
        this.job,
        this.money,
        this.sitting,
        this.potion,
      ])
      .setScrollFactor(0)
      .setDepth(10);
  }

  update(
    { health, sitting, potions, potionCooldownMs }: HuntState,
    character: Character,
    touchMode: boolean,
  ): void {
    const baseRequired = experienceRequired(levelCurves.base, character.baseLevel);
    const jobRequired = experienceRequired(levelCurves.job, character.jobLevel);
    this.health.setText(`生命 ${health} / ${character.maxHealth}`);
    this.base.setText(
      `Base ${character.baseLevel}　${baseRequired ? `${character.baseExperience} / ${baseRequired}` : "MAX"}`,
    );
    this.job.setText(
      `Job ${character.jobLevel}　${jobRequired ? `${character.jobExperience} / ${jobRequired}` : "MAX"}`,
    );
    this.sitting.setVisible(sitting);
    this.money.setText(`錢 ${character.money}`);
    this.bars.clear();
    drawPanel(this.bars, 0, 0, 222, 142);
    this.potion.setVisible(touchMode);
    if (touchMode) {
      const cooldown =
        potionCooldownMs > 0 ? `　${(Math.ceil(potionCooldownMs / 100) / 10).toFixed(1)} 秒` : "";
      this.potion.setText(`紅藥 ${potions}${cooldown}`);
      drawPanel(this.bars, 230, 106, 128, 36);
    }
    if (sitting) this.bars.fillStyle(hudTheme.track).fillRoundedRect(146, 112, 62, 24, 5);
    this.drawBar(31, health / character.maxHealth, hudTheme.health);
    this.drawBar(67, baseRequired ? character.baseExperience / baseRequired : 1, hudTheme.base);
    this.drawBar(103, jobRequired ? character.jobExperience / jobRequired : 1, hudTheme.job);
  }

  private drawBar(y: number, ratio: number, color: number): void {
    const h = hudTheme.barHeight;
    this.bars.fillStyle(hudTheme.track).fillRect(14, y, 194, h);
    this.bars.fillStyle(color).fillRect(14, y, 194 * ratio, h);
  }
}

export class EnergyHud {
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly energyLabel: Phaser.GameObjects.Text;
  private readonly cooldownLabel: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    this.bar = scene.add.graphics();
    this.energyLabel = scene.add.text(14, 7, "", textStyle);
    this.cooldownLabel = scene.add.text(14, 39, "", textStyle);
    scene.add
      .container(hudTheme.energyAt.x, hudTheme.energyAt.y, [
        this.bar,
        this.energyLabel,
        this.cooldownLabel,
      ])
      .setScrollFactor(0)
      .setDepth(10);
  }

  update(
    { energy, spinCooldownMs }: Pick<HuntState, "energy" | "spinCooldownMs">,
    touchMode: boolean,
  ): void {
    this.energyLabel.setText(`能量 ${Math.floor(energy)} / ${energyRules.maximum}`);
    this.cooldownLabel.setVisible(touchMode);
    if (touchMode) {
      const status =
        spinCooldownMs > 0
          ? `${(Math.ceil(spinCooldownMs / 100) / 10).toFixed(1)} 秒`
          : energy >= spinAttack.energyCost
            ? "就緒"
            : "能量不足";
      this.cooldownLabel.setText(`迴旋斬　${status}`);
    }

    this.bar.clear();
    drawPanel(this.bar, 0, 0, 222, touchMode ? 64 : 43);
    const h = hudTheme.barHeight;
    this.bar.fillStyle(hudTheme.track).fillRect(14, 29, 194, h);
    this.bar.fillStyle(hudTheme.energy).fillRect(14, 29, 194 * (energy / energyRules.maximum), h);
  }
}
