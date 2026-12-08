import Phaser from "phaser";
import type { Point } from "../domain/meadow";
import { attackContactMs } from "./armed-melee";
import { characterRenderFrame, heroPresentationScale } from "./character-presentation";
import { heroArmedMeleeLayers, heroPaperDollLayers, heroWalkCel } from "./hero-cels";
import { isHeroTexture } from "./hero-textures";
import {
  type ActorAction,
  type Facing,
  facingMirrored,
  facings,
  type PaperDollLayer,
  type WornAppearances,
  walkCel,
} from "./paper-doll";

export { attackContactMs };
export const attackRecoveryMs = 80;
export const deathCelMs = 140;
export const deathCelCount = 3;
const shadowColor = 0x141c15;
const shadowOpacity = 0.38;
const layerDepthStep = 0.001;

function monsterFrame(facing: Facing, key: ActorAction, index: number): string {
  const row = facing === "north" ? "north" : "south";
  return `${row}/${key === "move" ? "walk" : key}/${index}`;
}

export interface ActorCel {
  readonly anchor: Point;
  readonly frame: Phaser.Textures.Frame;
  readonly flipX: boolean;
  readonly rotation: number;
}

export interface HeroDeathLayer {
  readonly frame: Phaser.Textures.Frame;
  readonly scale: number;
  readonly offset: Point;
  readonly order: number;
  readonly flipX: boolean;
}

export interface HeroDeath {
  readonly anchor: Point;
  readonly cels: readonly (readonly HeroDeathLayer[])[];
  readonly shadowWidth: number;
  readonly shadowHeight: number;
}

export class HuntActor {
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly hero: boolean;
  private readonly scene: Phaser.Scene;
  private readonly foot = { x: 0, y: 0 };
  private readonly layers: Phaser.GameObjects.Sprite[] = [];
  private readonly spritesByPart = new Map<PaperDollLayer["part"], Phaser.GameObjects.Sprite>();
  private movement: Point = { x: 0, y: 0 };
  private facing: Facing = "south";
  private key: ActorAction = "idle";
  private frameIndex = 0;
  private stateSince = 0;
  private readonly pendingContacts: number[] = [];
  private contactAt?: number;
  private windingUp = false;
  private deathAt?: number;
  private appearances: WornAppearances = {};
  private shown: readonly PaperDollLayer[] = [];

  constructor(
    scene: Phaser.Scene,
    private readonly textureKey: string,
    private readonly image: Phaser.Types.Physics.Arcade.ImageWithDynamicBody,
  ) {
    this.hero = isHeroTexture(textureKey);
    this.scene = scene;

    const { x, y, displayWidth, displayHeight } = image;
    image.setVisible(false);
    this.foot.x = x;
    this.foot.y = y;
    this.shadow = scene.add
      .ellipse(x, y, displayWidth, displayHeight / 2, shadowColor, shadowOpacity)
      .setDepth(0.5);
    this.sprite = scene.add.sprite(x, y, textureKey, "south/idle/0").setDepth(y);
    this.layers.push(this.sprite);
    if (this.hero) {
      this.spritesByPart.set("body", this.sprite);
      this.presentHero(this.composed("idle", 0));
    }
  }

  get layerSprites(): readonly Phaser.GameObjects.Sprite[] {
    return this.layers;
  }

  setAppearances(appearances: WornAppearances): void {
    this.appearances = appearances;
  }

  get anchor(): Point {
    return this.foot;
  }

  get orientation(): Facing {
    return this.facing;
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
    return {
      facing: this.facing,
      animation: { key: this.key, frame: this.frameIndex },
      flashing: this.layers.some(
        (sprite) => sprite.visible && sprite.tintMode === Phaser.TintModes.FILL,
      ),
      appearances: {
        weapon: this.appearances.weapon ?? null,
        head: this.appearances.head ?? null,
        shield: this.appearances.shield ?? null,
      },
      layers: this.shown.map(({ part, texture, frame, flipX }) => ({
        part,
        texture,
        frame,
        flipX,
      })),
    };
  }

  syncAnchor({ x, y }: Point): Point {
    const movement = { x: x - this.foot.x, y: y - this.foot.y };
    this.foot.x = x;
    this.foot.y = y;
    this.shadow.setPosition(x, y);
    for (const sprite of this.layers) {
      sprite.setPosition(x, y);
      sprite.setDepth(y);
    }
    return movement;
  }

  private face({ x, y }: Point): void {
    if (x === 0 && y === 0) return;
    const step = this.hero ? 1 : 2;
    const angle = step * Math.round(Math.atan2(y, x) / ((step * Math.PI) / 4));
    this.facing = facings[(angle + 8) % 8] ?? this.facing;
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

  release(now: number, facing?: Point): void {
    if (facing) this.face(facing);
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
    const nextContact = this.pendingContacts[0];
    const awaitingContact = nextContact !== undefined;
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
            ? this.hero
              ? heroWalkCel(this.facing, elapsed, this.textureKey)
              : walkCel(elapsed)
            : key === "sit"
              ? 0
              : Math.floor(elapsed / 380) % 2;
    this.frameIndex = index;
    if (this.hero) {
      const attackElapsed =
        index === 0 && nextContact !== undefined
          ? now - nextContact + attackContactMs
          : attackContactMs + contactAge;
      const armedMelee =
        key === "attack" && Number.isFinite(attackElapsed)
          ? heroArmedMeleeLayers(
              this.appearances,
              this.facing,
              index,
              this.textureKey,
              attackElapsed,
            )
          : undefined;
      this.presentHero(armedMelee ?? this.composed(key, index));
      return;
    }

    const frame = monsterFrame(this.facing, key, index);
    if (this.sprite.frame.name !== frame) this.sprite.setFrame(frame);
    this.sprite.setFlipX(facingMirrored(this.facing));
    // Monster sheets have front and back rows. Side poses lean into a mirrored turn about the foot.
    this.sprite.setRotation(this.facing === "east" ? 0.22 : this.facing === "west" ? -0.22 : 0);
  }

  private composed(action: ActorAction, frame: number) {
    return heroPaperDollLayers(this.appearances, this.facing, action, frame, this.textureKey);
  }

  private presentHero(layers: readonly PaperDollLayer[]): void {
    this.shown = layers;
    const active = new Set<PaperDollLayer["part"]>();
    for (const layer of layers) {
      active.add(layer.part);
      const { frame, scale } = characterRenderFrame(
        this.scene.textures,
        layer.texture,
        layer.frame,
      );
      const sprite = this.spriteFor(layer.part, frame);
      if (sprite.frame !== frame) {
        sprite.setTexture(frame.texture.key, frame.name);
      }
      sprite.setScale(scale);
      sprite.setFlipX(layer.flipX);
      sprite.setPosition(
        this.foot.x + layer.offset.x * heroPresentationScale,
        this.foot.y + layer.offset.y * heroPresentationScale,
      );
      sprite.setRotation(0);
      sprite.setVisible(true);
      sprite.setDepth(this.foot.y + layer.order * layerDepthStep);
    }
    for (const [part, sprite] of this.spritesByPart) {
      if (!active.has(part)) sprite.setVisible(false);
    }
  }

  private spriteFor(
    part: PaperDollLayer["part"],
    frame: Phaser.Textures.Frame,
  ): Phaser.GameObjects.Sprite {
    const existing = this.spritesByPart.get(part);
    if (existing) return existing;
    const sprite = this.scene.add.sprite(this.foot.x, this.foot.y, frame.texture, frame.name);
    this.spritesByPart.set(part, sprite);
    this.layers.push(sprite);
    return sprite;
  }

  captureCel(anchor: Point): ActorCel {
    const { frame, flipX, rotation } = this.sprite;
    return { anchor, frame, flipX, rotation };
  }

  deathPresentation(anchor: Point): HeroDeath {
    const { shadow } = this;

    return {
      anchor,
      cels: Array.from({ length: deathCelCount }, (_, index) =>
        this.composed("death", index).map((layer) => ({
          ...characterRenderFrame(this.scene.textures, layer.texture, layer.frame),
          offset: layer.offset,
          order: layer.order,
          flipX: layer.flipX,
        })),
      ),
      shadowWidth: shadow.width,
      shadowHeight: shadow.height,
    };
  }

  destroy(): void {
    for (const sprite of this.layers) sprite.destroy();
    this.shadow.destroy();
  }
}

export function drawHeroDeath(
  context: CanvasRenderingContext2D,
  { anchor, cels, shadowWidth, shadowHeight }: HeroDeath,
  index: number,
): void {
  const layers = cels[index] ?? [];
  if (layers.length === 0) return;

  context.save();
  context.translate(anchor.x, anchor.y);
  context.fillStyle = "#141c15";
  context.globalAlpha = shadowOpacity;
  context.beginPath();
  context.ellipse(0, 0, shadowWidth / 2, shadowHeight / 2, 0, 0, Math.PI * 2);
  context.fill();
  context.restore();

  context.save();
  context.translate(anchor.x, anchor.y);
  for (const layer of layers) {
    drawActorCel(
      context,
      {
        anchor: {
          x: layer.offset.x * heroPresentationScale,
          y: layer.offset.y * heroPresentationScale,
        },
        frame: layer.frame,
        flipX: layer.flipX,
        rotation: 0,
      },
      layer.scale,
    );
  }
  context.restore();
}

export function drawActorCel(
  context: CanvasRenderingContext2D,
  { anchor, frame, flipX, rotation }: ActorCel,
  scale = 1,
): void {
  const image = frame.source.image;
  if (!image) return;

  context.save();
  context.imageSmoothingEnabled = false;
  context.translate(anchor.x, anchor.y);
  context.rotate(rotation);
  context.scale(flipX ? -scale : scale, scale);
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
