import type Phaser from "phaser";
import { type HuntState, spinAttack } from "../domain/hunt";
import { redPotion } from "../domain/items";
import type { Point } from "../domain/meadow";
import { drawHudPanel, hudSecondaryTextColor, hudTextColor } from "./hunt-hud";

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
const textStyle = { color: hudTextColor, fontFamily: "system-ui", fontSize: "12px" };
// A light outline keeps the active slot text legible over the cooldown mask.
const actionTextStyle = { ...textStyle, stroke: "#fff6dc", strokeThickness: 2 };
const wood = 0x6b4a2b;
const emptyFill = 0xcdbb92;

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
      this.panel.add(
        scene.add.text(
          x + 5,
          3,
          `F${index + 1}`,
          slot ? actionTextStyle : { ...textStyle, color: hudSecondaryTextColor },
        ),
      );
      if (slot) {
        this.panel.add(
          scene.add.text(x + slotSize / 2, 18, slot.label, actionTextStyle).setOrigin(0.5, 0),
        );
      }
      if (slot?.action === "potion") {
        this.potionCount = scene.add
          .text(x + slotSize - 5, slotSize - 2, "", actionTextStyle)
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
    drawHudPanel(graphics, -padding, -padding, barWidth + padding * 2, slotSize + padding * 2);
    const actions = {
      spinAttack: {
        color: energy >= spinAttack.energyCost ? 0xd9c595 : emptyFill,
        remaining: spinCooldownMs / spinAttack.cooldownMs,
      },
      potion: {
        color: potions > 0 ? 0xe2b5a0 : emptyFill,
        remaining: potionCooldownMs / redPotion.cooldownMs,
      },
    };
    for (let index = 0; index < slotCount; index += 1) {
      const x = index * (slotSize + gap);
      const action = hotbarAction(index);
      const { color, remaining } = action ? actions[action] : { color: emptyFill, remaining: 0 };
      graphics.fillStyle(color).fillRoundedRect(x, 0, slotSize, slotSize, 4);
      if (remaining > 0) {
        const height = Math.ceil(slotSize * remaining);
        graphics.fillStyle(wood, 0.7).fillRect(x + 2, slotSize - height, slotSize - 4, height);
      }
      graphics.lineStyle(1, wood).strokeRoundedRect(x, 0, slotSize, slotSize, 4);
    }
    this.potionCount?.setText(String(potions));
  }
}
