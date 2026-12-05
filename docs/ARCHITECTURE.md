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
- 存檔 `schemaVersion` 為 4。主檔和備份使用同一套驗證；只有有效的既有主檔才會輪替成備份。M6 的 v3 存檔會提示開新角色。
- 背包按種類存堆疊、逐件存裝備。八格穿戴欄各自引用背包中的裝備實例 ID，同一實例只能穿在一格。讀檔時也會核對部位、職業、Base 門檻與雙手武器和盾的互斥關係。
- v4 共用格式保存職業、六維基礎值、已學技能、任務進度、存點及兩頁快捷列。剩餘點數與戰鬥衍生值由職業、等級、加點、技能及穿戴重算。獵場中的 HP、SP 現值與自然回復計時屬於戰況。
- 草鼠擊殺由獵場事件推進醫護任務；有進度時由 `GameSession` 立即存檔。向醫護繳交紅藥、完成任務與習得急救在同一次狀態轉換結算。
- 急救施放成功時在同一份戰況更新 HP、SP 與共用技能後延；施放失敗保留戰況，後延不寫入角色存檔。
