/**
 * 方案 B｜混合式三步互動引導升級驗收測試（IB1–IB6）
 *
 * 以 JSDOM 實測：
 *  - IB1 首屏一句話分流帶入面板與問題
 *  - IB2 六爻三步 Stepper、熟手切換與 localStorage 偏好
 *  - IB3 六維展開／收合與點爻即解
 *  - IB4 紫微十二時辰雙向同步、早子時 0、人物 Modal 時辰徽章
 *  - IB5 梅花隨機報兩數、內聯防呆與空狀態 CTA
 *  - IB6 靜態 Build Gate：bundle < 800 KB、無新增 inline onkeydown、零 < 0.75rem
 */
import { readFileSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeAll } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(`${ROOT}index.html`, 'utf8');
const css = readFileSync(`${ROOT}css/style.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const dom = new JSDOM(html, {
  url: 'https://suanming-rho.vercel.app/',
  pretendToBeVisual: true
});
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
window.scrollTo = () => {};

const errors = [];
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

function click(id) {
  document.getElementById(id)?.click();
}

function setInput(id, value) {
  const el = document.getElementById(id);
  if (!el) return;
  el.value = String(value);
  el.dispatchEvent(new window.Event('input', { bubbles: true }));
}

function activeMode() {
  return document.querySelector('.nav-btn.active')?.dataset.mode;
}

// ===== IB1 =====
describe('IB1｜首屏一句話起占智慧分流', () => {
  it('初始進站預設停在「文王六爻」分頁', () => {
    const initialDoc = new JSDOM(html).window.document;
    expect(initialDoc.querySelector('.nav-btn.active')?.dataset.mode).toBe('liuyao');
    expect(initialDoc.querySelector('[data-panel="liuyao"]').classList.contains('hidden')).toBe(false);
    expect(initialDoc.querySelector('[data-panel="today"]').classList.contains('hidden')).toBe(true);
  });

  it('短一般問句預設推薦並導向文王六爻', () => {
    setInput('today-intent-input', '最近運勢如何？');
    click('today-intent-go');
    expect(activeMode()).toBe('liuyao');
    expect(document.getElementById('ly-question').value).toContain('最近運勢如何');
  });

  it('具備輸入框、4 顆生活痛點快選與主 CTA（皆為原生 button type=button）', () => {
    const section = document.querySelector('.today-quick-section');
    expect(section).toBeTruthy();
    expect(section.querySelector('#today-intent-input')).toBeTruthy();
    expect(section.querySelectorAll('[data-intent]').length).toBe(4);
    const go = section.querySelector('#today-intent-go');
    expect(go?.tagName).toBe('BUTTON');
    expect(go?.getAttribute('type')).toBe('button');
    expect(go?.textContent).toContain('為我推薦並起卦');
    // 熟手直達按鈕完整保留
    expect(section.querySelectorAll('.today-quick-actions button').length).toBe(3);
  });

  it('快決關鍵字導向梅花快占並帶入問題', () => {
    setInput('today-intent-input', '這筆花費要不要買？');
    click('today-intent-go');
    expect(activeMode()).toBe('decision');
    expect(document.getElementById('div-question').value).toContain('要不要買');
    expect(document.getElementById('today-intent-recommend').hidden).toBe(false);
    expect(document.getElementById('today-intent-reason').textContent).toContain('梅花快占');
  });

  it('深度抉擇導向文王六爻並帶入場景與問題', () => {
    setInput('today-intent-input', '我該轉職嗎？這是我重要的生涯決定');
    click('today-intent-go');
    expect(activeMode()).toBe('liuyao');
    expect(document.getElementById('ly-scenario').value).toBe('career');
    expect(document.getElementById('ly-question').value).toContain('轉職');
  });

  it('「改用另一種」切換至另一引擎並保留原問題', () => {
    setInput('today-intent-input', '他對我的真實心意是什麼？');
    click('today-intent-go');
    expect(activeMode()).toBe('liuyao');
    click('today-intent-alternate');
    expect(activeMode()).toBe('decision');
    expect(document.getElementById('div-question').value).toContain('心意');
  });

  it('空值顯示可讀錯誤而非靜默失敗', () => {
    setInput('today-intent-input', '');
    click('today-intent-go');
    expect(document.getElementById('today-intent-error').hidden).toBe(false);
    expect(document.getElementById('today-intent-error').textContent).toContain('先寫下');
  });

  it('跳頁後在目標面板顯示推薦理由與改用另一種橫幅', () => {
    setInput('today-intent-input', '我該轉職嗎？這是重要的生涯決定');
    click('today-intent-go');
    const banner = document.getElementById('liuyao-intent-handoff');
    expect(banner.hidden).toBe(false);
    expect(banner.querySelector('.intent-handoff-text').textContent).toContain('文王六爻');
    expect(banner.querySelector('[data-handoff-alt]').tagName).toBe('BUTTON');
    banner.querySelector('[data-handoff-alt]').click();
    expect(activeMode()).toBe('decision');
    expect(document.getElementById('div-question').value).toContain('轉職');
    expect(document.getElementById('decision-intent-handoff').hidden).toBe(false);
    document.querySelector('#decision-intent-handoff [data-handoff-close]').click();
    expect(document.getElementById('decision-intent-handoff').hidden).toBe(true);
  });
});

// ===== IB2 =====
describe('IB2｜六爻三步單屏焦點引導', () => {
  it('保留既有 DOM 順序與 4 顆快選晶片原文案', () => {
    const panel = html.slice(html.indexOf('data-panel="liuyao"'));
    expect(panel.indexOf('id="ly-scenario"')).toBeLessThan(panel.indexOf('class="ly-progress"'));
    expect(panel.indexOf('id="ly-question"')).toBeLessThan(panel.indexOf('class="ly-progress"'));
    expect(document.querySelectorAll('[data-target="liuyao"] .quick-chip').length).toBe(4);
    expect(html).toContain('id="ly-time-details"');
    const details = document.getElementById('ly-time-details');
    expect(details.tagName).toBe('DETAILS');
    expect(details.hasAttribute('open')).toBe(false);
  });

  it('三步進度列可點擊切換，並在 Step 1 聚焦選題', () => {
    const pills = document.querySelectorAll('#ly-stepper .ly-step-pill');
    expect(pills.length).toBe(3);
    pills[1].click();
    expect(pills[1].getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector('.ly-ask-block').hidden).toBe(true);
    expect(document.getElementById('ly-coins-status').hidden).toBe(false);
    pills[0].click();
    expect(document.querySelector('.ly-ask-block').hidden).toBe(false);
    expect(document.getElementById('ly-result-area').hidden).toBe(true);
  });

  it('問題為選填，空問題仍可前往搖卦步驟', () => {
    setInput('ly-question', '');
    click('ly-step-next');
    expect(document.querySelector('.ly-ask-block').hidden).toBe(true);
    expect(document.querySelector('#ly-stepper [data-step="2"]').getAttribute('aria-selected')).toBe('true');
    setInput('ly-question', '這個合作案該接嗎？');
    click('ly-step-next');
    expect(document.querySelector('.ly-ask-block').hidden).toBe(true);
    expect(document.querySelector('#ly-stepper [data-step="2"]').getAttribute('aria-selected')).toBe('true');
  });

  it('完整表單切換偏好寫入 localStorage 並可還原', () => {
    click('ly-mode-toggle');
    expect(window.localStorage.getItem('suanming_ly_mode')).toBe('full');
    expect(document.getElementById('ly-stepper').hidden).toBe(true);
    expect(document.querySelector('.ly-ask-block').hidden).toBe(false);
    expect(document.getElementById('ly-mode-toggle').getAttribute('aria-pressed')).toBe('true');
    click('ly-mode-toggle');
    expect(window.localStorage.getItem('suanming_ly_mode')).toBe('guide');
    expect(document.getElementById('ly-stepper').hidden).toBe(false);
  });

  it('非感情場景隱藏性別欄，感情場景顯示', () => {
    const scenario = document.getElementById('ly-scenario');
    scenario.value = 'career';
    scenario.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(document.getElementById('ly-gender-group').style.display).toBe('none');
    scenario.value = 'love';
    scenario.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(document.getElementById('ly-gender-group').style.display).toBe('');
    scenario.value = 'career';
    scenario.dispatchEvent(new window.Event('change', { bubbles: true }));
  });


  it('Step 1/2 同步隱藏外層結果卡片，還原完整表單時顯示', () => {
    const section = document.getElementById('ly-result-area').closest('.input-section');
    document.querySelector('#ly-stepper .ly-step-pill[data-step="1"]')?.click();
    expect(section.hidden).toBe(true);
    document.querySelector('#ly-stepper .ly-step-pill[data-step="2"]')?.click();
    expect(section.hidden).toBe(true);
    document.querySelector('#ly-stepper .ly-step-pill[data-step="3"]')?.click();
    expect(section.hidden).toBe(false);
  });

  it('空狀態一鍵連搖先切回 Step 2 顯示銅錢', () => {
    document.querySelector('#ly-stepper .ly-step-pill[data-step="1"]')?.click();
    const autoBtn = document.querySelector('[data-empty-state="liuyao"] [data-empty-action="liuyao-auto"]');
    autoBtn?.click();
    expect(document.querySelector('#ly-stepper [data-step="2"]').getAttribute('aria-selected')).toBe('true');
    expect(document.getElementById('ly-coins-status').hidden).toBe(false);
  });
});

// ===== IB3 =====
describe('IB3｜六爻結果頁漸進揭曉與點爻即解', () => {
  beforeAll(async () => {
    // 以既有三數起卦快速排出結果，避免動畫計時器
    document.getElementById('ly-cast-tab-three')?.click();
    setInput('ly-n1', 17);
    setInput('ly-n2', 33);
    setInput('ly-n3', 45);
    click('ly-three-cast');
    await new Promise(r => setTimeout(r, 100));
  });

  it('六維全解預設只展開「結果走向」與「具體行動」', () => {
    const cards = document.querySelectorAll('#ly-six-dim .ly-dim-card');
    expect(cards.length).toBe(6);
    expect(cards[0].classList.contains('is-open')).toBe(true);
    expect(cards[5].classList.contains('is-open')).toBe(true);
    expect(cards[1].querySelector('.ly-dim-body').hidden).toBe(true);
    expect(cards[1].querySelector('.ly-dim-trigger').getAttribute('aria-expanded')).toBe('false');
  });

  it('點擊維度與展開全部皆即時更新 aria-expanded', () => {
    const second = document.querySelectorAll('#ly-six-dim .ly-dim-card')[1];
    second.querySelector('.ly-dim-trigger').click();
    expect(second.querySelector('.ly-dim-trigger').getAttribute('aria-expanded')).toBe('true');
    expect(second.querySelector('.ly-dim-body').hidden).toBe(false);
    click('ly-dim-expand-all');
    expect(document.querySelectorAll('#ly-six-dim .ly-dim-body:not([hidden])').length).toBe(6);
    expect(document.getElementById('ly-dim-expand-all').textContent).toContain('收合次要');
  });

  it('收合次要保留第 1 與第 6 維，其他四維收合', () => {
    const expandBtn = document.getElementById('ly-dim-expand-all');
    if (expandBtn.getAttribute('aria-pressed') !== 'true') expandBtn.click();
    expandBtn.click();
    const cards = document.querySelectorAll('#ly-six-dim .ly-dim-card');
    expect(cards[0].classList.contains('is-open')).toBe(true);
    expect(cards[5].classList.contains('is-open')).toBe(true);
    expect(cards[1].querySelector('.ly-dim-body').hidden).toBe(true);
    expect(cards[2].querySelector('.ly-dim-body').hidden).toBe(true);
    expect(cards[3].querySelector('.ly-dim-body').hidden).toBe(true);
    expect(cards[4].querySelector('.ly-dim-body').hidden).toBe(true);
    expect(document.getElementById('ly-dim-expand-all').textContent).toContain('展開全部');
    expect(document.getElementById('ly-dim-expand-all').getAttribute('aria-pressed')).toBe('false');
  });

  it('點任一爻列即高亮並顯示白話垂象與因果鏈', () => {
    const rows = document.querySelectorAll('#ly-result-area .ly-row[data-yao-position]');
    expect(rows.length).toBe(6);
    const row = rows[2];
    expect(row.getAttribute('role')).toBe('button');
    row.click();
    expect(row.classList.contains('is-focused')).toBe(true);
    const detail = document.getElementById('ly-yao-detail');
    expect(detail.hidden).toBe(false);
    expect(document.getElementById('ly-yao-detail-plain').textContent).toContain('白話垂象');
    row.click();
    expect(detail.hidden).toBe(true);
  });

  it('保留視圖切換、用神卡與 AI 直達按鈕', () => {
    expect(document.querySelectorAll('#ly-result-area [data-chart-view]').length).toBe(2);
    expect(document.querySelector('#ly-result-area .ly-usegod')).toBeTruthy();
    expect(document.querySelector('#ly-result-area .ai-quick-link')).toBeTruthy();
    expect(html).not.toMatch(/onkeydown="/);
  });
});

// ===== IB4 =====
describe('IB4｜紫微十二時辰點選盤與生辰同步', () => {
  it('12 時辰格為原生 button，熱區與字級符合規範', () => {
    const cells = document.querySelectorAll('#chart-shichen-grid .shichen-cell');
    expect(cells.length).toBe(12);
    cells.forEach(cell => {
      expect(cell.tagName).toBe('BUTTON');
      expect(cell.getAttribute('type')).toBe('button');
      expect(cell.dataset.shichen).toBeTruthy();
    });
    const cellCss = css.match(/\.shichen-cell\s*\{[^}]*\}/)?.[0] || '';
    expect(cellCss).toMatch(/min-height:\s*44px/);
    expect(cellCss).toMatch(/font-size:\s*0\.75rem/);
  });

  it('點選時辰寫入代表小時並反向同步高亮（含早子時 0）', () => {
    document.querySelector('#chart-shichen-grid [data-shichen="0"]').click();
    expect(document.getElementById('birth-hour').value).toBe('0');
    expect(document.querySelector('#chart-shichen-grid .shichen-cell.is-active')?.dataset.shichen).toBe('0');
    expect(document.querySelector('#chart-shichen-grid [data-shichen="0"]').getAttribute('aria-pressed')).toBe('true');
    setInput('birth-hour', 12);
    expect(document.querySelector('#chart-shichen-grid .shichen-cell.is-active')?.dataset.shichen).toBe('12');
    expect(document.getElementById('chart-shichen-badge').textContent).toContain('午時');
  });

  it('不確定時辰一鍵以午時參考', () => {
    click('chart-shichen-unknown');
    expect(document.getElementById('birth-hour').value).toBe('12');
    expect(document.getElementById('chart-shichen-badge').textContent).toContain('午時');
  });

  it('人物 Modal Step 2 同步時辰徽章，0 時不被吃掉', () => {
    click('persona-add-btn');
    expect(document.getElementById('persona-shichen-grid').children.length).toBe(12);
    document.querySelector('#persona-shichen-grid [data-shichen="0"]').click();
    expect(document.getElementById('new-persona-hour').value).toBe('0');
    expect(document.getElementById('new-persona-shichen-badge').textContent).toContain('子時');
  });

  it('清空小時清除高亮，切換人物預填後時辰盤同步', () => {
    setInput('birth-hour', '');
    expect(document.querySelector('#chart-shichen-grid .shichen-cell.is-active')).toBe(null);
    expect(document.getElementById('chart-shichen-badge').textContent).toContain('尚未選擇');
    // 以 storage 中的人物資料觸發 syncApplied → autoFillChartForm(true)（0 時仍對應子時）
    const data = JSON.parse(window.localStorage.getItem('suanming_v1') || '{}');
    data.profiles = [{ id: 'p_self', birthData: { year: 1990, month: 6, day: 15, hour: 0, gender: 'm' } }];
    data.currentPersonaId = 'p_self';
    window.localStorage.setItem('suanming_v1', JSON.stringify(data));
    window.dispatchEvent(new window.CustomEvent('syncApplied'));
    expect(document.getElementById('birth-hour').value).toBe('0');
    expect(document.querySelector('#chart-shichen-grid .shichen-cell.is-active')?.dataset.shichen).toBe('0');
  });

  it('排盤後宮位點擊更新三方四正提示文案', () => {
    document.getElementById('persona-modal-close')?.click();
    setInput('birth-year', 1990);
    setInput('birth-month', 6);
    setInput('birth-day', 15);
    setInput('birth-hour', 0);
    document.getElementById('chart-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    const card = document.querySelector('#palace-grid .palace-card[data-di]');
    expect(card).toBeTruthy();
    card.click();
    expect(document.getElementById('chart-sf-hint').textContent).toContain('三方四正');
  });
});

// ===== IB5 =====
describe('IB5｜梅花快占即時防呆與空狀態', () => {
  // 前面的 IB1 測試曾實際起卦；這裡還原初始 HTML 的空狀態 DOM（含事件委派已保留）
  beforeAll(() => {
    const meihuaArea = document.getElementById('result-area');
    const meihuaSource = new JSDOM(html).window.document.getElementById('result-area');
    if (meihuaArea && meihuaSource) meihuaArea.innerHTML = meihuaSource.innerHTML;
    const lyArea = document.getElementById('ly-result-area');
    const lySource = new JSDOM(html).window.document.getElementById('ly-result-area');
    if (lyArea && lySource) lyArea.innerHTML = lySource.innerHTML;
  });

  it('隨機報兩數寫入 1–99 且清除錯誤態', () => {
    document.getElementById('type-number').checked = true;
    click('mh-random-nums');
    const a = Number(document.getElementById('input-num-a').value);
    const b = Number(document.getElementById('input-num-b').value);
    expect(a).toBeGreaterThanOrEqual(1);
    expect(a).toBeLessThanOrEqual(99);
    expect(b).toBeGreaterThanOrEqual(1);
    expect(b).toBeLessThanOrEqual(99);
    expect(document.getElementById('mh-number-error').hidden).toBe(true);
  });

  it('缺值時顯示具體內聯原因並標記欄位，輸入後自動清除', () => {
    setInput('input-num-a', '');
    setInput('input-num-b', '');
    document.getElementById('decision-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    const err = document.getElementById('mh-number-error');
    expect(err.hidden).toBe(false);
    expect(err.textContent).toContain('第一個數字');
    expect(err.textContent).toContain('第二個數字');
    expect(document.getElementById('input-num-a').getAttribute('aria-invalid')).toBe('true');
    setInput('input-num-a', 8);
    expect(document.getElementById('input-num-a').getAttribute('aria-invalid')).toBe(null);
    expect(err.hidden).toBe(true);
  });

  it('梅花與六爻空狀態皆帶可操作 CTA', () => {
    const meihuaBtn = document.querySelector('[data-empty-state="meihua"] [data-empty-action="meihua-now"]');
    expect(meihuaBtn).toBeTruthy();
    expect(meihuaBtn.tagName).toBe('BUTTON');
    expect(meihuaBtn.textContent).toContain('當下時辰');
    const liuyaoBtn = document.querySelector('[data-empty-state="liuyao"] [data-empty-action="liuyao-auto"]');
    expect(liuyaoBtn).toBeTruthy();
    expect(liuyaoBtn.textContent).toContain('一鍵連搖');
    expect(html).toContain('id="mh-time-details"');
    expect(html).toContain('id="mh-use-now"');
    expect(html).toContain('id="mh-cast-btn"');
    expect(document.querySelectorAll('[data-target="meihua"] .quick-chip').length).toBe(4);
  });

  it('時間欄位錯誤顯示於 #mh-time-error 並自動展開時間設定', () => {
    document.getElementById('type-time').checked = true;
    setInput('input-year', '');
    setInput('input-month', '');
    setInput('input-day', '');
    const details = document.getElementById('mh-time-details');
    details.open = false;
    document.getElementById('decision-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    expect(document.getElementById('mh-time-error').hidden).toBe(false);
    expect(document.getElementById('mh-number-error').hidden).toBe(true);
    expect(details.open).toBe(true);
  });

  it('切換數字模式後點空狀態 meihua-now 仍強制回時間模式成卦', () => {
    document.getElementById('type-number').checked = true;
    document.querySelector('[data-empty-state="meihua"] [data-empty-action="meihua-now"]')?.click();
    expect(document.getElementById('type-time').checked).toBe(true);
    expect(document.querySelector('#result-area .divination-ritual')).toBeTruthy();
  });

  it('空狀態 CTA 直接起卦，結果區不再等待', () => {
    document.getElementById('type-time').checked = true;
    document.querySelector('[data-empty-state="meihua"] [data-empty-action="meihua-now"]')?.click()
      || document.querySelector('[data-empty-action="meihua-now"]')?.click();
    expect(document.querySelector('#result-area .divination-ritual')).toBeTruthy();
  });
});

// ===== IB6 =====
describe('IB6｜Build Gate 與靜態保安護欄', () => {
  it('dist/bundle.js 嚴格小於 800 KB', () => {
    const kb = statSync(`${ROOT}dist/bundle.js`).size / 1024;
    expect(kb, `bundle = ${kb.toFixed(1)} KB`).toBeLessThan(800);
  });

  it('全站無 inline onkeydown、無低於 0.75rem 的字級', () => {
    expect(html).not.toMatch(/onkeydown="/);
    const violations = [...css.matchAll(/font-size:\s*(0\.\d+rem)/g)]
      .map(m => parseFloat(m[1]))
      .filter(v => v < 0.75);
    expect(violations).toEqual([]);
  });

  it('手機斷點 .quick-question-chips 採 2 欄網格且 #ly-step-next 位於代占折疊之前', () => {
    expect(css).toMatch(/\.quick-question-chips\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(css).not.toMatch(/\.quick-question-chips\s*\{[^}]*flex-wrap:\s*nowrap/);
    expect(html.indexOf('id="ly-step-next"')).toBeLessThan(html.indexOf('id="ly-proxy-details"'));
  });

  it('JSDOM 執行期無未捕捉錯誤', () => {
    expect(errors.filter(e => !/Could not parse CSS|Not implemented|Could not load/.test(e))).toEqual([]);
  });
});
