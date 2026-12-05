# 里程碑 7｜轉職與鐵衛

[開發規格 #221](https://github.com/CarlLee1983/FakeRO/issues/221) · [整合驗證 #229](https://github.com/CarlLee1983/FakeRO/issues/229) · [人工驗收 #230](https://github.com/CarlLee1983/FakeRO/issues/230)

## 重現校準

在同一個 checkout 執行以下指令。兩次模擬的裝備、路線、重試假設與分位數見[平衡紀錄](../balance-log.md#m7-草原到鐵衛)。

```sh
bun install --frozen-lockfile
bun run sim:growth --promotion --seed 42
bun run sim:growth --promotion --seed 155170
bun run check
env -u PLAYWRIGHT_BASE_URL bun run test:e2e --workers=2
```

## 專案負責人試玩

桌機與 iPhone Safari 橫向各開一個新角色，以同一版本正常速度遊玩。從創角開始計時；每次入場和離場均記錄時間及結果，方便將試煉整備與五分鐘場內計時分開核對。下表由實際操作者填寫。

| 觀察項目                                 | 桌機   | iPhone Safari 橫向 |
| ---------------------------------------- | ------ | ------------------ |
| 日期、版本 SHA、機型及瀏覽器版本         | 待實玩 | 待實玩             |
| 完成急救、首次有效施放的時間與回復量     |        |                    |
| 首達 Job 10、接試煉時間                  |        |                    |
| 各次入場／結束時間、原因、重試次數       |        |                    |
| 轉職時間、收到的武器及技能點             |        |                    |
| 初次有效施放鐵衛技能、指定及取消的感受   |        |                    |
| 換裝、切頁與拾取的操作感受               |        |                    |
| 死亡前後 Base／Job 經驗、回存點的 HP／SP |        |                    |
| 重整後職業、穿戴、快捷列                 |        |                    |
| 判定、原因、缺陷票號                     |        |                    |
