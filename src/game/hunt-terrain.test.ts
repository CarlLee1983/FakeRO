import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { readImage } from "../cli/art/images";
import { checkFootAligned } from "../cli/art/terrain";
import { huntingGrounds } from "../domain/hunting-grounds";

type PropManifest = Record<
  string,
  { footWidth: number; footHeight: number; width: number; height: number }
>;

async function propManifest(groundId: string): Promise<PropManifest> {
  const path = fileURLToPath(new URL(`../../assets/art/terrain/${groundId}.json`, import.meta.url));
  const terrain = JSON.parse(await readFile(path, "utf8")) as { props?: PropManifest };
  return terrain.props ?? {};
}

for (const ground of huntingGrounds) {
  test(`${ground.name}的每種障礙物圖寬等於腳底寬且下緣對齊腳底`, async () => {
    const manifests = await propManifest(ground.id);
    const footprints = new Set(ground.obstacles.map(({ width, height }) => `${width}x${height}`));
    for (const footprint of footprints) {
      const spec = manifests[footprint];
      expect(spec, `${ground.name} 缺少障礙物素材 ${footprint}`).toBeDefined();
      if (!spec) continue;
      const filename = fileURLToPath(
        new URL(`../../assets/art/terrain/${ground.id}/prop-${footprint}.png`, import.meta.url),
      );
      const prop = await readImage(filename);
      expect(prop.width).toBe(spec.footWidth);
      expect(prop.width).toBe(spec.width);
      expect(prop.height).toBe(spec.height);
      checkFootAligned(prop, spec.footHeight, filename);
    }
  });
}
