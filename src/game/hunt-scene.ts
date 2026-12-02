import Phaser from "phaser";
import { lockedBeamReach } from "../domain/beam";
import {
  advanceHunt,
  basicAttack,
  createHunt,
  type GroundDrop,
  type HuntEvent,
  type HuntState,
  type LootRng,
  type Rng,
} from "../domain/hunt";
import { type HuntGround, isInside } from "../domain/hunting-ground";
import { isRareDrop } from "../domain/items";
import { meadow, type Point, thornBee } from "../domain/meadow";
import { abandonedMine, caveBat, mineBeetle } from "../domain/mine";
import { templeGatekeeper, templePriest } from "../domain/temple";
import { confineWanderingMonster } from "../domain/wander";
import type { GameSession } from "../session/game-session";
import { GatekeeperHud, HuntHud } from "./hunt-hud";
import { huntMonsterVelocity, huntPositions } from "./hunt-motion";
import { SpinHud } from "./spin-hud";
import type { TouchInput } from "./touch-input";

const rng: Rng = { next: Math.random };
const monsterTints = new Map([
  [thornBee.id, 0xf0c451],
  [mineBeetle.id, 0x8857ab],
  [caveBat.id, 0x66bdb5],
  [templePriest.id, 0xb19ddb],
  [templeGatekeeper.id, 0xcc844d],
]);
const { W, A, S, D, SPACE, Q, E, X } = Phaser.Input.Keyboard.KeyCodes;
const heldKeys = new Set([W, A, S, D, SPACE]);

export const huntSceneKey = "hunt";

export class HuntScene extends Phaser.Scene {
  private player!: Phaser.Types.Physics.Arcade.ImageWithDynamicBody;
  private readonly monsterBodies = new Map<
    number,
    Phaser.Types.Physics.Arcade.ImageWithDynamicBody
  >();
  private monsterHealth!: Phaser.GameObjects.Graphics;
  private drops!: Phaser.GameObjects.Graphics;
  private pickupCandidates = new Set<GroundDrop>();
  private readonly dropLabels = new Map<GroundDrop, Phaser.GameObjects.Text>();
  private monsterTelegraphs!: Phaser.GameObjects.Graphics;
  private swing!: Phaser.GameObjects.Graphics;
  private spin!: Phaser.GameObjects.Graphics;
  private hunt: HuntState | null = null;
  private hud!: HuntHud;
  private gatekeeperHud?: GatekeeperHud;
  private spinHud!: SpinHud;
  private basicPressed = false;
  private spinPressed = false;
  private potionPressed = false;
  private sitPressed = false;
  private readonly keysDown = new Set<number>();
  private readonly direction = new Phaser.Math.Vector2();

  constructor(
    private readonly session: GameSession,
    private readonly setAtEntrance: (value: boolean) => void,
    private readonly touch: TouchInput,
    private readonly lootRng?: LootRng,
  ) {
    super(huntSceneKey);
  }

  create(ground: HuntGround): void {
    const { world, arrival } = ground;
    this.physics.world.setBounds(0, 0, world.width, world.height);
    this.cameras.main.setBounds(0, 0, world.width, world.height);
    this.drawGround(ground);

    this.player = this.physics.add
      .image(arrival.x, arrival.y, "__WHITE")
      .setDisplaySize(26, 26)
      .setTint(0xffedb0)
      .setDepth(1)
      .setCollideWorldBounds(true);

    const character = this.session.getSnapshot().character;
    this.hunt = createHunt(character, ground);
    const monsters = this.physics.add.group({ collideWorldBounds: true });
    this.monsterBodies.clear();
    for (const monster of this.hunt.monsters) {
      const bee = monster.kind.id === thornBee.id;
      const body = this.physics.add
        .image(monster.spawnPosition.x, monster.spawnPosition.y, "__WHITE")
        .setDisplaySize(bee ? 26 : 22, 18)
        .setTint(monsterTints.get(monster.kind.id) ?? 0xb4594b)
        .setDepth(1);
      this.monsterBodies.set(monster.id, body);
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

    this.clearControls();
    const keyboard = new AbortController();
    const stopListening = () => keyboard.abort();
    this.game.events.on(Phaser.Core.Events.BLUR, this.clearControls, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, stopListening);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      arcadeWorld.off(Phaser.Physics.Arcade.Events.WORLD_STEP, this.advancePhysics, this);
      this.events.off(Phaser.Scenes.Events.DESTROY, stopListening);
      stopListening();
      this.game.events.off(Phaser.Core.Events.BLUR, this.clearControls, this);
      this.clearControls();
      this.hunt = null;
      this.monsterBodies.clear();
      this.dropLabels.clear();
      this.pickupCandidates.clear();
    });
    // Accept input when the native event arrives. Phaser's queue can replay
    // events received while paused when the first key is released on resume.
    window.addEventListener(
      "keydown",
      (event) => {
        if (!this.sys.isActive() || event.defaultPrevented) return;
        const { keyCode, repeat } = event;
        if (keyCode === SPACE) event.preventDefault();
        // OS repeats can arrive even when the original press happened during pause.
        if (repeat) return;
        if (heldKeys.has(keyCode)) this.keysDown.add(keyCode);
        if (keyCode === SPACE) this.basicPressed = true;
        if (keyCode === Q) this.spinPressed = true;
        if (keyCode === E) this.potionPressed = true;
        if (keyCode === X) this.sitPressed = true;
      },
      { signal: keyboard.signal },
    );
    window.addEventListener("keyup", ({ keyCode }) => this.keysDown.delete(keyCode), {
      signal: keyboard.signal,
    });

    this.drops = this.add.graphics();
    this.monsterTelegraphs = this.add.graphics().setDepth(1);
    this.monsterHealth = this.add.graphics().setDepth(2);
    this.swing = this.add.graphics().setDepth(2);
    this.spin = this.add.graphics().setDepth(2);
    this.hud = new HuntHud(this);
    const gatekeeperZone = ground.spawnZones.find(({ kind }) => kind.id === templeGatekeeper.id);
    this.gatekeeperHud = gatekeeperZone
      ? new GatekeeperHud(this, gatekeeperZone.respawnDelayMs ?? ground.respawn.delayMs)
      : undefined;
    this.spinHud = new SpinHud(this);
    this.spinHud.update(this.hunt);
    this.hud.update(this.hunt, character);
    this.cameras.main.startFollow(this.player);
    this.setAtEntrance(isInside(arrival, ground.entrance));
  }

  private advancePhysics(dtSeconds: number): void {
    if (!this.hunt || this.hunt.health <= 0) return;
    // WORLD_STEP gives the player path for precisely the same elapsed time as this charge step.
    this.keepWanderingMonstersInZone();
    const basicAttackPressed =
      this.touch.consume("basicAttack") ||
      this.touch.basicAttackHeld ||
      this.basicPressed ||
      this.keysDown.has(SPACE);
    const spinPressed = this.touch.consume("spinAttack") || this.spinPressed;
    const drinkPotion = this.touch.consume("potion") || this.potionPressed;
    const toggleSitting = this.touch.consume("toggleSitting") || this.sitPressed;
    this.basicPressed = false;
    this.spinPressed = false;
    this.potionPressed = false;
    this.sitPressed = false;
    this.direction
      .set(
        this.touch.movement.x + Number(this.keysDown.has(D)) - Number(this.keysDown.has(A)),
        this.touch.movement.y + Number(this.keysDown.has(S)) - Number(this.keysDown.has(W)),
      )
      .limit(1);
    const { ground } = this.hunt;
    const positions = huntPositions(this.player, this.monsterBodies);
    const { player } = positions;
    const { prev, halfWidth, halfHeight, newVelocity } = this.player.body;
    this.setAtEntrance(isInside(player, ground.entrance));

    const result = advanceHunt(
      this.hunt,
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
          movement: { x: this.direction.x, y: this.direction.y },
          basicAttack: basicAttackPressed,
          spinAttack: spinPressed,
          potion: drinkPotion,
          toggleSitting,
        },
      },
      rng,
      this.lootRng,
    );
    const hunt = result.state;
    this.hunt = hunt;
    this.player.setVelocity(
      result.movement.x * ground.playerMovementSpeed,
      result.movement.y * ground.playerMovementSpeed,
    );
    for (const [target, stop] of result.monsterMoves) {
      // Reset also stops velocity and synchronizes the sprite and Arcade body.
      this.monsterBodies.get(target)?.body.reset(stop.x, stop.y);
    }
    for (const event of result.events) {
      this.showHuntEvent(event);
    }
    if (result.events.length > 0) {
      this.session.dispatch({ type: "hunt-events", events: result.events });
    }

    for (const monster of hunt.monsters) {
      const body = this.monsterBodies.get(monster.id);
      if (body?.active && !result.monsterMoves.has(monster.id)) {
        const velocity = huntMonsterVelocity(ground, monster, body, player);
        body.setVelocity(velocity.x, velocity.y);
      }
    }
  }

  update(): void {
    const hunt = this.hunt;
    if (!hunt || hunt.health <= 0) {
      return;
    }

    this.monsterTelegraphs.clear();
    this.drawDrops(hunt.groundDrops);
    // A slow render may cover several physics steps. Show each new drop before
    // a later step can collect it, even if the killing blow was inside the pickup radius.
    this.pickupCandidates = new Set(hunt.groundDrops);

    this.monsterHealth.clear();
    for (const monster of hunt.monsters) {
      const body = this.monsterBodies.get(monster.id);
      if (body?.active) {
        const { attackPattern } = monster.kind;
        const curling = attackPattern.type === "charge" && monster.dash?.phase === "windup";
        if (attackPattern.type === "charge") body.setAlpha(curling ? 0 : 1);
        const { aimedAttack } = monster;
        if (attackPattern.type === "beam" && aimedAttack?.phase === "windup") {
          const origin = body.body.center;
          const { facing, remainingMs } = aimedAttack;
          const progress = 1 - remainingMs / attackPattern.windupMs;
          if (aimedAttack.type === "sweep" && attackPattern.sweep) {
            const { range, halfAngle } = attackPattern.sweep;
            this.drawSweepWindup(origin, facing, range, halfAngle, progress);
          } else {
            const { range, width } = attackPattern;
            const reach = lockedBeamReach(origin, facing, range, hunt.ground.obstacles);
            const end = { x: origin.x + facing.x * reach, y: origin.y + facing.y * reach };
            this.drawBeamWindup(origin, end, width, progress);
          }
        }
        if (attackPattern.type === "melee" && monster.melee?.phase === "windup") {
          this.drawMeleeTelegraph(body, monster.melee.facing, attackPattern.range);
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
            body,
            facing,
            phase === "windup" ? distance : (speed * remainingMs) / 1000,
            phase === "windup" ? 1 - remainingMs / windupMs : undefined,
          );
          if (curling) {
            this.monsterTelegraphs.fillStyle(0x563667).fillEllipse(body.x, body.y, 18, 14);
            this.monsterTelegraphs.lineStyle(2, 0xc7a1dd).strokeEllipse(body.x, body.y, 17, 13);
          }
        }
        if (monster.kind.id === templeGatekeeper.id) continue;
        this.monsterHealth.fillStyle(0x354b39).fillRect(body.x - 13, body.y - 17, 26, 4);
        this.monsterHealth
          .fillStyle(0xf29b78)
          .fillRect(body.x - 13, body.y - 17, 26 * (monster.health / monster.kind.health), 4);
      }
    }
    this.gatekeeperHud?.update(
      hunt.monsters.find(({ kind }) => kind.id === templeGatekeeper.id),
      this.player.body.center.y,
    );
    this.hud.update(hunt, this.session.getSnapshot().character);
    this.spinHud.update(hunt);
  }

  clearControls(): void {
    this.basicPressed = false;
    this.spinPressed = false;
    this.potionPressed = false;
    this.sitPressed = false;
    this.keysDown.clear();
    this.touch.reset();
    this.player.body?.stop();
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

  private showHuntEvent(event: HuntEvent): void {
    switch (event.type) {
      case "swing": {
        const angle = Math.atan2(event.facing.y, event.facing.x);
        this.swing
          .clear()
          .setPosition(this.player.x, this.player.y)
          .setAlpha(1)
          .lineStyle(5, 0xffedb0)
          .beginPath()
          .arc(0, 0, basicAttack.range - 3, angle - 0.65, angle + 0.65)
          .strokePath();
        this.tweens.add({ targets: this.swing, alpha: 0, duration: 160 });
        break;
      }
      case "spin": {
        this.spin
          .clear()
          .setPosition(this.player.x, this.player.y)
          .setAlpha(1)
          .lineStyle(5, 0x8dcfff)
          .strokeCircle(0, 0, event.radius);
        this.tweens.add({ targets: this.spin, alpha: 0, duration: 260 });
        break;
      }
      case "hit": {
        const body = this.monsterBodies.get(event.target);
        if (body) {
          this.showDamage(body, event.damage, "#fff4bd");
        }
        break;
      }
      case "beam-fired": {
        const { origin, end, width } = event;
        const flash = this.add.graphics().setDepth(1);
        flash.lineStyle(width, 0xffedc6).lineBetween(origin.x, origin.y, end.x, end.y);
        this.tweens.add({
          targets: flash,
          alpha: 0,
          duration: 180,
          onComplete: () => flash.destroy(),
        });
        break;
      }
      case "player-hurt":
        this.showDamage(this.player, event.damage, "#ffc0af");
        break;
      case "kill":
        this.monsterBodies.get(event.target)?.disableBody(true, true);
        if (event.kind === templeGatekeeper.id) {
          this.showGatekeeperNotice(event.position, "擊倒守門者！");
        }
        break;
      case "respawn":
        this.monsterBodies
          .get(event.target)
          ?.enableBody(true, event.position.x, event.position.y, true, true);
        if (
          this.hunt?.monsters.some(
            ({ id, kind }) => id === event.target && kind.id === templeGatekeeper.id,
          )
        ) {
          this.showGatekeeperNotice(event.position, "守門者回來了");
        }
        break;
      case "pickup": {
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
          .setDepth(3);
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
      .setDepth(3);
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
    this.drops.clear().lineStyle(2, 0x493920);
    for (const drop of drops) {
      const {
        item,
        position: { x, y },
      } = drop;
      const rare = isRareDrop(item);
      const size = rare ? 9 : 6;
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
            .setDepth(3),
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

  private drawBeamWindup(origin: Point, end: Point, width: number, progress: number): void {
    this.monsterTelegraphs
      .lineStyle(width, 0xfbb066, 0.25 + 0.4 * progress)
      .lineBetween(origin.x, origin.y, end.x, end.y)
      .lineStyle(2, 0xffdc94)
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

  private showDamage({ x, y }: Point, damage: number, color: string): void {
    const number = this.add
      .text(x, y - 20, String(damage), {
        color,
        stroke: "#462b23",
        strokeThickness: 4,
        fontFamily: "system-ui",
        fontStyle: "bold",
        fontSize: "22px",
      })
      .setOrigin(0.5)
      .setDepth(3);
    this.tweens.add({
      targets: number,
      y: number.y - 30,
      alpha: 0,
      duration: 500,
      onComplete: () => number.destroy(),
    });
  }

  private drawGround(ground: HuntGround): void {
    const { world, entrance } = ground;
    const mine = ground.id === abandonedMine.id;
    const floorColor = mine ? 0x443a42 : 0x5d7954;
    this.add.rectangle(0, 0, world.width, world.height, floorColor).setOrigin(0);

    const terrain = this.add.graphics();
    if (ground.id === meadow.id) {
      terrain.fillStyle(0xa68e65).fillRoundedRect(112, 120, 1376, 960, 180);
      terrain.fillStyle(0x718e5f).fillRoundedRect(288, 252, 1024, 696, 112);
    }
    terrain.fillStyle(mine ? 0x574953 : 0x8a9e68);
    for (const { x, y, width, height } of ground.spawnZones) {
      terrain.fillRoundedRect(x, y, width, height, 40);
    }
    terrain
      .fillStyle(0x31574a)
      .fillRoundedRect(entrance.x, entrance.y, entrance.width, entrance.height, 16);
    terrain
      .lineStyle(3, 0xffedb0)
      .strokeRoundedRect(entrance.x, entrance.y, entrance.width, entrance.height, 16);

    for (const { x, y, width, height } of ground.obstacles) {
      terrain.fillStyle(mine ? 0x302631 : 0x354b39).fillRect(x, y, width, height);
      terrain.fillStyle(mine ? 0x655063 : 0x456047).fillRect(x + 8, y + 8, width - 16, height - 16);
    }

    this.add
      .text(entrance.x + entrance.width / 2, entrance.y + 34, "入口安全區", {
        color: "#ffedb0",
        fontFamily: "system-ui",
        fontSize: "22px",
      })
      .setOrigin(0.5);
  }
}
