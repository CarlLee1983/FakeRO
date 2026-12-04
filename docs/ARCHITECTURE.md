# 架構

《風車鎮獵記》是 Phaser 4 + TypeScript + Vite 的靜態網頁遊戲。規則都在純 TypeScript 的 domain 層；Phaser 與瀏覽器 API 只在外圍（見 [ADR 0001](adr/0001-rules-in-pure-domain.md)）。

## 模組邊界

- `src/domain/`：純規則，不得 import `phaser`、DOM 或 `localStorage`。指令接收舊狀態、回傳新狀態，不修改輸入；需要亂數時接收 `Rng` 介面。
- `src/game/`：Phaser 場景、輸入、繪圖、Arcade Physics。只透過 domain 的指令改變遊戲狀態。獵場佈景（裝飾物、地面覆蓋圖、邊界帶）是這一層的型別常數，只做表現，不建立碰撞（見 [ADR 0005](adr/0005-hunt-scenery-presentation-only.md)）。裝備種類對應的外觀也是這一層的型別常數，角色依錨點疊上武器、頭飾與盾的疊加層（見 [ADR 0012](adr/0012-paper-doll-overlays-and-anchors.md)）。
- `src/game/hunt-probe.ts`：正式建置以 `?e2e` 選用的唯讀場景探針。只回傳獵場呈現狀態的獨立快照，不經 session 寫入、不暴露存檔（見 [ADR 0004](adr/0004-read-only-hunt-scene-probe.md)）。
- `src/ui/`：Preact 選單畫面（城鎮、背包、角色、圖鑑、商店、鐵匠），疊在 Phaser canvas 上（見 [ADR 0002](adr/0002-dom-overlay-menus.md)）。只讀狀態快照、送出指令。
- `src/session/`：`GameSession`，持有角色存檔狀態的唯一寫入者。接收指令、呼叫 domain、換上新狀態、通知訂閱者，並依存檔時機呼叫 storage。戰況只存在於獵場場景期間，不進存檔。
- `src/storage/`：存檔讀寫的介面與 `localStorage` 實作，在邊界用 zod 驗證存檔內容。

依賴方向：`game`、`ui` → `session` → `domain`、`storage`；`storage` → `domain`；`domain` 不依賴任何一方。`game` 推進戰況時可直接呼叫 domain 的純函式，但改變存檔狀態一律經過 `session`。

## 不變式

- 資料表（怪物、獵場、補生區、掉落、技能、裝備種類、卡片種類、精煉表）是帶品牌 ID 的 TypeScript 常數，交叉引用錯誤在編譯期失敗。
- 精煉、插卡、拔卡、買賣各是一次狀態轉換。條件齊備時整筆結算，其中精煉未升階仍收取費用。條件不足時保留原狀。
- 存檔 `schemaVersion` 為 3，背包按種類存堆疊、逐件存裝備，穿戴欄引用裝備實例 ID；另存六維素質基礎值與已學技能等級；舊 v3 缺少技能欄位視為未學習。讀檔時由存檔重算的項目：剩餘素質點（起始 48 點 + Base 升級所得 − 已花點數）、剩餘技能點（Job 升級所得 − 已學等級）、最大 HP（novice HP 係數 × (1 + 含卡片加成的 VIT%)，再加卡片固定 HP）、最大 SP（novice SP 係數 × (1 + INT%)）、素質攻擊（STR + (STR/10)² + DEX/5 + LUK/5）、硬 DEF（裝備加成）、軟 DEF（含卡片加成的 VIT）。HP、SP 現值及自然回復計時屬於戰況。既有 v3 武器中的草鼠卡可讀取並拔除，裝到防具後才有加成。主檔、備份共用驗證，只有有效的舊主檔才會輪替成備份。v2 存檔進入「舊版存檔，請開新角色」復原畫面（不寫遷移）；v1 或損壞存檔進入一般復原畫面，可還原有效 v3 備份或開新角色。
