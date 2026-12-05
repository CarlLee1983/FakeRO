# 獵場美術素材

執行 `bun run art:build` 從原圖產出素材。執行 `bun run art:check` 檢查已產出的圖與 atlas 資料，CI 透過 `bun run check` 執行同一個檢查。將原圖、描述檔、成品和 [來源紀錄](PROVENANCE.md) 一起提交。

## 角色與怪物

原始 PNG 放在 `raw/`。用 `actors/<id>.json` 指定素材類型（`hero`、`monster` 或 `boss`）、成品每幀高度 `height`，以及各個 `directions` 的 `sheet`、總列數 `rows` 和列索引 `row`（從 0 開始）。每列依順序有待機 2 幀、移動 4 幀、出手 3 幀、死亡 3 幀。若原圖姿勢越過等格切點，可用 `cuts` 指定切點（鍵為切點前的幀數，值為原圖 x 座標），沿該列的洋紅空白切開。

角色描述檔另以 `sittingSheet` 指定一張 270×54 px 的透明底坐姿圖。從左到右是 `south`、`south-east`、`east`、`north-east`、`north` 五個 54×54 px 的等寬格。每格在來源圖內水平置中並將接地像素對齊底部，保留坐姿上方的透明空間。編譯時套用同一色盤與 1 px 描邊，保留原始比例，並將各個朝向的 `sit/0` 放在該列第 13 欄。

成品為 `atlases/<id>.png` 及 Phaser JSON Hash 格式的 `atlases/<id>.json`。每幀使用「朝向／狀態／索引」鍵，例如 `south/attack/1` 代表南向的出手第 2 幀。角色提供 `south`、`south-east`、`east`、`north-east`、`north`，怪物提供 `south`、`north`。每幀的 `pivot` 記錄底部中心的錨點。

## 外觀

外觀來源為 `appearance-src/<id>.json`。`colors` 把大寫字母對到色盤色碼，`.` 為透明。武器的 `angles` 有 8 格，角度 0 朝東，每格再順時針 45°，中央像素是握點。頭飾和盾分別標成 `kind: "head"` 和 `kind: "shield"`，`views` 各有 `front`、`side`、`back`，`anchor` 指出未描邊時與角色頭部或副手對齊的像素。每件外觀的各格尺寸相同。

建置套用與角色相同的 1 px `#220B20` 描邊，輸出 `appearances/<id>.png` 與 JSON。JSON 每格的 `pivot` 包含描邊位移。`art:check` 核對角度、視圖、色盤、像素與 atlas 資料。執行時直接使用預畫格。

以瀏覽器開啟同一資料夾下的逐格審查頁，頁面使用遊戲的疊圖規則。

- 武器：[短劍](review/dagger.html)、[單手劍](review/one-hand-sword.html)、[雙手劍](review/two-hand-sword.html)、[槍](review/spear.html)、[斧](review/axe.html)、[鈍器](review/mace.html)
- 頭飾：[皮帽](review/leather-cap.html)、[鐵盔](review/iron-helm.html)
- 盾：[木盾](review/wooden-shield.html)、[鐵盾](review/iron-shield.html)

## 地磚與障礙物

原圖各用一張 PNG 放入 `raw/`。地磚使用正方形原圖，障礙物、裝飾物與地面覆蓋圖可用透明底或洋紅底，邊界帶使用不透明原圖。在 `terrain/<map>.json` 的 `tiles` 依序寫入地磚檔名；`props` 以腳底尺寸 ID（例如 `448x280`）指定 `sheet`、`footWidth`、`footHeight`，以及成品尺寸 `width`（等於腳底寬）與 `height`（可高於腳底）；`decorations`、`groundOverlays`、`borderStrips` 各以 ID 指定 `sheet`、`width`、`height`。成品分別為 `terrain/<map>/tile-<index>.png`、`prop-<id>.png`、`decoration-<id>.png`、`overlay-<id>.png`、`border-<id>.png`。

每張地磚為 32×32 px。檢查將同一獵場所有變體兩兩對接（含自身），相鄰兩個邊緣像素的 RGB 歐氏距離必須小於 48。裝飾物使用透明背景與 1 px 描邊；地面覆蓋圖使用不規則的二元透明邊緣，預設有相同描邊，可用 `outline: false` 取消。邊界帶為不透明成品。障礙物圖的寬度等於腳底寬、下緣對齊腳底。成品共用 `palette.json`。前 32 色維持既有素材量化結果，後 9 色為 #215 的地表中間調與舊地磚接縫色。地面覆蓋圖可用 `useGroundColors: true` 從完整 41 色量化及檢查，目前用於風車草原入口。
