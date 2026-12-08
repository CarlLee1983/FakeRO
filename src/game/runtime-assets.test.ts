import { expect, test } from "vitest";
import { armedMeleeFrames, armedMeleeTexture } from "./armed-melee";
import { runtimeAssetsManifest } from "./runtime-assets";

const manifest = {
  atlases: [
    "cave-bat",
    "grass-rat",
    "hero",
    "hero-female",
    "iron-guard",
    "iron-guard-female",
    "mine-beetle",
    "temple-gatekeeper",
    "temple-priest",
    "thorn-bee",
    "tide-guard",
  ]
    .map((key) => ({ key, frames: ["south/idle/0"] }))
    .concat({ key: armedMeleeTexture, frames: [...armedMeleeFrames] }),
  appearances: [
    ...["dagger", "one-hand-sword", "two-hand-sword", "spear", "axe", "mace"].map((key) => ({
      key,
      frames: ["0", "1", "2", "3", "4", "5", "6", "7"],
    })),
    ...["leather-cap", "iron-helm", "wooden-shield", "iron-shield"].map((key) => ({
      key,
      frames: ["front", "side", "back"],
    })),
  ],
  images: [],
  sounds: ["pickup"],
};

test("素材清單需要完整且無重複的獵場角色圖集", () => {
  const missingBoss = manifest.atlases.filter(({ key }) => key !== "temple-gatekeeper");
  expect(runtimeAssetsManifest.safeParse(manifest).success).toBe(true);
  for (const atlases of [
    missingBoss,
    manifest.atlases.filter(({ key }) => key !== "iron-guard-female"),
    manifest.atlases.filter(({ key }) => key !== armedMeleeTexture),
    manifest.atlases.map((sheet) =>
      sheet.key === armedMeleeTexture ? { ...sheet, frames: sheet.frames.slice(1) } : sheet,
    ),
    manifest.atlases.map((sheet) =>
      sheet.key === armedMeleeTexture
        ? { ...sheet, frames: sheet.frames.filter((frame) => frame !== "northeast/6/5") }
        : sheet,
    ),
    [...missingBoss, { key: "hero", frames: ["south/idle/0"] }],
    [...manifest.atlases, { key: "unlisted", frames: ["south/idle/0"] }],
  ]) {
    expect(runtimeAssetsManifest.safeParse({ ...manifest, atlases }).success).toBe(false);
  }
});

test("素材清單需要所有武器角度與頭盾視圖", () => {
  expect(
    runtimeAssetsManifest.safeParse({
      ...manifest,
      appearances: manifest.appearances.filter(({ key }) => key !== "dagger"),
    }).success,
  ).toBe(false);
  expect(
    runtimeAssetsManifest.safeParse({
      ...manifest,
      appearances: manifest.appearances.map((sheet) =>
        sheet.key === "iron-helm" ? { ...sheet, frames: ["front", "side"] } : sheet,
      ),
    }).success,
  ).toBe(false);
});
