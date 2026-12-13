# 上市產品成熟度驗收儀表板（方案 B｜混合式三步互動引導升級）

- **當前輪次**：Round 3 最終驗收通過（結案）
- **最新總分**：**9.45 / 10.0**（目標 `>= 9.0 / 10.0`，所有維度 `>= 1.7 / 2.0`，零上市紅線）
- **上市紅線狀態**：🟢 零上市紅線（`npm run verify` **21 檔 / 780 項測試全綠通過**、`dist/bundle.js` **777.9 KB < 800 KB**、硬編碼網域 **0 處**、零新增 inline `onkeydown`、全站字級 >= `0.75rem`）
- **五維度最終評分**：
  1. 核心價值與業務閉環：`1.90 / 2.0`（首屏一句話智慧分流＋跨頁推薦橫幅「改用另一種」、六爻三步單屏導引＋熟手雙軌）
  2. 視覺工藝與品牌信任感：`1.90 / 2.0`（嚴守黑金 Token 與 4/8px 網格、首屏唯一主 CTA、梅花空狀態去重、三方四正聚焦回饋）
  3. 微互動與多端適配體驗：`1.85 / 2.0`（六維「收合次要」保留核心兩維、點爻即解、十二時辰 4×3 網格零溢位、容器事件委派）
  4. 極端邊界與防呆韌性：`1.90 / 2.0`（紫微早子時 `0`＋生辰預填與清空雙向同步、梅花時間/數字/字數錯誤獨立可視化與清除）
  5. 商業細節與上市合規度：`1.90 / 2.0`（全繁體台灣決策輔助微文案、零新增 npm 套件、原生按鈕與無障礙完整覆蓋）

---

## 最終【上市成熟度驗收報告】（方案 B｜v5.6 結案）

- **結案歸檔**：`IB1`–`IB6` 完整紀錄已歸檔至 [docs/task-archive.md](file:///Users/liangzhiwei/Documents/VIbe%20Coding/%E7%AE%97%E5%91%BD/docs/task-archive.md)。
- **自動化驗證**：`npm run verify`（`vitest run` **21 files, 780 passed**、`dist/bundle.js` **777.9 KB**、`dist/sw-bundle.js` **1.7 KB**、Gate 1 **100%**）全數通過。

- [x] **IB1｜首屏「一句話起占」智慧分流入口＋跨頁推薦橫幅（`index.html`、`js/app.js`、`css/style.css`）**
- [x] **IB2｜文王六爻「三步單屏焦點引導（Stepper）」＋熟手雙軌切換與事件委派（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**
- [x] **IB3｜六爻結果頁「互動漸進揭曉＋點爻即解」（`js/liuyao-ui.js`、`css/style.css`）**
- [x] **IB4｜紫微斗數「十二時辰互動點選盤＋生辰預填與清空雙向同步」（`index.html`、`js/app.js`、`js/persona.js`、`js/chart-overlay.js`、`css/style.css`）**
- [x] **IB5｜梅花快占「互動精修＋時間/數字/字數即時防呆與空狀態事件委派」（`index.html`、`js/app.js`、`css/style.css`、`build.mjs`）**
- [x] **IB6｜方案 B 互動驗收測試＋Build Gate 與 Bundle 體積守門（`tests/smoke-interactive-b.test.js`、`npm run verify`）**

---

## 已歸檔基礎基線（保留供 `generate-status.mjs` 階段統計用）

- [x] **B1｜狀態引擎升級方案 B 黃金門檻（`scripts/generate-status.mjs`）**
- [x] **B2｜戰情室預設門檻與「目標實際起卦人數」欄位（`dashboard.html`）**
- [x] **B3｜首屏 4 卡對稱排版、關卡驗真與 Umami `castDepth` 同步（`dashboard.html`）**
- [x] **B4｜跨裝置免污染測試連結 `?ignore_self=1`、`cleanUrl` 與失敗可選取降級框（`index.html`、`js/analytics.js`、`dashboard.html`）**
- [x] **B5｜戰情室 375px 多端適配與 `/api/traffic` 降級引導打磨（`dashboard.html`）**
- [x] **B6｜補齊 4 欄排版、cleanUrl、`computeEffectiveStatus` 執行期測試與 Static Build Gate（`tests/roadmap-b-funnel.test.js`）**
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
