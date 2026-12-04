import Phaser from "phaser";
import type { Point } from "../domain/meadow";

const flashMs = 120;
const scaleMs = 120;
const riseMs = 320;
const damageNumberLifetimeMs = 900;
const monsterNumberColor = "#fff4bd";

type Sprite = Phaser.GameObjects.Sprite;
type SoundKey = "attack-hit" | "player-hurt" | "pickup";

export interface DamageNumber {
  readonly target: "player" | number;
  readonly value: number | "Miss" | "Lucky";
  readonly critical?: true;
  readonly appearedAtMs: number;
}

interface PendingNumber extends Omit<DamageNumber, "appearedAtMs"> {
  readonly at: Point;
  readonly sprites?: readonly Sprite[];
  readonly deadlineMs: number;
  readonly basicAttack: boolean;
}

interface ActiveNumber {
  readonly damage: DamageNumber;
  readonly text: Phaser.GameObjects.Text;
  readonly origin: Point;
  readonly drift: number;
}

interface OverlayNumber {
  readonly image: HTMLCanvasElement;
  readonly origin: Point;
  readonly drift: number;
  readonly startMs: number;
}

interface OverlayFlash {
  readonly draw: (context: CanvasRenderingContext2D) => void;
  readonly startMs: number;
  readonly endMs: number;
}

export interface DeathHitFeedback {
  readonly durationMs: number;
  drawFlashes(context: CanvasRenderingContext2D, age: number): void;
  drawNumbers(context: CanvasRenderingContext2D, age: number): void;
}

function whiteFrame(sprite: Sprite): Phaser.Textures.Frame {
  const { frame, scene } = sprite;
  const key = `__hit-flash/${frame.texture.key}/${frame.sourceIndex}`;
  const textures = scene.textures;
  let mask = textures.exists(key) ? textures.get(key) : undefined;
  if (!mask) {
    const source = frame.texture.getSourceImage(frame.name);
    if (!(source instanceof HTMLImageElement || source instanceof HTMLCanvasElement)) return frame;
    const canvas = textures.createCanvas(key, source.width, source.height);
    if (!canvas) return frame;
    const context = canvas.getContext();
    context.drawImage(source, 0, 0);
    context.globalCompositeOperation = "source-in";
    context.fillStyle = "#fff";
    context.fillRect(0, 0, source.width, source.height);
    mask = canvas;
  }
  if (mask.has(frame.name)) return mask.get(frame.name);

  const silhouette = mask.add(
    frame.name,
    0,
    frame.cutX,
    frame.cutY,
    frame.cutWidth,
    frame.cutHeight,
  );
  if (!silhouette) return frame;
  silhouette.customPivot = frame.customPivot;
  silhouette.pivotX = frame.pivotX;
  silhouette.pivotY = frame.pivotY;
  return silhouette;
}

function renderWhiteCanvasSprite(
  renderer: Phaser.Renderer.Canvas.CanvasRenderer,
  sprite: Sprite,
  camera: Phaser.Cameras.Scene2D.Camera,
  parentMatrix?: Phaser.GameObjects.Components.TransformMatrix,
): void {
  camera.addToRenderList(sprite);
  renderer.batchSprite(sprite, whiteFrame(sprite), camera, parentMatrix);
}

function numberOrigin(at: Point): Point {
  return { x: at.x, y: at.y - 34 };
}

function numberPose(origin: Point, drift: number, age: number) {
  const bounce = Phaser.Math.Easing.Back.Out(Math.min(age / scaleMs, 1));
  const up = Phaser.Math.Easing.Quadratic.Out(Math.min(age / riseMs, 1));
  const down = Phaser.Math.Easing.Quadratic.In(
    Math.max(0, age - riseMs) / (damageNumberLifetimeMs - riseMs),
  );
  return {
    x: origin.x + (drift * age) / damageNumberLifetimeMs,
    y: origin.y - 40 * up + 28 * down,
    scale: 1.6 - 0.6 * bounce,
    alpha: 1 - down,
  };
}

function drawDamageNumber(
  context: CanvasRenderingContext2D,
  { image, origin, drift }: OverlayNumber,
  age: number,
): void {
  const { x, y, scale, alpha } = numberPose(origin, drift, age);
  const width = image.width * scale;
  const height = image.height * scale;
  context.save();
  // Match the live hunt's pixel-art texture filtering during the handoff.
  context.imageSmoothingEnabled = false;
  context.globalAlpha = alpha;
  context.drawImage(image, x - width / 2, y - height / 2, width, height);
  context.restore();
}

function copyTextCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement {
  // Phaser releases the text's pooled canvas when the hunt shuts down.
  const image = document.createElement("canvas");
  image.width = canvas.width;
  image.height = canvas.height;
  image.getContext("2d")?.drawImage(canvas, 0, 0);
  return image;
}

function captureWhiteSprite(sprite: Sprite, { x, y }: Point): OverlayFlash["draw"] | undefined {
  if (!sprite.scene || !sprite.visible) return undefined;
  const { cutX, cutY, cutWidth, cutHeight, source, x: offsetX, y: offsetY } = whiteFrame(sprite);
  const image = source.image;
  if (!image) return undefined;
  const { displayOriginX, displayOriginY, rotation, flipX } = sprite;
  return (context) => {
    context.save();
    context.imageSmoothingEnabled = false;
    context.translate(x, y);
    context.rotate(rotation);
    if (flipX) context.scale(-1, 1);
    context.drawImage(
      image,
      cutX,
      cutY,
      cutWidth,
      cutHeight,
      offsetX - displayOriginX,
      offsetY - displayOriginY,
      cutWidth,
      cutHeight,
    );
    context.restore();
  };
}

export class HitFeedback {
  private driftIndex = 0;
  private readonly pending = new Set<PendingNumber>();
  private readonly flashes = new Map<Sprite, number>();
  private readonly numbers = new Set<ActiveNumber>();

  constructor(private readonly scene: Phaser.Scene) {}

  queueNumber(hit: PendingNumber): void {
    this.pending.add({ ...hit, at: { ...hit.at } });
  }

  playerHurt(at: Point, value: number, nowMs: number): void {
    this.showNumber(at, { target: "player", value, appearedAtMs: nowMs });
    this.playSound("player-hurt");
  }

  pickup(): void {
    this.playSound("pickup");
  }

  update(nowMs: number): void {
    for (const hit of this.pending) {
      if (hit.deadlineMs > nowMs) continue;
      this.pending.delete(hit);
      for (const sprite of hit.sprites ?? []) {
        if (sprite.scene && sprite.visible) this.startFlash(sprite, nowMs);
      }
      const { target, value, critical } = hit;
      this.showNumber(hit.at, {
        target,
        value,
        ...(critical && { critical }),
        appearedAtMs: nowMs,
      });
      if (hit.basicAttack) this.playSound("attack-hit");
    }

    for (const [sprite, expiresAt] of this.flashes) {
      if (expiresAt <= nowMs || !sprite.scene) this.stopFlash(sprite);
    }

    for (const number of this.numbers) {
      const { text, origin, drift, damage } = number;
      const age = nowMs - damage.appearedAtMs;
      if (age >= damageNumberLifetimeMs) {
        text.destroy();
        this.numbers.delete(number);
        continue;
      }
      const { x, y, scale, alpha } = numberPose(origin, drift, age);
      text.setScale(scale).setPosition(x, y).setAlpha(alpha);
    }
  }

  captureDeath(nowMs: number, toCanvas: (world: Point) => Point): DeathHitFeedback {
    const numbers: OverlayNumber[] = [];
    const flashes: OverlayFlash[] = [];
    const sounds: number[] = [];

    const captureFlash = (sprite: Sprite, startMs: number, endMs: number) => {
      const draw = captureWhiteSprite(sprite, toCanvas(sprite));
      if (draw) flashes.push({ draw, startMs, endMs });
    };
    for (const { damage, text, origin, drift } of this.numbers) {
      numbers.push({
        image: copyTextCanvas(text.canvas),
        origin: toCanvas(origin),
        drift,
        startMs: damage.appearedAtMs - nowMs,
      });
    }
    for (const [sprite, expiresAt] of this.flashes) {
      captureFlash(sprite, 0, expiresAt - nowMs);
    }
    for (const hit of this.pending) {
      const startMs = Math.max(0, hit.deadlineMs - nowMs);
      const origin = numberOrigin(toCanvas(hit.at));
      const text = this.createText(origin, hit);
      numbers.push({
        image: copyTextCanvas(text.canvas),
        origin,
        drift: this.nextDrift(),
        startMs,
      });
      text.destroy();
      for (const sprite of hit.sprites ?? []) captureFlash(sprite, startMs, startMs + flashMs);
      if (hit.basicAttack) sounds.push(startMs);
    }

    return {
      durationMs: Math.max(0, ...numbers.map(({ startMs }) => startMs + damageNumberLifetimeMs)),
      drawFlashes(context, age) {
        for (const { draw, startMs, endMs } of flashes) {
          if (age >= startMs && age < endMs) draw(context);
        }
      },
      drawNumbers: (context, age) => {
        while (sounds[0] !== undefined && age >= sounds[0]) {
          sounds.shift();
          this.playSound("attack-hit");
        }
        for (const number of numbers) {
          const numberAge = age - number.startMs;
          if (numberAge >= 0 && numberAge < damageNumberLifetimeMs) {
            drawDamageNumber(context, number, numberAge);
          }
        }
      },
    };
  }

  readDamageNumbers(): DamageNumber[] {
    return Array.from(this.numbers, ({ damage }) => ({ ...damage }));
  }

  clear(): void {
    this.driftIndex = 0;
    this.pending.clear();
    for (const sprite of this.flashes.keys()) this.stopFlash(sprite);
    for (const { text } of this.numbers) text.destroy();
    this.numbers.clear();
  }

  private startFlash(sprite: Sprite, nowMs: number): void {
    sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    if (this.scene.renderer.type === Phaser.CANVAS) {
      // Phaser's Canvas renderer ignores tint. Draw the same atlas frame with
      // its alpha intact, keeping the sprite's current position and animation.
      Object.assign(sprite, { renderCanvas: renderWhiteCanvasSprite });
    }
    this.flashes.set(sprite, nowMs + flashMs);
  }

  private stopFlash(sprite: Sprite): void {
    sprite.clearTint();
    Reflect.deleteProperty(sprite, "renderCanvas");
    this.flashes.delete(sprite);
  }

  private nextDrift(): number {
    // Vary the horizontal offset without consuming the gameplay RNG.
    this.driftIndex = (this.driftIndex + 23) % 57;
    return this.driftIndex - 28;
  }

  private showNumber(at: Point, damage: DamageNumber): void {
    const origin = numberOrigin(at);
    const text = this.createText(origin, damage).setScale(1.6).setDepth(2003);
    this.numbers.add({ damage, text, origin, drift: this.nextDrift() });
  }

  private createText(
    origin: Point,
    { target, value, critical }: Omit<DamageNumber, "appearedAtMs">,
  ): Phaser.GameObjects.Text {
    const color = critical
      ? "#fff3de"
      : value === "Lucky"
        ? "#c0f692"
        : value === "Miss"
          ? "#edf4ff"
          : target === "player"
            ? "#ffc0af"
            : monsterNumberColor;
    return this.scene.add
      .text(origin.x, origin.y, String(value), {
        color,
        stroke: "#462b23",
        strokeThickness: 5,
        fontFamily: "system-ui",
        fontStyle: "bold",
        fontSize: critical ? "34px" : "26px",
        ...(critical && {
          backgroundColor: "#b23e32",
          padding: { x: 7, y: 2 },
        }),
      })
      .setOrigin(0.5);
  }

  private playSound(key: SoundKey): void {
    if (this.scene.cache.audio.exists(key)) this.scene.sound.play(key);
  }
}
