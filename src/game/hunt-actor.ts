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
type AnimationKey = "idle" | "move" | "attack" | "death";

export const attackContactMs = 110;
const attackRecoveryMs = 80;
export const deathCelMs = 140;
export const deathCelCount = 3;
const shadowColor = 0x141c15;
const shadowOpacity = 0.38;

const atlasPixels = new WeakMap<Phaser.Textures.TextureSource, ImageData>();

function readAtlasPixels(source: Phaser.Textures.TextureSource): ImageData | undefined {
  const cached = atlasPixels.get(source);
  if (cached) return cached;
  if (!source.image) return undefined;

  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext("2d");
  if (!context) return undefined;

  context.drawImage(source.image, 0, 0);
  const pixels = context.getImageData(0, 0, source.width, source.height);
  atlasPixels.set(source, pixels);
  return pixels;
}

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

export interface HeroDeath {
  readonly anchor: Point;
  readonly frames: readonly Phaser.Textures.Frame[];
  readonly flipX: boolean;
  readonly shadowWidth: number;
  readonly shadowHeight: number;
}

export class HuntActor {
  readonly sprite?: Phaser.GameObjects.Sprite;
  private readonly shadow?: Phaser.GameObjects.Ellipse;
  private readonly hero: boolean;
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
    if (!this.hero && !scene.textures.exists(textureKey)) return;

    const { x, y, displayWidth, displayHeight } = image;
    image.setVisible(false);
    this.shadow = scene.add
      .ellipse(x, y, displayWidth, displayHeight / 2, shadowColor, shadowOpacity)
      .setDepth(0.5);
    this.sprite = scene.add.sprite(x, y, textureKey, "south/idle/0").setDepth(1);
  }

  get anchor(): Point {
    return this.sprite ?? this.image;
  }

  get bounds(): Phaser.Geom.Rectangle {
    return (this.sprite ?? this.image).getBounds();
  }

  get visible(): boolean {
    return (this.sprite ?? this.image).visible;
  }

  containsPixel({ x, y }: Point): boolean {
    const { sprite } = this;
    if (!sprite?.visible) return false;

    // Phaser mirrors custom-pivot frames around the facing-independent foot anchor.
    const { frame } = sprite;
    const local = sprite.getLocalPoint(x, y);
    const unflippedX = sprite.flipX ? 2 * sprite.displayOriginX - local.x : local.x;
    const frameX = Math.floor(unflippedX - frame.x);
    const frameY = Math.floor(local.y - frame.y);
    if (frameX < 0 || frameX >= frame.cutWidth || frameY < 0 || frameY >= frame.cutHeight) {
      return false;
    }

    const pixels = readAtlasPixels(frame.source);
    if (!pixels) return false;
    const index = ((frame.cutY + frameY) * pixels.width + frame.cutX + frameX) * 4 + 3;
    return (pixels.data[index] ?? 0) > 0;
  }

  readPose() {
    const frame = this.sprite?.frame.name.split("/");
    const key =
      frame?.[1] === "walk"
        ? "move"
        : frame?.[1] === "idle" || frame?.[1] === "attack" || frame?.[1] === "death"
          ? frame[1]
          : this.key;
    return {
      facing: this.facing,
      animation: { key, frame: Number(frame?.[2] ?? 0) },
      flashing: this.sprite?.tintMode === Phaser.TintModes.FILL,
    };
  }

  syncAnchor({ x, y }: Point): Point {
    if (!this.sprite) return this.image.body.velocity;
    const movement = { x: x - this.sprite.x, y: y - this.sprite.y };
    this.sprite.setPosition(x, y);
    this.shadow?.setPosition(x, y);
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

  update(now: number, moving: Point = { x: 0, y: 0 }, holdAttack = false): void {
    const walking = Math.abs(moving.x) > 1e-6 || Math.abs(moving.y) > 1e-6;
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
          : walking
            ? "move"
            : "idle";
    if (key !== this.key) {
      this.key = key;
      this.stateSince = now;
    }
    if (key === "move") this.face(moving);
    if (!this.sprite) return;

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

  deathPresentation(anchor: Point): HeroDeath | undefined {
    const { sprite, shadow } = this;
    if (!sprite || !shadow) return undefined;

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
    this.sprite?.destroy();
    this.shadow?.destroy();
  }
}

export function drawHeroDeath(
  context: CanvasRenderingContext2D,
  { anchor, frames, flipX, shadowWidth, shadowHeight }: HeroDeath,
  index: number,
): void {
  const frame = frames[index];
  const image = frame?.source.image;
  if (!frame || !image) return;

  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.save();
  context.imageSmoothingEnabled = false;
  context.translate(anchor.x, anchor.y);
  context.fillStyle = "#141c15";
  context.globalAlpha = shadowOpacity;
  context.beginPath();
  context.ellipse(0, 0, shadowWidth / 2, shadowHeight / 2, 0, 0, Math.PI * 2);
  context.fill();
  context.globalAlpha = 1;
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
