import Phaser from "phaser";
import { lockedBeamPath } from "../domain/beam";
import {
  advanceHunt,
  basicAttack,
  createHunt,
  type GroundDrop,
  type HuntEvent,
  type HuntMonster,
  type HuntPositions,
  type HuntState,
  type LootRng,
  playerDestination,
} from "../domain/hunt";
import { type HuntGround, isInside, type Rectangle } from "../domain/hunting-ground";
import { isRareDrop } from "../domain/items";
import { type Point, thornBee } from "../domain/meadow";
import { templeGatekeeper } from "../domain/temple";
import { confineWanderingMonster } from "../domain/wander";
import { isSittingKey } from "../hunt-shortcuts";
import type { GameSession } from "../session/game-session";
import type { TouchAction } from "../session/touch-controls";
import { huntAppearances } from "./appearances";
import { lethalAttackSource } from "./death-overlay-contact";
import { type DeathHitFeedback, HitFeedback } from "./hit-feedback";
import { type ActorCel, attackContactMs, type HeroDeath, HuntActor } from "./hunt-actor";
import { huntCameraBounds, huntCameraScroll } from "./hunt-camera";
import { HuntHotbar, hotbarAction } from "./hunt-hotbar";
import { EnergyHud, GatekeeperHud, HuntHud } from "./hunt-hud";
import { huntMonsterVelocity, huntPlayerVelocity, huntPositions } from "./hunt-motion";
import {
  groundDropRadius,
  groundDropStrokeWidth,
  resolveHuntPointer,
  type VisualBounds,
} from "./hunt-pointer";
import { type HuntSceneSnapshot, installHuntProbe, monsterWindup } from "./hunt-probe";
import { drawHuntTerrain } from "./hunt-terrain";
import type { TouchInput } from "./touch-input";

interface FadingEffect {
  readonly startMs: number;
  readonly durationMs: number;
  readonly onComplete?: () => void;
}

const dragThreshold = 6;
function hasModifier(event: KeyboardEvent | PointerEvent): boolean {
  return event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
}

export const huntSceneKey = "hunt";

export class HuntScene extends Phaser.Scene {
  private player!: Phaser.Types.Physics.Arcade.ImageWithDynamicBody;
  private readonly monsterBodies = new Map<
    number,
    Phaser.Types.Physics.Arcade.ImageWithDynamicBody
  >();
  private playerActor!: HuntActor;
  private readonly monsterActors = new Map<number, HuntActor>();
  private monsterHealth!: Phaser.GameObjects.Graphics;
  private drops!: Phaser.GameObjects.Graphics;
  private pickupCandidates = new Set<GroundDrop>();
  private readonly dropLabels = new Map<GroundDrop, Phaser.GameObjects.Text>();
  private monsterTelegraphs!: Phaser.GameObjects.Graphics;
  private swing!: Phaser.GameObjects.Graphics;
  private spin!: Phaser.GameObjects.Graphics;
  private presentationTimeMs = 0;
  private readonly hitFeedback = new HitFeedback(this);
  private readonly fadingEffects = new Map<
    Phaser.GameObjects.Graphics | Phaser.GameObjects.Text,
    FadingEffect
  >();
  private hunt: HuntState | null = null;
  private hud!: HuntHud;
  private gatekeeperHud?: GatekeeperHud;
  private energyHud!: EnergyHud;
  private hotbar!: HuntHotbar;
  private destinationMarker!: Phaser.GameObjects.Graphics;
  private lockRing!: Phaser.GameObjects.Graphics;
  private touchMode = matchMedia("(pointer: coarse)").matches;
  private cancelMouseCommand = false;
  private readonly probeEnabled = new URLSearchParams(window.location.search).has("e2e");
  private readonly appearanceSwap = new URLSearchParams(window.location.search).get("swap");
  private readonly shortcuts = new Set<TouchAction>();
  private readonly touchDirection = new Phaser.Math.Vector2();
  private pointer?: Point;
  private mousePress?: { origin: Point; lockTarget?: number; dragged: boolean };
  private pointerCommand?: ReturnType<typeof resolveHuntPointer>;

  constructor(
    private readonly session: GameSession,
    private readonly setAtEntrance: (value: boolean) => void,
    private readonly touch: TouchInput,
    private readonly lootRng?: LootRng,
    private readonly showHeroDeath?: (
      death: HeroDeath,
      feedback: DeathHitFeedback,
      contact?: ActorCel,
    ) => void,
  ) {
    super(huntSceneKey);
  }

  create(ground: HuntGround): void {
    const { world, arrival } = ground;
    this.physics.world.setBounds(0, 0, world.width, world.height);
    const cameraBounds = huntCameraBounds(world);
    this.cameras.main.setBounds(
      cameraBounds.x,
      cameraBounds.y,
      cameraBounds.width,
      cameraBounds.height,
    );
    drawHuntTerrain(this, ground);

    this.player = this.physics.add
      .image(arrival.x, arrival.y, "__WHITE")
      .setDisplaySize(26, 26)
      .setCollideWorldBounds(true);

    this.playerActor = new HuntActor(this, "hero", this.player);

    const { character, reviveVitals } = this.session.getSnapshot();
    this.playerActor.setAppearances(huntAppearances(character, this.appearanceSwap));
    this.hunt = createHunt(character, ground, reviveVitals);
    const monsters = this.physics.add.group({ collideWorldBounds: true });
    this.monsterBodies.clear();
    for (const monster of this.hunt.monsters) {
      const bee = monster.kind.id === thornBee.id;
      const body = this.physics.add
        .image(monster.spawnPosition.x, monster.spawnPosition.y, "__WHITE")
        .setDisplaySize(bee ? 26 : 22, 18);
      this.monsterBodies.set(monster.id, body);
      this.monsterActors.set(monster.id, new HuntActor(this, monster.kind.id, body));
      monsters.add(body);
    }
    this.physics.add.collider(monsters, monsters);

    for (const { x, y, width, height } of ground.obstacles) {
      const wall = this.physics.add.staticBody(x, y, width, height);
      this.physics.add.collider(this.player, wall);
      this.physics.add.collider(monsters, wall);
    }

    const arcadeWorld = this.physics.world;
    arcadeWorld.on(Phaser.Physics.Arcade.Events.WORLD_STEP, this.advancePhysics, this);
    this.events.on(Phaser.Scenes.Events.PRE_UPDATE, this.advancePresentation, this);

    this.cancelMouseCommand = false;
    this.clearControls();
    const controls = new AbortController();
    const releasePresentation = () => {
      controls.abort();
      this.hitFeedback.clear();
    };
    this.game.events.on(Phaser.Core.Events.BLUR, this.clearControls, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, releasePresentation);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      arcadeWorld.off(Phaser.Physics.Arcade.Events.WORLD_STEP, this.advancePhysics, this);
      this.events.off(Phaser.Scenes.Events.PRE_UPDATE, this.advancePresentation, this);
      this.fadingEffects.clear();
      this.presentationTimeMs = 0;
      this.events.off(Phaser.Scenes.Events.DESTROY, releasePresentation);
      releasePresentation();
      this.game.events.off(Phaser.Core.Events.BLUR, this.clearControls, this);
      this.clearControls();
      this.hunt = null;
      this.monsterBodies.clear();
      this.monsterActors.clear();
      this.dropLabels.clear();
      this.pickupCandidates.clear();
    });
    this.bindControls(controls.signal);

    this.drops = this.add.graphics();
    this.monsterTelegraphs = this.add.graphics().setDepth(2001);
    this.monsterHealth = this.add.graphics().setDepth(2002);
    this.swing = this.add.graphics().setDepth(2002).setAlpha(0);
    this.spin = this.add.graphics().setDepth(2002).setAlpha(0);
    this.destinationMarker = this.add.graphics().setDepth(0.75).setAlpha(0);
    this.lockRing = this.add.graphics().setDepth(0.75);
    this.hud = new HuntHud(this);
    const gatekeeperZone = ground.spawnZones.find(({ kind }) => kind.id === templeGatekeeper.id);
    this.gatekeeperHud = gatekeeperZone
      ? new GatekeeperHud(this, gatekeeperZone.respawnDelayMs ?? ground.respawn.delayMs)
      : undefined;
    this.energyHud = new EnergyHud(this);
    this.hotbar = new HuntHotbar(this);
    this.updateHud(this.hunt);
    this.setAtEntrance(isInside(arrival, ground.entrance));
    const { scrollX, scrollY } = huntCameraScroll(world, arrival);
    this.cameras.main.setScroll(scrollX, scrollY);
  }

  installProbe(): (() => void) | undefined {
    return this.probeEnabled ? installHuntProbe(() => this.readProbeSnapshot()) : undefined;
  }

  private readProbeSnapshot(): HuntSceneSnapshot | null {
    const { hunt } = this;
    if (!hunt) return null;

    const { width, height, scrollX, scrollY } = this.cameras.main;
    const toCanvas = ({ x, y }: Point) => ({ x: x - scrollX, y: y - scrollY });
    const toRectangle = ({ x, y, width: w, height: h }: Rectangle) => ({
      ...toCanvas({ x: x + w / 2, y: y + h / 2 }),
      w,
      h,
    });
    const overlapsCanvas = ({ x, y }: Point, w: number, h: number) =>
      x + w / 2 > 0 && x - w / 2 < width && y + h / 2 > 0 && y - h / 2 < height;

    const actor = (
      visual: HuntActor,
      windup: ReturnType<typeof monsterWindup> = null,
    ): HuntSceneSnapshot["player"] => {
      const { x, y } = visual.anchor;
      const bounds = visual.bounds;
      return {
        world: { x, y },
        canvas: toCanvas({ x, y }),
        onScreen:
          visual.visible &&
          overlapsCanvas(
            toCanvas({ x: bounds.centerX, y: bounds.centerY }),
            bounds.width,
            bounds.height,
          ),
        ...visual.readPose(),
        windup,
      };
    };

    const monsters = hunt.monsters.flatMap((monster) => {
      const { id, kind, health } = monster;
      const visual = this.monsterActors.get(id);
      if (!visual) return [];
      return [
        {
          id,
          kind: kind.id,
          injured: health < kind.health,
          ...actor(visual, monsterWindup(monster)),
        },
      ];
    });
    return {
      timeMs: this.presentationTimeMs,
      player: actor(this.playerActor),
      monsters,
      entrance: toRectangle(hunt.ground.entrance),
      obstacles: hunt.ground.obstacles.map(toRectangle),
      drops: Array.from(this.pickupCandidates)
        .filter(({ item, position }) => {
          const diameter = groundDropRadius(item) * 2;
          return overlapsCanvas(toCanvas(position), diameter, diameter);
        })
        .map(({ item, position }) => ({ ...toCanvas(position), rare: isRareDrop(item) })),
      healthRatio: this.hud.healthRatio,
      damageNumbers: this.hitFeedback.readDamageNumbers(),
    };
  }

  private advancePresentation(_time: number, delta: number): void {
    // The same scene time drives the visible effects and their probe timestamps.
    this.presentationTimeMs += delta;
    this.hitFeedback.update(this.presentationTimeMs);
    for (const [effect, { startMs, durationMs, onComplete }] of this.fadingEffects) {
      const progress = Math.min(1, (this.presentationTimeMs - startMs) / durationMs);
      effect.setAlpha(1 - progress);
      if (progress === 1) {
        this.fadingEffects.delete(effect);
        onComplete?.();
      }
    }
  }

  private fadeEffect(
    effect: Phaser.GameObjects.Graphics | Phaser.GameObjects.Text,
    durationMs: number,
    onComplete?: () => void,
  ): void {
    this.fadingEffects.set(effect, {
      startMs: this.presentationTimeMs,
      durationMs,
      onComplete,
    });
  }

  private advancePhysics(dtSeconds: number): void {
    if (!this.hunt || this.hunt.health <= 0) return;
    // WORLD_STEP gives the player path for precisely the same elapsed time as this charge step.
    this.keepWanderingMonstersInZone();
    const basicAttackPressed =
      this.touchMode && (this.touch.consume("basicAttack") || this.touch.basicAttackHeld);
    const spinPressed = this.consumeShortcut("spinAttack");
    const drinkPotion = this.consumeShortcut("potion");
    const toggleSitting = this.consumeShortcut("toggleSitting");
    this.shortcuts.clear();
    const cancelMouseCommand = this.cancelMouseCommand;
    this.cancelMouseCommand = false;
    const command = this.pointerCommand;
    this.pointerCommand = undefined;
    if (command) {
      if ("lockTarget" in command) this.destinationMarker.setAlpha(0);
      else this.showDestination(command.moveTo);
    }
    const desktopIntent =
      command ??
      (this.isFollowingGround() && this.pointer && !this.hotbar.contains(this.pointer)
        ? this.resolvePointer(this.pointer, "follow")
        : undefined);
    const { x, y } = this.touch.movement;
    const direction = this.touchDirection.set(x, y).limit(1);
    const { ground } = this.hunt;
    const positions = huntPositions(this.player, this.monsterBodies);
    const { player } = positions;
    const { prev, halfWidth, halfHeight, newVelocity } = this.player.body;
    this.setAtEntrance(isInside(player, ground.entrance));

    const previous = this.hunt;
    const result = advanceHunt(
      previous,
      dtSeconds * 1000,
      {
        character: this.session.getSnapshot().character,
        positions,
        pickupCandidates: this.pickupCandidates,
        chargeGeometry: {
          player: {
            from: {
              x: prev.x + halfWidth,
              y: prev.y + halfHeight,
            },
            to: player,
            // Arcade keeps this displacement from before wall/world-bound separation.
            unclippedDelta: { x: newVelocity.x, y: newVelocity.y },
            halfWidth,
            halfHeight,
          },
          monsters: Object.fromEntries(
            Array.from(this.monsterBodies, ([id, { body }]) => [id, body]),
          ),
        },
        intent: {
          ...desktopIntent,
          cancelMouseCommand,
          movement: this.touchMode ? { x: direction.x, y: direction.y } : undefined,
          basicAttack: basicAttackPressed,
          spinAttack: spinPressed,
          potion: drinkPotion,
          toggleSitting,
        },
      },
      this.session.rng,
      this.lootRng,
    );
    const hunt = result.state;
    this.hunt = hunt;
    for (const [target, stop] of result.monsterMoves) {
      // Reset also stops velocity and synchronizes the sprite and Arcade body.
      this.monsterBodies.get(target)?.body.reset(stop.x, stop.y);
    }
    const velocity = this.touchMode
      ? {
          x: result.movement.x * ground.playerMovementSpeed,
          y: result.movement.y * ground.playerMovementSpeed,
        }
      : huntPlayerVelocity(
          ground,
          this.player,
          playerDestination(
            hunt,
            result.monsterMoves.size ? huntPositions(this.player, this.monsterBodies) : positions,
          ),
          dtSeconds,
        );
    this.player.setVelocity(velocity.x, velocity.y);
    for (const [index, event] of result.events.entries()) {
      // A basic hit immediately follows its swing. Spin starts its own set of hits.
      const basicHit = event.type === "hit" && result.events[index - 1]?.type === "swing";
      this.showHuntEvent(event, positions, basicHit);
    }
    const contacts: HuntMonster[] | undefined = hunt.health <= 0 ? [] : undefined;
    for (const [index, monster] of hunt.monsters.entries()) {
      const body = this.monsterBodies.get(monster.id);
      if (body?.active && !result.monsterMoves.has(monster.id)) {
        const velocity = huntMonsterVelocity(ground, monster, body, player, dtSeconds);
        body.setVelocity(velocity.x, velocity.y);
      }
      if (!body?.active) continue;
      const actor = this.monsterActors.get(monster.id);
      const before = previous.monsters[index];
      const windup = monsterWindup(monster);
      if (windup) {
        actor?.windUp(windup.facing);
      } else if (
        before &&
        (monsterWindup(before) || before.dash?.phase === "dashing") &&
        monster.dash?.phase !== "dashing"
      ) {
        // A dash or charge may settle only after traveling, or on the first step of a charge.
        if (monster.returnTarget) {
          actor?.cancelWindup();
        } else if (actor) {
          actor.release(this.presentationTimeMs);
          if (contacts) {
            actor.syncAnchor(body.body.center);
            actor.update(this.presentationTimeMs);
            contacts.push(monster);
          }
        }
      }
    }
    if (contacts) {
      // The hunt will stop before its next render. Carry the lethal contact into the overlay.
      const { scrollX, scrollY } = this.cameras.main;
      const toCanvas = ({ x, y }: Point) => ({ x: x - scrollX, y: y - scrollY });
      const source = lethalAttackSource(contacts);
      const attacker = source && this.monsterActors.get(source.id);
      this.showHeroDeath?.(
        this.playerActor.deathPresentation(toCanvas(player)),
        this.hitFeedback.captureDeath(this.presentationTimeMs, toCanvas),
        attacker?.captureCel(toCanvas(attacker.anchor)),
      );
      this.hunt = null;
    }
    if (result.events.length > 0) {
      this.session.dispatch({
        type: "hunt-events",
        events: result.events,
        remainingSp: hunt.energy,
      });
    }
  }

  update(): void {
    const hunt = this.hunt;
    if (!hunt || hunt.health <= 0) {
      return;
    }

    const { scrollX, scrollY } = huntCameraScroll(hunt.ground.world, this.player);
    this.cameras.main.setScroll(scrollX, scrollY);

    // A render can fall between Arcade's fixed steps. Only a step can measure a stop.
    const stepped = this.physics.world.stepsLastFrame > 0;
    const movement = stepped ? this.playerActor.syncAnchor(this.player.body.center) : undefined;
    this.playerActor.update(this.presentationTimeMs, movement, { sitting: hunt.sitting });
    this.monsterTelegraphs.clear();
    this.drawDrops(hunt.groundDrops);
    // A slow render may cover several physics steps. Show each new drop before
    // a later step can collect it, even if the killing blow was inside the pickup radius.
    this.pickupCandidates = new Set(hunt.groundDrops);

    this.monsterHealth.clear();
    for (const monster of hunt.monsters) {
      const body = this.monsterBodies.get(monster.id);
      const actor = this.monsterActors.get(monster.id);
      if (!body || !actor) continue;
      const movement = stepped && body.active ? actor.syncAnchor(body.body.center) : undefined;
      actor.update(this.presentationTimeMs, movement, {
        holdAttack: monster.dash?.phase === "dashing",
      });
      if (body.active) {
        const { attackPattern } = monster.kind;
        const { aimedAttack } = monster;
        if (attackPattern.type === "beam" && aimedAttack?.phase === "windup") {
          const origin = body.body.center;
          const { facing, remainingMs } = aimedAttack;
          const progress = 1 - remainingMs / attackPattern.windupMs;
          if (aimedAttack.type === "sweep" && attackPattern.sweep) {
            const { range, halfAngle } = attackPattern.sweep;
            this.drawSweepWindup(origin, facing, range, halfAngle, progress);
          } else {
            const { range } = attackPattern;
            const { end } = lockedBeamPath(origin, facing, range, hunt.ground.obstacles);
            this.drawBeamWindup(origin, end, progress);
          }
        }
        if (attackPattern.type === "melee" && monster.melee?.phase === "windup") {
          this.drawMeleeTelegraph(
            body.body.center,
            monster.melee.facing,
            monster.kind.attackDistance,
          );
        }
        if (
          (attackPattern.type === "dash" || attackPattern.type === "charge") &&
          monster.dash &&
          monster.dash.phase !== "cooldown"
        ) {
          const { speed, durationMs, windupMs } = attackPattern;
          const { phase, facing, remainingMs } = monster.dash;
          const fullDistance = (speed * durationMs) / 1000;
          const distance =
            attackPattern.type === "charge"
              ? Math.min(fullDistance, attackPattern.maxDistance)
              : fullDistance;
          this.drawDashTelegraph(
            body.body.center,
            facing,
            phase === "windup" ? distance : (speed * remainingMs) / 1000,
            phase === "windup" ? 1 - remainingMs / windupMs : undefined,
          );
        }
        if (monster.kind.id === templeGatekeeper.id) continue;
        const { x, y } = body.body.center;
        const barY = y - actor.sprite.displayOriginY - 8;
        this.monsterHealth.fillStyle(0x354b39).fillRect(x - 13, barY, 26, 4);
        this.monsterHealth
          .fillStyle(0xf29b78)
          .fillRect(x - 13, barY, 26 * (monster.health / monster.kind.health), 4);
      }
    }
    this.drawPointerFeedback(hunt.lockTarget);
    this.gatekeeperHud?.update(
      hunt.monsters.find(({ kind }) => kind.id === templeGatekeeper.id),
      this.player.body.center.y,
    );
    this.updateHud(hunt);
  }

  private updateHud(hunt: HuntState): void {
    // Show the badge with the seated frame once any committed attack has played.
    this.hud.update(
      hunt,
      this.session.getSnapshot().character,
      this.touchMode,
      this.playerActor.seated,
    );
    this.energyHud.update(hunt, this.touchMode);
    this.hotbar.setVisible(!this.touchMode);
    if (this.touchMode) return;

    // Keep the entrance walkable as the hotbar clears the full, foot-anchored sprite.
    const avatar = isInside(this.player, hunt.ground.entrance)
      ? Phaser.Geom.Rectangle.Union(this.player.getBounds(), this.playerActor.bounds)
      : undefined;
    if (avatar) {
      avatar.x -= this.cameras.main.scrollX;
      avatar.y -= this.cameras.main.scrollY;
    }
    this.hotbar.clearEntranceAvatar(avatar);
    this.hotbar.update(hunt);
  }

  setTouchMode(touchMode: boolean): void {
    if (this.touchMode === touchMode) return;
    this.touchMode = touchMode;
    if (!this.hunt) return;
    this.clearControls();
    if (touchMode) {
      this.cancelMouseCommand = true;
      this.destinationMarker.setAlpha(0);
      this.lockRing.clear();
    }
    this.updateHud(this.hunt);
  }

  clearControls(): void {
    this.pointerCommand = undefined;
    this.clearPointer();
    this.shortcuts.clear();
    this.touch.reset();
    this.player.body?.stop();
  }

  private consumeShortcut(action: TouchAction): boolean {
    return (this.touchMode && this.touch.consume(action)) || this.shortcuts.has(action);
  }

  private bindControls(signal: AbortSignal): void {
    // Check scene state as each native event arrives so paused input cannot replay on resume.
    window.addEventListener(
      "keydown",
      (event) => {
        if (!this.sys.isActive() || event.defaultPrevented || hasModifier(event)) return;
        if (this.touchMode) {
          // Preserve the existing keyboard shortcut alongside the touch controls.
          if (event.code === "KeyQ" && !event.repeat) this.shortcuts.add("spinAttack");
          return;
        }
        const { key } = event;
        const sittingKey = isSittingKey(event);
        if (!sittingKey && !/^F[1-9]$/.test(key)) return;
        event.preventDefault();
        if (event.repeat) return;
        const action = sittingKey ? "toggleSitting" : hotbarAction(Number(key.slice(1)) - 1);
        if (action) this.shortcuts.add(action);
      },
      { signal },
    );

    const { canvas } = this.game;
    canvas.addEventListener(
      "pointerdown",
      (event) => {
        if (
          !this.sys.isActive() ||
          this.touchMode ||
          event.pointerType !== "mouse" ||
          event.button !== 0 ||
          event.defaultPrevented ||
          hasModifier(event)
        )
          return;

        const point = this.toCanvasPoint(event);
        this.pointer = point;
        if (this.hotbar.contains(point)) {
          const action = this.hotbar.actionAt(point);
          if (action) this.shortcuts.add(action);
          return;
        }
        const intent = this.resolvePointer(point, "click");
        if (!intent) return;
        this.mousePress = {
          lockTarget: "lockTarget" in intent ? intent.lockTarget : undefined,
          origin: { x: event.clientX, y: event.clientY },
          dragged: false,
        };
        if ("moveTo" in intent) this.pointerCommand = intent;
      },
      { signal },
    );
    canvas.addEventListener(
      "pointermove",
      (event) => {
        if (!this.sys.isActive() || this.touchMode || event.pointerType !== "mouse") return;
        this.pointer = this.toCanvasPoint(event);
        if (!(event.buttons & 1) || hasModifier(event)) {
          this.mousePress = undefined;
        } else if (
          this.mousePress &&
          !this.mousePress.dragged &&
          this.hasPointerDragged(event, this.mousePress)
        ) {
          if (this.mousePress.lockTarget !== undefined && !this.hotbar.contains(this.pointer)) {
            this.pointerCommand = this.resolvePointer(this.pointer, "follow");
          }
          this.mousePress.dragged = true;
        }
      },
      { signal },
    );
    canvas.addEventListener("pointerleave", () => this.clearPointer(), { signal });
    window.addEventListener(
      "pointerup",
      (event) => {
        if (event.button !== 0 || event.pointerType !== "mouse") return;
        const press = this.mousePress;
        this.mousePress = undefined;
        if (
          !press ||
          !this.sys.isActive() ||
          this.touchMode ||
          event.target !== canvas ||
          event.defaultPrevented ||
          hasModifier(event)
        )
          return;

        const point = this.toCanvasPoint(event);
        if (this.hotbar.contains(point)) return;
        if (press.dragged || this.hasPointerDragged(event, press)) {
          this.pointerCommand = this.resolvePointer(point, "follow");
        } else if (press.lockTarget !== undefined) {
          this.pointerCommand = { lockTarget: press.lockTarget };
        }
      },
      { signal },
    );
    window.addEventListener(
      "pointercancel",
      ({ pointerType }) => {
        if (pointerType !== "mouse") return;
        this.pointerCommand = undefined;
        this.clearPointer();
      },
      { signal },
    );
  }

  private hasPointerDragged(
    { clientX, clientY }: PointerEvent,
    press: { origin: Point; lockTarget?: number },
  ): boolean {
    const distance = Math.hypot(clientX - press.origin.x, clientY - press.origin.y);
    return press.lockTarget === undefined ? distance > 0 : distance >= dragThreshold;
  }

  private isFollowingGround(): boolean {
    const press = this.mousePress;
    return press !== undefined && (press.lockTarget === undefined || press.dragged);
  }

  private toCanvasPoint({ pageX, pageY }: PointerEvent): Point {
    return { x: this.scale.transformX(pageX), y: this.scale.transformY(pageY) };
  }

  private resolvePointer(point: Point, mode: "click" | "follow") {
    const { hunt } = this;
    if (!hunt) return undefined;
    const worldPoint = this.cameras.main.getWorldPoint(point.x, point.y);

    // Build sprite visual bounds so click detection aligns with the drawn body, not
    // the foot-centered physics box. (#120)
    const visualBounds = new Map<number, VisualBounds>();
    for (const [id, actor] of this.monsterActors) {
      // Use frame dimensions (rotation-independent) so east/west-facing sprites don't
      // produce a wider AABB that accidentally locks nearby clicks. (#120)
      visualBounds.set(id, {
        halfWidth: actor.sprite.displayWidth / 2,
        topOffset: actor.sprite.displayOriginY,
        bottomOffset: actor.sprite.displayHeight - actor.sprite.displayOriginY,
      });
    }

    return resolveHuntPointer(
      hunt.ground,
      this.player,
      this.monsterBodies,
      worldPoint,
      mode,
      this.pickupCandidates,
      (id) =>
        hunt.monsters.some(
          (monster) =>
            monster.id === id &&
            monster.kind.attackPattern.type === "charge" &&
            monster.dash?.phase === "windup",
        ),
      visualBounds,
    );
  }

  private clearPointer(): void {
    this.pointer = undefined;
    this.mousePress = undefined;
    this.game.canvas.style.cursor = "";
  }

  private showDestination({ x, y }: Point): void {
    const marker = this.destinationMarker;
    this.tweens.killTweensOf(marker);
    marker
      .clear()
      .setPosition(x, y)
      .setAlpha(1)
      .lineStyle(2, 0xffedb0)
      .strokeEllipse(0, 0, 19, 11)
      .fillStyle(0xffedb0)
      .fillCircle(0, 0, 2);
    this.tweens.add({ targets: marker, alpha: 0, duration: 500 });
  }

  private drawPointerFeedback(lockTarget: number | undefined): void {
    this.lockRing.clear();
    const locked = lockTarget === undefined ? undefined : this.monsterBodies.get(lockTarget);
    if (locked?.active) {
      const { displayWidth, body } = locked;
      const { x, y } = body.center;
      this.lockRing
        .lineStyle(3, 0x5d2428)
        .strokeEllipse(x, y, displayWidth + 13, 15)
        .lineStyle(2, 0xffc080)
        .strokeEllipse(x, y, displayWidth + 9, 11);
    }
    if (!this.pointer) return;
    const { pointer, hotbar } = this;
    let cursor = "";
    if (hotbar.contains(pointer)) {
      if (hotbar.actionAt(pointer)) cursor = "pointer";
    } else if (!this.isFollowingGround()) {
      const hover = this.resolvePointer(pointer, "click");
      if (hover && "lockTarget" in hover) cursor = "crosshair";
    }
    this.game.canvas.style.cursor = cursor;
  }

  private keepWanderingMonstersInZone(): void {
    if (!this.hunt) return;
    for (const monster of this.hunt.monsters) {
      const body = this.monsterBodies.get(monster.id)?.body;
      if (!body?.enable) continue;

      const { x, y } = body.center;
      const confined = confineWanderingMonster(monster, body.center, this.hunt.ground);
      if (confined.x === x && confined.y === y) continue;

      // The step has resolved collisions. postUpdate applies this body delta to the sprite.
      body.position.x += confined.x - x;
      body.position.y += confined.y - y;
      body.updateCenter();
    }
  }

  private showHuntEvent(event: HuntEvent, positions: HuntPositions, basicHit: boolean): void {
    switch (event.type) {
      case "swing": {
        this.playerActor.attack(this.presentationTimeMs, event.facing);
        const angle = Math.atan2(event.facing.y, event.facing.x);
        this.swing
          .clear()
          .setPosition(positions.player.x, positions.player.y)
          .setAlpha(1)
          .lineStyle(5, 0xffedb0)
          .beginPath()
          .arc(0, 0, basicAttack.range - 3, angle - 0.65, angle + 0.65)
          .strokePath();
        this.fadeEffect(this.swing, 160);
        break;
      }
      case "spin": {
        this.playerActor.attack(this.presentationTimeMs);
        this.spin
          .clear()
          .setPosition(positions.player.x, positions.player.y)
          .setAlpha(1)
          .lineStyle(5, 0x8dcfff)
          .strokeCircle(0, 0, event.radius);
        this.fadeEffect(this.spin, 260);
        break;
      }
      case "hit": {
        const at = positions.monsters[event.target];
        if (at) {
          this.hitFeedback.queueNumber({
            at,
            target: event.target,
            value: event.damage,
            critical: event.critical,
            sprites: this.monsterActors.get(event.target)?.layerSprites,
            deadlineMs: this.presentationTimeMs + attackContactMs,
            basicAttack: basicHit,
          });
        }
        break;
      }
      case "miss":
      case "lucky": {
        const { target } = event;
        const at = target === "player" ? positions.player : positions.monsters[target];
        if (at) {
          this.hitFeedback.queueNumber({
            at,
            target,
            value: event.type === "miss" ? "Miss" : "Lucky",
            deadlineMs: this.presentationTimeMs + attackContactMs,
            basicAttack: false,
          });
        }
        break;
      }
      case "beam-fired": {
        const { origin, end, width } = event;
        const flash = this.add.graphics().setDepth(2001);
        flash.lineStyle(width, 0xffedc6).lineBetween(origin.x, origin.y, end.x, end.y);
        this.fadeEffect(flash, 180, () => flash.destroy());
        break;
      }
      case "player-hurt":
        this.hitFeedback.playerHurt(positions.player, event.damage, this.presentationTimeMs);
        break;
      case "player-death":
        this.playerActor.die(this.presentationTimeMs, positions.player);
        break;
      case "kill":
        this.monsterActors.get(event.target)?.die(this.presentationTimeMs, event.position);
        if (event.kind === templeGatekeeper.id) {
          this.showGatekeeperNotice(event.position, "擊倒守門者！");
        }
        break;
      case "respawn": {
        const body = this.monsterBodies.get(event.target);
        const monster = this.hunt?.monsters.find(({ id }) => id === event.target);
        if (!body || !monster) break;

        this.monsterActors.get(event.target)?.destroy();
        body.enableBody(true, event.position.x, event.position.y, true, false);
        this.monsterActors.set(event.target, new HuntActor(this, monster.kind.id, body));
        if (monster.kind.id === templeGatekeeper.id) {
          this.showGatekeeperNotice(event.position, "守門者回來了");
        }
        break;
      }
      case "pickup": {
        this.hitFeedback.pickup();
        const { item, position } = event.drop;
        if (isRareDrop(item)) break;

        const notice = this.add
          .text(position.x, position.y - 24, `拾取 ${item.name}`, {
            color: "#ffdf7a",
            stroke: "#493920",
            strokeThickness: 4,
            fontFamily: "system-ui",
            fontStyle: "bold",
            fontSize: "19px",
          })
          .setOrigin(0.5)
          .setDepth(2003);
        this.tweens.add({
          targets: notice,
          y: notice.y - 24,
          alpha: 0,
          duration: 1000,
          onComplete: () => notice.destroy(),
        });
        break;
      }
    }
  }

  private showGatekeeperNotice({ x, y }: Point, text: string): void {
    // Leave room for the notice to rise without passing under the hunt controls.
    const noticeY = Math.max(y - 50, this.cameras.main.worldView.y + 110);
    const notice = this.add
      .text(x, noticeY, text, {
        color: "#ffd98a",
        stroke: "#493920",
        strokeThickness: 4,
        fontFamily: "system-ui",
        fontStyle: "bold",
        fontSize: "22px",
      })
      .setOrigin(0.5)
      .setDepth(2003);
    this.tweens.add({
      targets: notice,
      y: notice.y - 24,
      alpha: 0,
      duration: 1800,
      onComplete: () => notice.destroy(),
    });
  }

  private drawDrops(drops: readonly GroundDrop[]): void {
    for (const [drop, label] of this.dropLabels) {
      if (!drops.includes(drop)) {
        label.destroy();
        this.dropLabels.delete(drop);
      }
    }

    const labelCount = new Map<string, number>();
    this.drops.clear().lineStyle(groundDropStrokeWidth, 0x493920);
    for (const drop of drops) {
      const {
        item,
        position: { x, y },
      } = drop;
      const rare = isRareDrop(item);
      const size = groundDropRadius(item);
      this.drops
        .fillStyle(rare ? 0xe9bdff : 0xffd165)
        .fillCircle(x, y, size)
        .strokeCircle(x, y, size);
      if (!rare) continue;

      const spot = `${x},${y}`;
      const index = labelCount.get(spot) ?? 0;
      labelCount.set(spot, index + 1);
      if (!this.dropLabels.has(drop)) {
        this.dropLabels.set(
          drop,
          this.add
            .text(x, y - 16 - index * 23, item.name, {
              color: "#f4dcff",
              stroke: "#2c183b",
              strokeThickness: 5,
              fontFamily: "system-ui",
              fontStyle: "bold",
              fontSize: "18px",
            })
            .setOrigin(0.5, 1)
            .setDepth(2003),
        );
      }
    }
  }

  private drawMeleeTelegraph({ x, y }: Point, facing: Point, range: number): void {
    const angle = Math.atan2(facing.y, facing.x);
    this.monsterTelegraphs
      .fillStyle(0xff994d, 0.3)
      .fillCircle(x, y, range)
      .lineStyle(2, 0xffa353)
      .strokeCircle(x, y, range)
      .fillStyle(0xffd685)
      .fillTriangle(
        x + Math.cos(angle) * range,
        y + Math.sin(angle) * range,
        x + Math.cos(angle - 0.4) * (range - 14),
        y + Math.sin(angle - 0.4) * (range - 14),
        x + Math.cos(angle + 0.4) * (range - 14),
        y + Math.sin(angle + 0.4) * (range - 14),
      );
  }

  private drawBeamWindup(origin: Point, end: Point, progress: number): void {
    this.monsterTelegraphs
      .lineStyle(4, 0xffdc94, 0.45 + 0.55 * progress)
      .lineBetween(origin.x, origin.y, end.x, end.y);
  }

  private drawSweepWindup(
    { x, y }: Point,
    facing: Point,
    range: number,
    halfAngle: number,
    progress: number,
  ): void {
    const angle = Math.atan2(facing.y, facing.x);
    this.monsterTelegraphs
      .fillStyle(0xff994d, 0.22 + 0.35 * progress)
      .lineStyle(2, 0xffd685)
      .slice(x, y, range, angle - halfAngle, angle + halfAngle)
      .fillPath()
      .strokePath();
  }

  private drawDashTelegraph(
    { x, y }: Point,
    facing: Point,
    distance: number,
    windupProgress: number | undefined,
  ): void {
    const windingUp = windupProgress !== undefined;
    const color = windingUp ? 0xffc64b : 0xfff2bc;
    const tipX = x + facing.x * (distance + 14);
    const tipY = y + facing.y * (distance + 14);
    const neckX = tipX - facing.x * 12;
    const neckY = tipY - facing.y * 12;
    const sideX = -facing.y * 6;
    const sideY = facing.x * 6;
    const graphics = this.monsterTelegraphs;

    graphics
      .lineStyle(windingUp ? 3 : 5, color)
      .lineBetween(x, y, neckX, neckY)
      .fillStyle(color)
      .fillTriangle(tipX, tipY, neckX + sideX, neckY + sideY, neckX - sideX, neckY - sideY);
    if (windingUp) {
      graphics
        .lineStyle(2, color, 0.5)
        .strokeCircle(x, y, 19)
        .lineStyle(4, color)
        .beginPath()
        .arc(x, y, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * windupProgress)
        .strokePath();
    }
  }
}
