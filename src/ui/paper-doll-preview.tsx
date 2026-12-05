import type { Character } from "../domain/character";
import { huntAppearances } from "../game/appearances";
import { heroPaperDollLayers, paperDollImage } from "../game/hero-cels";

export function PaperDollPreview({ character }: { character: Character }) {
  const layers = heroPaperDollLayers(huntAppearances(character), "south", "idle", 0).flatMap(
    (layer) => {
      const image = paperDollImage(layer);
      return image ? [{ layer, ...image }] : [];
    },
  );
  if (!layers.length) return null;

  const left = Math.min(...layers.map(({ x }) => x));
  const top = Math.min(...layers.map(({ y }) => y));
  const width = Math.max(...layers.map(({ x, frame }) => x + frame.w)) - left;
  const height = Math.max(...layers.map(({ y, frame }) => y + frame.h)) - top;

  return (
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
}
