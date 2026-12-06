import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { heroTextureKeys } from "../../game/hero-textures";
import {
  type ActorAction,
  bodyFrameKey,
  type CelAnchor,
  composePaperDoll,
  type Facing,
  type PaperDollLayer,
  paperDollLayerPosition,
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

const reviewedBodies: Record<(typeof heroTextureKeys)[number], string> = {
  hero: "男初心者",
  "hero-female": "女初心者",
  "iron-guard": "男鐵衛",
  "iron-guard-female": "女鐵衛",
};

const bodyDirections: readonly { facing: Facing; label: string }[] = [
  ...Object.values(directions),
  { facing: "southwest", label: "西南（鏡射東南）" },
  { facing: "west", label: "西（鏡射東）" },
  { facing: "northwest", label: "西北（鏡射東北）" },
];

const viewLabel: Record<string, string> = { front: "正面", side: "側面", back: "背面" };
const partLabel = { weapon: "武器", head: "頭飾", shield: "盾" };

function frameLabel(key: string): string {
  return viewLabel[key] ?? `角度 ${key}`;
}

function artworkStyle(id: string, frame: Rectangle): string {
  return `width:${frame.w}px;height:${frame.h}px;background-image:url(../appearances/${id}.png);background-position:${-frame.x}px ${-frame.y}px`;
}

function overlayPosition(
  layer: PaperDollLayer,
  frame: Rectangle,
  artwork: ReviewAtlas["frames"][string],
): string {
  const { frame: sprite, pivot } = artwork;
  const { x: left, y: top } = paperDollLayerPosition(layer, sprite, pivot, {
    x: frame.w / 2,
    y: frame.h - 1,
  });
  return `left:${left}px;top:${top}px`;
}

function figure(cel: ReviewFrame, atlas: ReviewAtlas, facing: Facing, action: ActorAction): string {
  const { frame } = cel;
  const layer = composePaperDoll({
    appearances: { [atlas.kind]: atlas.id },
    facing,
    action,
    frame: Number(cel.key.split("/")[2]),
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
    overlay = `<div class="overlay${behind ? " behind" : ""}" style="${overlayPosition(layer, frame, artwork)};${artworkStyle(atlas.id, artwork.frame)}"></div>`;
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
        const figures = cels.map((cel) => figure(cel, atlas, facing, action)).join("");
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

function bodyFigure(
  id: string,
  cel: ReviewFrame,
  facing: Facing,
  action: ActorAction,
  equipment: readonly ReviewAtlas[],
): string {
  const { frame } = cel;
  const index = cel.key.split("/")[2] ?? "0";
  const worn = Object.fromEntries(equipment.map((atlas) => [atlas.kind, atlas.id]));
  const layers = composePaperDoll({
    bodyTexture: id,
    appearances: worn,
    facing,
    action,
    frame: Number(index),
    anchor: cel.anchor ?? {},
    cel: { width: frame.w, height: frame.h },
  });
  const children = layers.flatMap((layer) => {
    const attrs = `data-layer="${layer.part}" data-art-frame="${layer.frame}" data-order="${layer.order}" data-flip="${layer.flipX}"`;
    if (layer.part === "body") {
      return [
        `<div ${attrs} style="inset:0;z-index:3;background-image:url(../atlases/${id}.png);background-position:${-frame.x}px ${-frame.y}px"></div>`,
      ];
    }
    const atlas = equipment.find(({ id }) => id === layer.texture);
    const artwork = atlas?.frames[layer.frame];
    if (!atlas || !artwork) return [];
    const position = overlayPosition(layer, frame, artwork);
    const style = artworkStyle(atlas.id, artwork.frame);
    return [`<div ${attrs} style="${position};z-index:${3 + layer.order};${style}"></div>`];
  });
  const caption = action === "sit" ? `${index} · 收起武器和盾` : index;
  return `<figure data-frame="${cel.key}"><div class="cel" style="width:${frame.w}px;height:${frame.h}px">${children.join("")}</div><figcaption>${caption}</figcaption></figure>`;
}

export function bodyAppearanceReview(
  id: (typeof heroTextureKeys)[number],
  frames: readonly ReviewFrame[],
  equipment: readonly ReviewAtlas[],
): string {
  const title = `${reviewedBodies[id]}紙娃娃審查`;
  const sections = bodyDirections.map(({ facing, label }) => {
    const blocks = Object.entries(actions).flatMap(([pose, { action, label }]) => {
      const figures = frames
        .filter(({ key }) => key === bodyFrameKey(facing, action, Number(key.split("/")[2])))
        .map((cel) => bodyFigure(id, cel, facing, action, equipment));
      if (!figures.length) return [];
      return [
        `<section data-action="${pose}"><h3>${label}</h3><div class="row">${figures.join("")}</div></section>`,
      ];
    });
    return blocks.length
      ? `<section data-facing="${facing}"><h2>${label}</h2>${blocks.join("")}</section>`
      : "";
  });
  const controls = equipment.map(
    ({ kind, id }) =>
      `<label><input type="checkbox" id="${kind}" checked> ${appearanceLabel[id]}</label>`,
  );
  const links = heroTextureKeys
    .map((key) => `<a href="${key}-paper-doll.html">${reviewedBodies[key]}</a>`)
    .join(" · ");
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { margin: 24px; background: #161616; color: #f4f1ea; font: 14px/1.4 sans-serif; color-scheme: dark; }
  a { color: #e0d9a1; }
  h1, h2, h3 { font-weight: 600; }
  h2 { margin-top: 32px; }
  .row { display: flex; gap: 14px; flex-wrap: wrap; align-items: end; }
  figure { margin: 0; min-width: 88px; }
  figcaption { margin-top: 6px; color: #c8c2b8; font-size: 12px; }
  .cel { position: relative; background-color: #73705d; zoom: 1.25; }
  .cel > div { position: absolute; background-repeat: no-repeat; image-rendering: pixelated; }
  [data-flip="true"] { transform: scaleX(-1); }
  .controls { display: none; flex-wrap: wrap; gap: 0 16px; border: 0; margin: 0; padding: 0; }
  .controls legend { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  label { display: inline-flex; gap: 6px; align-items: center; min-height: 44px; min-width: 44px; }
  @supports selector(:has(*)) {
    .controls { display: flex; }
    main:has(#zoom:checked) .cel { zoom: 2; }
    main:has(#weapon:not(:checked)) [data-layer="weapon"],
    main:has(#head:not(:checked)) [data-layer="head"],
    main:has(#shield:not(:checked)) [data-layer="shield"] { visibility: hidden; }
  }
</style>
</head>
<body>
<nav aria-label="角色造型">${links}</nav>
<main>
<h1>${title}</h1>
<p>遊戲的 1.25 倍尺寸顯示。逐格確認握點、坐姿收裝、頭飾及盾牌遮擋。 <a href="${id}-anchors.html">看逐格錨點</a></p>
<fieldset class="controls"><legend>檢視圖層</legend>${controls.join("")}<label><input type="checkbox" id="zoom"> 放大至 2 倍</label></fieldset>
${sections.join("\n")}
</main>
</body>
</html>
`;
}

async function readBodyFrames(root: string, id: string): Promise<ReviewFrame[]> {
  const path = join(root, "atlases", `${id}.json`);
  const text = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (!text) return [];
  const body = JSON.parse(text) as { frames: Record<string, Omit<ReviewFrame, "key">> };
  return Object.entries(body.frames).map(([key, frame]) => ({ key, ...frame }));
}

export async function writeAppearanceReviews(root: string) {
  const frames = await readBodyFrames(root, "hero");
  if (!frames.length) return;
  const directory = join(root, "appearance-src");
  const filenames = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });

  const reviewDirectory = join(root, "review");
  await mkdir(reviewDirectory, { recursive: true });
  const equipment: ReviewAtlas[] = [];
  for (const filename of filenames.filter((name) => name.endsWith(".json")).sort()) {
    const id = basename(filename, ".json");
    const text = await readFile(join(root, "appearances", filename), "utf8");
    const { frames: atlas, meta } = JSON.parse(text) as {
      frames: ReviewAtlas["frames"];
      meta: { kind?: ReviewAtlas["kind"] };
    };
    const appearance = { id, kind: meta.kind ?? "weapon", frames: atlas } satisfies ReviewAtlas;
    const html = appearanceReview(frames, appearance);
    await writeFile(join(reviewDirectory, `${id}.html`), html);
    if (id === "one-hand-sword" || id === "iron-helm" || id === "iron-shield") {
      equipment.push(appearance);
    }
  }
  if (equipment.length === 3) {
    for (const id of heroTextureKeys) {
      const body = id === "hero" ? frames : await readBodyFrames(root, id);
      if (!body.length) continue;
      await writeFile(
        join(reviewDirectory, `${id}-paper-doll.html`),
        bodyAppearanceReview(id, body, equipment),
      );
    }
  }
}
