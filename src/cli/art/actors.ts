import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { walkCelCount } from "../../game/paper-doll";
import { anchorReviewPage } from "./anchor-review";
import {
  guessSittingAnchor,
  guessStandingAnchor,
  isStandingAnchor,
  type SittingAnchor,
  type StandingAnchor,
} from "./anchors";
import {
  blit,
  canvas,
  checkPixels,
  crop,
  type Image,
  outline,
  png,
  positiveInt,
  quantize,
  type Rect,
  type RGB,
  readImage,
  removeMagenta,
  resize,
  sheetName,
  unionBounds,
} from "./images";

const states = [
  ["idle", 2],
  ["walk", walkCelCount],
  ["attack", 3],
  ["death", 3],
] as const;
const walkInbetweenCounts = [walkCelCount, walkCelCount * 2];
const poses = states.flatMap(([state, count]) =>
  Array.from({ length: count }, (_, index) => `${state}/${index}`),
);
const directions = {
  hero: ["south", "south-east", "east", "north-east", "north"],
  monster: ["south", "north"],
  boss: ["south", "north"],
};

const anchorPoint = z.object({ x: z.int(), y: z.int() });
const poseKey = z.string().regex(/^(?:idle\/[01]|walk\/[0-3]|attack\/[0-2]|death\/[0-2])$/);
const standingAnchorOverride = z.object({
  hand: anchorPoint.optional(),
  head: anchorPoint.optional(),
  weaponAngle: z.int().min(0).max(7).optional(),
  weaponInFront: z.boolean().optional(),
  shieldInFront: z.boolean().optional(),
});

const sourceSchema = z.object({
  sheet: sheetName,
  rows: positiveInt,
  row: z.int().nonnegative(),
  cuts: z.record(z.string().regex(/^(?:[1-9]|1[01])$/), positiveInt).optional(),
  anchors: z.record(poseKey, standingAnchorOverride).optional(),
});

export const actorSchema = z
  .object({
    kind: z.enum(["hero", "monster", "boss"]),
    height: positiveInt,
    nativeStandingCels: z.boolean().optional(),
    walkInbetweens: z
      .record(
        z.string().refine((direction) => directions.hero.includes(direction)),
        z.object({
          sheet: sheetName,
          anchors: z.record(z.string().regex(/^walk\/(?:[4-9]|1[01])$/), standingAnchorOverride),
        }),
      )
      .optional(),
    sittingSheet: sheetName.optional(),
    sittingAnchors: z.record(z.string(), z.object({ head: anchorPoint.optional() })).optional(),
    directions: z.record(z.string(), sourceSchema),
  })
  .superRefine(
    (
      {
        kind,
        height,
        nativeStandingCels,
        walkInbetweens,
        sittingSheet,
        sittingAnchors,
        directions: source,
      },
      context,
    ) => {
      if (
        nativeStandingCels &&
        (kind !== "hero" || Object.values(source).some((row) => row.cuts))
      ) {
        context.addIssue({
          code: "custom",
          path: ["nativeStandingCels"],
          message: "Native standing cels require a hero with equal grid cuts",
        });
      }
      if (walkInbetweens && (kind !== "hero" || !nativeStandingCels)) {
        context.addIssue({
          code: "custom",
          path: ["walkInbetweens"],
          message: "Walk inbetweens require native hero cels",
        });
      }
      if ((kind === "hero") !== (sittingSheet !== undefined)) {
        context.addIssue({
          code: "custom",
          path: ["sittingSheet"],
          message:
            kind === "hero"
              ? "Hero requires a sitting strip"
              : "Only the hero uses a sitting strip",
        });
      }
      if (
        kind === "hero"
          ? height !== 56
          : kind === "boss"
            ? height !== 96
            : height < 32 || height > 64
      ) {
        context.addIssue({
          code: "custom",
          message: `${kind} frame height must be ${kind === "hero" ? "56" : kind === "boss" ? "96" : "32–64"} px`,
        });
      }
      if (
        Object.keys(source).length !== directions[kind].length ||
        !directions[kind].every((direction) => Object.hasOwn(source, direction))
      ) {
        context.addIssue({
          code: "custom",
          message: `${kind} requires directions: ${directions[kind].join(", ")}`,
        });
      }
      const recorded =
        sittingAnchors !== undefined || Object.values(source).some((row) => row.anchors);
      if (kind !== "hero" && recorded) {
        context.addIssue({ code: "custom", message: "Only the hero records anchors" });
      }
      if (
        sittingAnchors &&
        Object.keys(sittingAnchors).some((direction) => !directions.hero.includes(direction))
      ) {
        context.addIssue({
          code: "custom",
          path: ["sittingAnchors"],
          message: `Sitting anchors require directions: ${directions.hero.join(", ")}`,
        });
      }
    },
  );

type Actor = z.infer<typeof actorSchema>;
type Source = z.infer<typeof sourceSchema>;
type ActorPalette = { base: RGB[]; full: RGB[] };
type FrameSource =
  | { kind: "native" | "sitting"; image: Image }
  | { kind: "scaled"; image: Image; bounds: Rect; targetWidth: number };

async function prepareRow(root: string, source: Source, height: number, native: boolean) {
  const path = join(root, "raw", source.sheet);
  const sheet = await readImage(path);
  if (source.row >= source.rows || sheet.width % poses.length || sheet.height % source.rows) {
    throw new Error(
      `${path}: expected grid of ${poses.length} columns × ${source.rows} rows with row ${source.row} present`,
    );
  }

  const width = sheet.width / poses.length;
  const cellHeight = sheet.height / source.rows;
  const top = source.row * cellHeight;
  if (native) {
    if (width !== height || cellHeight !== height) {
      throw new Error(`${path}: expected ${height}×${height} native standing cels`);
    }
    const frames = poses.map((_, index) =>
      crop(sheet, { left: index * width, top, width, height }),
    );
    unionBounds(frames, `${path} row ${source.row}`);
    return { width, sources: frames.map((image): FrameSource => ({ kind: "native", image })) };
  }

  removeMagenta(sheet);
  const cuts = Array.from(
    { length: poses.length + 1 },
    (_, index) => source.cuts?.[index] ?? index * width,
  );
  const paddedWidth = Math.max(...cuts.slice(1).map((cut, i) => cut - (cuts[i] ?? 0)));
  const frames = poses.map((_, index) => {
    const left = cuts[index] ?? 0;
    const right = cuts[index + 1] ?? 0;
    if (left >= right || right > sheet.width) {
      throw new Error(`${path} row ${source.row}: invalid frame cuts at pose ${index + 1}`);
    }
    for (let y = top; y < top + cellHeight; y++) {
      if (
        sheet.data[(y * sheet.width + left) * 4 + 3] ||
        sheet.data[(y * sheet.width + right - 1) * 4 + 3]
      ) {
        throw new Error(
          `${path} row ${source.row}: grid cuts through a pose at frame ${index + 1}`,
        );
      }
    }
    const centered = canvas(paddedWidth, cellHeight);
    const cell = crop(sheet, { left, top, width: right - left, height: cellHeight });
    blit(cell, centered, Math.floor((centered.width - cell.width) / 2), 0);
    return centered;
  });
  const bounds = unionBounds(frames, `${path} row ${source.row}`);
  const targetWidth = Math.max(1, Math.round((bounds.width * (height - 2)) / bounds.height));
  return {
    width: targetWidth + 2,
    sources: frames.map((image): FrameSource => ({ kind: "scaled", image, bounds, targetWidth })),
  };
}

function frameMetadata(x: number, y: number, w: number, h: number) {
  return {
    frame: { x, y, w, h },
    rotated: false,
    trimmed: false,
    spriteSourceSize: { x: 0, y: 0, w, h },
    sourceSize: { w, h },
    pivot: { x: 0.5, y: (h - 1) / h },
  };
}

async function prepareSittingCels(root: string, sheetName: string, size: number) {
  const path = join(root, "raw", sheetName);
  const strip = await readImage(path);
  const width = size * directions.hero.length;
  if (strip.width !== width || strip.height !== size) {
    throw new Error(`${path}: expected a ${width}×${size} sitting strip`);
  }
  const cels = directions.hero.map(
    (direction, column) =>
      [direction, crop(strip, { left: column * size, top: 0, width: size, height: size })] as const,
  );
  unionBounds(
    cels.map(([, image]) => image),
    path,
  );
  return new Map(cels);
}

async function prepareWalkInbetweens(root: string, sheet: string, size: number) {
  const path = join(root, "raw", sheet);
  const strip = await readImage(path);
  const count = strip.width / size;
  if (!walkInbetweenCounts.includes(count) || strip.height !== size) {
    const dimensions = walkInbetweenCounts.map((count) => `${size * count}×${size}`).join(" or ");
    throw new Error(`${path}: expected a ${dimensions} walk inbetween strip`);
  }
  return Array.from({ length: count }, (_, index): FrameSource => {
    const image = crop(strip, { left: index * size, top: 0, width: size, height: size });
    unionBounds([image], `${path}: walk/${walkCelCount + index}`);
    return { kind: "native", image };
  });
}

type AtlasFrame = {
  key: string;
  source: FrameSource;
  metadata: ReturnType<typeof frameMetadata>;
};

async function prepareAtlas(root: string, actor: Actor) {
  const rows = await Promise.all(
    Object.entries(actor.directions).map(async ([direction, source]) => ({
      direction,
      ...(await prepareRow(root, source, actor.height, actor.nativeStandingCels ?? false)),
    })),
  );
  const sitting = actor.sittingSheet
    ? await prepareSittingCels(root, actor.sittingSheet, actor.height - 2)
    : undefined;
  const walk = new Map(
    await Promise.all(
      Object.entries(actor.walkInbetweens ?? {}).map(async ([direction, source]) => {
        const cels = await prepareWalkInbetweens(root, source.sheet, actor.height);
        return [direction, cels] as const;
      }),
    ),
  );
  const frameWidth = Math.max(sitting ? actor.height : 0, ...rows.map((row) => row.width));
  const baseColumns = poses.length + (sitting ? 1 : 0);
  const frames = rows.flatMap(({ direction, sources }, row) => {
    const inbetweens = walk.get(direction) ?? [];
    const celsPerTransition = inbetweens.length / walkCelCount;
    const atlasFrame = (pose: string, source: FrameSource, column: number): AtlasFrame => ({
      key: `${direction}/${pose}`,
      source,
      metadata: frameMetadata(column * frameWidth, row * actor.height, frameWidth, actor.height),
    });
    const rowFrames = sources.flatMap((source, column) => {
      const pose = poses[column] ?? "";
      const frame = atlasFrame(pose, source, column);
      if (!pose.startsWith("walk/")) return [frame];
      // List frames in playback order for review while keeping atlas columns fixed.
      const start = (column - states[0][1]) * celsPerTransition;
      return [
        frame,
        ...inbetweens.slice(start, start + celsPerTransition).map((inbetween, offset) => {
          const index = start + offset;
          return atlasFrame(`walk/${walkCelCount + index}`, inbetween, baseColumns + index);
        }),
      ];
    });
    const sittingCel = sitting?.get(direction);
    if (sittingCel)
      rowFrames.push(atlasFrame("sit/0", { kind: "sitting", image: sittingCel }, poses.length));
    return rowFrames;
  });
  const columns = baseColumns + Math.max(0, ...Array.from(walk.values(), (cels) => cels.length));
  return { frames, width: frameWidth * columns, height: actor.height * rows.length };
}

function renderCel(image: Image, width: number, palette: RGB[]) {
  quantize(image, palette);
  const outlined = outline(image);
  const cel = canvas(width, outlined.height);
  blit(outlined, cel, Math.floor((width - outlined.width) / 2), 0);
  return cel;
}

async function paintFrame(
  source: FrameSource,
  frame: { w: number; h: number },
  palette: ActorPalette,
  key: string,
) {
  if (source.kind === "native") {
    checkPixels(source.image, palette.full, key);
    return source.image;
  }
  const image =
    source.kind === "scaled"
      ? await resize(crop(source.image, source.bounds), source.targetWidth, frame.h - 2)
      : source.image;
  return renderCel(image, frame.w, palette.base);
}

function frameAnchor(actor: Actor, image: Image, key: string): StandingAnchor | SittingAnchor {
  const [direction, action, index] = key.split("/");
  if (action === "sit") {
    const guess = guessSittingAnchor(image);
    const head = actor.sittingAnchors?.[direction ?? ""]?.head;
    return head ? { head } : guess;
  }
  const guess = guessStandingAnchor(image, direction ?? "", action ?? "", Number(index));
  const pose = `${action}/${index}`;
  const override =
    actor.walkInbetweens?.[direction ?? ""]?.anchors[pose] ??
    actor.directions[direction ?? ""]?.anchors?.[pose];
  if (!override) return guess;
  return {
    hand: override.hand ?? guess.hand,
    head: override.head ?? guess.head,
    weaponAngle: override.weaponAngle ?? guess.weaponAngle,
    weaponInFront: override.weaponInFront ?? guess.weaponInFront,
    shieldInFront: override.shieldInFront ?? guess.shieldInFront,
  };
}

function assertFrameAnchor(
  atlasPath: string,
  actor: Actor,
  key: string,
  image: Image,
  actual:
    | {
        hand?: { x: number; y: number };
        head?: { x: number; y: number };
        weaponAngle?: number;
        weaponInFront?: boolean;
        shieldInFront?: boolean;
      }
    | undefined,
) {
  const expected = frameAnchor(actor, image, key);
  if (!isStandingAnchor(expected)) {
    if (actual?.head === undefined) {
      throw new Error(`${atlasPath}: ${key} is missing the head anchor`);
    }
    if (
      actual.hand !== undefined ||
      actual.weaponAngle !== undefined ||
      actual.weaponInFront !== undefined ||
      actual.shieldInFront !== undefined
    ) {
      throw new Error(`${atlasPath}: ${key} has invalid anchors, expected only a head anchor`);
    }
    if (actual.head.x !== expected.head.x || actual.head.y !== expected.head.y) {
      throw new Error(
        `${atlasPath}: ${key} has an invalid head anchor, expected (${expected.head.x}, ${expected.head.y})`,
      );
    }
    return;
  }
  if (
    actual?.hand === undefined ||
    actual.head === undefined ||
    actual.weaponAngle === undefined ||
    actual.weaponInFront === undefined ||
    actual.shieldInFront === undefined
  ) {
    throw new Error(`${atlasPath}: ${key} is missing anchors`);
  }
  if (
    actual.hand.x !== expected.hand.x ||
    actual.hand.y !== expected.hand.y ||
    actual.head.x !== expected.head.x ||
    actual.head.y !== expected.head.y ||
    actual.weaponAngle !== expected.weaponAngle ||
    actual.weaponInFront !== expected.weaponInFront ||
    actual.shieldInFront !== expected.shieldInFront
  ) {
    throw new Error(
      `${atlasPath}: ${key} has invalid anchors, expected hand (${expected.hand.x}, ${expected.hand.y}), head (${expected.head.x}, ${expected.head.y}), angle ${expected.weaponAngle}`,
    );
  }
}

export async function buildActor(root: string, id: string, actor: Actor, palette: ActorPalette) {
  const { frames, width, height } = await prepareAtlas(root, actor);
  const atlas = canvas(width, height);
  const anchors = await Promise.all(
    frames.map(async ({ key, source, metadata: { frame } }) => {
      const cel = await paintFrame(source, frame, palette, key);
      blit(cel, atlas, frame.x, frame.y);
      return actor.kind === "hero" ? frameAnchor(actor, cel, key) : undefined;
    }),
  );

  const file = join(root, "atlases", id);
  await writeFile(`${file}.png`, await png(atlas));
  await writeFile(
    `${file}.json`,
    `${JSON.stringify(
      {
        frames: Object.fromEntries(
          frames.map(({ key, metadata }, index) => [
            key,
            anchors[index] ? { ...metadata, anchor: anchors[index] } : metadata,
          ]),
        ),
        meta: {
          image: `${id}.png`,
          format: "RGBA8888",
          size: { w: width, h: height },
          scale: "1",
        },
      },
      null,
      2,
    )}\n`,
  );
  if (actor.kind !== "hero") return;
  await mkdir(join(root, "review"), { recursive: true });
  await writeFile(
    join(root, "review", `${id}-anchors.html`),
    anchorReviewPage(
      id,
      frames.flatMap(({ key, metadata }, index) => {
        const anchor = anchors[index];
        return anchor ? [{ key, frame: metadata.frame, anchor }] : [];
      }),
    ),
  );
}

const metadata = z.object({
  frames: z.record(
    z.string(),
    z.object({
      frame: z.object({
        x: z.int().nonnegative(),
        y: z.int().nonnegative(),
        w: positiveInt,
        h: positiveInt,
      }),
      pivot: z.object({ x: z.number(), y: z.number() }),
      anchor: z
        .object({
          hand: z.object({ x: z.number(), y: z.number() }).optional(),
          head: z.object({ x: z.number(), y: z.number() }).optional(),
          weaponAngle: z.number().optional(),
          weaponInFront: z.boolean().optional(),
          shieldInFront: z.boolean().optional(),
        })
        .optional(),
    }),
  ),
  meta: z.object({ image: sheetName, size: z.object({ w: positiveInt, h: positiveInt }) }),
});

export async function checkActor(root: string, id: string, actor: Actor, palette: ActorPalette) {
  const file = join(root, "atlases", id);
  const atlasPath = `${file}.json`;
  const atlas = metadata.parse(JSON.parse(await readFile(atlasPath, "utf8")));
  const imagePath = `${file}.png`;
  const image = await readImage(imagePath);
  const expected = await prepareAtlas(root, actor);
  const frameCounts = `idle/walk/attack/death frame counts 2/4/3/3${actor.sittingSheet ? " plus one sit frame" : ""} for each direction${actor.walkInbetweens ? " and walk inbetween frames from each configured strip" : ""}`;
  if (Object.keys(atlas.frames).length !== expected.frames.length) {
    throw new Error(`${atlasPath}: expected ${frameCounts}`);
  }
  if (image.width !== expected.width || image.height !== expected.height) {
    throw new Error(
      `${imagePath}: expected atlas dimensions ${expected.width}×${expected.height} from source sheets, got ${image.width}×${image.height}`,
    );
  }
  if (
    atlas.meta.image !== `${id}.png` ||
    atlas.meta.size.w !== image.width ||
    atlas.meta.size.h !== image.height
  ) {
    throw new Error(`${atlasPath}: metadata does not match ${imagePath}`);
  }
  const cels: Image[] = [];
  for (const {
    key,
    source,
    metadata: { frame, pivot },
  } of expected.frames) {
    const actualMetadata = atlas.frames[key];
    if (!actualMetadata) {
      throw new Error(`${atlasPath}: missing ${key}; expected ${frameCounts}`);
    }
    const { frame: actual } = actualMetadata;
    if (actual.w !== frame.w || actual.h !== frame.h) {
      throw new Error(
        `${atlasPath}: ${key} has invalid frame dimensions, expected ${frame.w}×${frame.h}`,
      );
    }
    if (actual.x !== frame.x || actual.y !== frame.y) {
      throw new Error(
        `${atlasPath}: ${key} has invalid frame position (${actual.x}, ${actual.y}), expected (${frame.x}, ${frame.y})`,
      );
    }
    if (actualMetadata.pivot.x !== pivot.x || actualMetadata.pivot.y !== pivot.y) {
      throw new Error(`${atlasPath}: ${key} has invalid pivot, expected (${pivot.x}, ${pivot.y})`);
    }
    const cel = crop(image, { left: frame.x, top: frame.y, width: frame.w, height: frame.h });
    const painted =
      actor.kind === "hero" || source.kind !== "scaled"
        ? await paintFrame(source, frame, palette, key)
        : undefined;
    if (painted && source.kind !== "scaled" && !cel.data.equals(painted.data)) {
      const label = source.kind === "native" ? "standing sheet" : "sitting strip";
      throw new Error(`${imagePath}: ${key} pixels do not match the ${label}`);
    }
    if (actor.kind === "hero" && painted) {
      assertFrameAnchor(atlasPath, actor, key, painted, actualMetadata.anchor);
    }
    cels.push(cel);
  }
  checkPixels(image, actor.nativeStandingCels ? palette.full : palette.base, imagePath);
  unionBounds(cels, imagePath);
}
