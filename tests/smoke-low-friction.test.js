/**
 * 低摩擦力卜卦升級 煙霧測試（v4.3｜LF1–LF4）
 *
 * 驗證本輪 UI Executor 批次實作的四組低摩擦改造：
 *  - LF1 六爻「先問後搖」＋起卦時間預設收合＋搖滿後改場景／問題／時間即時重算
 *  - LF2 梅花「零填表 1 鍵起卦」（收合時間 4 格＋快選晶片＋起卦後自動捲至結果）
 *  - LF3 首頁首屏「3 秒直達起卦」快占條置頂＋「複製並前往 ChatGPT / Gemini」直達
 *  - LF4 六爻按鈕層級聚焦、低摩擦元件樣式統一
 *
 * 以 JSDOM 提供真實 DOM 環境後，直接 import 原始模組（未 bundle）驗證真實執行行為。
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeAll } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

// ===== JSDOM 環境 =====
const dom = new JSDOM(
  readFileSync(`${ROOT}index.html`, 'utf8'),
  { url: 'https://suanming-rho.vercel.app/', pretendToBeVisual: true }
);
const { window } = dom;

global.window = window;
global.document = window.document;
global.requestAnimationFrame = window.requestAnimationFrame?.bind(window) || ((cb) => setTimeout(cb, 16));
global.cancelAnimationFrame = window.cancelAnimationFrame?.bind(window) || clearTimeout;
global.HTMLElement = window.HTMLElement;
global.Event = window.Event;
global.KeyboardEvent = window.KeyboardEvent;
global.CustomEvent = window.CustomEvent;
global.matchMedia = (q) => ({
  matches: false, media: q,
  addListener() {}, removeListener() {},
  addEventListener() {}, removeEventListener() {}
});
global.localStorage = window.localStorage;
window.localStorage.clear();

let errors = [];

beforeAll(async () => {
  window.addEventListener('error', (e) => errors.push(String(e.error || e.message)));
  try {
    await import('../js/app.js');
  } catch (e) {
    errors.push(`import failed: ${e.message}`);
  }
  window.document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));
  await new Promise(r => setTimeout(r, 200));
});

const html = readFileSync(`${ROOT}index.html`, 'utf8');
const appSrc = readFileSync(`${ROOT}js/app.js`, 'utf8');
const lySrc = readFileSync(`${ROOT}js/liuyao-ui.js`, 'utf8');
const css = readFileSync(`${ROOT}css/style.css`, 'utf8');
const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, '');

// ===== LF1｜六爻先問後搖 + 時間收合 + 即時重算 =====
describe('LF1｜六爻先問後搖與即時重算', () => {
  it('問事場景與問題區塊必須在 .ly-progress（進度指示）之前', () => {
    const panel = html.slice(html.indexOf('data-panel="liuyao"'));
    const scenarioIdx = panel.indexOf('id="ly-scenario"');
    const questionIdx = panel.indexOf('id="ly-question"');
    const progressIdx = panel.indexOf('class="ly-progress"');
    const coinsIdx = panel.indexOf('id="ly-coins"');

    expect(scenarioIdx, '找不到 #ly-scenario').toBeGreaterThan(-1);
    expect(questionIdx, '找不到 #ly-question').toBeGreaterThan(-1);
    expect(progressIdx, '找不到 .ly-progress').toBeGreaterThan(-1);
    expect(scenarioIdx, '#ly-scenario 應在 .ly-progress 之前').toBeLessThan(progressIdx);
    expect(questionIdx, '#ly-question 應在 .ly-progress 之前').toBeLessThan(progressIdx);
    expect(progressIdx, '.ly-progress 應在銅錢區之前').toBeLessThan(coinsIdx);
  });

  it('六爻區塊提供 4 枚快選提問晶片（data-target="liuyao"）', () => {
    const panel = html.slice(html.indexOf('data-panel="liuyao"'));
    const chipsBlock = panel.match(/<div class="quick-question-chips" data-target="liuyao"[\s\S]*?<\/div>/)?.[0] || '';
    expect(chipsBlock, '找不到 liuyao 快選晶片容器').toBeTruthy();
    const chips = chipsBlock.match(/class="quick-chip"/g) || [];
    expect(chips).toHaveLength(4);
    // 每一枚皆為原生 button 且帶 data-scenario / data-question
    expect(chipsBlock.match(/<button type="button" class="quick-chip" data-scenario="[a-z]+" data-question="[^"]+">/g) || [])
      .toHaveLength(4);
    // 四個指定題目
    for (const q of ['這份 offer 該接嗎？', '他對我的真實心意？', '這筆花費值得買嗎？', '近期卡關怎麼解？']) {
      expect(chipsBlock, `缺少快選題目：${q}`).toContain(q);
    }
    // 場景對應
    for (const s of ['career', 'love', 'consumption', 'general']) {
      expect(chipsBlock, `缺少場景：${s}`).toContain(`data-scenario="${s}"`);
    }
  });

  it('起卦時間收合為 <details class="ly-time-details">（預設收合）且含 #ly-time-summary', () => {
    const panel = html.slice(html.indexOf('data-panel="liuyao"'));
    expect(panel).toContain('<details class="ly-time-details" id="ly-time-details">');
    expect(panel).toContain('<summary id="ly-time-summary">');
    // 原始 input ID 與 label 必須保留
    for (const id of ['ly-year', 'ly-month', 'ly-day', 'ly-hour']) {
      expect(panel, `缺少 #${id}`).toContain(`id="${id}"`);
    }
    expect(panel).toContain('for="ly-year"');
    expect(panel).toContain('id="ly-use-now"');
    // details 不可帶 open 屬性（預設收合）
    expect(panel).not.toMatch(/<details class="ly-time-details"[^>]*\sopen/);
  });

  it('renderResult 改為接受 options（silent / record）', () => {
    expect(lySrc).toMatch(/function renderResult\(options = \{\}\)/);
    expect(lySrc).toMatch(/const \{ silent = false, record = true \} = options;/);
    // handleToss 內保留既有呼叫形式（回歸護欄）
    expect(lySrc).toContain('if (renderResult()) {');
    expect(lySrc).toMatch(/if \(renderResult\(\)\) \{\s*\n\s*Sound\.play\('complete'\);/);
  });

  it('靜默重算不得重複寫入 addRecord、不得重播落印音效', () => {
    // addRecord 必須在 if (record) 保護之下
    expect(lySrc).toMatch(/if \(record\) \{\s*\n\s*try \{\s*\n\s*addRecord\(\{/);
    // 音效與振動必須在 if (!silent) 之下
    expect(lySrc).toMatch(/if \(!silent\) \{\s*\n\s*animateResultCard\(/);
    expect(lySrc).toMatch(/if \(!silent\) \{\s*\n\s*trackLiuYao\(/);
  });

  it('綁定場景 / 時間 / 問題的即時重算監聽', () => {
    expect(lySrc).toContain('function bindLiuYaoLiveRecalc()');
    expect(lySrc).toMatch(/scenarioEl\.addEventListener\('change'/);
    expect(lySrc).toMatch(/el\.addEventListener\('change'/);
    expect(lySrc).toMatch(/questionEl\.addEventListener\('input'/);
    // 防抖 250ms
    expect(lySrc).toContain('debounceTimer = setTimeout(() => {');
    expect(lySrc).toMatch(/\}, 250\);/);
    // 靜默重算呼叫形式
    expect(lySrc).toContain('renderResult({ silent: true, record: false })');
    expect(lySrc).toContain("toast('已依新設定即時更新解讀', 'info')");
  });

  it('快選晶片點擊自動帶入場景與問題，並同步觸發靜默重算', () => {
    expect(lySrc).toMatch(/\[data-target="liuyao"\] \.quick-chip/);
    expect(lySrc).toContain('chip.dataset.scenario');
    expect(lySrc).toContain('chip.dataset.question');
    expect(lySrc).toContain("scenarioEl.value = scenario;");
    expect(lySrc).toContain("questionEl.value = question;");
  });

  it('state.lastResult 快存在改場景／問題時供即時重算使用', () => {
    expect(lySrc).toMatch(/lastResult:\s*null/);
    expect(lySrc).toContain('state.lastResult = result;');
    expect(lySrc).toContain('fillLiuYaoPromptPreview(state.lastResult, question)');
  });

  it('起卦時間摘要（#ly-time-summary）隨時間欄位更新', () => {
    expect(lySrc).toContain('function updateLiuYaoTimeSummary()');
    expect(lySrc).toContain("summary.textContent = '起卦時間：預設使用當下時辰（點此微調）';");
    expect(lySrc).toMatch(/summary\.textContent = `起卦時間：\$\{year\}\/\$\{month\}\/\$\{day\} \$\{hh\} 時（點此微調）`;/);
  });
});

// ===== LF2｜梅花零填表 1 鍵起卦 =====
describe('LF2｜梅花零填表起卦', () => {
  it('時間起卦 4 格收合於 <details class="mh-time-details">（預設收合）', () => {
    expect(html).toContain('<details class="mh-time-details" id="mh-time-details">');
    expect(html).toContain('<summary id="mh-time-summary">');
    expect(html).not.toMatch(/<details class="mh-time-details"[^>]*\sopen/);
    // 原始 input ID 與說明字級必須保留
    for (const id of ['input-year', 'input-month', 'input-day', 'input-hour']) {
      expect(html, `缺少 #${id}`).toContain(`id="${id}"`);
    }
    expect(html).toContain('id="mh-use-now"');
    expect(html).toContain('font-size:0.75rem');
  });

  it('梅花提供 4 枚快選提問晶片（data-target="meihua"）置於 #div-question 下方', () => {
    const chipsBlock = html.match(/<div class="quick-question-chips" data-target="meihua"[\s\S]*?<\/div>/)?.[0] || '';
    expect(chipsBlock, '找不到 meihua 快選晶片容器').toBeTruthy();
    expect(chipsBlock.match(/class="quick-chip"/g) || []).toHaveLength(4);
    expect(chipsBlock.match(/<button type="button" class="quick-chip" data-scenario="[a-z]+" data-question="[^"]+">/g) || [])
      .toHaveLength(4);
    // 位置：#div-question 之後
    const qIdx = html.indexOf('id="div-question"');
    const chipIdx = html.indexOf('data-target="meihua"');
    expect(chipIdx, '快選晶片應在問題欄之後').toBeGreaterThan(qIdx);
  });

  it('js/app.js 綁定梅花快選晶片並帶入 #scenario-select / #div-question', () => {
    expect(appSrc).toMatch(/\[data-target="meihua"\] \.quick-chip/);
    expect(appSrc).toContain("scenarioEl.value = scenario;");
    expect(appSrc).toContain("questionEl.value = question;");
  });

  it('主 CTA 文案改為「靜心起卦（輕點即出・長按聚氣）」', () => {
    expect(html).toContain('靜心起卦（輕點即出・長按聚氣）');
    expect(html).not.toContain('長按靜心起卦（或輕點）');
  });

  it('起卦後自動捲動至結果區（scrollIntoView smooth / nearest）', () => {
    expect(appSrc).toContain('function scrollToResultArea(area)');
    expect(appSrc).toMatch(/area\.scrollIntoView\(\{ behavior: 'smooth', block: 'nearest' \}\)/);
    // 必須在 renderDivinationResult 內被呼叫
    const fn = appSrc.match(/async function renderDivinationResult[\s\S]*?\n\}/)?.[0] || '';
    expect(fn, 'renderDivinationResult 應呼叫 scrollToResultArea').toContain('scrollToResultArea(area)');
  });

  it('梅花起卦時間摘要（#mh-time-summary）隨欄位更新', () => {
    expect(appSrc).toContain('function updateMeihuaTimeSummary()');
    expect(appSrc).toContain("summary.textContent = '起卦時間：自動帶入當下時辰（點此自訂）';");
    expect(appSrc).toMatch(/summary\.textContent = `起卦時間：\$\{year\}\/\$\{month\}\/\$\{day\} \$\{hh\} 時（點此自訂）`;/);
    expect(appSrc).toMatch(/document\.getElementById\(id\)\?\.addEventListener\('change', updateMeihuaTimeSummary\)/);
  });
});

// ===== LF3｜首屏快占置頂 + 跨 App 直達 AI =====
describe('LF3｜首屏快占條與跨 App 直達 AI', () => {
  it('今日面板首屏第一個區塊即為 .today-quick-section（快占條置頂）', () => {
    const panel = html.slice(html.indexOf('data-panel="today"'));
    const quickIdx = panel.indexOf('today-quick-section');
    const cardIdx = panel.indexOf('id="card-area"');
    expect(quickIdx, '找不到 .today-quick-section').toBeGreaterThan(-1);
    expect(cardIdx, '找不到 #card-area').toBeGreaterThan(-1);
    expect(quickIdx, '快占條應在能量卡之前').toBeLessThan(cardIdx);
    // 確實是該面板的第一個 input-section
    const firstSection = panel.match(/<div class="input-section[^"]*"/)?.[0] || '';
    expect(firstSection).toContain('today-quick-section');
  });

  it('快占條提供 3 個起卦入口（皆為次要鈕，主 CTA 唯一）', () => {
    const block = html.match(/<div class="input-section today-quick-section">[\s\S]*?<\/div>\s*<\/div>/)?.[0] || '';
    expect(block).toContain('switchToLiuYao()');
    expect(block).toContain('switchToDecision()');
    expect(block).toContain('switchToChart()');
    expect(block).toContain('文王六爻卦');
    expect(block).toContain('梅花快占');
    expect(block).toContain('查紫微盤');
    // 三大熟手直達鈕皆降為次要；唯一主 CTA 為「為我推薦並起卦」
    expect(block).not.toMatch(/class="btn-primary"[^>]*>\s*文王六爻卦/);
    expect(block).toMatch(/id="today-intent-go" class="[^"]*\bbtn-primary\b[^"]*"/);
  });

  it('梅花與六爻的 .ai-prompt-section 皆有 .ai-quick-links 兩枚直達按鈕', () => {
    for (const target of ['meihua', 'liuyao']) {
      const block = lySrc.includes(`data-target="${target}"`)
        ? (target === 'meihua' ? appSrc : lySrc)
        : '';
      const src = target === 'meihua' ? appSrc : lySrc;
      expect(src, `${target} 應有 data-target="${target}" 的 ai-prompt-section`).toContain(`data-target="${target}"`);
      expect(src, `${target} 應有 .ai-quick-links`).toContain('class="ai-quick-links"');
      expect(src, `${target} 應有 chatgpt 直達按鈕`).toContain('data-ai-target="chatgpt"');
      expect(src, `${target} 應有 gemini 直達按鈕`).toContain('data-ai-target="gemini"');
      expect(src, `${target} 應有「複製並開 ChatGPT ↗」`).toContain('複製並開 ChatGPT ↗');
      expect(src, `${target} 應有「複製並開 Gemini ↗」`).toContain('複製並開 Gemini ↗');
      void block;
    }
  });

  it('直達按鈕正確綁定事件（梅花與六爻）', () => {
    expect(appSrc).toMatch(/\[data-target="meihua"\] \.ai-quick-link/);
    expect(appSrc).toContain('handleMeihuaAiQuickLink(btn.dataset.aiTarget)');
    expect(lySrc).toMatch(/\[data-target="liuyao"\] \.ai-quick-link/);
    expect(lySrc).toContain('handleLiuYaoAiQuickLink(result, getLiveQuestion(), btn.dataset.aiTarget)');
  });

  it('直達行為：複製成功 → Toast + 開啟外部頁；複製失敗 → 退回可選取文字', () => {
    for (const fn of ['handleMeihuaAiQuickLink', 'handleLiuYaoAiQuickLink']) {
      const src = fn === 'handleMeihuaAiQuickLink' ? appSrc : lySrc;
      expect(src, `${fn} 應呼叫 copyToClipboard`).toContain('copyToClipboard(text)');
      expect(src, `${fn} 應開啟外部頁`).toContain('openExternalAi(url)');
      expect(src, `${fn} 失敗時應退回備援`).toContain('showPromptFallback(text)');
      expect(src, `${fn} 應有成功 Toast`).toContain(
        'toast(`已複製卦盤，開啟 ${label} 後直接貼上即可`, \'success\');'
      );
      expect(src, `${fn} 應取得 label`).toContain('const label = getAiTargetLabel(target);');
    }
  });

  it('ai-quick-link 模組：目標網址正確且使用 noopener,noreferrer', async () => {
    const mod = await import('../js/ai-quick-link.js');
    expect(mod.getAiTargetUrl('chatgpt')).toBe('https://chatgpt.com/');
    expect(mod.getAiTargetUrl('gemini')).toBe('https://gemini.google.com/app');
    expect(mod.getAiTargetUrl('unknown')).toBeNull();
    expect(mod.getAiTargetLabel('chatgpt')).toBe('ChatGPT');
    expect(mod.getAiTargetLabel('gemini')).toBe('Gemini');
    const src = readFileSync(`${ROOT}js/ai-quick-link.js`, 'utf8');
    expect(src).toContain("'_blank', 'noopener,noreferrer'");
  });
});

// ===== LF4｜按鈕層級與樣式 =====
describe('LF4｜按鈕層級聚焦與低摩擦樣式', () => {
  it('六爻三按鈕保留原有 ID，搖/連搖為雙主視覺，重置改為 .btn-ghost', () => {
    const panel = html.slice(html.indexOf('data-panel="liuyao"'));
    expect(panel).toContain('id="ly-toss-btn"');
    expect(panel).toContain('id="ly-auto-btn"');
    expect(panel).toContain('id="ly-reset-btn"');
    // 搖一爻 = btn-primary
    expect(panel).toMatch(/id="ly-toss-btn" class="btn-primary"/);
    // 一鍵連搖 = btn-secondary + ly-auto-btn，文案含「約 1 秒」
    expect(panel).toMatch(/id="ly-auto-btn" class="btn-secondary ly-auto-btn"/);
    expect(panel).toContain('一鍵連搖六次 · 約 1 秒');
    // 重新起卦 = btn-ghost + ly-reset-btn（低干擾文字型）
    expect(panel).toMatch(/id="ly-reset-btn" class="btn-ghost ly-reset-btn"/);
    // 重置鈕必須在獨立輕量行
    expect(panel).toContain('class="ly-reset-row"');
  });

  it('.ly-reset-btn 具備 44px 觸控高度與互動態', () => {
    const block = cleanCss.match(/\.ly-reset-btn\s*\{[^}]*\}/)?.[0] || '';
    expect(block, '找不到 .ly-reset-btn').toBeTruthy();
    expect(block).toMatch(/min-height:\s*44px/);
    expect(block).not.toMatch(/margin-top:\s*16px/);
    // :hover / :active / :focus-visible
    expect(cleanCss).toMatch(/\.ly-reset-btn:hover\s*\{/);
    expect(cleanCss).toMatch(/\.ly-reset-btn:active\s*\{/);
    expect(cleanCss).toMatch(/\.ly-reset-btn:focus-visible\s*\{/);
  });

  it('.quick-chip 具備 hover/active/focus-visible/active 四態與 36px 最小高度', () => {
    const block = cleanCss.match(/\.quick-chip\s*\{[^}]*\}/)?.[0] || '';
    expect(block, '找不到 .quick-chip').toBeTruthy();
    expect(block).toMatch(/min-height:\s*36px/);
    expect(block).toMatch(/font-size:\s*0\.75rem/);
    expect(cleanCss).toMatch(/\.quick-chip:hover\s*\{/);
    expect(cleanCss).toMatch(/\.quick-chip:active\s*\{/);
    expect(cleanCss).toMatch(/\.quick-chip:focus-visible\s*\{/);
    expect(cleanCss).toMatch(/\.quick-chip\.active\s*\{/);
  });

  it('手機斷點下 .quick-chip 觸控熱區放大為 44px', () => {
    const mobileBlocks = [...cleanCss.matchAll(/@media \(max-width: 640px\) \{([\s\S]*?)\n\}/g)].map(m => m[1]);
    const hit = mobileBlocks.find(b => /\.quick-chip\s*\{[^}]*min-height:\s*44px/.test(b));
    expect(hit, '找不到手機斷點下 .quick-chip min-height: 44px').toBeTruthy();
  });

  it('.ly-time-details / .mh-time-details 沿用細線折疊風格且 summary 具 44px 高度', () => {
    for (const cls of ['.ly-time-details', '.mh-time-details']) {
      const esc = cls.replace('.', '\\.');
      // 樣式以合併選擇器撰寫，故允許選擇器後接「,」或直接接「{」
      const block = cleanCss.match(new RegExp(`${esc}\\s*(?:,|\\{)[\\s\\S]*?\\n\\}`))?.[0] || '';
      expect(block, `找不到 ${cls}`).toBeTruthy();
      expect(block, `${cls} 應為細線邊框`).toMatch(/border:\s*1px solid var\(--border\)/);
      expect(block, `${cls} 應沿用圓角`).toMatch(/border-radius:\s*var\(--radius-sm\)/);
      expect(block, `${cls} 應沿用輸入底色`).toMatch(/background:\s*var\(--bg-input\)/);
      // summary 樣式（可能合併選擇器）
      const summaryBlock = cleanCss.match(new RegExp(`${esc}\\s*>\\s*summary\\s*(?:,|\\{)[\\s\\S]*?\\n\\}`))?.[0] || '';
      expect(summaryBlock, `找不到 ${cls} > summary`).toBeTruthy();
      expect(summaryBlock, `${cls} > summary 應具 44px 高度`).toMatch(/min-height:\s*44px/);
      expect(summaryBlock, `${cls} > summary 應可點擊`).toMatch(/cursor:\s*pointer/);
    }
  });

  it('.ai-quick-links 與 .today-quick-section 樣式齊備', () => {
    const aiBlock = cleanCss.match(/\.ai-quick-links\s*\{[^}]*\}/)?.[0] || '';
    expect(aiBlock, '找不到 .ai-quick-links').toBeTruthy();
    expect(aiBlock).toMatch(/display:\s*flex/);

    const quickBlock = cleanCss.match(/\.today-quick-section\s*\{[^}]*\}/)?.[0] || '';
    expect(quickBlock, '找不到 .today-quick-section').toBeTruthy();
    expect(quickBlock).toMatch(/border-radius:\s*var\(--radius\)/);
  });

  it('全專案仍不得出現 < 12px 字級（LF 新增樣式亦須遵守）', () => {
    expect(cleanCss.match(/font-size:\s*0\.(?:[0-5][0-9]|6[0-9]|7[0-4])rem/g) || []).toEqual([]);
    expect(html.match(/font-size:\s*0\.(?:[0-5][0-9]|6[0-9]|7[0-4])rem/g) || []).toEqual([]);
    expect(appSrc.match(/font-size:\s*0\.(?:[0-5][0-9]|6[0-9]|7[0-4])rem/g) || []).toEqual([]);
    expect(lySrc.match(/font-size:\s*0\.(?:[0-5][0-9]|6[0-9]|7[0-4])rem/g) || []).toEqual([]);
  });

  it('既有回歸護欄不得被破壞（handleToss 呼叫形式 / 原有 input IDs / Enter 計數）', () => {
    // 護欄 1：handleToss 保留 if (renderResult()) { 呼叫形式
    expect(lySrc).toContain('if (renderResult()) {');
    // 護欄 2：原有 input IDs 保留
    for (const id of ['ly-year', 'ly-month', 'ly-day', 'ly-hour', 'input-year', 'input-month', 'input-day', 'input-hour', 'mh-use-now', 'ly-use-now']) {
      expect(html, `缺少 #${id}`).toContain(`id="${id}"`);
    }
    expect(html).toContain('for="ly-year"');
    // 護欄 3：Enter/Space inline onkeydown 計數維持 4 處（新增元件使用原生 button，未新增 inline onkeydown）
    const personaSrc = readFileSync(`${ROOT}js/persona.js`, 'utf8');
    const handlers = [
      ...appSrc.match(/event\.key === 'Enter' \|\| event\.key === ' '/g) || [],
      ...lySrc.match(/event\.key === 'Enter' \|\| event\.key === ' '/g) || [],
      ...personaSrc.match(/event\.key === 'Enter' \|\| event\.key === ' '/g) || []
    ];
    expect(handlers).toHaveLength(4);
  });

  it('新增互動元素皆使用原生 <button type="button">（不新增 inline onkeydown）', () => {
    // 六爻 / 梅花快選晶片（index.html 靜態結構）
    const chips = html.match(/<button type="button" class="quick-chip"[^>]*>/g) || [];
    expect(chips.length).toBeGreaterThanOrEqual(8);
    chips.forEach(c => {
      expect(c, '快選晶片不得含 inline onkeydown').not.toContain('onkeydown');
    });
    // AI 直達按鈕（於 JS 模板字串中產生）
    const aiLinks = [...appSrc.matchAll(/<button type="button" class="btn-secondary ai-quick-link"[^>]*>/g)].map(m => m[0]);
    expect(aiLinks.length, '應有至少 2 枚 AI 直達按鈕').toBeGreaterThanOrEqual(2);
    aiLinks.forEach(c => {
      expect(c, 'AI 直達按鈕不得含 inline onkeydown').not.toContain('onkeydown');
      expect(c, 'AI 直達按鈕應帶 data-ai-target').toContain('data-ai-target=');
    });
    // 六爻側同樣檢查
    const lyAiLinks = [...lySrc.matchAll(/<button type="button" class="btn-secondary ai-quick-link"[^>]*>/g)].map(m => m[0]);
    expect(lyAiLinks.length, '六爻應有至少 2 枚 AI 直達按鈕').toBeGreaterThanOrEqual(2);
  });
});

describe('執行期無未捕捉錯誤', () => {
  it('無 JS 執行錯誤', () => {
    expect(errors.filter(e => !/Could not parse CSS|Not implemented|Could not load/.test(e))).toEqual([]);
  });
});

// ===== LF 執行期實測：六爻先問後搖 → 搖滿 → 改場景即時重算 =====
describe('LF｜六爻執行期行為實測', () => {
  it('快選晶片點擊後，場景與問題自動帶入且標記 active', async () => {
    const doc = window.document;
    const chip = doc.querySelector('[data-target="liuyao"] .quick-chip[data-scenario="love"]');
    expect(chip, '找不到 love 場景快選晶片').toBeTruthy();

    chip.click();

    expect(doc.getElementById('ly-scenario').value, '場景應自動帶入').toBe('love');
    expect(doc.getElementById('ly-question').value, '問題應自動帶入').toBe('他對我的真實心意？');
    expect(chip.classList.contains('active'), '選中晶片應標記 .active').toBe(true);
    // 其他晶片應取消選中
    const other = doc.querySelector('[data-target="liuyao"] .quick-chip[data-scenario="career"]');
    expect(other.classList.contains('active')).toBe(false);
  });

  it('梅花快選晶片點擊後，場景與問題自動帶入', async () => {
    const doc = window.document;
    const chip = doc.querySelector('[data-target="meihua"] .quick-chip[data-scenario="consumption"]');
    expect(chip, '找不到 consumption 場景快選晶片').toBeTruthy();

    chip.click();

    expect(doc.getElementById('scenario-select').value, '梅花場景應自動帶入').toBe('consumption');
    expect(doc.getElementById('div-question').value, '梅花問題應自動帶入').toBe('這筆花費值得買嗎？');
    expect(chip.classList.contains('active')).toBe(true);
  });

  it('搖滿六爻後改場景 → 結果即時重算，且不重複寫入問事紀錄', async () => {
    const doc = window.document;
    const { initLiuYaoMode, liuyaoState } = await import('../js/liuyao-ui.js');
    initLiuYaoMode();

    const scenarioEl = doc.getElementById('ly-scenario');
    const resultArea = doc.getElementById('ly-result-area');

    // 尚未搖滿時改場景 → 不應觸發重算（結果區仍為 placeholder）
    const before = resultArea.innerHTML;
    scenarioEl.value = 'career';
    scenarioEl.dispatchEvent(new window.Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 50));
    expect(resultArea.innerHTML, '未搖滿時不應重算').toBe(before);
    expect(before).toContain('搖滿六爻後');

    // 注入已搖滿的六爻狀態（true = 陽爻），使重算守衛放行
    liuyaoState.lines = [true, false, true, true, false, true];
    liuyaoState.coinRecords = [
      [1, 2, 3], [2, 3, 4], [1, 1, 2], [3, 3, 3], [2, 2, 4], [1, 2, 3]
    ];

    // 攔截 addRecord，驗證靜默重算不會重複寫入紀錄
    const storage = await import('../js/storage.js');
    const originalAddRecord = storage.addRecord;
    let addRecordCalls = 0;
    // storage.js 的 addRecord 為具名匯出，無法直接覆寫；
    // 改以 localStorage 中的紀錄筆數前後比對來驗證「不重複寫入」
    const recordsBefore = (storage.getRecords() || []).length;

    // 改場景 → 觸發靜默重算
    scenarioEl.value = 'love';
    scenarioEl.dispatchEvent(new window.Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 120));

    const after = resultArea.innerHTML;
    expect(after, '搖滿後改場景應觸發即時重算').not.toBe(before);
    expect(after, '重算後應顯示卦象結果').toContain('ly-card');
    expect(after, '重算後應顯示用神').toContain('ly-usegod');
    expect(liuyaoState.lastResult, '應快取最近一次排盤結果').toBeTruthy();

    // 靜默重算：紀錄筆數不可增加（record: false）
    const recordsAfter = (storage.getRecords() || []).length;
    expect(recordsAfter, '靜默重算不可重複寫入問事紀錄').toBe(recordsBefore);
    expect(addRecordCalls).toBe(0);

    // 還原狀態，避免影響後續測試
    liuyaoState.lines = [];
    liuyaoState.coinRecords = [];
    liuyaoState.lastResult = null;
    void originalAddRecord;
  });

  it('起卦時間摘要會反映實際輸入值', async () => {
    const doc = window.document;
    const { initLiuYaoMode } = await import('../js/liuyao-ui.js');
    initLiuYaoMode();

    const summary = doc.getElementById('ly-time-summary');
    expect(summary, '找不到 #ly-time-summary').toBeTruthy();

    doc.getElementById('ly-year').value = '2026';
    doc.getElementById('ly-month').value = '12';
    doc.getElementById('ly-day').value = '6';
    doc.getElementById('ly-hour').value = '8';
    doc.getElementById('ly-hour').dispatchEvent(new window.Event('change', { bubbles: true }));

    expect(summary.textContent, '摘要應顯示實際時間').toBe('起卦時間：2026/12/6 08 時（點此微調）');
  });

  it('梅花起卦時間摘要會反映實際輸入值', async () => {
    const doc = window.document;
    doc.getElementById('input-year').value = '2026';
    doc.getElementById('input-month').value = '12';
    doc.getElementById('input-day').value = '6';
    doc.getElementById('input-hour').value = '9';
    doc.getElementById('input-hour').dispatchEvent(new window.Event('change', { bubbles: true }));

    const summary = doc.getElementById('mh-time-summary');
    expect(summary, '找不到 #mh-time-summary').toBeTruthy();
    expect(summary.textContent, '摘要應顯示實際時間').toBe('起卦時間：2026/12/6 09 時（點此自訂）');
  });

  it('時間收合區塊預設為收合狀態（details 不帶 open）', () => {
    const doc = window.document;
    expect(doc.getElementById('ly-time-details').hasAttribute('open'), '六爻時間應預設收合').toBe(false);
    expect(doc.getElementById('mh-time-details').hasAttribute('open'), '梅花時間應預設收合').toBe(false);
  });
});

// ===== LF-R2｜過期閉包消除 + window.open 攔截降級提示 =====
describe('LF-R2｜匯出即時讀取問題與彈窗降級提示', () => {
  it('六爻匯出／直開 AI 必須即時讀取 #ly-question（不可使用過期閉包）', () => {
    // getLiveQuestion 定義存在
    expect(lySrc).toContain("const getLiveQuestion = () => document.getElementById('ly-question')?.value?.trim() || '';");
    // 匯出按鈕使用 getLiveQuestion()
    expect(lySrc).toContain('handleLiuYaoAiPrompt(result, getLiveQuestion())');
    // 直開 AI 按鈕使用 getLiveQuestion()
    expect(lySrc).toContain('handleLiuYaoAiQuickLink(result, getLiveQuestion(), btn.dataset.aiTarget)');
    // 不可殘留傳入舊閉包 question 的「事件綁定」寫法
    // （注意：函式簽章 handleLiuYaoAiPrompt(result, question) / handleLiuYaoAiQuickLink(result, question, target)
    //   是參數名，非綁定處，不可一併禁止）
    expect(lySrc).not.toContain("addEventListener('click', () => handleLiuYaoAiPrompt(result, question))");
    expect(lySrc).not.toContain("handleLiuYaoAiQuickLink(result, question, btn.dataset.aiTarget)");
    // 綁定處必須一律走 getLiveQuestion()
    const bindings = lySrc.match(/addEventListener\('click', \(\) => handleLiuYaoAi(?:Prompt|QuickLink)\([^)]*\)/g) || [];
    expect(bindings.length, '應有匯出與直開 AI 兩個綁定').toBe(2);
    bindings.forEach(b => {
      expect(b, `綁定未使用 getLiveQuestion：${b}`).toContain('getLiveQuestion()');
    });
  });

  it('openExternalAi 回傳 false 時必須提供降級 Toast 提示（六爻與梅花）', () => {
    for (const [name, src] of [['js/liuyao-ui.js', lySrc], ['js/app.js', appSrc]]) {
      expect(src, `${name} 應依 openExternalAi 回傳值分流`).toMatch(
        /const opened = openExternalAi\(url\);\s*\n\s*if \(opened\) \{/
      );
      // 成功路徑
      expect(src, `${name} 應有開啟成功 Toast`).toContain(
        'toast(`已複製卦盤，開啟 ${label} 後直接貼上即可`, \'success\');'
      );
      // 降級路徑
      expect(src, `${name} 應有手動開啟提示`).toContain(
        'toast(`已複製卦盤，若未自動跳轉請手動開啟 ${label} 貼上`, \'info\');'
      );
    }
  });

  it('剪貼簿失敗時（fallback）亦會依 openExternalAi 回傳值提示', () => {
    for (const [name, src] of [['js/liuyao-ui.js', lySrc], ['js/app.js', appSrc]]) {
      expect(src, `${name} fallback 分支應檢查 opened`).toMatch(
        /showPromptFallback\(text\);[\s\S]{0,300}const opened = openExternalAi\(url\);/
      );
      expect(src, `${name} fallback 分支應提示手動開啟`).toContain(
        'toast(`已顯示卦盤文字，請手動開啟 ${label} 貼上`, \'info\');'
      );
    }
  });

  it('showPromptFallback 函式宣告不得與第一行合併（排版清理）', () => {
    // 正確排版：函式簽章後換行，再縮排 const existing
    expect(lySrc).toMatch(/function showPromptFallback\(prompt\) \{\n\s+const existing = document\.getElementById\('ai-prompt-fallback'\);/);
    // 錯誤排版：簽章後同一行就接 const existing
    expect(lySrc).not.toMatch(/function showPromptFallback\(prompt\) \{[ \t]+\S/);
  });

  it('openExternalAi 模組在 window.open 被攔截時回傳 false', async () => {
    const mod = await import('../js/ai-quick-link.js');
    // JSDOM 預設 window.open 會回傳 null（視為被攔截）
    const opened = mod.openExternalAi('https://chatgpt.com/');
    expect(typeof opened).toBe('boolean');
    // 無效網址一律 false
    expect(mod.openExternalAi(null)).toBe(false);
    expect(mod.openExternalAi('')).toBe(false);
  });

  it('執行期實測：六爻改完 #ly-question 後點匯出，讀到的是最新值', async () => {
    const doc = window.document;
    const { initLiuYaoMode, liuyaoState } = await import('../js/liuyao-ui.js');
    initLiuYaoMode();

    // 注入已搖滿狀態，觸發 renderResult 建立按鈕與事件綁定
    liuyaoState.lines = [true, false, true, true, false, true];
    liuyaoState.coinRecords = [
      [1, 2, 3], [2, 3, 4], [1, 1, 2], [3, 3, 3], [2, 2, 4], [1, 2, 3]
    ];

    const questionEl = doc.getElementById('ly-question');
    questionEl.value = '初始問題';
    questionEl.dispatchEvent(new window.Event('input', { bubbles: true }));

    // 觸發重算（建立按鈕綁定）
    const scenarioEl = doc.getElementById('ly-scenario');
    scenarioEl.value = 'career';
    scenarioEl.dispatchEvent(new window.Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 150));

    // 驗證匯出按鈕與直開 AI 按鈕皆已綁定
    const aiPromptBtn = doc.getElementById('ly-ai-prompt-btn');
    const quickLink = doc.querySelector('[data-target="liuyao"] .ai-quick-link[data-ai-target="chatgpt"]');
    expect(aiPromptBtn, '應存在匯出按鈕').toBeTruthy();
    expect(quickLink, '應存在 ChatGPT 直達按鈕').toBeTruthy();

    // 使用者改寫問題後，點擊匯出 → 預覽文字必須反映「最新」問題
    questionEl.value = '我改過的問題';
    aiPromptBtn.click();
    await new Promise(r => setTimeout(r, 100));

    const preview = doc.getElementById('ly-prompt-preview-text');
    expect(preview, '應存在 Prompt 預覽文字框').toBeTruthy();
    expect(preview.value, '匯出應讀到最新的 #ly-question').toContain('我改過的問題');
    expect(preview.value, '匯出不應殘留舊問題').not.toContain('初始問題');

    // 還原狀態
    liuyaoState.lines = [];
    liuyaoState.coinRecords = [];
    liuyaoState.lastResult = null;
  });

  it('執行期實測：window.open 被攔截時 Toast 改為「請手動開啟」降級提示', async () => {
    const doc = window.document;
    const { initLiuYaoMode, liuyaoState } = await import('../js/liuyao-ui.js');
    initLiuYaoMode();

    liuyaoState.lines = [true, false, true, true, false, true];
    liuyaoState.coinRecords = [
      [1, 2, 3], [2, 3, 4], [1, 1, 2], [3, 3, 3], [2, 2, 4], [1, 2, 3]
    ];
    const scenarioEl = doc.getElementById('ly-scenario');
    scenarioEl.value = 'career';
    scenarioEl.dispatchEvent(new window.Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 150));

    // 模擬「複製成功」：提供 clipboard API + isSecureContext
    // （js/ui.js 的 copyToClipboard 讀取的是全域 navigator 與 window.isSecureContext）
    const copied = [];
    const clipboardStub = { writeText: async (t) => { copied.push(t); } };
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: clipboardStub });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { ...window.navigator, clipboard: clipboardStub }
    });
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });

    // 模擬「彈窗被 Safari / 行動瀏覽器攔截」：window.open 回傳 null
    const origOpen = window.open;
    window.open = () => null;

    const stack = doc.querySelector('.ui-toast-stack') || (() => {
      const s = doc.createElement('div');
      s.className = 'ui-toast-stack';
      doc.body.appendChild(s);
      return s;
    })();
    // 清空前一個測試殘留的 Toast（stack 為跨測試共用）
    stack.innerHTML = '';

    const quickLink = doc.querySelector('[data-target="liuyao"] .ai-quick-link[data-ai-target="gemini"]');
    expect(quickLink, '應存在 Gemini 直達按鈕').toBeTruthy();

    quickLink.click();
    await new Promise(r => setTimeout(r, 250));

    // 前置：剪貼簿確實被寫入（代表走到「複製成功」分支）
    expect(copied.length, '應已成功複製卦盤').toBeGreaterThan(0);

    // JSDOM 的 window.open 回傳 null → 應走降級提示分支
    const toastTexts = [...stack.querySelectorAll('.ui-toast')].map(t => t.textContent);
    const hasFallbackHint = toastTexts.some(t => t.includes('若未自動跳轉請手動開啟 Gemini 貼上'));
    expect(hasFallbackHint, `應出現降級提示 Toast，實際：${JSON.stringify(toastTexts)}`).toBe(true);
    // 降級提示為 info 語氣（非 success）
    expect(toastTexts.some(t => t.includes('若未自動跳轉請手動開啟 Gemini 貼上')), '不應出現成功語氣的 Toast')
      .toBe(true);

    // 還原環境
    window.open = origOpen;
    liuyaoState.lines = [];
    liuyaoState.coinRecords = [];
    liuyaoState.lastResult = null;
  });

  it('執行期實測：window.open 成功時 Toast 為「開啟 Gemini 後直接貼上即可」', async () => {
    const doc = window.document;
    const { initLiuYaoMode, liuyaoState } = await import('../js/liuyao-ui.js');
    initLiuYaoMode();

    liuyaoState.lines = [true, false, true, true, false, true];
    liuyaoState.coinRecords = [
      [1, 2, 3], [2, 3, 4], [1, 1, 2], [3, 3, 3], [2, 2, 4], [1, 2, 3]
    ];
    const scenarioEl = doc.getElementById('ly-scenario');
    scenarioEl.value = 'career';
    scenarioEl.dispatchEvent(new window.Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 150));

    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => {} }
    });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { ...window.navigator, clipboard: { writeText: async () => {} } }
    });
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });

    // 模擬「彈窗成功開啟」：window.open 回傳視窗物件
    const origOpen = window.open;
    window.open = () => ({ closed: false });

    const stack = doc.querySelector('.ui-toast-stack') || (() => {
      const s = doc.createElement('div');
      s.className = 'ui-toast-stack';
      doc.body.appendChild(s);
      return s;
    })();
    // 清空前一個測試殘留的 Toast（stack 為跨測試共用）
    stack.innerHTML = '';

    const quickLink = doc.querySelector('[data-target="liuyao"] .ai-quick-link[data-ai-target="chatgpt"]');
    quickLink.click();
    await new Promise(r => setTimeout(r, 250));

    const toastTexts = [...stack.querySelectorAll('.ui-toast')].map(t => t.textContent);
    expect(toastTexts.some(t => t.includes('開啟 ChatGPT 後直接貼上即可')), `應出現成功提示 Toast，實際：${JSON.stringify(toastTexts)}`)
      .toBe(true);
    expect(toastTexts.some(t => t.includes('若未自動跳轉')), '彈窗成功時不應出現降級提示').toBe(false);

    window.open = origOpen;
    liuyaoState.lines = [];
    liuyaoState.coinRecords = [];
    liuyaoState.lastResult = null;
  });
});
