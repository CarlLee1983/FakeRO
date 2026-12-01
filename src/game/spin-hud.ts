import type Phaser from "phaser";
import { energyRules, type HuntState, spinAttack } from "../domain/hunt";

export class SpinHud {
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly energyLabel: Phaser.GameObjects.Text;
  private readonly cooldownLabel: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    const textStyle = { color: "#fff5db", fontFamily: "system-ui", fontSize: "15px" };
    this.bar = scene.add.graphics();
    this.energyLabel = scene.add.text(14, 7, "", textStyle);
    this.cooldownLabel = scene.add.text(14, 39, "", textStyle);
    scene.add
      .container(16, 310, [this.bar, this.energyLabel, this.cooldownLabel])
      .setScrollFactor(0)
      .setDepth(10);
  }

  update({ energy, spinCooldownMs }: Pick<HuntState, "energy" | "spinCooldownMs">): void {
    this.energyLabel.setText(`能量 ${Math.floor(energy)} / ${energyRules.maximum}`);
    let status = energy >= spinAttack.energyCost ? "就緒" : "能量不足";
    if (spinCooldownMs > 0) {
      status = `${(Math.ceil(spinCooldownMs / 100) / 10).toFixed(1)} 秒`;
    }
    this.cooldownLabel.setText(`迴旋斬 Q　${status}`);

    this.bar.clear().fillStyle(0x16251d, 0.94).fillRoundedRect(0, 0, 222, 64, 8);
    this.bar.fillStyle(0x42514a).fillRect(14, 29, 194, 5);
    this.bar.fillStyle(0x8dcfff).fillRect(14, 29, 194 * (energy / energyRules.maximum), 5);
  }
}
