import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface SwordReviewFrame {
  readonly key: string;
  readonly frame: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
  readonly anchor?: {
    readonly hand?: { readonly x: number; readonly y: number };
    readonly head?: { readonly x: number; readonly y: number };
    readonly weaponAngle?: number;
    readonly weaponInFront?: boolean;
  };
}

export interface SwordReviewAtlas {
  readonly image: string;
  readonly cell: { readonly width: number; readonly height: number };
  readonly grip: { readonly x: number; readonly y: number };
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

function figure(id: string, cel: SwordReviewFrame, sword: SwordReviewAtlas): string {
  const { anchor, frame } = cel;
  const angle = anchor?.weaponAngle;
  const hand = anchor?.hand;
  const standing = angle !== undefined && hand !== undefined;
  const behind = anchor?.weaponInFront === false;
  const left = standing ? hand.x - sword.grip.x : 0;
  const top = standing ? hand.y - sword.grip.y : 0;
  const weapon = standing
    ? `<div class="weapon${behind ? " behind" : ""}" style="left:${left}px;top:${top}px;width:${sword.cell.width}px;height:${sword.cell.height}px;background-image:url(${sword.image});background-position:-${angle * sword.cell.width}px 0"></div>`
    : "";
  const body = `<div class="body" style="background-image:url(../atlases/${id}.png);background-position:-${frame.x}px -${frame.y}px"></div>`;
  const caption = standing ? `角度 ${angle}${behind ? "，在後" : ""}` : "坐下，不顯示武器";
  const marked = standing
    ? ` data-weapon="${angle}" data-weapon-in-front="${behind ? "false" : "true"}"`
    : "";
  return `<figure data-frame="${cel.key}"${marked}><div class="cel" style="width:${frame.w}px;height:${frame.h}px">${body}${weapon}</div><figcaption>${caption}</figcaption></figure>`;
}

export function oneHandSwordReview(
  id: string,
  frames: readonly SwordReviewFrame[],
  sword: SwordReviewAtlas,
): string {
  const grouped = new Map<string, Map<string, SwordReviewFrame[]>>();
  for (const frame of frames) {
    const [direction, action] = frame.key.split("/");
    if (!direction || !action) continue;
    const actions = grouped.get(direction) ?? new Map<string, SwordReviewFrame[]>();
    actions.set(action, [...(actions.get(action) ?? []), frame]);
    grouped.set(direction, actions);
  }
  const sections = [...grouped].map(([direction, actions]) => {
    const blocks = [...actions]
      .map(([action, cels]) => {
        const figures = cels.map((cel) => figure(id, cel, sword)).join("");
        return `<section data-action="${action}"><h3>${actionLabel[action] ?? action}</h3><div class="row">${figures}</div></section>`;
      })
      .join("");
    return `<section data-direction="${direction}"><h2>${directionLabel[direction] ?? direction}</h2>${blocks}</section>`;
  });
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<title>單手劍外觀審查</title>
<style>
  body { margin: 24px; background: #161616; color: #f4f1ea; font: 14px/1.4 sans-serif; }
  h1, h2, h3 { font-weight: 600; }
  h2 { margin-top: 28px; }
  .row { display: flex; gap: 16px; flex-wrap: wrap; align-items: end; }
  figure { margin: 0; }
  .cel { position: relative; background-color: #2a241f; }
  .body, .weapon { position: absolute; background-repeat: no-repeat; image-rendering: pixelated; }
  .body { inset: 0; z-index: 1; }
  .weapon { z-index: 2; }
  .weapon.behind { z-index: 0; }
  figcaption { margin-top: 4px; color: #c8c2b8; font-size: 12px; }
</style>
</head>
<body>
<h1>單手劍外觀審查</h1>
<p>單手劍疊在每一格的手錨點上。坐下不顯示武器。請標通過或返工。</p>
${sections.join("\n")}
</body>
</html>
`;
}

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function writeOneHandSwordReview(root: string) {
  const [heroText, swordText] = await Promise.all([
    readOptional(join(root, "atlases", "hero.json")),
    readOptional(join(root, "appearances", "one-hand-sword.json")),
  ]);
  if (!heroText || !swordText) return;
  const hero = JSON.parse(heroText) as {
    frames: Record<string, Omit<SwordReviewFrame, "key">>;
  };
  const sword = JSON.parse(swordText) as {
    frames: Record<string, { frame: { w: number; h: number }; pivot: { x: number; y: number } }>;
  };
  const cell = sword.frames["0"];
  if (!cell) return;
  const html = oneHandSwordReview(
    "hero",
    Object.entries(hero.frames).map(([key, frame]) => ({ key, ...frame })),
    {
      image: "../appearances/one-hand-sword.png",
      cell: { width: cell.frame.w, height: cell.frame.h },
      grip: { x: cell.pivot.x * cell.frame.w, y: cell.pivot.y * cell.frame.h },
    },
  );
  await mkdir(join(root, "review"), { recursive: true });
  await writeFile(join(root, "review", "one-hand-sword.html"), html);
}
