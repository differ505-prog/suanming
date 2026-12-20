# 上市產品成熟度驗收儀表板（八字四柱 `BZ1`–`BZ11` ＋ 六爻 `YA1`–`YA8`）

- **當前輪次**：Round 3 最終驗收通過（結案）
- **最新總分**：**9.35 / 10.0**（目標 `>= 9.0 / 10.0`，所有維度 `>= 1.85 / 2.0`，零上市紅線）
- **上市紅線狀態**：🟢 零上市紅線（`npm run verify` **24 檔 / 918 項測試全綠通過**、prod `dist/bundle.js` **717.5 KB < 800 KB**、audit **720.0 KB < 800 KB**、正式版零稽核外洩、全頁 `<div>` 開閉平衡 `204:204`、零新依賴）
- **五維度最終評分**：
  1. 核心價值與業務閉環：`1.90 / 2.0`（六爻 `YA8` 月令加權與副用神兼忌神修正；八字月干計分、旬空、刑沖合會無誤判、NOAA 真太陽時跨日重排、大運流年十神、紫微合參、AI Prompt 統一接入 `withBuildTimeAuditLoop`）
  2. 視覺工藝與品牌信任感：`1.85 / 2.0`（黑金膠囊分段控制、四柱主表＋詳細收合、單條五行橫向堆疊長條去 `%`、刑沖合會標籤與大運金色高亮）
  3. 微互動與多端適配體驗：`1.85 / 2.0`（44px 觸控區、方向鍵與 `aria-live`、農曆即時對照、解讀 3–5 行白話帶主題跳六爻、375px 無溢位、`prefers-reduced-motion`）
  4. 極端邊界與防呆韌性：`1.90 / 2.0`（2/30 與未來日期即時攔截、時辰未定不偷算命宮／身宮與大運、跨午夜整分鐘進位無 `23:60`、同支不誤判相害）
  5. 商業細節與上市合規度：`1.85 / 2.0`（重字與六爻術語錯用清零、去宿命論、零新依賴、完整歸檔 [docs/task-archive.md](docs/task-archive.md)）

---

## 最終【上市成熟度驗收報告】（六爻 `YA1`–`YA8` ＋ 八字四柱 `BZ1`–`BZ11`｜v6.1 結案）

- **結案歸檔**：`YA1`–`YA8` 與 `BZ1`–`BZ11` 完整細節已歸檔至 [docs/task-archive.md](docs/task-archive.md)。
- **自動化驗證**：`npm run verify`（`24 files, 918 passed`、prod `717.5 KB`、audit `720.0 KB`、Gate 1 `100%`）全數通過。

- [x] **YA1–YA8｜六爻中層因果與仲裁精修（三合作用層、臨月建分流、旬空分流、層級加權淨分修正、明日同源事件陣列、副用神兼忌神恢復）**
- [x] **BZ1｜命盤內分段控制（`[ 紫微斗數 ] [ 八字四柱 ]`，44px／`9999px`／方向鍵／記憶偏好）**
- [x] **BZ2｜生辰輸入與不確定性處理（時辰未定不偷算命宮／身宮、攔截未來日期、農曆即時對照）**
- [x] **BZ3｜八字計算層 `js/bazi.js`（`tyme4ts` 零新依賴、四柱／十神／藏干／長生／納音／旬空／節氣邊界）**
- [x] **BZ4｜可審計規則層 `js/bazi-rules.js`（月干計分、旺衰、喜用、刑沖合會含半合／拱合精準判定、去偽精確 `%`）**
- [x] **BZ5｜結果頁 UI（詳細四柱收合、單條五行堆疊長條、3–5 行白話解讀＋帶主題跳六爻）**
- [x] **BZ6｜全狀態與無障礙（骨架屏、空狀態、2/30 與未來日期防呆、鍵盤導覽、375px 無溢位）**
- [x] **BZ7｜微文案、合規與 AI Prompt 閉環收編（`js/prompt.js` `buildBaziPrompt` 接入 `withBuildTimeAuditLoop`，帶入真太陽時與紫微合參）**
- [x] **BZ8｜數值級回歸測試與雙建置門禁（`24 檔 / 918 項` 全綠、prod `717.5 KB` / audit `720.0 KB`）**
- [x] **BZ9｜真太陽時（NOAA 均時差、先校正含跨午夜重排四柱與大運、無 `23:60`、未填經度標「以標準時計算」）**
- [x] **BZ10｜大運／流年互動（大運與流年均附當年十神、鍵盤操作與 `aria-live` 更新摘要）**
- [x] **BZ11｜紫微 × 八字合參模式（獨立合參區塊、3 條交叉洞見與各自依據）**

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
