/**
 * 手機友善與 iOS 實機優化 回歸測試（v4.5｜MB1–MB4）
 *
 * 驗證本輪 UI Executor 批次實作：
 *  - MB1 iOS Safari 16px 自動縮放根治 ＋ `inputmode="numeric"` ＋ 全面屏 safe-area 安全區
 *  - MB2 手機端底部固定 Tab Bar（Bottom Tab Bar）＋ 切頁自動回頂
 *  - MB3 紫微十二宮 375px 窄螢幕防擠壓排版與水平零溢位
 *
 * 護欄（不可破壞既有相容性）：
 *  - 第一個 `@media (max-width: 640px)` 區塊必須保留 `.keyboard-hint { display: none; }`
 *  - 全專案 CSS / HTML / JS 不得出現 < 0.75rem（12px）字級、不新增 inline `onkeydown`
 *  - 保留所有既有 DOM ID、class 與 `data-mode="decision"` 等屬性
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
const uiSrc = readFileSync(`${ROOT}js/ui.js`, 'utf8');
const css = readFileSync(`${ROOT}css/style.css`, 'utf8');
const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, '');

// ===== 第一個手機斷點區塊（護欄錨點） =====
const firstMobileBlock = (() => {
  const idx = cleanCss.indexOf('@media (max-width: 640px)');
  if (idx === -1) return '';
  // 以大括號深度找出此 @media 區塊的完整範圍
  let depth = 0, started = false;
  for (let i = idx; i < cleanCss.length; i++) {
    if (cleanCss[i] === '{') { depth++; started = true; }
    else if (cleanCss[i] === '}') {
      depth--;
      if (started && depth === 0) return cleanCss.slice(idx, i + 1);
    }
  }
  return cleanCss.slice(idx);
})();

// ===== MB1｜iOS 16px 防縮放 + inputmode + safe-area =====
describe('MB1｜iOS Safari 防強制縮放與行動端輸入優化', () => {
  it('手機斷點表單輸入字級為 1rem（16px，iOS 不再強制放大）', () => {
    const block = firstMobileBlock;
    expect(block, '找不到第一個 @media (max-width: 640px) 區塊').toBeTruthy();
    // 逐一確認每個選擇器皆納入 1rem 規則
    for (const sel of ['input[type="text"]', 'input[type="number"]', 'input[type="email"]', 'select', 'textarea']) {
      expect(block, `手機斷點應包含 ${sel}`).toContain(sel);
    }
    expect(block).toContain('.modal-body input');
    // 規則本體：font-size: 1rem
    const rule = block.match(/input\[type="text"\][\s\S]*?\.modal-body input\s*\{\s*font-size:\s*1rem;\s*\}/);
    expect(rule, '手機斷點應有涵蓋所有表單控制項的 font-size: 1rem 規則').toBeTruthy();
  });

  it('js/ui.js 的 Modal 輸入字級為 1rem（16px）', () => {
    const block = uiSrc.match(/\.ui-modal-textarea, \.ui-modal-input\s*\{([^}]*)\}/)?.[1] || '';
    expect(block, '找不到 .ui-modal-textarea, .ui-modal-input 樣式').toBeTruthy();
    expect(block).toMatch(/font-size:\s*1rem/);
    expect(block, 'Modal 輸入不得殘留 0.9375rem（15px，會觸發 iOS 放大）').not.toMatch(/0\.9375rem/);
  });

  it('index.html 所有 <input type="number"> 皆帶 inputmode="numeric"', () => {
    const numberInputs = [...html.matchAll(/<input type="number"[^>]*>/g)].map(m => m[0]);
    expect(numberInputs.length, '應有多個數字輸入欄位').toBeGreaterThan(0);
    numberInputs.forEach(tag => {
      expect(tag, `數字輸入欄位缺少 inputmode="numeric"：${tag}`).toContain('inputmode="numeric"');
    });
  });

  it('關鍵數字欄位皆已補齊 inputmode（人模／梅花／六爻／紫微）', () => {
    const ids = [
      'new-persona-year', 'new-persona-month', 'new-persona-day', 'new-persona-hour',
      'input-year', 'input-month', 'input-day', 'input-hour',
      'input-num-a', 'input-num-b',
      'ly-year', 'ly-month', 'ly-day', 'ly-hour',
      'birth-year', 'birth-month', 'birth-day', 'birth-hour'
    ];
    ids.forEach(id => {
      const tag = html.match(new RegExp(`<input type="number"[^>]*id="${id}"[^>]*>`))?.[0];
      expect(tag, `找不到 #${id} 的數字輸入欄位`).toBeTruthy();
      expect(tag, `#${id} 應帶 inputmode="numeric"`).toContain('inputmode="numeric"');
    });
  });

  it('全域 button, a, summary 具備 touch-action: manipulation（點擊零延遲）', () => {
    const rule = cleanCss.match(/(?:^|\})\s*button,\s*\n\s*a,\s*\n\s*summary\s*\{([^}]*)\}/);
    expect(rule, '找不到 button, a, summary 的全域規則').toBeTruthy();
    expect(rule[1]).toMatch(/touch-action:\s*manipulation/);
  });

  it('.app 於手機斷點套用 safe-area-inset 安全區留白', () => {
    expect(firstMobileBlock).toMatch(/\.app\s*\{[^}]*padding:\s*max\(20px, env\(safe-area-inset-top\)\) 14px calc\(96px \+ env\(safe-area-inset-bottom\)\)/);
  });

  it('.share-preview-sheet 於手機斷點套用 safe-area-inset-bottom', () => {
    const mobileBlocks = [...cleanCss.matchAll(/@media \(max-width: 640px\)\s*\{([\s\S]*?)\n\}/g)].map(m => m[1]);
    const hit = mobileBlocks.find(b => /\.share-preview-sheet\s*\{[^}]*padding-bottom:\s*max\(18px, env\(safe-area-inset-bottom\)\)/.test(b));
    expect(hit, '找不到手機斷點下 .share-preview-sheet 的 safe-area 內距').toBeTruthy();
  });
});

// ===== MB2｜底部固定 Tab Bar + 切頁自動回頂 =====
describe('MB2｜手機端底部固定 Tab Bar 與切頁回頂', () => {
  it('.nav 於手機斷點升級為底部固定列（position: fixed / bottom: 0）', () => {
    const navRule = firstMobileBlock.match(/\.nav\s*\{([^}]*)\}/)?.[1] || '';
    expect(navRule, '找不到手機斷點下 .nav 規則').toBeTruthy();
    expect(navRule).toMatch(/position:\s*fixed/);
    expect(navRule).toMatch(/bottom:\s*0/);
    expect(navRule).toMatch(/left:\s*0/);
    expect(navRule).toMatch(/right:\s*0/);
    expect(navRule).toMatch(/z-index:\s*900/);
    expect(navRule).toMatch(/width:\s*100%/);
  });

  it('.nav 底部固定列具備 safe-area-inset-bottom 內距與毛玻璃背景', () => {
    const navRule = firstMobileBlock.match(/\.nav\s*\{([^}]*)\}/)?.[1] || '';
    expect(navRule).toMatch(/padding:[^;]*env\(safe-area-inset-bottom\)/);
    expect(navRule).toMatch(/backdrop-filter:\s*blur\(12px\)/);
    expect(navRule).toMatch(/-webkit-backdrop-filter:\s*blur\(12px\)/);
    expect(navRule).toMatch(/border-top:\s*1px solid var\(--border\)/);
    expect(navRule).toMatch(/justify-content:\s*space-around/);
  });

  it('.nav-btn 於手機斷點為直式排列且觸控高度 >= 48px', () => {
    const btnRule = firstMobileBlock.match(/\.nav-btn\s*\{([^}]*)\}/)?.[1] || '';
    expect(btnRule, '找不到手機斷點下 .nav-btn 規則').toBeTruthy();
    expect(btnRule).toMatch(/flex:\s*1/);
    expect(btnRule).toMatch(/flex-direction:\s*column/);
    expect(btnRule).toMatch(/min-height:\s*48px/);
    expect(btnRule).toMatch(/font-size:\s*0\.75rem/);
  });

  it('.app-header 於手機斷點收緊下邊距（釋放首屏高度）', () => {
    expect(firstMobileBlock).toMatch(/\.app-header\s*\{[^}]*margin-bottom:\s*20px/);
  });

  it('app.js 的 switchMode 含窄螢幕自動回頂邏輯（含降級）', () => {
    expect(appSrc).toContain('window.innerWidth <= 640');
    expect(appSrc).toContain("window.scrollTo({ top: 0, behavior: 'smooth' })");
    expect(appSrc).toContain('window.scrollTo(0, 0)');
    // 必須包在 try/catch 內
    expect(appSrc).toMatch(/innerWidth <= 640\)[\s\S]{0,400}try \{[\s\S]{0,300}scrollTo/);
  });

  it('執行期實測：390px 窄螢幕切頁會自動回頂', async () => {
    const doc = window.document;
    const calls = [];
    const origWidth = window.innerWidth;
    const origScrollTo = window.scrollTo;

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    window.scrollTo = (...args) => { calls.push(args); };

    // 先切到今日，再切六爻
    doc.querySelector('[data-mode="today"]').click();
    await new Promise(r => setTimeout(r, 80));
    calls.length = 0;

    doc.querySelector('[data-mode="liuyao"]').click();
    await new Promise(r => setTimeout(r, 120));

    expect(calls.length, '窄螢幕切頁應觸發 scrollTo').toBeGreaterThan(0);
    const last = calls[calls.length - 1];
    expect(last[0], '應以物件式 scrollTo 平滑回頂').toEqual({ top: 0, behavior: 'smooth' });

    // 面板確實有切換
    expect(doc.querySelector('[data-panel="liuyao"]').classList.contains('hidden')).toBe(false);

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
    window.scrollTo = origScrollTo;
  });

  it('執行期實測：1280px 桌機版切頁不會誤觸回頂', async () => {
    const doc = window.document;
    const calls = [];
    const origWidth = window.innerWidth;
    const origScrollTo = window.scrollTo;

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    window.scrollTo = (...args) => { calls.push(args); };

    doc.querySelector('[data-mode="today"]').click();
    await new Promise(r => setTimeout(r, 80));
    calls.length = 0;

    doc.querySelector('[data-mode="liuyao"]').click();
    await new Promise(r => setTimeout(r, 120));

    expect(calls.length, '桌機版不應觸發自動回頂').toBe(0);
    // 面板仍正確切換
    expect(doc.querySelector('[data-panel="liuyao"]').classList.contains('hidden')).toBe(false);

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
    window.scrollTo = origScrollTo;
  });
});

// ===== MB3｜375px 窄螢幕防擠壓 =====
describe('MB3｜紫微十二宮 375px 窄螢幕防擠壓排版', () => {
  it('手機斷點隱藏 .palace-extra-hint（釋放 4×4 格閱讀呼吸感）', () => {
    expect(firstMobileBlock).toMatch(/\.palace-extra-hint\s*\{\s*display:\s*none;\s*\}/);
  });

  it('手機斷點 html, body 設 overflow-x: hidden（水平零溢位）', () => {
    expect(firstMobileBlock).toMatch(/html,\s*body\s*\{\s*overflow-x:\s*hidden;\s*\}/);
  });

  it('手機斷點 .input-section 採窄內距', () => {
    expect(firstMobileBlock).toMatch(/\.input-section\s*\{[^}]*padding:\s*18px 14px/);
  });

  it('手機斷點 .palace-card 收緊內距與高度、禁止溢出', () => {
    const rule = firstMobileBlock.match(/\.palace-card\s*\{([^}]*)\}/)?.[1] || '';
    expect(rule, '找不到手機斷點下 .palace-card').toBeTruthy();
    expect(rule).toMatch(/padding:\s*6px 3px/);
    expect(rule).toMatch(/min-height:\s*76px/);
    expect(rule).toMatch(/overflow:\s*hidden/);
  });

  it('手機斷點 .palace-di / .palace-stars 排版收斂', () => {
    const di = firstMobileBlock.match(/\.palace-di\s*\{([^}]*)\}/)?.[1] || '';
    expect(di).toMatch(/font-size:\s*1rem/);
    expect(di).toMatch(/margin-bottom:\s*2px/);

    const stars = firstMobileBlock.match(/\.palace-stars\s*\{([^}]*)\}/)?.[1] || '';
    expect(stars).toMatch(/line-height:\s*1\.35/);
    expect(stars).toMatch(/word-break:\s*keep-all/);
    expect(stars).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it('手機斷點 .chart-center / .center-name / 徽章收斂', () => {
    const center = firstMobileBlock.match(/\.chart-center\s*\{([^}]*)\}/)?.[1] || '';
    expect(center).toMatch(/padding:\s*10px 6px/);
    expect(center).toMatch(/gap:\s*2px/);

    const name = firstMobileBlock.match(/\.center-name\s*\{([^}]*)\}/)?.[1] || '';
    expect(name).toMatch(/font-size:\s*0\.95rem/);

    const badge = firstMobileBlock.match(/\.brightness-badge,\s*\n\s*\.mutagen-inline\s*\{([^}]*)\}/)?.[1] || '';
    expect(badge).toMatch(/padding:\s*0 3px/);
  });

  it('#card-area 必為 flex-direction: column（不可橫向擠壓能量卡、老黃曆與認領鈕）', () => {
    const cardArea = cleanCss.match(/#card-area\s*\{([^}]*)\}/)?.[1] || '';
    expect(cardArea).toMatch(/display:\s*flex/);
    expect(cardArea).toMatch(/flex-direction:\s*column/);
    expect(cardArea).toMatch(/align-items:\s*center/);

    const vibeInfo = cleanCss.match(/\.vibe-info\s*\{([^}]*)\}/)?.[1] || '';
    expect(vibeInfo).toMatch(/text-align:\s*left/);

    const claimBtn = cleanCss.match(/\.claim-entry-btn\s*\{([^}]*)\}/)?.[1] || '';
    expect(claimBtn).toMatch(/max-width:\s*560px/);
    expect(claimBtn).toMatch(/justify-content:\s*center/);
  });
});

// ===== 護欄 =====
describe('既有回歸測試護欄', () => {
  it('第一個手機斷點區塊保留 .keyboard-hint { display: none; }', () => {
    expect(firstMobileBlock).toMatch(/\.keyboard-hint\s*\{\s*display:\s*none;\s*\}/);
  });

  it('全專案 CSS 字級皆 >= 0.75rem（12px）', () => {
    const violations = [...cleanCss.matchAll(/font-size:\s*(0\.\d+rem)/g)]
      .map(m => ({ raw: m[1], value: parseFloat(m[1]) }))
      .filter(v => v.value < 0.75);
    expect(
      violations.map(v => v.raw),
      `發現低於 12px 的字級：${violations.map(v => v.raw).join(', ')}`
    ).toEqual([]);
  });

  it('未新增 inline onkeydown', () => {
    expect(html).not.toMatch(/onkeydown="/);
  });

  it('既有 DOM ID、class 與 data-mode 屬性完整保留', () => {
    expect(html).toContain('data-mode="decision"');
    expect(html).toContain('data-panel="decision"');
    expect(html).toContain('data-mode="liuyao"');
    expect(html).toContain('data-mode="chart"');
    expect(html).toContain('data-mode="dashboard"');
    // 既有主要 ID 仍在
    ['ly-question', 'ly-scenario', 'input-year', 'ly-year', 'birth-year', 'result-area', 'card-area']
      .forEach(id => expect(html, `應保留 #${id}`).toContain(`id="${id}"`));
  });

  it('導覽列按鈕數量未變（底部 Tab Bar 零重複 DOM）', () => {
    const doc = window.document;
    const navs = doc.querySelectorAll('.nav');
    expect(navs.length, '不應新增重複的 .nav 元素').toBe(1);
    expect(doc.querySelectorAll('.nav-btn').length, '應維持 5 顆分頁按鈕').toBe(5);
  });
});

// ===== 執行期無未捕捉錯誤 =====
describe('執行期無未捕捉錯誤', () => {
  it('無 JS 執行錯誤', () => {
    expect(errors.filter(e => !/Could not parse CSS|Not implemented|Could not load/.test(e))).toEqual([]);
  });
});
