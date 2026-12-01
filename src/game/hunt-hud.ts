import type Phaser from "phaser";
import { type Character, experienceRequired, levelCurves } from "../domain/character";
import type { HuntState } from "../domain/hunt";

const textStyle = {
  color: "#fff5db",
  fontFamily: "system-ui",
  fontSize: "15px",
};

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
    this.potion = scene.add.text(238, 115, "", textStyle);
    this.sitting = scene.add.text(177, 124, "坐下中", textStyle).setOrigin(0.5);
    scene.add
      .container(16, 90, [
        this.bars,
        this.health,
        this.base,
        this.job,
        this.money,
        this.potion,
        this.sitting,
      ])
      .setScrollFactor(0)
      .setDepth(10);
  }

  update({ health, sitting, potions, potionCooldownMs }: HuntState, character: Character): void {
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
    const cooldown =
      potionCooldownMs > 0 ? `　${(Math.ceil(potionCooldownMs / 100) / 10).toFixed(1)} 秒` : "";
    this.potion.setText(`紅藥 ${potions}${cooldown}`);

    this.bars.clear().fillStyle(0x16251d, 0.94).fillRoundedRect(0, 0, 222, 142, 8);
    this.bars.fillRoundedRect(230, 106, 128, 36, 8);
    if (sitting) this.bars.fillStyle(0x385749).fillRoundedRect(146, 112, 62, 24, 5);
    this.drawBar(31, health / character.maxHealth, 0xe67970);
    this.drawBar(67, baseRequired ? character.baseExperience / baseRequired : 1, 0xf0c069);
    this.drawBar(103, jobRequired ? character.jobExperience / jobRequired : 1, 0x9bd8cb);
  }

  private drawBar(y: number, ratio: number, color: number): void {
    this.bars.fillStyle(0x42514a).fillRect(14, y, 194, 5);
    this.bars.fillStyle(color).fillRect(14, y, 194 * ratio, 5);
  }
}
