# 傳統 RO（Pre-renewal）六維素質與戰鬥數值換算：機制拆解

目的：弄清楚傳統 RO 的六維素質（STR／AGI／VIT／INT／DEX／LUK）如何換算成 HP、SP、ATK、MATK、DEF、MDEF、HIT、FLEE、完全迴避、爆擊與 ASPD，以及素質點的取得與成本、職業素質加成、屬性相剋、體型修正和「被多隻怪圍攻時閃避下降」的規則，供調整本專案數值時對照。本文只寫事實與數字，不做設計決定；名詞沿用 [GLOSSARY.md](../../GLOSSARY.md)（怪物、被動怪、補生…），與 [ro-hunting-style.md](ro-hunting-style.md) 的 3.2 節互相呼應（該節只列了圍攻懲罰的設定值，本文補上完整公式）。

## 來源與可信度

| 標記     | 意思                                                                                                                  |
| -------- | --------------------------------------------------------------------------------------------------------------------- |
| 原始碼   | rAthena 的原始碼或 db／conf 檔，是模擬器對官方行為的重現，不等於官方本身                                              |
| iRO Wiki | [iRO Wiki Classic](https://irowiki.org/classic/Main_Page)，玩家整理的官方行為，頁面日期多在 2008–2012，本次用來交叉驗證 |
| 推論     | 我根據來源做的判斷或用公式代入的算例，不是來源寫的事實                                                                |
| 未驗證   | 本次沒有取得一手來源，或只讀到片段而無法確認                                                                          |

重要限制：

- 以下 rAthena 連結皆指向 master 分支，擷取日期 2026-12-03。原始碼同一個檔案內有 Renewal 與 Pre-renewal 兩套公式，本文只取 Pre-renewal 的分支（`#ifndef RENEWAL`／`#else` 區塊）；`db/pre-re/` 與 `db/re/` 是各自獨立的檔案。
- 表格資料多為「共用檔 + pre-re 覆寫」兩層（見 3.4 的體型修正）。共用檔 [db/job_stats.yml](https://github.com/rathena/rathena/blob/master/db/job_stats.yml) 的 `Footer.Imports` 會依序載入 `db/pre-re/job_stats.yml`、`job_aspd.yml`、`job_exp.yml`、`job_basepoints.yml`。
- 台灣官方（Gravity／樂意／RO 官網）公告本次沒有查到可引用的機制頁，台版是否與下列數字一致為「未驗證」。

本次實際讀過的原始碼與資料檔（皆為 master，2026-12-03 擷取）：[src/map/status.cpp](https://github.com/rathena/rathena/blob/master/src/map/status.cpp)、[src/map/battle.cpp](https://github.com/rathena/rathena/blob/master/src/map/battle.cpp)、[src/map/pc.cpp](https://github.com/rathena/rathena/blob/master/src/map/pc.cpp)、[src/map/unit.cpp](https://github.com/rathena/rathena/blob/master/src/map/unit.cpp)、[src/map/clif.cpp](https://github.com/rathena/rathena/blob/master/src/map/clif.cpp)（只查 ASPD 顯示）、[src/config/core.hpp](https://github.com/rathena/rathena/blob/master/src/config/core.hpp)、[src/config/renewal.hpp](https://github.com/rathena/rathena/blob/master/src/config/renewal.hpp)、[db/pre-re/job_stats.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_stats.yml)、[db/pre-re/job_aspd.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_aspd.yml)、[db/pre-re/job_basepoints.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_basepoints.yml)、[db/pre-re/job_exp.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_exp.yml)、[db/pre-re/statpoint.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/statpoint.yml)、[db/pre-re/attr_fix.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/attr_fix.yml)、[db/size_fix.yml](https://github.com/rathena/rathena/blob/master/db/size_fix.yml)、[db/pre-re/size_fix.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/size_fix.yml)、[db/pre-re/mob_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/mob_db.yml)、[conf/battle/battle.conf](https://github.com/rathena/rathena/blob/master/conf/battle/battle.conf)、[conf/battle/player.conf](https://github.com/rathena/rathena/blob/master/conf/battle/player.conf)、[conf/char_athena.conf](https://github.com/rathena/rathena/blob/master/conf/char_athena.conf)、[conf/inter_athena.conf](https://github.com/rathena/rathena/blob/master/conf/inter_athena.conf)。iRO Wiki Classic 讀了 Stats、ASPD、DEF、Size 四頁。

---

## 1. 素質點：取得、成本與上限

### 1.1 取得

| 項目 | 數字 | 來源 |
| --- | --- | --- |
| 新角色起始素質點 | 48 點，六維初始值皆為 1 | [conf/inter_athena.conf](https://github.com/rathena/rathena/blob/master/conf/inter_athena.conf) 的 `start_status_points: 48`；[db/pre-re/statpoint.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/statpoint.yml) 的 Level 1 累計 48；iRO Wiki Classic: [Stats](https://irowiki.org/classic/Stats)（原始碼、iRO Wiki 一致）。六維初始值為 1 取自 iRO Wiki；程式端的角色建立值本次未追到（未驗證） |
| 升級給點 | 從等級 x 升到 x+1 給 floor(x / 5) + 3 點 | [db/pre-re/statpoint.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/statpoint.yml)（累計表，每級給點為相鄰差值，由 `pc_checkbaselevelup` 呼叫 `pc_gets_status_point` 發放，見 [src/map/pc.cpp](https://github.com/rathena/rathena/blob/master/src/map/pc.cpp)）；iRO Wiki: Stats 寫「ROUNDDOWN(x/5)+3」。兩者一致 |
| 累計點數 | Lv1：48；Lv10：80；Lv50：420；Lv99：1273（含起始 48，即 1→99 升級共 1225） | statpoint.yml 逐項讀取；iRO Wiki: Stats 寫「1→99 共 1225，加起始 48 為 1273」 |
| 轉生後 | 轉生（transcendent）新手 Lv1 有 100 點，非轉生 48 點 | iRO Wiki: Stats；程式端 `transcendent_status_points` 的預設值本次未查（未驗證）。本作無轉生，僅作參考 |

各級距的升級給點（原始碼表，由累計差值算出）：

| 升級前等級 | 1–4 | 5–9 | 10–14 | 15–19 | 20–24 | 25–29 | 30–34 | 35–39 | 40–44 | 45–49 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 每級給點 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |

| 升級前等級 | 50–54 | 55–59 | 60–64 | 65–69 | 70–74 | 75–79 | 80–84 | 85–89 | 90–94 | 95–98 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 每級給點 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 |

（表中最後一列 95–98 是為了對應 Base 等級上限 99：pre-re 一般職業 `MaxBaseLevel: 99`，見 [db/pre-re/job_exp.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_exp.yml)；statpoint.yml 本身一路列到 Lv275。）

### 1.2 加點成本

| 項目 | 數字 | 來源 |
| --- | --- | --- |
| 單點成本公式 | 把某素質從 x 加到 x+1 花 `1 + (x + 9) / 10` 點（整數除法）。即 x = 1–10 花 2、11–20 花 3、…、91–98 花 11 | [src/map/pc.cpp](https://github.com/rathena/rathena/blob/master/src/map/pc.cpp) 的 `PC_STATUS_POINT_COST`（pre-re 分支，未定義 `RENEWAL_STAT` 時採用；[src/config/renewal.hpp](https://github.com/rathena/rathena/blob/master/src/config/renewal.hpp) 顯示 `RENEWAL_STAT` 只在 `RENEWAL` 下才定義）；iRO Wiki: Stats 寫「[(x-1)/10]+2」，兩式結果相同 |
| 1 加到 99 的總成本 | 628 點 | 我用上式逐點加總（推論性計算）；iRO Wiki: Stats 也寫 628 |
| 已達上限時 | 再加不扣點、成本顯示 0 | `pc_need_status_point` 內 `low >= max && val > 0 return 0` |

單點成本與累計成本對照（推論性計算，由上式得出）：

| 素質值（加到） | 11 | 21 | 31 | 41 | 51 | 61 | 71 | 81 | 91 | 99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 從 1 起累計點數 | 20 | 50 | 90 | 140 | 200 | 270 | 350 | 440 | 540 | 628 |

### 1.3 素質上限

| 項目 | 數字 | 來源 |
| --- | --- | --- |
| 一般職業（含新手、非轉生、非 Baby）單項素質上限 | 99 | [conf/battle/player.conf](https://github.com/rathena/rathena/blob/master/conf/battle/player.conf) `max_parameter: 99` |
| Baby 職業 | 80 | 同上 `max_baby_parameter: 80` |
| 第三職業 | 130 | 同上 `max_third_parameter: 130`（本作用不到） |
| 職業個別上限 | pre-re 的 job_stats.yml 沒有 `MaxStats` 條目，全部走上列預設 | 檢索 [db/pre-re/job_stats.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_stats.yml) 全檔（無符合項目） |
| 裝備與卡片加成 | 可以超過 99；上限只限制「加點」 | iRO Wiki: Stats 寫「With bonuses, the effective value can pass 100」；程式端 `status_calc_pc_sub` 把基礎值、加點值與裝備值相加後才限制在 uint16 |

---

## 2. 職業素質加成與職業係數

### 2.1 Job Level 獎勵素質（job bonus）

pre-re 每個職業在特定 Job Level 會自動多給 +1 的某項素質，累計生效（程式把每級獎勵累加成「到該 Job Level 的總和」，再於 `status_calc_pc_sub` 以 `job_bonus[job_level-1]` 加進基礎素質）。資料在 [db/pre-re/job_stats.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_stats.yml) 的 `BonusStats`，下表是我把各職業全部條目加總的結果（推論性計算）：

| 職業 | 最大 Job Level | STR | AGI | VIT | INT | DEX | LUK |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Novice 初學者 | 10 | +1 | +1 | +1 | +1 | +1 | +1 |
| Swordman 劍士 | 50 | +7 | +2 | +4 | 0 | +3 | +2 |
| Mage 法師 | 50 | 0 | +4 | 0 | +8 | +3 | +3 |
| Archer 弓箭手 | 50 | +3 | +3 | +1 | +2 | +7 | +2 |
| Acolyte 服事 | 50 | +3 | +2 | +3 | +3 | +3 | +4 |
| Merchant 商人 | 50 | +5 | +1 | +4 | +1 | +5 | +2 |
| Thief 盜賊 | 50 | +4 | +4 | +2 | +1 | +4 | +3 |

最大 Job Level 取自 [db/pre-re/job_exp.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_exp.yml) 的 `MaxJobLevel`（Novice 10、Swordman 50；其餘第一轉職業我只確認了 Swordman 與 Novice 兩筆，其他為「依 BonusStats 最高等級 50 推斷」，未逐項核對）。Novice 的獎勵在 Job Level 2、3、5、6、8、9 各 +1（Luk、Dex、Agi、Vit、Str、Int）。此外 Super Novice 且 Job Level ≥ 70 且未死亡過時全素質 +10（`status_calc_pc_sub`），本作不需要。

### 2.2 HP／SP 職業係數

pre-re 預設啟用 HP／SP 表格（[src/config/core.hpp](https://github.com/rathena/rathena/blob/master/src/config/core.hpp) 的 `#define HP_SP_TABLES`，註解寫「Comment to disable the job base HP/SP/AP table (job_basepoints.yml)」）。實際的每級基礎 HP／SP 來自 [db/pre-re/job_basepoints.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_basepoints.yml) 的 `BaseHp`／`BaseSp` 表，表中為 0 的格子才用下面的公式補（[src/map/pc.cpp](https://github.com/rathena/rathena/blob/master/src/map/pc.cpp) 的 `JobDatabase::calc_basehp`／`calc_basesp` 與 `loadingFinished`）：

- 基礎 HP = 35 + floor(Lv × HpIncrease / 100) + Σ（i = 2…Lv）floor(HpFactor × i / 100 + 0.5)
- 基礎 SP = 10 + floor(Lv × SpIncrease / 100) + Σ（i = 2…Lv）floor(SpFactor × i / 100 + 0.5)
- 預設值（[db/pre-re/job_stats.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_stats.yml) 的欄位說明與 `parseBodyNode`）：HpFactor 0、HpIncrease 500、SpFactor 0、SpIncrease 100。pre-re 檔案內所有職業都沒寫 SpFactor。

我用這個公式與表格逐點比對了 Novice、Swordman、Mage、Archer 四個職業在 Lv1、10、50、99 的值：Novice、Mage、Archer 完全相同，Swordman 在 Lv50 差 1（表 1179、公式 1178）、Lv99 差 2（表 3999、公式 3997）。結論是公式可以當近似，但數字以表為準（推論性比對）。

第一轉職業的係數（[db/pre-re/job_stats.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_stats.yml)）：

| 職業 | HpFactor | HpIncrease | SpIncrease | MaxWeight |
| --- | ---: | ---: | ---: | ---: |
| Novice | 0（預設） | 500（預設） | 100（預設） | 20000（預設） |
| Swordman | 70 | 500 | 200 | 28000 |
| Mage | 30 | 500 | 600 | 22000 |
| Archer | 50 | 500 | 200 | 26000 |
| Acolyte | 40 | 500 | 500 | 24000 |
| Merchant | 40 | 500 | 300 | 28000 |
| Thief | 50 | 500 | 200 | 24000 |

各職業在指定 Base 等級的基礎 HP／SP（從 job_basepoints.yml 表格直接讀出，尚未乘 VIT／INT 倍率）：

| 職業 | 基礎 HP：Lv1 / 10 / 30 / 50 / 70 / 99 | 基礎 SP：Lv1 / 10 / 30 / 50 / 70 / 99 |
| --- | --- | --- |
| Novice | 40 / 85 / 185 / 285 / 385 / 530 | 11 / 20 / 40 / 60 / 80 / 109 |
| Swordman | 40 / 123 / 511 / 1179 / 2127 / 3999 | 12 / 30 / 70 / 110 / 150 / 208 |
| Mage | 40 / 102 / 326 / 670 / 1134 / 2020 | 16 / 70 / 190 / 310 / 430 / 604 |
| Archer | 40 / 114 / 424 / 934 / 1644 / 3029 | 12 / 30 / 70 / 110 / 150 / 208 |
| Acolyte | 40 / 107 / 371 / 795 / 1379 / 2510 | 15 / 60 / 160 / 260 / 360 / 505 |
| Merchant | 40 / 107 / 371 / 795 / 1379 / 2510 | 13 / 40 / 100 / 160 / 220 / 307 |
| Thief | 40 / 114 / 424 / 934 / 1644 / 3029 | 12 / 30 / 70 / 110 / 150 / 208 |

---

## 3. 衍生數值公式（Pre-renewal）

符號：Lv＝Base 等級；STR 等＝總素質（基礎 + 加點 + 職業獎勵 + 裝備卡片）。「裝備」類加成（武器 ATK、防具 DEF、卡片、技能 Buff）未列入，只寫由素質與等級決定的部分。除非特別標註，公式出自 [src/map/status.cpp](https://github.com/rathena/rathena/blob/master/src/map/status.cpp) 的 `status_calc_misc`、`status_base_atk`、`status_base_matk_min`／`_max`、`status_calc_maxhp_pc`／`_maxsp_pc`、`status_base_amotion_pc`，以及 [src/map/battle.cpp](https://github.com/rathena/rathena/blob/master/src/map/battle.cpp)。

### 3.1 一覽

| 數值 | 玩家（pre-re） | 怪物（pre-re） | 來源／備註 |
| --- | --- | --- | --- |
| MaxHP | floor(基礎HP[Lv] × (1 + VIT × 0.01))，再加裝備％ | 直接取 mob_db 的 Hp | `status_calc_maxhp_pc`；iRO Wiki: Stats 寫「VIT +1% Max HP」。轉生職業另 ×1.25（本作略） |
| MaxSP | floor(基礎SP[Lv] × (1 + INT × 0.01)) | 本次未查（未驗證） | `status_calc_maxsp_pc` |
| 基礎 ATK（batk，「素質攻擊」） | STR + (STR / 10)² + DEX / 5 + LUK / 5，全為整數除法 | 無（不套用） | `status_base_atk` 的 `#else` 分支；iRO Wiki: STR 條寫「STR + [STR/10]²」。弓、樂器、鞭、槍類武器把 STR 與 DEX 對調 |
| 誰有 batk | 玩家與生命體（0x9） | 怪物沒有 | [conf/battle/battle.conf](https://github.com/rathena/rathena/blob/master/conf/battle/battle.conf) `enable_baseatk: 0x9`；`BL_PC=0x01`、`BL_HOM=0x08`（[src/map/map.hpp](https://github.com/rathena/rathena/blob/master/src/map/map.hpp)）。怪物攻擊來自 mob_db 的 Attack／Attack2 |
| MATK | 最小 INT + (INT / 7)²；最大 INT + (INT / 5)²（整數除法） | pre-re 同上 | `status_base_matk_min／max` 的 `#ifndef RENEWAL` 分支；iRO Wiki: Stats 同式 |
| HIT | Lv + DEX | Lv + DEX | `status_calc_misc` 的非 Renewal 分支（無 +175、無 LUK）；iRO Wiki: Stats 寫「DEX + 其他加成 + base LV」 |
| FLEE | Lv + AGI | Lv + AGI | 同上。iRO Wiki: Stats 的 FLEE 條寫「AGI + 加成 + base LV」 |
| 硬 DEF（def） | 只來自裝備、卡片、技能；素質不影響 | mob_db 的 Defense | `status_calc_misc` 的非 Renewal 分支沒有給 def；iRO Wiki: DEF 寫「Base value of 0」 |
| 軟 DEF（def2） | VIT | VIT | `status_calc_misc` 的 `def2 += vit`；實際扣減公式見 3.3 |
| 硬 MDEF（mdef） | 只來自裝備與技能 | mob_db 的 MagicDefense | 同 DEF |
| 軟 MDEF（mdef2） | INT + VIT / 2 | INT + VIT / 2 | `status_calc_misc` 的 `mdef2 += int + vit/2`；iRO Wiki: Stats 寫「INT-based MDEF +1」「每 2 VIT 軟 MDEF +1（?）」，與原始碼一致 |
| 爆擊率（cri，單位 0.1%） | 10 + LUK × 10 / 3 | 無（預設設定下怪物沒有爆擊） | `status_calc_misc`；[conf/battle/battle.conf](https://github.com/rathena/rathena/blob/master/conf/battle/battle.conf) `enable_critical: 17`（0x01 玩家 + 0x10 傭兵，不含怪物 0x02）。iRO Wiki: Stats 寫「LUK 每點 +0.3% 爆擊」 |
| 完全迴避（flee2，單位 0.1%） | 10 + LUK | 無 | `status_calc_misc`；`enable_perfect_flee: 1`（只有玩家）。iRO Wiki: Stats 寫「LUK 每點 Perfect dodge +0.1%」 |
| ASPD | 見 3.5 | mob_db 的 AttackDelay／AttackMotion | — |

換算率小結（推論性整理）：

- VIT：1 點 = MaxHP +1%、軟 DEF +1、軟 MDEF +0.5。
- INT：1 點 = MaxSP +1%、MATK +1（再加二次項）、軟 MDEF +1。
- STR：1 點 = batk +1，每滿 10 點額外二次項；DEX 與 LUK 每 5 點各 +1 batk。
- DEX：1 點 = HIT +1、ASPD 微量（見 3.5）、武器 ATK 下限提高（見 3.2）。
- AGI：1 點 = FLEE +1、ASPD（見 3.5）。受擊硬直 `dmotion` = 800 − AGI × 4，限制在 400–800（`status_calc_pc_sub`）。
- LUK：1 點 = 爆擊 +0.33%、完全迴避 +0.1%、batk 每 5 點 +1。

### 3.2 物理傷害的組成（普通攻擊）

出自 [src/map/battle.cpp](https://github.com/rathena/rathena/blob/master/src/map/battle.cpp) 的 `battle_calc_base_damage`（玩家攻擊，pre-re）：

1. 武器部分：上限 atkmax ＝ 武器 ATK（道具表的 atk）；下限 atkmin ＝ DEX × (80 + 武器等級 × 20) / 100，且不得超過 atkmax。
2. 非爆擊時在 [atkmin, atkmax) 之間均勻取整；爆擊時直接取 atkmax。弓類武器另有 atkmin × atkmax / 100 的調整。
3. 乘上體型修正（3.4）：damage × 修正％ / 100。
4. 加上 batk（3.1），再加上精煉溢出（over-refine）隨機值與武器傷害加成。
5. 之後套用 DEF（3.3）、屬性（3.4）、卡片與技能倍率等。後面各步的先後順序我只讀了 DEF、屬性兩段，整條管線的完整順序未逐步驗證。

pre-re 沒有「武器 ATK × STR / 200」這一項：該行（`wa->atk * base_stat / 200`）位於 `battle_calc_base_weapon_attack`，整個函式在 `#ifdef RENEWAL` 區塊內。（原始碼，已核對區塊邊界）

怪物打玩家的傷害則是 mob_db 的 Attack ～ Attack2 之間取值（`battle_calc_base_damage` 非玩家分支：atkmin = wa->atk、atkmax = wa->atk2），不加 batk。

### 3.3 命中、閃避、爆擊與 DEF

**命中率**（[src/map/battle.cpp](https://github.com/rathena/rathena/blob/master/src/map/battle.cpp) 的 `is_attack_hitting`，普通攻擊與魔法以外技能共用）：

> 命中率 % ＝ 80 ＋ 攻方 HIT − 守方 FLEE，夾在 [min_hitrate, max_hitrate] ＝ [5, 100]

`min_hitrate: 5`、`max_hitrate: 100` 見 [conf/battle/battle.conf](https://github.com/rathena/rathena/blob/master/conf/battle/battle.conf)。所以閃避再高，被命中機率也不會低於 5%；iRO Wiki: Stats 寫「no matter how much AGI you have, you cannot have more than 95% dodge rate」，與此一致。以下情況必中：爆擊、守方身上有控制類異常（opt1 非 0，石化等待與燃燒除外）、技能帶 `NK_IGNOREFLEE`。

**圍攻時的 FLEE 下降**（同一段，另在 `battle_calc_misc_attack` 重複一次）：

| 設定 | 值 | 來源 |
| --- | --- | --- |
| `agi_penalty_type` | 1（百分比扣減；0 關閉、2 為固定值扣減） | [conf/battle/battle.conf](https://github.com/rathena/rathena/blob/master/conf/battle/battle.conf)，說明寫「1 = agi_penalty_num is reduced from FLEE as a %」 |
| `agi_penalty_target` | 1（只對玩家，`BL_PC`） | 同上；[src/map/battle.cpp](https://github.com/rathena/rathena/blob/master/src/map/battle.cpp) 的設定表預設為 `BL_PC` |
| `agi_penalty_count` | 3 | 同上，「Amount of enemies required to be targetting player before FLEE begins to be penalized」 |
| `agi_penalty_num` | 10 | 同上 |

公式（`is_attack_hitting`，type 1）：

> 當 鎖定玩家的單位數 n ≥ 3：FLEE' ＝ FLEE × (100 − (n − 2) × 10) / 100（整數除法），最低 1

也就是 n ≤ 2 沒有懲罰，n = 3 扣 10%、4 扣 20%、5 扣 30%，以此類推；n = 12 時係數歸零，FLEE 夾到 1。n 取自 `unit_counttargeted(target)`，即該玩家的 `unit_data::target_count`。這個計數在 `unit_set_target`（[src/map/unit.cpp](https://github.com/rathena/rathena/blob/master/src/map/unit.cpp)）中增減：任何單位把牠當目標就 +1（上限 255），換目標或解除時 −1；不限於怪物。算例（推論）：玩家 FLEE 80 時，2 隻 80、3 隻 72、4 隻 64、5 隻 56。

同機制另有 DEF 版：`vit_penalty_type: 1`、`vit_penalty_target: 1`、`vit_penalty_count: 3`、`vit_penalty_num: 5`（[conf/battle/battle.conf](https://github.com/rathena/rathena/blob/master/conf/battle/battle.conf)）。n ≥ 3 時，硬 DEF 與軟 DEF 都乘 (100 − (n − 2) × 5) / 100，n 上限取 100 / 5 + 2 = 22（原始碼註解「Official servers limit the count to 22 targets」，見 `battle_calc_defense_reduction`）。「官方是否如此」只有原始碼註解的說法，iRO Wiki Classic 本次沒有找到對應頁面（未驗證）。

**完全迴避（Lucky Dodge）**：

- 判定（`battle_calc_weapon_attack` 最前段）：只對普通攻擊（skill_id = 0）。若守方 flee2 非零，且 `rnd() % 1000 < flee2`，則本次攻擊被完全迴避，傷害 0。
- 發生在爆擊判定之前，所以連爆擊都能迴避。iRO Wiki: Stats 的 FLEE 條寫「lucky dodge, which can even dodge critical attacks」；同頁 CRIT 條寫「Critical Hit also ignore FLEE but not PERFECT DODGE」。
- flee2 ＝ 10 + LUK，以 0.1% 為單位（LUK 1 → 1.1%、LUK 30 → 4.0%、LUK 99 → 10.9%，後兩項為推論性計算）。只有玩家有（`enable_perfect_flee: 1`），所以怪物不會完全迴避。

**爆擊**（`is_attack_critical`）：

- 判定：`rnd() % 1000 < cri`。有效 cri ＝ 攻方 cri − 守方 LUK × 2（守方是玩家且攻方是怪物時改乘 3；註解說「official equation is *2, but that only applies when sd's do critical」）。
- 玩家 cri ＝ 10 + LUK × 10 / 3（0.1% 單位）；持 Katar 時再 ×2（`status_calc_bl_main`）；沒有任何狀態時最低 10（1%）。
- 爆擊必中（跳過 FLEE）；傷害取武器 ATK 上限 atkmax；pre-re 的爆擊無視硬 DEF 與軟 DEF（`attack_ignores_def` 的 `#ifndef RENEWAL` 分支，爆擊直接回傳 true）。pre-re 的爆擊沒有額外 ×1.4：×1.4 的段落在 `#ifdef RENEWAL` 內。
- 守方 LUK 的抗爆擊：iRO Wiki: Stats 寫「每 5 LUK 降低敵人 1% 爆擊」，換成 0.1% 單位正好是 LUK × 2，與原始碼一致。
- 預設設定下怪物沒有爆擊（`enable_critical: 17` 不含怪物位元 0x02）；怪物 LUK 越高玩家越難爆擊。（推論）算例：Poring LUK 30（[db/pre-re/mob_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/mob_db.yml)）時玩家 cri 要超過 60（6%）才有機會，約需 LUK 16 以上；Lunatic LUK 60 時 cri 要超過 120，需 LUK 34 以上。

**DEF 減傷**（`battle_calc_defense_reduction`，pre-re 分支）：

> 傷害 ＝ 傷害 × (100 − 硬DEF) / 100 − 軟DEF減值　（硬 DEF 上限 100）

軟 DEF 減值依受擊者不同：

| 受擊者 | 軟 DEF 減值 | 來源 |
| --- | --- | --- |
| 玩家 | floor(0.3 × VIT) + rnd(0, max(0, floor(VIT² / 150) − floor(0.3 × VIT) − 1)) + floor(VIT / 2) | `battle_calc_defense_reduction` 的 `#ifndef RENEWAL` 註解寫「[VIT*0.3] + RND(0, [VIT^2/150] - [VIT*0.3] - 1) + [VIT*0.5]」 |
| 怪物 | VIT + rnd(0, (VIT / 20)² − 1) | 同函式 `Mob-Pet vit-eq` 分支；怪物的 VIT 取自 mob_db（預設 1） |

iRO Wiki: DEF 頁對玩家軟 DEF 寫成 `floor(VIT×0.5) + max(floor(VIT×0.3), floor(VIT²/150) − 1)`，把隨機部分寫成取較大值而非隨機，兩者範圍相同但分布不同，以原始碼為準（推論）。物理防具還有 pre-re 的上限 `max_def: 99`、`over_def_bonus: 0`（[conf/battle/player.conf](https://github.com/rathena/rathena/blob/master/conf/battle/player.conf)）。

**魔法減傷**（`battle_calc_magic_attack`，pre-re 分支）：傷害 ＝ 傷害 × (100 − 硬MDEF) / 100 − 軟MDEF（`magic_defense_type: 0`，見 [conf/battle/battle.conf](https://github.com/rathena/rathena/blob/master/conf/battle/battle.conf)）。

### 3.4 屬性相剋與體型修正

#### 屬性相剋（pre-re）

來源：[db/pre-re/attr_fix.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/attr_fix.yml)（原始碼），由 `battle_attr_fix` 讀取。pre-re 的最終傷害 ＝ 傷害 × 比率 / 100。比率可為負；`attribute_recover: no`（[conf/battle/battle.conf](https://github.com/rathena/rathena/blob/master/conf/battle/battle.conf)）時負值視為 0，不會補血。守方屬性有四個等級（1–4），攻方只有屬性，沒有等級。列＝攻方（武器或技能）屬性，欄＝守方屬性，數字為傷害倍率 %。表值與 iRO Wiki Classic 的 Elements 頁互相對照過一小部分（頁面本次只讀到摘要，逐格對照未做）。

新手區相關怪物（名單沿用 [ro-hunting-style.md](ro-hunting-style.md) 的怪物）的屬性（[db/pre-re/mob_db.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/mob_db.yml)，原始碼；Race／Size 一併列出）：

| 怪物 | Lv | 屬性 | 體型 | 種族 |
| --- | ---: | --- | --- | --- |
| Poring | 1 | 水 1 | 中 | 植物 |
| Fabre | 2 | 地 1 | 小 | 昆蟲 |
| Pupa | 2 | 地 1 | 小 | 昆蟲 |
| Lunatic | 3 | 無 3 | 小 | 獸 |
| Drops | 3 | 火 1 | 中 | 植物 |
| Chonchon | 4 | 風 1 | 小 | 昆蟲 |
| Willow（資料檔名 WILOW） | 4 | 地 1 | 中 | 植物 |
| Thief Bug | 6 | 無 3 | 小 | 昆蟲 |
| Hornet | 8 | 風 1 | 小 | 昆蟲 |
| Rocker | 9 | 地 1 | 中 | 昆蟲 |
| Poporing | 14 | 毒 1 | 中 | 植物 |
| Creamy | 16 | 風 1 | 小 | 昆蟲 |

玩家徒手與無屬性武器為「無」屬性；新手區用到的攻方屬性主要是無、火（Fire Bolt）、水、地、風、聖（Heal 對不死）。完整表如下，四個守方屬性等級各一張：

**屬性等級 1**

| 攻方＼守方 | 無 | 水 | 地 | 火 | 風 | 毒 | 聖 | 暗 | 念 | 不死 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 無 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 25 | 100 |
| 水 | 100 | 25 | 100 | 150 | 50 | 100 | 75 | 100 | 100 | 100 |
| 地 | 100 | 100 | 100 | 50 | 150 | 100 | 75 | 100 | 100 | 100 |
| 火 | 100 | 50 | 150 | 25 | 100 | 100 | 75 | 100 | 100 | 125 |
| 風 | 100 | 175 | 50 | 100 | 25 | 100 | 75 | 100 | 100 | 100 |
| 毒 | 100 | 100 | 125 | 125 | 125 | 0 | 75 | 50 | 100 | -25 |
| 聖 | 100 | 100 | 100 | 100 | 100 | 100 | 0 | 125 | 100 | 150 |
| 暗 | 100 | 100 | 100 | 100 | 100 | 50 | 125 | 0 | 100 | -25 |
| 念 | 25 | 100 | 100 | 100 | 100 | 100 | 75 | 75 | 125 | 100 |
| 不死 | 100 | 100 | 100 | 100 | 100 | 50 | 100 | 0 | 100 | 0 |

**屬性等級 2**

| 攻方＼守方 | 無 | 水 | 地 | 火 | 風 | 毒 | 聖 | 暗 | 念 | 不死 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 無 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 25 | 100 |
| 水 | 100 | 0 | 100 | 175 | 25 | 100 | 50 | 75 | 100 | 100 |
| 地 | 100 | 100 | 50 | 25 | 175 | 100 | 50 | 75 | 100 | 100 |
| 火 | 100 | 25 | 175 | 0 | 100 | 100 | 50 | 75 | 100 | 150 |
| 風 | 100 | 175 | 25 | 100 | 0 | 100 | 50 | 75 | 100 | 100 |
| 毒 | 100 | 75 | 125 | 125 | 125 | 0 | 50 | 25 | 75 | -50 |
| 聖 | 100 | 100 | 100 | 100 | 100 | 100 | -25 | 150 | 100 | 175 |
| 暗 | 100 | 100 | 100 | 100 | 100 | 25 | 150 | -25 | 100 | -50 |
| 念 | 0 | 75 | 75 | 75 | 75 | 75 | 50 | 50 | 150 | 125 |
| 不死 | 100 | 75 | 75 | 75 | 75 | 25 | 125 | 0 | 100 | 0 |

**屬性等級 3**

| 攻方＼守方 | 無 | 水 | 地 | 火 | 風 | 毒 | 聖 | 暗 | 念 | 不死 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 無 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 0 | 100 |
| 水 | 100 | -25 | 100 | 200 | 0 | 100 | 25 | 50 | 100 | 125 |
| 地 | 100 | 100 | 0 | 0 | 200 | 100 | 25 | 50 | 100 | 75 |
| 火 | 100 | 0 | 200 | -25 | 100 | 100 | 25 | 50 | 100 | 175 |
| 風 | 100 | 200 | 0 | 100 | -25 | 100 | 25 | 50 | 100 | 100 |
| 毒 | 100 | 50 | 100 | 100 | 100 | 0 | 25 | 0 | 50 | -75 |
| 聖 | 100 | 100 | 100 | 100 | 100 | 125 | -50 | 175 | 100 | 200 |
| 暗 | 100 | 100 | 100 | 100 | 100 | 0 | 175 | -50 | 100 | -75 |
| 念 | 0 | 50 | 50 | 50 | 50 | 50 | 25 | 25 | 175 | 150 |
| 不死 | 100 | 50 | 50 | 50 | 50 | 0 | 150 | 0 | 100 | 0 |

**屬性等級 4**

| 攻方＼守方 | 無 | 水 | 地 | 火 | 風 | 毒 | 聖 | 暗 | 念 | 不死 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 無 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 0 | 100 |
| 水 | 100 | -50 | 100 | 200 | 0 | 75 | 0 | 25 | 100 | 150 |
| 地 | 100 | 100 | -25 | 0 | 200 | 75 | 0 | 25 | 100 | 50 |
| 火 | 100 | 0 | 200 | -50 | 100 | 75 | 0 | 25 | 100 | 200 |
| 風 | 100 | 200 | 0 | 100 | -50 | 75 | 0 | 25 | 100 | 100 |
| 毒 | 100 | 25 | 75 | 75 | 75 | 0 | 0 | -25 | 25 | -100 |
| 聖 | 100 | 75 | 75 | 75 | 75 | 125 | -100 | 200 | 100 | 200 |
| 暗 | 100 | 75 | 75 | 75 | 75 | -25 | 200 | -100 | 100 | -100 |
| 念 | 0 | 25 | 25 | 25 | 25 | 25 | 0 | 0 | 200 | 175 |
| 不死 | 100 | 25 | 25 | 25 | 25 | -25 | 175 | 0 | 100 | 0 |

玩家的初始武器、技能屬性對新手區怪的倍率（由上表直接讀出，推論性整理）：無屬性攻擊打 Poring（水 1）、Fabre（地 1）、Drops（火 1）、Chonchon（風 1）、Lunatic（無 3）皆為 100%；火屬性打地 1 為 150%、打風 1 為 100%、打水 1 為 50%、打火 1 為 25%；風屬性打水 1 為 175%、打地 1 為 50%。

#### 體型修正

來源：[db/size_fix.yml](https://github.com/rathena/rathena/blob/master/db/size_fix.yml)（共用）與 [db/pre-re/size_fix.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/size_fix.yml)（pre-re 覆寫），由 `SizeFixDatabase::parseBodyNode` 載入並在 `status_calc_pc_sub` 寫入 `atkmods`。共用檔內未寫的欄位預設 100。體型修正只對玩家物理攻擊生效（`battle_calc_base_damage` 的 `sd` 分支），怪物打玩家沒有體型修正。下表是共用檔加上 pre-re 覆寫後的有效值，與 iRO Wiki Classic: [Size](https://irowiki.org/classic/Size) 的表逐項核對一致（Dagger、1h／2h Sword、Spear、Axe、Mace、Bow、Katar、Book、Knuckle、Instrument、Whip；表中 Spear+Peco 另列、騎乘時中型改用大型值，見 `status_calc_pc_sub`，本作不需要）：

| 武器類型 | 小 | 中 | 大 | 備註 |
| --- | ---: | ---: | ---: | --- |
| 拳（Fist）／法杖 Staff／2h Staff／2h Mace | 100 | 100 | 100 | 共用檔列出但無修正 |
| 短劍 Dagger | 100 | 75 | 50 | |
| 單手劍 1h Sword | 75 | 100 | 75 | |
| 雙手劍 2h Sword | 75 | 75 | 100 | |
| 單手槍 1h Spear | 75 | 75 | 100 | |
| 雙手槍 2h Spear | 75 | 75 | 100 | |
| 單手斧 1h Axe | 50 | 75 | 100 | |
| 雙手斧 2h Axe | 50 | 75 | 100 | |
| 錘 Mace | 75 | 100 | 100 | |
| 弓 Bow | 100 | 100 | 75 | |
| 樂器 Musical | 75 | 100 | 75 | |
| 鞭 Whip | 75 | 100 | 50 | 共用檔小 75，pre-re 覆寫大為 50（Renewal 檔為大 75） |
| 書 Book | 100 | 100 | 50 | |
| 拳刃 Katar | 75 | 100 | 75 | |
| 拳套 Knuckle | 100 | 75 | 50 | 共用檔沒有，pre-re 檔新增 |
| 槍械、Huuma | 100 | 100 | 100 | |

### 3.5 ASPD

出自 [src/map/status.cpp](https://github.com/rathena/rathena/blob/master/src/map/status.cpp) 的 `status_base_amotion_pc`（`#else` 分支，pre-re 未定義 `RENEWAL_ASPD`）與 [db/pre-re/job_aspd.yml](https://github.com/rathena/rathena/blob/master/db/pre-re/job_aspd.yml)。

> amotion ＝ 基礎值[職業][武器類型] − 基礎值 × (4 × AGI + DEX) / 1000（整數除法）＋ `bonus.aspd_add`
> 顯示 ASPD ＝ (2000 − amotion) / 10（`clif`／`pc_readparam` 的 `SP_ASPD`）
> 實際攻擊間隔 adelay ＝ 2 × amotion（毫秒；`AMOTION_DIVIDER_PC = 2`）

- 雙持（兩把武器）基礎值 ＝ (右手基礎值 + 左手基礎值) × 7 / 10；pre-re 路徑沒有盾牌專用項（Renewal 才有 `aspd_base[MAX_WEAPON_TYPE]` 的盾牌值），盾牌是否影響 pre-re ASPD 本次未找到原始碼依據（未驗證）。
- 狀態與技能（加速藥水、Two-Hand Quicken、Adrenaline Rush…）走 `aspd_rate` 乘區（千分比）：amotion × aspd_rate / 1000，本作不需要。
- 上限：`max_aspd: 190`（[conf/battle/player.conf](https://github.com/rathena/rathena/blob/master/conf/battle/player.conf)）；amotion 下限即 `pc_maxaspd / 2`。iRO Wiki: ASPD 寫「It has a limit of 190 ASPD or 5 hits per second」。
- iRO Wiki: [ASPD](https://irowiki.org/classic/ASPD) 的公式為 ASPD = 200 − (WD − ([WD×AGI/25] + [WD×DEX/100]) / 10) × (1 − SM)，WD ＝ 基礎延遲 × 50。把 WD 換成 amotion/10 代入，AGI 係數 4/1000、DEX 係數 1/1000 與原始碼相同（推論性代數核對）；每秒攻擊數 ＝ 50 / (200 − ASPD)（iRO Wiki）。

基礎值（job_aspd.yml，單位為 amotion 毫秒；顯示 ASPD ＝ 200 − 值 / 10；只列第一轉職業與新手區常用武器）：

| 職業 | 拳 | 短劍 | 單手劍 | 雙手劍 | 單手槍 | 單手斧 | 錘 | 杖 | 弓 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Novice | 500 | 650 | 700 | — | — | 800 | 700 | 650 | — |
| Swordman | 400 | 500 | 550 | 600 | 650 | 700 | 650 | — | — |
| Mage | 500 | 600 | — | — | — | — | — | 700 | — |
| Archer | 400 | 600 | — | — | — | — | — | — | 700 |
| Acolyte | 400 | — | — | — | — | — | 600 | 600 | — |
| Merchant | 400 | 600 | 700 | — | — | 700 | 700 | — | — |
| Thief | 400 | 500 | 650 | — | — | 800 | — | — | 800 |

（— 表示該職業沒有這個武器類型的條目；這些武器對該職業的行為本次未追（未驗證）。檔案中沒列出的武器類型預設基礎值為 2000，即 ASPD 0，見 `BaseASPD` 欄位說明。）

### 3.6 算例（推論：把上面的公式代入，非來源直接寫的數字）

| 情境 | 結果 |
| --- | --- |
| Novice Lv1，六維皆 1，徒手 | 基礎 HP 40 → MaxHP floor(40 × 1.01) = 40；基礎 SP 11 → MaxSP 11；HIT 2；FLEE 2；batk 1；cri 13（1.3%）；flee2 11（1.1%）；amotion 500 − 500 × 5 / 1000 = 498 → ASPD 150；攻擊間隔 996 ms |
| Swordman Lv50，STR 50、AGI 30、VIT 40、DEX 30、LUK 10，單手劍 | 基礎 HP 1179 → MaxHP floor(1179 × 1.40) = 1650；HIT 80；FLEE 80；batk = 50 + 25 + 6 + 2 = 83；軟 DEF 40；cri 43（4.3%）；flee2 20（2.0%）；amotion 550 − 550 × 150 / 1000 = 468 → ASPD 153 |
| Novice Lv1 打 Poring | 玩家 HIT 2、Poring FLEE = Lv1 + AGI 1 = 2 → 命中 80%；Poring HIT = 1 + DEX 6 = 7，玩家 FLEE 2 → 被命中 85% |
| 玩家（Lv1、FLEE 2）被 Hornet 圍攻 | Hornet（Lv8、DEX 17）HIT 25；單隻命中率 80 + 25 − 2 = 103 → 夾到 100%；FLEE 太低時圍攻懲罰沒有實質影響 |

---

## 4. 對本作的影響（推論）

以下只列決策點，不下定案。

1. **要不要有六維素質。** RO 的全部戰鬥數值都由六維（加上 Base 等級）推導，沒有獨立的「命中」「閃避」欄位。本作若要保留 HIT／FLEE 這類數值，需要決定它們是由素質推導，還是直接作為獨立成長軸。
2. **素質點供給量與成本曲線。** RO 的曲線是升級給點隨等級遞增、單點成本也隨素質值遞增（1→99 共 628 點，Lv99 累計 1273 點；兩項加到 99 要 1256 點，只剩 17 點給其他四項，此為推論性計算）。本作若只有 Base 等級上限較低，需要決定給點與成本是縮放 RO 的曲線，還是自訂。
3. **職業。** RO 的職業差異來自 HP／SP 係數、Job Level 獎勵素質、武器 ASPD 基礎值三組表。本作目前沒有職業分支，需要決定是否只取其中一組（例如只保留 Novice 的 HP／SP 與 ASPD 表）。
4. **圍攻懲罰的形狀。** RO 的設計是「2 隻以內沒有懲罰，之後每多一隻 FLEE −10%（上限到 FLEE 1）、DEF −5%」，且依賴「鎖定玩家的單位數」的計數。本作若要重現「圍攻不划算」，需要決定計數怎麼定義（鎖定中的怪物數，還是察覺範圍內的怪物數）、是否需要 DEF 版，以及 FLEE 本身的量級（新手 FLEE 只有個位數時，10% 的扣減沒有實質效果，見 3.6 的最後一列）。與 ro-hunting-style.md 3.2 節是同一組設定值。
5. **命中率下限 5%、必中例外。** RO 的命中率夾在 5%–100%，爆擊與狀態異常必中。需要決定是否保留「再高的閃避也躲不掉的 5%」。
6. **爆擊與完全迴避是否保留，以及歸給誰。** RO 預設只有玩家有爆擊與完全迴避，怪物沒有；怪物 LUK 會抵銷玩家爆擊。若本作怪物也要有爆擊，需要另開規則。
7. **屬性與體型表的規模。** 完整表是 4 級 × 10 × 10。新手區涉及的攻守屬性只有無、水、地、火、風、毒；若本作只保留部分屬性，需要決定刪減的邊界，以及是否保留「無屬性打念 25%」「聖打不死 150%」這類在新手區之外才會遇到的格子。
8. **體型修正。** 只對玩家的物理武器生效，且依武器類型而異；本作若武器種類少，需要決定是否把體型修正併入武器定義，或乾脆省略。
9. **傷害公式的 DEF 結構。** pre-re 是「硬 DEF 百分比 + 軟 DEF 固定扣減」兩段，軟 DEF 還帶隨機。本作若簡化成單一 DEF 欄位，需要決定扣減是百分比還是固定值，以及隨機範圍。
10. **ASPD 的表示方式。** RO 以「ASPD 數值（越接近 200 越快）」顯示，內部是毫秒延遲，且 AGI 與 DEX 的影響是比例縮減而非線性加算。本作需決定要照搬 RO 表示法，還是直接用「每秒攻擊次數」或「攻擊間隔」。

---

## 5. 未驗證與來源缺口

| 項目 | 狀況 |
| --- | --- |
| 台灣官方（Gravity／樂意／RO 官網）的機制公告 | 本次沒有查到可引用的機制頁，台版數值與下列來源是否一致未驗證 |
| 新角色六維初始值為 1 | 取自 iRO Wiki: Stats；角色建立程式端（char-server）本次沒有追到 |
| 轉生起始點數 100、HP／SP 轉生倍率 ×1.25 | 倍率取自 `status_calc_maxhp_pc`；100 點只有 iRO Wiki 的說法，程式端 `transcendent_status_points` 預設值未查 |
| 第一轉各職業的最大 Job Level | 只確認 Novice 10、Swordman 50（及轉生職業）；其餘第一轉職業為推斷 |
| 圍攻懲罰與 VIT 懲罰「官方是否如此」 | 只有 rAthena 預設值與原始碼註解，iRO Wiki Classic 搜尋沒有對應條目（本次以「FLEE monsters attacking penalty」搜尋，只回傳無關頁面） |
| 盾牌對 pre-re ASPD 的影響 | 在 pre-re 路徑沒有找到原始碼依據；job_aspd.yml 全檔沒有 shield 字樣 |
| 傷害公式完整管線順序 | 只核對了基礎傷害、DEF、屬性、體型四段，沒有逐步驗證卡片、技能倍率與屬性的先後 |
| 屬性表與 iRO Wiki Elements 頁逐格比對 | 沒有做；iRO Wiki 該頁本次只確認存在，沒有逐格對照 |
| 怪物 HIT／FLEE 是否另有 mob_db 加成 | `status_calc_misc` 對非玩家把 hit／flee 歸零後以 Lv + DEX／AGI 重算；mob_db.yml 沒有 Hit／Flee 欄位。結論來自原始碼，沒有用官方資料交叉驗證 |
| iRO Wiki Classic 頁面日期 | 多在 2008–2012 年，反映 Pre-renewal 但可能與 kRO／台版當前版本有差異 |
| Renewal 差異 | 本文只引用 pre-re 分支與 `db/pre-re/` 檔案；Renewal 的素質點成本、ASPD、HIT／FLEE 等公式完全不同，沒有逐項比較 |
