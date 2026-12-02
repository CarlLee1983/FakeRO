import Phaser from "phaser";

export type AssetLoadStatus =
  | { readonly type: "loading"; readonly progress?: number }
  | { readonly type: "failed" }
  | { readonly type: "ready" };

interface RuntimeAssets {
  readonly atlases: readonly string[];
  readonly images: readonly string[];
  readonly sounds: readonly string[];
}

export class AssetLoadingScene extends Phaser.Scene {
  constructor(private readonly report: (status: AssetLoadStatus) => void) {
    super("asset-loading");
  }

  create() {
    const controller = new AbortController();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => controller.abort());
    void this.queueAssets(controller.signal);
  }

  private async queueAssets(signal: AbortSignal) {
    let failed = false;
    const fail = () => {
      if (failed || signal.aborted) return;
      failed = true;
      this.report({ type: "failed" });
    };
    const url = (path: string) => new URL(path, document.baseURI).href;

    try {
      const response = await fetch(url("runtime-assets.json"), { signal });
      if (!response.ok) throw new Error("無法取得素材清單");
      const { atlases, images, sounds }: RuntimeAssets = await response.json();
      if (signal.aborted) return;

      this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, fail);
      this.load.on(Phaser.Loader.Events.PROGRESS, (progress: number) => {
        if (!failed) this.report({ type: "loading", progress });
      });
      this.load.once(Phaser.Loader.Events.COMPLETE, () => {
        if (failed || signal.aborted) return;

        try {
          for (const key of atlases) {
            // Load the JSON as text so a malformed response takes the same path as a failed request.
            const data = JSON.parse(this.cache.text.get(key));
            const texture = this.textures.get(key);
            if (
              !this.textures.exists(key) ||
              !this.textures.addAtlasJSONHash(key, texture, data) ||
              texture.frameTotal <= 1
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

      for (const key of atlases) {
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
    }
  }
}
