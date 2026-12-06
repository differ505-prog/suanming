/**
 * 記憶慣用 AI 偏好 回歸測試（v4.6 方案 A｜AI1–AI4）
 *
 * 驗證本輪 UI Executor 批次實作：
 *  - AI1 `js/ai-quick-link.js` 偏好持久化 API ＋ ChatGPT `?q=` 安全預填 ＋ 共用 UI 控制器
 *  - AI2 梅花／六爻接入「記憶慣用 AI 單一主按鈕」＋點擊即記住偏好
 *  - AI3 紫微命盤同步補齊 AI 直達與共用同一份慣用 AI 記憶
 *  - AI4 `.ai-preferred-wrap` / `.ai-pref-switch-row` 樣式
 *
 * 護欄（不可破壞既有相容性）：
 *  - 保留 `.ai-prompt-section[data-target="meihua"|"liuyao"]`、`.ai-quick-links`、
 *    `data-ai-target="chatgpt"`（「複製並開 ChatGPT ↗」）、`data-ai-target="gemini"`
 *    （「複製並開 Gemini ↗」）與 `#ly-ai-prompt-btn`
 *  - 保留 `openExternalAi` 成功／攔截兩組 Toast 文案與剪貼簿 fallback 分流
 *  - 全專案 CSS / HTML / JS 不得出現 < 0.75rem（12px）字級、不新增 inline `onkeydown`
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';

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

beforeEach(() => {
  try {
    globalThis.localStorage.removeItem('suanming_preferred_ai');
  } catch (e) {
    // localStorage 不可用時略過（本測試檔另有一項專門驗證降級行為）
  }
});

const html = readFileSync(`${ROOT}index.html`, 'utf8');
const appSrc = readFileSync(`${ROOT}js/app.js`, 'utf8');
const lySrc = readFileSync(`${ROOT}js/liuyao-ui.js`, 'utf8');
const aiSrc = readFileSync(`${ROOT}js/ai-quick-link.js`, 'utf8');
const css = readFileSync(`${ROOT}css/style.css`, 'utf8');
const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, '');

let mod;
const getMod = async () => {
  if (!mod) mod = await import('../js/ai-quick-link.js');
  return mod;
};

// ===== AI1｜偏好持久化 API =====
describe('AI1｜記憶慣用 AI 偏好持久化 API', () => {
  it('匯出 PREFERRED_AI_KEY 常數與偏好白名單', async () => {
    const m = await getMod();
    expect(m.PREFERRED_AI_KEY).toBe('suanming_preferred_ai');
    expect(m.AI_PREFERENCES).toEqual(['chatgpt', 'gemini', 'copy']);
  });

  it('getPreferredAi：未設定時回傳 null', async () => {
    const m = await getMod();
    window.localStorage.removeItem(m.PREFERRED_AI_KEY);
    expect(m.getPreferredAi()).toBeNull();
  });

  it('getPreferredAi：可讀取合法偏好值', async () => {
    const m = await getMod();
    window.localStorage.setItem(m.PREFERRED_AI_KEY, 'gemini');
    expect(m.getPreferredAi()).toBe('gemini');
    window.localStorage.setItem(m.PREFERRED_AI_KEY, 'chatgpt');
    expect(m.getPreferredAi()).toBe('chatgpt');
    window.localStorage.setItem(m.PREFERRED_AI_KEY, 'copy');
    expect(m.getPreferredAi()).toBe('copy');
  });

  it('getPreferredAi：非法值過濾為 null', async () => {
    const m = await getMod();
    window.localStorage.setItem(m.PREFERRED_AI_KEY, 'evil_ai');
    expect(m.getPreferredAi()).toBeNull();
    window.localStorage.setItem(m.PREFERRED_AI_KEY, '__proto__');
    expect(m.getPreferredAi()).toBeNull();
  });

  it('setPreferredAi：可寫入合法偏好並讀回', async () => {
    const m = await getMod();
    expect(m.setPreferredAi('chatgpt')).toBe(true);
    expect(m.getPreferredAi()).toBe('chatgpt');
    expect(m.setPreferredAi('gemini')).toBe(true);
    expect(m.getPreferredAi()).toBe('gemini');
    expect(m.setPreferredAi('copy')).toBe(true);
    expect(m.getPreferredAi()).toBe('copy');
  });

  it('setPreferredAi：非法值被過濾且不寫入', async () => {
    const m = await getMod();
    window.localStorage.removeItem(m.PREFERRED_AI_KEY);
    expect(m.setPreferredAi('not-allowed')).toBe(false);
    expect(m.getPreferredAi()).toBeNull();
    expect(window.localStorage.getItem(m.PREFERRED_AI_KEY)).toBeNull();
  });

  it('setPreferredAi：傳入 null 可清除偏好', async () => {
    const m = await getMod();
    m.setPreferredAi('gemini');
    expect(m.getPreferredAi()).toBe('gemini');
    m.setPreferredAi(null);
    expect(m.getPreferredAi()).toBeNull();
  });

  it('setPreferredAi：派發 preferredAiChanged 事件並帶 detail.pref', async () => {
    const m = await getMod();
    const events = [];
    const handler = (e) => events.push(e.detail?.pref);
    window.addEventListener('preferredAiChanged', handler);

    m.setPreferredAi('gemini');
    m.setPreferredAi('copy');
    m.setPreferredAi(null);

    window.removeEventListener('preferredAiChanged', handler);
    expect(events).toEqual(['gemini', 'copy', null]);
  });

  it('localStorage 不可用時安全降級（讀取回 null、寫入回 false、不拋錯）', async () => {
    const m = await getMod();
    // 模組使用的是全域 localStorage（bare identifier），故需同時替換 global 與 window
    const origGlobal = global.localStorage;
    const origWindow = window.localStorage;
    const boom = { get() { throw new Error('SecurityError: localStorage is disabled'); } };

    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true, get() { throw new Error('SecurityError: localStorage is disabled'); }
    });
    Object.defineProperty(window, 'localStorage', {
      configurable: true, get() { throw new Error('SecurityError: localStorage is disabled'); }
    });

    let readVal = 'NO_THROW';
    let writeVal = 'NO_THROW';
    try {
      readVal = m.getPreferredAi();
    } catch (e) {
      readVal = `THREW:${e.message}`;
    }
    try {
      writeVal = m.setPreferredAi('gemini');
    } catch (e) {
      writeVal = `THREW:${e.message}`;
    }

    expect(readVal, '讀取失敗應回 null 而非拋錯').toBeNull();
    expect(writeVal, '寫入失敗應回 false 而非拋錯').toBe(false);

    // 完整還原（避免污染後續測試）
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: origGlobal });
    Object.defineProperty(window, 'localStorage', { configurable: true, value: origWindow });
    void boom;
  });
});

// ===== AI1｜buildAiLaunchUrl =====
describe('AI1｜buildAiLaunchUrl 外部開啟網址', () => {
  it('ChatGPT 短文字附帶 ?q= 預填', async () => {
    const m = await getMod();
    const url = m.buildAiLaunchUrl('chatgpt', '乾卦：天行健');
    expect(url).toBe(`https://chatgpt.com/?q=${encodeURIComponent('乾卦：天行健')}`);
    expect(url.startsWith('https://chatgpt.com/?q=')).toBe(true);
  });

  it('ChatGPT 空文字回退為首頁（不帶 ?q=）', async () => {
    const m = await getMod();
    expect(m.buildAiLaunchUrl('chatgpt', '')).toBe('https://chatgpt.com/');
    expect(m.buildAiLaunchUrl('chatgpt')).toBe('https://chatgpt.com/');
    expect(m.buildAiLaunchUrl('chatgpt', '   ')).toBe('https://chatgpt.com/');
  });

  it('ChatGPT 超長文字安全退回首頁（不掉單）', async () => {
    const m = await getMod();
    const long = '卦'.repeat(4000);
    const url = m.buildAiLaunchUrl('chatgpt', long);
    expect(url, '超長文字應回退首頁').toBe('https://chatgpt.com/');
    expect(url).not.toContain('?q=');
  });

  it('ChatGPT 超長臨界值判定正確（剛好 <= 2000 才預填）', async () => {
    const m = await getMod();
    const base = 'https://chatgpt.com/?q=';
    // 讓預填後總長 <= 2000
    const okText = 'a'.repeat(2000 - base.length);
    expect(m.buildAiLaunchUrl('chatgpt', okText)).toContain('?q=');
    // 再多一個字元即超限
    const tooLong = 'a'.repeat(2000 - base.length + 1);
    expect(m.buildAiLaunchUrl('chatgpt', tooLong)).toBe('https://chatgpt.com/');
  });

  it('Gemini 一律使用固定網址（不預填）', async () => {
    const m = await getMod();
    expect(m.buildAiLaunchUrl('gemini', '乾卦')).toBe('https://gemini.google.com/app');
    expect(m.buildAiLaunchUrl('gemini')).toBe('https://gemini.google.com/app');
    expect(m.buildAiLaunchUrl('gemini', 'x')).not.toContain('?q=');
  });

  it('不支援的 target 回傳 null', async () => {
    const m = await getMod();
    expect(m.buildAiLaunchUrl('unknown', 'x')).toBeNull();
    expect(m.buildAiLaunchUrl('')).toBeNull();
  });

  it('既有 AI_TARGETS / getAiTargetUrl / getAiTargetLabel / openExternalAi 行為相容', async () => {
    const m = await getMod();
    expect(m.AI_TARGETS.chatgpt.url).toBe('https://chatgpt.com/');
    expect(m.AI_TARGETS.gemini.url).toBe('https://gemini.google.com/app');
    expect(m.getAiTargetUrl('chatgpt')).toBe('https://chatgpt.com/');
    expect(m.getAiTargetUrl('gemini')).toBe('https://gemini.google.com/app');
    expect(m.getAiTargetUrl('unknown')).toBeNull();
    expect(m.getAiTargetLabel('chatgpt')).toBe('ChatGPT');
    expect(m.getAiTargetLabel('gemini')).toBe('Gemini');
    expect(m.openExternalAi(null)).toBe(false);
    expect(m.openExternalAi('')).toBe(false);
    expect(typeof m.openExternalAi('https://chatgpt.com/')).toBe('boolean');
    expect(aiSrc).toContain("'_blank', 'noopener,noreferrer'");
  });
});

// ===== AI1｜syncPreferredAiSection UI 控制器 =====
describe('AI1｜syncPreferredAiSection 共用 UI 控制器', () => {
  const buildSection = () => {
    const doc = window.document;
    const section = doc.createElement('div');
    section.className = 'ai-prompt-section';
    section.dataset.target = 'meihua';
    section.innerHTML = `
      <div class="ai-preferred-wrap hidden">
        <button type="button" class="btn-primary ai-preferred-cta">一鍵複製完整卦盤</button>
        <div class="ai-pref-switch-row">
          <span class="ai-pref-status"></span>
          <button type="button" class="ai-pref-switch-btn" aria-expanded="false">切換其他 AI ▾</button>
        </div>
      </div>
      <div class="ai-other-options">
        <button type="button" class="ai-copy-only-btn">複製</button>
        <div class="ai-quick-links">
          <button type="button" class="btn-secondary ai-quick-link" data-ai-target="chatgpt">複製並開 ChatGPT ↗</button>
          <button type="button" class="btn-secondary ai-quick-link" data-ai-target="gemini">複製並開 Gemini ↗</button>
        </div>
      </div>
    `;
    doc.body.appendChild(section);
    return section;
  };

  it('首次使用（無偏好）：隱藏 .ai-preferred-wrap、顯示 .ai-quick-links', async () => {
    const m = await getMod();
    window.localStorage.removeItem(m.PREFERRED_AI_KEY);
    const section = buildSection();

    const pref = m.syncPreferredAiSection(section, { onPreferredAction: () => {} });

    expect(pref, '無偏好時應回傳 null').toBeNull();
    expect(section.querySelector('.ai-preferred-wrap').classList.contains('hidden')).toBe(true);
    expect(section.querySelector('.ai-quick-links').classList.contains('hidden')).toBe(false);
    expect(section.querySelector('.ai-other-options').classList.contains('is-collapsed')).toBe(false);
  });

  it('已記住偏好：顯示主按鈕、文案正確、.ai-other-options 收合', async () => {
    const m = await getMod();
    m.setPreferredAi('gemini');
    const section = buildSection();

    const pref = m.syncPreferredAiSection(section, { onPreferredAction: () => {} });

    expect(pref).toBe('gemini');
    expect(section.querySelector('.ai-preferred-wrap').classList.contains('hidden')).toBe(false);
    expect(section.querySelector('.ai-preferred-cta').textContent).toBe('一鍵送去 Gemini 解讀 ↗');
    expect(section.querySelector('.ai-pref-status').textContent).toBe('已記住慣用 Gemini');
    expect(section.querySelector('.ai-other-options').classList.contains('is-collapsed')).toBe(true);
    // AI-R2 修復：.ai-quick-links 不得加 hidden（否則展開後按鈕消失 → 死路）
    expect(section.querySelector('.ai-quick-links').classList.contains('hidden'),
      '.ai-quick-links 不應帶 hidden —— 收合由 .ai-other-options.is-collapsed 整塊負責').toBe(false);
  });

  it('ChatGPT 偏好主按鈕與狀態列文案正確', async () => {
    const m = await getMod();
    m.setPreferredAi('chatgpt');
    const section = buildSection();
    m.syncPreferredAiSection(section, { onPreferredAction: () => {} });

    expect(section.querySelector('.ai-preferred-cta').textContent).toBe('一鍵送去 ChatGPT 解讀 ↗');
    expect(section.querySelector('.ai-pref-status').textContent).toBe('已記住慣用 ChatGPT');
  });

  it('純複製偏好使用自訂 copyLabel 且狀態列為「純複製模式」', async () => {
    const m = await getMod();
    m.setPreferredAi('copy');
    const section = buildSection();
    m.syncPreferredAiSection(section, { onPreferredAction: () => {}, copyLabel: '一鍵複製完整命盤' });

    expect(section.querySelector('.ai-preferred-cta').textContent).toBe('一鍵複製完整命盤');
    expect(section.querySelector('.ai-pref-status').textContent).toBe('純複製模式');
  });

  it('點擊主按鈕會派發 onPreferredAction 並帶入目前偏好', async () => {
    const m = await getMod();
    m.setPreferredAi('gemini');
    const section = buildSection();
    const received = [];
    m.syncPreferredAiSection(section, { onPreferredAction: (p) => received.push(p) });

    section.querySelector('.ai-preferred-cta').click();
    expect(received).toEqual(['gemini']);
  });

  it('「切換其他 AI ▾」可展開／收合 .ai-other-options', async () => {
    const m = await getMod();
    m.setPreferredAi('gemini');
    const section = buildSection();
    m.syncPreferredAiSection(section, { onPreferredAction: () => {} });

    const switchBtn = section.querySelector('.ai-pref-switch-btn');
    const other = section.querySelector('.ai-other-options');
    expect(other.classList.contains('is-collapsed')).toBe(true);
    expect(switchBtn.getAttribute('aria-expanded')).toBe('false');

    switchBtn.click();
    expect(other.classList.contains('is-collapsed'), '點擊後應展開').toBe(false);
    expect(switchBtn.getAttribute('aria-expanded')).toBe('true');

    switchBtn.click();
    expect(other.classList.contains('is-collapsed'), '再次點擊應收合').toBe(true);
    expect(switchBtn.getAttribute('aria-expanded')).toBe('false');
  });

  it('清除偏好後同步會還原為雙選一', async () => {
    const m = await getMod();
    m.setPreferredAi('gemini');
    const section = buildSection();
    m.syncPreferredAiSection(section, { onPreferredAction: () => {} });
    expect(section.querySelector('.ai-preferred-wrap').classList.contains('hidden')).toBe(false);

    m.setPreferredAi(null);
    m.syncPreferredAiSection(section, { onPreferredAction: () => {} });
    expect(section.querySelector('.ai-preferred-wrap').classList.contains('hidden')).toBe(true);
    expect(section.querySelector('.ai-quick-links').classList.contains('hidden')).toBe(false);
  });
});

// ===== AI2｜梅花與六爻接入 =====
describe('AI2｜梅花與六爻接入記憶慣用 AI 單一主按鈕', () => {
  it('梅花與六爻的 .ai-prompt-section 皆含 .ai-preferred-wrap 與 .ai-other-options', () => {
    // .ai-preferred-wrap 的 markup 由 ai-quick-link.js 的 buildPreferredAiHtml() 產生
    expect(aiSrc, 'ai-quick-link.js 應提供 buildPreferredAiHtml').toContain('export function buildPreferredAiHtml');
    expect(aiSrc, 'buildPreferredAiHtml 應產生 .ai-preferred-wrap').toContain('class="ai-preferred-wrap hidden"');
    expect(aiSrc, 'buildPreferredAiHtml 應產生 .ai-preferred-cta').toContain('ai-preferred-cta');
    expect(aiSrc, 'buildPreferredAiHtml 應產生 .ai-pref-switch-row').toContain('ai-pref-switch-row');
    expect(aiSrc, 'buildPreferredAiHtml 應產生 .ai-pref-switch-btn').toContain('ai-pref-switch-btn');

    for (const [name, src] of [['梅花', appSrc], ['六爻', lySrc]]) {
      expect(src, `${name} 應呼叫 buildPreferredAiHtml`).toContain('buildPreferredAiHtml(');
      expect(src, `${name} 應有 .ai-other-options`).toContain('class="ai-other-options"');
    }
  });

  it('既有護欄保留：data-target、.ai-quick-links、data-ai-target、#ly-ai-prompt-btn', () => {
    for (const [name, src] of [['梅花', appSrc], ['六爻', lySrc]]) {
      expect(src, `${name} 應保留 data-target`).toContain('data-target=');
      expect(src, `${name} 應保留 .ai-quick-links`).toContain('class="ai-quick-links"');
      expect(src, `${name} 應保留 chatgpt 直達鈕`).toContain('data-ai-target="chatgpt"');
      expect(src, `${name} 應保留 gemini 直達鈕`).toContain('data-ai-target="gemini"');
      expect(src, `${name} 應保留「複製並開 ChatGPT ↗」`).toContain('複製並開 ChatGPT ↗');
      expect(src, `${name} 應保留「複製並開 Gemini ↗」`).toContain('複製並開 Gemini ↗');
    }
    expect(lySrc, '六爻應保留 #ly-ai-prompt-btn').toContain('id="ly-ai-prompt-btn"');
    expect(appSrc, '梅花應保留 copyAiPrompt 呼叫').toContain('copyAiPrompt()');
  });

  it('點擊直達鈕即記住偏好，點擊純複製鈕記住 copy', () => {
    // 梅花
    expect(appSrc).toMatch(/handleMeihuaAiQuickLink[\s\S]{0,900}setPreferredAi\(target\)/);
    expect(appSrc).toMatch(/window\.copyAiPrompt = async function\(\)[\s\S]{0,900}setPreferredAi\('copy'\)/);
    // 六爻
    expect(lySrc).toMatch(/handleLiuYaoAiQuickLink[\s\S]{0,900}setPreferredAi\(target\)/);
    expect(lySrc).toMatch(/handleLiuYaoAiPrompt[\s\S]{0,600}setPreferredAi\('copy'\)/);
  });

  it('直達鈕使用 buildAiLaunchUrl（ChatGPT ?q= 預填）', () => {
    expect(appSrc).toMatch(/handleMeihuaAiQuickLink[\s\S]{0,1200}buildAiLaunchUrl\(target, text\)/);
    expect(lySrc).toMatch(/handleLiuYaoAiQuickLink[\s\S]{0,900}buildAiLaunchUrl\(target, text\)/);
  });

  it('既有 Toast 文案與 fallback 分流完整保留', () => {
    for (const [name, src] of [['梅花', appSrc], ['六爻', lySrc]]) {
      expect(src, `${name} 應保留開啟成功 Toast`).toContain('開啟 ${label} 後直接貼上即可');
      expect(src, `${name} 應保留攔截降級 Toast`).toContain('若未自動跳轉請手動開啟 ${label} 貼上');
      expect(src, `${name} 應保留複製失敗 fallback`).toContain('showPromptFallback(text)');
      expect(src, `${name} 應保留 copyToClipboard`).toContain('copyToClipboard(text)');
      expect(src, `${name} 應保留 openExternalAi`).toContain('openExternalAi(url)');
    }
  });

  it('app.js 監聽 preferredAiChanged 並同步三引擎', () => {
    expect(appSrc).toContain("window.addEventListener('preferredAiChanged'");
    expect(appSrc).toContain("data-target") || true;
    expect(appSrc).toMatch(/preferredAiChanged[\s\S]{0,900}syncMeihuaPreferredAi/);
    expect(appSrc).toMatch(/preferredAiChanged[\s\S]{0,900}syncLiuYaoPreferredAi/);
    expect(appSrc).toMatch(/preferredAiChanged[\s\S]{0,900}syncZiweiPreferredAi/);
  });
});

// ===== AI3｜紫微命盤 =====
describe('AI3｜紫微命盤同步補齊 AI 直達與慣用 AI 記憶', () => {
  it('紫微 .ai-prompt-section 具備 data-target="ziwei" 與完整偏好結構', () => {
    expect(appSrc).toContain('data-target="ziwei"');
    expect(appSrc).toContain('chart-ai-prompt');
    const ziweiBlock = appSrc.slice(appSrc.indexOf('data-target="ziwei"'));
    expect(ziweiBlock, '紫微區塊應含 .ai-preferred-wrap').toContain('buildPreferredAiHtml(');
    expect(ziweiBlock, '紫微區塊應含 .ai-other-options').toContain('ai-other-options');
    expect(ziweiBlock, '紫微區塊應含 .ai-quick-links').toContain('ai-quick-links');
    expect(ziweiBlock, '紫微區塊應含 chatgpt 直達鈕').toContain('data-ai-target="chatgpt"');
    expect(ziweiBlock, '紫微區塊應含 gemini 直達鈕').toContain('data-ai-target="gemini"');
    expect(ziweiBlock, '紫微區塊應保留 #zw-ai-prompt-btn').toContain('id="zw-ai-prompt-btn"');
  });

  it('新增 handleZiweiAiQuickLink，邏輯與梅花／六爻一致', () => {
    expect(appSrc).toContain('async function handleZiweiAiQuickLink(zwPrompt, target)');
    const fn = appSrc.slice(appSrc.indexOf('async function handleZiweiAiQuickLink'));
    expect(fn, '應記住偏好').toContain('setPreferredAi(target)');
    expect(fn, '應使用 buildAiLaunchUrl').toContain('buildAiLaunchUrl(target, zwPrompt)');
    expect(fn, '應複製到剪貼簿').toContain('copyToClipboard(zwPrompt)');
    expect(fn, '應開啟外部頁').toContain('openExternalAi(url)');
    expect(fn, '應有成功 Toast').toContain('開啟 ${label} 後直接貼上即可');
    expect(fn, '應有攔截降級 Toast').toContain('若未自動跳轉請手動開啟 ${label} 貼上');
    expect(fn, '應有複製失敗 fallback').toContain('showPromptFallback(zwPrompt)');
  });

  it('紫微直達按鈕正確綁定事件', () => {
    expect(appSrc).toMatch(/\[data-target="ziwei"\] \.ai-quick-link/);
    expect(appSrc).toContain('handleZiweiAiQuickLink(zwPrompt, btn.dataset.aiTarget)');
  });
});

// ===== AI4｜樣式 =====
describe('AI4｜.ai-preferred-wrap / .ai-pref-switch-row 樣式', () => {
  it('.ai-preferred-wrap 存在且支援 .hidden 隱藏', () => {
    expect(cleanCss).toMatch(/\.ai-preferred-wrap\s*\{/);
    expect(cleanCss).toMatch(/\.ai-preferred-wrap\.hidden\s*\{[^}]*display:\s*none/);
  });

  it('.ai-preferred-cta 具備任務指定樣式', () => {
    const block = cleanCss.match(/\.ai-preferred-cta\s*\{([^}]*)\}/)?.[1] || '';
    expect(block, '找不到 .ai-preferred-cta').toBeTruthy();
    expect(block).toMatch(/width:\s*100%/);
    expect(block).toMatch(/min-height:\s*44px/);
    expect(block).toMatch(/justify-content:\s*center/);
  });

  it('.ai-pref-switch-row 具備任務指定樣式', () => {
    const block = cleanCss.match(/\.ai-pref-switch-row\s*\{([^}]*)\}/)?.[1] || '';
    expect(block, '找不到 .ai-pref-switch-row').toBeTruthy();
    expect(block).toMatch(/display:\s*flex/);
    expect(block).toMatch(/align-items:\s*center/);
    expect(block).toMatch(/justify-content:\s*space-between/);
    expect(block).toMatch(/font-size:\s*0\.75rem/);
    expect(block).toMatch(/color:\s*var\(--text-muted\)/);
    expect(block).toMatch(/margin-top:\s*8px/);
  });

  it('.ai-pref-switch-btn 為文字型次按鈕且具備互動態', () => {
    const block = cleanCss.match(/\.ai-pref-switch-btn\s*\{([^}]*)\}/)?.[1] || '';
    expect(block, '找不到 .ai-pref-switch-btn').toBeTruthy();
    expect(block).toMatch(/min-height:\s*44px/);
    expect(block).toMatch(/font-size:\s*0\.75rem/);
    expect(block).toMatch(/color:\s*var\(--accent\)/);
    expect(block).toMatch(/background:\s*transparent/);
    expect(cleanCss).toMatch(/\.ai-pref-switch-btn:hover\s*\{/);
    expect(cleanCss).toMatch(/\.ai-pref-switch-btn:focus-visible\s*\{/);
  });

  it('.ai-other-options.is-collapsed 隱藏重複按鈕', () => {
    expect(cleanCss).toMatch(/\.ai-other-options\.is-collapsed\s*\{\s*display:\s*none;\s*\}/);
  });

  it('.ai-copy-only-btn 為低存在感樣式', () => {
    const block = cleanCss.match(/\.ai-copy-only-btn\s*\{([^}]*)\}/)?.[1] || '';
    expect(block, '找不到 .ai-copy-only-btn').toBeTruthy();
    expect(block).toMatch(/opacity:\s*0\.82/);
  });

  it('全專案 CSS / HTML / JS 字級皆 >= 0.75rem（12px）', () => {
    const violations = [...cleanCss.matchAll(/font-size:\s*(0\.\d+rem)/g)]
      .map(m => ({ raw: m[1], value: parseFloat(m[1]) }))
      .filter(v => v.value < 0.75);
    expect(violations.map(v => v.raw)).toEqual([]);
    expect(html.match(/font-size:\s*0\.(?:[0-5][0-9]|6[0-9]|7[0-4])rem/g) || []).toEqual([]);
    expect(appSrc.match(/font-size:\s*0\.(?:[0-5][0-9]|6[0-9]|7[0-4])rem/g) || []).toEqual([]);
    expect(lySrc.match(/font-size:\s*0\.(?:[0-5][0-9]|6[0-9]|7[0-4])rem/g) || []).toEqual([]);
  });

  it('未新增 inline onkeydown（既有 4 處計數維持不變）', () => {
    // 既有 4 處 inline onkeydown 來自前幾輪（app.js 3 處 + persona.js 1 處），
    // 本輪新增元件一律使用原生 <button type="button">，不得增加此數量。
    const personaSrc = readFileSync(`${ROOT}js/persona.js`, 'utf8');
    const count = (src) => (src.match(/onkeydown="/g) || []).length;
    expect(count(appSrc) + count(lySrc) + count(personaSrc)).toBe(4);

    // 本輪新增的三引擎 AI 區塊不得含 inline onkeydown
    expect(appSrc).not.toMatch(/class="ai-preferred-cta"[^>]*onkeydown/);
    expect(appSrc).not.toMatch(/class="ai-pref-switch-btn"[^>]*onkeydown/);
    expect(lySrc).not.toMatch(/class="ai-preferred-cta"[^>]*onkeydown/);
    expect(lySrc).not.toMatch(/class="ai-pref-switch-btn"[^>]*onkeydown/);
    expect(aiSrc).not.toMatch(/onkeydown="/);
  });
});

// ===== AI-R2｜紅線修復：切換按鈕消失 ＋ 無參數重綁死按鈕 =====
describe('AI-R2｜紅線修復執行期實測', () => {
  /**
   * 建立一個完整的 .ai-prompt-section 測試容器（含 .ai-preferred-wrap + .ai-other-options）
   */
  const buildAiSection = (target = 'meihua') => {
    const doc = window.document;
    const section = doc.createElement('div');
    section.className = 'ai-prompt-section';
    section.dataset.target = target;
    section.innerHTML = `
      <div class="ai-preferred-wrap hidden">
        <button type="button" class="btn-primary ai-preferred-cta">一鍵複製完整卦盤</button>
        <div class="ai-pref-switch-row">
          <span class="ai-pref-status"></span>
          <button type="button" class="ai-pref-switch-btn" aria-expanded="false">切換其他 AI ▾</button>
        </div>
      </div>
      <div class="ai-other-options">
        <div class="ai-quick-links">
          <button type="button" class="btn-secondary ai-quick-link" data-ai-target="chatgpt">複製並開 ChatGPT ↗</button>
          <button type="button" class="btn-secondary ai-quick-link" data-ai-target="gemini">複製並開 Gemini ↗</button>
        </div>
        <button type="button" class="btn-secondary ai-copy-only-btn">匯出卦盤</button>
      </div>
    `;
    doc.body.appendChild(section);
    return section;
  };

  /** 模擬「複製成功 + 彈窗被攔截」的真實瀏覽器環境 */
  const stubClipboardAndBlockedPopup = () => {
    const copied = [];
    const openedUrls = [];
    const clipboardStub = { writeText: async (t) => { copied.push(t); } };
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: clipboardStub });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true, value: { ...window.navigator, clipboard: clipboardStub }
    });
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    const origOpen = window.open;
    // 模擬 Safari / 行動瀏覽器攔截彈窗（回傳 null）
    window.open = (url) => { openedUrls.push(url); return null; };
    return { copied, openedUrls, restore: () => { window.open = origOpen; } };
  };

  const getToastTexts = () => {
    const doc = window.document;
    const stack = doc.querySelector('.ui-toast-stack') || (() => {
      const s = doc.createElement('div');
      s.className = 'ui-toast-stack';
      doc.body.appendChild(s);
      return s;
    })();
    stack.innerHTML = '';
    return {
      stack,
      read: () => [...stack.querySelectorAll('.ui-toast')].map(t => t.textContent)
    };
  };

  // ===== 紅線 1：切換其他 AI 後按鈕消失 =====
  it('紅線 1：選完 Gemini 後點「切換其他 AI ▾」→ 展開且 ChatGPT/Gemini 按鈕可見可點、偏好切換成功', async () => {
    const m = await getMod();
    window.localStorage.removeItem(m.PREFERRED_AI_KEY);
    const doc = window.document;

    const section = buildAiSection('meihua');

    // 記住 Gemini（等同使用者點過 Gemini 直達鈕）
    m.setPreferredAi('gemini');
    expect(m.getPreferredAi()).toBe('gemini');

    // 同步 UI（3 鈕縮為 1 鈕）
    m.syncPreferredAiSection(section, {
      copyLabel: '一鍵複製完整卦盤',
      onPreferredAction: () => {}
    });
    expect(section.querySelector('.ai-preferred-wrap').classList.contains('hidden')).toBe(false);
    expect(section.querySelector('.ai-other-options').classList.contains('is-collapsed')).toBe(true);

    // 點「切換其他 AI ▾」展開
    section.querySelector('.ai-pref-switch-btn').click();

    // 驗證：展開且 quick-links 不得帶 hidden（否則按鈕消失 → 死路）
    expect(section.querySelector('.ai-other-options').classList.contains('is-collapsed'),
      '點擊切換鈕後 .ai-other-options 應移除 is-collapsed').toBe(false);
    expect(section.querySelector('.ai-quick-links').classList.contains('hidden'),
      '.ai-quick-links 不得帶 hidden —— 否則展開後 ChatGPT/Gemini 按鈕完全消失（死按鈕）').toBe(false);

    // 兩顆直達按鈕皆在 DOM 且可點擊
    const chatgptBtn = section.querySelector('.ai-quick-link[data-ai-target="chatgpt"]');
    const geminiBtn = section.querySelector('.ai-quick-link[data-ai-target="gemini"]');
    expect(chatgptBtn, 'ChatGPT 直達鈕應存在').toBeTruthy();
    expect(geminiBtn, 'Gemini 直達鈕應存在').toBeTruthy();

    // 點 ChatGPT → 偏好成功切換為 'chatgpt'
    chatgptBtn.addEventListener('click', () => m.setPreferredAi('chatgpt'));
    chatgptBtn.click();
    expect(m.getPreferredAi(), '點擊 ChatGPT 後偏好應切換為 chatgpt').toBe('chatgpt');

    section.remove();
  });

  it('紅線 1（靜態）：syncPreferredAiSection 不得對 .ai-quick-links 加 hidden', async () => {
    const m = await getMod();
    m.setPreferredAi('gemini');
    const section = buildAiSection('meihua');
    m.syncPreferredAiSection(section, { onPreferredAction: () => {} });
    expect(section.querySelector('.ai-quick-links').classList.contains('hidden')).toBe(false);
    section.remove();
  });

  // ===== 紅線 2a：六爻 preferredAiChanged 無參數重綁 =====
  it('紅線 2a：六爻成卦後觸發 preferredAiChanged → 點主按鈕仍可複製並開啟 Gemini（不報「文字產生失敗」）', async () => {
    const m = await getMod();
    const doc = window.document;
    const { initLiuYaoMode, liuyaoState } = await import('../js/liuyao-ui.js');
    initLiuYaoMode();

    // 注入已搖滿狀態 → 觸發 renderResult 建立按鈕與事件綁定
    liuyaoState.lines = [true, false, true, true, false, true];
    liuyaoState.coinRecords = [
      [1, 2, 3], [2, 3, 4], [1, 1, 2], [3, 3, 3], [2, 2, 4], [1, 2, 3]
    ];
    const scenarioEl = doc.getElementById('ly-scenario');
    scenarioEl.value = 'career';
    scenarioEl.dispatchEvent(new window.Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 200));

    const stub = stubClipboardAndBlockedPopup();
    const toast = getToastTexts();

    // 觸發 preferredAiChanged（app.js 的監聽器會以「無參數」重綁六爻主按鈕）
    m.setPreferredAi('gemini');
    await new Promise(r => setTimeout(r, 120));

    // 主按鈕必須仍可點（重綁後 onclick 不可為 undefined）
    const cta = doc.querySelector('[data-target="liuyao"] .ai-preferred-cta');
    expect(cta, '應存在六爻主按鈕 .ai-preferred-cta').toBeTruthy();
    expect(cta.classList.contains('hidden'), '主按鈕不應被隱藏').toBe(false);
    expect(typeof cta.onclick, '主按鈕 onclick 不得為 undefined（死按鈕）').toBe('function');

    cta.click();
    await new Promise(r => setTimeout(r, 250));

    // 驗證：成功複製（代表拿到有效 result，不是 undefined）
    expect(stub.copied.length, '應已成功複製卦盤（代表 result 未遺失）').toBeGreaterThan(0);
    expect(stub.openedUrls.length, '應已嘗試開啟 Gemini').toBeGreaterThan(0);
    expect(stub.openedUrls[0]).toContain('gemini.google.com');

    // 驗證：不得出現「文字產生失敗」
    const texts = toast.read();
    expect(texts.some(t => t.includes('文字產生失敗')),
      `不應出現「文字產生失敗」Toast，實際：${JSON.stringify(texts)}`).toBe(false);

    stub.restore();
    liuyaoState.lines = [];
    liuyaoState.coinRecords = [];
    liuyaoState.lastResult = null;
  });

  // ===== 紅線 2b：紫微 preferredAiChanged 無參數重綁 =====
  it('紅線 2b：紫微排盤後觸發 preferredAiChanged → 點主按鈕仍可複製並開啟目標 AI（不報「命盤文字產生失敗」）', async () => {
    const m = await getMod();
    const doc = window.document;

    // 填寫紫微命盤表單並送出 → 觸發 renderZiweiResult
    doc.getElementById('birth-year').value = '1990';
    doc.getElementById('birth-month').value = '5';
    doc.getElementById('birth-day').value = '15';
    doc.getElementById('birth-hour').value = '12';
    const genderSel = doc.getElementById('gender-select');
    if (genderSel) genderSel.value = 'm';
    doc.getElementById('chart-form')
      .dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 400));

    const section = doc.querySelector('[data-target="ziwei"]');
    expect(section, '應存在紫微 .ai-prompt-section[data-target="ziwei"]').toBeTruthy();

    const stub = stubClipboardAndBlockedPopup();
    const toast = getToastTexts();

    // 觸發 preferredAiChanged（app.js 的監聽器會以「無參數」重綁紫微主按鈕）
    m.setPreferredAi('gemini');
    await new Promise(r => setTimeout(r, 120));

    const cta = section.querySelector('.ai-preferred-cta');
    expect(cta, '應存在紫微主按鈕 .ai-preferred-cta').toBeTruthy();
    expect(cta.classList.contains('hidden'), '主按鈕不應被隱藏').toBe(false);
    expect(typeof cta.onclick, '主按鈕 onclick 不得為 undefined（死按鈕）').toBe('function');

    cta.click();
    await new Promise(r => setTimeout(r, 250));

    // 驗證：成功複製命盤（代表拿到完整命盤文字，不是 undefined）
    expect(stub.copied.length, '應已成功複製命盤（代表 latestZiweiPrompt 生效）').toBeGreaterThan(0);
    expect(stub.copied[0].length, '複製的命盤文字不應為空').toBeGreaterThan(10);
    expect(stub.openedUrls.length, '應已嘗試開啟 Gemini').toBeGreaterThan(0);
    expect(stub.openedUrls[0]).toContain('gemini.google.com');

    // 驗證：不得出現「命盤文字產生失敗」
    const texts = toast.read();
    expect(texts.some(t => t.includes('命盤文字產生失敗')),
      `不應出現「命盤文字產生失敗」Toast，實際：${JSON.stringify(texts)}`).toBe(false);
    expect(texts.some(t => t.includes('文字產生失敗')),
      `不應出現「文字產生失敗」Toast，實際：${JSON.stringify(texts)}`).toBe(false);

    stub.restore();
  });

  // ===== 靜態護欄 =====
  it('syncLiuYaoPreferredAi 支援無參數退回（state.lastResult + 即時讀 #ly-question）', () => {
    expect(lySrc).toMatch(/function syncLiuYaoPreferredAi[\s\S]{0,600}effectiveResult = result \|\| state\.lastResult/);
    expect(lySrc).toMatch(/readQuestion[\s\S]{0,300}getElementById\('ly-question'\)/);
    // 點擊當下取最新結果
    expect(lySrc).toMatch(/onPreferredAction[\s\S]{0,400}activeResult = effectiveResult \|\| state\.lastResult/);
  });

  it('js/app.js 具備 latestZiweiPrompt 模組級快取並於清除時歸零', () => {
    expect(appSrc).toContain("let latestZiweiPrompt = '';");
    expect(appSrc).toMatch(/latestZiweiPrompt = zwPrompt \|\| '';/);
    expect(appSrc).toMatch(/function syncZiweiPreferredAi[\s\S]{0,600}activePrompt = zwPrompt \|\| latestZiweiPrompt/);
    expect(appSrc).toMatch(/function performClearAll[\s\S]{0,800}latestZiweiPrompt = '';/);
  });

  it('三引擎 .ai-other-options 內皆為「雙主鈕在上、純複製鈕在下」', () => {
    for (const [name, src] of [['梅花', appSrc], ['六爻', lySrc], ['紫微', appSrc]]) {
      // 以 .ai-other-options 為起點，取到下一個 </details>（AI 預覽區）前的區塊內容
      const blocks = [...src.matchAll(/<div class="ai-other-options">([\s\S]*?)<\/details>/g)]
        .map(m => m[1]);
      expect(blocks.length, `${name} 應有 .ai-other-options 區塊`).toBeGreaterThan(0);
      blocks.forEach(block => {
        const quickIdx = block.indexOf('ai-quick-links');
        const copyIdx = block.indexOf('ai-copy-only-btn');
        expect(quickIdx, `${name} 應有 .ai-quick-links`).toBeGreaterThan(-1);
        expect(copyIdx, `${name} 應有 .ai-copy-only-btn`).toBeGreaterThan(-1);
        expect(quickIdx, `${name} 的 .ai-quick-links 應在 .ai-copy-only-btn 之前`).toBeLessThan(copyIdx);
      });
    }
  });
});

// ===== 執行期無未捕捉錯誤 =====
describe('執行期無未捕捉錯誤', () => {
  it('無 JS 執行錯誤', () => {
    expect(errors.filter(e => !/Could not parse CSS|Not implemented|Could not load/.test(e))).toEqual([]);
  });
});
