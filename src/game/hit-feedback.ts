import Phaser from "phaser";
import type { Point } from "../domain/meadow";

const flashMs = 120;
const scaleMs = 120;
const riseMs = 320;
export const damageNumberLifetimeMs = 900;

type Sprite = Phaser.GameObjects.Sprite;
type SoundKey = "attack-hit" | "player-hurt" | "pickup";

export interface DamageNumber {
  readonly target: "player" | number;
  readonly value: number;
  readonly appearedAtMs: number;
}

interface MonsterHit {
  readonly target: number;
  readonly value: number;
  readonly at: Point;
  readonly sprite?: Sprite;
  readonly deadlineMs: number;
  readonly basicAttack: boolean;
}

interface ActiveNumber {
  readonly damage: DamageNumber;
  readonly text: Phaser.GameObjects.Text;
  readonly origin: Point;
  readonly drift: number;
}

export interface HeroDamage {
  readonly image: HTMLCanvasElement;
  readonly drift: number;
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

export function drawHeroDamage(
  context: CanvasRenderingContext2D,
  { image, drift }: HeroDamage,
  anchor: Point,
  age: number,
): void {
  const { x, y, scale, alpha } = numberPose(numberOrigin(anchor), drift, age);
  const width = image.width * scale;
  const height = image.height * scale;
  context.save();
  context.globalAlpha = alpha;
  context.drawImage(image, x - width / 2, y - height / 2, width, height);
  context.restore();
}

export class HitFeedback {
  // Drawing a number must never consume a hunt's seeded rolls.
  private readonly driftRng = new Phaser.Math.RandomDataGenerator([String(performance.now())]);
  private readonly pending = new Set<MonsterHit>();
  private readonly flashes = new Map<Sprite, number>();
  private readonly numbers = new Set<ActiveNumber>();

  constructor(private readonly scene: Phaser.Scene) {}

  queueMonsterHit(hit: MonsterHit): void {
    this.pending.add({ ...hit, at: { ...hit.at } });
  }

  playerHurt(at: Point, value: number, nowMs: number): void {
    this.showNumber(at, { target: "player", value, appearedAtMs: nowMs }, "#ffc0af");
    this.playSound("player-hurt");
  }

  pickup(): void {
    this.playSound("pickup");
  }

  update(nowMs: number): void {
    for (const hit of this.pending) {
      if (hit.deadlineMs > nowMs) continue;
      this.pending.delete(hit);
      if (hit.sprite?.scene && hit.sprite.visible) {
        this.startFlash(hit.sprite, nowMs);
      }
      this.showNumber(
        hit.at,
        { target: hit.target, value: hit.value, appearedAtMs: nowMs },
        "#fff4bd",
      );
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

  captureLethalDamage(nowMs: number): HeroDamage | undefined {
    const last = Array.from(this.numbers)
      .reverse()
      .find(({ damage }) => damage.target === "player" && damage.appearedAtMs === nowMs);
    if (!last) return undefined;
    // The text's pooled canvas is released when the hunt shuts down.
    const { canvas } = last.text;
    const image = document.createElement("canvas");
    image.width = canvas.width;
    image.height = canvas.height;
    const context = image.getContext("2d");
    if (!context) return undefined;
    context.drawImage(canvas, 0, 0);
    return { image, drift: last.drift };
  }

  readDamageNumbers(): DamageNumber[] {
    return Array.from(this.numbers, ({ damage }) => ({ ...damage }));
  }

  clear(): void {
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

  private showNumber(at: Point, damage: DamageNumber, color: string): void {
    const origin = numberOrigin(at);
    const text = this.scene.add
      .text(origin.x, origin.y, String(damage.value), {
        color,
        stroke: "#462b23",
        strokeThickness: 5,
        fontFamily: "system-ui",
        fontStyle: "bold",
        fontSize: "26px",
      })
      .setOrigin(0.5)
      .setScale(1.6)
      .setDepth(3);
    this.numbers.add({ damage, text, origin, drift: this.driftRng.between(-28, 28) });
  }

  private playSound(key: SoundKey): void {
    if (this.scene.cache.audio.exists(key)) this.scene.sound.play(key);
  }
}
