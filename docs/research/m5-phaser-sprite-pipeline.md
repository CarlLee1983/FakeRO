# Phaser 4 的精靈與動畫管線（里程碑 5 research）

對應 [#92](https://github.com/CarlLee1983/FakeRO/issues/92)，屬地圖 [#90](https://github.com/CarlLee1983/FakeRO/issues/90)。只查事實與做法，不做設計決定。查證日期 2026-12-02。

## 結論

1. **Phaser 4.2.1 內建的管線足以支撐精靈化，不需要額外套件。** 紋理圖集（atlas）、動畫、受擊閃白、音效解鎖都是內建功能，授權為 MIT。
2. **受擊閃白用內建的 tint 填色模式**：`sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL)`，到時間再 `clearTint()`。Phaser 3 的 `setTintFill()` 在 4 已移除，呼叫只會報錯。
3. **傷害數字**目前是 `add.text` 加 tween。若改用位圖字型（BitmapText）會較省，但掉落物名稱含中文，仍須留 Text。
4. **最大的驗證風險不在 Phaser，而在現有 e2e 的取樣方式。** `readHuntScreen` 靠 11 個寫死的 RGB 色碼從截圖辨識玩家、怪物與前搖，換成精靈後這套辨識全部失效；11 個 spec／輔助檔共 69 處呼叫。
5. **音效自動播放限制 Phaser 已內建處理**，專案不必自己寫解鎖碼，但要確認遊戲第一次互動發生在 canvas 或其祖先元素的 `touchend`／`mousedown` 等事件上。
6. **素材預算沒有一手來源給出數字**，下文標為推論，建議由後續 ticket 訂定。

## 目前專案狀態（已查證，來自 origin/main 27f2ba0）

| 項目 | 現況 | 來源 |
| --- | --- | --- |
| Phaser 版本 | 4.2.1，Vite 8，`base: "/FakeRO/"` | `package.json`、`vite.config.ts` |
| 遊戲設定 | `type: AUTO`、960x540、`Scale.FIT`、Arcade Physics、`input.keyboard: false`，沒有 `render` 設定 | `src/game/create-game.ts` |
| 素材 | `src/` 與 `public/` 都沒有圖檔與音檔，全部用 Graphics、Rectangle、Text 繪製 | 目錄檢查 |
| 傷害數字／拾取文字 | `add.text` 加描邊，再用 tween 上飄淡出後 destroy | `src/game/hunt-scene.ts`（約 640–700、815–835 行） |
| 現有正式建置大小（未含素材） | JS 1,574.82 kB，gzip 422.74 kB | 在 worktree 執行 `vite build` 實測 |

## 1. 載入紋理圖集

- 載入方式：`this.load.atlas(key, png, json)` 接 TexturePacker 的 JSON Hash／Array；另有 `atlasXML`、`multiatlas`（圖集跨多張貼圖）、`unityAtlas`、`aseprite`。已查證：[loader filetypes 清單](https://github.com/phaserjs/phaser/blob/v4.2.1/src/loader/filetypes/index.js)、套件內 `skills/loading-assets/SKILL.md` 的 Loading Atlases 一節。
- 固定格線的圖用 `spritesheet()`（以編號取格），打包圖集用 `atlas()`（以名稱取格）。已查證：同上 SKILL.md。
- Phaser 4 另附一種緊湊格式 PCT（`.pct`），有專用載入器 [PCTAtlasFile.js](https://github.com/phaserjs/phaser/blob/v4.2.1/src/loader/filetypes/PCTAtlasFile.js) 與規格文件（套件內 `docs/Phaser Compact Texture Atlas Format Specification/`）。工具鏈支援度未查，推論：除非有現成匯出器，否則不值得採用。
- 載入畫面所需的事件：`progress`（0 到 1）、`complete`、`loaderror`；載入設定可調 `maxParallelDownloads`、`maxRetries`、`timeout`。已查證：套件內 `skills/loading-assets/SKILL.md`（Load Events、URL Resolution 兩節）。對應地圖 Not yet specified 的「載入畫面與載入失敗處理」。
- Vite 與 `base: "/FakeRO/"` 的整合：
  - `public/` 下的檔案原樣複製到輸出根目錄，引用要用根絕對路徑（[Vite：Assets](https://vite.dev/guide/assets)）。base 為子路徑時，路徑須含 `/FakeRO/` 前綴；Vite 該頁沒有說明 `base` 如何作用於 `public` 資源，這點**未查證**，實作時以 `import.meta.env.BASE_URL` 組路徑並實測較穩。
  - 用 `import url from "./x.png"` 引入會得到解析後的 URL；小於 `build.assetsInlineLimit`（預設 4096 位元組）的資產會被內嵌成 base64（[Vite：build.assetsInlineLimit](https://vite.dev/config/build-options)）。已查證。推論：整張圖集遠大於 4 KiB，不會被內嵌，但小圖示若各自 import 會被內嵌進 JS，增加主 bundle。

## 2. 定義動畫（待機、移動、出手、死亡）

- `this.anims.create({ key, frames, frameRate | duration, repeat })` 建立全域動畫；`sprite.anims.create` 建立只屬於單一精靈的版本。圖集用 `this.anims.generateFrameNames(atlasKey, { prefix, start, end, zeroPad })` 取格。已查證：套件內 `skills/animations/SKILL.md`。
- 可以只給 `duration` 由 Phaser 反算 `frameRate`，兩者都給時以 `frameRate` 為準。已查證：[Animation.js 的 calculateDuration](https://github.com/phaserjs/phaser/blob/v4.2.1/src/animations/Animation.js)。這對「出手動作長度對齊前搖時間」有用：domain 的前搖毫秒數可直接當 `duration`。
- 事件：`animationstart`、`animationcomplete`、`animationcomplete-<key>`、`animationupdate`、`animationstop`、`animationrepeat`。無限重複（`repeat: -1`）的動畫不會觸發 complete；所有「停止」類方法觸發的是 `animationstop` 而非 complete。已查證：套件內 `skills/animations/SKILL.md`。死亡動畫用 `animationcomplete-<key>` 再 destroy 是標準做法（推論，來自上述事件語意）。
- 動畫由 Phaser 自己的遊戲迴圈推進，並可用 `anims.globalTimeScale` 或播放設定的 `timeScale` 調速。已查證：同上。
- Aseprite 匯出可用 `load.aseprite` 加 `anims.createFromAseprite(key)` 一次建好動畫（[AnimationManager.js](https://github.com/phaserjs/phaser/blob/v4.2.1/src/animations/AnimationManager.js )）。已查證存在；是否採用屬工具鏈決策。
- 規則與動畫的關係（推論）：domain 是時間的權威，動畫只是呈現。出手動作應以 domain 的前搖長度設 `duration`，傷害數字在 domain 事件到達時生成，而不是等動畫某一格。

## 3. 受擊閃白與傷害數字

- **閃白**：Phaser 4 的 tint 有獨立模式，`Phaser.TintModes.FILL` 的原始碼註解寫明「可用來讓物件被打到時閃白」；`setTintFill()` 已移除並在呼叫時報錯，要改用 `setTint(color).setTintMode(Phaser.TintModes.FILL)`；`clearTint()` 會把顏色與模式都還原成預設。已查證：[TintModes.js](https://github.com/phaserjs/phaser/blob/v4.2.1/src/renderer/TintModes.js)、[Tint.js](https://github.com/phaserjs/phaser/blob/v4.2.1/src/gameobjects/components/Tint.js)。tint 只在 WebGL 渲染器生效（TintModes.js 註解）。
- 還原時機用 `this.time.delayedCall(ms, …)`（場景時鐘）而非 `setTimeout`，場景暫停時才會一起暫停（推論，依 Phaser 場景時鐘語意；專案 `create-game.ts` 的暫停機制是 `scene.pause`）。
- 另有 Phaser 4 的濾鏡系統（`enableFilters()`、`filters.internal.addGlow()`、`addColorMatrix()` 等），但每個物件需額外的離屏渲染；該文件自己建議能用 internal 就用 internal。已查證：套件內 `skills/filters-and-postfx/SKILL.md`。推論：閃白只需整體變白，tint 填色模式成本更低，濾鏡留給鏡頭層級效果。
- **傷害數字**：Text 物件每次內容變動都要重建 Canvas 紋理，BitmapText 為預先渲染字型、可批次繪製，官方建議「分數、計時與大量出現的文字用 BitmapText」。已查證：套件內 `skills/text-and-bitmaptext/SKILL.md` 的 Text vs BitmapText 表。BitmapText 的描邊（stroke）與漸層不支援，只有陰影；字型要先做成位圖字型（`load.bitmapFont`）。推論：傷害數字只含數字，適合改位圖字型；拾取通知含中文物品名，字元集太大，維持 Text。
- 上飄淡出可沿用現有 tween（`y` 與 `alpha`），不需改。

## 4. 素材格式與手機體積預算

- 紋理大小上限：Phaser 以 `maxTextureSize` 設定值為準（[WebGLRenderer.getMaxTextureSize](https://github.com/phaserjs/phaser/blob/v4.2.1/src/renderer/webgl/WebGLRenderer.js)），實際值來自 GPU。**未查證**任何一手來源給出各手機 GPU 的上限數字。推論（保守作法）：單張圖集 2048x2048 以內，超過就用 `multiatlas` 拆頁。
- 壓縮紋理：Phaser 支援 PVR／KTX 容器內的 ASTC、ETC、PVRTC、S3TC，`this.load.texture(key, { ASTC, ETC, PVRTC, S3TC, IMG })` 依序挑裝置支援者，最後以 PNG 為備援。壓縮紋理**檔案比 PNG 大、但佔 GPU 記憶體小**，下載階段靠 Brotli／GZIP 壓縮。已查證：套件內 `docs/WebGL Compressed Textures/WebGL Compressed Textures in Phaser.md`。推論：本專案目標是手機瀏覽器的首次載入時間，壓縮紋理反而增加下載量，只在 GPU 記憶體吃緊時才有價值，初版建議只用 PNG。
- 像素風設定：Phaser 4 區分 `render.pixelArt`（最近鄰＋整數座標，要避免縮放與旋轉）與 `render.smoothPixelArt`（可縮放旋轉）；預設 `antialias: true`、`roundPixels: false`。已查證：[Config.js](https://github.com/phaserjs/phaser/blob/v4.2.1/src/core/Config.js)、套件內 `docs/Phaser 4 Pixel Art Guide/`。本專案的 Scale.FIT 會依視窗縮放畫布，若美術風格是像素風，必須在這兩者中擇一；Q 版非像素風維持預設即可。這是美術風格基準 ticket 要先定的前提。
- **沒有查到的**：「首次載入時間」的目標值、手機的總記憶體預算。這些是產品決策，不是 Phaser 的事實；可量測的基準是現有 gzip 422.74 kB 的 JS。

## 5. 現有驗證在精靈化後的處境

這部分來自專案原始碼的實際檢查，不是 Phaser 文件。

| 驗證 | 現況 | 精靈化後 |
| --- | --- | --- |
| `tests/e2e/hunt-screen.ts` 的 `readHuntScreen` | 對整張截圖找 11 個寫死的 RGB（玩家 `0xffedb0`、各怪物、前搖、掉落物、立柱等），連通區塊合併成形狀，再用寬高過濾辨識實體，並以 `0x354b39` 判斷受傷 | **全部失效**。貼圖有漸層、描邊與抗鋸齒，色碼比對不成立；寬高過濾與血條探針座標也會變。共 69 處呼叫，分布於 11 個檔案 |
| `tests/e2e/hud-sampler.ts` 的 `hudPixel` | 以 CSS 像素截圖取單點 RGB，與例如 `[224, 90, 78, 255]` 的字面值比對 | 只要 HUD 或快捷列改外觀就需重新校準。`hudPixel` 在 9 個檔案共 33 處使用。獵場 HUD 之外的點（例如血條、能量條）若仍以 Graphics 繪製則不受影響 |
| 前搖、範圍、拾取的斷言 | 目前都靠上述像素辨識 | 需要新的觀測管道（見下） |

可行做法（推論，屬設計決策，留給 spec 取捨）：

- **A. 測試用狀態探針**：場景提供只讀的測試用快照（實體位置、前搖狀態、動畫鍵、tint 狀態），Playwright 用 `page.evaluate` 讀取。可量測項（傷害數字與結算同刻、閃白時長）只能用這種方式測，因為像素取樣無法分辨「為什麼變白」。代價是正式程式碼多一個測試出口，需要受 ADR 0001／ARCHITECTURE 邊界檢視。
- **B. 保留像素辨識但改用辨識用色塊**：例如在測試建置中讓前搖與範圍的 Graphics 疊層維持原色碼，只換角色與怪物外觀。可保住既有「前搖／範圍／拾取斷言原樣通過」的繼承驗收，但怪物位置仍需 A 或新的辨識。推論：Graphics 疊層（前搖、範圍）本來就不屬於精靈化範圍，這部分最可能原樣沿用。
- 時間控制：Playwright 的 `page.clock` 會接管 Date、setTimeout、requestAnimationFrame 與 performance，提供 `install`、`runFor`、`fastForward`、`pauseAt`（[Playwright Clock](https://playwright.dev/docs/clock)，已查證）。專案已用它推進戰鬥流程（`tests/e2e/hunt-clock.ts`），動畫與 tween 由 Phaser 迴圈推進，同樣受控。**動畫推進是否隨 clock 逐格確定，未實測**。

## 6. 音效載入與手機自動播放

- 載入：`this.load.audio(key, [mp3, ogg…])`，Phaser 依裝置偵測（`canPlayType`）挑第一個能播的網址；也有 `audioSprite`（單檔多音效加 JSON 定義）。已查證：[AudioFile.js](https://github.com/phaserjs/phaser/blob/v4.2.1/src/loader/filetypes/AudioFile.js)、[device/Audio.js](https://github.com/phaserjs/phaser/blob/v4.2.1/src/device/Audio.js)。三類打擊音效（普攻命中、受擊、拾取）檔案很小，單檔載入即可，audioSprite 不是必要。
- 格式：MDN 建議至少兩種格式，MP3 與 Ogg Vorbis 涵蓋最廣，AAC（MP4 容器）支援度與 MP3 相同（[MDN：跨瀏覽器音訊基礎](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Audio_and_video_delivery/Cross-browser_audio_basics)）。Safari 對 Ogg 的支援 MDN 該頁**未說明**。推論：只提供 MP3（或 MP3 加 m4a）最安全。
- 自動播放：Web Audio 的 AudioContext 在使用者互動前處於 suspended，需在互動後 `resume()`（[Chrome 自動播放政策](https://developer.chrome.com/blog/autoplay)，已查證）。Phaser 的 `WebAudioSoundManager.unlock()` 在 `document.body` 上監聽 `touchstart`、`touchend`、`mousedown`、`mouseup`、`keydown`，任一觸發就 `context.resume()`，成功後移除監聽並把 `unlocked` 設為 true；HTML5 Audio 備援在支援觸控的裝置上以 `touchend` 解鎖。已查證：[WebAudioSoundManager.js](https://github.com/phaserjs/phaser/blob/v4.2.1/src/sound/webaudio/WebAudioSoundManager.js) 第 348–387 行、[HTML5AudioSoundManager.js](https://github.com/phaserjs/phaser/blob/v4.2.1/src/sound/html5/HTML5AudioSoundManager.js)。
- 對本專案的含意：城鎮選單是疊在 canvas 上的 DOM（ADR 0002），點擊會冒泡到 `body`，所以玩家按下選單按鈕時 Phaser 就已解鎖，不必另做「點擊開始」畫面。`input.keyboard: false` 只影響 Phaser 自己的鍵盤輸入，解鎖監聽是直接掛在 DOM 上，不受影響（原始碼可見，**未實機驗證**）。未解鎖時呼叫播放，Phaser 會在 `UNLOCKED` 事件後才執行（推論，依套件內 `skills/audio-and-sound/SKILL.md` 的 Browser Autoplay Policy 一節）。對應地圖 Not yet specified 的「音效在手機瀏覽器自動播放限制下的啟用方式」。
- iOS 實機行為（切背景、靜音鍵）：`skills/audio-and-sound/SKILL.md` 提到 Phaser 在 `VISIBLE` 事件做 suspend／resume；實機表現**未驗證**。

## 授權

Phaser 4.2.1 以 MIT 授權發行，著作權人 Richard Davey、Phaser Studio Inc.（套件內 `LICENSE.md`，已讀原文）。TexturePacker、Aseprite 等素材工具的授權與其輸出檔的權利歸屬**本次未查**，屬工具鏈決策時要處理的事。

## 未解問題

1. 美術風格是像素風還是平滑向量／手繪：決定 `pixelArt`、`smoothPixelArt` 或預設，以及縮放策略。
2. 驗證觀測管道選 A（狀態探針）、B（保留色碼疊層）或混用：牽動 ARCHITECTURE 邊界，建議進 grill。
3. 手機體積與首次載入時間的目標值（產品決策，需實機基準）。
4. 目標手機的 GPU 紋理上限與音訊實機行為（需實機量測，本次未做）。
5. `base` 子路徑下 `public/` 素材的 URL 組法，需在 `vite preview` 實測。
