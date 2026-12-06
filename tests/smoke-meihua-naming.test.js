/**
 * 梅花易數正名 回歸測試（v4.4 方案 A｜MH1–MH3）
 *
 * 驗證本輪 UI Executor 批次實作：
 *  - MH1 梅花易數全站正名（導覽列／面板標題／朱砂方印／結果區／快捷鍵）
 *  - MH2 「梅花 vs 六爻」一句話差異引導 ＋ `/#meihua` 網址直達（保留 `/#decision` 相容）
 *  - MH3 `.mh-intro` 樣式與 `.ly-intro` 完全一致
 *
 * 護欄（不可破壞既有相容性）：
 *  - 必須保留 `data-mode="decision"` 與 `data-panel="decision"`
 *  - 首屏快占條按鈕文字為「文王六爻卦」「梅花快占」「查紫微盤」
 *  - 全站不得出現 < 0.75rem（12px）字級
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

const html = readFileSync(`${ROOT}index.html`, 'utf8');
const appSrc = readFileSync(`${ROOT}js/app.js`, 'utf8');
const css = readFileSync(`${ROOT}css/style.css`, 'utf8');
const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, '');

// ===== MH1｜梅花易數全站正名 =====
describe('MH1｜梅花易數全站正名', () => {
  it('導覽列分頁顯示「梅花快占」與「文王六爻」，且保留 data-mode 相容', () => {
    const btn = window.document.querySelector('.nav-btn[data-mode="decision"]');
    expect(btn, '找不到 data-mode="decision" 導覽按鈕').toBeTruthy();
    expect(btn.querySelector('span').textContent.trim()).toBe('梅花快占');
    expect(btn.getAttribute('role')).toBe('tab');
    // 相容性：data-mode 必須仍為 decision
    expect(btn.dataset.mode).toBe('decision');

    const lyBtn = window.document.querySelector('.nav-btn[data-mode="liuyao"]');
    expect(lyBtn.querySelector('span').textContent.trim()).toBe('文王六爻');
  });

  it('面板標題為「梅花快占 · 梅花易數」，朱砂方印為「梅」', () => {
    const panel = window.document.querySelector('[data-panel="decision"]');
    expect(panel, '找不到 data-panel="decision" 面板').toBeTruthy();

    const title = panel.querySelector('.input-title');
    expect(title.textContent.trim()).toBe('梅花快占 · 梅花易數');

    const seal = panel.querySelector('.seal-mark');
    expect(seal, '找不到梅花朱砂方印').toBeTruthy();
    expect(seal.textContent.trim()).toBe('梅');
    expect(seal.getAttribute('aria-hidden')).toBe('true');
  });

  it('結果區標題為「梅花快占結果」，佔位引導為梅花易數一句話', () => {
    const panel = window.document.querySelector('[data-panel="decision"]');
    const resultArea = panel.querySelector('#result-area');
    expect(resultArea, '找不到 #result-area').toBeTruthy();

    const title = resultArea.parentElement.querySelector('.input-title');
    expect(title.textContent.trim()).toBe('梅花快占結果');

    const placeholder = resultArea.querySelector('.placeholder');
    expect(placeholder, '找不到結果區佔位引導').toBeTruthy();
    expect(placeholder.textContent).toContain('梅花易數');
    expect(placeholder.textContent).toContain('靜心起卦');
  });

  it('快捷鍵提示為「D 梅花快占」「L 文王六爻」', () => {
    const hint = window.document.querySelector('.keyboard-hint');
    expect(hint, '找不到 .keyboard-hint').toBeTruthy();
    expect(hint.textContent).toContain('D');
    expect(hint.textContent).toContain('梅花快占');
    expect(hint.textContent).toContain('文王六爻');
    expect(hint.textContent, '快捷鍵提示不應殘留「決策」舊稱').not.toContain('決策');
  });

  it('全站不再以「決策」稱呼梅花面板（舊文案已全面正名）', () => {
    // 導覽列、快捷鍵提示、面板標題、結果標題皆不得殘留「決策」舊稱
    expect(html).not.toContain('<span>決策</span>');
    expect(html).not.toContain('<kbd>D</kbd> 決策');
    expect(html).not.toContain('>占卜結果<');
    expect(html).not.toContain('<span class="seal-mark" aria-hidden="true">占</span>');
  });

  it('相容性護欄：data-mode="decision" 與 data-panel="decision" 皆保留', () => {
    expect(html).toContain('data-mode="decision"');
    expect(html).toContain('data-panel="decision"');
  });

  it('首屏快占條按鈕為「文王六爻卦」「梅花快占」「查紫微盤」', () => {
    const section = window.document.querySelector('.today-quick-section');
    expect(section, '找不到 .today-quick-section').toBeTruthy();
    const buttons = [...section.querySelectorAll('.today-quick-actions button')].map(b => b.textContent.trim());
    expect(buttons).toEqual(['文王六爻卦', '梅花快占', '查紫微盤']);
  });
});

// ===== MH2｜雙卜法差異引導 + #meihua 直達 =====
describe('MH2｜雙卜法差異引導與 #meihua 網址直達', () => {
  it('首屏快占條含一句話「梅花快占 vs 文王六爻卦」選用對照', () => {
    const hint = window.document.querySelector('.today-quick-hint');
    expect(hint, '找不到 .today-quick-hint').toBeTruthy();
    const text = hint.textContent;
    expect(text, '應提到梅花快占').toContain('梅花快占');
    expect(text, '應提到文王六爻卦').toContain('文王六爻卦');
    expect(text, '應說明快速看方向').toContain('方向');
    expect(text, '應說明深看局勢與用神').toContain('用神');
  });

  it('梅花面板含 .mh-intro 特色說明，且位於面板標題之後', () => {
    const panel = window.document.querySelector('[data-panel="decision"]');
    const intro = panel.querySelector('.mh-intro');
    expect(intro, '找不到 .mh-intro').toBeTruthy();
    const text = intro.textContent.replace(/\s+/g, ' ').trim();
    expect(text).toContain('梅花易數');
    expect(text).toContain('邵雍');
    expect(text).toContain('體用');
    expect(text).toContain('不需搖錢');

    // 位置：.mh-intro 必須在 .input-title（梅花快占 · 梅花易數）之後
    const htmlPanel = html.slice(html.indexOf('data-panel="decision"'));
    const titleIdx = htmlPanel.indexOf('梅花快占 · 梅花易數');
    const introIdx = htmlPanel.indexOf('class="mh-intro"');
    expect(titleIdx, '找不到梅花面板標題').toBeGreaterThan(-1);
    expect(introIdx, '找不到 .mh-intro').toBeGreaterThan(-1);
    expect(introIdx, '.mh-intro 應在面板標題之後').toBeGreaterThan(titleIdx);
  });

  it('六爻 .ly-intro 補上與梅花互補的差異說明', () => {
    const panel = window.document.querySelector('[data-panel="liuyao"]');
    const intro = panel.querySelector('.ly-intro');
    expect(intro, '找不到 .ly-intro').toBeTruthy();
    const text = intro.textContent.replace(/\s+/g, ' ').trim();
    expect(text).toContain('重要抉擇');
    expect(text).toContain('用神旺衰');
    expect(text).toContain('古銅錢');
  });

  it('app.js 定義 HASH_ALIASES 別名映射（meihua → decision）', () => {
    expect(appSrc).toContain("const HASH_ALIASES = { meihua: 'decision' };");
    expect(appSrc).toContain('const target = HASH_ALIASES[raw] || raw;');
    // 相容：原本的 #decision 仍須有效
    expect(appSrc).toContain("const VALID_MODES = ['today', 'decision', 'liuyao', 'chart', 'dashboard'];");
  });

  it('執行期實測：/#meihua 自動切至梅花面板（今日面板隱藏）', async () => {
    const doc = window.document;

    // 先回到今日，確保 hash 變更確實觸發切換
    window.location.hash = '#today';
    window.dispatchEvent(new window.Event('hashchange'));
    await new Promise(r => setTimeout(r, 120));

    // 模擬使用者貼上 /#meihua 直達連結
    window.location.hash = '#meihua';
    window.dispatchEvent(new window.Event('hashchange'));
    await new Promise(r => setTimeout(r, 120));

    const activeBtn = doc.querySelector('.nav-btn.active');
    expect(activeBtn, '應有作用中的導覽按鈕').toBeTruthy();
    expect(activeBtn.dataset.mode, '應切至 decision（梅花）').toBe('decision');

    const mhPanel = doc.querySelector('[data-panel="decision"]');
    const todayPanel = doc.querySelector('[data-panel="today"]');
    expect(mhPanel.classList.contains('hidden'), '梅花面板應顯示').toBe(false);
    expect(todayPanel.classList.contains('hidden'), '今日面板應隱藏').toBe(true);

    // aria-selected 同步
    expect(activeBtn.getAttribute('aria-selected')).toBe('true');
  });

  it('執行期實測：/#decision 舊連結仍相容可直達', async () => {
    const doc = window.document;

    window.location.hash = '#today';
    window.dispatchEvent(new window.Event('hashchange'));
    await new Promise(r => setTimeout(r, 100));

    window.location.hash = '#decision';
    window.dispatchEvent(new window.Event('hashchange'));
    await new Promise(r => setTimeout(r, 100));

    const activeBtn = doc.querySelector('.nav-btn.active');
    expect(activeBtn.dataset.mode).toBe('decision');
    expect(doc.querySelector('[data-panel="decision"]').classList.contains('hidden')).toBe(false);
  });

  it('執行期實測：無效 hash 不會切換面板（防呆）', async () => {
    const doc = window.document;

    window.location.hash = '#meihua';
    window.dispatchEvent(new window.Event('hashchange'));
    await new Promise(r => setTimeout(r, 100));

    window.location.hash = '#not-a-mode';
    window.dispatchEvent(new window.Event('hashchange'));
    await new Promise(r => setTimeout(r, 100));

    // 應維持原模式，不應跳到任何錯誤面板
    expect(doc.querySelector('.nav-btn.active').dataset.mode).toBe('decision');
  });
});

// ===== MH3｜.mh-intro 樣式 =====
describe('MH3｜.mh-intro 與 .ly-intro 樣式一致', () => {
  it('兩個 intro 類別共用同一組樣式宣告', () => {
    expect(cleanCss).toMatch(/\.ly-intro,\s*\n\.mh-intro\s*\{/);
  });

  it('.mh-intro 具備任務指定的完整樣式集', () => {
    const block = cleanCss.match(/\.ly-intro,\s*\n\.mh-intro\s*\{([^}]*)\}/)?.[1] || '';
    expect(block, '找不到 .ly-intro, .mh-intro 共用樣式區塊').toBeTruthy();
    expect(block).toMatch(/font-size:\s*0\.8125rem/);
    expect(block).toMatch(/color:\s*var\(--text-muted\)/);
    expect(block).toMatch(/background:\s*var\(--bg-input\)/);
    expect(block).toMatch(/border:\s*1px solid var\(--border\)/);
    expect(block).toMatch(/border-radius:\s*var\(--radius-sm\)/);
    expect(block).toMatch(/padding:\s*12px 14px/);
    expect(block).toMatch(/margin-bottom:\s*16px/);
  });

  it('.mh-intro 與 .ly-intro 的樣式宣告完全一致（逐行比對）', () => {
    const shared = cleanCss.match(/\.ly-intro,\s*\n\.mh-intro\s*\{([^}]*)\}/)?.[1] || '';
    expect(shared, '應存在共用樣式區塊').toBeTruthy();
    // 確認 .mh-intro 未被另行覆寫成不同樣式
    // 單獨的 .mh-intro { ... } 區塊（前方不是 .ly-intro,）即為獨立覆寫
    const standalone = [...cleanCss.matchAll(/(?:^|[{};]\s*)\.mh-intro\s*\{([^}]*)\}/g)];
    expect(standalone.length, '.mh-intro 不應有獨立覆寫樣式').toBe(0);
  });

  it('全站字級皆 >= 0.75rem（12px，護欄）', () => {
    // 0.75rem = 12px；任何小於 0.75rem 的字級皆違反可讀性護欄
    const violations = [...cleanCss.matchAll(/font-size:\s*(0\.\d+rem)/g)]
      .map(m => ({ raw: m[1], value: parseFloat(m[1]) }))
      .filter(v => v.value < 0.75);
    expect(
      violations.map(v => v.raw),
      `發現低於 12px 的字級：${violations.map(v => v.raw).join(', ')}`
    ).toEqual([]);
  });

  it('新增區塊不含 inline onkeydown（護欄）', () => {
    expect(html).not.toMatch(/<p class="mh-intro"[^>]*onkeydown/);
  });
});

// ===== 執行期無未捕捉錯誤 =====
describe('執行期無未捕捉錯誤', () => {
  it('無 JS 執行錯誤', () => {
    expect(errors.filter(e => !/Could not parse CSS|Not implemented|Could not load/.test(e))).toEqual([]);
  });
});
