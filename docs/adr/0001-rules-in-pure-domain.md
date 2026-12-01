# 規則與幾何放在純 domain 層，Phaser 只管物理與畫面

遊戲規則（傷害、升級、掉落、背包、精煉、插拔卡、買賣、存檔格式）與牽涉規則數值的幾何判定（攻擊距離、技能半徑、前搖結束時的位置確認、冷卻與補生計時）都寫在 `src/domain/`，不 import Phaser。Phaser 負責繪圖、輸入、Arcade Physics 的移動與撞牆、投射物遮擋；它每幀把經過時間與座標交給 domain 推進「戰況」，再依 domain 的結果呈現。這樣做是為了讓規格要求的「獨立可測、亂數可注入、交易一次完成」都能用單元測試驗證，不需要啟動 Phaser。

## Considered Options

- 在 Phaser 場景的 overlap callback 裡直接判定命中與結算：寫起來最快，也是 Phaser 常見寫法，但數值與卡片效果（例如潮祭卡的迴旋半徑）只能靠瀏覽器測試驗證。
- 連移動與撞牆都在 domain 用固定步長模擬：能完整重播，但必須自己實作碰撞，首版沒有重播需求。

## Consequences

撞牆與投射物遮擋仍屬 Phaser，祭司直射被立柱擋下這類行為要靠場景整合或 Playwright 驗證。

**Falsified if:** `src/domain/` 出現任何對 `phaser` 的 import，或命中、傷害、冷卻的結算寫進 `src/game/` 的場景程式，而這樣做的理由不是效能量測結果。
