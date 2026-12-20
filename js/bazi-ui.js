/**
 * 八字四柱 UI 層
 * - 命盤面板內的分段控制（紫微斗數／八字四柱），共用同一份生辰輸入
 * - 四柱表（真正的 table + th scope）、五行堆疊長條（文字替代）、大運時間軸
 * - 全狀態：骨架屏、空狀態、即時錯誤、時辰不確定提示
 * - 無障礙：分段控制方向鍵、accordion Enter/Space、時間軸左右鍵
 */
import { castBazi } from './bazi.js';
import { analyzeStrength, analyzeFavorable, getElementDistribution, buildOverview, buildCrossReading } from './bazi-rules.js';
import { toast, copyToClipboard } from './ui.js';
import { trackEvent } from './analytics.js';

const MODE_KEY = 'bazi_chart_mode';
const state = {
  mode: 'ziwei',
  result: null,
  strength: null,
  favorable: null,
  lastInput: null,
  ziwei: null
};

/** 由紫微排盤結果注入合參所需的上下文（P2） */
export function setZiweiContext(ziwei) {
  state.ziwei = ziwei || null;
}

const $ = (id) => document.getElementById(id);

// ===== 1. 分段控制 =====
export function initChartModeSwitch() {
  const saved = safeGet(MODE_KEY);
  applyMode(saved === 'bazi' ? 'bazi' : 'ziwei', { persist: false });

  const switchEl = $('chart-mode-switch');
  if (!switchEl) return;
  switchEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-chart-mode]');
    if (!btn) return;
    applyMode(btn.dataset.chartMode);
  });
  switchEl.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const btns = [...switchEl.querySelectorAll('[data-chart-mode]')];
    const idx = btns.findIndex(b => b.getAttribute('aria-selected') === 'true');
    let next = idx;
    if (e.key === 'ArrowLeft') next = (idx - 1 + btns.length) % btns.length;
    if (e.key === 'ArrowRight') next = (idx + 1) % btns.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = btns.length - 1;
    e.preventDefault();
    btns[next].focus();
    applyMode(btns[next].dataset.chartMode);
  });
}

function safeGet(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function safeSet(key, val) {
  try { localStorage.setItem(key, val); } catch (e) { /* 私密模式忽略 */ }
}

export function applyMode(mode, { persist = true } = {}) {
  state.mode = mode === 'bazi' ? 'bazi' : 'ziwei';
  document.querySelectorAll('[data-chart-mode]').forEach(b => {
    const on = b.dataset.chartMode === state.mode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  $('chart-view-ziwei')?.classList.toggle('hidden', state.mode !== 'ziwei');
  $('chart-view-bazi')?.classList.toggle('hidden', state.mode !== 'bazi');
  if (persist) safeSet(MODE_KEY, state.mode);
}

// ===== 2. 生辰輸入 =====
export function initBaziForm() {
  const form = $('bazi-form');
  if (!form) return;

  const grid = $('bazi-shichen-grid');
  const hourEl = $('bazi-birth-hour');
  const badge = $('bazi-shichen-badge');
  window.suanmingShichen?.renderShichenGrid(grid);
  syncBaziShichen();

  grid?.addEventListener('click', (e) => {
    const cell = e.target.closest('.shichen-cell');
    if (!cell) return;
    if (hourEl) hourEl.value = cell.dataset.shichen;
    syncBaziShichen();
  });
  hourEl?.addEventListener('input', syncBaziShichen);
  hourEl?.addEventListener('change', syncBaziShichen);

  $('bazi-shichen-unknown')?.addEventListener('click', () => {
    if (hourEl) hourEl.value = '';
    syncBaziShichen();
    toast('已設為「時辰不確定」：只排三柱，時柱相關解讀一併關閉', 'info');
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    handleBaziSubmit();
  });
}

function syncBaziShichen() {
  const hourEl = $('bazi-birth-hour');
  const badge = $('bazi-shichen-badge');
  const grid = $('bazi-shichen-grid');
  const raw = hourEl?.value;
  const hour = raw === '' ? NaN : parseInt(raw, 10);
  window.suanmingShichen?.syncShichenGrid(grid, hour, badge);
}

/** 帶入人物生辰（與紫微共用同一份 persona 資料） */
export function fillBaziFromProfile(profile, force = false) {
  const note = $('bazi-persona-note');
  const bd = profile?.birthData;
  if (!bd?.year) {
    if (note) note.textContent = '尚未帶入人物生辰，請填寫或於右上角切換人物。';
    return;
  }
  const pairs = [
    ['bazi-birth-year', bd.year],
    ['bazi-birth-month', bd.month],
    ['bazi-birth-day', bd.day],
    ['bazi-birth-hour', bd.hour]
  ];
  for (const [id, v] of pairs) {
    const el = $(id);
    // `?? ''` 保留 0 時（早子時）
    if (el && (force || !el.value)) el.value = v ?? '';
  }
  const genderEl = $('bazi-gender-select');
  if (genderEl && (force || !genderEl.value)) genderEl.value = bd.gender || 'm';
  if (note) note.textContent = `已帶入「${profile.nickname || '我'}」的生辰 · 可切換人物或直接修改。`;
  syncBaziShichen();
}

// ===== 3. 送出與驗證 =====
function showError(msg) {
  const el = $('bazi-error');
  if (!el) return;
  el.textContent = msg;
  el.hidden = !msg;
}

async function handleBaziSubmit() {
  showError('');
  const year = parseInt($('bazi-birth-year')?.value, 10);
  const month = parseInt($('bazi-birth-month')?.value, 10);
  const day = parseInt($('bazi-birth-day')?.value, 10);
  const hourRaw = $('bazi-birth-hour')?.value;
  const hour = hourRaw === '' ? null : parseInt(hourRaw, 10);
  const gender = $('bazi-gender-select')?.value || 'm';
  const longitudeRaw = $('bazi-longitude')?.value;
  const longitude = longitudeRaw === '' ? null : parseFloat(longitudeRaw);

  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    showError('請填寫完整的出生日期（年／月／日）。');
    $('bazi-birth-year')?.focus();
    return;
  }
  if (year < 1900 || year > 2100) {
    showError('年份請介於 1900–2100 之間。');
    return;
  }
  if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
    showError('經度格式不正確（-180 至 180，東經為正）。');
    return;
  }

  const area = $('bazi-result');
  if (area) area.innerHTML = renderSkeleton();

  await nextFrame();
  const input = { year, month, day, hour, gender, minute: 0 };
  const chart = castBazi(input);
  if (!chart) {
    if (area) area.innerHTML = renderEmpty('這個日期不存在，請檢查月／日（例如 2 月沒有 30 日）。');
    showError('日期不合法：請確認月份與日期組合。');
    return;
  }

  // 真太陽時（P1）：經度時差＋均時差，微調時柱
  let solarNote = null;
  if (longitude !== null && hour !== null) {
    const sunriseAdj = computeTrueSolarAdjustment(longitude, year, month, day, hour);
    solarNote = sunriseAdj;
  }

  const strength = analyzeStrength(chart);
  const favorable = analyzeFavorable(chart, strength);
  state.result = chart;
  state.strength = strength;
  state.favorable = favorable;
  state.lastInput = input;

  if (area) area.innerHTML = renderBaziResult(chart, strength, favorable, { solarNote, longitude });
  bindResultInteractions();
  trackEvent('divination', { engine: 'bazi' });
}

function nextFrame() {
  return new Promise((resolve) => {
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (cb) => setTimeout(cb, 0);
    raf(() => resolve());
  });
}

/**
 * 真太陽時修正：平太陽時 = 標準時 + 經度偏移（每度 4 分鐘）；
 * 均時差以一年週期的近似式估算（精度約 ±30 秒，足以判斷時柱是否跨時辰）。
 */
export function computeTrueSolarAdjustment(longitude, year, month, day, hour) {
  const STANDARD_MERIDIAN = 120; // 東八區
  const longitudeMinutes = (longitude - STANDARD_MERIDIAN) * 4;
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayOfYear = Math.floor((date - Date.UTC(year, 0, 1)) / 86400000) + 1;
  const eot = -7.5 * Math.sin((2 * Math.PI * (dayOfYear + 10)) / 365) + 1.5 * Math.sin((4 * Math.PI * (dayOfYear - 20)) / 365);
  const total = longitudeMinutes + eot;
  const localHour = hour + total / 60;
  const correctedHour = ((Math.round(localHour * 60) % 1440) + 1440) % 1440 / 60;
  return {
    longitudeMinutes: Math.round(longitudeMinutes * 10) / 10,
    eotMinutes: Math.round(eot * 10) / 10,
    totalMinutes: Math.round(total * 10) / 10,
    correctedHour,
    crossedShichen: Math.floor((hour + 1) / 2) !== Math.floor((correctedHour + 1) / 2),
    text: `真太陽時修正 ${total >= 0 ? '+' : ''}${Math.round(total)} 分鐘（經度 ${Math.round(longitudeMinutes)}＋均時差 ${Math.round(eot)}）→ ${formatHour(correctedHour)}`
  };
}

function formatHour(h) {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

// ===== 4. 渲染 =====
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function renderSkeleton() {
  return `
    <div class="bazi-skeleton" aria-busy="true" aria-label="排盤中">
      <div class="sk-line sk-title"></div>
      <div class="sk-table">${Array.from({ length: 4 }).map(() => '<div class="sk-cell"></div>').join('')}</div>
      <div class="sk-line"></div>
      <div class="sk-line sk-short"></div>
    </div>`;
}

export function renderEmpty(msg = '填寫生日，系統將排出四柱、五行與大運') {
  return `<div class="placeholder">${esc(msg)}</div>`;
}

export function renderBaziResult(chart, strength, favorable, extra = {}) {
  const overview = buildOverview(chart, strength, favorable);
  const elements = getElementDistribution(chart);
  const hourUndetermined = !chart.hasHour;

  const header = `
    <div class="bazi-header">
      <div class="bazi-overview-title">${esc(overview.title)}</div>
      <div class="bazi-overview-sub">${esc(overview.subtitle)}</div>
      <p class="bazi-overview-plain">${esc(overview.plain)}</p>
      <div class="bazi-meta">
        <span>${esc(chart.gender)}命</span>
        <span>${chart.solarDate.year}-${String(chart.solarDate.month).padStart(2, '0')}-${String(chart.solarDate.day).padStart(2, '0')}${chart.hasHour ? ` ${chart.solarDate.hour} 時` : ' · 時辰未定'}</span>
        ${chart.solarTermNote ? `<span>${esc(chart.solarTermNote.text)}</span>` : ''}
      </div>
      ${extra.solarNote ? `<div class="bazi-solar-note ${extra.solarNote.crossedShichen ? 'is-warn' : ''}">${esc(extra.solarNote.text)}${extra.solarNote.crossedShichen ? '（跨時辰，時柱可能改變）' : ''}</div>` : ''}
      ${hourUndetermined ? '<div class="bazi-warn" role="note">時辰未定：時柱僅供參考，子女、晚運等依時柱的解讀已關閉。</div>' : ''}
    </div>`;

  const pillarTable = `
    <div class="bazi-table-wrap">
      <table class="bazi-table">
        <caption class="sr-only-label">八字四柱</caption>
        <thead>
          <tr><th scope="col">項目</th>${chart.pillars.map(p => `<th scope="col">${esc(p.label)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          <tr><th scope="row">十神</th>${chart.pillars.map(p => `<td>${esc(p.tenGod)}</td>`).join('')}</tr>
          <tr class="bazi-row-main"><th scope="row">天干</th>${chart.pillars.map(p => `<td class="${p.isDayMaster ? 'is-day-master' : ''}">${esc(p.stem || '—')}${p.isDayMaster ? '<span class="bazi-me-badge">我</span>' : ''}</td>`).join('')}</tr>
          <tr class="bazi-row-main"><th scope="row">地支</th>${chart.pillars.map(p => `<td>${esc(p.branch || '—')}</td>`).join('')}</tr>
          <tr><th scope="row">藏干</th>${chart.pillars.map(p => `<td class="bazi-hidden-cell">${p.hiddenStems.length ? p.hiddenStems.map(h => `<span>${esc(h.stem)}<small>${esc(h.tenGod)}</small></span>`).join('') : '—'}</td>`).join('')}</tr>
          <tr><th scope="row">十二長生</th>${chart.pillars.map(p => `<td>${esc(p.stage || '—')}</td>`).join('')}</tr>
          <tr><th scope="row">納音</th>${chart.pillars.map(p => `<td class="bazi-small">${esc(p.sound || '—')}</td>`).join('')}</tr>
        </tbody>
      </table>
    </div>`;

  const maxScore = Math.max(...elements.map(e => e.percent), 1);
  const strongest = [...elements].sort((a, b) => b.percent - a.percent)[0];
  const weakest = [...elements].sort((a, b) => a.percent - b.percent)[0];
  const elementSummary = `五行分佈：${elements.map(e => `${e.element}${e.percent}%`).join('、')}。${strongest.element}最多、${weakest.element}最少。`;
  const elementBars = `
    <div class="bazi-section">
      <div class="bazi-section-title">五行分佈</div>
      <div class="bazi-elements" role="img" aria-label="${esc(elementSummary)}">
        ${elements.map(e => `
          <div class="bazi-element-row">
            <span class="bazi-element-name">${esc(e.element)}</span>
            <div class="bazi-element-track"><div class="bazi-element-fill el-${esc(e.element)}" style="width:${Math.round((e.percent / maxScore) * 100)}%"></div></div>
            <span class="bazi-element-pct">${e.percent}%</span>
          </div>`).join('')}
      </div>
      <p class="bazi-caption">${esc(elementSummary)}</p>
    </div>`;

  const decades = chart.decades || [];
  const luckTimeline = decades.length
    ? `<div class="bazi-section">
        <div class="bazi-section-title">大運 <span class="bazi-caption-inline">起運 ${chart.startAge.years} 歲 ${chart.startAge.months} 個月</span></div>
        <div class="bazi-luck-timeline" id="bazi-luck-timeline" role="listbox" aria-label="大運時間軸" tabindex="0">
          ${decades.map((d, i) => `
            <button type="button" role="option" aria-selected="${d.isCurrent ? 'true' : 'false'}" class="bazi-luck-card ${d.isCurrent ? 'is-current' : ''}" data-luck-index="${i}" aria-label="${esc(d.ganZhi)}，${d.startAge} 至 ${d.endAge} 歲，${d.startYear ?? ''} 至 ${d.endYear ?? ''} 年">
              <span class="bazi-luck-age">${d.startAge}–${d.endAge}</span>
              <span class="bazi-luck-gz">${esc(d.ganZhi)}</span>
              <span class="bazi-luck-year">${d.startYear ?? ''}</span>
            </button>`).join('')}
        </div>
        <div class="bazi-luck-detail" id="bazi-luck-detail" aria-live="polite">點選任一大運，查看該運的十個流年。</div>
      </div>`
    : `<div class="bazi-section bazi-no-luck">${hourUndetermined ? '時辰未定，暫不計算大運（起運需要時辰）。' : '無法計算大運，請確認性別與日期。'}</div>`;

  const accordion = (title, body, id) => `
    <details class="bazi-acc" id="${id}">
      <summary>${esc(title)}</summary>
      <div class="bazi-acc-body">${body}</div>
    </details>`;

  const readings = `
    <div class="bazi-section">
      <div class="bazi-section-title">解讀</div>
      ${accordion('性格傾向', `<p>${esc(overview.plain)}</p><p class="bazi-caption">${esc(strength?.trace?.slice(0, 2).join('；') || '')}</p>`, 'bazi-acc-personality')}
      ${accordion('事業與財運', `<p>${esc(favorable?.summary || '中和命局，宜看大運流年與實際情境。')}</p><p class="bazi-caption">喜用中的「官殺」對應壓力與職責、「財」對應資源與成果；實際仍要配合大運流年。</p>`, 'bazi-acc-career')}
      ${accordion('感情', `<p>以日支（夫妻宮）${esc(chart.pillars[2]?.branch || '')} 與配偶星（男看財、女看官殺）參看。</p><p class="bazi-caption">本模型只做結構提示，不做具體事件斷言。</p>`, 'bazi-acc-love')}
      ${hourUndetermined ? '' : accordion('健康與晚運', `<p>時柱 ${esc(chart.pillars[3]?.ganZhi || '')} 代表晚年與子女宮，${esc(chart.pillars[3]?.stage || '')}。</p><p class="bazi-caption">身體不適請就醫，命理僅供自我覺察。</p>`, 'bazi-acc-health')}
      ${accordion('規則與依據（可審計）', `
        <div class="bazi-audit">
          <div><strong>旺衰模型</strong>：${esc(strength?.model || '')}</div>
          <ul>${(strength?.appliedRules || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
          <div><strong>推算鏈</strong></div>
          <ul>${(strength?.trace || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
          <div><strong>喜用模型</strong>：${esc(favorable?.model || '')}（${esc(favorable?.method || '')}）</div>
          <ul>${(favorable?.trace || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
          <div><strong>能力邊界</strong></div>
          <ul>${[...(strength?.warnings || []), ...(favorable?.warnings || [])].map(t => `<li>${esc(t)}</li>`).join('')}</ul>
          <div class="bazi-audit-meta">胎元 ${esc(chart.fetalOrigin)}・命宮 ${esc(chart.ownSign)}・身宮 ${esc(chart.bodySign)}</div>
        </div>`, 'bazi-acc-audit')}
    </div>`;

  const actions = `
    <div class="bazi-actions">
      <button type="button" class="btn-ghost" id="bazi-copy-ai">📋 複製完整八字盤問 AI</button>
      <button type="button" class="btn-ghost" id="bazi-cast-liuyao">用六爻問具體決策 →</button>
    </div>`;

  const disclaimer = `<p class="bazi-disclaimer">本服務融合傳統易理與命盤演算法，提供決策思考參考；重要選擇請審慎評估。</p>`;

  // 紫微合參（P2）：只在已有紫微盤時給出交叉洞見，不塞進首屏
  const cross = buildCrossReading(chart, strength, favorable, state.ziwei);
  const crossSection = cross.available
    ? `<div class="bazi-section">
        <div class="bazi-section-title">紫微 × 八字合參</div>
        ${cross.insights.map(i => `<div class="bazi-cross-item"><div class="bazi-cross-title">${esc(i.title)}</div><p>${esc(i.body)}</p><div class="bazi-caption">依據：${esc(i.basis)}</div></div>`).join('')}
        <p class="bazi-caption">${esc(cross.warnings.join(' '))}</p>
      </div>`
    : '';

  return header + pillarTable + elementBars + luckTimeline + readings + crossSection + actions + disclaimer;
}

// ===== 5. 互動 =====
function bindResultInteractions() {
  const timeline = $('bazi-luck-timeline');
  const detail = $('bazi-luck-detail');
  const showLuck = (idx) => {
    const d = state.result?.decades?.[idx];
    if (!d || !detail) return;
    timeline?.querySelectorAll('.bazi-luck-card').forEach((c, i) => c.setAttribute('aria-selected', String(i === idx)));
    detail.innerHTML = `<div class="bazi-luck-detail-title">${esc(d.ganZhi)}運（${d.startAge}–${d.endAge} 歲・${d.startYear ?? ''}–${d.endYear ?? ''}）</div>
      <div class="bazi-fortune-list">${(d.fortunes || []).map(f => `<span class="bazi-fortune ${f.year === new Date().getFullYear() ? 'is-now' : ''}"><b>${esc(f.ganZhi)}</b><small>${f.age} 歲${f.year ? `・${f.year}` : ''}</small></span>`).join('') || '<span class="bazi-caption">此運無流年資料</span>'}</div>`;
  };
  timeline?.addEventListener('click', (e) => {
    const card = e.target.closest('[data-luck-index]');
    if (card) showLuck(Number(card.dataset.luckIndex));
  });
  timeline?.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(e.key)) return;
    const cards = [...timeline.querySelectorAll('[data-luck-index]')];
    const cur = cards.findIndex(c => c.getAttribute('aria-selected') === 'true');
    let next = cur;
    if (e.key === 'ArrowLeft') next = Math.max(0, cur - 1);
    if (e.key === 'ArrowRight') next = Math.min(cards.length - 1, cur + 1);
    if (e.key === 'Enter' || e.key === ' ') next = cur < 0 ? 0 : cur;
    e.preventDefault();
    cards[next]?.focus();
    showLuck(next);
  });
  // 預設展開當前大運
  const curIdx = (state.result?.decades || []).findIndex(d => d.isCurrent);
  if (curIdx >= 0) showLuck(curIdx);

  $('bazi-copy-ai')?.addEventListener('click', async () => {
    const text = buildBaziAiPrompt(state.result, state.strength, state.favorable);
    const ok = await copyToClipboard(text);
    toast(ok ? '已複製八字盤 Prompt，貼到 AI 即可' : '複製失敗，請長按選取文字', ok ? 'success' : 'error');
  });

  $('bazi-cast-liuyao')?.addEventListener('click', () => {
    document.querySelector('.nav-btn[data-mode="liuyao"]')?.click();
    toast('已切換到文王六爻：可直接輸入想問的具體決策', 'info');
  });
}

/** 結構化、防幻覺的 AI Prompt */
export function buildBaziAiPrompt(chart, strength, favorable) {
  if (!chart) return '';
  return [
    '# 八字四柱排盤（結構化資料）',
    `[性別] ${chart.gender}`,
    `[出生] ${chart.solarDate.year}-${chart.solarDate.month}-${chart.solarDate.day}${chart.hasHour ? ` ${chart.solarDate.hour} 時` : '（時辰未定）'}`,
    `[四柱] ${chart.fourPillarsText || '（三柱）'}`,
    `[日主] ${chart.dayMaster.stem}（${chart.dayMaster.element}・${chart.dayMaster.yinYang}）`,
    ...chart.pillars.filter(p => p.stem).map(p => `[${p.label}] ${p.ganZhi}｜十神 ${p.tenGod}｜藏干 ${p.hiddenStems.map(h => `${h.stem}${h.tenGod}`).join('、') || '無'}｜十二長生 ${p.stage || '—'}`),
    `[旺衰・模型 ${strength?.model || ''}] ${strength?.level || ''}（${strength?.seasonState || ''}）`,
    ...(strength?.trace || []).map(t => `  - ${t}`),
    `[喜用・模型 ${favorable?.model || ''}（${favorable?.method || ''}）] 喜用 ${favorable?.favorable?.join('、') || '不強取'}；忌 ${favorable?.unfavorable?.join('、') || '—'}`,
    ...(favorable?.trace || []).map(t => `  - ${t}`),
    chart.startAge ? `[起運] ${chart.startAge.years} 歲 ${chart.startAge.months} 個月（${chart.startAge.forward ? '順行' : '逆行'}）` : '[起運] 未計算',
    ...(chart.decades || []).slice(0, 9).map(d => `[大運] ${d.ganZhi}｜${d.startAge}-${d.endAge} 歲｜${d.startYear ?? ''}-${d.endYear ?? ''}${d.isCurrent ? '（當前）' : ''}`),
    `[胎元命宮身宮] ${chart.fetalOrigin} / ${chart.ownSign} / ${chart.bodySign}`,
    '',
    '請依上列資料解讀，禁止自行推算未列出的干支關係；旺衰與喜用請引用模型名稱並說明為流派判斷。'
  ].join('\n');
}

export const baziState = state;
