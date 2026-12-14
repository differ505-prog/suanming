# 上市產品成熟度驗收儀表板（文王六爻 3 幕漸進單焦點互動流 `SF1`–`SF5`）

- **當前輪次**：Round 3 最終驗收通過（結案）
- **最新總分**：**9.40 / 10.0**（目標 `>= 9.0 / 10.0`，所有維度 `>= 1.7 / 2.0`，零上市紅線）
- **上市紅線狀態**：🟢 零上市紅線（`npm run verify` **21 檔 / 797 項測試全綠通過**、`dist/bundle.js` **781.5 KB < 800 KB**、全頁 `<div>` 開閉平衡 `185:185`、硬編碼網域 **0 處**）
- **五維度最終評分**：
  1. 核心價值與業務閉環：`1.90 / 2.0`（1a 十大主題卡＋熱門範例 1 鍵直達搖卦、1b 單焦點問事、Step 2 定念摘要條＋沉浸搖銅錢）
  2. 視覺工藝與品牌信任感：`1.85 / 2.0`（嚴守 `docs/DESIGN_SYSTEM.md` 黑金 Token、4/8px 網格、全站字級 >= `0.75rem`、微淡入過渡）
  3. 微互動與多端適配體驗：`1.85 / 2.0`（手機 2 欄／桌機 3 欄卡片、>= 44px 熱區、`Enter` 直進搖卦、點 Step 1 回 1a、無障礙支援 `prefers-reduced-motion`）
  4. 極端邊界與防呆韌性：`1.90 / 2.0`（非感情場景隱藏性別快捷、空問題不阻擋、「切換完整表單」雙軌自動展開進階設定）
  5. 商業細節與上市合規度：`1.90 / 2.0`（全繁體台灣決策輔助微文案、零新增 npm 套件、原生 `<button type="button">` 無新增 inline `onkeydown`）

---

## 最終【上市成熟度驗收報告】（文王六爻 3 幕漸進單焦點｜v5.7 結案）

- **結案歸檔**：`SF1`–`SF5` 完整紀錄已歸檔至 [docs/task-archive.md](file:///Users/liangzhiwei/Documents/VIbe%20Coding/%E7%AE%97%E5%91%BD/docs/task-archive.md)。
- **自動化驗證**：`npm run verify`（`vitest run` **21 files, 797 passed**、`dist/bundle.js` **781.5 KB**、`dist/sw-bundle.js` **1.7 KB**、Gate 1 **100%**）全數通過。

- [x] **SF1｜第 1 幕（選主題）：10 大主題大卡片網格＋點範例 1 鍵直達搖卦（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**
- [x] **SF2｜第 2 幕（寫問題定念）：單焦點輸入＋感情性別快捷二選一＋角落進階微調（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**
- [x] **SF3｜第 3 幕（全屏銅錢主舞台）：頂部定念摘要條＋隱藏干擾＋沉浸搖卦（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**
- [x] **SF4｜視覺與多端工藝打磨：黑金 Token、4/8px 網格、>= 44px 熱區與 `prefers-reduced-motion`（`css/style.css`）**
- [x] **SF5｜自動化驗收測試＋DOM 平衡守門＋Build Gate（`tests/smoke-interactive-b.test.js`、`npm run verify`）**

---

## 已歸檔基礎基線（保留供 `generate-status.mjs` 階段統計用）

- [x] **IB1｜首屏「一句話起占」智慧分流入口＋跨頁推薦橫幅**
- [x] **IB2｜文王六爻「三步單屏焦點引導（Stepper）」＋熟手雙軌切換**
- [x] **IB3｜六爻結果頁「互動漸進揭曉＋點爻即解」**
- [x] **IB4｜紫微斗數「十二時辰互動點選盤＋生辰雙向同步」**
- [x] **IB5｜梅花快占「互動精修＋即時防呆與空狀態事件委派」**
- [x] **IB6｜方案 B 自動化驗收與 Build Gate**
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
