# 傳統 RO（Pre-renewal）經濟、物品與死亡規則：事實整理

目的：wayfinder 研究 ticket #137（地圖 #134）。收集 RO 的負重、NPC 買賣價、掉落表、消耗品、死亡懲罰與存點復活的具體規則與數字，供之後的設計 grilling 取用。本文只寫事實與數字，不做本作的設計決定。名詞沿用 [GLOSSARY.md](../../GLOSSARY.md)（素材、消耗品、城鎮、獵場、補生），格式參考 [ro-hunting-style.md](ro-hunting-style.md)。

## 來源與可信度

| 標記     | 意思                                                                                                                       |
| -------- | -------------------------------------------------------------------------------------------------------------------------- |
| 原始碼   | rAthena 的原始碼或 db／npc／conf 檔，是模擬器對官方行為的重現，不等於官方本身                                              |
| iRO Wiki | [iRO Wiki Classic](https://irowiki.org/classic/Main_Page)，玩家整理的官方行為；各頁最後編輯日期見下表                       |
| 推論     | 我根據來源做的判斷或計算，不是來源寫的事實                                                                                 |

重要限制：rAthena 的 mob_db 與 item_db 是社群重建，數字接近官方但不保證逐項一致；許多 conf 檔註解自述「official 預設」，那是社群對官方的描述，仍屬原始碼層級。台灣官方（Gravity／樂意）沒有查到可引用的機制頁，台版是否與下列數字一致為「未驗證」。

rAthena 連結皆指向 master 分支，2026-12-03 擷取。本文用到的 rAthena 檔案：[src/map/pc.cpp](https://github.com/rathena/rathena/blob/master/src/map/pc.cpp)、[src/map/status.cpp](https://github.com/rathena/rathena/blob/master/src/map/status.cpp)、[src/map/skill.cpp](https://github.com/rathena/rathena/blob/master/src/map/skill.cpp)、[src/map/npc.cpp](https://github.com/rathena/rathena/blob/master/src/map/npc.cpp)、[src/map/battle.cpp](https://github.com/rathena/rathena/blob/master/src/map/battle.cpp)、[conf/battle/exp.conf](https://github.com/rathena/rathena/blob/master/conf/battle/exp.conf)、[conf/battle/player.conf](https://github.com/rathena/rathena/blob/master/conf/battle/player.conf)、[conf/battle/items.conf](https://github.com/rathena/rathena/blob/master/conf/battle/items.conf)、[conf/battle/drops.conf](https://github.com/rathena/rathena/blob/master/conf/battle/drops.conf)、[db/pre-re/job_stats.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_stats.yml)、[db/pre-re/mob_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/mob_db.yml)、[db/pre-re/item_db_usable.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/item_db_usable.yml)、[db/pre-re/item_db_etc.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/item_db_etc.yml)、[db/pre-re/skill_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/skill_db.yml)、[doc/mob_db.txt](https://github.com/rathena/rathena/blob/master/doc/mob_db.txt)、[npc/kafras/functions_kafras.txt](https://github.com/rathena/rathena/blob/master/npc/kafras/functions_kafras.txt)。

iRO Wiki Classic 頁面與最後編輯日期（本次擷取時頁面標示）：

| 頁面                                                                               | 最後編輯          |
| ---------------------------------------------------------------------------------- | ----------------- |
| [Weight Limit](https://irowiki.org/classic/Weight_Limit)                           | 2008-12-04        |
| [Discount](https://irowiki.org/classic/Discount)                                   | 2010-08-22        |
| [Overcharge](https://irowiki.org/classic/Overcharge)                               | 2010-08-22        |
| [Teleport](https://irowiki.org/cl/index.php?title=Teleport)                        | 2010-08-22        |
| [Healing Items](https://irowiki.org/cl/index.php?title=Healing_Items)              | 2012-10-26        |

單位說明：rAthena 內部的重量是遊戲畫面數字的 10 倍（內部 20000＝畫面 2000）。本文以畫面單位為主，括號內寫內部值時會註明。

---

## 1. 負重

### 1.1 上限公式

| 項目       | 數字                                                                                                                                 | 來源                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 公式       | 負重上限 ＝ 職業基礎值 ＋ 基礎 STR × 30 ＋ 加成（技能、騎乘等）；iRO Wiki 寫基礎值 2000，加職業修正                                  | iRO Wiki: Weight Limit；原始碼 status.cpp：`max_weight = job_db.get_maxWeight(...) + str * 300`（內部單位）                                              |
| 初心者     | 職業修正 0，所以上限 ＝ 2000 ＋ 30 × STR（內部：job_stats.yml 的 Novice 區塊沒有 MaxWeight，採預設 20000）                           | iRO Wiki: Weight Limit；job_stats.yml（Header 註解：預設 20000）                                                                                           |
| 其他職業   | 劍士、商人 800；弓箭手 600；盜賊、服事 400；法師 200；祭司 600；鐵匠、煉金 1000                                            | iRO Wiki: Weight Limit；job_stats.yml 的 Swordman／Merchant 為 28000、Mage 22000 等（內部）                                                                |
| 技能加成   | 擴大負重（Enlarge Weight Limit）每級 +200；Peco Peco 騎乘 +1000                                                                      | iRO Wiki: Weight Limit                                                                                                                                     |

換算範例（推論，由公式算出）：初心者 STR 1 為 2030，STR 5 為 2150，STR 9 為 2270。

### 1.2 超重門檻與效果

| 狀態           | 門檻                  | 效果                                                                                                       | 來源                                                                                                                              |
| -------------- | --------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 輕度超重       | 負重 ≥ 50%            | 停止 HP／SP 自然回復，並限制製作類技能                                                                     | iRO Wiki: Weight Limit；player.conf 註解「Default on official servers: 50 for Pre-renewal, 70 for Renewal」                      |
| 重度超重       | 負重 ≥ 90%            | 不能攻擊、不能使用任何技能（連自然回復也停）                                                               | iRO Wiki: Weight Limit；player.conf `major_overweight_rate: 90` 的註解「cannot heal naturally, attack or use skills」            |
| 判定           | 以百分比整數比較      | `pc_updateweightstatus` 以「重量 × 100 ÷ 上限」判定，門檻用大於等於；跨越門檻時才切換狀態                | pc.cpp `pc_updateweightstatus`、`pc_getpercentweight`                                                                         |
| 開箱子門檻     | 負重 ≥ 70%            | 開啟物品箱（Pre-renewal 預設）時被擋下                                                                     | player.conf 註解「70 for Pre-renewal, 90 for Renewal」；pc.cpp `open_box_weight_rate` 檢查                                       |

### 1.3 物品重量（畫面單位，除以 10 的 db 值）

| 物品             | 重量  | 來源                                                              |
| ---------------- | ----- | ----------------------------------------------------------------- |
| 紅藥水 Red Potion | 7     | item_db_usable.yml（Weight: 70）                                  |
| 橙藥水           | 10    | 同上（Weight: 100）                                               |
| 蒼蠅翅膀         | 5     | 同上（Weight: 50）                                                |
| 蝴蝶翅膀         | 5     | 同上（Weight: 50）                                                |
| Jellopy（果凍）  | 1     | item_db_etc.yml（Weight: 10）                                     |
| Fluff、Feather、Clover | 各 1 | 同上                                                           |
| Empty Bottle、Apple | 各 2 | item_db_etc／usable                                               |
| Azure Jewel      | 10    | item_db_etc.yml（Weight: 100）                                    |

---

## 2. NPC 買賣價

### 2.1 基本規則

| 規則           | 數字                                                                                                                       | 來源                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 買價與賣價     | item_db 的 `Buy` 是 NPC 賣給玩家的價格；`Sell` 沒指定時等於 Buy 的一半（Buy 沒指定時反過來是 Sell 的兩倍）            | item_db_usable.yml 檔頭欄位說明；iRO Wiki: Overcharge「Normally, characters receive 50% of an item's NPC sale price」                   |
| 最低價         | 買價最低 1 zeny（`min_shop_buy: 1`）；賣價最低 0（`min_shop_sell: 0`）                                                 | conf/battle/items.conf                                                                                                                |
| 折扣計算       | `(int)(原價 × (100 − 折扣%) ÷ 100)`，向下取整；之後再與最低價取大值                                                       | pc.cpp `pc_modifybuyvalue`                                                                                                          |
| 哄抬計算       | `(int)(原價 × (100 + 加成%) ÷ 100)`，向下取整                                                                            | pc.cpp `pc_modifysellvalue`                                                                                                         |

### 2.2 折扣（Discount）與哄抬（Overcharge）

兩個都是商人系被動技能，需要先轉職，最高 10 級；初心者與劍士等沒有。公式（pc.cpp）：加成％ ＝ 5 ＋ 2 × 技能等級，10 級再 −1。

| 技能等級                  | 1  | 2  | 3   | 4   | 5   | 6   | 7   | 8   | 9   | 10  |
| ------------------------- | -- | -- | --- | --- | --- | --- | --- | --- | --- | --- |
| Discount 買價折扣％       | 7  | 9  | 11  | 13  | 15  | 17  | 19  | 21  | 23  | 24  |
| Overcharge 賣價加成％     | 7  | 9  | 11  | 13  | 15  | 17  | 19  | 21  | 23  | 24  |

來源：原始碼（pc.cpp）與 iRO Wiki: Discount／Overcharge 的表格逐格一致。其他細節：

- 盜賊系的 Compulsion Discount 折扣為 5 ＋ 4 × 等級（原始碼 pc.cpp）；與商人 Discount 並存時取較大者，不疊加。
- Pirate Skeleton Card 可讓角色使用 Discount Lv5（iRO Wiki: Discount）。
- Overcharge 只加成賣給 NPC 的回收價（iRO Wiki: Overcharge）。
- 範例（iRO Wiki: Discount、Healing Items）：紅藥水原價 50z，Discount 10 級為 38z（50 × 0.76 ＝ 38）。

### 2.3 本次相關商品價格（db 值）

| 物品                | NPC 買價 | NPC 賣價（＝買價 ÷ 2） | 來源                                                    |
| ------------------- | -------- | ---------------------- | ------------------------------------------------------- |
| 紅藥水              | 50       | 25                     | item_db_usable.yml（Buy: 50）；賣價為預設規則           |
| 橙藥水              | 200      | 100                    | 同上                                                    |
| 黃藥水              | 550      | 275                    | 同上                                                    |
| 白藥水              | 1200     | 600                    | 同上                                                    |
| 蒼蠅翅膀            | 60       | 30                     | 同上                                                    |
| 蝴蝶翅膀            | 300      | 150                    | 同上                                                    |
| Jellopy             | 6        | 3                      | item_db_etc.yml                                         |
| Sticky Mucus        | 70       | 35                     | 同上                                                    |
| Fluff               | 8        | 4                      | 同上                                                    |
| Feather             | 20       | 10                     | 同上                                                    |
| Clover              | 10       | 5                      | 同上                                                    |
| Empty Bottle        | 6        | 3                      | item_db_usable.yml                                      |
| Apple               | 15       | 7（或 8，取整方式未驗證） | item_db_usable.yml                                   |
| Azure Jewel         | 6000     | 3000                   | item_db_etc.yml                                         |
| Unripe Apple        | 1000     | 500                    | item_db_usable.yml                                      |

「17 個 Jellopy 換一瓶紅藥水」：50 ÷ 3 ≈ 16.7（推論，由上表算出）。

---

## 3. 掉落表

### 3.1 結構

來源：[doc/mob_db.txt](https://github.com/rathena/rathena/blob/master/doc/mob_db.txt)、mob_db.yml、drops.conf（原始碼）。

| 項目               | 規則                                                                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 機率單位           | `Rate` 是萬分比：10000 ＝ 100%，7000 ＝ 70%，1 ＝ 0.01%（doc/mob_db.txt：「Drop rate of item, n/10000」）                                                          |
| 每隻怪的格數       | Drops 清單內同一物品可重複列出（例如 Poring 的 Apple 出現兩次，各自 10% 與 1.5%）；卡片是清單最後一項，Rate 通常為 1。清單是否逐項獨立擲骰沒有逐段讀 mob.cpp，只是推論                  |
| 伺服器倍率         | drops.conf 的 `item_rate_common／heal／use／equip／card` 預設都是 100（＝ 1 倍）；有加成時也不會讓原本低於 90% 的項目超過 `drop_rate_cap: 9000`（＝ 90%）        |
| 拾取               | `item_auto_get: no`：掉落物落在地上，`flooritem_lifetime` 為 60000 ms（60 秒）；首位傷害者有優先拾取時間 `item_first_get_time: 3000` ms，隨後 2000、2000 ms       |

### 3.2 範例（新手區三種怪，皆為 mob_db.yml，pre-re）

Poring（Lv1，HP 50，BaseExp 2，JobExp 1）：

| 掉落              | Rate  | 機率    |
| ----------------- | ----- | ------- |
| Jellopy           | 7000  | 70%     |
| Empty Bottle      | 1500  | 15%     |
| Apple（第一項）   | 1000  | 10%     |
| Sticky Mucus      | 400   | 4%      |
| Apple（第二項）   | 150   | 1.5%    |
| Knife [3]         | 100   | 1%      |
| Unripe Apple      | 20    | 0.2%    |
| Poring Card       | 1     | 0.01%   |

Fabre（Lv2，HP 63，BaseExp 3，JobExp 2）：Fluff 65%、Clover 10%、Green Herb 7%、Feather 5%、Club 2%、Club [3] 0.8%、Azure Jewel 0.05%、Fabre Card 0.01%。

Lunatic（Lv3，HP 60，BaseExp 6，JobExp 2）：Clover 65%、Apple 20%、Carrot 11%、Feather 10%、Red Herb 6%、Rainbow Carrot 0.2%、Pierrot Nose 0.04%、Lunatic Card 0.01%。

規律（推論）：每種怪有一個 60–70% 的主要素材、數個 1–20% 的次要物品、1% 以下的裝備、0.01% 的卡片。

### 3.3 每隻怪的期望賣價（推論，由 3.2 與 2.3 計算）

只計算價格已驗證的項目，不含 Knife [3]、Club 類（未取得價格）。

| 怪物   | 計算                                                                                       | 期望值（zeny／隻） |
| ------ | ------------------------------------------------------------------------------------------ | ------------------ |
| Poring | Jellopy 3×0.70＋Sticky Mucus 35×0.04＋Empty Bottle 3×0.15＋Apple 7×0.115＋Unripe Apple 500×0.002 | 約 5.8             |
| Fabre  | Fluff 4×0.65＋Feather 10×0.05＋Clover 5×0.10＋Green Herb 5×0.07＋Azure Jewel 3000×0.0005    | 約 5.5             |

以此估算，買一瓶 50z 的紅藥水約要擊殺 9 隻 Poring 的素材收入（推論）。

---

## 4. 消耗品

### 4.1 回復藥水（item_db_usable.yml；iRO Wiki: Healing Items 的最小／最大值一致）

| 物品   | 回復 HP       | 買價  | 重量 | 每 zeny 回復（平均 ÷ 買價） |
| ------ | ------------- | ----- | ---- | --------------------------- |
| 紅藥水 | 45–65（rand） | 50    | 7    | 約 1.1                      |
| 橙藥水 | 105–145       | 200   | 10   | 約 0.63                     |
| 黃藥水 | 175–235       | 550   | 13   | 約 0.37                     |
| 白藥水 | 325–405       | 1200  | 15   | 約 0.30                     |

回復量是 `itemheal rand(min,max),0`，即一次性回復 HP、不回 SP；紅藥水沒有額外的魔力或持續效果。

### 4.2 冷卻

| 項目           | 數字                                                                                                                          | 來源                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 物品冷卻       | item_db 內紅藥水、蒼蠅翅膀、蝴蝶翅膀都沒有 `Delay` 欄位，也就是沒有個別冷卻                                               | item_db_usable.yml                           |
| 全域使用間隔   | `item_use_interval: 100`（ms）；conf 註解「On officials this is 0, but it's set to 100ms as a measure against bots/macros」 | conf/battle/items.conf                       |

結論（推論）：RO 的藥水沒有遊戲設計層面的冷卻，限制來自價格與重量，不是時間。

### 4.3 回城與瞬移道具

| 物品     | 類型          | 效果                                                                                                                                                                       | 價格 | 來源                                                                                       |
| -------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------ |
| 蒼蠅翅膀 | Delayconsume  | `itemskill "AL_TELEPORT",1`：在同一張地圖隨機傳送                                                                                                                       | 60   | item_db_usable.yml；skill.cpp（`pc_randomwarp`）；iRO Wiki: Teleport（Lv1 為隨機）       |
| 蝴蝶翅膀 | Delayconsume  | `itemskill "AL_TELEPORT",3`：傳送到存點。skill.cpp 對 `menuskill_val > 1` 的情況執行「warp 到 `save_point`」；iRO Wiki: Teleport 寫 Lv2 為回存點，與此一致         | 300  | item_db_usable.yml；skill.cpp；iRO Wiki: Teleport                                          |

蝴蝶翅膀為何以 Lv3 呼叫仍落到「回存點」分支，是我從 `> 1` 的條件推出，未追 itemskill 的完整路徑（推論）。兩者都是消耗一個就生效，沒有施法時間或冷卻資料（item_db 無 Delay、AL_TELEPORT 於 skill_db.yml 沒有 CastTime）。

Kafra 傳送服務（npc/kafras/functions_kafras.txt，pre-re）：從 Prontera 出發的費用陣列為 600、1200、1200、1200、1700、1800 zeny（依目的地，對應表未逐項核對）；Alberta 為 1200、1800、1800；Payon 為 1200 三項。

---

## 5. 死亡懲罰

### 5.1 經驗損失

| 項目             | 數字                                                                                                                                                              | 來源                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 類型             | `death_penalty_type: 1`：損失「當前等級升級所需經驗」的百分比（2 則是損失目前累積經驗的百分比）                                                                | conf/battle/exp.conf                              |
| 比例             | `death_penalty_base: 100`、`death_penalty_job: 100`；每 100 為 1%，也就是 Base 與 Job 各扣 1%                                                                | conf/battle/exp.conf                              |
| 計算             | `penalty = (int)(升下一級所需 EXP × 1%)`，再與目前 EXP 取小值；所以最多扣到本級 EXP 歸 0，不會降等                                                              | pc.cpp `pc_dead`、`pc_lostexp`                |
| 金錢             | `zeny_penalty: 0`：預設不扣 zeny                                                                                                                                | exp.conf；pc.cpp                                  |
| 裝備與物品       | 一般地圖死亡不掉物品；掉落只在地圖旗標 `MF_PVP_NIGHTMAREDROP` 的 PVP 圖發生                                                                                    | pc.cpp（nightmare drop 區段）                     |

整理（推論）：以初心者後期、升級要 N 點 EXP 為例，死一次損失 N 的 1%（例如 N ＝ 9000 則損失 90）。

### 5.2 豁免

| 豁免條件                       | 規則                                                                                                                                      | 來源                                                  |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 初心者職業                     | `(class_ & MAPID_SECONDMASK) != MAPID_NOVICE` 才扣經驗，程式註解「only novices will receive no penalty」                                | pc.cpp `pc_dead`                                    |
| 滿級                           | `death_penalty_maxlv: 0`：Base 滿級不扣 Base EXP，Job 滿級不扣 Job EXP（註解寫明這是官方預設）                                          | exp.conf；pc.cpp `pc_is_maxbaselv`                  |
| 地圖旗標                       | 有 `noexppenalty` 旗標的地圖，以及 GvG 地圖不扣                                                                                         | pc.cpp                                                |
| 道具                           | 身上有 Token of Siegfried（7621）時，扣經驗前先消耗一個並免除該次懲罰                                                                     | pc.cpp（`ITEMID_NEW_INSURANCE`）；item_db_etc.yml  |
| 其他等級門檻                   | 原始碼沒有「某等級以下免罰」的設定；初心者以職業判斷，不以等級判斷                                                                        | pc.cpp `pc_dead` 該段                                       |

另一個差異：`pk_mode` 開啟時被玩家殺死會雙倍（單人遊戲無關）。iRO Wiki Classic 沒有查到獨立的 Death Penalty 頁面，所以經驗損失比例沒有第二來源可交叉驗證（見第 8 節）。

---

## 6. 存點與復活

### 6.1 復活流程

| 步驟         | 內容                                                                                                                                                                                    | 來源                                                            |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 死亡後       | 角色倒地，等玩家在系統選單選「restart」；一般野外與城鎮不會自動復活（只有 PVP、GvG、戰場有 1 秒後的自動復活計時器）                                                                     | clif.cpp `clif_parse_Restart`；pc.cpp `pc_dead` 的 respawn 計時 |
| 復活         | `pc_respawn`：站起來、設定重生 HP／SP、傳送到 `save_point`（地圖與座標）                                                                                                            | pc.cpp `pc_respawn`、`pc_setrestartvalue`                   |
| 復活 HP      | 初心者（第一職業 Novice）：最大 HP 的 50%；其他職業：`restart_hp_rate: 0` 時為 1 HP（下限 1）                                                                                         | status.cpp（respawn HP 區段）；player.conf `restart_hp_rate`  |
| 復活 SP      | `restart_sp_rate: 0`：SP 至少 1；若身上 SP 本來較高，不會被扣                                                                                                                         | status.cpp；pc.cpp `pc_setrestartvalue`                       |
| 懲罰         | 經驗損失在死亡當下結算（第 5 節），不是復活時                                                                                                                                           | pc.cpp `pc_dead`                                              |

註：初心者 HP 50% 是依 rAthena 程式的職業判斷；官方 kRO／iRO 實際復活 HP 沒有第二來源（見第 8 節）。

### 6.2 存點

| 項目           | 內容                                                                                                                                                                         | 來源                                                          |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| 設定方式       | 與城市內 Kafra 員工對話，選單的第一項是「Save」，完成後顯示「Your Respawn Point has been saved here」                                                                         | npc/kafras/functions_kafras.txt（`F_KafEnd`、選單陣列）     |
| 費用           | 我讀到的 Save 選項與結語片段沒有扣 zeny 的敘述；儲存、傳送、租推車各有獨立費用段落，其中不含存檔（推論，沒有逐行追完整流程）                                                  | 同上                                                          |
| 限制           | 部分 Kafra 沒有 Save 選項（例如 Niflheim 的 Kafra 版本移除了存檔，註解 2.3）                                                                                                 | 同上                                                          |
| 與蝴蝶翅膀     | 蝴蝶翅膀與 Teleport 的存點分支共用 `status.save_point`                                                                                                                     | skill.cpp、pc.cpp                                             |

---

## 7. 對本作的影響（推論）

以下全部是決策點，不是定案。基準數字來自 ro-hunting-style.md 記錄的本作現況（紅藥水 3 瓶、回 40、冷卻 4 秒）；其他本作現況未重新查證。

1. **要不要有負重。** RO 以「50% 停回復、90% 不能戰鬥」迫使玩家回城賣素材。決策點：本作是否保留回城賣素材的節奏、負重是否作為唯一驅動，或改用背包格數。
2. **負重的數字尺度。** 初心者上限只有 2000 多，紅藥水 7、素材 1–2、Azure Jewel 10。決策點：本作是否沿用這個尺度，還是用格數與堆疊上限替代。
3. **買賣價的基本比率。** 賣價固定是買價的 50%。決策點：本作素材售價與藥水價格的比例；「約 9 隻 Poring 賺一瓶紅藥水」是否是想要的節奏。
4. **折扣與哄抬。** 屬於商人職業技能，本作若沒有職業，是否需要等價的成長出口（精煉、卡片之外的 zeny 去處）。
5. **掉率結構。** 一個高機率素材加數個次要物品、卡片 0.01%。決策點：本作掉落是否照萬分比、卡片是否維持 0.01% 的稀有度、是否保留自動拾取。
6. **藥水冷卻。** RO 沒有藥水冷卻，限制來自成本與重量；本作目前有 4 秒冷卻。決策點：維持冷卻、取消冷卻，或以價格取代冷卻。
7. **回城道具。** 蒼蠅翅膀（隨機）與蝴蝶翅膀（存點）把「回城」變成要買的消耗品。決策點：本作回城是免費選單功能，還是消耗品；若是消耗品，定價與是否保留 Kafra 傳送。
8. **死亡懲罰。** RO 扣 1% 升級所需經驗、不降等、初心者免罰、不掉物品與 zeny。決策點：本作是否有死亡成本、成本形式（經驗、zeny、時間、道具）、新手期是否豁免、滿級是否豁免。
9. **復活 HP。** RO 非初心者以 1 HP 復活，初心者 50%。決策點：本作復活 HP 比例與是否保留補生區附近復活。
10. **存點。** RO 的存點由玩家在 Kafra 手動設定，死亡與蝴蝶翅膀都回存點。決策點：本作是固定回城鎮，還是需要玩家設定存點；城鎮與獵場的距離決定存點是否有意義。

## 8. 未驗證與來源缺口

| 項目                                         | 狀況                                                                                                                  |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 台灣官方（Gravity／樂意／RO 官網）機制公告   | 沒有查到可引用的機制頁，台版是否與下列數字一致為未驗證                                                                |
| 死亡經驗損失 1% 的官方來源                   | 只有 rAthena exp.conf 與 pc.cpp；iRO Wiki Classic 沒有找到獨立的死亡懲罰頁面（Death Penalty 與 Experience 頁都沒有相關段落） |
| 官方復活 HP                                  | 只有 rAthena 程式與 conf（初心者 50%、其他 1 HP）；iRO Wiki Classic 沒有對應頁面                                      |
| 蝴蝶翅膀 Lv3 的 itemskill 路徑               | 只依 `menuskill_val > 1` 與 iRO Wiki Teleport 推論，沒有追完整 `itemskill` 實作                                  |
| Kafra 存檔是否免費                           | 只讀到選單與結語，沒有逐行追完整 Save 流程；Prontera 傳送各目的地對應的費用沒有逐項核對                                |
| 一般商店實際的價目表                         | 沒有取得 pre-re 商店 NPC 的販售清單；表中買價是 item_db 的 `Buy`，實際 NPC 可能自訂價格                              |
| Knife [3]、Club 類裝備的價格                 | 未查，因此第 3.3 的期望賣價不含這些項目                                                                               |
| 掉率官方一致性                               | mob_db 是社群重建，與官方是否一致未驗證                                                                               |
| item_use_interval 官方值                     | 只有 conf 註解「On officials this is 0」，沒有官方文件佐證                                                           |
| iRO Wiki Classic 頁面日期                    | 2008–2012 年，反映 Pre-renewal 但可能與 kRO 當前版本有差異                                                            |
| Renewal 差異                                 | 本文只引用 pre-re 檔案與 Pre-renewal 預設值，沒有逐項比較 Renewal（例如自然回復門檻 70%、開箱門檻 90%）                |
