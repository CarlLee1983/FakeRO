// PROTOTYPE（#99 獵場 HUD 與快捷列的新外觀）——拋棄式程式碼，不進 main。
// 以 ?hud=0|A|B|C 切換；只換 HUD／快捷列的外觀與位置，不動資料與輸入。
type Variant = "0" | "A" | "B" | "C";

export type HudTheme = {
  readonly id: Variant;
  readonly name: string;
  readonly describe: string;
  readonly panelFill: number;
  readonly panelAlpha: number;
  readonly panelBorder?: number;
  readonly panelHighlight?: number;
  readonly radius: number;
  readonly text: string;
  readonly subText: string;
  readonly stroke?: string;
  readonly track: number;
  readonly barHeight: number;
  readonly health: number;
  readonly base: number;
  readonly job: number;
  readonly energy: number;
  readonly slotReady: number;
  readonly slotPotion: number;
  readonly slotEmpty: number;
  readonly slotBorder: number;
  readonly slotCooldown: number;
  readonly hudAt: { x: number; y: number };
  readonly energyAt: { x: number; y: number };
};

const baseline: HudTheme = {
  id: "0",
  name: "現狀",
  describe: "灰盒：深綠半透明圓角面板、5px 細條",
  panelFill: 0x16251d,
  panelAlpha: 0.94,
  radius: 8,
  text: "#fff5db",
  subText: "#d5c6a8",
  track: 0x42514a,
  barHeight: 5,
  health: 0xe67970,
  base: 0xf0c069,
  job: 0x9bd8cb,
  energy: 0x8dcfff,
  slotReady: 0x364d54,
  slotPotion: 0x65433e,
  slotEmpty: 0x2a3930,
  slotBorder: 0x566255,
  slotCooldown: 0x161f22,
  hudAt: { x: 16, y: 90 },
  energyAt: { x: 16, y: 310 },
};

const variants: readonly HudTheme[] = [
  baseline,
  {
    id: "A",
    name: "木框羊皮",
    describe: "暖色羊皮紙底＋深木色 2px 框與內亮線、深褐字、8px 粗條；位置不變",
    panelFill: 0xeedfb8,
    panelAlpha: 0.96,
    panelBorder: 0x6b4a2b,
    panelHighlight: 0xfff6dc,
    radius: 4,
    text: "#4a3020",
    subText: "#7a5a3a",
    track: 0xc9b48a,
    barHeight: 8,
    health: 0xd8574a,
    base: 0xe0a030,
    job: 0x4fa89a,
    energy: 0x4f8fd8,
    slotReady: 0xd9c595,
    slotPotion: 0xe2b5a0,
    slotEmpty: 0xcdbb92,
    slotBorder: 0x6b4a2b,
    slotCooldown: 0x6b4a2b,
    hudAt: { x: 16, y: 90 },
    energyAt: { x: 16, y: 310 },
  },
  {
    id: "B",
    name: "左上集中",
    describe: "淡藍白玻璃面板、深藍字；狀態與能量緊貼成左側一欄，10px 粗條",
    panelFill: 0xe4eef8,
    panelAlpha: 0.88,
    panelBorder: 0x5b7aa6,
    radius: 10,
    text: "#1f2f4a",
    subText: "#4b6286",
    track: 0xb9c8dc,
    barHeight: 10,
    health: 0xe8636b,
    base: 0xf2b84b,
    job: 0x5cc4b0,
    energy: 0x5a9cf0,
    slotReady: 0xcfdcee,
    slotPotion: 0xf0cfd2,
    slotEmpty: 0xdbe4ef,
    slotBorder: 0x5b7aa6,
    slotCooldown: 0x5b7aa6,
    hudAt: { x: 16, y: 82 },
    energyAt: { x: 16, y: 228 },
  },
  {
    id: "C",
    name: "底部集中",
    describe: "奶油色柔和面板、深褐字；狀態在左下、能量在右下，夾著快捷列，上半畫面全留給獵場",
    panelFill: 0xfff3dc,
    panelAlpha: 0.82,
    panelBorder: 0xd7a96b,
    radius: 12,
    text: "#5a3d22",
    subText: "#a07a50",
    track: 0xe8d5b5,
    barHeight: 7,
    health: 0xf07a7a,
    base: 0xf5c35a,
    job: 0x7fd3c0,
    energy: 0x7fb8f5,
    slotReady: 0xf6e4c4,
    slotPotion: 0xf7d0c4,
    slotEmpty: 0xfaecd6,
    slotBorder: 0xd7a96b,
    slotCooldown: 0xb08050,
    hudAt: { x: 6, y: 386 },
    energyAt: { x: 732, y: 485 },
  },
];

export const hudTheme: HudTheme =
  variants.find(({ id }) => id === new URLSearchParams(location.search).get("hud")) ?? baseline;

export function textStyleFor(size: number, color = hudTheme.text) {
  return {
    color,
    fontFamily: "system-ui",
    fontSize: `${size}px`,
    ...(hudTheme.stroke ? { stroke: hudTheme.stroke, strokeThickness: 3 } : {}),
  };
}

export function drawPanel(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const t = hudTheme;
  g.fillStyle(t.panelFill, t.panelAlpha).fillRoundedRect(x, y, w, h, t.radius);
  if (t.panelBorder !== undefined)
    g.lineStyle(2, t.panelBorder).strokeRoundedRect(x, y, w, h, t.radius);
  if (t.panelHighlight !== undefined)
    g.lineStyle(1, t.panelHighlight).strokeRoundedRect(
      x + 3,
      y + 3,
      w - 6,
      h - 6,
      Math.max(0, t.radius - 2),
    );
}

export function mountHudSwitcher(): void {
  if (document.getElementById("hud-switcher")) return;
  const bar = document.createElement("div");
  bar.id = "hud-switcher";
  bar.style.cssText =
    "position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:9999;background:#000c;color:#fff;padding:6px 10px;border-radius:8px;font:13px system-ui;display:flex;gap:6px;align-items:center;max-width:95vw;flex-wrap:wrap";
  for (const v of variants) {
    const b = document.createElement("button");
    b.textContent = `${v.id} ${v.name}`;
    b.style.cssText = `padding:2px 8px;border-radius:4px;border:0;cursor:pointer;${v.id === hudTheme.id ? "background:#ffd98a;font-weight:bold" : ""}`;
    b.onclick = () => {
      const url = new URL(location.href);
      url.searchParams.set("hud", v.id);
      location.href = url.toString();
    };
    bar.append(b);
  }
  const info = document.createElement("span");
  info.textContent = `PROTOTYPE #99｜${hudTheme.describe}`;
  bar.append(info);
  document.body.append(bar);
}
