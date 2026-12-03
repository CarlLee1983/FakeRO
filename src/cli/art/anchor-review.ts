import { isStandingAnchor, type SittingAnchor, type StandingAnchor } from "./anchors";

export interface ReviewFrame {
  readonly key: string;
  readonly frame: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
  readonly anchor: StandingAnchor | SittingAnchor;
}

const directionLabel: Record<string, string> = {
  south: "南",
  "south-east": "東南",
  east: "東",
  "north-east": "東北",
  north: "北",
};

const actionLabel: Record<string, string> = {
  idle: "待機",
  walk: "移動",
  attack: "出手",
  death: "死亡",
  sit: "坐下",
};

const actionOrder = ["idle", "walk", "attack", "death", "sit"];

function figure(id: string, cel: ReviewFrame): string {
  const index = cel.key.split("/")[2] ?? "0";
  const { anchor, frame } = cel;
  const standing = isStandingAnchor(anchor);
  const marks = [
    standing
      ? `<i data-point="hand" style="left:${anchor.hand.x}px;top:${anchor.hand.y}px"></i>`
      : "",
    `<i data-point="head" style="left:${anchor.head.x}px;top:${anchor.head.y}px"></i>`,
  ].join("");
  const fields = standing
    ? ` data-hand="${anchor.hand.x},${anchor.hand.y}" data-weapon-angle="${anchor.weaponAngle}" data-weapon-in-front="${anchor.weaponInFront}" data-shield-in-front="${anchor.shieldInFront}"`
    : "";
  const caption = standing
    ? `${index} · 角度 ${anchor.weaponAngle} · 武器${anchor.weaponInFront ? "在前" : "在後"} · 盾${anchor.shieldInFront ? "在前" : "在後"}`
    : `${index} · 只記頭`;
  return `<figure data-frame="${cel.key}" data-head="${anchor.head.x},${anchor.head.y}"${fields}><div class="cel" style="width:${frame.w}px;height:${frame.h}px;background-image:url(../atlases/${id}.png);background-position:-${frame.x}px -${frame.y}px">${marks}</div><figcaption>${caption}</figcaption></figure>`;
}

export function anchorReviewPage(id: string, frames: readonly ReviewFrame[]): string {
  const grouped = new Map<string, Map<string, ReviewFrame[]>>();
  for (const frame of frames) {
    const [direction, action] = frame.key.split("/");
    if (!direction || !action) continue;
    const actions = grouped.get(direction) ?? new Map<string, ReviewFrame[]>();
    actions.set(action, [...(actions.get(action) ?? []), frame]);
    grouped.set(direction, actions);
  }
  const sections = [...grouped].map(([direction, actions]) => {
    const blocks = actionOrder
      .filter((action) => actions.has(action))
      .map((action) => {
        const cels = (actions.get(action) ?? []).map((cel) => figure(id, cel)).join("");
        return `<section data-action="${action}"><h3>${actionLabel[action] ?? action}</h3><div class="row">${cels}</div></section>`;
      })
      .join("");
    return `<section data-direction="${direction}"><h2>${directionLabel[direction] ?? direction}</h2>${blocks}</section>`;
  });
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<title>錨點審查</title>
<style>
  body { margin: 24px; background: #161616; color: #f4f1ea; font: 14px/1.4 sans-serif; }
  h1, h2, h3 { font-weight: 600; }
  h2 { margin-top: 28px; }
  .legend i { display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; }
  .hand { background: #e27e59; }
  .head { background: #7ec8e3; }
  .row { display: flex; gap: 16px; flex-wrap: wrap; }
  figure { margin: 0; }
  .cel { position: relative; background-repeat: no-repeat; image-rendering: pixelated; background-color: #2a241f; }
  .cel i { position: absolute; width: 5px; height: 5px; margin: -2px 0 0 -2px; box-sizing: border-box; border: 1px solid #fff; }
  .cel i[data-point="hand"] { background: #e27e59; }
  .cel i[data-point="head"] { background: #7ec8e3; }
  figcaption { margin-top: 4px; color: #c8c2b8; font-size: 12px; }
</style>
</head>
<body>
<h1>錨點審查</h1>
<p class="legend"><i class="hand"></i>手 <i class="head"></i>頭。橘色與藍色的點畫在每一格上，描述檔覆寫過的值已取代自動猜測。</p>
${sections.join("\n")}
</body>
</html>
`;
}
