# 上市產品成熟度驗收儀表板（方案 B｜漏斗緩衝破關黃金門檻）

- **當前輪次**：Round 2 最終驗收通過（結案）
- **最新總分**：**9.45 / 10.0**（目標 `>= 9.0 / 10.0`，所有維度 `>= 1.7 / 2.0`，零上市紅線）
- **上市紅線狀態**：🟢 零上市紅線（`npm run verify` **20 檔 / 747 項測試全綠通過**、`dist/bundle.js` **784.1 KB < 800 KB**、硬編碼網域 **0 處**、無死按鈕與未處理異常）
- **五維度最終評分**：
  1. 核心價值與業務閉環：`1.90 / 2.0`（Gate 2/3 升級為方案 B `30/12/1.5/20%` 與 `80/30/1.8/25%`，串接 `castDone.visitors`/`rate` 與 Umami `castDepth` 回退）
  2. 視覺工藝與品牌信任感：`1.90 / 2.0`（桌機 `.kpi-grid` 改 `repeat(4, minmax(0, 1fr))`、960px 雙欄與 720px 單欄對稱佈局，嚴守黑金 Token）
  3. 微互動與多端適配體驗：`1.85 / 2.0`（`cleanUrl` 相容 `/dashboard` 與 `.html`、複製失敗展開 `#mobile-link-fallback` 可全選輸入框、375px 零溢位）
  4. 極端邊界與防呆韌性：`1.90 / 2.0`（`?ignore_self=1` 寫入後保留 hash 並清除參數、`/api/traffic` 區分降級原因與重試、`computeEffectiveStatus` 執行期驗證）
  5. 商業細節與上市合規度：`1.90 / 2.0`（全繁體台灣用語、首屏顯示「實際起卦人數（防路人）」與本機純淨度狀態）

---

## 最終【上市成熟度驗收報告】（方案 B｜v5.5 結案）

- **結案歸檔**：`B1`–`B6` 完整紀錄已歸檔至 [docs/task-archive.md](file:///Users/liangzhiwei/Documents/VIbe%20Coding/%E7%AE%97%E5%91%BD/docs/task-archive.md)。
- **自動化驗證**：`npm run verify`（`vitest run` **20 files, 747 passed**、`dist/bundle.js` **784.1 KB**、`dist/sw-bundle.js` **1.7 KB**、Gate 1 **100%**) 全數通過。

- [x] **B1｜狀態引擎升級方案 B 黃金門檻（`scripts/generate-status.mjs`）**
- [x] **B2｜戰情室預設門檻與「目標實際起卦人數」欄位（`dashboard.html`）**
- [x] **B3｜首屏 4 卡對稱排版、關卡驗真與 Umami `castDepth` 同步（`dashboard.html`）**
- [x] **B4｜跨裝置免污染測試連結 `?ignore_self=1`、`cleanUrl` 與失敗可選取降級框（`index.html`、`js/analytics.js`、`dashboard.html`）**
- [x] **B5｜戰情室 375px 多端適配與 `/api/traffic` 降級引導打磨（`dashboard.html`）**
- [x] **B6｜補齊 4 欄排版、cleanUrl、`computeEffectiveStatus` 執行期測試與 Static Build Gate（`tests/roadmap-b-funnel.test.js`）**

---

## 已歸檔基礎基線（保留供 `generate-status.mjs` 階段統計用）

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
