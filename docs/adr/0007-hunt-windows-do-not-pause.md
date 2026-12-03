# 獵場中開視窗不暫停戰鬥

為了對標 RO，狩獵中可以開角色、技能、背包視窗，用來加素質、學技能、喝藥、換裝，開視窗時戰況照常推進，怪物照樣出手。這取代 [ADR 0002](0002-dom-overlay-menus.md) 中「選單開啟時暫停 Phaser 場景」的部分；選單仍然是疊在 canvas 上的 Preact。商店、鐵匠、倉庫這些城鎮設施仍然只能在城鎮使用。決議見 [操作方式與 RO 的差距](https://github.com/CarlLee1983/FakeRO/issues/142)。

桌機快捷鍵照 RO：Alt+A 角色、Alt+S 技能、Alt+E 背包。以 `event.code` 判斷按鍵，因為 macOS 上 Option 鍵會改變 `event.key` 的字元。

## Considered Options

- 保留暫停（ADR 0002 原案）：單人遊戲較寬容，但「邊挨打邊喝水、邊加點」是 RO 練功的緊張感來源，暫停會讓視窗變成無風險的避難所。

## Consequences

選單開啟時，戰鬥輸入與選單輸入同時有效，兩層輸入的協調（例如點擊落在視窗上時不得觸發移動或鎖定）由 `src/game/` 與 `src/ui/` 的邊界處理。ADR 0002 的 Falsified if（「狩獵中不暫停的即時背包」）因此成立，該 ADR 的暫停條款失效，其餘仍有效。

**Falsified if:** `src/ui/` 的獵場視窗開啟時呼叫 Phaser 場景的暫停，或戰況在視窗開啟期間停止推進。
