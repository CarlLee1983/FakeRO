import type { HuntMonster } from "../domain/hunt";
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
type ActorId = "player" | number;

interface Windup {
  readonly kind: "melee" | "dash" | "charge" | "beam" | "sweep";
  readonly facing: Point;
}

interface ActorPresentation {
  readonly world: Point;
  readonly canvas: Point;
  readonly onScreen: boolean;
  readonly facing: Facing;
  readonly animation: { readonly key: AnimationKey; readonly frame: number };
  readonly windup: Windup | null;
  readonly flashing: boolean;
}

interface MonsterPresentation extends ActorPresentation {
  readonly id: number;
  readonly kind: string;
  readonly injured: boolean;
}

interface CanvasRectangle extends Point {
  readonly w: number;
  readonly h: number;
}

interface GroundMarker extends Point {
  readonly rare: boolean;
}

interface DamageNumber {
  readonly target: ActorId;
  readonly value: number;
  readonly appearedAtMs: number;
}

export interface HuntSceneSnapshot {
  readonly timeMs: number;
  readonly player: ActorPresentation;
  readonly monsters: readonly MonsterPresentation[];
  readonly entrance: CanvasRectangle;
  readonly obstacles: readonly CanvasRectangle[];
  readonly drops: readonly GroundMarker[];
  readonly healthRatio: number;
  readonly damageNumbers: readonly DamageNumber[];
}

type ReadHuntProbe = () => HuntSceneSnapshot | null;

declare global {
  interface Window {
    readonly __huntProbe?: ReadHuntProbe;
  }
}

export function installHuntProbe(read: ReadHuntProbe): () => void {
  Object.defineProperty(window, "__huntProbe", { configurable: true, value: read });
  return () => {
    if (window.__huntProbe === read) Reflect.deleteProperty(window, "__huntProbe");
  };
}

export function monsterWindup({ kind, dash, melee, aimedAttack }: HuntMonster): Windup | null {
  const pattern = kind.attackPattern.type;
  if ((pattern === "dash" || pattern === "charge") && dash?.phase === "windup") {
    return { kind: pattern, facing: { ...dash.facing } };
  }
  if (pattern === "melee" && melee?.phase === "windup") {
    return { kind: "melee", facing: { ...melee.facing } };
  }
  if (pattern === "beam" && aimedAttack?.phase === "windup") {
    return { kind: aimedAttack.type, facing: { ...aimedAttack.facing } };
  }
  return null;
}

export class HuntProbe {
  private readonly facings = new Map<ActorId, Facing>();
  private readonly damageNumbers = new Set<DamageNumber>();
  private readonly firedBeams = new Map<number, Point>();

  clear(): void {
    this.facings.clear();
    this.damageNumbers.clear();
    this.firedBeams.clear();
  }

  face(id: ActorId, { x, y }: Point): void {
    if (x === 0 && y === 0) return;
    const step = id === "player" ? 1 : 2;
    const direction = step * Math.round(Math.atan2(y, x) / ((step * Math.PI) / 4));
    const facing = directions[(direction + 8) % 8];
    if (facing) this.facings.set(id, facing);
  }

  facing(id: ActorId): Facing {
    return this.facings.get(id) ?? "south";
  }

  showBeam(id: number, facing: Point): () => void {
    this.firedBeams.set(id, facing);
    return () => this.firedBeams.delete(id);
  }

  beamFacing(id: number): Point | undefined {
    return this.firedBeams.get(id);
  }

  showDamage(target: ActorId, value: number, appearedAtMs: number): () => void {
    const damageNumber = { target, value, appearedAtMs };
    this.damageNumbers.add(damageNumber);
    return () => this.damageNumbers.delete(damageNumber);
  }

  readDamageNumbers(): readonly DamageNumber[] {
    return Array.from(this.damageNumbers, (number) => ({ ...number }));
  }
}
