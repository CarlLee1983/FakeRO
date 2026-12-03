// PROTOTYPE (#184): 依管線自己的去背結果找切點。拋棄式。
import { readImage, removeMagenta } from "./images";
const ids = process.argv.slice(2);
const out: Record<string, Record<number, Record<string, number | null>>> = {};
for (const id of ids) {
  const sheet = await readImage(`assets/art/raw/${id}-sheet.png`);
  removeMagenta(sheet);
  const cw = sheet.width / 12, ch = sheet.height / 2;
  out[id] = {};
  for (const row of [0, 1]) {
    const clear = Array.from({ length: sheet.width }, (_, x) => {
      for (let y = row * ch; y < (row + 1) * ch; y++) if (sheet.data[(y * sheet.width + x) * 4 + 3]) return false;
      return true;
    });
    const cuts: Record<string, number | null> = {};
    for (let k = 1; k < 12; k++) {
      const b = Math.round(k * cw);
      if (clear[b] && clear[b - 1]) continue;
      let best: number | null = null;
      for (let x = Math.floor((k - 0.5) * cw) + 1; x < (k + 0.5) * cw; x++)
        if (clear[x] && clear[x - 1] && (best === null || Math.abs(x - b) < Math.abs(best - b))) best = x;
      cuts[k] = best;
    }
    out[id][row] = cuts;
  }
}
process.stdout.write(JSON.stringify(out));
