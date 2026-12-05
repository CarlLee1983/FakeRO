# M7 鐵衛成長與技能起值

以既有[職業研究](https://github.com/CarlLee1983/FakeRO/blob/research/ro-growth-jobs/docs/research/ro-growth-jobs.md)的劍士為對照，核對 rAthena Pre-renewal 提交 `e4bde2b65e52099696e8526f3fd5043896b7ab0b`。以下 HP／SP 樣本為套用 VIT／INT 與裝備加成前的基礎值。

| Base | rAthena 劍士 HP | 鐵衛 HP | rAthena 劍士 SP | 鐵衛 SP |
| ---- | --------------: | ------: | --------------: | ------: |
| 1    |              40 |      60 |              12 |      14 |
| 10   |             123 |     150 |              30 |      32 |
| 20   |             282 |     282 |              50 |      52 |
| 30   |             511 |     511 |              70 |      72 |
| 40   |             810 |     810 |              90 |      92 |
| 50   |           1,179 |   1,179 |             110 |     112 |

鐵衛採 rAthena 劍士的 HP 逐級值，下限是同級本作初心者基礎 HP 加 10。Base 1–16 由這個下限主導，讓轉職時角色得到較高 HP。SP 沿用每 Base +2，基礎值比來源高 2（比本作初心者高 1）。[rAthena HP／SP 表](https://github.com/rathena/rathena/blob/e4bde2b65e52099696e8526f3fd5043896b7ab0b/db/pre-re/job_basepoints.yml)

鐵衛逐級採劍士 Job 加成。Job 2／6／10 開始各加 1 STR／VIT／DEX，Job 50 累計 STR +7、AGI +2、VIT +4、INT +0、DEX +3、LUK +2，基礎素質和可分配點數仍分開保存。Job 1–3 的升級需求是 20、40、60 EXP，Job 4 為 90 EXP，之後以每級約 1.15 倍成長，從 Job 40 起再乘 4。Job 39 到 40 的每級需求比約為 4.6，保留後段抬升。來源一轉表從 Job 1 的 30 EXP 成長到 Job 49 的 509,596 EXP，這裡保留本作的經驗尺度與怪物獎勵。Job 上限與點數同為 50 級、可用 49 點。[rAthena Job 加成](https://github.com/rathena/rathena/blob/e4bde2b65e52099696e8526f3fd5043896b7ab0b/db/pre-re/job_stats.yml)、[rAthena Job EXP 表](https://github.com/rathena/rathena/blob/e4bde2b65e52099696e8526f3fd5043896b7ab0b/db/pre-re/job_exp.yml)

| 武器   | rAthena 劍士動作值 | 鐵衛動作時間（ms） |
| ------ | -----------------: | -----------------: |
| 空手   |                400 |                400 |
| 短劍   |                500 |                500 |
| 單手劍 |                550 |                550 |
| 雙手劍 |                600 |                600 |
| 槍     | 單手 650、雙手 700 |                700 |
| 斧     | 單手 700、雙手 750 |                750 |
| 鈍器   | 單手 650、雙手 700 |                650 |

槍與斧採雙手值，符合本作的盾牌互斥規則。鈍器可配盾，採單手值。杖、弓兩者不在鐵衛可裝備範圍。仍用本作的 AGI／DEX 攻速公式，以兩倍動作時間作為普攻間隔。[rAthena ASPD 表](https://github.com/rathena/rathena/blob/e4bde2b65e52099696e8526f3fd5043896b7ab0b/db/pre-re/job_aspd.yml)

七招各 10 級，效果、前置與消耗採用 #221 的起值。物理技能將倍率乘在體型修正後的武器攻擊與素質攻擊總和，再套 DEF、屬性與卡片；各有效敵人獨立判定命中和攻擊浮動。地面施放檢查從玩家到落點的視線，以及從落點到各敵人的視線。合法空落點仍結算 SP 和共用後延。[M7 規格 #221](https://github.com/CarlLee1983/FakeRO/issues/221)
