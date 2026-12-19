# 上市產品成熟度驗收儀表板（方案 A＋首屏聚光卡＋新手 6 次搖卦引導 `PA1`–`PA6`）

- **當前輪次**：Round 2 最終驗收通過（結案）
- **最新總分**：**9.45 / 10.0**（目標 `>= 9.0 / 10.0`，所有維度 `>= 1.7 / 2.0`，零上市紅線）
- **上市紅線狀態**：🟢 零上市紅線（`npm run verify` **21 檔 / 813 項測試全綠通過**、`dist/bundle.js` **788.1 KB < 800 KB**、全頁 `<div>` 開閉平衡 `187:187`、硬編碼網域 **0 處**）
- **五維度最終評分**：
  1. 核心價值與業務閉環：`1.95 / 2.0`（首屏主問事聚光卡、6 次搖卦倒數與續搖、匯出後二刷引導、戰情室雙口徑校正全鏈路打通）
  2. 視覺工藝與品牌信任感：`1.85 / 2.0`（黑金聚光卡主次明確、次要主題細線降權、24px 數字圓點與高對比 `✓`、二刷橫幅桌機橫排／手機滿版）
  3. 微互動與多端適配體驗：`1.90 / 2.0`（輸入框 48px / `1rem`、動態 CTA 文案切換、主按鈕即時倒數、副按鈕保留前爻續搖、全數尊重 `prefers-reduced-motion`）
  4. 極端邊界與防呆韌性：`1.90 / 2.0`（零起卦人安全回傳 `0`、無 Token 安全降級、重複匯出不堆疊、重置同步清除舊推薦列、1b 幕隱藏重複說明）
  5. 商業細節與上市合規度：`1.85 / 2.0`（移除「或選填」與爻位術語、零新增 npm 套件、無 inline `onkeydown`、全站字級 `>= 0.75rem`）

---

## 六爻引擎閉環評分除錯（v5.9｜巽為風→火澤睽 7.2/10 回饋）

- [?] **YA1｜真三合未入因果且漏檢中神日沖／化墓（P0）**：`analyzeAllTripleHarmonies`新增中神日沖／月合／日合／化墓檢核，`centerDamaged`時降級為「受損合局」、effect 不得為 positive；新增 `buildTriadEffectLayer`（`triad_effect_layer`）輸出合局五行對世／用／忌／原神的淨作用。
- [?] **YA2｜亥水誤稱臨月建（P0）**：`estimateYingQi` 的 `onMonthNote` 嚴格限定 `branch === monthBranch` 才稱「臨月建」，同五行異支改稱「得月扶／與月建同氣」；`prompt.js` 用神旺衰註記同步分流。
- [?] **YA3｜旬空摘要誤勸實做落實忌神（P1）**：`buildSummary` 旬空模板依四神角色分流，忌神／仇神走「阻礙暫懸、防填實反撲」，用神／原神才走「需實做落實」。
- [?] **YA4｜結算表標籤失真（P1）**：旺爻逢沖改判「旺而受沖（攻守拉扯）」；日沖一律入阻力欄（含應爻）；動爻月合列入折損並進入因果流；結算表拆出 `selfAxis`（自身旺衰）／`externalAxis`（外部受力）兩軸。
- [?] **YA5｜問「明天」卻跳過明日（P1）**：`detectIntradayHour` 偵測「明天／明日／隔天」，強制附加翌日（戊辰日 +1）單日檢核列，並列出該日值日／逢沖爻位。
- [?] **YA6｜變爻主從裁決與六沖脫離說明（結構建議）**：`computeChangeRelations` 對同一動爻並存回頭生＋化墓／化絕等情形輸出「主從裁決」；`【合局與矛盾變爻裁決】`區塊與 `prompt.js` 同步輸出；本卦六沖但變卦非六沖時於格局文字明說並修正「速戰速決」單向建議。
- [?] **YA7｜回歸測試與 Build Gate**：`tests/liuyao-regression.test.js` 新增回歸案例 #7（7 項）；`npx vitest run` 22 檔／842 項全綠；`npm run build` 通過（`dist/bundle.js` 796.1 KB < 800 KB）。（待總監驗收）

---

## 最終【上市成熟度驗收報告】（方案 A＋PA5/PA6｜v5.8 結案）

- **結案歸檔**：`PA1`–`PA6` 完整紀錄已歸檔至 [docs/task-archive.md](file:///Users/liangzhiwei/Documents/VIbe%20Coding/%E7%AE%97%E5%91%BD/docs/task-archive.md)。
- **自動化驗證**：`npm run verify`（`vitest run` **21 files, 813 passed**、`dist/bundle.js` **788.1 KB**、`dist/sw-bundle.js` **1.7 KB**、Gate 1 **100%**）全數通過。

- [x] **PA1｜`/api/traffic` 補算「起卦後匯出率」與前後期趨勢（`api/traffic.js`）**
- [x] **PA2｜戰情室第 3 張卡雙口徑呈現與前期對齊，消除分母錯覺（`dashboard.html`）**
- [x] **PA3｜AI 匯出成功後輕量「再問下一件事 →」二刷引導（`js/liuyao-ui.js`、`js/app.js`、`css/style.css`）**
- [x] **PA4｜`PA1`–`PA3` 自動化測試與 Build Gate（`tests/traffic-api.test.js`、`tests/smoke-interactive-b.test.js`）**
- [x] **PA5｜首屏主問事聚光卡（Hero Ask Card），解決「此刻你想問什麼」被略過（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**
- [x] **PA6｜新手零困惑「6 次搖卦即時倒數＋步驟數字圓點＋中途續搖」（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**

---

## 已歸檔基礎基線（保留供 `generate-status.mjs` 階段統計用）

- [x] **SF1｜第 1 幕（選主題）：10 大主題大卡片網格＋點範例 1 鍵直達搖卦**
- [x] **SF2｜第 2 幕（寫問題定念）：單焦點輸入＋感情性別快捷二選一＋角落進階微調**
- [x] **SF3｜第 3 幕（全屏銅錢主舞台）：頂部定念摘要條＋隱藏干擾＋沉浸搖卦**
- [x] **SF4｜視覺與多端工藝打磨：黑金 Token、4/8px 網格、>= 44px 熱區與 `prefers-reduced-motion`**
- [x] **SF5｜自動化驗收測試＋DOM 平衡守門＋Build Gate**
- [x] **IB1｜首屏「一句話起占」智慧分流入口＋跨頁推薦橫幅**
- [x] **IB2｜文王六爻「三步單屏焦點引導（Stepper）」＋熟手雙軌切換**
- [x] **IB3｜六爻結果頁「互動漸進揭曉＋點爻即解」**
- [x] **IB4｜紫微斗數「十二時辰互動點選盤＋生辰雙向同步」**
- [x] **IB5｜梅花快占「互動精修＋即時防呆與空狀態事件委派」**
- [x] **IB6｜方案 B 自動化驗收與 Build Gate**
- [x] **B1｜狀態引擎升級方案 B 黃金門檻（`scripts/generate-status.mjs`）**
- [x] **B2｜戰情室預設門檻與「目標實際起卦人數」欄位（`dashboard.html`）**
- [x] **B3｜首屏 4 卡對稱排版、關卡驗真與 Umami `castDepth` 同步（`dashboard.html`）**
- [x] **B4｜跨裝置免污染測試連結 `?ignore_self=1`、`cleanUrl` 與失敗可選取降級框**
- [x] **B5｜戰情室 375px 多端適配與 `/api/traffic` 降級引導打磨**
- [x] **B6｜補齊 4 欄排版、cleanUrl、`computeEffectiveStatus` 執行期測試與 Static Build Gate**
- [x] **CS1｜修復本機舊資料自癒斷層與 14 主星主題完整覆蓋**
- [x] **CS2｜零後端隱私安全「跨裝置同步連結（`#sync=`）＋ 離線 SVG QR 碼（`uqr`）」**
- [x] **CS3｜同步入口 UI 整合＋「紀錄頁 JSON 匯入還原」補齊閉環**
- [x] **CS4｜跨裝置同步與自癒自動化測試（Vitest）**
- [x] **LY1｜六爻引擎模組拆分＋修復 B1–B4 ＋ 23:00 晚子時換日**
- [x] **LY2｜飛神／伏神引擎＋原神／忌神／仇神＋用神多現與感情性別修正**
- [x] **LY3｜十大解卦法則核心引擎（變爻作用＋五層因果流）**
- [x] **LY4｜六爻結果頁專業排盤呈現＋因果白話摘要＋AI Prompt 完整升級**
- [x] **LY5｜《增刪卜易》黃金對照測試集與靜態驗證門禁（Vitest + Build Gate）**
- [x] **DB1｜自動數據採集腳本 `scripts/generate-status.mjs`（零手填＋預留 Umami 插槽）**
- [x] **DB2｜ADHD 友善「階段解鎖式指揮室」`/dashboard.html`（雙路徑容錯載入）**
- [x] **DB3｜指揮室安全隔離與自動化驗證（Vitest）**
