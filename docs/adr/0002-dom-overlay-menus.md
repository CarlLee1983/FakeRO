# 選單用 Preact 疊在 canvas 上，戰鬥 HUD 留在 Phaser

> 「選單開啟時暫停 Phaser 場景」已被 [ADR 0007](0007-hunt-windows-do-not-pause.md) 取代，其餘仍有效。

背包、角色、圖鑑、商店、鐵匠與城鎮畫面用 Preact 寫成疊在 Phaser canvas 上的 HTML；戰鬥中的 HUD（血量、能量、經驗條、技能冷卻）留在 Phaser 內繪製。選單需要的文字排版、捲動清單、鍵盤焦點、觸控點擊與繁中字型都由瀏覽器原生處理，換來的代價是多一個依賴與兩層輸入要協調：選單開啟時暫停 Phaser 場景，以滿足「進入 UI 時停用戰鬥輸入」。

## Considered Options

- 全部用 Phaser GameObject 排版：單一渲染層，但清單捲動、焦點導覽與文字排版都要自己做。

**Falsified if:** `src/ui/` 的選單需要逐幀與戰鬥畫面同步呈現（例如狩獵中不暫停的即時背包），或 `src/game/` 中出現以 Phaser GameObject 重做的選單清單。
