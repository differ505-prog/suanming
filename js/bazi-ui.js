/**
 * 八字四柱 UI 層
 * - 命盤面板內的分段控制（紫微斗數／八字四柱），共用同一份生辰輸入
 * - 四柱表（真正的 table + th scope）、五行堆疊長條（文字替代）、大運時間軸
 * - 全狀態：骨架屏、空狀態、即時錯誤、時辰不確定提示
 * - 無障礙：分段控制方向鍵、accordion Enter/Space、時間軸左右鍵
 */
import { castBazi, getLunarDate } from './bazi.js';
import { analyzeStrength, analyzeFavorable, getElementDistribution, buildOverview, buildCrossReading, analyzeInteractions } from './bazi-rules.js';
import { buildBaziPrompt } from './prompt.js';
import { toast, copyToClipboard } from './ui.js';
import { trackEvent } from './analytics.js';

const MODE_KEY = 'bazi_chart_mode';
const state = {
  mode: 'ziwei',
  result: null,
  strength: null,
  favorable: null,
  lastInput: null,
  interactions: null,
  solarNote: null,
  elements: null,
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

  // 農曆對照：只換算日期（不重排全盤），即時顯示於進階設定
  const syncLunar = () => {
    const el = $('bazi-lunar-preview');
    if (!el) return;
    const y = parseInt($('bazi-birth-year')?.value, 10);
    const m = parseInt($('bazi-birth-month')?.value, 10);
    const d = parseInt($('bazi-birth-day')?.value, 10);
    if (![y, m, d].every(Number.isFinite)) {
      el.textContent = '填入國曆生日後，這裡會即時顯示農曆日期。';
      return;
    }
    const lunar = getLunarDate(y, m, d);
    el.textContent = lunar ? `國曆 ${y}-${m}-${d} → ${lunar.text}` : '這個日期不存在，請檢查月／日。';
  };
  ['bazi-birth-year', 'bazi-birth-month', 'bazi-birth-day'].forEach(id => {
    $(id)?.addEventListener('input', syncLunar);
    $(id)?.addEventListener('change', syncLunar);
  });
  syncLunar();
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
  // 出生日期不得晚於今日（本地日期）
  const now = new Date();
  const inputDate = new Date(year, month - 1, day);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (inputDate > today) {
    showError('出生日期不可晚於今日，請檢查年份／月／日。');
    return;
  }
  if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
    showError('經度格式不正確（-180 至 180，東經為正）。');
    return;
  }

  const area = $('bazi-result');
  if (area) area.innerHTML = renderSkeleton();

  await nextFrame();
  // 真太陽時（P1）：有經度且時辰確定時，必須「先校正時間再排盤」，
  // 否則跨時辰／跨日只會改標示而不會真正重排四柱與大運。
  let solarNote = null;
  let input = { year, month, day, hour, gender, minute: 0 };
  if (longitude !== null && hour !== null) {
    solarNote = computeTrueSolarAdjustment(longitude, year, month, day, hour);
    if (solarNote.corrected) {
      input = { ...solarNote.corrected, gender, minute: solarNote.corrected.minute ?? 0 };
    }
  } else if (longitude === null) {
    solarNote = { standardTime: true, text: '以標準時計算（未套用經度校正）' };
  }
  const chart = castBazi(input);
  if (!chart) {
    if (area) area.innerHTML = renderEmpty('這個日期不存在，請檢查月／日（例如 2 月沒有 30 日）。');
    showError('日期不合法：請確認月份與日期組合。');
    return;
  }

  const strength = analyzeStrength(chart);
  const favorable = analyzeFavorable(chart, strength);
  const interactions = analyzeInteractions(chart);
  const elements = getElementDistribution(chart);
  state.result = chart;
  state.strength = strength;
  state.favorable = favorable;
  state.interactions = interactions;
  state.solarNote = solarNote;
  state.elements = elements;
  state.lastInput = input;

  if (area) area.innerHTML = renderBaziResult(chart, strength, favorable, { solarNote, longitude, interactions, elements });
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
 * 真太陽時修正：真太陽時 = 標準時 + 經度時差（每度 4 分鐘） + 均時差（EoT）。
 * 均時差採天文常用近似式，11/3 約 +16 分、2/12 約 −14 分。
 * 回傳的 corrected 為校正後的 { year, month, day, hour, minute }，供 castBazi 真正重排四柱。
 */
export function computeTrueSolarAdjustment(longitude, year, month, day, hour, minute = 0) {
  const STANDARD_MERIDIAN = 120; // 東八區
  const longitudeMinutes = (longitude - STANDARD_MERIDIAN) * 4;
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayOfYear = Math.floor((date - Date.UTC(year, 0, 1)) / 86400000) + 1;
  const B = (2 * Math.PI * (dayOfYear - 81)) / 365;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const total = longitudeMinutes + eot;
  // 以「整分鐘」一次進位：避免 h=23.995 被拆成 23:60
  const totalMins = Math.round(hour * 60 + minute + total);
  const dayDelta = Math.floor(totalMins / 1440);
  const minsInDay = ((totalMins % 1440) + 1440) % 1440;
  const hh = Math.floor(minsInDay / 60);
  const mm = minsInDay % 60;
  const shifted = new Date(Date.UTC(year, month - 1, day + dayDelta));
  const corrected = {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: hh,
    minute: mm
  };
  const shichenOf = (h) => Math.floor(((h + 1) % 24) / 2);
  const crossedShichen = shichenOf(hour) !== shichenOf(hh) || dayDelta !== 0;
  return {
    longitudeMinutes: Math.round(longitudeMinutes * 10) / 10,
    eotMinutes: Math.round(eot * 10) / 10,
    totalMinutes: Math.round(total * 10) / 10,
    corrected,
    dayDelta,
    crossedShichen,
    text: `真太陽時修正 ${total >= 0 ? '+' : ''}${Math.round(total)} 分鐘（經度 ${Math.round(longitudeMinutes)}＋均時差 ${Math.round(eot)}）→ ${formatHour(hh, mm)}${dayDelta ? `（${dayDelta > 0 ? '進' : '退'}一日）` : ''}`
  };
}

function formatHour(hh, mm = 0) {
  const h = ((hh % 24) + 24) % 24;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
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
  const elements = extra.elements || getElementDistribution(chart);
  const interactions = extra.interactions || analyzeInteractions(chart);
  const hourUndetermined = !chart.hasHour;
  const noSign = (v) => (v ? esc(v) : '時辰未定（不推算）');

  const header = `
    <div class="bazi-header">
      <div class="bazi-overview-title">${esc(overview.title)}</div>
      <div class="bazi-overview-sub">${esc(overview.subtitle)}</div>
      <p class="bazi-overview-plain">${esc(overview.plain)}</p>
      <div class="bazi-meta">
        <span>${esc(chart.gender)}命</span>
        <span>${chart.solarDate.year}-${String(chart.solarDate.month).padStart(2, '0')}-${String(chart.solarDate.day).padStart(2, '0')}${chart.hasHour ? ` ${chart.solarDate.hour} 時` : ' · 時辰未定'}</span>
        ${chart.lunarDate ? `<span>${esc(chart.lunarDate.text)}</span>` : ''}
        ${chart.solarTermNote ? `<span>${esc(chart.solarTermNote.text)}</span>` : ''}
      </div>
      ${extra.solarNote ? `<div class="bazi-solar-note ${extra.solarNote.crossedShichen ? 'is-warn' : ''}">${esc(extra.solarNote.text)}${extra.solarNote.crossedShichen ? '（已依真太陽時重排四柱）' : ''}</div>` : ''}
      ${hourUndetermined ? '<div class="bazi-warn" role="note">時辰未定：時柱、命宮、身宮與大運均不推算，子女、晚運等解讀已關閉。</div>' : ''}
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
        </tbody>
      </table>
    </div>
    <details class="bazi-acc bazi-detail-acc" id="bazi-detail-pillars">
      <summary>詳細四柱資訊（藏干／十二長生／納音／旬空）</summary>
      <div class="bazi-acc-body">
        <div class="bazi-table-wrap">
          <table class="bazi-table bazi-table-detail">
            <caption class="sr-only-label">四柱詳細資料</caption>
            <thead>
              <tr><th scope="col">項目</th>${chart.pillars.map(p => `<th scope="col">${esc(p.label)}</th>`).join('')}</tr>
            </thead>
            <tbody>
              <tr><th scope="row">藏干</th>${chart.pillars.map(p => `<td class="bazi-hidden-cell">${p.hiddenStems.length ? p.hiddenStems.map(h => `<span>${esc(h.stem)}<small>${esc(h.tenGod)}</small></span>`).join('') : '—'}</td>`).join('')}</tr>
              <tr><th scope="row">十二長生</th>${chart.pillars.map(p => `<td>${esc(p.stage || '—')}</td>`).join('')}</tr>
              <tr><th scope="row">納音</th>${chart.pillars.map(p => `<td class="bazi-small">${esc(p.sound || '—')}</td>`).join('')}</tr>
              <tr><th scope="row">旬空</th>${chart.pillars.map(p => `<td class="bazi-small">${(p.xunKong || []).join('') || '—'}</td>`).join('')}</tr>
            </tbody>
          </table>
        </div>
        <p class="bazi-caption">日柱旬空：${esc((chart.dayXunKong || []).join('、') || '無')}（逢空亡之地支，力道需打折看）</p>
      </div>
    </details>`;

  const totalCount = elements.reduce((s, e) => s + e.count, 0) || 1;
  const strongest = [...elements].sort((a, b) => b.count - a.count)[0];
  const weakest = [...elements].sort((a, b) => a.count - b.count)[0];
  const elementSummary = `五行分佈：${elements.map(e => `${e.element}${e.tier}（${e.count} 點）`).join('、')}。${strongest.element}最多、${weakest.element}最少。`;
  const elementBars = `
    <div class="bazi-section">
      <div class="bazi-section-title">五行分佈</div>
      <div class="bazi-elements" role="img" aria-label="${esc(elementSummary)}">
        <div class="bazi-element-stack" aria-hidden="true">
          ${elements.filter(e => e.count > 0).map(e => `<span class="bazi-stack-seg el-${esc(e.element)}" style="flex:${Math.round(e.share * 1000)}"></span>`).join('')}
        </div>
        <ul class="bazi-element-legend">
          ${elements.map(e => `<li><span class="bazi-legend-swatch el-${esc(e.element)}" aria-hidden="true"></span><span class="bazi-legend-name">${esc(e.element)}</span><span class="bazi-legend-tier">${esc(e.tier)}</span><span class="bazi-legend-count">${e.count} 點</span></li>`).join('')}
        </ul>
      </div>
      <p class="bazi-caption">${esc(elementSummary)}（以計點與強弱分級表示，不給百分比）</p>
    </div>`;

  const decades = chart.decades || [];
  const luckTimeline = decades.length
    ? `<div class="bazi-section">
        <div class="bazi-section-title">大運 <span class="bazi-caption-inline">起運 ${chart.startAge.years} 歲 ${chart.startAge.months} 個月</span></div>
        <div class="bazi-luck-timeline" id="bazi-luck-timeline" role="listbox" aria-label="大運時間軸" tabindex="0">
          ${decades.map((d, i) => `
            <button type="button" role="option" aria-selected="${d.isCurrent ? 'true' : 'false'}" class="bazi-luck-card ${d.isCurrent ? 'is-current' : ''}" data-luck-index="${i}" aria-label="${esc(d.ganZhi)}${d.tenGod ? `（${esc(d.tenGod)}）` : ''}，${d.startAge} 至 ${d.endAge} 歲，${d.startYear ?? ''} 至 ${d.endYear ?? ''} 年">
              <span class="bazi-luck-age">${d.startAge}–${d.endAge}</span>
              <span class="bazi-luck-gz">${esc(d.ganZhi)}</span>
              <span class="bazi-luck-god">${esc(d.tenGod || '')}</span>
              <span class="bazi-luck-year">${d.startYear ?? ''}</span>
            </button>`).join('')}
        </div>
        <div class="bazi-luck-detail" id="bazi-luck-detail" aria-live="polite">點選任一大運，查看該運的十個流年。</div>
      </div>`
    : `<div class="bazi-section bazi-no-luck">${hourUndetermined ? '時辰未定，暫不計算大運（起運需要時辰）。' : '無法計算大運，請確認性別與日期。'}</div>`;

  const interactionSection = interactions ? `
    <div class="bazi-section">
      <div class="bazi-section-title">刑沖合會 <span class="bazi-caption-inline">模型 ${esc(interactions.model)}</span></div>
      ${interactions.items.length
        ? `<ul class="bazi-interactions">${interactions.items.map(i => `<li><span class="bazi-inter-tag">${esc(i.type)}</span>${esc(i.detail)}</li>`).join('')}</ul>`
        : '<p class="bazi-caption">四柱之間無刑沖合會關係。</p>'}
      <p class="bazi-caption">合化是否成立需月令與透干配合，此處只標示關係存在；${esc(interactions.warnings.join(' '))}</p>
    </div>` : '';

  const accordion = (title, body, id, cta = null) => `
    <details class="bazi-acc" id="${id}">
      <summary>${esc(title)}</summary>
      <div class="bazi-acc-body">${body}${cta ? `<button type="button" class="bazi-cta-link" data-liuyao-scenario="${esc(cta.scenario)}" data-liuyao-question="${esc(cta.question)}">用六爻問具體決策 →</button>` : ''}</div>
    </details>`;

  const dayBranch = chart.pillars[2]?.branch || '';
  const loveStar = chart.gender === '女' ? '官殺（正官／七殺）' : '財星（正財／偏財）';
  const interNames = (interactions?.items || []).map(i => i.type).filter((v, i, a) => a.indexOf(v) === i);
  const interPhrase = interNames.length ? `局中出現${interNames.join('、')}，` : '局中未見明顯刑沖合會，';

  const readings = `
    <div class="bazi-section">
      <div class="bazi-section-title">解讀</div>
      ${accordion('性格傾向', `
        <p>你是 ${esc(chart.dayMaster.stem)}${esc(chart.dayMaster.element)} 日主（${esc(chart.dayMaster.yinYang)}${esc(chart.dayMaster.element)}），生於 ${esc(chart.pillars[1]?.branch || '')} 月，月令為「${esc(strength?.seasonState || '未定')}」。</p>
        <p>${esc(overview.plain)}</p>
        <p>${esc(strength?.level === '身強' ? '身強的人底子厚、能承擔，優點是撐得住，盲點是容易硬撐而不求助。' : strength?.level === '身弱' ? '身弱的人感受細膩、容易受環境影響，優點是敏銳，盲點是被外界牽著走。' : '中和的人彈性大，成敗更看環境與選擇。')}${esc(interPhrase)}可留意情緒是否被反覆拉扯。</p>
        <p>十神中最突出的是 ${esc(chart.pillars.map(p => p.tenGod).filter(t => t && t !== '日主').join('、'))}：它們分別對應你處事時偏重的模式。</p>
        <p class="bazi-caption">依據：${esc(strength?.trace?.slice(0, 2).join('；') || '')}</p>`, 'bazi-acc-personality', { scenario: 'general', question: '我的性格節奏近期該注意什麼？' })}
      ${accordion('事業與財運', `
        <p>${esc(favorable?.summary || '中和命局，宜看大運流年與實際情境。')}</p>
        <p>喜用中的「官殺」對應壓力、職責與上級關係，「財」對應資源與成果，${esc(favorable?.favorable?.join('、') || '未強取')} 是你較順手的能量。</p>
        <p>月柱（${esc(chart.pillars[1]?.ganZhi || '')}）代表職場環境與同輩競爭，日主${esc(strength?.level || '')}時${esc(strength?.level === '身強' ? '適合主動扛責，但要防過度承攬。' : strength?.level === '身弱' ? '宜先建立支持系統，再接下大責。' : '適合靈活調整角色。')}</p>
        <p>財運看財星與大運配合：${decades.length ? `當前大運 ${esc(decades.find(d => d.isCurrent)?.ganZhi || '尚未進入大運')}${decades.find(d => d.isCurrent)?.tenGod ? `（${esc(decades.find(d => d.isCurrent)?.tenGod)}）` : ''}，可對照下方流年十神。` : '時辰未定無法排大運，僅看本命結構。'}</p>
        <p class="bazi-caption">模型 ${esc(favorable?.model || '')}（${esc(favorable?.method || '')}）；投資有風險，命理不替代專業判斷。</p>`, 'bazi-acc-career', { scenario: 'career', question: '近期事業決策該怎麼取捨？' })}
      ${accordion('感情', `
        <p>日支（夫妻宮）為 ${esc(dayBranch || '—')}，配偶星以 ${esc(loveStar)} 參看。</p>
        <p>${esc(chart.gender === '女' ? '女命看官殺：官殺有力代表關係中較有主導者出現；官殺受制則代表你自己較主導。' : '男命看財星：財星有力代表關係資源豐富；財星受制則代表容易錯過或需主動。')}</p>
        <p>${esc(interPhrase)}${interNames.includes('地支六合') ? '六合表示容易形成連結，也可能黏得太緊。' : interNames.includes('地支六沖') ? '六沖表示關係起伏大，需明說界線。' : '感情重點在溝通節奏。'}</p>
        <p class="bazi-caption">本模型只做結構提示，不做具體事件斷言。</p>`, 'bazi-acc-love', { scenario: 'love', question: '我目前感情狀態該注意什麼？' })}
      ${hourUndetermined ? '' : accordion('健康與晚運', `
        <p>時柱 ${esc(chart.pillars[3]?.ganZhi || '')} 代表晚年與子女宮，十二長生為 ${esc(chart.pillars[3]?.stage || '')}。</p>
        <p>${esc(strength?.level === '身弱' ? '身弱者宜顧作息與免疫，避免長期消耗。' : '身強者宜留意過勞造成的急性累積，適度釋放。')}</p>
        <p>五行中 ${esc(weakest.element)} 屬「${esc(weakest.tier)}」，生活上可透過對應活動略作平衡，但不必迷信。</p>
        <p class="bazi-caption">身體不適請就醫，命理僅供自我覺察。</p>`, 'bazi-acc-health', { scenario: 'health', question: '近期身心狀態該如何調整？' })}
      ${accordion('規則與依據（可審計）', `
        <div class="bazi-audit">
          <div><strong>旺衰模型</strong>：${esc(strength?.model || '')}</div>
          <ul>${(strength?.appliedRules || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
          <div><strong>推算鏈</strong></div>
          <ul>${(strength?.trace || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
          <div><strong>喜用模型</strong>：${esc(favorable?.model || '')}（${esc(favorable?.method || '')}）</div>
          <ul>${(favorable?.trace || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
          <div><strong>刑沖合會</strong>：${esc(interactions?.model || '')}</div>
          <ul>${(interactions?.appliedRules || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
          <div><strong>能力邊界</strong></div>
          <ul>${[...(strength?.warnings || []), ...(favorable?.warnings || []), ...(interactions?.warnings || [])].map(t => `<li>${esc(t)}</li>`).join('')}</ul>
          <div class="bazi-audit-meta">胎元 ${esc(chart.fetalOrigin)}・命宮 ${noSign(chart.ownSign)}・身宮 ${noSign(chart.bodySign)}</div>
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

  const elementsTotal = totalCount;
  void elementsTotal;
  return header + pillarTable + elementBars + interactionSection + luckTimeline + readings + crossSection + actions + disclaimer;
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
      <div class="bazi-fortune-list">${(d.fortunes || []).map(f => `<span class="bazi-fortune ${f.year === new Date().getFullYear() ? 'is-now' : ''}"><b>${esc(f.ganZhi)}</b>${f.tenGod ? `<em class="bazi-fortune-god">${esc(f.tenGod)}</em>` : ''}<small>${f.age} 歲${f.year ? `・${f.year}` : ''}</small></span>`).join('') || '<span class="bazi-caption">此運無流年資料</span>'}</div>`;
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
    const text = buildBaziAiPrompt(state.result, state.strength, state.favorable, {
      interactions: state.interactions,
      elements: state.elements,
      solarNote: state.solarNote,
      cross: buildCrossReading(state.result, state.strength, state.favorable, state.ziwei)
    });
    const ok = await copyToClipboard(text);
    toast(ok ? '已複製八字盤 Prompt，貼到 AI 即可' : '複製失敗，請長按選取文字', ok ? 'success' : 'error');
  });

  $('bazi-cast-liuyao')?.addEventListener('click', () => {
    document.querySelector('.nav-btn[data-mode="liuyao"]')?.click();
    toast('已切換到文王六爻：可直接輸入想問的具體決策', 'info');
  });

  // 解讀區每段的「用六爻問具體決策」：切到六爻並預選主題、預填提問
  document.querySelectorAll('[data-liuyao-scenario]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelector('.nav-btn[data-mode="liuyao"]')?.click();
      const scenarioEl = $('ly-scenario');
      if (scenarioEl && btn.dataset.liuyaoScenario) {
        scenarioEl.value = btn.dataset.liuyaoScenario;
        scenarioEl.dispatchEvent(new window.Event('change', { bubbles: true }));
      }
      const qEl = $('ly-question');
      if (qEl && btn.dataset.liuyaoQuestion) {
        qEl.value = btn.dataset.liuyaoQuestion;
        qEl.dispatchEvent(new window.Event('input', { bubbles: true }));
      }
      toast('已帶入主題與提問，直接搖卦即可', 'info');
    });
  });
}

/**
 * 結構化、防幻覺的 AI Prompt
 * 實際組字已收編到 js/prompt.js 的 buildBaziPrompt（共用閉環稽核開關），
 * 此處保留匯出名稱以免破壞既有匯入。
 */
export function buildBaziAiPrompt(chart, strength, favorable, extra = {}) {
  if (!chart) return '';
  return buildBaziPrompt({
    chart,
    strength,
    favorable,
    interactions: extra.interactions || analyzeInteractions(chart),
    elements: extra.elements || getElementDistribution(chart),
    solarNote: extra.solarNote || null,
    cross: extra.cross || null,
    question: extra.question || ''
  });
}

export const baziState = state;
