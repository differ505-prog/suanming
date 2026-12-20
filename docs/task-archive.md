# 已驗收任務歸檔 (Task Archive)

> 本檔案紀錄所有通過上市總監驗收（`[x]`）的任務歷史。

## v4.0 商業上市成熟度驗收（Round 4 達標：9.3 / 10.0）

- [x] **T1｜清除上市紅線 Bug 與工程防呆**：補齊 `window` 事件綁定、`snoozeReminder` 匯入、`iztro` 性別正規化（`'m'/'f'`→`'男'/'女'`）、`getCrossReading` 結構化回傳（14 主星繁體全覆蓋）、場景標籤映射與 `sw.js` 快取路徑修正。
- [x] **T2｜導入 `tyme4ts` 與正統梅花易數引擎**：以 6-bit 卦碼重建完整 64 卦、農曆年支月日時起卦、一鍵「帶入當下時辰」、真互卦（234/345）、真變卦（XOR）、五行體用 5 級生剋，並於今日頁整合真實農曆干支與老黃曆宜忌。
- [x] **T3｜新增正統「周易六爻（文王卦）」三枚銅錢互動起卦**：實作逐次手動搖卦與一鍵連搖六次、京房八宮納甲、世應、六親、六獸、旬空、動變卦與依場景自動取用神，並折疊進階專業納甲卦盤。
- [x] **T4｜導入 `motion` 動效、Web Audio 聲效與去原生彈窗**：打造銅錢 3D 翻轉動效與靜音開關，全面以黑金 Toast 與鍵盤無障礙 Modal 取代 `alert`/`prompt`/`confirm`，依 `DESIGN_SYSTEM.md` 提亮對比度與 `>= 44px` 觸控熱區。
- [x] **T5｜紫微三方四正 SVG 連線與 `modern-screenshot` 高清圖卡**：升級 12 宮點擊動態三方四正 SVG 連線與高亮，修正 `decadal.range` 真實大限歲數，並以 `modern-screenshot` 取代 `html2canvas`。
- [x] **T6｜擴充確定性解讀與「一鍵複製防幻覺 AI 深度解卦 Prompt」**：支援梅花、六爻與紫微完整命盤結構化 Prompt 複製與折疊預覽，並擴充全 6 場景語氣金句庫。
- [x] **T7｜商業細節打磨與 `vitest` 自動化測試**：補齊 SEO/OG Meta、`og-image.svg`、頁尾免責聲明與 5 個測試檔共 223 項測試全綠燈通過。
- [x] **R3｜修復紫微命盤 12 格對照（繁體 `'醜'`）、大限分頁預設顯示與 `openPalaceDetail` 宮位精準比對**。
- [x] **R4｜修正 `js/chart-overlay.js` 相容繁體地支 `'醜'` 與 `'丑'`，確保 12 宮點擊三方四正連線無斷裂並通過單元測試**。

## v4.1 東方墨韻「去 AI 感」升級驗收（達標：9.7 / 10.0，視覺去 AI 感 9.3 / 10.0）

- [x] **A1–A2｜`lucide` + `roughjs` 與真實六爻/64 卦 SVG 引擎**：新增 `js/hexagram-svg.js`（標準陽實線、18% 斷線陰爻、朱砂紅 `#b83b3b` 動爻 `○`/`✕`、完整 64 卦 Unicode `䷀`–`䷿`）與 `tests/hexagram-svg.test.js`。
- [x] **A3–A4｜本卦→變卦並列 SVG 與外圓內方雙面古銅錢**：清除 `▅▅` 錯誤符號，改為真實水墨 SVG 卦象與雙面 3D 翻轉古銅錢（正面字面、背面雲紋、真實正反面落地標示）。
- [x] **A5–A7｜全站零 Emoji、紙墨質感、霞鶩文楷與去 AI 腔文案**：以 `js/icons.js` 19 枚極細線向量圖示取代全站 Emoji，加上四面板朱砂方印（曆/占/爻/命）、宣紙微噪點、古籍細雙線內框、去 AI 腔微文案與新版 1080×1350 分享圖卡。
- [x] **R5｜修正六爻三錢法少陰(8)/老陰(6)動靜反置 Bug**：對齊周易三錢法標準（`老陽=9 動`、`少陽=7 靜`、`少陰=8 靜`、`老陰=6 動`），並補齊 `castLiuYao` 整合測試（233/233 全數通過）。


## v4.2 商業上市成熟度全自動閉環驗收（Round 3 達標：9.6 / 10.0）

- [x] **L1｜六爻互動與紀錄閉環修復**：修正「搖一爻」誤傳 `PointerEvent` 跳過 620ms 銅錢翻轉動畫；`renderResult()` 改回傳布林避免排盤失敗誤報成功；六爻結果同步寫入 `storage.js` 打通儀表板紀錄閉環；統一 `copyToClipboard` 降級並替 `#ly-share-btn` 加上 Loading 防連點鎖。
- [x] **L2｜早子時 `0` 時與人物系統修復**：修正 `parseInt(...) || 12` 吃掉早子時 `0` 時並補齊日期時辰驗證；修復新增人物步驟 3 `mingStars` 物件陣列印出 `[object Object]`；全站清除殘留系統 Emoji 並保護頂部 Lucide SVG 頭像；修復 `buildMinorStarsPanel` 物件陣列去重；放寬出生年上限至 `2026`、人物切換強制重填命盤表單並防止認領人格卡按鈕重複插入。
- [x] **L3｜資料清除、儀表板計數與空狀態 CTA**：`clearAll()` 一併清除 `suanming_events` / `suanming_checkin` 並重設記憶體狀態與今日面板；修正 `totalUses` 重複加總埋點；補齊引導式空狀態雙按鈕 CTA；統一繁體「凶」、複盤天數「3天」、剪貼簿降級與 `#mh-share-btn` Loading 鎖。
- [x] **L4｜CSS 設計系統對齊與響應式打磨**：修復 4 個未定義 CSS 變數（`--radius-md`/`--text-secondary`/`--bg-elevated`/`--bg-deep`）；移除 `.btn-secondary` 全域 `margin-top: 16px` 並調高 WCAG AA 對比度；統一 5 個關閉鈕為 `44×44` 正圓觸控熱區；收斂發光陰影與色票 Token；手機斷點隱藏鍵盤提示並收緊命盤格距。
- [x] **L5｜無障礙鍵盤互動與快捷鍵修正**：放行 `Cmd/Ctrl/Alt` 瀏覽器快捷鍵並避免 Modal 開啟時誤切分頁；`Esc` 統一關閉最上層 Modal；`#persona-indicator` 改 `<button>` 並同步 `aria-expanded`；修復 `for="ly-date"` → `for="ly-year"`；為宮位卡、主星卡、人物項目與 3 個 Modal 補齊 `role` / `tabindex` / `Enter` / `Space` 與 `aria-label`；補齊 `e.target instanceof HTMLElement` 防禦修正 `e.target.matches` 執行期錯誤。
- [x] **L6｜商業上市細節收尾**：更新 `manifest.json` 品牌為「玄機決策所」三引擎正式規格；`sw.js` 升級 `suanming-v7` 並補快取 `/favicon.svg` 與 `/og-image.png`；修正 `js/prompt.js` 梅花陰爻為 `▅ ▅ 陰`。
- [x] **R2-1｜梅花圖卡鈕 SVG 保留與儀表板鍵盤操作**：`#mh-share-btn` Loading 鎖改以 `innerHTML` 保存還原保留 Lucide SVG 圖示；儀表板主星卡補齊 `role="button" tabindex="0"`、`Enter/Space` 與 `escapeHtml` 防 XSS。
- [x] **R2-2｜全站 `< 12px` 字級清零與 `.palace-hua` 去重**：調升 `index.html:149,230,485`、`js/app.js:235` 與 5 處 CSS 字級至 `0.75rem`（12px），移除重複 `.palace-hua` 覆蓋規則；新增 `tests/smoke-round1.test.js` 共 50 項回歸測試，全專案 **283 / 283 通過**。


## v4.3 極致低摩擦力卜卦升級驗收（Round 3 達標：9.5 / 10.0）

- [x] **LF1｜六爻「先問後搖」＋起卦時間預設收合＋搖滿後即時重算**：將場景／問題與 4 枚快選提問晶片提前至銅錢區上方，時間 4 格收合至 `<details class="ly-time-details">` 並同步動態摘要；搖滿 6 爻後變更場景或時間靜默重算用神與摘要（不重複寫入問事紀錄／埋點），改問題即時更新匯出預覽。
- [x] **LF2｜梅花「零填表 1 鍵起卦」減法優化**：將時間 4 格收進 `<details class="mh-time-details">` 並顯示實時摘要；補上 4 枚梅花快選提問晶片；主 CTA 優化為「靜心起卦（輕點即出・長按聚氣）」，起卦後平滑捲動至結果區。
- [x] **LF3｜首屏「3 秒直達起卦」置頂＋跨 App 一鍵直達 AI**：首頁今日面板頂部置入 `.today-quick-section` 快占條；新增 `js/ai-quick-link.js`，梅花與六爻結果區皆提供「複製並開 ChatGPT / Gemini ↗」一步直達按鈕。
- [x] **LF4｜六爻按鈕層級聚焦、樣式統一與回歸測試**：雙主視覺並列「搖一爻」與「一鍵連搖六次 · 約 1 秒」，重置退為 `.btn-ghost .ly-reset-btn`；補齊快選晶片與折疊框樣式（手機 44px 熱區、全站 `>= 12px`）；新增 `tests/smoke-low-friction.test.js`。
- [x] **LF-R2｜消除六爻匯出過期閉包＋行動瀏覽器彈窗攔截降級提示**：六爻匯出與直開 AI 改以 `getLiveQuestion()` 即時讀取 `#ly-question`；兩引擎依 `openExternalAi(url)` 回傳值在 Safari／行動瀏覽器阻擋彈窗時顯示降級引導 Toast；全專案 **8 files / 328 tests 全數通過**。


## v4.4 方案 A：梅花易數正名＋雙卜法差異引導驗收（Round 2 達標：9.5 / 10.0）

- [x] **MH1｜梅花易數全站正名**：導覽列 `決策 → 梅花`（保留 `data-mode="decision"` 相容）、朱砂方印 `占 → 梅`（曆/梅/爻/命一眼對應）、面板標題 `梅花易數 · 快速起卦`、結果標題 `梅花卦象結果`、佔位引導與快捷鍵 `D 梅花` 全數對齊。
- [x] **MH2｜雙卜法一句話差異引導＋`/#meihua` 直達路由**：首屏快占條與 `.mh-intro` / `.ly-intro` 清晰對照「梅花＝3 秒快看直覺方向」與「六爻＝銅錢深看局勢與用神旺衰」；`js/app.js` 新增 `HASH_ALIASES = { meihua: 'decision' }`，同時相容 `/#meihua` 與 `/#decision`。
- [x] **MH3｜樣式一致化與回歸測試**：`.mh-intro` 與 `.ly-intro` 共用設計系統樣式，順帶將 `.ai-prompt-fallback-text` 與 `.ai-prompt-preview-text` 升至 `0.75rem`（12px）；新增 `tests/smoke-meihua-naming.test.js`（20 項，含 JSDOM `#meihua` 直達實測），全專案 **9 files / 348 tests 全數通過**。


## v4.5 手機友善與 iOS 實機極致優化驗收（Round 2 達標：9.5 / 10.0）

- [x] **MB1｜根治 iOS Safari 16px 自動縮放＋純數字鍵盤＋全面屏安全區**：手機斷點表單輸入與 `js/ui.js` Modal 輸入全數提升至 `1rem`（16px）；`index.html` 所有 `<input type="number">` 補上 `inputmode="numeric"`；全域按鈕／連結／折疊頭加 `touch-action: manipulation`；`.app`、`.nav`、`.share-preview-sheet` 完整適配 `env(safe-area-inset-top / bottom)`。
- [x] **MB2｜單手拇指底部固定 Tab Bar＋切頁自動回頂**：手機斷點將現有 `.nav` 無痛轉為毛玻璃底部固定列（零重複 DOM、`.nav-btn` 縱排 `48px` 高），並收緊 `.app-header` 釋放首屏高度；`js/app.js` `switchMode` 於 `<= 640px` 自動平滑回捲頂部（桌機不受影響）。
- [x] **MB3｜紫微十二宮 375px 窄屏防擠壓與水平零溢位**：手機斷點設 `overflow-x: hidden`、收緊 `.input-section` 與 `.palace-card` 內距，隱藏 `.palace-extra-hint` 釋放 4×4 格空間（點擊宮位仍於 Modal 完整呈現三層星曜）。
- [x] **MB4｜行動端回歸測試與 Build Gate**：新增 `tests/smoke-mobile-ux.test.js`（26 項，含 JSDOM 390px vs 1280px 切頁回頂實測），全專案 **10 files / 374 tests 全數通過**。


## v4.6 方案 A：記憶慣用 AI 單一主按鈕＋三引擎統一驗收（Round 3 達標：9.6 / 10.0）

- [x] **AI1｜升級 `js/ai-quick-link.js` v2.0**：新增 `PREFERRED_AI_KEY`、`getPreferredAi()`、`setPreferredAi()`（白名單防呆＋`localStorage` 隱私模式降級＋`preferredAiChanged` 跨引擎事件同步）、`buildAiLaunchUrl()`（ChatGPT `<= 2000` 字安全 `?q=` 自動預填、超長回退首頁；Gemini 固定網址搭配剪貼簿）與 `syncPreferredAiSection()` / `buildPreferredAiHtml()` 共用控制器。
- [x] **AI2｜梅花與六爻接入「記憶慣用 AI 單一主按鈕」**：首次顯示對稱雙選一（ChatGPT ↗｜Gemini ↗）＋下方純複製鈕；點過一次即記住，回訪時 3 鈕縮為 1 顆專屬主鈕（如「一鍵送去 Gemini 解讀 ↗」）＋低調「切換其他 AI ▾」切換列。
- [x] **AI3｜紫微命盤同步補齊**：`js/app.js` 為紫微補齊 `data-target="ziwei"`、`handleZiweiAiQuickLink()`、`syncZiweiPreferredAi()` 與 `latestZiweiPrompt` 快取，與梅花／六爻共用同一份慣用 AI 記憶與剪貼簿／彈窗雙降級。
- [x] **AI4｜樣式與回歸測試**：`css/style.css` 新增 `.ai-preferred-wrap` / `.ai-preferred-cta` / `.ai-pref-switch-row` / `.ai-pref-switch-btn` / `.ai-other-options.is-collapsed` / `.ai-copy-only-btn`；新增 `tests/smoke-ai-preference.test.js`。
- [x] **AI-R2｜修復 Round 2 攔截之 2 項紅線死按鈕與按鈕順序**：移除對 `.ai-quick-links` 加 `hidden` 確保「切換其他 AI ▾」展開後雙按鈕可見可切；`syncLiuYaoPreferredAi` 與 `syncZiweiPreferredAi` 支援無參數跨事件重綁（自動退回 `state.lastResult`＋即時 `#ly-question` 與 `latestZiweiPrompt`）；統一三引擎雙主鈕在上、純複製鈕在下；全專案 **11 files / 422 tests 全數通過**。


## v4.7 每日能量卡真個人化閉環驗收（Round 2 達標：9.6 / 10.0）

- [x] **EC1｜打通「認領主星／排紫微盤 → 人物檔案 → 能量卡」資料同步斷層**：`js/storage.js` `saveUserBirthData()` 同步更新預設人物檔案 `p_self`；`js/card.js` 新增 `getActiveMingStar()`（`profiles` 優先、`userBirthData` 兜底）並統一驅動 `getDailyVibe()` 與 `getPersonaSeed()`；`js/app.js` `#claim-close` 認領完畢立刻重抽專屬卡片並移除認領入口鈕。
- [x] **EC2｜補齊完整紫微 14 主星（「天相」「天梁」）＋「主星五行 × 今日流日」動態幸運色**：`js/card.js` 補齊標準 14 主星 `STAR_ORDER`、`STAR_COLOR_MAP` 與五行歸屬，`js/storage.js` 補齊 `'天相'`（`#4b87a8`）與 `'天梁'`（`#b89352`）DNA；依主星五行與流日五行（`比和 / 相生 / 洩秀 / 受壓 / 求財`）動態選出調和幸運色與專屬白話 `dailyTip`，不再 365 天鎖死同色。
- [x] **EC3｜能量卡前端呈現專屬流日提示與更新認領文案**：`js/app.js` 於 `.vibe-info` 下方渲染 `.vibe-tip` 專屬流日提示，並更新認領按鈕文案為「認領你的命宮主星，解鎖專屬每日能量卡」；`css/style.css` 新增 `.vibe-tip` 樣式（`0.75rem`、`var(--accent)`）。
- [x] **EC4｜新增回歸測試與 Build Gate 驗證**：新增 `tests/smoke-energy-card.test.js`（8 項實測，涵蓋 14 主星全覆蓋、跨 5 天動態變色、斷層同步與 `.vibe-tip` DOM 渲染），全專案 **12 files / 431 tests 全數通過**。


## v4.8 跨裝置同步 ＋ v5.0 六爻核心 ＋ 專案指揮室驗收（Round 2 達標：9.55 / 10.0）

- [x] **CS1｜本機舊資料自癒與 14 主星補全**：`js/storage.js` `selfHealDefaultProfile()` 自動將 `userBirthData`（如武曲坐命）回補至空 `p_self`；`js/persona.js` 補上主星 fallback 顯示與 `天相` / `天梁` 主題。
- [x] **CS2｜零後端隱私安全 `#sync=` 同步連結＋離線 `uqr` SVG QR 碼**：`js/sync.js` 使用 URL Hash `#sync=` ＋ 精簡短鍵壓縮（單人武曲坐命連結 `<= 240 bytes`）、`mode='replace'` 明確合併更新主命盤並保留問事紀錄；`js/qr.js` 採用純 ESM 輕量 `uqr` 本地繪製 ISO-18004 SVG（禁用外部 QR API，`dist/bundle.js` 控制於 `793.4 KB < 800 KB`）。
- [x] **CS3｜同步入口 UI ＋ JSON 備份匯入**：人物面板與紀錄頁新增「同步到手機」Modal（QR 碼＋一鍵複製連結）與無命盤引導；`js/storage.js` `importJSON()` 支援檔案驗證與 `records`/`profiles`/`reflections` 去重合併。
- [x] **CS4｜跨裝置同步測試**：新增 `tests/smoke-cross-device-sync.test.js`，驗證自癒回補、短連結與離線 QR SVG、惡意 payload 與毀損 JSON 拒收、`replace` 模式更新主命盤兼保留問事紀錄、`clearSyncHash()` 清除網址列。
- [x] **LY1｜六爻核心拆分＋修復 B1–B4 ＋ 23:00 晚子時換日**：拆出 `js/liuyao-core.js` 與 `js/liuyao-rules.js` 並維持 `js/liuyao.js` 相容匯出；修復變爻六親用本卦宮五行（B1）、月支＋日支旺衰（B2）、完整 6 組六沖/六合與月破/日破/暗動（B3）、Prompt 由上而下爻序（B4），並改用 `sixtyCycleHour.getEightChar()` 正確處理 23:00 晚子時與節氣切月建。
- [x] **LY2｜飛伏神、四神角色、用神多現與感情性別區分**：僅本卦缺位六親掛載本宮首卦伏神（如《火山旅》缺父母/官鬼），依日月生扶與飛伏生剋判定出伏；標記用神/原神/忌神/仇神/閒神；支援「女看官鬼／男看妻財」感情切換。
- [x] **LY3｜變爻五大作用與五層結構化因果流**：實作回頭生、回頭剋（`OVERCOMES[toEl] === fromEl`）、回頭合、回頭沖、化進神、化退神、化空、化破、化墓、化絕，並輸出 `日辰→暗動→動爻→變爻→伏神` 因果流。
- [x] **LY4｜六爻結果頁專業排盤與零幻覺 AI Prompt**：`js/liuyao-ui.js` 展開區完整顯示干支五行六親、變爻、伏神、四神角色、375px 橫滑護欄與因果流；`js/prompt.js` 結構化注入完整盤面與因果事實。
- [x] **LY5｜《增刪卜易》黃金對照測試集**：新增 `tests/liuyao-orthodox.test.js`（90 項實測，含 64 卦全覆蓋、40 組跨宮變爻、飛剋伏出伏/受阻對照與 23:00 換日/立春切月）。
- [x] **DB1–DB3｜自動數據採集腳本＋Stage-Gate 指揮室**：`scripts/generate-status.mjs` 自動採集 `task.md` / `git` / Bundle / 模組 / 硬編碼網域探針與 Umami 零外洩插槽；`dashboard.html` 純 SVG 呈現 NOW 焦點卡與 Gate 1–4 解鎖流（雙路徑容錯載入 `./project-status.json` 與 `dist/project-status.json`，`package.json` `"build"` 自動產生）；新增 `tests/dashboard-status.test.js`（47 項），全專案 **15 files / 608 tests 全數通過**。


## v5.1–v5.4 六爻全面升級 ＋ 旗艦視覺工藝（Round 3 達標：9.55 / 10.0）

- [x] **V51-0｜Bundle 體積優化前置護欄（`build.mjs`）**：透過 esbuild plugin 剔除 `iztro` 未使用的 4 套外語語系，將 `dist/bundle.js` 壓在 `780.4 KB < 800 KB` 且新增建置超限守門。
- [x] **V51-1｜洋蔥高階斷法核心（`js/liuyao-advanced.js` ＋ `js/liuyao.js`）**：補齊六沖／六合／變局、進階三合局（真三合／借日月／虛一待用）、地支三刑、反伏吟、真空／假空與日／動／化／隨鬼入墓。
- [x] **V51-2｜應期推算 ＋ 十二長生 ＋ 10 大神煞 ＋ 卦身世身 ＋ 全 64 卦周易卦爻辭**：獨立 `tianyi`（天乙貴人）與 `tianyiMed`（天醫）、修復 56/64 非純卦 `resolveClassicName` 與 `guaci` 原文回傳、清除英文殘留。
- [x] **V52-1｜4 合 1 起卦入口（`js/liuyao-core.js` ＋ `index.html` ＋ `js/liuyao-ui.js`）**：新增三數起卦（1–999＋隨機）、時間轉六爻（預設預填當下時間＋23:00 換日）與手動真銅錢（6/7/8/9），完整保留既有銅錢流程。
- [x] **V52-2｜10 大實戰主題矩陣 ＋ 代占 ＋ 智慧推薦 ＋ 30 組垂象庫（`js/liuyao-scenarios.js`）**：實作 10 大主題 36 細項（含健康／官司合規免責）、5 種代占對象、問句關鍵字一鍵推薦與 30 組六獸×六親白話垂象庫，同步解鎖 Gate 2 100%。
- [x] **V53-1｜雙視圖卦盤 ＋ 互動因果流篩選 ＋ 免費六維全解 ＋ 事後應驗覆盤（`js/liuyao-dimensions.js` ＋ `js/liuyao-ui.js`）**：支援「白話簡盤／傳統全盤」切換、因果流五層過濾、六維免費全解與一鍵應驗覆盤。
- [x] **V53-2｜深層防幻覺 AI Prompt 與紫微雙引擎合參（`js/prompt.js`）**：新增 10 條防幻覺守則（18 條全編）、格局／應期注入與紫微本命交叉印證。
- [x] **V54-1｜旗艦視覺工藝與 14 主星 9:16 限動圖卡邊框（`css/style.css` ＋ `js/share-card.js`）**：維持 `1080×1920` 安全區與 `scale: 1`，新增 14 主星五行微光邊框與四角極簡金線回紋 SVG 角飾。
- [x] **V54-2 & R2-1–R2-2｜回歸測試與紅線收斂**：修復匯出預覽同步與 `buildSummary` 應爻位置（消滅 `undefined`）；新增 `tests/liuyao-v51-v54.test.js`（74 項），全站 **17 files / 689 tests 全綠通過**。


## v5.5 方案 B｜漏斗緩衝破關黃金門檻（Round 2 達標：9.45 / 10.0）

- [x] **B1｜狀態引擎升級方案 B 黃金門檻（`scripts/generate-status.mjs`）**：Gate 2 升級為 `30 訪客 / 12 實際起卦人 / 1.5 次深度 / 20% 轉換`，Gate 3 升級為 `80 訪客 / 30 實際起卦人 / 1.8 次深度 / 25% 轉換`，新增 `clampPercent()` 與 Umami `castVisitors` / `castDepth` 統計。
- [x] **B2｜戰情室預設門檻與「目標實際起卦人數」欄位（`dashboard.html`）**：更新 `DEFAULT_GATE2` / `DEFAULT_GATE3`、preset 按鈕與 `#goal-casters` 欄位並納入 `localStorage['suanming_admin_overrides']` 儲存與重設。
- [x] **B3｜首屏 4 卡對稱排版、關卡驗真與 Umami `castDepth` 同步（`dashboard.html`）**：桌機 `.kpi-grid` 改 `repeat(4, minmax(0, 1fr))`（960px 雙欄、720px 單欄），首屏顯示「實際起卦人數（防路人）」與本機純淨度狀態並將 `actual casters` 納入 Gate 2/3 計分。
- [x] **B4｜跨裝置免污染測試連結 `?ignore_self=1`、`cleanUrl` 與降級框（`index.html`、`js/analytics.js`、`dashboard.html`）**：新增 `captureIgnoreSelfFromUrl()`（寫入 `suanming_ignore_self` 並保留 hash 清除參數）、相容 `/dashboard` cleanUrl 清洗與複製失敗展開 `#mobile-link-fallback` 可選取輸入框。
- [x] **B5｜戰情室 375px 多端適配與降級引導打磨（`dashboard.html`）**：補齊 375px 斷點堆疊、`:focus-visible` 焦點環與 `/api/traffic` 降級原因／重試引導。
- [x] **B6｜自動化測試與 Static Build Gate（`tests/roadmap-b-funnel.test.js`）**：新增 38 項測試涵蓋 B1–B6 靜態與 `computeEffectiveStatus` 執行期驗證，全站 **20 files / 747 tests 全綠通過**、`dist/bundle.js` **784.1 KB < 800 KB**。


## v5.6 方案 B｜混合式三步互動引導升級（Round 3 達標：9.45 / 10.0）

- [x] **IB1｜首屏「一句話起占」智慧分流入口＋跨頁推薦橫幅（`index.html`、`js/app.js`、`css/style.css`）**：於今日面板新增 `#today-intent-input`、4 顆生活痛點快選與唯一金色主 CTA `#today-intent-go`（熟手直達三鈕降為 `.btn-secondary`），跳頁後在目標面板頂端顯示 `.intent-handoff-banner` 呈現推薦理由與一鍵「改用另一種」。
- [x] **IB2｜文王六爻「三步單屏焦點引導（Stepper）」＋熟手雙軌切換（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**：新增 `#ly-stepper` 三步膠囊與 `#ly-mode-toggle`（偏好寫入 `localStorage['suanming_ly_mode']`），Step 1/2 同步隱藏外層結果卡片、空問題（選填）不阻擋前進、`#ly-result-area` 事件委派使空狀態連搖先切回 Step 2 顯示銅錢。
- [x] **IB3｜六爻結果頁「互動漸進揭曉＋點爻即解」（`js/liuyao-ui.js`、`css/style.css`）**：六維全解預設展開「結果走向」與「具體行動」，「收合次要」保留核心兩維；傳統盤支援點爻高亮並展開白話垂象與相關因果鏈。
- [x] **IB4｜紫微斗數「十二時辰互動點選盤＋生辰雙向同步」（`index.html`、`js/app.js`、`js/persona.js`、`js/chart-overlay.js`、`css/style.css`）**：以 12 格原生按鈕取代靜態換算文字（支援早子時 `0`、`autoFillChartForm` 預填同步、清空清除高亮與「不確定以午時參考」），同步覆蓋人物 Modal Step 2 並強化十二宮三方四正回饋。
- [x] **IB5｜梅花快占「互動精修＋即時防呆與空狀態事件委派」（`index.html`、`js/app.js`、`css/style.css`、`build.mjs`）**：新增隨機報兩數與 `#mh-time-error` / `#mh-number-error` / `#mh-text-error` 獨立分流清除，去重 `.placeholder`、`#result-area` 事件委派點 `meihua-now` 強制切回 `#type-time` 成卦，移除 `build.mjs` 重複鍵並以 code-splitting 將 `dist/bundle.js` 壓在 `777.9 KB < 800 KB`。
- [x] **IB6｜方案 B 自動化驗收與 Build Gate（`tests/smoke-interactive-b.test.js`、`npm run verify`）**：新增 33 項 JSDOM 實測與靜態護欄，全專案 **21 files / 780 tests 全綠通過**。


## v5.7 文王六爻 3 幕漸進單焦點互動流（Round 3 達標：9.40 / 10.0）

- [x] **SF1｜第 1 幕（選主題）與熱門範例直達搖卦（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**：導引模式下將 Step 1 拆為 `1a`（選主題）與 `1b`（寫問題），動態產生 10 大主題原生按鈕網格（手機 2 欄、桌機 3 欄），點主題切 1b、點熱門範例 1 鍵直達 Step 2 銅錢舞台；保留既有 DOM 順序與完整表單相容性。
- [x] **SF2｜第 2 幕（寫問題定念）與角落進階微調（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**：1b 僅呈現主題膠囊＋`← 換主題`、單行問事輸入框（支援 `Enter` 進 Step 2、空問題不阻擋）、僅感情場景顯示的男/女快捷二選一膠囊與主 CTA「開始搖卦 →」，細項與代占收合於 `#ly-advanced-details`。
- [x] **SF3｜第 3 幕（全屏銅錢主舞台）與雙軌切換（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**：Step 2 頂部顯示定念摘要條 `#ly-cast-context`（附 `← 修改問題` 回 1b）並隱藏 `.ly-intro`；點頂部 Step 1 回到 1a；切至完整表單時自動展開 `#ly-advanced-details` 還原所有欄位。
- [x] **SF4｜黑金工藝與動效打磨（`css/style.css`）**：嚴守 `var(--text)` / `var(--accent)` 等 Token、4/8px 間距與 >= 44px 熱區，加入支援 `prefers-reduced-motion` 的微淡入過渡。
- [x] **SF5｜自動化驗收測試與 DOM 平衡守門（`tests/smoke-interactive-b.test.js`、`npm run verify`）**：新增 14 項 3 幕流、可見性、DOM `<div>` 開閉平衡（`185:185`）與 Build Gate 測試，全站 **21 files / 797 tests 全綠通過**、`dist/bundle.js` **781.5 KB < 800 KB**。

---

## v5.8｜方案 A（戰情室雙口徑＋匯出後二刷引導）＋首屏主問事聚光卡＋新手 6 次搖卦引導（`PA1`–`PA6`，Round 2 驗收 **9.45 / 10.0**）

- **驗收日期**：2026-12-14
- **最終總分**：**9.45 / 10.0**（核心價值 1.95 / 視覺工藝 1.85 / 微互動適配 1.90 / 極端邊界 1.90 / 商業細節 1.85）
- **靜態門禁**：`npm run verify`（21 測試檔 / 813 測試全綠、`dist/bundle.js` 788.1 KB < 800 KB、硬編碼網域 0 處、`index.html` `<div>` 187:187 平衡）
- [x] **PA1｜`/api/traffic` 補算 `postCastExportRate` 與前後期趨勢（`api/traffic.js`）**
- [x] **PA2｜戰情室第 3 張卡雙口徑呈現與前期對齊，消除分母錯覺（`dashboard.html`）**
- [x] **PA3｜AI 匯出成功後輕量「再問下一件事 →」二刷引導（`js/liuyao-ui.js`、`js/app.js`、`css/style.css`）**
- [x] **PA4｜`PA1`–`PA3` 自動化測試與 Build Gate（`tests/traffic-api.test.js`、`tests/smoke-interactive-b.test.js`）**
- [x] **PA5｜首屏主問事聚光卡（Hero Ask Card），反轉主次視覺並移除「選填」（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**
- [x] **PA6｜新手零困惑 6 次搖卦即時倒數、步驟數字圓點與中途保留前爻續搖（`index.html`、`js/liuyao-ui.js`、`css/style.css`）**


## v6.1 六爻引擎閉環除錯（YA1–YA8）＋ 八字四柱雙系統（BZ1–BZ11）驗收（Round 3 達標：9.35 / 10.0）

- [x] **YA1–YA8｜六爻中層因果與仲裁精修**：真三合中神日沖／化墓降級與獨立合局作用層（`YA1`）、臨月建 vs 同氣月扶嚴格分流（`YA2`）、旬空依四神分流文案（`YA3`）、結算表拆自身旺衰與外部受力兩軸＋層級加權淨分修正月令正負號反轉（`YA4`/`YA8`）、明日全維度事件陣列同源＋60 甲子循環（`YA5`/`YA8`）、變爻主從裁決與六沖脫離說明（`YA6`）、副用神兼忌神複合角色標籤恢復（`YA8`），回歸案例 #7–#9 全數通過。
- [x] **BZ1–BZ3｜命盤內雙系統、不確定時辰防呆與八字計算層**：命盤面板頂部加入 `[ 紫微斗數 ] [ 八字四柱 ]` 膠囊切換（44px、`9999px`、方向鍵、記住偏好）；沿用既有 `tyme4ts`（0 新依賴、共用 23:00 換日）輸出四柱、十神、藏干、十二長生、納音、四柱／日柱旬空、農曆對照、節氣邊界與胎元；時辰未定時 `ownSign`/`bodySign` 回傳 `null` 且不排大運、未來日期即時攔截。
- [x] **BZ4｜可審計八字規則層（`js/bazi-rules.js`）**：修正月干計分（月支不重複）、補齊 `analyzeInteractions`（天干五合、地支六合／六沖／三合／半合含中神精準判定／拱合／三刑／自刑／六害且排除同支誤判）、旺衰與扶抑喜用均附 `model`/`appliedRules`/`trace`/`warnings`、五行分佈改計點＋強弱分級（去偽精確 `%`）。
- [x] **BZ5–BZ7｜結果頁工藝、無障礙與 AI Prompt 閉環收編**：四柱主表＋可展開詳細資訊（藏干／十二長生／納音／旬空）、單條五行橫向堆疊長條（`role="img"`＋文字圖例）、3–5 行去宿命論白話解讀＋每段結尾帶主題與問題跳六爻；`buildBaziPrompt` 收編進 `js/prompt.js` 經 `withBuildTimeAuditLoop()` 統一控管（帶入真太陽時與紫微合參、正式版 0 外洩、私密稽核版自動帶附錄）。
- [x] **BZ8–BZ11｜真太陽時、大運流年十神、紫微合參與雙建置門禁**：真太陽時採 NOAA 均時差公式（11/3 `+16.4` 分、2/12 `-14.6` 分）並於 `castBazi()` 前校正跨時辰／跨午夜重排（整分鐘進位無 `23:60`），無經度明示「以標準時計算」；大運卡片與流年均含當年十神與 `aria-live`；獨立「紫微 × 八字合參」區塊；全專案 **24 檔 / 918 項測試全綠**、prod `dist/bundle.js` **717.5 KB < 800 KB**、audit **720.0 KB < 800 KB**、HTML `<div>` `204:204` 平衡。
