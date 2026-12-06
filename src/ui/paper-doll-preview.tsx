import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Character } from "../domain/character";
import { huntAppearances } from "../game/appearances";
import { heroPaperDollLayers, loadPaperDollAtlas, paperDollImage } from "../game/hero-cels";
import { heroTexture } from "../game/hero-textures";

export function PaperDollPreview({
  character,
  direction = "south",
  layout,
}: {
  character: Character;
  direction?: "south" | "east" | "north";
  layout?: (artwork: VNode | null, feedback: VNode | null) => VNode;
}) {
  const texture = heroTexture(character);
  const { weapon, head, shield } = huntAppearances(character);
  const [attempt, setAttempt] = useState(0);
  const request = [texture, weapon, head, shield, attempt].join("/");
  const [result, setResult] = useState<{ request: string; failed: boolean }>();
  useEffect(() => {
    let mounted = true;
    const appearances = [texture, weapon, head, shield].filter((key) => key !== undefined);
    // The roster can show the character before Phaser starts its asset loader.
    void Promise.allSettled(appearances.map((key) => loadPaperDollAtlas(key, attempt > 0))).then(
      (results) => {
        if (mounted)
          setResult({ request, failed: results.some(({ status }) => status === "rejected") });
      },
    );
    return () => {
      mounted = false;
    };
  }, [texture, weapon, head, shield, request, attempt]);

  if (result?.request !== request) return layout?.(null, null) ?? null;

  const layers = heroPaperDollLayers(
    { weapon, head, shield },
    direction,
    "idle",
    0,
    texture,
  ).flatMap((layer) => {
    const image = paperDollImage(layer);
    return image ? [{ layer, ...image }] : [];
  });
  const required = [texture, weapon, head, shield].filter((key) => key !== undefined);
  if (result.failed || layers.length !== required.length) {
    const feedback = (
      <div class="paper-doll-feedback">
        <span role="status">角色外觀暫時無法顯示</span>
        <button type="button" onClick={() => setAttempt((count) => count + 1)}>
          重試預覽
        </button>
      </div>
    );
    return layout ? layout(null, feedback) : feedback;
  }

  const left = Math.min(...layers.map(({ x }) => x));
  const top = Math.min(...layers.map(({ y }) => y));
  const width = Math.max(...layers.map(({ x, frame }) => x + frame.w)) - left;
  const height = Math.max(...layers.map(({ y, frame }) => y + frame.h)) - top;

  const artwork = (
    <span
      role="img"
      aria-label="角色外觀"
      style={{
        position: "relative",
        display: "block",
        inlineSize: "100%",
        aspectRatio: `${width} / ${height}`,
      }}
    >
      {layers.map(({ layer, imageUrl, atlasWidth, frame, x, y }) => (
        <span
          key={layer.part}
          data-paper-doll-part={layer.part}
          data-paper-doll-appearance={layer.texture}
          data-paper-doll-frame={layer.frame}
          style={{
            position: "absolute",
            overflow: "hidden",
            left: `${((x - left) * 100) / width}%`,
            top: `${((y - top) * 100) / height}%`,
            width: `${(frame.w * 100) / width}%`,
            height: `${(frame.h * 100) / height}%`,
            transform: layer.flipX ? "scaleX(-1)" : undefined,
          }}
        >
          <img
            alt=""
            src={imageUrl}
            onError={() =>
              setResult((current) =>
                current?.request === request ? { request, failed: true } : current,
              )
            }
            draggable={false}
            style={{
              position: "absolute",
              left: `${(-frame.x * 100) / frame.w}%`,
              top: `${(-frame.y * 100) / frame.h}%`,
              width: `${(atlasWidth * 100) / frame.w}%`,
              maxWidth: "none",
              imageRendering: "pixelated",
            }}
          />
        </span>
      ))}
    </span>
  );
  return layout ? layout(artwork, null) : artwork;
}
