import { expect, test } from "vitest";
import { runtimeAssetsManifest } from "./runtime-assets";

const manifest = {
  atlases: [
    "cave-bat",
    "grass-rat",
    "hero",
    "mine-beetle",
    "temple-gatekeeper",
    "temple-priest",
    "thorn-bee",
    "tide-guard",
  ].map((key) => ({ key, frames: ["south/idle/0"] })),
  appearances: [{ key: "one-hand-sword", frames: ["0"] }],
  images: [],
  sounds: ["pickup"],
};

test("素材清單需要完整且無重複的獵場角色圖集", () => {
  const missingBoss = manifest.atlases.filter(({ key }) => key !== "temple-gatekeeper");
  expect(runtimeAssetsManifest.safeParse(manifest).success).toBe(true);
  for (const atlases of [
    missingBoss,
    [...missingBoss, { key: "hero", frames: ["south/idle/0"] }],
    [...manifest.atlases, { key: "unlisted", frames: ["south/idle/0"] }],
  ]) {
    expect(runtimeAssetsManifest.safeParse({ ...manifest, atlases }).success).toBe(false);
  }
});
