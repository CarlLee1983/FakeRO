import { globSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import {
  assetManifestFingerprint,
  assetManifestMeta,
  runtimeAssetsManifest,
} from "./src/game/runtime-assets";

const runtimeManifest = "runtime-assets.json";

// Keep finished assets addressable from the page, including when a browser fixture replaces the main bundle.
function runtimeAssets(base: string): Plugin {
  function collect(pattern: string, prefix: string, suffix: string) {
    return globSync(pattern)
      .sort()
      .map((file) => file.slice(prefix.length, -suffix.length));
  }

  function manifest() {
    const atlasKeys = collect("assets/art/atlases/*.json", "assets/art/atlases/", ".json");
    const appearanceKeys = collect(
      "assets/art/appearances/*.json",
      "assets/art/appearances/",
      ".json",
    );
    const images = collect(
      "assets/art/terrain/*/{tile-*,prop-*,decoration-*,overlay-*,border-*}.png",
      "assets/art/terrain/",
      ".png",
    );
    const sounds = collect("assets/audio/*.wav", "assets/audio/", ".wav");
    const textureFiles = collect("assets/art/atlases/*.png", "assets/art/atlases/", ".png");
    const appearanceFiles = collect(
      "assets/art/appearances/*.png",
      "assets/art/appearances/",
      ".png",
    );
    if (atlasKeys.join() !== textureFiles.join()) {
      throw new Error("每個角色 atlas 都須有一對 PNG 與 JSON");
    }
    if (appearanceKeys.join() !== appearanceFiles.join()) {
      throw new Error("每個外觀都須有一對 PNG 與 JSON");
    }
    const atlases = atlasKeys.map((key) => {
      const { frames } = JSON.parse(readFileSync(`assets/art/atlases/${key}.json`, "utf8"));
      return { key, frames: Object.keys(frames) };
    });
    const appearances = appearanceKeys.map((key) => {
      const { frames } = JSON.parse(readFileSync(`assets/art/appearances/${key}.json`, "utf8"));
      return { key, frames: Object.keys(frames) };
    });
    return runtimeAssetsManifest.parse({ atlases, images, sounds, appearances });
  }

  return {
    name: "fakero-runtime-assets",
    transformIndexHtml() {
      return [
        {
          tag: "meta",
          attrs: { name: assetManifestMeta, content: assetManifestFingerprint(manifest()) },
        },
      ];
    },
    configureServer(server) {
      server.middlewares.use(`${base}${runtimeManifest}`, (_request, response) => {
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify(manifest()));
      });
    },
    generateBundle() {
      const assets = manifest();
      const files = [
        ...assets.atlases.flatMap(({ key }) => [
          `assets/art/atlases/${key}.png`,
          `assets/art/atlases/${key}.json`,
        ]),
        ...assets.appearances.flatMap(({ key }) => [
          `assets/art/appearances/${key}.png`,
          `assets/art/appearances/${key}.json`,
        ]),
        ...assets.images.map((key) => `assets/art/terrain/${key}.png`),
        ...assets.sounds.map((key) => `assets/audio/${key}.wav`),
      ];
      this.emitFile({ type: "asset", fileName: runtimeManifest, source: JSON.stringify(assets) });
      for (const file of files) {
        this.emitFile({ type: "asset", fileName: file, source: readFileSync(file) });
      }
    },
  };
}

const base = "/FakeRO/";

export default defineConfig({
  base,
  plugins: [runtimeAssets(base)],
  test: {
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/domain/**/*.ts"],
      exclude: ["src/domain/**/*.test.ts"],
      thresholds: { lines: 80, statements: 80, branches: 80, functions: 80 },
    },
  },
});
