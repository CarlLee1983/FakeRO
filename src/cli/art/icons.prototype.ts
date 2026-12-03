// PROTOTYPE (#184): 16x16 逐點描述 → PNG。拋棄式，不合併。
import { readdir, readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const root = "assets/art/icons";
const palette = new Set<string>(JSON.parse(await readFile("assets/art/palette.json", "utf8")));
const legend: Record<string, string | null> = JSON.parse(await readFile(join(root, "legend.json"), "utf8"));
for (const [ch, hex] of Object.entries(legend)) if (hex && !palette.has(hex)) throw new Error(`legend ${ch}: ${hex} not in palette`);
await mkdir(join(root, "out"), { recursive: true });
const files = (await readdir(root)).filter((f) => f.endsWith(".txt"));
for (const f of files) {
  const rows = (await readFile(join(root, f), "utf8")).trimEnd().split("\n");
  if (rows.length !== 16 || rows.some((r) => r.length !== 16)) throw new Error(`${f}: not 16x16`);
  const data = Buffer.alloc(16 * 16 * 4);
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (!(ch in legend)) throw new Error(`${f}: unknown char ${ch} at ${x},${y}`);
    const hex = legend[ch];
    if (!hex) return;
    const v = Number.parseInt(hex.slice(1), 16), o = (y * 16 + x) * 4;
    data[o] = v >> 16; data[o + 1] = (v >> 8) & 255; data[o + 2] = v & 255; data[o + 3] = 255;
  }));
  const id = f.replace(/\.txt$/, "");
  await sharp(data, { raw: { width: 16, height: 16, channels: 4 } }).png().toFile(join(root, "out", `${id}.png`));
  await sharp(data, { raw: { width: 16, height: 16, channels: 4 } }).resize(32, 32, { kernel: "nearest" }).png().toFile(join(root, "out", `${id}@2x.png`));
}
console.log(`Icons: ${files.length} rendered`);
