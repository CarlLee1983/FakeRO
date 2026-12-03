# RO 成長曲線與職業結構（Pre-renewal，初心者到一轉）

目的：回答 wayfinder ticket [#136](https://github.com/CarlLee1983/FakeRO/issues/136)（所屬地圖 [#134](https://github.com/CarlLee1983/FakeRO/issues/134)）的問題：傳統 RO（Pre-renewal）從初心者到一轉的成長結構。本文件只記錄事實與數字，不做本作的設計決定，決策點放在第 8 節，待後續 grilling 處理。名詞沿用 [GLOSSARY.md](../../GLOSSARY.md)（怪物、補生、首達等）；GLOSSARY 只在「首達」提到 Base 級，沒有定義 Job、職業、轉職，本文沿用 RO 的原名。本作目前的成長數值基準見 [balance-log.md](../balance-log.md)。格式與 [ro-hunting-style.md](./ro-hunting-style.md) 相同。

## 來源與可信度

| 標記     | 意思                                                                                                                         |
| -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 原始碼   | rAthena 的原始碼或 db／npc／conf 檔，是模擬器對官方行為的重現，不等於官方本身                                                |
| iRO Wiki | [iRO Wiki Classic](https://irowiki.org/classic/Main_Page)，玩家整理的官方行為；頁面本身有些標示為 iRO 修改版或待專家補充      |
| 推論     | 我根據來源做的判斷或計算，不是來源寫的事實                                                                                   |

擷取日期 2026-12-03。rAthena 連結皆指向 master 分支，擷取時 master 為提交 `e4bde2b`（提交時間 2026-12-01 22:13 UTC）。本文只引用 `pre-re` 版的 db 與 npc 檔（路徑含 `pre-re`），或不分版本的共用檔（路徑不含 `re`）。

重要限制：

- rAthena 的 db 是社群重建，數字接近官方但不保證逐項一致。iRO Wiki Classic 反映的是 iRO，頁面日期多在 2008–2010 年。
- 台灣官方（Gravity／樂意／RO 官網）沒有查到可引用的成長或職業機制頁，台版是否與下列數字一致為「未驗證」。
- 本文沒有比較 Renewal 版。`db/re/` 另有獨立檔案，數字不同。
- 經驗表、技能樹、HP／SP 表三項，rAthena 與 iRO Wiki 有交叉比對（見各節）；其餘單源的項目在表中標明。

---

## 1. 經驗曲線

### 1.1 Base 經驗表

來源：[db/pre-re/job_exp.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_exp.yml)（原始碼）。所有一轉與二轉職業（含初心者）共用同一張 Base 表，上限 99。下表由 db 的 99 個數字整理，倍率與累計為我計算（推論性計算）。

| Base Lv | 升到下一級所需 EXP | 累計到達此級所需 | 相對上一級倍率 |
| --- | --- | --- | --- |
| 1 | 9 | 0 | - |
| 2 | 16 | 9 | 1.78 |
| 3 | 25 | 25 | 1.56 |
| 4 | 36 | 50 | 1.44 |
| 5 | 77 | 86 | 2.14 |
| 10 | 320 | 881 | 1.26 |
| 15 | 830 | 3,361 | 1.19 |
| 20 | 1,620 | 8,961 | 1.14 |
| 25 | 2,950 | 19,175 | 1.18 |
| 30 | 7,995 | 40,848 | 1.16 |
| 35 | 15,775 | 94,157 | 1.13 |
| 40 | 34,212 | 199,603 | 1.12 |
| 45 | 58,419 | 413,331 | 1.10 |
| 50 | 115,254 | 784,124 | 1.12 |
| 55 | 196,300 | 1,506,566 | 1.10 |
| 60 | 365,914 | 2,738,472 | 1.11 |
| 70 | 1,473,746 | 8,543,332 | 1.59 |
| 80 | 3,681,024 | 30,244,489 | 1.15 |
| 90 | 9,738,720 | 85,546,129 | 1.28 |
| 98 | 99,999,998 | 305,234,429 | 1.72 |

形狀（由上表直接得出）：

- 前 4 級每級 9、16、25、36（即 (等級+2) 的平方），第 5 級起跳到 77，之後每級約為前一級的 1.1 到 1.3 倍。
- 累計到 Lv 10 為 881，Lv 20 為 8,961，Lv 30 為 40,848，Lv 50 為 784,124，Lv 99 為 405,234,427。
- Lv 98 升 Lv 99 要 99,999,998，是單級最大值；db 中 Lv 99 本身是 99,999,999（封頂用的數字）。
- 單級倍率不是平滑曲線，有幾個明顯台階：Lv 4 到 5（2.14 倍）、Lv 28 到 29（約 1.54 倍）、Lv 69 到 70（1.59 倍）。完整逐級數字請看原檔。

iRO Wiki 另指出：怪物給的 EXP 與角色或怪物的等級無關，Poporing 對任何等級的角色都給 81 Base EXP（[iRO Wiki Classic: Experience](https://irowiki.org/classic/Experience)）。rAthena 預設 `base_exp_rate: 100`、`job_exp_rate: 100`（[conf/battle/exp.conf](https://github.com/rathena/rathena/blob/master/conf/battle/exp.conf)），即不加倍；官方各服實際倍率未驗證。

### 1.2 Job 經驗表

來源：同上 job_exp.yml。Job 表依職業階級分組，初心者與一轉各一張。

初心者（Job 上限 10，升到 Job 10 之後不再累積）：

| Job Lv | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 升級所需 | 10 | 18 | 28 | 40 | 91 | 151 | 205 | 268 | 340 |

升到 Job 10 共需 1,151 Job EXP（推論性計算：1 到 9 級加總）。

一轉六職（Swordman、Mage、Archer、Acolyte、Merchant、Thief）共用同一張 Job 表，上限 50：

| 一轉 Job Lv | 升級所需 Job EXP | 累計到達此級所需 |
| --- | --- | --- |
| 1 | 30 | 0 |
| 2 | 43 | 30 |
| 3 | 58 | 73 |
| 4 | 76 | 131 |
| 5 | 116 | 207 |
| 9 | 336 | 995 |
| 10 | 520 | 1,331 |
| 15 | 1,125 | 4,904 |
| 20 | 3,988 | 14,900 |
| 25 | 11,473 | 46,859 |
| 30 | 28,359 | 132,312 |
| 35 | 62,495 | 332,370 |
| 39 | 107,611 | 647,604 |
| 40 | 125,915 | 755,215 |
| 45 | 286,212 | 1,679,555 |
| 49 | 509,596 | 3,244,025 |

二轉職業有自己的另一張表（上限 50，本次僅列首尾供比較，不是本專案的範圍）：

| 二轉 Job Lv | 升級所需 Job EXP | 累計到達此級所需 |
| --- | --- | --- |
| 1 | 144 | 0 |
| 10 | 3,676 | 7,684 |
| 20 | 35,108 | 127,962 |
| 30 | 174,201 | 895,175 |
| 40 | 610,246 | 4,031,252 |
| 49 | 2,083,386 | 14,404,885 |

形狀（由上表直接得出）：

- 初心者與一轉的 Job 前段很便宜：一轉 Job 1 到 10 累計 1,331。到 Job 40 累計 755,215，到 Job 50 累計 3,753,621（Job 50 本身的升級需求為 999,999,999 的封頂值，不可再升）。
- Job 40 到 50 的 EXP 約是 Job 1 到 40 的 4 倍，所以 RO 的「可轉二轉」門檻是 Job 40，Job 40 到 50 只多給 10 點技能點與部分任務減免（見 3.3）。
- 同一隻怪的 Base 與 Job 經驗不成固定比例：Poring 為 2／1，Hornet 為 19／15，Spore 為 66／108（[db/pre-re/mob_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/mob_db.yml)），Job 對某些怪反而比 Base 多。

---

## 2. 初心者（Novice）與轉職條件

### 2.1 初心者的狀態

| 項目 | 事實 | 來源 |
| --- | --- | --- |
| 等級上限 | Base 與一轉共用 99；Job 上限 10 | job_exp.yml（原始碼） |
| 技能 | Basic Skill（9 級）；任務技能 First Aid（3 SP 回 5 HP）、Play Dead；db 另列 WE_CALLBABY 一項（與一般成長無關，本文不談） | [db/pre-re/skill_tree.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/skill_tree.yml)、[iRO Wiki: Novice](https://irowiki.org/classic/Novice)、[First Aid](https://irowiki.org/classic/First_Aid) |
| 任務技能學習 | iRO Wiki 標 First Aid 與 Play Dead 的 Base Level 需求為 4，各有一個任務；這兩個任務在 iRO 上有修改過，其他服可能不同 | iRO Wiki: Novice |
| 死亡懲罰 | 初心者死亡不扣 EXP；其他職業套用 exp.conf 的死亡懲罰（預設 `death_penalty_type: 1`，Base 與 Job 的比率各 100，即各 1%；iRO Wiki 寫為下一級所需 EXP 的 1%） | [pc.cpp](https://github.com/rathena/rathena/blob/master/src/map/pc.cpp) 死亡處理段（註解寫 "only novices will receive no penalty"）、[conf/battle/exp.conf](https://github.com/rathena/rathena/blob/master/conf/battle/exp.conf) |
| 復活 | iRO Wiki 寫初心者重生時回復 50% HP | iRO Wiki: Novice |
| 基礎 HP | Lv 1 為 40，每級 +5（Lv 10 為 85、Lv 50 為 285） | job_basepoints.yml（原始碼）與 iRO Wiki: Novice 的 HP 表一致（比對範圍見 5.2） |
| Job 加成 | rAthena 在 Job 2、3、5、6、8、9 各給 Luk、Dex、Agi、Vit、Str、Int +1（共 +6，每項各 +1）。iRO Wiki 的 Novice 頁寫 Job 加成全為 +0 | [db/pre-re/job_stats.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_stats.yml) 對 iRO Wiki: Novice，兩源不一致，未解決 |

### 2.2 轉職條件

| 條件 | 事實 | 來源 |
| --- | --- | --- |
| Job Level | 初心者 Job 10（Job 上限就是 10） | job_exp.yml；iRO Wiki 六個一轉頁的 Requirements 皆寫 Job Level: 10、Base Level: None |
| Basic Skill | 轉職 NPC 腳本呼叫 `F_CanChangeJob`：Basic Skill 達 9 級才通過 | [npc/other/Global_Functions.txt](https://github.com/rathena/rathena/blob/master/npc/other/Global_Functions.txt) 的 `F_CanChangeJob`（原始碼）；iRO Wiki: Basic Skill 寫「Lv 9 允許轉職到一轉或擴充職業」 |
| 技能點算術 | 初心者每升一個 Job 級得 1 點技能點，Job 1 到 10 共 9 點，剛好等於 Basic Skill 9 級；db 與程式用 `max_job_level - 1` 計算初心者應該用掉的點數 | [pc.cpp](https://github.com/rathena/rathena/blob/master/src/map/pc.cpp) `pc_checkjoblevelup`（`skill_point++`）與 `pc_calc_skilltree_normalize_job_sub`（`novice_skills = max_job_level - 1`） |
| 轉職任務 | 每個一轉職業另有任務或費用（見 2.3），Base Level 無要求 | rAthena npc 腳本；iRO Wiki 各職業頁 |

Basic Skill 各級解鎖的功能（[iRO Wiki: Basic Skill](https://irowiki.org/classic/Basic_Skill)）：Lv 1 交易、Lv 2 表情、Lv 3 坐下、Lv 4 建立聊天室、Lv 5 加入隊伍、Lv 6 使用 Kafra 倉庫、Lv 7 組隊長、Lv 8 無作用（原為陣營系統）、Lv 9 允許轉職。

### 2.3 六個一轉職業的轉職任務

來源：rAthena `npc/pre-re/jobs/1-1/*.txt`（原始碼，檔名為職業名，如 [swordman.txt](https://github.com/rathena/rathena/blob/master/npc/pre-re/jobs/1-1/swordman.txt)）與對應 iRO Wiki 職業頁。以下為任務的外形，不含逐步解法。

| 職業 | 轉職地點（iRO Wiki） | 任務外形 |
| --- | --- | --- |
| Swordman | Izlude | 報名後通過一組過橋式的考試地圖 |
| Mage | Geffen | 依指定的溶液編號準備 Jellopy、Fluff、Milk 等材料，在調和機輸入代碼 |
| Archer | Payon 北方的弓箭手村 | 收集不同種類的樹幹，點數至少 25（一般 1、Barren 2、Solid 3、Fine-grained 5 點） |
| Acolyte | Prontera 教會 | 教會神官指派一位修行者，前往拜訪並完成其交付 |
| Merchant | Alberta | 會費 1,000 Zeny（可分兩次各 500），依指定序號與目的地完成送信 |
| Thief | Morroc 金字塔內的盜賊公會 | 到金字塔外的蘑菇農場收集蘑菇交差 |

Merchant 的 1,000 Zeny 同時出現在 merchant.txt 腳本與 iRO Wiki: Merchant。其餘職業的耗材與點數計算在腳本中有實作，數量細節本次未逐項核對。

---

## 3. 技能點與技能樹

### 3.1 技能點取得

| 項目 | 事實 | 來源 |
| --- | --- | --- |
| 取得方式 | 每升一個 Job 級得 1 點，初心者上限 9 點，一轉 Job 1 到 50 共 49 點 | pc.cpp `pc_checkjoblevelup`；job_exp.yml 的 Job 上限 |
| 與 Base 的關係 | 技能點只看 Job 級，Base 級不給技能點 | 同上；[iRO Wiki: Skill Points](https://irowiki.org/classic/Skill_Points) |
| 技能前置 | 只有「某技能達幾級」的限制；六個一轉職業的 skill_tree 項目沒有 BaseLevel 或 JobLevel 欄位 | skill_tree.yml |
| Job 40 之後 | 一轉可在 Job 40 起轉二轉（見 3.3），40 到 50 之間每級多的 1 點技能點可用於一轉技能，但不再提高轉職資格 | iRO Wiki: Skill Points |

### 3.2 一轉職業技能樹

來源：[db/pre-re/skill_tree.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/skill_tree.yml) 與 [db/pre-re/skill_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/skill_db.yml)（原始碼，「任務技能」欄取自 skill_db 的 `IsQuest` 旗標）。六個一轉職業都繼承初心者技能。表中的「技能」欄用 skill_db 的 Description 欄位，是 rAthena 的英文顯示名，中文譯名各版不同，本文不翻。

#### Swordman

| 技能 | rAthena 名稱 | 最高等級 | 前置 | 任務技能 |
| --- | --- | --- | --- | --- |
| Sword Mastery | SM_SWORD | 10 | 無 |  |
| Two-Handed Sword Mastery | SM_TWOHAND | 10 | Sword Mastery Lv1 |  |
| Increase HP Recovery | SM_RECOVERY | 10 | 無 |  |
| Bash | SM_BASH | 10 | 無 |  |
| Provoke | SM_PROVOKE | 10 | 無 |  |
| Magnum Break | SM_MAGNUM | 10 | Bash Lv5 |  |
| Endure | SM_ENDURE | 10 | Provoke Lv5 |  |
| Moving HP-Recovery | SM_MOVINGRECOVERY | 1 | 無 | 是 |
| Fatal Blow | SM_FATALBLOW | 1 | 無 | 是 |
| Auto Berserk | SM_AUTOBERSERK | 1 | 無 | 是 |

#### Mage

| 技能 | rAthena 名稱 | 最高等級 | 前置 | 任務技能 |
| --- | --- | --- | --- | --- |
| Increase SP Recovery | MG_SRECOVERY | 10 | 無 |  |
| Sight | MG_SIGHT | 1 | 無 |  |
| Napalm Beat | MG_NAPALMBEAT | 10 | 無 |  |
| Safety Wall | MG_SAFETYWALL | 10 | Napalm Beat Lv7, Soul Strike Lv5 |  |
| Soul Strike | MG_SOULSTRIKE | 10 | Napalm Beat Lv4 |  |
| Cold Bolt | MG_COLDBOLT | 10 | 無 |  |
| Frost Diver | MG_FROSTDIVER | 10 | Cold Bolt Lv5 |  |
| Stone Curse | MG_STONECURSE | 10 | 無 |  |
| Fire Ball | MG_FIREBALL | 10 | Fire Bolt Lv4 |  |
| Fire Wall | MG_FIREWALL | 10 | Fire Ball Lv5, Sight Lv1 |  |
| Fire Bolt | MG_FIREBOLT | 10 | 無 |  |
| Lightning Bolt | MG_LIGHTNINGBOLT | 10 | 無 |  |
| Thunderstorm | MG_THUNDERSTORM | 10 | Lightning Bolt Lv4 |  |
| Energy Coat | MG_ENERGYCOAT | 1 | 無 | 是 |

#### Archer

| 技能 | rAthena 名稱 | 最高等級 | 前置 | 任務技能 |
| --- | --- | --- | --- | --- |
| Owl's Eye | AC_OWL | 10 | 無 |  |
| Vulture's Eye | AC_VULTURE | 10 | Owl's Eye Lv3 |  |
| Improve Concentration | AC_CONCENTRATION | 10 | Vulture's Eye Lv1 |  |
| Double Strafe | AC_DOUBLE | 10 | 無 |  |
| Arrow Shower | AC_SHOWER | 10 | Double Strafe Lv5 |  |
| Arrow Crafting | AC_MAKINGARROW | 1 | 無 | 是 |
| Arrow Repel | AC_CHARGEARROW | 1 | 無 | 是 |

#### Acolyte

| 技能 | rAthena 名稱 | 最高等級 | 前置 | 任務技能 |
| --- | --- | --- | --- | --- |
| Divine Protection | AL_DP | 10 | 無 |  |
| Demon Bane | AL_DEMONBANE | 10 | Divine Protection Lv3 |  |
| Ruwach | AL_RUWACH | 1 | 無 |  |
| Pneuma | AL_PNEUMA | 1 | Warp Portal Lv4 |  |
| Teleport | AL_TELEPORT | 2 | Ruwach Lv1 |  |
| Warp Portal | AL_WARP | 4 | Teleport Lv2 |  |
| Heal | AL_HEAL | 10 | 無 |  |
| Increase AGI | AL_INCAGI | 10 | Heal Lv3 |  |
| Decrease AGI | AL_DECAGI | 10 | Increase AGI Lv1 |  |
| Aqua Benedicta | AL_HOLYWATER | 1 | 無 |  |
| Signum Crucis | AL_CRUCIS | 10 | Demon Bane Lv3 |  |
| Angelus | AL_ANGELUS | 10 | Divine Protection Lv3 |  |
| Blessing | AL_BLESSING | 10 | Divine Protection Lv5 |  |
| Cure | AL_CURE | 1 | Heal Lv2 |  |
| Holy Light | AL_HOLYLIGHT | 1 | 無 | 是 |

#### Merchant

| 技能 | rAthena 名稱 | 最高等級 | 前置 | 任務技能 |
| --- | --- | --- | --- | --- |
| Enlarge Weight Limit | MC_INCCARRY | 10 | 無 |  |
| Discount | MC_DISCOUNT | 10 | Enlarge Weight Limit Lv3 |  |
| Overcharge | MC_OVERCHARGE | 10 | Discount Lv3 |  |
| Pushcart | MC_PUSHCART | 10 | Enlarge Weight Limit Lv5 |  |
| Item Appraisal | MC_IDENTIFY | 1 | 無 |  |
| Vending | MC_VENDING | 10 | Pushcart Lv3 |  |
| Mammonite | MC_MAMMONITE | 10 | 無 |  |
| Cart Revolution | MC_CARTREVOLUTION | 1 | 無 | 是 |
| Change Cart | MC_CHANGECART | 1 | 無 | 是 |
| Crazy Uproar | MC_LOUD | 1 | 無 | 是 |
| Open Buying Store | ALL_BUYING_STORE | 1 | Vending Lv1 | 是 |
| Decorate Cart | MC_CARTDECORATE | 1 | 無 | 是 |

#### Thief

| 技能 | rAthena 名稱 | 最高等級 | 前置 | 任務技能 |
| --- | --- | --- | --- | --- |
| Double Attack | TF_DOUBLE | 10 | 無 |  |
| Improve Dodge | TF_MISS | 10 | 無 |  |
| Steal | TF_STEAL | 10 | 無 |  |
| Hiding | TF_HIDING | 10 | Steal Lv5 |  |
| Envenom | TF_POISON | 10 | 無 |  |
| Detoxify | TF_DETOXIFY | 1 | Envenom Lv3 |  |
| Sand Attack | TF_SPRINKLESAND | 1 | 無 | 是 |
| Back Slide | TF_BACKSLIDING | 1 | 無 | 是 |
| Find Stone | TF_PICKSTONE | 1 | 無 | 是 |
| Stone Fling | TF_THROWSTONE | 1 | 無 | 是 |

各職業一般技能的點數總和（不含任務技能；由上表加總，推論性計算）與 Job 50 可得的 49 點相比：

| 職業 | 一般技能點數合計 | 比 49 點多出 | 備註 |
| --- | --- | --- | --- |
| Swordman | 70 | 21 | |
| Mage | 121 | 72 | iRO Wiki: Mage 頁寫總點數 132，與 db 加總不同，原因未查 |
| Archer | 50 | 1 | 幾乎可以全學 |
| Acolyte | 90 | 41 | iRO Wiki: Acolyte 頁寫 81，與 db 加總不同，原因未查 |
| Merchant | 61 | 12 | db 的 Merchant 樹含 ALL_BUYING_STORE 與 MC_CARTDECORATE，都被標為任務技能，是否為傳統版官方內容未驗證 |
| Thief | 51 | 2 | 幾乎可以全學 |

意思是：Swordman、Mage、Acolyte 的技能點不夠全學，必須取捨；Archer 與 Thief 49 點接近全學。這是從 db 數字推出的結論。

### 3.3 一轉到二轉的 Job 門檻

二轉職業的 NPC 會檢查 Job 級，例如 [npc/jobs/2-1/knight.txt](https://github.com/rathena/rathena/blob/master/npc/jobs/2-1/knight.txt) 在 Job 低於 40 時拒絕轉職（原始碼，該檔屬不分版本的共用 npc，與 pre-re 目錄無關）。iRO Wiki 寫「Job 40 起可轉二轉，Job 50 可免去部分二轉任務的步驟並得額外獎勵」（[Skill Points](https://irowiki.org/classic/Skill_Points)）。二轉不在本 ticket 範圍，只記錄這個門檻是 Job 40，因為它決定一轉要練多久（Job 40 累計 755,215 EXP，見 1.2）。

### 3.4 初心者技能的去向

- Basic Skill 在轉職後保留，程式也在 `pc_calc_skilltree_normalize_job_sub` 檢查：沒有先用掉 9 點初心者技能點的角色會被當成初心者（[pc.cpp](https://github.com/rathena/rathena/blob/master/src/map/pc.cpp)）。
- Play Dead 不被一轉技能樹繼承（skill_tree.yml 標 `Exclude: true`）；Acolyte 的轉職腳本另外直接呼叫 `skill "NV_TRICKDEAD",0,SKILL_PERM` 清掉它（[acolyte.txt](https://github.com/rathena/rathena/blob/master/npc/pre-re/jobs/1-1/acolyte.txt)）。其餘一轉職業的同類呼叫只出現在高階初心者轉職的分支，不在一般轉職路徑。
- First Aid 留在一轉技能樹內（它繼承自初心者樹，沒有被排除）。

---

## 4. 轉職時保留與重置

來源：[pc.cpp](https://github.com/rathena/rathena/blob/master/src/map/pc.cpp) 的 `pc_jobchange`（原始碼）、[status.cpp](https://github.com/rathena/rathena/blob/master/src/map/status.cpp)、各職業轉職腳本。

| 項目 | 轉職後 | 依據 |
| --- | --- | --- |
| Base Level 與 Base EXP | 保留（只有在超過新職業的 Base 上限時才會被截斷並重置能力點，一轉職業的上限也是 99，所以不會發生） | `pc_jobchange` 只在 `base_level > pc_maxbaselv` 時才改動 |
| Job Level 與 Job EXP | 重設為 Job 1、EXP 0 | `pc_jobchange` 內 `job_level=1; job_exp=0` |
| 已用與未用的技能點 | 保留，函式沒有任何重置技能或技能點的動作，只重新計算可用技能（`pc_calc_skilltree`） | `pc_jobchange` 全函式 |
| 能力點與已分配的能力值 | 保留 | 同上 |
| Job 加成（職業級給的能力值） | 轉為新職業的加成表，從 Job 1 開始（推論：status.cpp 以「目前職業的 Job 表、目前 Job 級」查加成，所以初心者的加成消失、一轉的加成從頭累積） | status.cpp 中 `job_bonus[sd->status.job_level-1]` |
| Play Dead | 不被一轉技能樹繼承（Acolyte 腳本另外明確清除） | skill_tree.yml、acolyte.txt |
| HP、SP、負重、攻速的基礎表 | 改用新職業的表（見第 5 節） | job_basepoints.yml、job_stats.yml、job_aspd.yml |
| 死亡懲罰 | 初心者無，轉職後有 | pc.cpp 死亡處理段 |

---

## 5. 能力值與一轉職業的定位差異

### 5.1 能力點

來源：[db/pre-re/statpoint.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/statpoint.yml)、[pc.cpp](https://github.com/rathena/rathena/blob/master/src/map/pc.cpp)（原始碼）。

| 項目 | 數字 |
| --- | --- |
| 初始能力點 | Base Lv 1 時共 48 點 |
| 每升一級獲得 | 從 Lv `L` 升到 `L+1` 得 `floor(L / 5) + 3` 點（Lv 1 到 4 各 3 點、Lv 5 到 9 各 4 點、Lv 10 到 14 各 5 點、Lv 49 為 12 點、Lv 98 為 22 點）。公式是我由 db 的累計值反推並核對過 Lv 1、4、5、9、10、14、15、19、20、29、30、49、50、98 各點，屬推論性整理 |
| 累計 | Lv 10 為 80、Lv 20 為 135、Lv 30 為 210、Lv 50 為 420、Lv 99 為 1,273 |
| 提升一點能力的花費 | 目前值為 `n` 時，升到 `n+1` 花 `1 + (n + 9) / 10`（整數除法）點：1 到 10 級各 2 點，11 到 20 各 3 點，以此類推 |
| 單項上限 | 預設 99（`max_parameter`，見 [battle.cpp](https://github.com/rathena/rathena/blob/master/src/map/battle.cpp)） |

### 5.2 各職業的基礎表

HP 與 SP 為 [db/pre-re/job_basepoints.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_basepoints.yml) 的基礎值（未乘 VIT 或 INT 加成）。iRO Wiki: Max HP 給出實際最大 HP 為 `floor(基礎 HP × (1 + VIT × 0.01))`，基礎 HP 是查表而非即時計算（[Max HP](https://irowiki.org/classic/Max_HP)）。Novice 的 HP 欄在 Lv 1、10、20、30、40、50 六個等級點與 iRO Wiki 的 Novice HP 表相同（iRO 為 40 起每級 +5），一轉職業的 HP 欄沒有與 iRO Wiki 比對。

| 職業 | 基礎 HP（Base Lv 1/10/20/30/40/50） | 基礎 SP（同左） |
| --- | --- | --- |
| Novice | 40 / 85 / 135 / 185 / 235 / 285 | 11 / 20 / 30 / 40 / 50 / 60 |
| Swordman | 40 / 123 / 282 / 511 / 810 / 1179 | 12 / 30 / 50 / 70 / 90 / 110 |
| Mage | 40 / 102 / 199 / 326 / 483 / 670 | 16 / 70 / 130 / 190 / 250 / 310 |
| Archer | 40 / 114 / 244 / 424 / 654 / 934 | 12 / 30 / 50 / 70 / 90 / 110 |
| Acolyte | 40 / 107 / 219 / 371 / 563 / 795 | 15 / 60 / 110 / 160 / 210 / 260 |
| Merchant | 40 / 107 / 219 / 371 / 563 / 795 | 13 / 40 / 70 / 100 / 130 / 160 |
| Thief | 40 / 114 / 244 / 424 / 654 / 934 | 12 / 30 / 50 / 70 / 90 / 110 |

### 5.3 一轉職業比較

來源：[db/pre-re/job_stats.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_stats.yml)（`MaxWeight`、`HpFactor`、`SpIncrease`、能力值加成）、[db/pre-re/job_aspd.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_aspd.yml)（`BaseASPD`）。Job 加成合計為 Job 50 時的累計，rAthena 加總結果與 iRO Wiki 各職業頁上方的 Job Bonuses 表一致。BaseASPD 數字越小攻擊動作越短、越快（推論：欄位為攻擊動作長度，單位本次未驗證）。

| 職業 | Job 50 加成合計 | 負重基礎值 | 主要武器的 BaseASPD | 技能點合計（一般） |
| --- | --- | --- | --- | --- |
| Novice（Job 10） | +1 各項（與 iRO Wiki 不一致，見 2.1） | 20,000（預設） | 拳 500、短劍 650、單手劍 700 | 9（Basic Skill） |
| Swordman | STR +7、AGI +2、VIT +4、INT 0、DEX +3、LUK +2 | 28,000 | 拳 400、單手劍 550、雙手劍 600 | 70 |
| Mage | STR 0、AGI +4、VIT 0、INT +8、DEX +3、LUK +3 | 22,000 | 拳 500、短劍 600、杖 700 | 121 |
| Archer | STR +3、AGI +3、VIT +1、INT +2、DEX +7、LUK +2 | 26,000 | 拳 400、短劍 600、弓 700 | 50 |
| Acolyte | STR +3、AGI +2、VIT +3、INT +3、DEX +3、LUK +4 | 24,000 | 拳 400、釘錘 600、杖 600 | 90 |
| Merchant | STR +5、AGI +1、VIT +4、INT +1、DEX +5、LUK +2 | 28,000 | 拳 400、短劍 600、單手劍 700、釘錘 700 | 61 |
| Thief | STR +4、AGI +4、VIT +2、INT +1、DEX +4、LUK +3 | 24,000 | 拳 400、短劍 500、單手劍 650、弓 800 | 51 |

`HpFactor` 與 `SpIncrease`：db 檔頭說明這兩欄只在關閉 `HP_SP_TABLES` 巨集時使用，本次未驗證 pre-re 是否啟用該巨集，所以只當作各職業 HP／SP 成長的相對比較，不拿來算實際值：Swordman 70／200、Mage 30／600、Archer 50／200、Acolyte 40／500、Merchant 40／300、Thief 50／200。

### 5.4 職業定位（推論）

下面是我從技能樹內容歸納的定位，不是來源直接寫的，來源只提供技能與數字。

| 定位 | 職業 | 依據（skill_tree.yml 的技能） |
| --- | --- | --- |
| 近戰 | Swordman | Bash、Magnum Break、Provoke、Endure、Increase HP Recovery；HP 基礎表最高（Lv 50 為 1,179） |
| 遠程物理 | Archer | Double Strafe、Arrow Shower、Owl's Eye、Vulture's Eye、Attention Concentrate；弓需要箭矢 |
| 法術 | Mage | Napalm Beat、Soul Strike、Cold Bolt、Fire Bolt、Lightning Bolt、Fire Ball、Fire Wall、Frost Diver、Stone Curse、Thunderstorm、Safety Wall；SP 基礎表最高（Lv 50 為 310）、HP 基礎表最低（Lv 50 為 670）、負重最低 |
| 補助 | Acolyte | Heal、Blessing、Increase AGI、Decrease AGI、Angelus、Cure、Ruwach、Teleport、Warp Portal、Pneuma；主動攻擊技能只有 Holy Light（任務技能），其餘為 Demon Bane、Divine Protection 等被動 |
| 商人 | Merchant | Mammonite、Discount、Overcharge、Pushcart、Vending、Enlarge Weight Limit、Item Appraisal；以經濟與負重為主，主動攻擊技能只有 Mammonite |
| 盜賊 | Thief | Double Attack、Improve Dodge、Steal、Hiding、Envenom、Detoxify、Sand Attack、Back Slide、Throw Stone；短劍 BaseASPD 500 |

---

## 6. 實際練到轉職與 Job 50 的時間

結論：本次沒有取得「一般玩家實際各花多少小時」的高可信度一手來源。iRO Wiki Classic 的 Leveling_Guide、Job_Change 等頁回 404；Leveling Spots 頁是玩家經驗整理，歸類為二手，未採用。本次只查 rAthena 與 iRO Wiki Classic，沒有查官方公告或訪談。下面只給能由原始碼數字推出的擊殺數，時間轉換需要自己代入每小時擊殺數（我沒有來源，所以不給時數）。

來源：job_exp.yml 的累計值除以 [db/pre-re/mob_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/mob_db.yml) 單隻怪給的 EXP，無條件進位（推論性計算；假設只打單一種怪、沒有組隊、沒有經驗加成、沒有任務經驗）。

| 怪（等級，Base／Job EXP） | Novice Job 10（1,151 Job EXP） | Base Lv 10（881） | Base Lv 30（40,848） | Base Lv 50（784,124） | 一轉 Job 40（755,215 Job EXP） | 一轉 Job 50（3,753,621 Job EXP） |
| --- | --- | --- | --- | --- | --- | --- |
| Poring（Lv 1，2／1） | 1,151 | 441 | 20,424 | 392,062 | 755,215 | 3,753,621 |
| Lunatic（Lv 3，6／2） | 576 | 147 | 6,808 | 130,688 | 377,608 | 1,876,811 |
| Hornet（Lv 8，19／15） | 77 | 47 | 2,150 | 41,270 | 50,348 | 250,242 |
| Rocker（Lv 9，20／16） | 72 | 45 | 2,043 | 39,207 | 47,201 | 234,602 |
| Spore（Lv 16，66／108） | 11 | 14 | 619 | 11,881 | 6,993 | 34,756 |
| Poporing（Lv 14，81／44） | 27 | 11 | 505 | 9,681 | 17,164 | 85,310 |
| Smokie（Lv 18，134／86） | 14 | 7 | 305 | 5,852 | 8,782 | 43,647 |
| Wolf（Lv 25，329／199） | 6 | 3 | 125 | 2,384 | 3,796 | 18,863 |

可以直接讀到的事實：

- 單看經驗，轉職很快：Job 10 只要 1,151 Job EXP，用 Hornet 或 Rocker 打 70 多隻，用 Spore 打 11 隻。
- 轉職的瓶頸較可能在轉職任務而不在經驗：Job 10 加 Basic Skill 9 級就符合經驗與技能條件，任務要找材料或過關。（推論）
- Base 與 Job 兩條線的進度不同步：同一隻 Wolf 讓 Base 50 需 2,384 隻、讓一轉 Job 50 需 18,863 隻，Job 50 約是 Base 50 的 8 倍擊殺量。
- 單用新手怪練高等級不實際（例如單靠 Poring 到 Base 30 需 20,424 隻），這是 RO 逼玩家逐步換怪的來源。（推論）

---

## 7. 本專案目前數值（對照用，非來源）

來源：[balance-log.md](../balance-log.md) 與 [character.ts](../../src/domain/character.ts)（本 repo，origin/main）。

| 項目 | 本作目前 | RO 對應（見前文） |
| --- | --- | --- |
| Base 門檻 | 當前等級 × 30，上限 15 | 9、16、25、36、77…，上限 99（1.1） |
| Job 門檻 | 當前職等 × 20，上限 5 | 初心者 10、18、28、40、91…，上限 10（1.2） |
| 草鼠給的經驗 | Base 5、Job 2 | Poring 2／1（1.2、6） |
| 升級回饋 | 每升一 Base 級，生命上限 +8、攻擊 +1 | 能力點加查表 HP（5.1、5.2） |

---

## 8. 對本作的影響（推論）

以下全是推論與決策點，不是定案。每項都留給後續 grilling 處理。

1. **要不要有 Job 這條獨立曲線。** RO 的 Base 與 Job 是兩條獨立曲線：Base 給能力點與 HP／SP，Job 給技能點與轉職資格，兩者的升速差約一個數量級（第 6 節）。本作目前也有 Base 與 Job 兩條，上限 15 與 5。決策點：Job 是否維持獨立，還是併入 Base。
2. **曲線形狀。** RO 前 4 級是 9、16、25、36，之後有 Lv 5 的台階；本作是線性（等級 × 30）。決策點：是否模仿「前幾級極快、之後逐步變慢加台階」，還是保持線性。
3. **轉職資格的組成。** RO 的條件是「Job 10（技能點全用在 Basic Skill 上）加一個職業任務」；Base 無要求。決策點：本作是否需要「先用技能點解鎖基本能力」這種門檻，轉職任務要不要有，以及要不要綁 Base 級。
4. **技能點與技能樹的取捨。** Swordman 一般技能 70 點、Mage 121 點、Acolyte 90 點，都超過 Job 50 可得的 49 點，玩家必須取捨；Archer 50 點、Thief 51 點幾乎可以全學。決策點：本作的技能點總量是否刻意小於可學總量。
5. **前置鏈的長度。** 六個一轉職業最長的前置鏈是 Acolyte 的 Warp Portal（Ruwach → Teleport → Warp Portal → Pneuma）與 Mage 的 Safety Wall（Napalm Beat 7 級與 Soul Strike 5 級，而 Soul Strike 又要 Napalm Beat 4 級）。決策點：本作前置條件深度。
6. **轉職時保留什麼。** RO 保留 Base 級、能力點、技能，只重設 Job 級，並換掉 Job 加成表與 HP／SP 查表。決策點：本作轉職是否重置 Job、是否保留裝備限制、是否允許再轉。
7. **一轉職業的數量與定位。** RO 一轉有六個；六個職業的基礎 HP 表在 Lv 50 差到 1,179 對 670（Swordman 對 Mage）、SP 差到 110 對 310。決策點：本作要幾個職業、定位怎麼分（近戰、遠程、法術、補助、商人、盜賊是 RO 的分法）。
8. **時間壓縮倍率。** 因為沒有一手時間來源（第 6 節），只能由擊殺數反推。決策點：本作以「一場遊玩幾分鐘」為單位，如何把 RO 的擊殺數量級（例如 Job 10 約 70 到 1,151 隻、一轉 Job 40 約 3,796 到 755,215 隻）壓成可接受的遊玩時間，需要使用者定壓縮倍率，並要補上實測或使用者自己的遊玩時間資料。
9. **與既有 GLOSSARY 的關係。** GLOSSARY 的「首達」已有首升級（第一次升 Base 級）；若加入職業，需要新增「職業」「轉職」「技能點」等詞，並決定「Job」是否沿用英文。這一項屬領域語言決策，需 domain-modeling。

---

## 9. 未驗證與來源缺口

| 項目 | 狀況 |
| --- | --- |
| 台灣官方的成長與職業機制 | 本次沒有查到可引用的機制頁，台版是否與 rAthena／iRO 數字一致未驗證 |
| 一般玩家從新手到轉職、一轉 Job 50 的實際時間 | 沒有高可信度一手來源，只提供擊殺數（第 6 節） |
| Novice 的 Job 加成 | rAthena 有（共 +6），iRO Wiki 寫 +0，兩源不一致 |
| Mage、Acolyte 的技能點合計 | rAthena 加總（121、90）與 iRO Wiki 頁面數字（132、81）不同，原因未查 |
| Merchant 的 ALL_BUYING_STORE、MC_CARTDECORATE | db 的 pre-re 技能樹仍列出，是否為傳統版官方內容未驗證 |
| 各職業 HP 表是否與官方逐級相符 | 只有 Novice 與 iRO Wiki 逐級比對過，一轉職業沒有比對 |
| 轉職任務耗材與數量的細節 | 腳本有實作，本次未逐項核對 |
| BaseASPD 的單位與換算 | 本次只取欄位比較快慢，未追公式 |
| iRO Wiki 頁面日期 | 多在 2008–2010 年；Novice 的訓練場與任務技能學習在 iRO 上有修改過 |
| Renewal 差異 | 本文沒有比較 |
| 補生、怪物 AI 與戰鬥節奏 | 不在本 ticket 範圍，見 [ro-hunting-style.md](./ro-hunting-style.md) |
