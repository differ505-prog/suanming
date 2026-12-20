/**
 * 八字四柱 UI 驗收（BZ1 / BZ2 / BZ5 / BZ6 / BZ7）
 * 以 JSDOM 實測命盤內分段控制、生辰驗證、結果渲染、無障礙與 AI 匯出。
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeAll } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(`${ROOT}index.html`, 'utf8');

const dom = new JSDOM(html, { url: 'https://suanming-rho.vercel.app/', pretendToBeVisual: true });
const { window } = dom;
global.window = window;
global.document = window.document;
global.requestAnimationFrame = window.requestAnimationFrame?.bind(window) || ((cb) => setTimeout(cb, 16));
global.HTMLElement = window.HTMLElement;
global.Event = window.Event;
global.KeyboardEvent = window.KeyboardEvent;
global.CustomEvent = window.CustomEvent;
global.localStorage = window.localStorage;
window.localStorage.clear();
window.scrollTo = () => {};
global.matchMedia = (q) => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });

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

const $ = (id) => document.getElementById(id);
function setInput(id, value) {
  const el = $(id);
  if (!el) return;
  el.value = value;
  el.dispatchEvent(new window.Event('input', { bubbles: true }));
}
async function submit(id) {
  $(id)?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise(r => setTimeout(r, 80));
}

describe('BZ1｜命盤內分段控制', () => {
  it('預設紫微，點八字後切換 panel 並記住偏好', () => {
    expect($('chart-view-ziwei').classList.contains('hidden')).toBe(false);
    expect($('chart-view-bazi').classList.contains('hidden')).toBe(true);
    $('chart-mode-bazi').click();
    expect($('chart-view-bazi').classList.contains('hidden')).toBe(false);
    expect($('chart-view-ziwei').classList.contains('hidden')).toBe(true);
    expect($('chart-mode-bazi').getAttribute('aria-selected')).toBe('true');
    expect(window.localStorage.getItem('bazi_chart_mode')).toBe('bazi');
    $('chart-mode-ziwei').click();
  });

  it('方向鍵在分段控制間移動', () => {
    $('chart-mode-ziwei').focus();
    const e = new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true });
    $('chart-mode-switch').dispatchEvent(e);
    expect($('chart-mode-bazi').getAttribute('aria-selected')).toBe('true');
    $('chart-mode-ziwei').click();
  });
});

describe('BZ2 / BZ6｜生辰驗證與全狀態', () => {
  it('缺日期時顯示行內錯誤並聚焦第一欄', async () => {
    setInput('bazi-birth-year', '');
    setInput('bazi-birth-month', '');
    setInput('bazi-birth-day', '');
    await submit('bazi-form');
    expect($('bazi-error').hidden).toBe(false);
    expect($('bazi-error').textContent).toContain('完整');
  });

  it('年份超出範圍時拒絕', async () => {
    setInput('bazi-birth-year', '1800');
    setInput('bazi-birth-month', '1');
    setInput('bazi-birth-day', '1');
    await submit('bazi-form');
    expect($('bazi-error').textContent).toContain('1900');
  });

  it('非法日期（2/30）顯示錯誤與空狀態引導，不拋錯', async () => {
    setInput('bazi-birth-year', '1990');
    setInput('bazi-birth-month', '2');
    setInput('bazi-birth-day', '30');
    await submit('bazi-form');
    expect($('bazi-error').textContent).toContain('不合法');
    expect($('bazi-result').innerHTML).toContain('placeholder');
  });
});

describe('BZ5 / BZ7 / BZ6｜結果渲染與無障礙', () => {
  it('合法生辰排出四柱表、五行、大運與可審計區', async () => {
    setInput('bazi-birth-year', '1990');
    setInput('bazi-birth-month', '5');
    setInput('bazi-birth-day', '12');
    setInput('bazi-birth-hour', '10');
    await submit('bazi-form');

    const result = $('bazi-result');
    expect($('bazi-error').hidden).toBe(true);
    expect(result.querySelector('table.bazi-table')).toBeTruthy();
    // 主表（項目 + 4 柱）＋「詳細四柱」收合表（項目 + 4 柱）
    expect(result.querySelector('table.bazi-table')).toBeTruthy();
    expect(result.querySelectorAll('.bazi-table:not(.bazi-table-detail) th[scope="col"]').length).toBe(5);
    expect(result.querySelector('#bazi-detail-pillars')).toBeTruthy();
    expect(result.querySelectorAll('#bazi-detail-pillars th[scope="col"]').length).toBe(5);
    expect(result.querySelector('.bazi-me-badge')).toBeTruthy();
    expect(result.querySelectorAll('.bazi-element-legend li').length).toBe(5);
    expect(result.querySelector('.bazi-element-stack')).toBeTruthy();
    expect(result.textContent).not.toMatch(/\d+%/);
    expect(result.querySelectorAll('.bazi-luck-card').length).toBe(9);
    expect(result.querySelector('.bazi-luck-card.is-current')).toBeTruthy();
    expect($('bazi-acc-audit')).toBeTruthy();
    expect(result.querySelector('.bazi-disclaimer')).toBeTruthy();
    expect(result.querySelector('#bazi-copy-ai')).toBeTruthy();
  });

  it('五行不只靠顏色：具 role="img" 與含文字摘要的 aria-label', () => {
    const el = $('bazi-result').querySelector('.bazi-elements');
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toContain('五行分佈');
    expect(el.getAttribute('aria-label')).toContain('木');
  });

  it('點選大運卡更新流年明細（aria-live）', () => {
    const cards = $('bazi-result').querySelectorAll('.bazi-luck-card');
    cards[1].click();
    expect($('bazi-luck-detail').textContent).toContain('運');
    expect($('bazi-luck-detail').textContent).toContain('歲');
  });

  it('時辰未定：顯示警示、關閉時柱解讀、不算大運', async () => {
    setInput('bazi-birth-hour', '');
    $('bazi-shichen-unknown').click();
    await submit('bazi-form');
    const result = $('bazi-result');
    expect(result.textContent).toContain('時辰未定');
    expect(result.querySelector('#bazi-acc-health')).toBeNull();
    expect(result.textContent).toContain('暫不計算大運');
  });
});

describe('BZ7｜AI 匯出 Prompt', () => {
  it('匯出內容為結構化鍵值行，含模型名稱與防幻覺指令', async () => {
    const { buildBaziAiPrompt, baziState } = await import('../js/bazi-ui.js');
    const text = buildBaziAiPrompt(baziState.result, baziState.strength, baziState.favorable);
    expect(text).toContain('【四柱】');
    expect(text).toContain('【日主】');
    expect(text).toContain('strength-v1');
    expect(text).toContain('絕不可杜撰');
    expect(text).toContain('【刑沖合會');
    expect(text).toContain('【時間口徑】');
    expect(text).toContain('全文不超過 600 字');
  });
});

describe('執行期無未捕捉錯誤', () => {
  it('無 JS 執行錯誤', () => {
    expect(errors).toEqual([]);
  });
});

describe('BZ2 / BZ5 / BZ9 退回修正｜UI 實測', () => {
  it('[P0] 未來出生日期被擋下並顯示行內錯誤', async () => {
    const future = new Date(); future.setFullYear(future.getFullYear() + 1);
    setInput('bazi-birth-year', String(future.getFullYear()));
    setInput('bazi-birth-month', '1');
    setInput('bazi-birth-day', '1');
    setInput('bazi-birth-hour', '12');
    await submit('bazi-form');
    expect($('bazi-error').hidden).toBe(false);
    expect($('bazi-error').textContent).toContain('不可晚於今日');
  });

  it('[P1] 農曆對照即時顯示於進階設定', () => {
    setInput('bazi-birth-year', '1990');
    setInput('bazi-birth-month', '5');
    setInput('bazi-birth-day', '12');
    const el = $('bazi-lunar-preview');
    expect(el.textContent).toContain('農曆');
    expect(el.textContent).toContain('1990');
    expect(el.textContent).toContain('4 月');
  });

  it('[P0] 時辰未定：命宮／身宮顯示「不推算」而非 0 時假值', async () => {
    setInput('bazi-birth-year', '1990');
    setInput('bazi-birth-month', '5');
    setInput('bazi-birth-day', '12');
    setInput('bazi-birth-hour', '');
    await submit('bazi-form');
    const audit = $('bazi-acc-audit')?.textContent || '';
    expect(audit).toContain('時辰未定（不推算）');
  });

  const hourBranchCell = () => {
    const table = $('bazi-result').querySelector('.bazi-table');
    const row = [...table.querySelectorAll('tbody tr')].find(tr => tr.querySelector('th')?.textContent === '地支');
    return [...row.querySelectorAll('td')][3].textContent.trim();
  };

  it('[P0] 真太陽時：有經度時以校正後時間重排四柱', async () => {
    setInput('bazi-longitude', '');
    setInput('bazi-birth-year', '2026');
    setInput('bazi-birth-month', '12');
    setInput('bazi-birth-day', '19');
    setInput('bazi-birth-hour', '1');
    await submit('bazi-form');
    const hourBefore = hourBranchCell();
    setInput('bazi-longitude', '110');
    await submit('bazi-form');
    const solarNote = $('bazi-result').querySelector('.bazi-solar-note')?.textContent || '';
    expect(solarNote).toContain('真太陽時修正');
    expect(solarNote).toContain('重排四柱');
    const hourAfter = hourBranchCell();
    expect(hourAfter).not.toBe(hourBefore);
    expect(solarNote).not.toContain('23:60');
    setInput('bazi-longitude', '');
  });

  it('[P0] 未填經度時明示「以標準時計算」', async () => {
    setInput('bazi-longitude', '');
    setInput('bazi-birth-year', '1990');
    setInput('bazi-birth-month', '5');
    setInput('bazi-birth-day', '12');
    setInput('bazi-birth-hour', '10');
    await submit('bazi-form');
    expect($('bazi-result').querySelector('.bazi-solar-note')?.textContent).toContain('以標準時計算');
  });

  it('[P1] 大運展開流年顯示「當年十神」', async () => {
    setInput('bazi-birth-year', '1990');
    setInput('bazi-birth-month', '5');
    setInput('bazi-birth-day', '12');
    setInput('bazi-birth-hour', '10');
    await submit('bazi-form');
    $('bazi-result').querySelector('.bazi-luck-card')?.click();
    const detail = $('bazi-luck-detail').textContent;
    expect(detail).toContain('運（');
    expect($('bazi-result').querySelectorAll('.bazi-fortune-god').length).toBeGreaterThan(0);
    expect($('bazi-result').querySelector('.bazi-luck-god')?.textContent).toBeTruthy();
  });

  it('[P1] 解讀每段有「用六爻問具體決策」並帶主題與提問', async () => {
    const ctas = [...$('bazi-result').querySelectorAll('.bazi-cta-link')];
    expect(ctas.length).toBeGreaterThanOrEqual(4);
    const career = ctas.find(b => b.dataset.liuyaoScenario === 'career');
    expect(career).toBeTruthy();
    expect(career.dataset.liuyaoQuestion).toBeTruthy();
    career.click();
    await new Promise(r => setTimeout(r, 20));
    expect($('ly-scenario').value).toBe('career');
    expect($('ly-question').value).toBe(career.dataset.liuyaoQuestion);
  });

  it('[P0] 五行以堆疊長條＋文字圖例呈現，不再有百分比', async () => {
    expect($('bazi-result').querySelector('.bazi-element-stack')).toBeTruthy();
    expect($('bazi-result').querySelectorAll('.bazi-element-legend li').length).toBe(5);
    expect($('bazi-result').textContent).not.toMatch(/\d+%/);
    const aria = $('bazi-result').querySelector('.bazi-elements')?.getAttribute('aria-label') || '';
    expect(aria).toContain('點');
    expect(aria).not.toContain('%');
  });

  it('[P0] 刑沖合會區塊與旬空詳細表存在', async () => {
    expect($('bazi-result').textContent).toContain('刑沖合會');
    const detail = $('bazi-detail-pillars');
    expect(detail).toBeTruthy();
    expect(detail.textContent).toContain('旬空');
  });
});

describe('BZ4 / BZ5 / BZ7 收尾回歸｜UI 實測', () => {
  it('[P1] 結果頁文字絕不含「偏偏弱」、「偏缺」、「逢空亡之爻」', async () => {
    setInput('bazi-longitude', '');
    setInput('bazi-birth-year', '1990');
    setInput('bazi-birth-month', '5');
    setInput('bazi-birth-day', '12');
    setInput('bazi-birth-hour', '10');
    await submit('bazi-form');
    const text = $('bazi-result').textContent;
    expect(text).not.toContain('偏偏弱');
    expect(text).not.toContain('偏缺');
    expect(text).not.toContain('逢空亡之爻');
    expect(text).toContain('逢空亡之地支');
    expect(text).toContain('屬「');
  });

  it('[P0] 複製 AI Prompt 會帶入真太陽時 solarNote 與紫微合參 cross', async () => {
    const { buildBaziAiPrompt, baziState, setZiweiContext } = await import('../js/bazi-ui.js');
    setZiweiContext({ mingStars: [{ name: '天機' }], palaceMap: {} });
    setInput('bazi-longitude', '110');
    setInput('bazi-birth-year', '1990');
    setInput('bazi-birth-month', '5');
    setInput('bazi-birth-day', '12');
    setInput('bazi-birth-hour', '10');
    await submit('bazi-form');
    expect(baziState.solarNote?.text).toContain('真太陽時修正');
    const text = buildBaziAiPrompt(baziState.result, baziState.strength, baziState.favorable, {
      interactions: baziState.interactions,
      elements: baziState.elements,
      solarNote: baziState.solarNote,
      cross: baziState.ziwei ? { available: true, insights: [{ title: '本質取向', body: '天機', basis: 'x' }] } : null
    });
    expect(text).toContain('真太陽時修正');
    expect(text).not.toContain('以標準時計算');
    expect(text).toContain('紫微 × 八字合參');
    setZiweiContext(null);
    setInput('bazi-longitude', '');
  });
});
