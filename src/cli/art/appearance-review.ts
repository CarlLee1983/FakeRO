import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  type ActorAction,
  type CelAnchor,
  composePaperDoll,
  type Facing,
  type WornAppearances,
} from "../../game/paper-doll";

interface Rectangle {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface ReviewFrame {
  readonly key: string;
  readonly frame: Rectangle;
  readonly anchor?: CelAnchor;
}

interface ReviewAtlas {
  readonly id: string;
  readonly kind: keyof WornAppearances;
  readonly frames: Readonly<
    Record<
      string,
      {
        readonly frame: Rectangle;
        readonly pivot: { readonly x: number; readonly y: number };
      }
    >
  >;
}

const appearanceLabel: Record<string, string> = {
  dagger: "短劍",
  "one-hand-sword": "單手劍",
  "two-hand-sword": "雙手劍",
  spear: "槍",
  axe: "斧",
  mace: "鈍器",
  "leather-cap": "皮帽",
  "iron-helm": "鐵盔",
  "wooden-shield": "木盾",
  "iron-shield": "鐵盾",
};

const directions: Record<string, { facing: Facing; label: string }> = {
  south: { facing: "south", label: "南" },
  "south-east": { facing: "southeast", label: "東南" },
  east: { facing: "east", label: "東" },
  "north-east": { facing: "northeast", label: "東北" },
  north: { facing: "north", label: "北" },
};

const actions: Record<string, { action: ActorAction; label: string }> = {
  idle: { action: "idle", label: "待機" },
  walk: { action: "move", label: "移動" },
  attack: { action: "attack", label: "出手" },
  death: { action: "death", label: "死亡" },
  sit: { action: "sit", label: "坐下" },
};

const viewLabel: Record<string, string> = { front: "正面", side: "側面", back: "背面" };
const partLabel = { weapon: "武器", head: "頭飾", shield: "盾" };

function frameLabel(key: string): string {
  return viewLabel[key] ?? `角度 ${key}`;
}

function artworkStyle(id: string, frame: Rectangle): string {
  return `width:${frame.w}px;height:${frame.h}px;background-image:url(../appearances/${id}.png);background-position:${-frame.x}px ${-frame.y}px`;
}

function figure(
  cel: ReviewFrame,
  atlas: ReviewAtlas,
  facing: Facing,
  action: ActorAction,
  index: number,
): string {
  const { frame } = cel;
  const layer = composePaperDoll({
    appearances: { [atlas.kind]: atlas.id },
    facing,
    action,
    frame: index,
    anchor: cel.anchor ?? {},
    cel: { width: frame.w, height: frame.h },
  }).find(({ part }) => part === atlas.kind);
  const artwork = layer && atlas.frames[layer.frame];
  const behind = layer !== undefined && layer.order < 0;
  const layerTag =
    layer && artwork
      ? ` data-${atlas.kind}="${layer.frame}" data-${atlas.kind}-in-front="${!behind}"`
      : "";
  const body = `<div class="body" style="background-image:url(../atlases/hero.png);background-position:${-frame.x}px ${-frame.y}px"></div>`;
  let overlay = "";
  let caption = action === "sit" ? `坐下，不顯示${partLabel[atlas.kind]}` : "沒有對應錨點";
  if (layer && artwork) {
    const { frame: sprite, pivot } = artwork;
    const left = layer.offset.x + frame.w / 2 - pivot.x * sprite.w;
    const top = layer.offset.y + frame.h - 1 - pivot.y * sprite.h;
    overlay = `<div class="overlay${behind ? " behind" : ""}" style="left:${left}px;top:${top}px;${artworkStyle(atlas.id, sprite)}"></div>`;
    caption = `${frameLabel(layer.frame)}${behind ? "，在後" : ""}`;
  }
  return `<figure data-frame="${cel.key}"${layerTag}><div class="cel" style="width:${frame.w}px;height:${frame.h}px">${body}${overlay}</div><figcaption>${caption}</figcaption></figure>`;
}

export function appearanceReview(frames: readonly ReviewFrame[], atlas: ReviewAtlas): string {
  const sections = Object.entries(directions).map(([direction, { facing, label }]) => {
    const blocks = Object.entries(actions)
      .map(([pose, { action, label }]) => {
        const cels = frames.filter(({ key }) => key.startsWith(`${direction}/${pose}/`));
        if (cels.length === 0) return "";
        const figures = cels
          .map((cel, index) => figure(cel, atlas, facing, action, index))
          .join("");
        return `<section data-action="${pose}"><h3>${label}</h3><div class="row">${figures}</div></section>`;
      })
      .join("");
    return blocks
      ? `<section data-direction="${direction}"><h2>${label}</h2>${blocks}</section>`
      : "";
  });
  const title = `${appearanceLabel[atlas.id] ?? atlas.id}外觀審查`;
  const views = Object.entries(atlas.frames)
    .map(
      ([key, { frame }]) =>
        `<figure><div class="sample" style="${artworkStyle(atlas.id, frame)}"></div><figcaption>${frameLabel(key)}</figcaption></figure>`,
    )
    .join("");
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>
  body { margin: 24px; background: #161616; color: #f4f1ea; font: 14px/1.4 sans-serif; }
  h1, h2, h3 { font-weight: 600; }
  h2 { margin-top: 28px; }
  .row { display: flex; gap: 16px; flex-wrap: wrap; align-items: end; }
  figure { margin: 0; }
  .cel { position: relative; background-color: #2a241f; }
  .body, .overlay, .sample { background-repeat: no-repeat; image-rendering: pixelated; }
  .body { position: absolute; inset: 0; z-index: 1; }
  .overlay { position: absolute; z-index: 2; }
  .overlay.behind { z-index: 0; }
  .sample { background-color: #2a241f; }
  figcaption { margin-top: 4px; color: #c8c2b8; font-size: 12px; }
</style>
</head>
<body>
<h1>${title}</h1>
<p>逐格核對疊加位置與順序，標記通過或返工。</p>
<section><h2>${atlas.kind === "weapon" ? "角度" : "視圖"}</h2><div class="row">${views}</div></section>
${sections.join("\n")}
</body>
</html>
`;
}

export async function writeAppearanceReviews(root: string) {
  const heroPath = join(root, "atlases", "hero.json");
  const heroText = await readFile(heroPath, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (!heroText) return;
  const hero = JSON.parse(heroText) as { frames: Record<string, Omit<ReviewFrame, "key">> };
  const frames = Object.entries(hero.frames).map(([key, frame]) => ({ key, ...frame }));
  const directory = join(root, "appearance-src");
  const filenames = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });

  await mkdir(join(root, "review"), { recursive: true });
  for (const filename of filenames.filter((name) => name.endsWith(".json")).sort()) {
    const id = basename(filename, ".json");
    const text = await readFile(join(root, "appearances", filename), "utf8");
    const { frames: atlas, meta } = JSON.parse(text) as {
      frames: ReviewAtlas["frames"];
      meta: { kind?: ReviewAtlas["kind"] };
    };
    const html = appearanceReview(frames, { id, kind: meta.kind ?? "weapon", frames: atlas });
    await writeFile(join(root, "review", `${id}.html`), html);
  }
}
