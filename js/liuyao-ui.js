/**
 * 周易六爻 UI 模組 v1.0
 *
 * 負責：銅錢互動起卦、進度指示、六爻列表、排盤結果渲染
 */

import { castLiuYao, castCoin, rollCoins } from './liuyao.js';
import { buildLiuYaoPrompt } from './prompt.js';
import { renderYaoSvg, renderHexagramSvg, getHexagramUnicode } from './hexagram-svg.js';
import { icon } from './icons.js';
import { toast, showShareCardModal, copyToClipboard } from './ui.js';

/**
 * 取得對外顯示的站台識別字串
 * 優先使用 runtime location.host（部署至任何網域皆自動正確），
 * 退化時才用相對路徑，**絕不硬編碼任何特定網域**。
 * @returns {string}
 */
function getDisplayHost() {
  try {
    const host = (typeof window !== 'undefined' && window.location && window.location.host) || '';
    if (host && host !== 'localhost' && host !== '127.0.0.1' && !host.startsWith('localhost:')) {
      return host;
    }
  } catch {
    /* 忽略 */
  }
  return '玄機決策所';
}
import {
  getAiTargetUrl,
  getAiTargetLabel,
  openExternalAi,
  getPreferredAi,
  setPreferredAi,
  buildAiLaunchUrl,
  buildPreferredAiHtml,
  syncPreferredAiSection
} from './ai-quick-link.js';
import { addRecord, getCurrentProfile } from './storage.js';
import * as Sound from './sound.js';
import { animateCoinToss, animateYaoSequence, animateResultCard } from './animations.js';

// ===== 狀態 =====
const state = {
  lines: [],        // 6 爻（索引 0 = 初爻），true = 陽
  coinRecords: [],  // 每爻三枚銅錢紀錄
  tossing: false,
  autoRunning: false,  // 一鍵連搖六次進行中
  lastResult: null    // 最近一次排盤結果（供改場景／問題時即時重算用）
};

const POSITION_NAMES = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];

/**
 * 初始化六爻面板
 */
export function initLiuYaoMode() {
  const tossBtn = document.getElementById('ly-toss-btn');
  const resetBtn = document.getElementById('ly-reset-btn');
  const useNowBtn = document.getElementById('ly-use-now');
  const autoBtn = document.getElementById('ly-auto-btn');

  if (tossBtn) tossBtn.addEventListener('click', () => handleToss());
  if (resetBtn) resetBtn.addEventListener('click', handleReset);
  // 關鍵修復：按鈕點擊時必須「強制覆寫」為最新時間，否則按鈕形同死點
  if (useNowBtn) {
    useNowBtn.addEventListener('click', () => {
      fillCurrentTime(true);
      updateLiuYaoTimeSummary();
      toast('已帶入現在時間', 'info');
    });
  }
  if (autoBtn) autoBtn.addEventListener('click', handleAutoToss);

  // 預填現在時間
  fillCurrentTime();
  updateLiuYaoTimeSummary();

  // ===== 低摩擦：搖滿六爻後，改場景／時間／問題即時無感重算 =====
  bindLiuYaoLiveRecalc();
  updateGenderHintVisibility();

  // 鍵盤：Toss = Space（僅在六爻面板且非輸入框時）
  document.addEventListener('keydown', (e) => {
    // e.target 可能是 document / window（非 Element），需先做型別守衛
    if (e.target instanceof HTMLElement && e.target.matches('input, textarea, select, [contenteditable]')) return;
    const panel = document.querySelector('[data-panel="liuyao"]');
    if (!panel || panel.classList.contains('hidden')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      handleToss();
    }
  });

  renderProgress();
  renderLines();
}

/**
 * 更新起卦時間摘要（#ly-time-summary）
 * 例：起卦時間：2026/12/6 08 時（點此微調）
 */
function updateLiuYaoTimeSummary() {
  const summary = document.getElementById('ly-time-summary');
  if (!summary) return;
  const year = document.getElementById('ly-year')?.value;
  const month = document.getElementById('ly-month')?.value;
  const day = document.getElementById('ly-day')?.value;
  const hour = document.getElementById('ly-hour')?.value;
  if (!year || !month || !day) {
    summary.textContent = '起卦時間：預設使用當下時辰（點此微調）';
    return;
  }
  const hh = hour === '' || hour === undefined ? '--' : String(hour).padStart(2, '0');
  summary.textContent = `起卦時間：${year}/${month}/${day} ${hh} 時（點此微調）`;
}

/**
 * 綁定六爻「即時重算」互動
 *
 * 低摩擦設計：使用者搖滿六爻後，若再調整問事場景／起卦時間／提問，
 * 系統立即無感重算用神與摘要，不重複寫入紀錄、不重播落印音效。
 */
function bindLiuYaoLiveRecalc() {
  const scenarioEl = document.getElementById('ly-scenario');
  const questionEl = document.getElementById('ly-question');
  const genderEl = document.getElementById('ly-gender');
  const timeIds = ['ly-year', 'ly-month', 'ly-day', 'ly-hour'];

  // 場景 / 時間 / 性別改變 → 靜默重算
  if (scenarioEl) {
    scenarioEl.addEventListener('change', () => {
      updateGenderHintVisibility();
      if (state.lines.length !== 6) return;
      if (renderResult({ silent: true, record: false })) {
        toast('已依新設定即時更新解讀', 'info');
      }
    });
  }

  // v5.0 LY2：性別改變 → 重新取用神（感情場景）並靜默重算
  if (genderEl) {
    genderEl.addEventListener('change', () => {
      if (state.lines.length !== 6) return;
      if (renderResult({ silent: true, record: false })) {
        toast('已依新設定即時更新解讀', 'info');
      }
    });
  }

  timeIds.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', () => {
      updateLiuYaoTimeSummary();
      if (state.lines.length !== 6) return;
      if (renderResult({ silent: true, record: false })) {
        toast('已依新設定即時更新解讀', 'info');
      }
    });
  });

  // 問題改變（防抖 250ms）→ 僅更新 Prompt 預覽（不重算卦象）
  if (questionEl) {
    let debounceTimer = null;
    questionEl.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (state.lines.length !== 6) return;
        if (!state.lastResult) return;
        const question = questionEl.value?.trim() || '';
        fillLiuYaoPromptPreview(state.lastResult, question);
      }, 250);
    });
  }

  // 快選提問晶片：1 點即填入場景 + 問題；若已搖滿則同步靜默重算
  document.querySelectorAll('[data-target="liuyao"] .quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const scenario = chip.dataset.scenario;
      const question = chip.dataset.question;
      if (scenario && scenarioEl) {
        scenarioEl.value = scenario;
        scenarioEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (question && questionEl) {
        questionEl.value = question;
        questionEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      // 標記選取態
      chip.parentElement?.querySelectorAll('.quick-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
    });
  });
}

/**
 * v5.0 LY2：僅在「感情場景」顯示性別選單的說明（其他場景隱藏以減少認知負擔）
 */
function updateGenderHintVisibility() {
  const scenario = document.getElementById('ly-scenario')?.value || 'general';
  const group = document.getElementById('ly-gender-group');
  if (!group) return;
  const isLove = scenario === 'love' || scenario === 'love_female' || scenario === 'love_male';
  group.style.display = isLove ? '' : 'none';
}

/**
 * 填入目前時間
 * @param {boolean} [force=false] true=強制覆寫既有值；false=僅在欄位為空時填入
 */
function fillCurrentTime(force = false) {
  const now = new Date();
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el && (force || !el.value)) el.value = val;
  };
  set('ly-year', now.getFullYear());
  set('ly-month', now.getMonth() + 1);
  set('ly-day', now.getDate());
  set('ly-hour', now.getHours());
  updateLiuYaoTimeSummary();
}

/**
 * 讀取起卦時間
 */
function getCastTime() {
  const year = parseInt(document.getElementById('ly-year')?.value);
  const month = parseInt(document.getElementById('ly-month')?.value);
  const day = parseInt(document.getElementById('ly-day')?.value);
  const hour = parseInt(document.getElementById('ly-hour')?.value) || 0;

  if (!year || !month || !day) {
    toast('請先填寫起卦日期', 'error');
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23) {
    toast('日期或時間格式不正確', 'error');
    return null;
  }
  return { year, month, day, hour };
}

/**
 * 搖一爻
 * @param {number} [delay=620] 產出結果前的動畫延遲（毫秒）
 */
function handleToss(delay = 620) {
  // 防禦：click 事件會把 PointerEvent 當成 delay 傳進來，導致 setTimeout 動畫被跳過。
  // 只有「真正的數字」才採計，其餘一律回退到預設 620ms，讓銅錢翻轉動畫完整播放。
  const waitMs = (typeof delay === 'number' && Number.isFinite(delay)) ? delay : 620;

  if (state.tossing) return;
  if (state.lines.length >= 6) {
    toast('六爻已滿，請按「重新起卦」', 'info');
    return;
  }

  const tossBtn = document.getElementById('ly-toss-btn');
  if (tossBtn) tossBtn.disabled = true;
  state.tossing = true;

  // 動畫：銅錢翻轉
  const coinEls = document.querySelectorAll('#ly-coins .ly-coin');
  coinEls.forEach(c => {
    c.classList.add('is-tossing');
    animateCoinToss(c);
  });
  Sound.play('coin');

  // 延遲後產出結果，讓動畫有時間播放
  setTimeout(() => {
    try {
      const coins = rollCoins();
      const cast = castCoin(coins);

      // 依真實正反面落地：1=字面(陰, front), 2=背花(陽, back)
      coinEls.forEach((c, idx) => {
        c.classList.remove('is-tossing');
        c.classList.toggle('is-back', coins[idx] === 2);
      });

      const statusEl = document.getElementById('ly-coins-status');
      if (statusEl) {
        const faceLabel = coins.map(c => (c === 2 ? '背' : '字')).join('・');
        const castLabel = cast.value === 9 ? '老陽（動）' : cast.value === 6 ? '老陰（動）' : cast.value === 7 ? '少陽' : '少陰';
        statusEl.textContent = `${faceLabel} → ${castLabel}`;
      }

      state.lines.push(cast.yang);
      state.coinRecords.push({ coins, sum: cast.sum, value: cast.value });

      const pos = state.lines.length; // 1-6
      Sound.play('yao', pos - 1);

      renderProgress();
      renderLines();

      if (state.lines.length === 6) {
        // 僅在排盤確實成功時才播完成音與顯示成功 Toast（排盤失敗會誤報成功）
        if (renderResult()) {
          Sound.play('complete');
          toast('六爻已成，卦象已排出', 'success');
        }
      }
    } catch (e) {
      console.error('搖卦失敗:', e);
      toast('搖卦失敗，請再試一次', 'error');
    } finally {
      state.tossing = false;
      if (tossBtn) {
        tossBtn.disabled = false;
        tossBtn.textContent = state.lines.length >= 6 ? '已完成六爻' : '搖一爻';
      }
    }
  }, waitMs);
}

/**
 * 一鍵連搖六次
 * 以 180ms 間隔依序執動畫成卦，完成後自動捲動至結果區
 */
async function handleAutoToss() {
  if (state.tossing || state.autoRunning) return;

  if (state.lines.length >= 6) {
    toast('六爻已成，請按「重新起卦」後再連搖', 'info');
    return;
  }

  // 若已有部分爻，先清空以確保六爻連貫
  if (state.lines.length > 0) {
    state.lines = [];
    state.coinRecords = [];
    renderProgress();
    renderLines();
  }

  state.autoRunning = true;
  setAutoBtnState(true);

  const INTERVAL = 180;

  try {
    for (let i = 0; i < 6; i++) {
      if (!state.autoRunning) break;

      // 等待上一爻完成（handleToss 會在動畫結束後釋放 tossing 旗標）
      await waitForTossIdle();
      if (!state.autoRunning) break;

      handleToss(0);
      await sleep(INTERVAL);
    }

    // 等待最後一爻完成並排盤
    await waitForTossIdle();
    await sleep(120);

    const resultArea = document.getElementById('ly-result-area');
    if (resultArea) {
      resultArea.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (state.lines.length === 6) {
      toast('六爻已自動成卦，卦象已排出', 'success');
    }
  } catch (e) {
    console.error('一鍵連搖失敗:', e);
    toast('連搖中斷，請手動補完剩餘爻位', 'error');
  } finally {
    state.autoRunning = false;
    setAutoBtnState(false);
  }
}

/**
 * 等待 sleep 毫秒
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 等待搖卦動畫完成（state.tossing 釋放）
 * @returns {Promise<void>}
 */
function waitForTossIdle() {
  return new Promise(resolve => {
    const check = () => {
      if (!state.tossing) {
        resolve();
        return;
      }
      setTimeout(check, 30);
    };
    check();
  });
}

/**
 * 更新「一鍵連搖六次」按鈕狀態
 * @param {boolean} running
 */
function setAutoBtnState(running) {
  const autoBtn = document.getElementById('ly-auto-btn');
  if (!autoBtn) return;
  autoBtn.disabled = running;
  autoBtn.textContent = running ? '連搖中…' : '一鍵連搖六次';
  autoBtn.setAttribute('aria-busy', running ? 'true' : 'false');
}

/**
 * 重新起卦
 */
function handleReset() {
  state.lines = [];
  state.coinRecords = [];
  state.autoRunning = false;
  state.lastResult = null;
  setAutoBtnState(false);
  renderProgress();
  renderLines();

  const resultArea = document.getElementById('ly-result-area');
  if (resultArea) {
    resultArea.innerHTML = '<div class="placeholder">搖滿六爻後，納甲、六親、世應、旬空與用神會顯示在此</div>';
  }

  const tossBtn = document.getElementById('ly-toss-btn');
  if (tossBtn) tossBtn.textContent = '搖一爻';

  document.querySelectorAll('#ly-coins .ly-coin').forEach(c => {
    c.classList.remove('is-back', 'is-tossing');
  });
  const statusEl = document.getElementById('ly-coins-status');
  if (statusEl) statusEl.textContent = '';

  toast('已重置，請重新起卦', 'info');
}

/**
 * 渲染進度指示
 */
function renderProgress() {
  const dots = document.querySelectorAll('#ly-progress-dots .ly-dot');
  const label = document.getElementById('ly-progress-label');

  dots.forEach((dot, i) => {
    const pos = i + 1;
    dot.classList.toggle('done', state.lines.length >= pos);
    dot.classList.toggle('current', state.lines.length + 1 === pos);
  });

  if (label) {
    if (state.lines.length === 0) {
      label.textContent = '尚未起卦 · 請搖第一爻（初爻）';
    } else if (state.lines.length < 6) {
      label.textContent = `已搖 ${state.lines.length} 爻 · 接下來是${POSITION_NAMES[state.lines.length]}`;
    } else {
      label.textContent = '六爻已成 · 卦象已定';
    }
  }
}

/**
 * 渲染已搖出的爻（由下而上）
 */
function renderLines() {
  const container = document.getElementById('ly-lines');
  if (!container) return;

  if (state.lines.length === 0) {
    container.innerHTML = '<div class="ly-empty">六爻搖滿後，卦象會在此逐爻顯示</div>';
    return;
  }

  // 由上爻往下顯示（對齊傳統排盤閱讀方向）
  const items = [];
  for (let i = state.lines.length - 1; i >= 0; i--) {
    const rec = state.coinRecords[i];
    const yang = state.lines[i];
    const value = rec?.value ?? (yang ? 7 : 8);
    const isMoving = value === 9 || value === 6;
    const coinDesc = value === 9 ? '老陽 ○' : value === 6 ? '老陰 ✕' : value === 7 ? '少陽' : '少陰';

    items.push(`
      <div class="ly-line ${isMoving ? 'moving' : ''}">
        <span class="ly-line-pos">${POSITION_NAMES[i]}</span>
        <span class="ly-line-yao ${yang ? 'yang' : 'yin'}">${renderYaoSvg(yang, isMoving, { width: 60, height: 12 })}</span>
        <span class="ly-line-val">${coinDesc}${isMoving ? ' · 動' : ''}</span>
      </div>
    `);
  }

  container.innerHTML = items.join('');

  const yaoEls = container.querySelectorAll('.ly-line');
  animateYaoSequence(Array.from(yaoEls));
}

/**
 * 渲染排盤結果
 * @param {object} [options]
 * @param {boolean} [options.silent=false] true=靜默更新（不重播落印音效與振動）
 * @param {boolean} [options.record=true]  true=寫入問事紀錄（靜默重算時應為 false，避免重複寫入）
 * @returns {boolean} true=排盤成功；false=排盤失敗（已於畫面上顯示錯誤提示）
 */
function renderResult(options = {}) {
  const { silent = false, record = true } = options;
  const resultArea = document.getElementById('ly-result-area');
  if (!resultArea) return false;

  const time = getCastTime();
  if (!time) {
    resultArea.innerHTML = '<div class="placeholder">排盤失敗，請確認起卦時間後重試</div>';
    return false;
  }

  const scenario = document.getElementById('ly-scenario')?.value || 'general';
  const question = document.getElementById('ly-question')?.value?.trim() || '';
  // v5.0 LY2：求卦者性別（感情場景取用神用）
  const genderRaw = document.getElementById('ly-gender')?.value || '';
  const querentGender = genderRaw === 'female' ? 'female' : (genderRaw === 'male' ? 'male' : null);

  let result;
  try {
    result = castLiuYao({
      year: time.year,
      month: time.month,
      day: time.day,
      hour: time.hour,
      scenario,
      querentGender,
      lines: state.lines,
      coinsPerLine: state.coinRecords
    });
  } catch (e) {
    console.error('六爻排盤失敗:', e);
    resultArea.innerHTML = '<div class="placeholder">排盤失敗，請確認起卦時間後重試</div>';
    toast('排盤失敗，請確認起卦時間', 'error');
    return false;
  }

  if (!result) {
    resultArea.innerHTML = '<div class="placeholder">排盤失敗，請確認起卦時間後重試</div>';
    toast('排盤失敗，請確認起卦時間', 'error');
    return false;
  }

  const h = result.hexagram;
  const yi = result.yaoList;

  // 六爻列表（由上而下）｜v5.0：加入變爻、伏神、四神角色、旺衰
  const yaoRows = yi.slice().reverse().map(l => {
    const marks = [];
    if (l.isShi) marks.push('<span class="ly-mark shi">世</span>');
    if (l.isYing) marks.push('<span class="ly-mark ying">應</span>');
    if (l.moving) marks.push('<span class="ly-mark moving">動</span>');
    if (l.kong) marks.push('<span class="ly-mark kong">空</span>');
    if (l.flags?.monthBreak) marks.push('<span class="ly-mark break">破</span>');
    if (l.flags?.darkMove) marks.push('<span class="ly-mark dark">暗動</span>');
    if (l.flags?.dayCombine || l.flags?.monthCombine) marks.push('<span class="ly-mark combine">合</span>');

    // v5.0 LY2：四神角色（僅標示非閒神者）
    const roleMark = l.role && l.role !== '閒神'
      ? `<span class="ly-mark role role-${l.role}">${l.role}</span>`
      : '';

    // v5.0 LY2：伏神
    const hiddenMark = l.hiddenLine
      ? `<span class="ly-mark hidden">伏 ${l.hiddenLine.stem}${l.hiddenLine.branch}</span>`
      : '';

    // v5.0 B1：變爻（六親以本卦宮五行計算）
    const changedCell = l.changedLine
      ? `<span class="ly-row-changed">${l.changedLine.stem}${l.changedLine.branch} ${l.changedLine.relative}</span>`
      : '<span class="ly-row-changed">—</span>';

    // v5.0 B2：旺衰
    const strengthCell = l.strength
      ? `<span class="ly-row-strength strength-${l.strength.level}">${l.strength.level}</span>`
      : '<span class="ly-row-strength">—</span>';

    return `
      <div class="ly-row ${l.moving ? 'moving' : ''}">
        <span class="ly-row-yao ${l.yang ? 'yang' : 'yin'}">${renderYaoSvg(!!l.yang, !!l.moving, { width: 56, height: 12 })}</span>
        <span class="ly-row-pos">${l.position}爻</span>
        <span class="ly-row-gz">${l.stem}${l.branch}</span>
        <span class="ly-row-el">${l.element}</span>
        <span class="ly-row-rel">${l.relative}</span>
        <span class="ly-row-beast">${l.beast}</span>
        <span class="ly-row-strength-cell">${strengthCell}</span>
        <span class="ly-row-changed-cell">${changedCell}</span>
        <span class="ly-row-marks">${roleMark}${hiddenMark}${marks.join('')}</span>
      </div>
    `;
  }).join('');

  // v5.0：變卦資訊（加入變爻作用）
  const changeRelationRows = (result.changeRelations || []).length
    ? result.changeRelations.map(r => `
      <div class="ly-change-rel effect-${r.effect}">
        <span class="ly-change-rel-type">${r.type}</span>
        <span class="ly-change-rel-text">${r.plainText}</span>
      </div>
    `).join('')
    : '';

  // v5.0：五層因果流
  const interactionRows = (result.interactions || []).length
    ? result.interactions.map(i => `
      <div class="ly-interaction effect-${i.effect}">
        <span class="ly-interaction-step">${i.step}.</span>
        <span class="ly-interaction-layer">${i.layer}</span>
        <span class="ly-interaction-text">${i.plainText}</span>
      </div>
    `).join('')
    : '<div class="placeholder">本卦無明顯生剋鏈，局勢偏向靜態。</div>';

  // 變卦資訊
  const changedBlock = result.changedHexagram ? `
    <div class="detail-row highlight">
      <span class="label">變卦</span>
      <span class="value">${result.changedHexagram.name}（${result.changedHexagram.palace}宮${result.changedHexagram.element}·${result.changedHexagram.type}）</span>
    </div>
    <div class="detail-row">
      <span class="label">動爻</span>
      <span class="value">${result.movingLines.join('、')} 爻動</span>
    </div>
    ${changeRelationRows ? `<div class="ly-change-rels">${changeRelationRows}</div>` : ''}
  ` : `
    <div class="detail-row">
      <span class="label">動爻</span>
      <span class="value">六爻皆靜 · 局勢未動</span>
    </div>
  `;

  // 白話摘要
  const summaryHTML = result.summary.map(s => `
    <div class="ly-summary-block">
      <div class="ly-summary-title">${s.title}</div>
      <div class="ly-summary-text">${s.text}</div>
    </div>
  `).join('');

  // 用神卡｜v5.0：伏神用神時額外標示
  const useGodHiddenNote = result.useGod?.isHidden
    ? `<div class="ly-usegod-hidden">伏神・藏於第 ${result.useGod.hiddenHost} 爻下　${result.useGod.emergeReason || ''}</div>`
    : '';
  const useGodHTML = result.useGod ? `
    <div class="ly-usegod">
      <div class="ly-usegod-label">用神 · ${result.scenarioConfig.relative}${result.useGod.isHidden ? '（伏神）' : ''}</div>
      <div class="ly-usegod-main">${result.useGod.stem}${result.useGod.branch}
        <span class="ly-usegod-strength strength-${result.useGod.strength.level}">${result.useGod.strength.level}</span>
      </div>
      <div class="ly-usegod-meta">${result.useGod.position}爻 · ${result.useGod.element} · ${result.useGod.beast}${result.useGod.states?.length ? ' · ' + result.useGod.states.join('、') : ''}</div>
      ${result.useGod.strength?.desc ? `<div class="ly-usegod-meta ly-usegod-desc">${result.useGod.strength.desc}</div>` : ''}
      ${useGodHiddenNote}
    </div>
  ` : '';

  const mainLines = yi.map(l => !!l.yang);
  const mainBits = mainLines.map(b => (b ? '1' : '0')).join('');
  const mainUnicode = getHexagramUnicode(mainBits);
  const mainSvg = renderHexagramSvg(mainLines, {
    movingLines: result.movingLines || [],
    width: 68,
    height: 80
  });

  let changedSymbolBlock = '';
  if (result.changedHexagram) {
    const changedLinesBool = yi.map(l => (l.moving ? !l.yang : !!l.yang));
    const changedBits = changedLinesBool.map(b => (b ? '1' : '0')).join('');
    const changedUnicode = getHexagramUnicode(changedBits);
    const changedSvg = renderHexagramSvg(changedLinesBool, { width: 68, height: 80 });
    changedSymbolBlock = `
      <span class="hexagram-pair-arrow" aria-hidden="true">→</span>
      <div class="hexagram-pair-item changed">
        ${changedSvg}
        <div class="hexagram-pair-caption">變卦 · ${result.changedHexagram.name}</div>
      </div>
    `;
  }

  resultArea.innerHTML = `
    <div class="result-card ly-card">
      <span class="result-seal-stamp" aria-hidden="true">卦成</span>
      <div class="hexagram-symbol hexagram-pair">
        <div class="hexagram-pair-item main">
          ${mainSvg}
          <div class="hexagram-pair-caption">本卦 · ${h.name}</div>
        </div>
        ${changedSymbolBlock}
      </div>
      <div class="hexagram-name">${h.name}</div>
      <div class="hexagram-meta">${h.palace}宮${h.element} · ${h.type}卦 · 世${h.shi}應${h.ying}</div>

      ${useGodHTML}

      <div class="ly-summary">
        ${summaryHTML}
      </div>

      <details class="ly-pro-details">
        <summary>展開專業納甲卦盤（六親・六獸・世應・伏神・變爻・旬空）</summary>
        <div class="ly-pro-details-content">
          <div class="ly-table ly-table-v5">
            <div class="ly-table-header">
              <span class="ly-row-yao">卦象</span>
              <span class="ly-row-pos">爻位</span>
              <span class="ly-row-gz">干支</span>
              <span class="ly-row-el">五行</span>
              <span class="ly-row-rel">六親</span>
              <span class="ly-row-beast">六獸</span>
              <span class="ly-row-strength-cell">旺衰</span>
              <span class="ly-row-changed-cell">變爻</span>
              <span class="ly-row-marks">角色・伏神・狀態</span>
            </div>
            ${yaoRows}
          </div>

          <div class="ly-causal-flow">
            <div class="ly-causal-flow-title">五層因果流（日辰 → 暗動 → 動爻 → 變爻 → 伏神）</div>
            <div class="ly-causal-flow-list">${interactionRows}</div>
          </div>

          <div class="hexagram-detail" style="margin-top:16px">
            <div class="detail-row">
              <span class="label">起卦</span>
              <span class="value">${result.yearGanZhi}年 ${result.monthGanZhi}月 ${result.dayGanZhi}日 ${result.hourGanZhi}時</span>
            </div>
            <div class="detail-row">
              <span class="label">旬空</span>
              <span class="value">${result.kong.join('、')}爻</span>
            </div>
            <div class="detail-row">
              <span class="label">月建 / 日辰</span>
              <span class="value">${result.monthGanZhi || '—'}（${result.monthBranch || '—'}）／${result.dayGanZhi || '—'}（${result.dayBranch || '—'}）${result.isLateZiHour ? '・晚子時已換日' : ''}</span>
            </div>
            ${changedBlock}
          </div>
        </div>
      </details>

      <div class="ly-lunar">
        <div class="ly-lunar-title">老黃曆 · ${result.lunar.lunarFullText} · ${result.lunar.term}</div>
        <div class="ly-lunar-row"><span class="ly-lunar-key">宜</span><span>${result.lunar.yi.join('、') || '—'}</span></div>
        <div class="ly-lunar-row"><span class="ly-lunar-key">忌</span><span>${result.lunar.ji.join('、') || '—'}</span></div>
      </div>

      <div class="ly-actions-row">
        <button type="button" class="btn-secondary" id="ly-share-btn">產生圖卡</button>
        <button type="button" class="btn-secondary" id="ly-again-btn">重新起卦</button>
      </div>

      <div class="ai-prompt-section" data-target="liuyao">
        <div class="ai-prompt-label">想針對細節繼續追問？</div>
        <div class="ai-prompt-hint">
          站內已完成排盤與基礎解讀；若想延伸細問，可一鍵匯出結構化卦盤，貼進你慣用的 ChatGPT / Gemini 續聊。
        </div>
        ${buildPreferredAiHtml('一鍵複製完整卦盤')}
        <div class="ai-other-options">
          <div class="ai-quick-links">
            <button type="button" class="btn-secondary ai-quick-link" data-ai-target="chatgpt">複製並開 ChatGPT ↗</button>
            <button type="button" class="btn-secondary ai-quick-link" data-ai-target="gemini">複製並開 Gemini ↗</button>
          </div>
          <button type="button" class="btn-secondary ai-copy-only-btn" id="ly-ai-prompt-btn">${icon('copy', 15)} 匯出卦盤到 ChatGPT / Gemini</button>
        </div>
        <details class="ai-prompt-preview" id="ly-prompt-preview">
          <summary>預覽完整卦盤文字</summary>
          <div class="ai-prompt-preview-body">
            <div class="ai-prompt-preview-meta">預覽為唯讀結構，點擊上方按鈕即可複製並貼至 ChatGPT / Gemini。</div>
            <textarea class="ai-prompt-preview-text" id="ly-prompt-preview-text" readonly rows="12"></textarea>
          </div>
        </details>
      </div>
    </div>
  `;

  // 靜默模式（改場景／時間後的即時重算）：不重播落印音效與振動，避免干擾
  if (!silent) {
    animateResultCard(resultArea.querySelector('.result-card'));
    Sound.play('stamp');
    if (navigator.vibrate) navigator.vibrate(15);
  }

  const againBtn = document.getElementById('ly-again-btn');
  if (againBtn) againBtn.addEventListener('click', handleReset);

  const shareBtn = document.getElementById('ly-share-btn');
  if (shareBtn) shareBtn.addEventListener('click', () => handleLiuYaoShare(result));

  // 六爻匯出／直開 AI 一律「即時讀取」#ly-question 最新值，
  // 不可使用 renderResult 當下的 question 閉包（使用者改完問題後會讀到舊值）
  const getLiveQuestion = () => document.getElementById('ly-question')?.value?.trim() || '';

  const aiPromptBtn = document.getElementById('ly-ai-prompt-btn');
  if (aiPromptBtn) aiPromptBtn.addEventListener('click', () => handleLiuYaoAiPrompt(result, getLiveQuestion()));

  // 「複製並開 ChatGPT / Gemini」直達按鈕（低摩擦跨 App 追問）
  document.querySelectorAll('[data-target="liuyao"] .ai-quick-link').forEach((btn) => {
    btn.addEventListener('click', () => handleLiuYaoAiQuickLink(result, getLiveQuestion(), btn.dataset.aiTarget));
  });

  // 記憶慣用 AI：同步單一主按鈕狀態（首次使用顯示雙選一，已記住則 3 鈕縮為 1 鈕）
  syncLiuYaoPreferredAi(document.querySelector('[data-target="liuyao"]'), result, getLiveQuestion);

  // 填入 Prompt 預覽內容（T6）
  fillLiuYaoPromptPreview(result, question);

  // 快取最近一次排盤結果（供改場景／問題時即時重算）
  state.lastResult = result;

  // 埋點（靜默重算不重複埋點，避免統計失真）
  if (!silent) {
    trackLiuYao(result, scenario);
  }

  // 寫入問事記錄（打通「六爻 → 紀錄儀表板」業務閉環）
  // 靜默重算時不寫入，避免同一卦重複產生紀錄
  if (record) {
    try {
      addRecord({
        mode: '周易六爻',
        method: result.method || '銅錢三錢法',
        hexagram: result.hexagram.name,
        scenario,
        auspicious: result.useGod ? result.useGod.strength.level : '靜卦',
        tiyong: result.useGod ? `${result.useGod.relative}（${result.useGod.strength.level}）` : '六爻皆靜',
        profileNickname: getCurrentProfile()?.nickname || null
      });
    } catch (e) {
      console.warn('[liuyao-ui] 寫入問事記錄失敗：', e);
    }
  }

  return true;
}

/**
 * 填入六爻 Prompt 預覽文字
 * @param {object} result 六爻排盤結果
 * @param {string} question 使用者提問
 */
function fillLiuYaoPromptPreview(result, question) {
  const ta = document.getElementById('ly-prompt-preview-text');
  if (!ta) return;
  try {
    const prompt = buildLiuYaoPrompt({
      result,
      scenario: result.scenario,
      question: question || ''
    });
    ta.value = prompt || '（完整卦盤產生失敗，請按匯出按鈕重試）';
  } catch (e) {
    console.warn('[liuyao-ui] 預覽文字產生失敗：', e);
    ta.value = '（完整卦盤產生失敗，請按匯出按鈕重試）';
  }
}

/**
 * 匯出六爻完整卦盤
 */
async function handleLiuYaoAiPrompt(result, question) {
  const text = buildLiuYaoPrompt({
    result,
    scenario: result.scenario,
    question: question || ''
  });

  if (!text) {
    toast('卦盤文字產生失敗，請稍後再試', 'error');
    return;
  }

  // 點擊即記住「純複製模式」偏好（下次回訪主按鈕直接就是複製）
  setPreferredAi('copy');

  // 統一剪貼簿降級：copyToClipboard 內含 Clipboard API → execCommand 兩段降級
  const ok = await copyToClipboard(text);
  if (ok) {
    toast('已複製完整卦盤，貼進 ChatGPT / Gemini 即可續聊', 'success');
  } else {
    console.warn('剪貼簿複製失敗，改用備援方案');
    showPromptFallback(text);
  }
}

/**
 * 同步六爻面板的「記憶慣用 AI」單一主按鈕
 *
 * 參數可省略：`preferredAiChanged` 事件會以無參數方式重綁（避免覆寫成死按鈕），
 * 此時自動退回模組快取 `state.lastResult` 與即時讀取 `#ly-question`。
 *
 * @param {HTMLElement} sectionEl `.ai-prompt-section[data-target="liuyao"]`
 * @param {object} [result] 六爻排盤結果（省略時退回 state.lastResult）
 * @param {Function} [getLiveQuestion] 即時讀取 #ly-question 的 getter
 */
function syncLiuYaoPreferredAi(sectionEl, result, getLiveQuestion) {
  if (!sectionEl) return;
  const effectiveResult = result || state.lastResult;
  const readQuestion = typeof getLiveQuestion === 'function'
    ? getLiveQuestion
    : () => document.getElementById('ly-question')?.value?.trim() || '';

  syncPreferredAiSection(sectionEl, {
    copyLabel: '一鍵複製完整卦盤',
    onPreferredAction: (pref) => {
      // 點擊當下才取最新結果：靜默重算後 state.lastResult 已是新卦
      const activeResult = effectiveResult || state.lastResult;
      const question = readQuestion();
      if (!activeResult) {
        toast('請先起卦再匯出', 'warn');
        return;
      }
      if (pref === 'copy') {
        handleLiuYaoAiPrompt(activeResult, question);
      } else {
        handleLiuYaoAiQuickLink(activeResult, question, pref);
      }
    }
  });
}

// 供 app.js 的 preferredAiChanged 監聽器跨模組呼叫
window.syncLiuYaoPreferredAi = syncLiuYaoPreferredAi;

/**
 * 「複製並開 ChatGPT / Gemini」直達（低摩擦跨 App 追問）
 *
 * 點擊一次即完成「複製卦盤 + 開啟外部 AI」：
 *  - 複製成功 → Toast 提示 + 開啟外部頁（開啟後直接貼上即可續問）
 *  - 複製失敗 → 退回可選取的 Prompt 文字（確保不掉單）
 *
 * @param {object} result 六爻排盤結果
 * @param {string} question 使用者提問
 * @param {string} target 'chatgpt' | 'gemini'
 */
async function handleLiuYaoAiQuickLink(result, question, target) {
  if (!getAiTargetUrl(target)) {
    toast('不支援的 AI 服務', 'error');
    return;
  }

  const text = buildLiuYaoPrompt({
    result,
    scenario: result.scenario,
    question: question || ''
  });

  if (!text) {
    toast('卦盤文字產生失敗，請稍後再試', 'error');
    return;
  }

  // 點擊即記住慣用 AI（下次回訪即為 1 鍵直達）
  setPreferredAi(target);

  // ChatGPT 短文字以 `?q=` 直接預填；超長自動回退首頁（仍搭配剪貼簿複製，不掉單）
  const url = buildAiLaunchUrl(target, text);

  const ok = await copyToClipboard(text);
  if (!ok) {
    console.warn('剪貼簿複製失敗，改用備援方案');
    showPromptFallback(text);
    // 仍嘗試開啟外部頁，讓使用者可手動貼上；若被瀏覽器攔截則一併提示
    const label = getAiTargetLabel(target);
    const opened = openExternalAi(url);
    if (!opened) {
      toast(`已顯示卦盤文字，請手動開啟 ${label} 貼上`, 'info');
    }
    return;
  }

  // Safari / 行動瀏覽器常攔截 window.open → 依實際結果給出對應提示
  const label = getAiTargetLabel(target);
  const opened = openExternalAi(url);
  if (opened) {
    toast(`已複製卦盤，開啟 ${label} 後直接貼上即可`, 'success');
  } else {
    toast(`已複製卦盤，若未自動跳轉請手動開啟 ${label} 貼上`, 'info');
  }
}

/**
 * 備援方案：無法使用剪貼簿時，顯示可選取的 Prompt 文字
 */
function showPromptFallback(prompt) {
  const existing = document.getElementById('ai-prompt-fallback');
  existing?.remove();

  const box = document.createElement('div');
  box.id = 'ai-prompt-fallback';
  box.className = 'ai-prompt-fallback';
  box.innerHTML = `
    <div class="ai-prompt-fallback-label">
      無法自動複製，請手動選取下方文字（Ctrl/⌘ + C）
    </div>
    <textarea class="ai-prompt-fallback-text" readonly rows="10"></textarea>
    <button class="btn-secondary ai-prompt-fallback-close" type="button">收起</button>
  `;
  const ta = box.querySelector('textarea');
  ta.value = prompt;

  document.getElementById('ly-result-area')?.appendChild(box);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, prompt.length);

  box.querySelector('.ai-prompt-fallback-close')?.addEventListener('click', () => box.remove());
  toast('已顯示完整卦盤文字，請手動複製', 'info');
}

/**
 * 六爻圖卡產生
 */
async function handleLiuYaoShare(result) {
  // Loading 鎖：避免使用者連點造成重複生成
  const shareBtn = document.getElementById('ly-share-btn');
  const shareBtnLabel = shareBtn ? shareBtn.textContent : '';
  if (shareBtn) {
    shareBtn.disabled = true;
    shareBtn.setAttribute('aria-busy', 'true');
    shareBtn.textContent = '圖卡繪製中…';
  }

  try {
    await doLiuYaoShare(result);
  } finally {
    if (shareBtn) {
      shareBtn.disabled = false;
      shareBtn.setAttribute('aria-busy', 'false');
      shareBtn.textContent = shareBtnLabel || '產生圖卡';
    }
  }
}

/**
 * 六爻圖卡繪製實作
 * @param {object} result 六爻排盤結果
 */
async function doLiuYaoShare(result) {
  const h = result.hexagram;
  const useGod = result.useGod;
  const mainLines = (result.yaoList || []).map(l => !!l.yang);
  const hexSvg = mainLines.length === 6
    ? renderHexagramSvg(mainLines, { movingLines: result.movingLines || [], width: 150, height: 176 })
    : '';

  const card = document.createElement('div');
  card.style.cssText = `
    width: 1080px; height: 1350px;
    background: #0a0908;
    border: 2px solid #2a2825;
    outline: 2px solid rgba(201,168,76,0.28);
    outline-offset: -32px;
    display: flex; flex-direction: column;
    align-items: center; justify-content: center;
    padding: 88px;
    font-family: 'LXGW WenKai TC', 'Noto Serif TC', 'Songti SC', serif;
    position: fixed; left: 0; top: 0; z-index: -1;
    box-sizing: border-box; pointer-events: none;
  `;
  card.innerHTML = `
    <div style="position:absolute;top:64px;right:64px;width:54px;height:54px;border:2.5px solid #b83b3b;color:#b83b3b;display:flex;align-items:center;justify-content:center;font-size:22px;font-family:'Noto Serif TC',serif;border-radius:4px;letter-spacing:2px;">玄機</div>
    <div style="font-size:32px;color:#c9a84c80;letter-spacing:8px;margin-bottom:24px">周易六爻</div>
    ${hexSvg ? `<div style="margin-bottom:24px">${hexSvg}</div>` : ''}
    <div style="font-size:104px;font-weight:bold;color:#c9a84c;margin-bottom:12px;letter-spacing:0.08em">${h.name}</div>
    <div style="font-size:34px;color:#9c968c;margin-bottom:36px">${h.palace}宮${h.element} · ${h.type}卦 · 世${h.shi}應${h.ying}</div>
    <div style="width:560px;height:1.5px;background:#2a2825;margin-bottom:36px"></div>
    <div style="font-size:40px;color:#f0ede6;line-height:1.9;text-align:center;max-width:880px;margin-bottom:28px">
      ${useGod ? `用神 ${useGod.relative}（${useGod.stem}${useGod.branch}）${useGod.strength.level}` : '六爻皆靜'}
    </div>
    <div style="font-size:30px;color:#9c968c;line-height:1.9;text-align:center;max-width:860px;margin-bottom:48px">
      ${result.summary[result.summary.length - 1]?.text || ''}
    </div>
    <div style="font-size:26px;color:#c9a84c80;letter-spacing:6px">玄機決策所 · 周易六爻</div>
    <div style="font-size:22px;color:#736d64;margin-top:10px">${getDisplayHost()}</div>
  `;
  document.body.appendChild(card);

  try {
    const { domToPng } = await import('modern-screenshot');
    const dataUrl = await domToPng(card, {
      backgroundColor: '#0a0908',
      scale: 2,
      width: 1080,
      height: 1350
    });
    const filename = `${h.name}六爻_${Date.now()}.png`;
    showShareCardModal(dataUrl, filename);
    toast('圖卡已生成，手機可長按儲存或轉發限動', 'success');
  } catch (err) {
    console.error('六爻圖卡生成失敗:', err);
    toast('圖卡生成失敗，請稍後再試', 'error');
  } finally {
    card.remove();
  }
}

/**
 * 埋點（與 app.js 的 track 共用 localStorage key）
 */
function trackLiuYao(result, scenario) {
  try {
    const data = JSON.parse(localStorage.getItem('suanming_events') || '[]');
    data.push({
      event: 'divination',
      properties: {
        engine: 'liuyao',
        method: result.method,
        hexagram: result.hexagram.name,
        scenario
      },
      ts: Date.now(),
      date: new Date().toISOString().slice(0, 10)
    });
    if (data.length > 1000) data.splice(0, data.length - 1000);
    localStorage.setItem('suanming_events', JSON.stringify(data));
  } catch {
    // 埋點失敗不影響主流程
  }
}

export { state as liuyaoState };
