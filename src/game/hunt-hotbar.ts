import type Phaser from "phaser";
import { type HuntState, spinAttack } from "../domain/hunt";
import { redPotion } from "../domain/items";
import type { Point } from "../domain/meadow";
import { drawPanel, hudTheme, textStyleFor } from "./hud-theme-prototype";

const slots = [
  { label: "迴旋斬", action: "spinAttack" },
  { label: "紅藥", action: "potion" },
] as const;

type HotbarAction = (typeof slots)[number]["action"];

export function hotbarAction(index: number): HotbarAction | undefined {
  return slots[index]?.action;
}

const slotCount = 9;
const slotSize = 50;
const gap = 4;
const padding = 6;
const barWidth = (slotSize + gap) * slotCount - gap;
const bottomMargin = 18;
const textStyle = textStyleFor(12);

export class HuntHotbar {
  private readonly x: number;
  private readonly y: number;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly graphics: Phaser.GameObjects.Graphics;
  private potionCount?: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    this.x = (scene.scale.gameSize.width - barWidth) / 2;
    this.y = scene.scale.gameSize.height - slotSize - bottomMargin;
    this.graphics = scene.add.graphics();
    this.panel = scene.add
      .container(this.x, this.y, [this.graphics])
      .setScrollFactor(0)
      .setDepth(10);
    for (let index = 0; index < slotCount; index += 1) {
      const x = index * (slotSize + gap);
      const slot = slots[index];
      this.panel.add(scene.add.text(x + 5, 3, `F${index + 1}`, textStyleFor(12, hudTheme.subText)));
      if (slot) {
        this.panel.add(
          scene.add.text(x + slotSize / 2, 18, slot.label, textStyle).setOrigin(0.5, 0),
        );
      }
      if (slot?.action === "potion") {
        this.potionCount = scene.add
          .text(x + slotSize - 5, slotSize - 2, "", textStyle)
          .setOrigin(1, 1);
        this.panel.add(this.potionCount);
      }
    }
  }

  setVisible(visible: boolean): void {
    this.panel.setVisible(visible);
  }

  contains({ x, y }: Point): boolean {
    return (
      x >= this.x - padding &&
      x < this.x + barWidth + padding &&
      y >= this.y - padding &&
      y < this.y + slotSize + padding
    );
  }

  actionAt({ x, y }: Point): HotbarAction | undefined {
    const localX = x - this.x;
    const localY = y - this.y;
    const pitch = slotSize + gap;
    if (localX < 0 || localX % pitch >= slotSize || localY < 0 || localY >= slotSize) return;
    return hotbarAction(Math.floor(localX / pitch));
  }

  update({ energy, spinCooldownMs, potions, potionCooldownMs }: HuntState): void {
    const graphics = this.graphics;
    graphics.clear();
    drawPanel(graphics, -padding, -padding, barWidth + padding * 2, slotSize + padding * 2);
    const actions = {
      spinAttack: {
        color: energy >= spinAttack.energyCost ? hudTheme.slotReady : hudTheme.slotEmpty,
        remaining: spinCooldownMs / spinAttack.cooldownMs,
      },
      potion: {
        color: potions > 0 ? hudTheme.slotPotion : hudTheme.slotEmpty,
        remaining: potionCooldownMs / redPotion.cooldownMs,
      },
    };
    for (let index = 0; index < slotCount; index += 1) {
      const x = index * (slotSize + gap);
      const action = hotbarAction(index);
      const { color, remaining } = action
        ? actions[action]
        : { color: hudTheme.slotEmpty, remaining: 0 };
      graphics.fillStyle(color).fillRoundedRect(x, 0, slotSize, slotSize, 4);
      if (remaining > 0) {
        const height = Math.ceil(slotSize * remaining);
        graphics
          .fillStyle(hudTheme.slotCooldown, 0.7)
          .fillRect(x + 2, slotSize - height, slotSize - 4, height);
      }
      graphics.lineStyle(1, hudTheme.slotBorder).strokeRoundedRect(x, 0, slotSize, slotSize, 4);
    }
    this.potionCount?.setText(String(potions));
  }
}
