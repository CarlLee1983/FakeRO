import Phaser from "phaser";
import type { Point } from "../domain/meadow";

const directions = [
  "east",
  "southeast",
  "south",
  "southwest",
  "west",
  "northwest",
  "north",
  "northeast",
] as const;
type Facing = (typeof directions)[number];
type AnimationKey = "idle" | "move" | "attack" | "death" | "sit";

export const attackContactMs = 110;
export const attackRecoveryMs = 80;
export const deathCelMs = 140;
export const deathCelCount = 3;
const shadowColor = 0x141c15;
const shadowOpacity = 0.38;

function frameName(facing: Facing, hero: boolean, key: AnimationKey, index: number): string {
  const row = hero
    ? {
        south: "south",
        southeast: "south-east",
        east: "east",
        northeast: "north-east",
        north: "north",
        southwest: "south-east",
        west: "east",
        northwest: "north-east",
      }[facing]
    : facing === "north"
      ? "north"
      : "south";
  return `${row}/${key === "move" ? "walk" : key}/${index}`;
}

export interface ActorCel {
  readonly anchor: Point;
  readonly frame: Phaser.Textures.Frame;
  readonly flipX: boolean;
  readonly rotation: number;
}

export interface HeroDeath {
  readonly anchor: Point;
  readonly frames: readonly Phaser.Textures.Frame[];
  readonly flipX: boolean;
  readonly shadowWidth: number;
  readonly shadowHeight: number;
}

export class HuntActor {
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly hero: boolean;
  private movement: Point = { x: 0, y: 0 };
  private facing: Facing = "south";
  private key: AnimationKey = "idle";
  private stateSince = 0;
  private readonly pendingContacts: number[] = [];
  private contactAt?: number;
  private windingUp = false;
  private deathAt?: number;

  constructor(
    scene: Phaser.Scene,
    textureKey: string,
    private readonly image: Phaser.Types.Physics.Arcade.ImageWithDynamicBody,
  ) {
    this.hero = textureKey === "hero";

    const { x, y, displayWidth, displayHeight } = image;
    image.setVisible(false);
    this.shadow = scene.add
      .ellipse(x, y, displayWidth, displayHeight / 2, shadowColor, shadowOpacity)
      .setDepth(0.5);
    // PROTOTYPE (#184): ?swap=grass-rat:round-cap,thorn-bee:horn-deer 把獵場怪換成試產圖集。
    const swaps = new Map(
      (new URLSearchParams(window.location.search).get("swap") ?? "")
        .split(",")
        .map((pair) => pair.split(":") as [string, string]),
    );
    this.sprite = scene.add
      .sprite(x, y, swaps.get(textureKey) ?? textureKey, "south/idle/0")
      .setDepth(0.9);
  }

  get anchor(): Point {
    return this.sprite;
  }

  get bounds(): Phaser.Geom.Rectangle {
    return this.sprite.getBounds();
  }

  get visible(): boolean {
    return this.sprite.visible;
  }

  get seated(): boolean {
    return this.sprite.frame.name.endsWith("/sit/0");
  }

  readPose() {
    const [, action, index] = this.sprite.frame.name.split("/");
    const key =
      action === "walk"
        ? "move"
        : action === "idle" || action === "attack" || action === "death" || action === "sit"
          ? action
          : this.key;
    return {
      facing: this.facing,
      animation: { key, frame: Number(index ?? 0) },
      flashing: this.sprite.tintMode === Phaser.TintModes.FILL,
    };
  }

  syncAnchor({ x, y }: Point): Point {
    const movement = { x: x - this.sprite.x, y: y - this.sprite.y };
    this.sprite.setPosition(x, y);
    this.shadow.setPosition(x, y);
    return movement;
  }

  private face({ x, y }: Point): void {
    if (x === 0 && y === 0) return;
    const step = this.hero ? 1 : 2;
    const angle = step * Math.round(Math.atan2(y, x) / ((step * Math.PI) / 4));
    this.facing = directions[(angle + 8) % 8] ?? this.facing;
  }

  attack(now: number, facing?: Point): void {
    if (facing) this.face(facing);
    this.pendingContacts.push(now + attackContactMs);
    this.contactAt = undefined;
  }

  windUp(facing: Point): void {
    this.face(facing);
    this.windingUp = true;
    this.contactAt = undefined;
  }

  release(now: number): void {
    this.windingUp = false;
    this.contactAt = now;
  }

  cancelWindup(): void {
    this.windingUp = false;
  }

  die(now: number, anchor: Point): void {
    this.syncAnchor(anchor);
    this.deathAt = now;
    this.image.disableBody(true, true);
    this.update(now);
  }

  update(
    now: number,
    movement = this.movement,
    { holdAttack = false, sitting = false } = {},
  ): void {
    this.movement = movement;
    const walking = Math.abs(movement.x) > 1e-6 || Math.abs(movement.y) > 1e-6;
    // A later windup must preserve contacts already queued for the next rendered frames.
    while ((this.pendingContacts[0] ?? Infinity) <= now) {
      this.pendingContacts.shift();
      this.contactAt = now;
    }
    const awaitingContact = this.pendingContacts.length > 0;
    const contactAge = this.contactAt === undefined ? Infinity : now - this.contactAt;
    const key =
      this.deathAt !== undefined
        ? "death"
        : this.windingUp || awaitingContact || contactAge < attackRecoveryMs * 2 || holdAttack
          ? "attack"
          : this.hero && sitting
            ? "sit"
            : walking
              ? "move"
              : "idle";
    if (key !== this.key) {
      this.key = key;
      this.stateSince = now;
    }
    if (key === "move") this.face(movement);

    const elapsed = now - this.stateSince;
    const index =
      key === "death"
        ? Math.min(deathCelCount - 1, Math.floor(elapsed / deathCelMs))
        : key === "attack"
          ? this.windingUp
            ? 0
            : contactAge < attackRecoveryMs
              ? 1
              : awaitingContact
                ? 0
                : 2
          : key === "move"
            ? Math.floor(elapsed / 90) % 4
            : key === "sit"
              ? 0
              : Math.floor(elapsed / 380) % 2;
    const frame = frameName(this.facing, this.hero, key, index);
    if (this.sprite.frame.name !== frame) this.sprite.setFrame(frame);
    const west =
      this.facing === "west" || this.facing === "southwest" || this.facing === "northwest";
    this.sprite.setFlipX(west);
    // Monster sheets have front and back rows. Side poses lean into a mirrored turn about the foot.
    this.sprite.setRotation(
      this.hero ? 0 : this.facing === "east" ? 0.22 : this.facing === "west" ? -0.22 : 0,
    );
  }

  captureCel(anchor: Point): ActorCel {
    const { frame, flipX, rotation } = this.sprite;
    return { anchor, frame, flipX, rotation };
  }

  deathPresentation(anchor: Point): HeroDeath {
    const { sprite, shadow } = this;

    return {
      anchor,
      frames: Array.from({ length: deathCelCount }, (_, index) =>
        sprite.texture.get(frameName(this.facing, true, "death", index)),
      ),
      flipX: sprite.flipX,
      shadowWidth: shadow.width,
      shadowHeight: shadow.height,
    };
  }

  destroy(): void {
    this.sprite.destroy();
    this.shadow.destroy();
  }
}

export function drawHeroDeath(
  context: CanvasRenderingContext2D,
  { anchor, frames, flipX, shadowWidth, shadowHeight }: HeroDeath,
  index: number,
): void {
  const frame = frames[index];
  if (!frame) return;

  context.save();
  context.translate(anchor.x, anchor.y);
  context.fillStyle = "#141c15";
  context.globalAlpha = shadowOpacity;
  context.beginPath();
  context.ellipse(0, 0, shadowWidth / 2, shadowHeight / 2, 0, 0, Math.PI * 2);
  context.fill();
  context.restore();
  drawActorCel(context, { anchor, frame, flipX, rotation: 0 });
}

export function drawActorCel(
  context: CanvasRenderingContext2D,
  { anchor, frame, flipX, rotation }: ActorCel,
): void {
  const image = frame.source.image;
  if (!image) return;

  context.save();
  context.imageSmoothingEnabled = false;
  context.translate(anchor.x, anchor.y);
  context.rotate(rotation);
  if (flipX) context.scale(-1, 1);
  context.drawImage(
    image,
    frame.cutX,
    frame.cutY,
    frame.cutWidth,
    frame.cutHeight,
    -frame.pivotX * frame.realWidth,
    -frame.pivotY * frame.realHeight,
    frame.cutWidth,
    frame.cutHeight,
  );
  context.restore();
}
