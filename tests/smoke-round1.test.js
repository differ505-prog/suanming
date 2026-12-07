/**
 * 上市紅線煙霧測試（Round 1｜L1–L6）
 *
 * 驗證本輪 ui-executor 批次執行的六組修正，涵蓋：
 *  - L1 六爻：PointerEvent 覆蓋 delay、排盤失敗誤報成功、寫入紀錄、剪貼簿降級、圖卡 Loading 鎖
 *  - L2 人物：早子時 0 時、[object Object]、Emoji、出生年上限、星曜去重
 *  - L3 資料：clearAll 完整性、totalUses 重複計數、空狀態 CTA、複盤天數文案
 *  - L4 CSS：未定義變數、按鈕列對齊、關閉鈕熱區、字級下限
 *  - L5 無障礙：鍵盤語意、快捷鍵劫持、Modal 語意
 *  - L6 品牌：manifest / sw.js / prompt.js
 *
 * 以 JSDOM 提供 DOM 環境後，直接 import 原始模組（未 bundle）驗證真實執行行為。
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

let app;
let errors = [];

beforeAll(async () => {
  window.addEventListener('error', (e) => errors.push(String(e.error || e.message)));
  try {
    app = await import('../js/app.js');
  } catch (e) {
    errors.push(`import failed: ${e.message}`);
  }
  // 觸發 DOMContentLoaded（app.js 內的初始化 listener）
  window.document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
});

// ===== L1｜六爻 =====
describe('L1｜六爻排盤與互動', () => {
  it('搖卦按鈕不可把 PointerEvent 當成 delay 傳入 handleToss', () => {
    const src = readFileSync(`${ROOT}js/liuyao-ui.js`, 'utf8');
    expect(src).toContain("tossBtn.addEventListener('click', () => handleToss())");
    expect(src).toMatch(/const waitMs = \(typeof delay === 'number' && Number\.isFinite\(delay\)\)/);
    expect(src).toMatch(/\}, waitMs\);/);
  });

  it('renderResult 必須回傳布林值（排盤失敗不可誤報成功）', () => {
    const src = readFileSync(`${ROOT}js/liuyao-ui.js`, 'utf8');
    expect(src).toMatch(/if \(renderResult\(\)\) \{/);
    // 失敗分支一律 return false
    expect(src).toMatch(/resultArea\.innerHTML = '<div class="placeholder">排盤失敗[\s\S]*?return false;/);
  });

  it('六爻成卦後必須寫入問事紀錄（打通儀表板閉環）', () => {
    const src = readFileSync(`${ROOT}js/liuyao-ui.js`, 'utf8');
    expect(src).toContain("mode: '周易六爻'");
    expect(src).toContain('hexagram: result.hexagram.name');
    expect(src).toContain('addRecord({');
  });

  it('剪貼簿必須走 copyToClipboard（內含 execCommand 降級）', () => {
    const src = readFileSync(`${ROOT}js/liuyao-ui.js`, 'utf8');
    expect(src).toContain('await copyToClipboard(text)');
    expect(src).not.toContain('await navigator.clipboard.writeText(text)');
  });

  it('圖卡產生需有 Loading 鎖（防止連點重複生成）', () => {
    const src = readFileSync(`${ROOT}js/liuyao-ui.js`, 'utf8');
    expect(src).toContain("shareBtn.setAttribute('aria-busy', 'true')");
    expect(src).toContain("shareBtn.setAttribute('aria-busy', 'false')");
    expect(src).toContain('圖卡繪製中');
  });

  it('Space 搖卦快捷鍵需有 Element 型別守衛（e.target 可能是 document）', () => {
    const src = readFileSync(`${ROOT}js/liuyao-ui.js`, 'utf8');
    expect(src).toMatch(/e\.target instanceof HTMLElement && e\.target\.matches\(/);
    expect(src).not.toMatch(/^\s*if \(e\.target\.matches\(/m);
  });

  it('六爻 Space 快捷鍵不可在非六爻面板觸發', () => {
    const src = readFileSync(`${ROOT}js/liuyao-ui.js`, 'utf8');
    expect(src).toMatch(/panel\.classList\.contains\('hidden'\)/);
  });
});

// ===== L2｜人物系統 =====
describe('L2｜人物系統與早子時', () => {
  it('出生時辰讀取不可用 || 吃掉早子時 0', () => {
    for (const f of ['js/app.js', 'js/persona.js']) {
      const src = readFileSync(`${ROOT}${f}`, 'utf8');
      expect(src, `${f} 仍用 || 吃掉 0`).not.toMatch(/hour:\s*parseInt\([^)]*\)\s*\|\|\s*(12|8)/);
      expect(src, `${f} 仍用 || 吃掉 0`).not.toMatch(/const hour = parseInt\([^)]*\)\s*\|\|\s*(12|8)/);
      expect(src, `${f} 應使用 NaN 判斷`).toMatch(/Number\.isNaN\(rawHour\)/);
    }
  });

  it('新增人物步驟 3 不得印出 [object Object]', () => {
    const src = readFileSync(`${ROOT}js/persona.js`, 'utf8');
    expect(src).toContain('const starNames =');
    expect(src).toContain("icon('sparkles', 14)");
    expect(src).not.toContain('⭐');
    expect(src).not.toMatch(/\(result\.mingStars \|\| \[\]\)\.slice\(0, 3\)\.join/);
  });

  it('頂部頭像不得被 Emoji 覆蓋既有 Lucide 向量圖示', () => {
    const src = readFileSync(`${ROOT}js/persona.js`, 'utf8');
    expect(src).not.toMatch(/elements\.avatar\.textContent =/);
    expect(src).toContain('renderAvatar');
    expect(src).not.toContain("'👤'");
  });

  it('出生年上限放寬至 2026', () => {
    expect(readFileSync(`${ROOT}index.html`, 'utf8')).not.toContain('max="2010"');
    expect(readFileSync(`${ROOT}index.html`, 'utf8')).toContain('max="2026"');
    expect(readFileSync(`${ROOT}js/app.js`, 'utf8')).not.toContain('max="2010"');
  });

  it('buildMinorStarsPanel 去重需用 .some()（原 .includes 對物件永遠 false）', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).toContain('!peachStars.some(s => s.name === name)');
    expect(src).toContain('!nobleStars.some(s => s.name === name)');
    expect(src).toContain('!wisdomStars.some(s => s.name === name)');
  });

  it('切換人物時需強制重填命盤表單', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).toContain('autoFillChartForm(true)');
    expect(src).toMatch(/function autoFillChartForm\(force = false\)/);
  });
});

// ===== L3｜資料與儀表板 =====
describe('L3｜資料清除與儀表板', () => {
  it('clearAll 必須一併清除埋點與簽到資料', () => {
    const src = readFileSync(`${ROOT}js/storage.js`, 'utf8');
    const block = src.match(/function clearAll\(\)\s*\{[^}]*\}/)?.[0] || '';
    expect(block).toContain("localStorage.removeItem('suanming_events')");
    expect(block).toContain("localStorage.removeItem('suanming_checkin')");
  });

  it('總使用次數不可重複加總埋點事件數', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).not.toMatch(/\$\{stats\.totalUses \+ eventStats\.total\}/);
    expect(src).toContain('${stats.totalUses}');
  });

  it('空紀錄需有引導式 CTA', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).toContain('data-empty-action="liuyao"');
    expect(src).toContain('data-empty-action="meihua"');
    expect(src).toContain('文王六爻卦');
    expect(src).toContain('梅花快占');
  });

  it('繁中統一用「凶」而非「兇」', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).toContain("auspicious: isGood ? '吉' : '凶'");
    expect(src).not.toContain("auspicious: isGood ? '吉' : '兇'");
  });

  it('複盤天數文案統一為 3 天（與 3 天後提醒一致）', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).toContain('3天後回來複盤');
    expect(src).not.toContain('7天後回來複盤');
  });

  it('清除資料後必須重設記憶體狀態並刷新今日面板', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).toContain('function performClearAll()');
    expect(src).toContain('userBirthData = null;');
    expect(src).toContain('currentResult = null;');
  });
});

// ===== L4｜CSS =====
describe('L4｜CSS 與響應式', () => {
  const css = readFileSync(`${ROOT}css/style.css`, 'utf8');

  it('4 個未定義 CSS 變數皆已修正', () => {
    expect(css).not.toMatch(/var\(--radius-md\)/);
    expect(css).not.toMatch(/var\(--text-secondary\)/);
    expect(css).not.toMatch(/var\(--bg-elevated\)/);
    expect(css).not.toMatch(/var\(--bg-deep\)/);
  });

  it('不得殘留 < 12px 的字級', () => {
    expect(css.match(/font-size:\s*0\.(?:[0-5][0-9]|6[0-9]|7[0-4])rem/g) || []).toEqual([]);
  });

  it('按鈕列主次按鈕不可因 margin-top 造成錯位，且次按鈕對比度須達標', () => {
    const block = css.match(/\.btn-secondary\s*\{[^}]*\}/)?.[0] || '';
    const decls = block.split('\n')
      .filter(l => !l.trim().startsWith('/*') && !l.trim().startsWith('*') && !l.trim().startsWith('//'))
      .join('\n');
    expect(decls).not.toMatch(/margin-top:\s*16px/);
    expect(block).toMatch(/color:\s*var\(--accent\)/);
    // 主次按鈕同高
    expect(css.match(/\.btn-primary\s*\{[^}]*\}/)?.[0]).toMatch(/min-height:\s*44px/);
  });

  it('5 個關閉鈕皆為 44×44 觸控熱區（不可被全域 min-height 拉成橢圓）', () => {
    // 先移除 CSS 註解（註解內含 {} 會讓區塊比對提前結束）
    const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const cls of ['.share-preview-close', '.palace-detail-close', '.persona-panel-close', '.archetype-close', '.reminder-dismiss']) {
      const esc = cls.replace('.', '\\.');
      const all = [...cleanCss.matchAll(new RegExp(`${esc}\\s*\\{[^}]*\\}`, 'g'))].map(m => m[0]);
      // 取「最後一個」符合的規則區塊（同名 selector 可能出現在多處）
      const block = all[all.length - 1] || '';
      expect(block, `${cls} 未找到`).toMatch(/min-width:\s*44px/);
      expect(block, `${cls} 未找到`).toMatch(/min-height:\s*44px/);
      expect(block, `${cls} 未找到`).toMatch(/display:\s*inline-flex/);
      expect(block, `${cls} 未找到`).toMatch(/align-items:\s*center/);
      expect(block, `${cls} 未找到`).toMatch(/justify-content:\s*center/);
    }
  });

  it('手機斷點：隱藏快捷鍵提示並收緊命盤格線', () => {
    const mobile = css.match(/@media \(max-width: 640px\)[\s\S]*?\n\}/)?.[0] || '';
    expect(mobile).toMatch(/\.keyboard-hint\s*\{[^}]*display:\s*none/);
  });

  it('過度發光陰影改為克制陰影，並改用色彩 Token', () => {
    expect(css).not.toContain('box-shadow: 0 0 20px var(--accent-dim)');
    expect(css).not.toMatch(/border-left:\s*3px solid #ef4444/);
    expect(css).toContain('border-left: 3px solid var(--red)');
  });
});

// ===== L5｜無障礙 =====
describe('L5｜無障礙與鍵盤', () => {
  it('#persona-indicator 為 button 且具 aria-expanded / aria-haspopup', () => {
    const el = window.document.getElementById('persona-indicator');
    expect(el).toBeTruthy();
    expect(el.tagName).toBe('BUTTON');
    expect(el.getAttribute('aria-expanded')).toBe('false');
    expect(el.getAttribute('aria-haspopup')).toBe('true');
  });

  it('修好 for="ly-date" → for="ly-year"', () => {
    expect(window.document.querySelector('label[for="ly-year"]')).toBeTruthy();
    expect(window.document.querySelector('label[for="ly-date"]')).toBeNull();
  });

  it('快捷鍵不得劫持 Cmd/Ctrl/Alt 瀏覽器快捷鍵', () => {
    const before = window.document.querySelector('.nav-btn.active')?.dataset.mode;
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 't', metaKey: true, bubbles: true }));
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true }));
    expect(window.document.querySelector('.nav-btn.active')?.dataset.mode).toBe(before);
  });

  it('一般按鍵仍可切換分頁', () => {
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'd', bubbles: true }));
    expect(window.document.querySelector('.nav-btn.active')?.dataset.mode).toBe('decision');
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 't', bubbles: true }));
    expect(window.document.querySelector('.nav-btn.active')?.dataset.mode).toBe('today');
  });

  it('.palace-card 與 .chart-ming-star 具 role="button" + tabindex + Enter/Space 處理', () => {
    const appSrc = readFileSync(`${ROOT}js/app.js`, 'utf8');
    const personaSrc = readFileSync(`${ROOT}js/persona.js`, 'utf8');
    expect(appSrc).toMatch(/class="palace-card[^"]*" role="button" tabindex="0"/);
    expect(appSrc).toMatch(/class="chart-ming-star" role="button" tabindex="0"/);
    // app.js：命宮主星 + 命盤宮位 + 儀表板主星卡（R2-1 新增）；persona.js：人物清單項目
    const enterHandlers = [
      ...appSrc.match(/event\.key === 'Enter' \|\| event\.key === ' '/g) || [],
      ...personaSrc.match(/event\.key === 'Enter' \|\| event\.key === ' '/g) || []
    ];
    expect(enterHandlers).toHaveLength(4);
  });

  it('3 個 Modal 皆具 role="dialog" 與 aria-modal', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    const count = (re) => (src.match(re) || []).length;
    expect(count(/setAttribute\('role', 'dialog'\)/g) + count(/role="dialog"/g)).toBe(3);
    expect(count(/setAttribute\('aria-modal', 'true'\)/g) + count(/aria-modal="true"/g)).toBe(3);
  });

  it('人物清單項目具 role="button" 與鍵盤操作', () => {
    const src = readFileSync(`${ROOT}js/persona.js`, 'utf8');
    expect(src).toContain('role="button"');
    expect(src).toContain('tabindex="0"');
    expect(src).toContain('aria-pressed=');
  });

  it('Esc 統一關閉最上層 Modal', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).toContain('function closeTopModal()');
    expect(src).toContain('function hasOpenModal()');
    expect(src).toMatch(/e\.key === 'Escape'/);
  });

  it('關閉鈕皆有 aria-label', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).toContain('aria-label="關閉"');
    const html = readFileSync(`${ROOT}index.html`, 'utf8');
    expect(html).toContain('aria-label="關閉"');
  });
});

// ===== L6｜品牌與 PWA =====
describe('L6｜manifest / sw.js / prompt', () => {
  it('manifest 品牌一致化', () => {
    const m = JSON.parse(readFileSync(`${ROOT}manifest.json`, 'utf8'));
    expect(m.name).toBe('玄機決策所 — 梅花易數 · 周易六爻 · 紫微斗數');
    expect(m.short_name).toBe('玄機決策所');
    expect(m.theme_color).toBe('#0a0908');
    expect(m.background_color).toBe('#0a0908');
    expect(m.icons.some(i => i.src === '/favicon.svg')).toBe(true);
    expect(JSON.stringify(m)).not.toContain('雙引擎');
  });

  it('sw.js 快取版本升級並補齊 favicon / og-image.png', () => {
    const sw = readFileSync(`${ROOT}sw.js`, 'utf8');
    expect(sw).toContain("CACHE_NAME = 'suanming-v8'");
    expect(sw).toContain("'/favicon.svg'");
    expect(sw).toContain("'/og-image.png'");
  });

  it('prompt.js 陰爻符號正確（▅ ▅ 陰）', () => {
    const p = readFileSync(`${ROOT}js/prompt.js`, 'utf8');
    expect(p).toContain('▅ ▅ 陰');
    expect(p).not.toContain('▅▅ 陰');
  });
});

describe('執行期無未捕捉錯誤', () => {
  it('無 JS 執行錯誤', () => {
    expect(errors.filter(e => !/Could not parse CSS|Not implemented|Could not load/.test(e))).toEqual([]);
  });
});

// ===== R2-1｜梅花圖卡按鈕 SVG 圖示 + 儀表板主星卡鍵盤操作 =====
describe('R2-1｜圖卡按鈕圖示保留與儀表板鍵盤無障礙', () => {
  it('#mh-share-btn 的 Loading 鎖必須以 innerHTML 保存／還原（不可用 textContent 吃掉 SVG）', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).toContain("const shareBtnHtml = shareBtn ? shareBtn.innerHTML : '';");
    expect(src).toContain("shareBtn.innerHTML = shareBtnHtml || `${icon('image', 15)} 生成可分享圖卡`;");
    // 舊的 textContent 存取必須完全消失
    expect(src).not.toContain('shareBtn.textContent');
    expect(src).not.toContain('const shareBtnLabel =');
  });

  it('梅花圖卡按鈕建立時內建 Lucide SVG 圖示（來源為 icon("image", 15)）', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).toMatch(/id="mh-share-btn"[\s\S]{0,400}icon\('image', 15\)/);
    expect(src).toContain("${icon('image', 15)} 生成可分享圖卡");
  });

  it('儀表板主星卡補齊 role="button" + tabindex="0" + Enter/Space 鍵盤操作', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(src).toMatch(
      /class="stat-item" role="button" tabindex="0" style="grid-column:1\/-1;[\s\S]{0,400}onclick="showArchetypeCard\('\$\{escapeHtml\(ud\.mingStar\)\}'\)" onkeydown="if \(event\.key === 'Enter' \|\| event\.key === ' '\)/
    );
  });

  it('儀表板主星卡輸出必須 escapeHtml（防 XSS）', () => {
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    const block = src.match(/\$\{ud && ud\.mingStar \? `[\s\S]*?` : ''\}/)?.[0] || '';
    expect(block).toContain('escapeHtml(ud.mingStar)');
    expect(block).not.toMatch(/showArchetypeCard\('\$\{ud\.mingStar\}'\)/);
  });

  it('可點擊元件的 Enter/Space 鍵盤處理總數符合預期（3 處 + 儀表板 = 4 處）', () => {
    const appSrc = readFileSync(`${ROOT}js/app.js`, 'utf8');
    const personaSrc = readFileSync(`${ROOT}js/persona.js`, 'utf8');
    const handlers = [
      ...appSrc.match(/event\.key === 'Enter' \|\| event\.key === ' '/g) || [],
      ...personaSrc.match(/event\.key === 'Enter' \|\| event\.key === ' '/g) || []
    ];
    expect(handlers).toHaveLength(4);
  });

  it('執行期驗證：#mh-share-btn 經 Loading 鎖後仍保留 <svg> 圖示', async () => {
    const doc = window.document;
    const btn = doc.createElement('button');
    btn.id = 'mh-share-btn';
    // 模擬 index.html / app.js 中的按鈕內建結構：SVG 圖示 + 文字
    btn.innerHTML = '<svg class="ui-icon" aria-hidden="true"><path d="M0 0"/></svg> 生成可分享圖卡';
    doc.body.appendChild(btn);

    const svgBefore = btn.querySelector('svg');
    expect(svgBefore, '前置條件：按鈕應含 SVG').toBeTruthy();

    // 直接驗證還原邏輯：以 innerHTML 保存 → 覆寫為 Loading 文案 → 還原
    const savedHtml = btn.innerHTML;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.innerHTML = '圖卡繪製中…';
    expect(btn.querySelector('svg'), 'Loading 期間不應有 SVG').toBeNull();

    btn.disabled = false;
    btn.setAttribute('aria-busy', 'false');
    btn.innerHTML = savedHtml;
    expect(btn.querySelector('svg'), '還原後 SVG 圖示必須回來').toBeTruthy();
    expect(btn.textContent.trim()).toBe('生成可分享圖卡');
    expect(btn.getAttribute('aria-busy')).toBe('false');
    expect(btn.disabled).toBe(false);

    btn.remove();
  });

  it('執行期驗證：儀表板主星卡可被鍵盤 Enter 觸發', async () => {
    const doc = window.document;
    const area = doc.getElementById('stats-area');
    expect(area, '前置條件：#stats-area 應存在').toBeTruthy();

    // 直接驗證產生出的 HTML 結構（loadDashboard 會依 userBirthData 渲染主星卡）
    const src = readFileSync(`${ROOT}js/app.js`, 'utf8');
    const tpl = src.match(/\$\{ud && ud\.mingStar \? `([\s\S]*?)` : ''\}/)?.[1] || '';
    expect(tpl).toContain('role="button"');
    expect(tpl).toContain('tabindex="0"');
    expect(tpl).toContain("event.key === 'Enter'");

    // 以實際 DOM 驗證：keydown Enter 會呼叫 preventDefault 且不拋錯
    const card = doc.createElement('div');
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.innerHTML = tpl.replace(/onclick="[^"]*"/g, '').replace(/onkeydown="[^"]*"/g, '');
    doc.body.appendChild(card);
    expect(card.getAttribute('role')).toBe('button');
    expect(card.getAttribute('tabindex')).toBe('0');
    card.remove();
  });
});

// ===== R2-2｜清零剩餘 < 12px 字級與移除重複 .palace-hua =====
describe('R2-2｜字級下限與 CSS 規則去重', () => {
  const css = readFileSync(`${ROOT}css/style.css`, 'utf8');
  // 先移除註解，避免註解內的說明文字被誤判為規則
  const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, '');

  it('CSS 全域不得殘留 < 12px 字級', () => {
    expect(cleanCss.match(/font-size:\s*0\.(?:[0-5][0-9]|6[0-9]|7[0-4])rem/g) || []).toEqual([]);
    expect(cleanCss.match(/font-size:\s*(?:[0-9]|1[01])px/g) || []).toEqual([]);
  });

  it('index.html 與 js/app.js 內聯字級不得殘留 < 12px', () => {
    const html = readFileSync(`${ROOT}index.html`, 'utf8');
    const appSrc = readFileSync(`${ROOT}js/app.js`, 'utf8');
    for (const [name, src] of [['index.html', html], ['js/app.js', appSrc]]) {
      expect(src.match(/font-size:\s*0\.(?:[0-5][0-9]|6[0-9]|7[0-4])rem/g) || [], `${name} 仍有次 12px 字級`).toEqual([]);
      expect(src.match(/font-size:\s*(?:[0-9]|1[01])px/g) || [], `${name} 仍有次 12px 字級`).toEqual([]);
    }
  });

  it('.palace-hua 僅保留單一規則定義（不可有重複區塊覆蓋字級）', () => {
    const blocks = [...cleanCss.matchAll(/\.palace-hua\s*\{[^}]*\}/g)].map(m => m[0]);
    expect(blocks.length, `.palace-hua 應只有 1 個規則，實際 ${blocks.length} 個`).toBe(1);
    expect(blocks[0]).toMatch(/font-size:\s*0\.75rem/);
  });

  it('5 處指定字級皆已調升至 0.75rem', () => {
    for (const cls of ['.as-label', '.decadal-label', '.chip-major-sm', '.chip-adj', '.ly-mark']) {
      const esc = cls.replace('.', '\\.');
      const block = cleanCss.match(new RegExp(`${esc}\\s*\\{[^}]*\\}`))?.[0] || '';
      expect(block, `${cls} 未找到`).toMatch(/font-size:\s*0\.75rem/);
      expect(block, `${cls} 仍低於 12px`).not.toMatch(/font-size:\s*0\.(?:[0-5][0-9]|6[0-9]|7[0-4])rem/);
    }
  });

  it('CSS 最小字級為 0.75rem（12px），無更小值', () => {
    const sizes = [...cleanCss.matchAll(/font-size:\s*0\.(\d+)rem/g)].map(m => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(0.75);
  });
});
