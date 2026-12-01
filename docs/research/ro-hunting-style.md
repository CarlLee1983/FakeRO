# 傳統 RO（Pre-renewal）打怪與練功手感：機制拆解

目的：測試回饋指出「太多怪同時追著玩家」不像 RO，這份文件收集 RO 練功手感背後的具體機制與數字，供調整本專案數值。名詞沿用 [GLOSSARY.md](../../GLOSSARY.md)（被動怪、主動怪、激怒、補生、補生區），目前數值基準見 [balance-log.md](../balance-log.md)。

## 來源與可信度

| 標記     | 意思                                                                                                  |
| -------- | ----------------------------------------------------------------------------------------------------- |
| 原始碼   | rAthena 的原始碼或 db／npc／conf 檔，是模擬器對官方行為的重現，不等於官方本身                         |
| iRO Wiki | [iRO Wiki Classic](https://irowiki.org/classic/Main_Page)，玩家整理的官方行為，頁面日期多在 2008–2010 |
| 推論     | 我根據來源做的判斷，不是來源寫的事實                                                                  |

重要限制：rAthena 的 spawn 檔與 mob_db 是社群重建（spawn 檔標頭自述 "Official kRO 10.1 spawns"、"More accurate spawns [Playtester]"），數字接近官方但不保證逐項一致。台灣官方（Gravity／樂意／RO 官網）公告本次沒有查到可引用的機制頁，台版是否與下列數字一致為「未驗證」。

以下 rAthena 連結皆指向 master 分支（2026-12-01 擷取），檔案路徑直接寫在連結文字內。

---

## 1. 怪物 AI 模式

### 1.1 模式位元（mode）

來源：[doc/mob_db_mode_list.txt](https://github.com/rathena/rathena/blob/master/doc/mob_db_mode_list.txt)（原始碼）。

| 模式                                                | 行為                                       | 與本專案的關係                       |
| --------------------------------------------------- | ------------------------------------------ | ------------------------------------ |
| CanMove / CanAttack                                 | 能移動追擊／能近身攻擊或反擊               | 被動怪也有 CanAttack，所以被打才反擊 |
| Aggressive（主動）                                  | 在視野內找到玩家就攻擊                     | 對應「主動怪」                       |
| Assist（同族支援）                                  | 附近同類怪攻擊時，自己也加入               | 本專案尚無                           |
| Looter（拾荒）                                      | 閒置時會撿地上的掉落物                     | 本專案尚無                           |
| CastSensorIdle / Chase                              | 閒置（或追擊中）時，會去找對自己施法的玩家 | 本專案尚無                           |
| ChangeChase / ChangeTargetMelee / ChangeTargetChase | 追擊中、被近戰命中或被任何攻擊命中時換目標 | 決定多人或多怪時怪會不會被拉走       |
| NoRandomWalk                                        | 閒置時不隨機走動                           | 預設沒有此位元，也就是預設會閒晃     |
| TargetWeak                                          | 主動怪只打比自己等級低 5 級以內的玩家      | 高等怪不欺負新手的機制               |
| Angry                                               | 受攻擊前後換用不同狀態與技能組             | 少數怪才有                           |

### 1.2 Aegis AI 類型對照

同一份文件把官方 Aegis 的 AI 編號轉成位元，與新手區有關的幾種如下。

| Ai 編號 | 位元   | 白話                             | 例子（見 1.4）                                   |
| ------- | ------ | -------------------------------- | ------------------------------------------------ |
| 01      | 0x0081 | 被動                             | Fabre、Lunatic、Willow、Chonchon、Rocker、Creamy |
| 02      | 0x0083 | 被動、拾荒                       | Poring、Drops、Poporing                          |
| 03      | 0x1089 | 被動、同族支援、被近戰打會換目標 | Hornet                                           |
| 07      | 0x108B | 被動、拾荒、同族支援             | Thief Bug                                        |
| 04      | 0x3885 | Angry 型主動（被打後換狀態）     | 本次查的新手區怪裡只有活動版變體                 |
| 05      | 0x2085 | 主動，追擊中換目標               | 本次未列入                                       |
| 06      | 0x0000 | 被動、不動、不攻擊               | 植物類                                           |

### 1.3 關鍵行為與數字

| 行為               | 數字／規則                                                                                                                             | 來源                                                                                                                                                                                              |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 被動怪被打         | 因為有 CanAttack 模式，被命中後鎖定攻擊者追擊反擊，沒被打時不會主動找玩家                                                              | [mob_db_mode_list.txt](https://github.com/rathena/rathena/blob/master/doc/mob_db_mode_list.txt)（Aegis 01＝0x0081）                                                                               |
| 主動怪索敵         | 每輪 AI 對視野內範圍搜尋目標；若新目標已在攻擊距離內，立刻進入 RUSH（直接衝上去）                                                      | [src/map/mob.cpp](https://github.com/rathena/rathena/blob/master/src/map/mob.cpp) 的 mob_ai_sub_hard 內 `mob_ai_sub_hard_activesearch` 段                                                         |
| 視野／追擊距離     | 新手怪普遍 SkillRange 10、ChaseRange 12（格）。mob_db 文件寫 ChaseRange 是「sight limit」，設到 1000 以上才會追遍全圖                  | [db/pre-re/mob_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/mob_db.yml)、[doc/mob_db.txt](https://github.com/rathena/rathena/blob/master/doc/mob_db.txt)                      |
| 追擊中重新規劃路線 | 預設等到路徑走到倒數第 1 格才重算（`monster_chase_refresh: 32`，註解標「official」）。意思是怪朝你「之前的位置」走，玩家繞圈能把牠甩開 | [conf/battle/monster.conf](https://github.com/rathena/rathena/blob/master/conf/battle/monster.conf)                                                                                               |
| 追不到時           | 路徑失敗或目標不可達就解除鎖定，回到閒置；Angry 狀態只在目標進入追擊範圍才開始追                                                       | mob.cpp 的 `mob_unlocktarget` 與追擊段                                                                                                                                                            |
| 閒置隨機走動       | 每次從約 ±7 格範圍內挑一個可走點；兩次走動至少間隔 4000 ms 再加 0–999 ms 隨機。有主人的從屬怪不隨機走                                  | [mob.cpp `mob_randomwalk`](https://github.com/rathena/rathena/blob/master/src/map/mob.cpp)、[mob.hpp `MIN_RANDOMWALKTIME = 4000`](https://github.com/rathena/rathena/blob/master/src/map/mob.hpp) |
| AI 思考頻率        | 每 100 ms（`MIN_MOBTHINKTIME`）                                                                                                        | mob.hpp                                                                                                                                                                                           |
| 怪物聚怪的擴散     | 預設關閉（`monster_ai` 0x0008 才會讓失去目標的怪分散）                                                                                 | monster.conf                                                                                                                                                                                      |

### 1.4 早期怪的實際設定（Pre-renewal mob_db）

來源：[db/pre-re/mob_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/mob_db.yml)。WalkSpeed 是「走一格所需毫秒」，數字越大越慢；玩家與預設值為 150（見 [doc/mob_db.txt](https://github.com/rathena/rathena/blob/master/doc/mob_db.txt)）。AttackDelay 是兩次攻擊間隔（ms）。

| 怪        | Lv  | HP  | 攻擊  | Ai              | 走一格 ms | 速度（相對玩家 150） | 攻擊間隔 ms | 視野／追擊（格） |
| --------- | --- | --- | ----- | --------------- | --------- | -------------------- | ----------- | ---------------- |
| Poring    | 1   | 50  | 7–10  | 02 被動拾荒     | 400       | 0.38 倍              | 1872        | 10／12           |
| Drops     | 3   | 55  | 10–13 | 02 被動拾荒     | 400       | 0.38 倍              | 1372        | 10／12           |
| Fabre     | 2   | 63  | 8–11  | 01 被動         | 400       | 0.38 倍              | 1672        | 10／12           |
| Pupa      | 2   | 427 | 1–2   | 未指定（預設）  | 1000      | 0.15 倍              | 1001        | 10／12           |
| Lunatic   | 3   | 60  | 9–12  | 01 被動         | 200       | 0.75 倍              | 1456        | 10／12           |
| Chonchon  | 4   | 67  | 10–13 | 01 被動         | 200       | 0.75 倍              | 1076        | 10／12           |
| Willow    | 4   | 95  | 9–12  | 01 被動         | 200       | 0.75 倍              | 1672        | 10／12           |
| Thief Bug | 6   | 126 | 18–24 | 07 被動拾荒支援 | 150       | 1.0 倍               | 1288        | 10／12           |
| Hornet    | 8   | 169 | 22–27 | 03 被動支援     | 150       | 1.0 倍               | 1292        | 10／12           |
| Rocker    | 9   | 198 | 24–29 | 01 被動         | 200       | 0.75 倍              | 1864        | 10／12           |

觀察（由上表直接得出，屬資料事實）：

- 上表十種新手區常見怪，沒有任何一種是「主動」模式。Poring、Drops 還會撿地上的東西。
- 沒有任何一種比玩家快，Poring／Fabre／Drops 只有玩家的約四成速度。
- 全部走路速度、視野、追擊距離都是同一組 10／12，差別只在移動速度與攻擊間隔。

資料限制：Chonchon 與 Hornet 在不同文獻中常被描述為較具攻擊性。本次 iRO Wiki Classic 沒有這兩隻的獨立頁面（網址回 404），所以只能依 rAthena 資料標為被動／被動支援，與官方是否一致為「未驗證」。mob_db.yml 內另有 Ai 04 的同名活動版變體，已排除。

---

## 2. 早期獵場的怪物組成與數量

來源：[npc/pre-re/mobs/fields/prontera.txt](https://github.com/rathena/rathena/blob/master/npc/pre-re/mobs/fields/prontera.txt)（原始碼）。格式為 `地圖,x,y,xs,ys monster 名稱 ID,數量{,delay1{,delay2}}`，x、y 為 0 表示全圖隨機位置，語法定義見 [doc/script_commands.txt](https://github.com/rathena/rathena/blob/master/doc/script_commands.txt)。

### 2.1 Prontera 南方各野外（只列一般怪）

| 地圖       | 組成（數量）                                                   | 總數 |
| ---------- | -------------------------------------------------------------- | ---- |
| prt_fild08 | Poring 70、Lunatic 40、Pupa 20、Drops 10                       | 140  |
| prt_fild00 | Hornet 70、Poring 40、Pupa 30、Lunatic 30、Fabre 20、Creamy 10 | 200  |
| prt_fild01 | Lunatic 80、Poring 30、Thief Bug 30、Fabre 20、Pupa 10         | 170  |
| prt_fild02 | Mandragora 70、Fabre 50、Poring 30、Pupa 20、Lunatic 10        | 180  |
| prt_fild05 | Poring 70、Lunatic 30、Pupa 30、Thief Bug Egg 20、Thief Bug 10 | 160  |
| prt_fild06 | Lunatic 60、Poring 60、Pupa 20、Thief Bug Egg 20、Thief Bug 10 | 170  |

prt_fild08 比例：Poring 50%、Lunatic 28.6%、Pupa 14.3%、Drops 7.1%。這張圖沒有任何特殊怪或植物。

### 2.2 密度與補生

| 項目         | 事實                                                                                                                                           | 來源                                                                                                                                                                                               |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 單張地圖怪數 | 約 140–200 隻，而且是整張圖隨機散布（x、y 為 0）                                                                                               | prontera.txt                                                                                                                                                                                       |
| 補生延遲     | 這些一般怪的 spawn 行沒有寫 delay1／delay2。rAthena 規定補生下限為 1 秒（`mob_respawn_time: 1000`），程式內也用 `u32max(1000, spawntime)` 保底 | [conf/battle/monster.conf](https://github.com/rathena/rathena/blob/master/conf/battle/monster.conf)、[mob.cpp `mob_setdelayspawn`](https://github.com/rathena/rathena/blob/master/src/map/mob.cpp) |
| 特殊怪補生   | 有寫延遲的是少數怪：Green Plant 約 3–15 分鐘（180000–900000 ms）、Shining Plant 30 分鐘等                                                      | prontera.txt                                                                                                                                                                                       |
| 地圖怪數倍率 | `mob_count_rate: 100`（100% 即不加倍）                                                                                                         | monster.conf                                                                                                                                                                                       |

重要：一般怪「沒有寫延遲」在模擬器等於約 1 秒補生，但這是否等於官方實際補生時間未驗證。我手上沒有官方補生秒數的一手來源，這一點不能當作官方事實。

單張地圖的面積（格數）本次沒有查證，所以「每格幾隻」的密度無法給出數字。能確定的是：總量大、分散在全圖、被動居多，所以玩家一次遇到的是少數幾隻，不是一群。

---

## 3. 戰鬥節奏

### 3.1 怪物攻擊速度與傷害（見 1.4 表）

新手怪攻擊間隔約 1.1–1.9 秒，最大傷害 10 左右（Poring 7–10、Fabre 8–11、Lunatic 9–12）。玩家 1 等的 HP、角色近戰攻擊間隔與單擊傷害，本次沒有取得可引用的一手數字，因此「幾下殺死一隻 Poring」不下數字（未驗證）。可確定的是怪物血量：Poring 50、Fabre 63、Lunatic 60、Chonchon 67（[mob_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/mob_db.yml)）。

玩家 ASPD 公式：`ASPD = 200 - (WD - ([WD*AGI/25] + [WD*DEX/100])/10) * (1 - SM)`，其中 WD＝50×武器基礎攻擊間隔，AGI 與 DEX 都影響速度。來源：[iRO Wiki Classic: ASPD](https://irowiki.org/cl/index.php?title=ASPD)。

### 3.2 被多隻怪圍攻的懲罰

來源：[conf/battle/battle.conf](https://github.com/rathena/rathena/blob/master/conf/battle/battle.conf)、[src/map/battle.cpp](https://github.com/rathena/rathena/blob/master/src/map/battle.cpp) 的 flee 與 def 計算段（原始碼，rAthena 預設值，是否等於官方未驗證）。

| 設定                                           | 值            | 效果                                                                                           |
| ---------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------- |
| `agi_penalty_count` / `agi_penalty_num` / type | 3／10／百分比 | 鎖定玩家的怪達 3 隻起，每多一隻（以 count − 2 計）閃避再 −10%：3 隻 −10%、4 隻 −20%、5 隻 −30% |
| `vit_penalty_count` / `vit_penalty_num` / type | 3／5／百分比  | 同樣 3 隻起，防禦每多一隻再 −5%                                                                |

所以 RO 的設計本身就在懲罰「同時被 3 隻以上圍毆」，兩隻以內沒有懲罰。

### 3.3 回復

| 項目        | 數字                                                                                           | 來源                                                                                                                                                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HP 自然回復 | 站著每 6 秒、坐下每 3 秒；每次回 `max(1, floor(MaxHP/200)) + floor(VIT/5)`                     | [iRO Wiki Classic: HP Recovery](https://irowiki.org/classic/HP_Recovery)；rAthena `natural_healhp_interval: 6000` 見 [conf/battle/player.conf](https://github.com/rathena/rathena/blob/master/conf/battle/player.conf) |
| SP 自然回復 | 站著或走動每 8 秒、坐下每 4 秒；每次 `1 + floor(MaxSP/100) + floor(INT/6)`（INT 120 以上另加） | [iRO Wiki Classic: SP Recovery](https://irowiki.org/cl/index.php?title=SP_Recovery)；`natural_healsp_interval: 8000` 見 player.conf                                                                                    |
| 超重影響    | 負重達 50% 時取消 HP／SP 自然回復；達 90% 時不能攻擊也不能施技                                 | [iRO Wiki Classic: Weight Limit](https://irowiki.org/classic/Weight_Limit)                                                                                                                                             |
| 重生保護    | 玩家重生後 3 秒無敵（`player_invincible_time: 3000`），但主動攻擊怪物就會被反擊                | player.conf                                                                                                                                                                                                            |

推算（推論）：以 MaxHP 100 計，每次站著回 1 HP／6 秒，坐下 1 HP／3 秒。HP 低的新手靠自然回復補血極慢，所以紅藥水與坐下是節奏的一部分。

### 3.4 藥水

來源：[db/pre-re/item_db_usable.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/item_db_usable.yml)。

| 物品                   | 價格（Buy） | 重量 | 回復量                             |
| ---------------------- | ----------- | ---- | ---------------------------------- |
| 紅色藥水 Red Potion    | 50 z        | 70   | 45–65 HP（`itemheal rand(45,65)`） |
| 橙色藥水 Orange Potion | 200 z       | 100  | 105–145 HP                         |
| 蘋果 Apple             | 15 z        | 20   | 16–22 HP                           |

Poring 與 Drops 會掉蘋果（見 4.3），形成「打怪撿到小補品」的循環。

---

## 4. 升級迴圈

### 4.1 經驗曲線（Pre-renewal）

來源：[db/pre-re/job_exp.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_exp.yml)（原始碼）。下表為 Base 等級升到下一級所需 EXP（Novice 與一轉共用同一張 Base 表）。

| Base Lv  | 1   | 2   | 3   | 4   | 5   | 6   | 7   | 8   | 9   | 10   | 11   | 12   | 13   | 14   | 15   |
| -------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | ---- | ---- | ---- | ---- | ---- | ---- |
| 升級所需 | 9   | 16  | 25  | 36  | 77  | 112 | 153 | 200 | 253 | 320  | 385  | 490  | 585  | 700  | 830  |
| 累計     | 9   | 25  | 50  | 86  | 163 | 275 | 428 | 628 | 881 | 1201 | 1586 | 2076 | 2661 | 3361 | 4191 |

Job EXP（升到下一職等所需）：

| 職業                    | 1   | 2   | 3   | 4   | 5   | 6   | 7   | 8   | 9   | 10   | 11  | 12  |
| ----------------------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | ---- | --- | --- |
| Novice（上限 Job 10）   | 10  | 18  | 28  | 40  | 91  | 151 | 205 | 268 | 340 | 上限 |     |     |
| 一轉職業（上限 Job 50） | 30  | 43  | 58  | 76  | 116 | 180 | 220 | 272 | 336 | 520  | 604 | 699 |

另外 iRO Wiki 指出：怪物給的 EXP 與角色或怪物等級無關，Poporing 對任何等級都給 81 base EXP（[iRO Wiki Classic: Experience](https://irowiki.org/cl/index.php?title=Experience)）。這與 rAthena 預設 `base_exp_rate: 100`（[conf/battle/exp.conf](https://github.com/rathena/rathena/blob/master/conf/battle/exp.conf)）一致。

### 4.2 早期怪給的 EXP 與升級所需擊殺數

怪物 EXP 來自 [mob_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/mob_db.yml)。擊殺數是我用上面的累計值除以單隻 Base EXP 無條件進位算出（推論性計算，假設只打單一種怪、沒有任何加成）。

| 怪（Base／Job EXP） | 升到 Lv2 | 升到 Lv5 | 升到 Lv10 |
| ------------------- | -------- | -------- | --------- |
| Poring（2／1）      | 5        | 43       | 441       |
| Fabre（3／2）       | 3        | 29       | 294       |
| Lunatic（6／2）     | 2        | 15       | 147       |
| Chonchon（5／4）    | 2        | 18       | 177       |
| Thief Bug（17／5）  | 1        | 6        | 52        |
| Hornet（19／15）    | 1        | 5        | 47        |
| Rocker（20／16）    | 1        | 5        | 45        |

意思是：Lv1 打 Poring 約 5 隻升到 Lv2；但要靠 Poring 練到 Lv10 約要 440 隻，所以玩家會換打更高經驗的怪，這是「換怪」的節奏來源。

### 4.3 掉落與賣錢

掉落率單位為 n／10000（[doc/mob_db.txt](https://github.com/rathena/rathena/blob/master/doc/mob_db.txt)）；rAthena 預設各類掉落倍率皆 100%（[conf/battle/drops.conf](https://github.com/rathena/rathena/blob/master/conf/battle/drops.conf)）。

| 怪       | 主要素材（掉率）                                                  | 其他                |
| -------- | ----------------------------------------------------------------- | ------------------- |
| Poring   | Jellopy 70%、Apple 10% 與 1.5%、Empty Bottle 15%、Sticky Mucus 4% | Poring Card 0.01%   |
| Fabre    | Fluff 65%、Clover 10%、Green Herb 7%、Feather 5%                  | Fabre Card 0.01%    |
| Lunatic  | Clover 65%、Apple 20%、Carrot 11%、Feather 10%、Red Herb 6%       | Lunatic Card 0.01%  |
| Chonchon | Shell 65%、Jellopy 15%、Iron Ore 1.5%                             | Chonchon Card 0.01% |
| Hornet   | Bee Sting 90%、Jellopy 35%、Honey 1.5%                            | Hornet Card 0.01%   |

素材價格（[item_db_etc.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/item_db_etc.yml)）：Jellopy 標價 6、Fluff 8、Sticky Mucus 70，重量各 10。item_db 文件規定沒寫賣價時，賣價為標價的一半，所以 Jellopy 賣 NPC 約 3 z（依此規則推得，未實際查個別物品的 Sell 欄）。

推論性換算：一瓶紅藥水 50 z，約等於賣 17 個 Jellopy，約 24 隻 Poring 的 Jellopy 收入（17 ÷ 70%）。藥水開銷在新手期是顯著成本。

卡片是 0.01%，平均每 1 萬隻出一張，不是新手期的穩定收益。

### 4.4 負重、回城與組隊

| 項目       | 規則                                                                                                                   | 來源                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 負重上限   | `2000 + 30×基礎STR + 職業加成 + 技能加成`；Novice 職業加成 0，Swordman／Merchant 等 800（內部單位，遊戲畫面為除以 10） | [iRO Wiki Classic: Weight Limit](https://irowiki.org/classic/Weight_Limit)                  |
| 超重門檻   | 50% 失去自然回復，90% 無法攻擊                                                                                         | 同上                                                                                        |
| 回城賣素材 | 一般素材可賣 NPC；回城靠 Kafra 傳送、蒼蠅翅膀（Fly Wing 本次查詢未取得資料）等                                         | 未逐項驗證                                                                                  |
| 死亡懲罰   | rAthena 預設死亡損失當前等級 EXP 的 1%（`death_penalty_type: 1`、`death_penalty_base: 100`）                           | [conf/battle/exp.conf](https://github.com/rathena/rathena/blob/master/conf/battle/exp.conf) |
| 搶怪       | 搶別人正在打的怪屬騷擾，可被檢舉；MVP 與玩家召喚怪為自由攻擊                                                           | [iRO Wiki Classic: Kill Steal](https://irowiki.org/cl/index.php?title=Kill_Steal)           |
| 組隊分經驗 | 平分，並隨參與傷害者人數加成 25%／人                                                                                   | [iRO Wiki Classic: Experience](https://irowiki.org/cl/index.php?title=Experience)           |

單人遊戲不需要搶怪與組隊規則，這兩項只當背景。

---

## 5. 對本專案的設計啟示

以下全部是「推論」，由前四節的資料與目前本專案數值（草鼠 8 隻被動、刺蜂 2 隻主動、補生 10 秒、拾取自動）對照而來，不是來源事實。數字目前基準見 [balance-log.md](../balance-log.md)。

1. **主動怪要少到幾乎沒有。** 1.4 表的十種新手區怪都不是主動模式，prt_fild08 全是被動。目前 2 隻主動刺蜂在小草原上就占 20% 的怪，建議降到 0–1 隻，或讓刺蜂只在更深的獵場出現，用來當「進階區」的訊號。（推論）
2. **同時追擊的數量應該自然停在 1–2 隻，而不是靠數量上限硬卡。** RO 的做法是「被動怪只追被你打的那隻」，所以追擊數取決於玩家一次拉幾隻。可以保留激怒機制不變，並讓玩家從不主動攻擊就不被追。（推論）
3. **加入「3 隻以上圍攻有閃避或防禦懲罰」。** 規則是 3 隻起、每多一隻 −10% 閃避、−5% 防禦，兩隻以內無懲罰。這讓拉多隻有風險但不是不能做，是 RO 「拉怪」手感的核心。（推論；數值為 rAthena 預設，官方是否相同未驗證）
4. **怪物要比玩家慢。** Poring／Fabre 約為玩家 0.38 倍速，Lunatic 等為 0.75 倍。目前草鼠 135 px／s 對玩家 220 px／s 約 0.61 倍，合理；但刺蜂短衝速度 400 px／s 遠超玩家，與「可以甩開」的手感相反，若保留主動怪，建議短衝距離縮短或只在近距離觸發。（推論）
5. **加入追擊距離上限（leash）。** RO 新手怪視野 10 格、追擊 12 格，玩家跑出 12 格怪就放棄，這是甩怪機制。目前察覺半徑 420 px，而本專案沒有「放棄追擊」距離，建議加一個略大於察覺半徑的放棄距離。（推論）
6. **被動怪要有閒晃行為。** RO 被動怪每隔至少 4 秒（再加 0–1 秒）隨機走一段，範圍約 ±7 格。目前被動怪是「平常在補生區內閒晃」，與此相符；若實作中被動怪是站著不動，建議補上。（推論；GLOSSARY 的定義已寫閒晃，是否已實作要看程式）
7. **怪物總數多、但分散，一次只遇到少數。** RO 單圖 140–200 隻散布全圖。我們的草原若面積小又擠 8–10 隻，玩家視野內同時有的怪會比 RO 多很多，觸發「很多怪追我」的觀感。建議用較大的草原或降低密度，而不是增加補生速度。（推論）
8. **補生時間：RO 在模擬器裡約 1 秒，但怪數量大。** 目前 10 秒補生配 8 隻怪，等於每分鐘最多 48 隻供應；這個量級沒問題。真正的差別是 RO 場上存量大，所以玩家不會「打空」。若測試中玩家常打空，應優先加怪數而不是縮短補生秒數。（推論；官方補生秒數未驗證）
9. **加入坐下回復與 HP 自然回復。** RO 坐下回復速度是站著的 2 倍（HP 3 秒／6 秒），MaxHP 的 0.5% 為單位。新手 HP 低時回復非常慢，所以坐下與紅藥水是節奏的一環。目前只有能量回復 1 點／秒，沒有 HP 自然回復的話，紅藥水（3 瓶、回 40、冷卻 4 秒）會是唯一補血來源。建議加上「坐下後 HP 緩慢回復，被打就中斷」。（推論）
10. **EXP 要有「換怪」節奏。** RO 靠 Poring 練到 Lv10 約 440 隻，所以玩家會轉去打給更多經驗的怪。本專案 Base 門檻是等級 × 30、草鼠給 5，累計到 Lv5 約 300 EXP＝60 隻草鼠；形狀相近，但若要有換怪動機，後面的獵場怪 EXP 應該明顯高於草鼠（例如刺蜂 8 EXP 只是 1.6 倍）。（推論）
11. **掉落：高機率素材 + 超低機率卡片。** RO 的主要素材掉率 60–90%，卡片 0.01%。目前鼠尾 50%、蜂針 40% 是合理的；若卡片機制要有 RO 的味道，掉率可設 0.01%–0.1%，並讓玩家把這當驚喜而非目標。（推論）
12. **經濟：藥水成本需要被素材收入追上。** RO 一瓶紅藥水約等於 17 個 Jellopy（見 4.3）。可檢查本專案「一瓶紅藥水要打幾隻怪才賺回來」，避免賣素材收入遠高於藥水成本，導致不用管補給；或遠低於，導致玩家一直回城。（推論）
13. **拾取與負重。** RO 掉落物留在地上，需要走過去撿，Poring 類還會把東西撿走。目前自動拾取簡化了這一步，這是合理的簡化。若想要「回城賣東西」的節奏，加負重上限（50% 影響回復，90% 不能戰鬥）是 RO 式的做法，但不是必需。（推論）

## 6. 未驗證與來源缺口

| 項目                                           | 狀況                                                                                                       |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 台灣官方（Gravity／樂意／RO 官網）的機制公告   | 本次沒有查到可引用的機制頁，台版數值與下列來源是否一致未驗證                                               |
| 一般怪的官方補生秒數                           | 只知道 rAthena 下限 1 秒；官方實際時間沒有一手來源                                                         |
| 野外地圖面積與怪物密度（每格）                 | 沒有取得地圖尺寸，只有怪物總數                                                                             |
| 玩家 1 等 HP、徒手攻擊間隔、殺死 Poring 的下數 | 沒有取得一手數字                                                                                           |
| Chonchon、Hornet 是否為主動                    | rAthena 資料標被動；iRO Wiki Classic 沒有獨立頁面可交叉驗證                                                |
| Fly Wing 與 Kafra 傳送費                       | 本次未查                                                                                                   |
| iRO Wiki Classic 頁面日期                      | 多在 2008–2010 年，反映 Pre-renewal 但可能與 kRO 當前版本有差異                                            |
| Renewal 差異                                   | 本文只引用 pre-re 檔案；已知 Renewal 另有 `db/re/job_exp.yml` 等獨立檔案（網址存在），但本次沒有逐項比較。 |
