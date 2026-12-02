# 正式美術的素材來源與授權（里程碑 5 research，#91）

調查日期 2026-12-02。回答 [#91](https://github.com/CarlLee1983/FakeRO/issues/91)，屬於地圖 [#90](https://github.com/CarlLee1983/FakeRO/issues/90)。本文件只放在 `research/m5-art-sources` 分支，不合併。

## 結論

建議採「混合」：**音效與地面／障礙物用 Kenney 的 CC0 素材包，角色與七種怪物（含四種動畫狀態）委託繪師，並在合約中明寫著作財產權讓與或足以涵蓋公開 repo 與公開網頁的授權**。AI 生成只當繪師或自己的輔助工具，不當成品直接進 repo。

理由有三點。第一，CC0 是三條路中授權風險最低的，可再散布、修改、商用、免署名，且可放進公開 repo。第二，現成素材包湊不齊「原創、Q 版、同一風格、四種動畫狀態」的角色與怪物（見第 3 節缺口，其中動畫幀為推論、需下載確認）。第三，純 AI 生成物在美國與台灣的現行官方立場下，沒有人類創意投入就不受著作權保護，專案無法阻止他人複製，也難以在權利上自證原創。

標記說明：**[已查證]** 我讀過該來源原文；**[推論]** 我根據來源做的判斷；**[未驗證]** 沒查到一手來源或被擋下。

## 1. 需求清單（來自 #90、#91 與程式碼）

- 角色 1 種，怪物 7 種，各至少待機、移動、出手、死亡四種狀態。**[已查證]** 怪物 id 取自 origin/main：`grass-rat`、`thorn-bee`（[src/domain/meadow.ts](https://github.com/CarlLee1983/FakeRO/blob/main/src/domain/meadow.ts)）、`mine-beetle`、`cave-bat`（[mine.ts](https://github.com/CarlLee1983/FakeRO/blob/main/src/domain/mine.ts)）、`tide-guard`、`temple-priest`、`temple-gatekeeper`（[temple.ts](https://github.com/CarlLee1983/FakeRO/blob/main/src/domain/temple.ts)）。
- 三張獵場（風車草原、廢棄礦坑、沉沒神殿）的地面與障礙物（立柱等）。
- 三類音效：普攻命中、受擊、拾取。
- 授權須允許放進公開 GitHub repo 並部署成公開網頁；不得以任何既有商業遊戲（含 Ragnarok Online）的素材或仿製品為候選。

## 2. 三條路的授權要點

### 2.1 CC0 素材包（以 Kenney 為例）

- Kenney 自述所有素材為 CC0，可用於商業專案，不要求署名（鼓勵但不強制），並請勿單獨使用其 logo。**[已查證]** [kenney.nl/support](https://kenney.nl/support)。該頁沒有談再散布、AI 與轉售，完整條款以素材包內附授權檔為準。**[未驗證]** 授權檔本身本次未下載。
- CC0 1.0 的效果：權利人放棄全球範圍內的著作權與相關權利，任何人可複製、修改、散布、演出，含商業用途，無需許可。**[已查證]** [CC0 deed](https://creativecommons.org/publicdomain/zero/1.0/)。
- 限制：不影響專利與商標權；肖像、隱私等他人權利仍可能適用；作品照現狀提供、不保證，且 Affirmer 不負責為你清理他人可能對該作品主張的權利。**[已查證]** [CC0 legalcode 第 4 節](https://creativecommons.org/publicdomain/zero/1.0/legalcode)。換言之，素材包本身若夾帶第三方侵權內容，風險在使用者；Kenney 為長期知名來源，風險低，但這是推論。
- 對公開 repo 與公開網頁沒有任何限制，不需在 repo 另行聲明授權（仍建議在 `docs/` 記錄各素材出處與取得日期，作為來源證據）。**[推論]**
- 其他 CC0 來源：OpenGameArt 站上素材授權混雜，須逐件確認。官方 FAQ 本次被 403 擋下，下列內容來自搜尋摘要（引述官方 FAQ 頁），列為 **[未驗證]**：CC-BY 需署名，CC-BY-SA 需以相同授權散布衍生物，且 FAQ 自承「CC-BY-SA 是否及於整個遊戲」在法律上未定論。來源：[opengameart.org/content/faq](https://opengameart.org/content/faq)。CC BY-SA 4.0 條件本身 **[已查證]**：須署名、標示修改、改作須以相同授權散布（[deed](https://creativecommons.org/licenses/by-sa/4.0/)）。**[推論]**：為避免連帶影響美術的公開授權，候選一律限定 CC0，不收 BY-SA／GPL。

### 2.2 AI 生成後整理

著作權狀態：

- 美國著作權局 Part 2（2025-01-29 發布）結論：以現行通用技術，僅靠提示詞「不足以讓使用者成為輸出的作者」；人類在 AI 輸出中可被感知的創作、以及對其所做的創意選擇、編排與修改仍受保護；一律個案判斷。**[已查證]** [報告 PDF](https://www.copyright.gov/ai/Copyright-and-Artificial-Intelligence-Part-2-Copyrightability-Report.pdf)（結論節與第 2 節分析；發布日見 [copyright.gov/ai](https://www.copyright.gov/ai/)）。報告並說含 AI 生成元素的較大人類創作，整體仍可受保護，即使 AI 部分單獨不受保護。
- 台灣智慧財產局電子郵件 1150427 函釋：AI 生成作品是否享有著作權，「應視創作過程中有無人類實際創意的投入而定」；將 AI 當輔助工具且有人類實際創意投入，成果部分仍可受保護；完全由 AI 演算獨立完成、無人類實際創意投入者，生成內容無法享有著作權。**[已查證]** [TIPO 函釋](https://www.tipo.gov.tw/tw/copyright/692-86740.html)。我另查到搜尋結果提到 TIPO 認為把受保護著作輸入 AI 訓練屬重製、原則上需授權或合理使用，該點來自搜尋摘要，**[未驗證]**。
- 台灣著作權法第 3 條定義「著作人」為創作著作之人（法規原文見 [全國法規資料庫](https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=J0070017)）。**[已查證]**

工具條款（只列本次讀到原文的）：

- OpenAI 服務條款：在適用法律下，使用者擁有 Output，OpenAI 讓與其在 Output 中可能有的權利；但不及於其他使用者的相似輸出，且使用者須自負內容合規責任。**[已查證]** [OpenAI Terms of Use](https://openai.com/policies/row-terms-of-use/)。注意：工具條款讓與的是「工具方可能有的權利」，不能創造法律上不存在的著作權。**[推論]**
- Midjourney 條款原文被 403 擋下，僅有第三方摘要稱付費會員擁有輸出、免費會員為 CC 非商業授權。**[未驗證]**；若採用須讀原文，且須確認訂閱方案。
- Stability AI Community License：頁面稱年營收低於 100 萬美元者免費，但頁面未說明商用與輸出歸屬。**[已查證]** [stability.ai/license](https://stability.ai/license)；細節 **[未驗證]**。
- Adobe Firefly 使用準則頁未談歸屬與商用，只提到可能附加 Content Credentials 且不得移除。**[已查證]** [Adobe Gen AI 使用準則](https://www.adobe.com/legal/licenses-terms/adobe-gen-ai-user-guidelines.html)；商用條款要看 Adobe 另一份條款，**[未驗證]**。

對本專案的意義 **[推論]**：

- 純 AI 輸出在美、台都可能不受著作權保護，等於放進公開 repo 後任何人可自由複製，專案也無法對外主張權利；對「原創美術」這個目標，來源證據薄弱。
- 要取得可主張的權利，需保留人類創作證據：手繪草稿、分層檔、修改紀錄，使最終成品能被認定為有「實際創意投入」。
- #90 禁止仿製既有商業遊戲，而生成式工具可能輸出近似風格；每張成品要人工比對、記錄提示詞與修改過程。這是風險管理，不是有來源的事實。

### 2.3 委託繪師

- 台灣著作權法第 12 條 **[已查證]**：出資聘請他人完成之著作，以受聘人為著作人，除非契約約定以出資人為著作人；著作財產權依契約約定歸受聘人或出資人，**未約定者歸受聘人**。第 36 條允許全部或部分讓與；第 37 條規定授權範圍依約定，**約定不明之部分推定為未授權**。來源同上 [全國法規資料庫](https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=J0070017)。
- 因此合約必須白紙黑字寫明：著作財產權讓與（或獨家授權）、含重製、改作、公開傳輸、散布；明列「放入公開 GitHub repo」「部署為公開網頁」「他人可 fork repo」這三種使用；原始分層檔交付；繪師保證原創且未使用既有商業遊戲素材；AI 工具使用的揭露與限制（有無使用、哪些步驟）；著作人格權（姓名表示、禁止不當變更）的處理方式。著作人格權細則本次未查證，**[未驗證]**，簽約前建議找法律專業確認。
- 公開 repo 的特殊風險 **[推論]**：若採「受聘人保留著作財產權、只授權專案使用」，授權必須明確允許 repo 內被他人下載與 fork，否則公開散布本身就可能超出授權；採讓與則無此問題，但成本較高。

## 3. 各路覆蓋與缺口

| 需求 | CC0 素材包（Kenney） | AI 生成後整理 | 委託繪師 |
| --- | --- | --- | --- |
| 地面與障礙物 | 有大量 2D 圖塊，Tiny Dungeon 130 件 16×16、Roguelike/RPG pack 1,700 件 16×16、Top-down Shooter 580 件俯視（**[已查證]** 各包頁面，例如 [tiny-dungeon](https://kenney.nl/assets/tiny-dungeon)、[roguelike-rpg-pack](https://kenney.nl/assets/roguelike-rpg-pack)、[top-down-shooter](https://kenney.nl/assets/top-down-shooter)）；風格偏像素與扁平，與「柔和明亮 Q 版」的契合度需看實圖 **[未驗證]** | 可行，但磚塊接縫與一致性要人工整理 **[推論]** | 可行，成本最高 **[推論]** |
| 角色與七種怪物 | 有角色包（Roguelike Characters 450 件，[頁面](https://kenney.nl/assets/roguelike-characters)）與怪物包（Monster Builder Pack 170 件，[頁面](https://kenney.nl/assets/monster-builder-pack)）；但「七種怪各自對應現有設計、共用同一風格」多半要拼湊，且是通用素材、無原創性可言；頁面均未標示是否有動畫幀 **[未驗證]**，Kenney 2D 包多為單幀 sprite，四種狀態需自行補 **[推論]** | 單張可行，同一角色四種狀態與跨張一致性是主要風險 **[推論]** | 唯一能對齊「原創、Q 版、俯視、四種狀態、七種怪」的路 |
| 三類音效 | 有：[Impact Sounds](https://kenney.nl/assets/impact-sounds)（130 件）、[RPG Audio](https://kenney.nl/assets/rpg-audio)（50 件，標籤含 weapon、foley）、[Interface Sounds](https://kenney.nl/assets/interface-sounds)（100 件），皆 CC0 **[已查證]**；是否剛好含「拾取」音需聽過才知 **[未驗證]** | 本次未調查音訊生成工具 | 可行但對三類短音效不划算 **[推論]** |
| 原創性（#90「原創美術」） | 低，通用素材 | 中，權利狀態不確定 | 高 |
| 取得成本 | 免費；整合與風格統一要工時 | 工具訂閱費加大量整理時間 | 最高；實際報價本次沒有一手來源，**[未驗證]**，需向繪師詢價 |
| 一致性風險 | 跨包風格不一，需挑同系列 | 跨張飄移 | 低，單一繪師可控 |
| 公開 repo／公開網頁授權 | 無限制 | 工具條款加著作權狀態雙重不確定 | 取決於合約，需明寫（見 2.3） |

GitHub Pages 若作部署：原始 repo 建議上限 1 GB、站台 1 GB、軟性頻寬 100 GB／月，素材量對這個專案不構成限制 **[已查證]** [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)；實際部署平台本次未確認，**[未驗證]**。

## 4. 建議組合

1. **音效**：以 Kenney Impact Sounds、RPG Audio、Interface Sounds 挑選，先聽過確認三類齊備；全為 CC0，無需署名。
2. **地面與障礙物**：優先用 Kenney 同系列圖塊打底，若與繪師的角色風格落差大，改由同一繪師補畫（成本取捨留給後續 ticket）。
3. **角色與怪物**：委託繪師，合約依 2.3 明列；要求交付分層檔與四種狀態逐幀。以此取得可主張的原創美術，並避開 AI 權利不確定與素材包無法湊齊的缺口。
4. **AI 的位置**：只作草稿或輔助，保留人類創作過程證據；不以純 AI 輸出直接入庫。
5. **記錄**：在 repo 新增素材來源清單（來源網址、授權、取得日期、檔案對照），作為後續審查依據。

## 5. 未解問題

- Kenney 各包授權檔原文、動畫幀實況與實際畫風，需下載實包確認。
- 委託成本與工期：沒有一手來源，需向繪師實際詢價，這會決定是否全由繪師完成地面與障礙物。
- 著作人格權與合約範本細節，建議簽約前請法律專業確認。
- AI 路若仍要保留為選項，需另讀 Midjourney、Stability、Adobe 的條款原文並確認商用範圍；本次因站台擋下或頁面缺漏而未完成。
- 公開部署平台（GitHub Pages 或其他）未在 #90 指定。
