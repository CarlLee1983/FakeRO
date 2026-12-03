import type Phaser from "phaser";
import { type HuntState, spinAttack } from "../domain/hunt";
import { redPotion } from "../domain/items";
import type { Point } from "../domain/meadow";
import { drawHudPanel, hudSecondaryTextColor, hudTextColor } from "./hunt-hud";

const slots = [
  { label: "迴旋斬", action: "spinAttack", unavailable: "缺能量" },
  { label: "紅藥", action: "potion", unavailable: "無紅藥" },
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
  private readonly bottomY: number;
  private y: number;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly actionLabels: Phaser.GameObjects.Text[] = [];
  private potionCount?: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    this.x = (scene.scale.gameSize.width - barWidth) / 2;
    this.bottomY = scene.scale.gameSize.height - slotSize - bottomMargin;
    this.y = this.bottomY;
    this.graphics = scene.add.graphics();
    this.panel = scene.add
      .container(this.x, this.y, [this.graphics])
      .setScrollFactor(0)
      .setDepth(3000);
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
        const label = scene.add
          .text(x + slotSize / 2, 18, slot.label, { ...actionTextStyle, align: "center" })
          .setOrigin(0.5, 0)
          .setLineSpacing(3);
        this.actionLabels[index] = label;
        this.panel.add(label);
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

  clearEntranceAvatar(avatar?: Phaser.Geom.Rectangle): void {
    const overlapsBottomBar =
      avatar &&
      avatar.right > this.x - padding &&
      avatar.left < this.x + barWidth + padding &&
      avatar.bottom > this.bottomY - padding &&
      avatar.top < this.bottomY + slotSize + padding;

    this.y = overlapsBottomBar
      ? this.bottomY - (slotSize + padding * 2 + Math.ceil(avatar.height) + 4)
      : this.bottomY;
    this.panel.setY(this.y);
  }

  contains(point: Point): boolean {
    // Empty slots leave the entrance walkable while the bar is lifted.
    if (this.y !== this.bottomY) return this.actionAt(point) !== undefined;
    const { x, y } = point;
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
        available: energy >= spinAttack.energyCost,
        color: 0xd9c595,
        remaining: spinCooldownMs / spinAttack.cooldownMs,
      },
      potion: {
        available: potions > 0,
        color: 0xe2b5a0,
        remaining: potionCooldownMs / redPotion.cooldownMs,
      },
    };
    for (let index = 0; index < slotCount; index += 1) {
      const x = index * (slotSize + gap);
      const slot = slots[index];
      const state = slot ? actions[slot.action] : undefined;
      const color = state?.available ? state.color : emptyFill;
      const unavailable = state !== undefined && !state.available && state.remaining === 0;
      graphics.fillStyle(color).fillRoundedRect(x, 0, slotSize, slotSize, 4);
      if (state && state.remaining > 0) {
        const height = Math.ceil(slotSize * state.remaining);
        graphics.fillStyle(wood, 0.7).fillRect(x + 2, slotSize - height, slotSize - 4, height);
      }
      if (unavailable) graphics.fillStyle(wood).fillRoundedRect(x + 3, 34, slotSize - 6, 14, 2);
      if (slot) {
        const label = unavailable ? `${slot.label}\n${slot.unavailable}` : slot.label;
        this.actionLabels[index]?.setText(label);
      }
      graphics.lineStyle(1, wood).strokeRoundedRect(x, 0, slotSize, slotSize, 4);
    }
    this.potionCount?.setText(String(potions)).setVisible(potions > 0 || potionCooldownMs > 0);
  }
}
