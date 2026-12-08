const bilinearWeights = [9, 3, 3, 1];

// Keep the blend softer on low-contrast shading than across an outline or transparent edge.
function edgeWeight(source, center, neighbor) {
  const centerAlpha = source[center + 3];
  const neighborAlpha = source[neighbor + 3];
  if (centerAlpha < 100 || neighborAlpha < 100) {
    return centerAlpha < 100 === neighborAlpha < 100 ? 1 : 0.75;
  }
  const contrast = Math.max(
    Math.abs(source[center] - source[neighbor]),
    Math.abs(source[center + 1] - source[neighbor + 1]),
    Math.abs(source[center + 2] - source[neighbor + 2]),
  );
  return Math.min(1, Math.max(0.3, (115 - contrast) / 75));
}

/** Refine an isolated RGBA cel at 2×. Alpha-weighted color avoids dark transparent fringes. */
export function refineCharacterCel(source, width, height) {
  const output = new Uint8ClampedArray(source.length * 4);
  const offsets = [0, 0, 0, 0];
  let target = 0;
  for (let y = 0; y < height * 2; y += 1) {
    const sourceY = Math.floor(y / 2);
    const adjacentY = Math.max(0, Math.min(height - 1, sourceY + (y % 2 ? 1 : -1)));
    for (let x = 0; x < width * 2; x += 1) {
      const sourceX = Math.floor(x / 2);
      const adjacentX = Math.max(0, Math.min(width - 1, sourceX + (x % 2 ? 1 : -1)));
      const center = (sourceY * width + sourceX) * 4;
      offsets[0] = center;
      offsets[1] = (sourceY * width + adjacentX) * 4;
      offsets[2] = (adjacentY * width + sourceX) * 4;
      offsets[3] = (adjacentY * width + adjacentX) * 4;
      if (
        !source[center + 3] &&
        !source[offsets[1] + 3] &&
        !source[offsets[2] + 3] &&
        !source[offsets[3] + 3]
      ) {
        target += 4;
        continue;
      }
      let alpha = 0;
      let totalWeight = 0;
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let sample = 0; sample < offsets.length; sample += 1) {
        const offset = offsets[sample];
        const weight = bilinearWeights[sample] * edgeWeight(source, center, offset);
        const opaqueWeight = weight * source[offset + 3];
        totalWeight += weight;
        alpha += opaqueWeight;
        red += source[offset] * opaqueWeight;
        green += source[offset + 1] * opaqueWeight;
        blue += source[offset + 2] * opaqueWeight;
      }
      if (alpha > 0) {
        output[target] = red / alpha;
        output[target + 1] = green / alpha;
        output[target + 2] = blue / alpha;
        output[target + 3] = alpha / totalWeight;
      }
      target += 4;
    }
  }
  return output;
}
