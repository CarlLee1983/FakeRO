# 卡片掉率刻意高於 RO

掉落表結構照 RO（每隻怪最多 8 格、各自擲骰、萬分比），但卡片掉率刻意比 RO 的 0.01% 高 10–50 倍，以「7–8 小時內大約撿到 4–6 張卡」為目標，用 `growth-sim` 校準，大約落在 0.1–0.5%。本作把 RO 的練功時間壓縮到一轉 Job 50 約 7–8 小時，照 RO 的 0.01% 玩家幾乎看不到卡片；但插卡是本作的核心循環，「首卡」也是首達之一。決議見 [負重、買賣價與消耗品](https://github.com/CarlLee1983/FakeRO/issues/144)。

**Falsified if:** 怪物資料（`src/domain/meadow.ts`、`src/domain/mine.ts`、`src/domain/temple.ts` 或取代它們的資料表）中的卡片掉率改回 0.01%，或 `growth-sim` 顯示 8 小時內的卡片數中位數不在 4–6 張。
