import Phaser from "phaser";
import type { AssetLoadStatus } from "../asset-load-status";
import { armedMeleeTexture } from "./armed-melee";
import { atlasJsonForPhaser } from "./atlas-json";
import { installPaperDollAtlas } from "./hero-cels";
import { isHeroTexture } from "./hero-textures";
import {
  assetManifestFingerprint,
  assetManifestMeta,
  assetTimeoutMs,
  runtimeAssetsManifest,
} from "./runtime-assets";

export class AssetLoadingScene extends Phaser.Scene {
  private controller?: AbortController;

  constructor(private readonly report: (status: AssetLoadStatus) => void) {
    super("asset-loading");
  }

  create() {
    const controller = new AbortController();
    this.controller = controller;
    const abort = () => controller.abort();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, abort);
    this.events.once(Phaser.Scenes.Events.DESTROY, abort);
    void this.queueAssets(controller);
  }

  cancel() {
    this.controller?.abort();
  }

  private async queueAssets(controller: AbortController) {
    const { signal } = controller;
    let failed = false;
    const fail = () => {
      if (failed || signal.aborted) return;
      failed = true;
      this.report({ type: "failed" });
    };
    const url = (path: string) => new URL(path, document.baseURI).href;

    const deadline = window.setTimeout(() => {
      fail();
      controller.abort();
    }, assetTimeoutMs);

    try {
      const response = await fetch(url("runtime-assets.json"), { signal });
      if (!response.ok) throw new Error("無法取得素材清單");
      const manifest = runtimeAssetsManifest.parse(await response.json());
      const expected = document.querySelector<HTMLMetaElement>(
        `meta[name="${assetManifestMeta}"]`,
      )?.content;
      if (expected !== undefined && expected !== assetManifestFingerprint(manifest)) {
        throw new Error("素材清單與頁面版本不符");
      }
      const { atlases, images, sounds, appearances } = manifest;
      const sheets = [
        ...atlases.map((sheet) => ({ ...sheet, directory: "atlases" })),
        ...appearances.map((sheet) => ({ ...sheet, directory: "appearances" })),
      ];
      if (signal.aborted) return;

      this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, fail);
      this.load.on(Phaser.Loader.Events.PROGRESS, (progress: number) => {
        if (signal.aborted) return;
        if (!failed) this.report({ type: "loading", progress });
        // Refill Phaser's download queue even when the game clock isn't ticking.
        queueMicrotask(() => {
          if (!signal.aborted) this.load.update();
        });
      });
      this.load.once(Phaser.Loader.Events.COMPLETE, () => {
        if (failed || signal.aborted) return;

        try {
          for (const { key, frames, directory } of sheets) {
            // Load the JSON as text so a malformed response takes the same path as a failed request.
            const data = JSON.parse(this.cache.text.get(key));
            const atlas = atlasJsonForPhaser(key, data);
            const texture = this.textures.get(key);
            const source = texture.source[0];
            const size = data.meta?.size;
            if (
              !this.textures.exists(key) ||
              !source ||
              source.width !== size?.w ||
              source.height !== size?.h ||
              !this.textures.addAtlasJSONHash(key, texture, atlas) ||
              frames.some((frame) => !texture.has(frame))
            ) {
              throw new Error("無法讀取角色素材");
            }
            if (isHeroTexture(key) || key === armedMeleeTexture || directory === "appearances") {
              installPaperDollAtlas(key, data, url(`assets/art/${directory}/${key}.png`));
            }
            this.cache.text.remove(key);
          }
          if (
            images.some((key) => !this.textures.exists(key)) ||
            sounds.some((key) => !this.cache.audio.exists(key))
          ) {
            throw new Error("無法解碼素材");
          }
        } catch {
          fail();
          return;
        }
        this.report({ type: "ready" });
      });

      for (const { key, directory } of sheets) {
        this.load.image(key, url(`assets/art/${directory}/${key}.png`));
        this.load.text(key, url(`assets/art/${directory}/${key}.json`));
      }
      for (const key of images) {
        this.load.image(key, url(`assets/art/terrain/${key}.png`));
      }
      for (const key of sounds) {
        this.load.audio(key, url(`assets/audio/${key}.wav`));
      }
      this.load.start();
    } catch {
      fail();
    } finally {
      window.clearTimeout(deadline);
    }
  }
}
