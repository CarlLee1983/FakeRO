// PROTOTYPE（#93 打擊回饋原型）——拋棄式程式碼，不進 main。
// 三種打擊回饋變體 + 現狀，以 ?hitfx=0|A|B|C 切換，只動呈現、不動 domain。
import Phaser from "phaser";

type Point = { x: number; y: number };
type Tintable = Phaser.GameObjects.Image;

export type HitFx = {
  readonly id: "0" | "A" | "B" | "C";
  readonly name: string;
  readonly impactDelayMs: number; // 揮擊開始到跳數字／閃白的延遲（domain 在同一幀結算）
  readonly flashMs: number;
  readonly shake: number; // 鏡頭震動強度，0 為不震
  readonly describe: string;
};

const baseline: HitFx = {
  id: "0",
  name: "現狀",
  impactDelayMs: 0,
  flashMs: 0,
  shake: 0,
  describe: "數字直線上飄 30px／500ms，無閃白",
};
const variants: readonly HitFx[] = [
  baseline,
  {
    id: "A",
    name: "彈跳",
    impactDelayMs: 110,
    flashMs: 80,
    shake: 0,
    describe: "命中延遲 110ms；數字放大彈出、拋物線上升後下墜，900ms 淡出；閃白 80ms",
  },
  {
    id: "B",
    name: "重擊",
    impactDelayMs: 150,
    flashMs: 120,
    shake: 0.004,
    describe: "命中延遲 150ms；數字由大縮小定格再上飄；閃白 120ms＋鏡頭微震 70ms",
  },
  {
    id: "C",
    name: "連擊堆疊",
    impactDelayMs: 90,
    flashMs: 60,
    shake: 0,
    describe: "命中延遲 90ms；同一隻怪的數字往上堆疊排列，700ms 淡出；閃白 60ms",
  },
];

export const hitFx: HitFx =
  variants.find(({ id }) => id === new URLSearchParams(location.search).get("hitfx")) ?? baseline;

const textStyle = (color: string, size: number): Phaser.Types.GameObjects.Text.TextStyle => ({
  color,
  stroke: "#462b23",
  strokeThickness: 5,
  fontFamily: "system-ui",
  fontStyle: "bold",
  fontSize: `${size}px`,
});

const stacks = new WeakMap<object, { count: number; resetAt: number }>();

export function playHit(
  scene: Phaser.Scene,
  target: Tintable,
  damage: number,
  color: string,
): void {
  scene.time.delayedCall(hitFx.impactDelayMs, () => {
    if (!target.active) return;
    flash(scene, target);
    if (hitFx.shake) scene.cameras.main.shake(70, hitFx.shake);
    showNumber(scene, target, damage, color);
  });
}

function flash(scene: Phaser.Scene, target: Tintable): void {
  if (!hitFx.flashMs) return;
  const tint = target.tintTopLeft;
  target.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
  scene.time.delayedCall(hitFx.flashMs, () => {
    target.setTint(tint).setTintMode(Phaser.TintModes.MULTIPLY);
  });
}

export function showNumber(
  scene: Phaser.Scene,
  at: Point & object,
  damage: number,
  color: string,
): void {
  const { x, y } = at;
  switch (hitFx.id) {
    case "0": {
      const n = scene.add
        .text(x, y - 20, String(damage), textStyle(color, 22))
        .setOrigin(0.5)
        .setDepth(3);
      scene.tweens.add({
        targets: n,
        y: n.y - 30,
        alpha: 0,
        duration: 500,
        onComplete: () => n.destroy(),
      });
      return;
    }
    case "A": {
      const n = scene.add
        .text(x, y - 18, String(damage), textStyle(color, 26))
        .setOrigin(0.5)
        .setDepth(3)
        .setScale(1.6);
      const drift = Phaser.Math.Between(-14, 14);
      scene.tweens.add({ targets: n, scale: 1, duration: 120, ease: "Back.Out" });
      scene.tweens.add({ targets: n, x: x + drift * 2, duration: 900 });
      scene.tweens.chain({
        targets: n,
        tweens: [
          { y: y - 58, duration: 320, ease: "Quad.Out" },
          { y: y - 30, alpha: 0, duration: 580, ease: "Quad.In" },
        ],
        onComplete: () => n.destroy(),
      });
      return;
    }
    case "B": {
      const n = scene.add
        .text(x, y - 26, String(damage), textStyle(color, 30))
        .setOrigin(0.5)
        .setDepth(3)
        .setScale(2.2);
      scene.tweens.chain({
        targets: n,
        tweens: [
          { scale: 1, duration: 90, ease: "Cubic.Out" },
          { y: y - 26, duration: 220 },
          { y: y - 60, alpha: 0, duration: 420, ease: "Quad.In" },
        ],
        onComplete: () => n.destroy(),
      });
      return;
    }
    case "C": {
      const now = scene.time.now;
      const s = stacks.get(at);
      const count = s && now < s.resetAt ? s.count + 1 : 0;
      stacks.set(at, { count, resetAt: now + 700 });
      const n = scene.add
        .text(x, y - 22 - (count % 5) * 20, String(damage), textStyle(color, 22))
        .setOrigin(0.5)
        .setDepth(3);
      scene.tweens.add({
        targets: n,
        y: n.y - 12,
        alpha: 0,
        delay: 350,
        duration: 350,
        onComplete: () => n.destroy(),
      });
      return;
    }
  }
}

export function mountSwitcher(): void {
  if (document.getElementById("hitfx-switcher")) return;
  const bar = document.createElement("div");
  bar.id = "hitfx-switcher";
  bar.style.cssText =
    "position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:9999;background:#000c;color:#fff;padding:6px 10px;border-radius:8px;font:13px system-ui;display:flex;gap:6px;align-items:center;max-width:95vw;flex-wrap:wrap";
  for (const v of variants) {
    const b = document.createElement("button");
    b.textContent = `${v.id} ${v.name}`;
    b.style.cssText = `padding:2px 8px;border-radius:4px;border:0;cursor:pointer;${v.id === hitFx.id ? "background:#ffd98a;font-weight:bold" : ""}`;
    b.onclick = () => {
      const url = new URL(location.href);
      url.searchParams.set("hitfx", v.id);
      location.href = url.toString();
    };
    bar.append(b);
  }
  const info = document.createElement("span");
  info.textContent = `PROTOTYPE #93｜${hitFx.describe}`;
  bar.append(info);
  document.body.append(bar);
}
