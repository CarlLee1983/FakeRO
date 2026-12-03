import Phaser from "phaser";
import type { AssetLoadStatus } from "../asset-load-status";
import { atlasJsonForPhaser } from "./atlas-json";
import {
  assetManifestFingerprint,
  assetManifestMeta,
  assetTimeoutMs,
  runtimeAssetsManifest,
} from "./runtime-assets";

export class AssetLoadingScene extends Phaser.Scene {
  constructor(private readonly report: (status: AssetLoadStatus) => void) {
    super("asset-loading");
  }

  create() {
    const controller = new AbortController();
    const abort = () => controller.abort();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, abort);
    this.events.once(Phaser.Scenes.Events.DESTROY, abort);
    void this.queueAssets(controller);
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
      const { atlases, images, sounds } = manifest;
      if (signal.aborted) return;

      this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, fail);
      this.load.on(Phaser.Loader.Events.PROGRESS, (progress: number) => {
        if (!failed) this.report({ type: "loading", progress });
      });
      this.load.once(Phaser.Loader.Events.COMPLETE, () => {
        if (failed || signal.aborted) return;

        try {
          for (const { key, frames } of atlases) {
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

      for (const { key } of atlases) {
        this.load.image(key, url(`assets/art/atlases/${key}.png`));
        this.load.text(key, url(`assets/art/atlases/${key}.json`));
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
