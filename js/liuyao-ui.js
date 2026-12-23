/**
 * 周易六爻 UI 模組 v1.0
 *
 * 負責：銅錢互動起卦、進度指示、六爻列表、排盤結果渲染
 */

import { castLiuYao, castCoin, rollCoins, castByThreeNumbers, castByTime, castByManualValues, rollThreeNumbers } from './liuyao.js';
import { buildLiuYaoPrompt } from './prompt.js';
import { renderYaoSvg, renderHexagramSvg, getHexagramUnicode } from './hexagram-svg.js';
import { icon } from './icons.js';
import { toast, copyToClipboard } from './ui.js';
import { renderAndShowStoryCard, escapeCardHtml } from './share-card.js';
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
import { addRecord, getCurrentProfile, addReflection, getUserBirthData } from './storage.js';
import { trackEvent } from './analytics.js';
import * as Sound from './sound.js';
import { animateCoinToss, animateYaoSequence, animateResultCard } from './animations.js';
import {
  SCENARIO_MATRIX,
  CAST_TARGETS,
  recommendScenario,
  getScenario,
  listItems,
  getCastTarget,
  resolveUseGod,
  buildBeastReadings,
  getDisclaimer
} from './liuyao-scenarios.js';

// ===== 狀態 =====
const state = {
  lines: [],        // 6 爻（索引 0 = 初爻），true = 陽
  coinRecords: [],  // 每爻三枚銅錢紀錄
  tossing: false,
  autoRunning: false,  // 一鍵連搖六次進行中
  lastResult: null,   // 最近一次排盤結果（供改場景／問題時即時重算用）
  // v5.2 V52-1：4 合 1 起卦
  castMethod: 'coin',        // 'coin' | 'threeNumbers' | 'time' | 'manual'
  threeNumbers: null,        // [n1, n2, n3]
  manualValues: null,        // 六爻真銅錢值
  // v5.2 V52-2：場景矩陣
  scenarioItemId: '',        // 細項 id
  castTargetId: 'self',      // 代占對象
  pendingRecommendation: null, // 問句智慧推薦（待套用）
  // v5.3 V53-1：雙視圖與因果流篩選
  chartView: 'traditional',  // 'traditional' | 'simple'
  interactionFilter: 'all',  // 'all' | 'day' | 'dark' | 'moving' | 'changed' | 'hidden'
  // v5.3：問題輸入防抖 timer handle（供 renderResult 取消，避免舊值覆蓋新值）
  questionDebounceTimer: null,
  // IB2：三步導引模式狀態
  guideMode: 'guide',
  guideStep: 1,
  subStep: 'topic'   // SF1/SF2：'topic' (1a) | 'question' (1b)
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

  // ===== v5.2：4 合 1 起卦分頁 + 場景矩陣（細項／代占／智慧推薦）=====
  bindCastMethodTabs();
  bindScenarioMatrix();
  initLiuYaoGuide();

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

// ==========================================================================
// IB2：三步單屏焦點引導（Stepper）＋熟手完整表單切換
// ==========================================================================

const LY_MODE_STORAGE_KEY = 'suanming_ly_mode';

const GUIDE_STAGE_SELECTORS = [
  '.ly-ask-block',
  '#ly-ritual-banner',
  '.ly-progress',
  '#ly-coins',
  '#ly-coins-status',
  '.ly-actions',
  '#ly-lines',
  '.ly-reset-row',
  '#ly-alt-methods',
  '#ly-time-details'
];

function readLiuYaoMode() {
  try {
    const stored = localStorage.getItem(LY_MODE_STORAGE_KEY);
    return stored === 'full' ? 'full' : 'guide';
  } catch {
    return 'guide';
  }
}

function saveLiuYaoMode(mode) {
  try {
    localStorage.setItem(LY_MODE_STORAGE_KEY, mode === 'full' ? 'full' : 'guide');
  } catch {
    // 私密模式下無法寫入 localStorage：仍以本次工作階段狀態為準
  }
}

function renderTopicGrid() {
  const grid = document.getElementById('ly-topic-grid');
  if (!grid || !grid.children.length) {
    const gridEl = document.getElementById('ly-topic-grid');
    if (!gridEl) return;
    gridEl.innerHTML = SCENARIO_MATRIX.map(group => `
      <button type="button" class="ly-topic-card" data-topic-id="${group.id}" aria-label="${group.label}">
        <span class="ly-topic-icon" aria-hidden="true">${iconForTopic(group.icon)}</span>
        <span class="ly-topic-label">${group.label}</span>
        <span class="ly-topic-hint">${group.hint.split('、').slice(0, 2).join('、')}</span>
      </button>`).join('');
  }
}

function iconForTopic(name) {
  const icons = { briefcase: '◈', heart: '♥', coins: '◉', book: '✎', home: '⌂', health: '✚', fertility: '✿', lawsuit: '⚖', dream: '☾', compass: '◇' };
  return icons[name] || '✦';
}

const TOPIC_EXAMPLES = {
  career: ['這份 offer 該接嗎？', '近期適合換工作嗎？'],
  love: ['他對我的真實心意？', '我們還有機會復合嗎？'],
  consumption: ['這筆投資值得投入嗎？', '這筆開銷該不該花？'],
  study: ['這次考試會順利上榜嗎？', '進修或留學方向合適嗎？'],
  fengshui: ['這間房子適合搬進去嗎？', '近期動工裝修會順利嗎？'],
  health: ['近期身體與壓力該注意什麼？', '這個調養方向合適嗎？'],
  fertility: ['近期備孕／求子契機如何？', '毛孩或家中小生命狀態如何？'],
  lawsuit: ['這場糾紛有機會和解嗎？', '目前訴訟情勢對我有利嗎？'],
  dream: ['昨晚的夢在提醒我什麼？', '心中懸著的疑問該怎麼看？'],
  general: ['近期卡關怎麼解？', '這趟出行或計畫會順利嗎？']
};

const QUESTION_PLACEHOLDERS = [
  '直接輸入任何想問的事（例：這週適合提離職嗎？）',
  '例：這份 offer 該接嗎？',
  '例：他對我的真實心意？',
  '例：這筆花費值得買嗎？',
  '例：近期卡關怎麼解？'
];

function renderTopicExamples(scenarioId) {
  const box = document.getElementById('ly-topic-examples');
  if (!box) return;
  const list = TOPIC_EXAMPLES[scenarioId] || TOPIC_EXAMPLES.general;
  box.innerHTML = `<span class="ly-examples-label">試問：</span>${list
    .map(q => `<button type="button" class="ly-example-link" data-question="${q}">${q}</button>`)
    .join('<span class="ly-examples-sep" aria-hidden="true">·</span>')}`;
}

function setSubStep(step) {
  state.subStep = step === 'question' ? 'question' : 'topic';
  const isGuide = state.guideMode === 'guide';
  const isQuestion = state.subStep === 'question';
  const setHidden = (id, hidden) => {
    const el = document.getElementById(id);
    if (el) el.hidden = hidden;
  };
  setHidden('ly-topic-stage', !isGuide || isQuestion);
  // 方案 C：導引模式隱藏舊 4 顆全域膠囊與標題，消滅 1a 視覺雜訊
  setHidden('ly-topic-chips-caption', true);
  setHidden('ly-question-stage', !isGuide || !isQuestion);
  // PA5：進入 1b 幕已顯示完整提問卡，隱藏首屏副說明避免重複
  setHidden('ly-question-sub', isQuestion);
  // 導引模式已有自由輸入智慧分類＋主題膠囊，不重複顯示場景下拉
  setHidden('ly-scenario-group', isGuide);
  // #ly-question-group 在 1a、1b、完整表單一律保留，隨時可直接打字
  setHidden('ly-question-group', false);
  const chips = document.querySelector('[data-target="liuyao"].quick-question-chips');
  if (chips) chips.hidden = isGuide;
  renderTopicExamples(document.getElementById('ly-scenario')?.value || 'general');
  setHidden('ly-topic-examples', !isGuide || !isQuestion);
  // #ly-step-next 在 1a 與 1b 都可見（直接搖卦 / 開始搖卦），完整表單隱藏
  setHidden('ly-step-next', !isGuide);
  setHidden('ly-advanced-details', isGuide && !isQuestion);
  updateGenderHintVisibility();
}

function proceedFromQuestionStep() {
  const questionEl = document.getElementById('ly-question');
  const scenarioEl = document.getElementById('ly-scenario');
  const genderEl = document.getElementById('ly-gender');
  const question = questionEl?.value?.trim() || '';

  // 1a 自由輸入直達搖卦：依問句自動判斷場景，未命中則歸為「一般雜問」
  if (state.subStep === 'topic' && question && scenarioEl) {
    const rec = recommendScenario(question);
    const nextScenario = rec ? rec.scenarioId : 'general';
    if (scenarioEl.value !== nextScenario) {
      scenarioEl.value = nextScenario;
      scenarioEl.dispatchEvent(new window.Event('change', { bubbles: true }));
    }
    if (rec?.itemId) {
      const itemEl = document.getElementById('ly-scenario-item');
      if (itemEl) {
        itemEl.value = rec.itemId;
        state.scenarioItemId = rec.itemId;
      }
    }
    const rowEl = document.getElementById('ly-recommend-row');
    if (rowEl) rowEl.hidden = true;
    // 感情題且尚未指定性別時，切到 1b 補點性別一次即可
    if (nextScenario === 'love' && genderEl && !genderEl.value) {
      setSubStep('question');
      syncQuestionStage();
      toast('已辨識為感情問題，可點選性別讓用神更準（或再按開始搖卦）', 'info');
      return;
    }
  }

  syncQuestionStage();
  if (!question) {
    toast('未填問題，將以所選場景為準', 'info');
  }
  gotoLiuYaoStep(2, { scroll: true });
}

function syncQuestionStage() {
  const group = getScenario(document.getElementById('ly-scenario')?.value || '');
  const capsule = document.getElementById('ly-topic-capsule');
  const ctxTopic = document.getElementById('ly-cast-context-topic');
  const ctxQuestion = document.getElementById('ly-cast-context-question');
  const label = group?.label || '一般雜問';
  if (capsule) capsule.textContent = label;
  if (ctxTopic) ctxTopic.textContent = label;
  const question = document.getElementById('ly-question')?.value?.trim();
  if (ctxQuestion) ctxQuestion.textContent = question || '尚未輸入問題（以所選場景為準）';
}

function gotoLiuYaoStep(step, options = {}) {
  const target = Math.min(3, Math.max(1, Number(step) || 1));
  state.guideStep = target;
  const intro = document.querySelector('[data-panel="liuyao"] .ly-intro');
  if (intro) intro.hidden = state.guideMode === 'guide' && target !== 1;
  if (state.guideMode !== 'guide') return;
  if (target === 1) setSubStep(state.subStep);
  syncQuestionStage();

  document.querySelectorAll('#ly-stepper .ly-step-pill').forEach(pill => {
    const active = Number(pill.dataset.step) === target;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-selected', String(active));
  });

  const resultArea = document.getElementById('ly-result-area');
  document.querySelectorAll('[data-guide-stage="1"], [data-guide-stage="2"]').forEach(el => {
    const stage = Number(el.dataset.guideStage);
    let visible = false;
    if (stage === 1) visible = target === 1;
    if (stage === 2) visible = target === 2;
    if (el.id === 'ly-alt-methods') visible = false; // 進階起卦法只在完整表單出現
    if (el.id === 'ly-time-details') visible = false;
    el.hidden = !visible;
  });
  const resultSection = resultArea?.closest('.input-section');
  if (resultSection) resultSection.hidden = target !== 3;
  if (resultArea) resultArea.hidden = target !== 3;

  if (options.scroll) {
    const targetEl = target === 1
      ? document.querySelector('.ly-ask-block')
      : target === 2
        ? document.getElementById('ly-coins')
        : resultArea;
    targetEl?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }
}

function applyLiuYaoMode(mode, options = {}) {
  state.guideMode = mode === 'full' ? 'full' : 'guide';
  const full = state.guideMode === 'full';

  document.querySelectorAll(GUIDE_STAGE_SELECTORS.join(', ')).forEach(el => {
    if (!el) return;
    if (el.id === 'ly-alt-methods' || el.id === 'ly-time-details') {
      // 完整表單由既有 switchCastMethod / details 狀態控制顯示
      el.hidden = false;
    } else {
      el.hidden = false;
    }
  });
  const resultArea = document.getElementById('ly-result-area');
  if (resultArea) resultArea.hidden = false;
  const resultSection = resultArea?.closest('.input-section');
  if (resultSection) resultSection.hidden = false;

  const toggleBtn = document.getElementById('ly-mode-toggle');
  if (toggleBtn) {
    toggleBtn.textContent = full ? '切換導引模式' : '切換完整表單';
    toggleBtn.setAttribute('aria-pressed', String(full));
  }
  const stepper = document.getElementById('ly-stepper');
  if (stepper) stepper.hidden = full;
  const intro = document.querySelector('[data-panel="liuyao"] .ly-intro');
  if (intro) intro.hidden = !full && (state.guideStep || 1) !== 1;
  document.querySelectorAll('[data-guide-stage="1"], [data-guide-stage="2"]').forEach(el => {
    if (full && el.id === 'ly-topic-stage') el.hidden = true;
    if (full && el.id === 'ly-question-stage') el.hidden = true;
  });
  setSubStep(state.subStep);
  syncQuestionStage();
  const adv = document.getElementById('ly-advanced-details');
  if (adv) adv.open = full;

  if (!full) gotoLiuYaoStep(state.guideStep || 1);
  if (options.save !== false) saveLiuYaoMode(state.guideMode);
}

function initLiuYaoGuide() {
  if (!document.getElementById('ly-stepper')) return;
  renderTopicGrid();
  const mode = readLiuYaoMode();
  applyLiuYaoMode(mode, { save: false });

  // SF1 1a：點主題卡 → 同步下拉 → 進入 1b
  document.getElementById('ly-topic-grid')?.addEventListener('click', (e) => {
    const card = e.target.closest('.ly-topic-card');
    if (!card) return;
    const scenarioEl = document.getElementById('ly-scenario');
    if (scenarioEl) {
      scenarioEl.value = card.dataset.topicId;
      scenarioEl.dispatchEvent(new window.Event('change', { bubbles: true }));
    }
    setSubStep('question');
    syncQuestionStage();
    document.getElementById('ly-question')?.focus?.();
  });
  document.getElementById('ly-change-topic')?.addEventListener('click', () => setSubStep('topic'));
  document.getElementById('ly-edit-question')?.addEventListener('click', () => {
    gotoLiuYaoStep(1, { scroll: true });
    setSubStep('question');
  });

  // SF2：感情性別快捷二選一
  document.getElementById('ly-gender-quick')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-gender]');
    if (!chip) return;
    const genderEl = document.getElementById('ly-gender');
    if (genderEl) {
      genderEl.value = chip.dataset.gender;
      genderEl.dispatchEvent(new window.Event('change', { bubbles: true }));
    }
    document.querySelectorAll('#ly-gender-quick .quick-chip').forEach(c => c.classList.toggle('active', c === chip));
  });

  // 方案 C：1b 主題專屬參考問法點擊直接帶入並前往搖卦
  document.getElementById('ly-topic-examples')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.ly-example-link');
    if (!btn) return;
    const questionEl = document.getElementById('ly-question');
    if (questionEl && btn.dataset.question) {
      questionEl.value = btn.dataset.question;
      questionEl.dispatchEvent(new window.Event('input', { bubbles: true }));
    }
    proceedFromQuestionStep();
  });

  // 方案 C：1a 自由輸入框範例輪播（僅空值且未聚焦時每 3 秒輪替，尊重 reduced-motion）
  const qInput = document.getElementById('ly-question');
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (qInput && !reduceMotion && !qInput.dataset.placeholderTimer) {
    let phIndex = 0;
    qInput.dataset.placeholderTimer = '1';
    setInterval(() => {
      if (state.guideMode !== 'guide' || state.guideStep !== 1) return;
      if (qInput.value.trim() || document.activeElement === qInput) return;
      phIndex = (phIndex + 1) % QUESTION_PLACEHOLDERS.length;
      qInput.setAttribute('placeholder', QUESTION_PLACEHOLDERS[phIndex]);
    }, 3000);
  }

  // SF2：Enter 直進 Step 2（含 1a 自由輸入智慧套場景）
  document.getElementById('ly-question')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && state.guideMode === 'guide') {
      e.preventDefault();
      proceedFromQuestionStep();
    }
  });

  document.querySelectorAll('#ly-stepper .ly-step-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      if (pill.dataset.step === '1') setSubStep('topic');
      gotoLiuYaoStep(pill.dataset.step, { scroll: true });
    });
  });

  const modeBtn = document.getElementById('ly-mode-toggle');
  modeBtn?.addEventListener('click', () => {
    const next = state.guideMode === 'full' ? 'guide' : 'full';
    applyLiuYaoMode(next);
    toast(next === 'full' ? '已切換完整表單' : '已切換三步導引', 'info');
  });

  document.querySelectorAll('[data-target="liuyao"] .quick-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const scenarioEl = document.getElementById('ly-scenario');
      if (scenarioEl && chip.dataset.scenario) {
        scenarioEl.value = chip.dataset.scenario;
        scenarioEl.dispatchEvent(new window.Event('change', { bubbles: true }));
      }
      const questionEl = document.getElementById('ly-question');
      if (questionEl && chip.dataset.question) {
        questionEl.value = chip.dataset.question;
        questionEl.dispatchEvent(new window.Event('input', { bubbles: true }));
      }
      syncQuestionStage();
      setSubStep('question');
      if (state.guideMode === 'guide') gotoLiuYaoStep(2, { scroll: true });
    });
  });

  document.getElementById('ly-step-next')?.addEventListener('click', proceedFromQuestionStep);

  // PA5：依輸入有無即時切換主 CTA 文案（空值「直接搖卦 →」／有字「帶著問題搖卦 →」）
  const questionInput = document.getElementById('ly-question');
  const syncStepNextLabel = () => {
    const btn = document.getElementById('ly-step-next');
    if (!btn) return;
    btn.textContent = questionInput?.value?.trim() ? '帶著問題搖卦 →' : '直接搖卦 →';
  };
  questionInput?.addEventListener('input', syncStepNextLabel);
  syncStepNextLabel();

  window.addEventListener('ly:goto-step', (e) => {
    const step = Number(e.detail?.step);
    if (Number.isInteger(step)) gotoLiuYaoStep(step);
  });

  // PA3：匯出後「再問下一件事」→ 重置回 1a、清空問題、捲回並聚焦輸入框
  window.addEventListener('ly:next-cast', () => {
    handleReset();
    const q = document.getElementById('ly-question');
    if (q) {
      q.value = '';
      // 同步清除舊推薦列並更新動態 CTA 文案
      q.dispatchEvent(new Event('input', { bubbles: true }));
    }
    setSubStep('topic');
    gotoLiuYaoStep(1, { scroll: true });
    document.querySelector('.ly-ask-block')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    q?.focus?.({ preventScroll: true });
    document.querySelector('.ai-prompt-section[data-target="liuyao"] .ai-next-cast-banner')?.remove();
  });

  bindLiuYaoEmptyActions();
}

function bindLiuYaoEmptyActions() {
  const resultArea = document.getElementById('ly-result-area');
  if (!resultArea || resultArea.dataset.emptyDelegated === '1') return;
  resultArea.dataset.emptyDelegated = '1';
  resultArea.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-empty-action]');
    if (!btn) return;
    if (btn.dataset.emptyAction === 'liuyao-auto') {
      if (state.guideMode === 'guide') gotoLiuYaoStep(2, { scroll: true });
      handleAutoToss();
    } else if (btn.dataset.emptyAction === 'liuyao-time') {
      switchCastMethod('time');
      document.getElementById('ly-time-cast')?.click();
    }
  });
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

  // 問題改變（防抖 250ms）→ 通用情境即時重算用神／極性／四神角色，避免停留在舊的「閒神6爻」
  if (questionEl) {
    let debounceTimer = null;
    questionEl.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      // 同步掛到 state，讓 renderResult / 匯出可主動取消（避免舊問題覆蓋新內容）
      debounceTimer = setTimeout(() => {
        state.questionDebounceTimer = null;
        if (state.lines.length !== 6) return;
        if (!state.lastResult) return;
        const curScenario = scenarioEl?.value || state.lastResult.scenario || 'general';
        if (curScenario === 'general') {
          renderResult({ silent: true, record: false });
          return;
        }
        const question = questionEl.value?.trim() || '';
        fillLiuYaoPromptPreview(state.lastResult, question);
      }, 250);
      state.questionDebounceTimer = debounceTimer;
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
  const isLove = scenario === 'love' || scenario === 'love_female' || scenario === 'love_male';
  const isGuide = state.guideMode === 'guide';
  if (group) group.style.display = isLove && !isGuide ? '' : 'none';
  const quick = document.getElementById('ly-gender-quick');
  if (quick) quick.hidden = !isLove || !isGuide || state.subStep !== 'question';
  renderTopicExamples(scenario);
}

// ==========================================================================
// v5.2 V52-2：10 大主題矩陣 × 細項 × 代占對象 × 智慧推薦
// ==========================================================================

/**
 * 依目前主題更新「細項」下拉選單與場景說明
 */
function refreshScenarioItems() {
  const scenarioEl = document.getElementById('ly-scenario');
  const itemEl = document.getElementById('ly-scenario-item');
  const itemGroup = document.getElementById('ly-item-group');
  const hintEl = document.getElementById('ly-scenario-hint');

  const scenarioId = scenarioEl?.value || 'general';
  const group = getScenario(scenarioId);
  if (!group) return;

  // 場景說明
  if (hintEl) {
    hintEl.textContent = group.hint;
  }

  if (!itemEl) return;

  // 清空並重建細項
  itemEl.innerHTML = '<option value="">整個主題一起問</option>';
  const items = listItems(scenarioId);
  items.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = item.label;
    itemEl.appendChild(opt);
  });

  // 保留仍有效的選取值
  const stillValid = items.some(i => i.id === state.scenarioItemId);
  itemEl.value = stillValid ? state.scenarioItemId : '';
  state.scenarioItemId = itemEl.value;

  // 細項區塊僅在有細項時顯示
  if (itemGroup) {
    itemGroup.hidden = items.length === 0;
  }
}

/**
 * 依目前代占對象更新說明文字
 */
function refreshCastTargetHint() {
  const hintEl = document.getElementById('ly-cast-target-hint');
  const summaryEl = document.getElementById('ly-proxy-summary');
  const targetEl = document.getElementById('ly-cast-target');
  const target = getCastTarget(targetEl?.value || state.castTargetId || 'self');
  if (hintEl && target) {
    hintEl.textContent = target.perspective;
  }
  if (summaryEl && target) {
    summaryEl.textContent = target.id === 'self'
      ? '占卜對象：為自己占（幫親友代占點此切換）'
      : `占卜對象：${target.label}（已切換代占）`;
  }
}

/**
 * v5.2：問句關鍵字智慧推薦（輸入問句時即時分析，一鍵套用）
 */
function refreshScenarioRecommendation() {
  const questionEl = document.getElementById('ly-question');
  const rowEl = document.getElementById('ly-recommend-row');
  const textEl = document.getElementById('ly-recommend-text');
  const applyBtn = document.getElementById('ly-recommend-apply');

  const question = questionEl?.value?.trim() || '';
  if (!question || !rowEl || !textEl) {
    if (rowEl) rowEl.hidden = true;
    state.pendingRecommendation = null;
    return;
  }

  const rec = recommendScenario(question);
  const curScenarioEl = document.getElementById('ly-scenario');
  const curItemEl = document.getElementById('ly-scenario-item');
  const alreadySelected = rec && curScenarioEl?.value === rec.scenarioId && (curItemEl?.value || '') === (rec.itemId || '');
  if (!rec || alreadySelected) {
    rowEl.hidden = true;
    state.pendingRecommendation = null;
    return;
  }

  state.pendingRecommendation = rec;
  textEl.textContent = `偵測到「${rec.matched.join('、')}」，建議切換至【${rec.groupLabel}・${rec.label}】以精準取用神`;
  rowEl.hidden = false;

  if (applyBtn && !applyBtn.dataset.bound) {
    applyBtn.dataset.bound = '1';
    applyBtn.addEventListener('click', () => {
      const pending = state.pendingRecommendation;
      if (!pending) return;

      const scenarioEl = document.getElementById('ly-scenario');
      const itemEl = document.getElementById('ly-scenario-item');

      if (scenarioEl) {
        scenarioEl.value = pending.scenarioId;
        scenarioEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (itemEl) {
        itemEl.value = pending.itemId || '';
        state.scenarioItemId = itemEl.value;
        itemEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
      rowEl.hidden = true;
      state.pendingRecommendation = null;
      toast(`已切換至「${pending.groupLabel}・${pending.label}」`, 'success');
    });
  }
}

/**
 * 綁定場景矩陣的互動（細項、代占對象、智慧推薦）
 */
function bindScenarioMatrix() {
  const scenarioEl = document.getElementById('ly-scenario');
  const itemEl = document.getElementById('ly-scenario-item');
  const targetEl = document.getElementById('ly-cast-target');
  const questionEl = document.getElementById('ly-question');

  // 初次建立細項
  refreshScenarioItems();
  refreshCastTargetHint();

  if (scenarioEl) {
    scenarioEl.addEventListener('change', () => {
      state.scenarioItemId = '';
      refreshScenarioItems();
    });
  }

  if (itemEl) {
    itemEl.addEventListener('change', () => {
      state.scenarioItemId = itemEl.value;
    });
  }

  if (targetEl) {
    targetEl.addEventListener('change', () => {
      state.castTargetId = targetEl.value || 'self';
      refreshCastTargetHint();
    });
  }

  if (questionEl) {
    let recTimer = null;
    questionEl.addEventListener('input', () => {
      clearTimeout(recTimer);
      recTimer = setTimeout(() => refreshScenarioRecommendation(), 320);
    });
  }
}

// ==========================================================================
// v5.2 V52-1：4 合 1 起卦（分頁切換 + 三數／時間／手動輸入）
// ==========================================================================

/**
 * 切換起卦分頁
 * @param {string} method 'coin' | 'threeNumbers' | 'time' | 'manual'
 */
function switchCastMethod(method) {
  state.castMethod = method;

  // 分頁按鈕狀態
  document.querySelectorAll('.ly-cast-tab').forEach(tab => {
    const isActive = tab.dataset.castMethod === method;
    tab.classList.toggle('is-active', isActive);
    tab.setAttribute('aria-selected', String(isActive));
  });

  // 分頁內容顯示（銅錢分頁無獨立 panel，故只處理其餘三個）
  const panels = {
    threeNumbers: 'ly-cast-panel-three',
    time: 'ly-cast-panel-time',
    manual: 'ly-cast-panel-manual'
  };
  Object.entries(panels).forEach(([key, id]) => {
    const el = document.getElementById(id);
    if (el) el.hidden = key !== method;
  });

  // 銅錢區：僅在銅錢分頁顯示
  const coinsEl = document.getElementById('ly-coins');
  const tossBtn = document.getElementById('ly-toss-btn');
  const autoBtn = document.getElementById('ly-auto-btn');
  const isCoin = method === 'coin';
  if (coinsEl) coinsEl.style.display = isCoin ? '' : 'none';
  if (tossBtn) tossBtn.style.display = isCoin ? '' : 'none';
  if (autoBtn) autoBtn.style.display = isCoin ? '' : 'none';

  // 進度指示與已搖出六爻：非銅錢分頁不顯示（避免干擾其他起卦方式）
  const progressEl = document.querySelector('.ly-progress');
  const linesEl = document.getElementById('ly-lines');
  const resetRow = document.querySelector('.ly-reset-row');
  if (progressEl) progressEl.style.display = isCoin ? '' : 'none';
  if (linesEl) linesEl.style.display = isCoin ? '' : 'none';
  if (resetRow) resetRow.style.display = isCoin ? '' : 'none';

  // 方案 A：更新頂部儀式橫幅狀態（銅錢模式極簡一行；替代模式才顯示提示＋返回鈕）
  const badgeEl = document.querySelector('#ly-ritual-banner .ly-ritual-badge');
  const captionEl = document.getElementById('ly-ritual-caption');
  const subEl = document.getElementById('ly-ritual-sub');
  const backBtn = document.getElementById('ly-back-coin-btn');
  const methodMeta = {
    coin: { badge: '正統古法 · 算命師首選', caption: '默念一事，三錢六擲成卦', sub: '' },
    threeNumbers: { badge: '快捷替代 · 三數起卦', caption: '直覺報三數，3 秒成卦', sub: '無銅錢時可用直覺報三個數 3 秒成卦；完整感應仍推薦古法銅錢搖卦。' },
    time: { badge: '快捷替代 · 時間起卦', caption: '依當下時辰瞬間成卦', sub: '依當下問事時辰瞬間成卦；完整感應仍推薦古法銅錢搖卦。' },
    manual: { badge: '實體銅錢 · 手動錄入', caption: '錄入線下六爻結果', sub: '依你線下剛擲出的六次真實銅錢正反面，還原完整專業納甲盤。' }
  }[method] || { badge: '正統古法 · 算命師首選', caption: '默念一事，三錢六擲成卦', sub: '' };
  if (badgeEl) badgeEl.textContent = methodMeta.badge;
  if (captionEl) captionEl.textContent = methodMeta.caption;
  if (subEl) {
    subEl.textContent = methodMeta.sub;
    subEl.hidden = !methodMeta.sub;
  }
  if (backBtn) backBtn.classList.toggle('hidden', isCoin);

  // 切回非時間法時清除時間起卦暫存，確保銅錢／三數改用主時間欄
  if (method !== 'time') state.castTime = null;

  // 非銅錢切換後平滑捲到展開面板，讓用戶一眼看到輸入區
  if (!isCoin) {
    const activePanel = document.getElementById(panels[method]);
    activePanel?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }

  // v5.1 V52-1：切至「時間起卦」分頁時，確保四個欄位已有預設當下時間（零阻礙一鍵起卦）
  if (method === 'time') {
    const timePanel = document.getElementById('ly-cast-panel-time');
    const hasAll = ['ly-t-year', 'ly-t-month', 'ly-t-day', 'ly-t-hour']
      .every(id => document.getElementById(id)?.value);
    if (!hasAll) {
      fillCurrentTime(true);
    }
  }
}

/**
 * 建立手動真銅錢輸入列（6 爻）
 */
function buildManualCoinRows() {
  const container = document.getElementById('ly-manual-rows');
  if (!container) return;
  if (container.dataset.built === '1') return;
  container.dataset.built = '1';

  const POSITION_NAMES_LOCAL = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];
  container.innerHTML = POSITION_NAMES_LOCAL.map((name, i) => `
    <div class="ly-manual-row">
      <span class="ly-manual-pos">${name}</span>
      <div class="ly-manual-options" role="radiogroup" aria-label="${name}的銅錢結果">
        ${[
          { v: 6, label: '老陰 ×', cls: 'yin-moving' },
          { v: 7, label: '少陽 —', cls: 'yang-static' },
          { v: 8, label: '少陰 --', cls: 'yin-static' },
          { v: 9, label: '老陽 ○', cls: 'yang-moving' }
        ].map(o => `
          <label class="ly-manual-opt ${o.cls}">
            <input type="radio" name="ly-manual-${i + 1}" value="${o.v}" ${o.v === 8 ? 'checked' : ''}>
            <span>${o.label}</span>
          </label>
        `).join('')}
      </div>
    </div>
  `).join('');
}

/**
 * 讀取手動真銅錢輸入值
 * @returns {number[]|null}
 */
function readManualValues() {
  const values = [];
  for (let i = 1; i <= 6; i += 1) {
    const checked = document.querySelector(`input[name="ly-manual-${i}"]:checked`);
    if (!checked) return null;
    values.push(parseInt(checked.value, 10));
  }
  return values;
}

/**
 * 依起卦法直接產出卦象（三數／時間／手動），並渲染結果
 * @param {string} method
 */
function castBySelectedMethod(method) {
  const resultArea = document.getElementById('ly-result-area');
  if (!resultArea) return;

  const time = getCastTime();
  if (!time) {
    toast('請先確認起卦時間', 'warn');
    return;
  }

  if (method === 'threeNumbers') {
    const n1El = document.getElementById('ly-n1');
    const n2El = document.getElementById('ly-n2');
    const n3El = document.getElementById('ly-n3');
    const n1 = parseInt(n1El?.value, 10);
    const n2 = parseInt(n2El?.value, 10);
    const n3 = parseInt(n3El?.value, 10);
    if (![n1, n2, n3].every(n => Number.isInteger(n) && n >= 1 && n <= 999)) {
      toast('請輸入 1–999 之間的三個數字（或點「隨機取三數」）', 'warn');
      if (!Number.isInteger(n1) || n1 < 1 || n1 > 999) n1El?.focus?.();
      else if (!Number.isInteger(n2) || n2 < 1 || n2 > 999) n2El?.focus?.();
      else n3El?.focus?.();
      return;
    }
    state.threeNumbers = [n1, n2, n3];
    state.lines = [];
    state.coinRecords = [];
    state.lastResult = null;
    if (renderResult({ record: true })) {
      if (state.guideMode === 'guide') gotoLiuYaoStep(3, { scroll: true });
      else resultArea.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
    return;
  }

  if (method === 'time') {
    const year = parseInt(document.getElementById('ly-t-year')?.value, 10);
    const month = parseInt(document.getElementById('ly-t-month')?.value, 10);
    const day = parseInt(document.getElementById('ly-t-day')?.value, 10);
    const hour = parseInt(document.getElementById('ly-t-hour')?.value, 10);
    if (![year, month, day, hour].every(n => Number.isInteger(n))) {
      toast('請完整填入年、月、日、時', 'warn');
      return;
    }
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23) {
      toast('時間超出合理範圍，請檢查', 'warn');
      return;
    }
    state.castTime = { year, month, day, hour };
    state.lines = [];
    state.coinRecords = [];
    state.lastResult = null;
    if (renderResult({ record: true })) {
      if (state.guideMode === 'guide') gotoLiuYaoStep(3, { scroll: true });
      else resultArea.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
    return;
  }

  if (method === 'manual') {
    const values = readManualValues();
    if (!values) {
      toast('請為六爻都選擇銅錢結果', 'warn');
      return;
    }
    state.manualValues = values;
    state.lines = [];
    state.coinRecords = [];
    state.lastResult = null;
    if (renderResult({ record: true })) {
      if (state.guideMode === 'guide') gotoLiuYaoStep(3, { scroll: true });
      else resultArea.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
  }
}

/**
 * 綁定 4 合 1 起卦的互動
 */
function bindCastMethodTabs() {
  buildManualCoinRows();

  document.querySelectorAll('.ly-cast-tab').forEach(tab => {
    tab.addEventListener('click', () => switchCastMethod(tab.dataset.castMethod));
  });

  // 方案 A：回到正統古法銅錢搖卦按鈕
  const backCoinBtn = document.getElementById('ly-back-coin-btn');
  if (backCoinBtn) {
    backCoinBtn.addEventListener('click', () => {
      switchCastMethod('coin');
      document.getElementById('ly-ritual-banner')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    });
  }

  // 三數起卦：隨機取數
  const randomBtn = document.getElementById('ly-three-random');
  if (randomBtn) {
    randomBtn.addEventListener('click', () => {
      const [a, b, c] = rollThreeNumbers();
      const set = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.value = v;
      };
      set('ly-n1', a);
      set('ly-n2', b);
      set('ly-n3', c);
      toast(`隨機取數：${a}、${b}、${c}`, 'info');
    });
  }

  // 三數起卦：起卦
  const threeBtn = document.getElementById('ly-three-cast');
  if (threeBtn) {
    threeBtn.addEventListener('click', () => castBySelectedMethod('threeNumbers'));
  }

  // 時間起卦：填入現在時間
  const nowBtn = document.getElementById('ly-time-now');
  if (nowBtn) {
    nowBtn.addEventListener('click', () => {
      const now = new Date();
      const set = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.value = v;
      };
      set('ly-t-year', now.getFullYear());
      set('ly-t-month', now.getMonth() + 1);
      set('ly-t-day', now.getDate());
      set('ly-t-hour', now.getHours());
      toast('已填入現在時間', 'success');
    });
  }

  // 時間起卦：起卦
  const timeBtn = document.getElementById('ly-time-cast');
  if (timeBtn) {
    timeBtn.addEventListener('click', () => castBySelectedMethod('time'));
  }

  // 手動真銅錢：起卦
  const manualBtn = document.getElementById('ly-manual-cast');
  if (manualBtn) {
    manualBtn.addEventListener('click', () => castBySelectedMethod('manual'));
  }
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

  // v5.1 V52-1：同步預填「時間起卦」分頁的 #ly-t-* 欄位
  // 原本僅填銅錢流程用的 #ly-year/month/day/hour，切至時間起卦分頁時
  // 年月日時欄位全空，使用者直接點「起卦」會被擋下（零阻礙原則失效）。
  set('ly-t-year', now.getFullYear());
  set('ly-t-month', now.getMonth() + 1);
  set('ly-t-day', now.getDate());
  set('ly-t-hour', now.getHours());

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
          if (state.guideMode === 'guide') gotoLiuYaoStep(3, { scroll: true });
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
        tossBtn.textContent = tossLabel(state.lines.length);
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

  // PA6：保留已搖出的前 N 爻，僅補搖剩餘 6-N 次
  const remaining = 6 - state.lines.length;
  if (remaining <= 0) {
    toast('六爻已成，請按「重新起卦」後再連搖', 'info');
    return;
  }

  state.autoRunning = true;
  setAutoBtnState(true);

  const INTERVAL = 180;

  try {
    for (let i = 0; i < remaining; i++) {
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
    if (resultArea && state.guideMode !== 'guide') {
      resultArea.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (state.lines.length === 6 && state.guideMode === 'guide') {
      gotoLiuYaoStep(3, { scroll: true });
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
  const n = state.lines.length;
  autoBtn.textContent = running
    ? '連搖中…'
    : (n >= 1 && n <= 5 ? `一鍵搖完剩下 ${6 - n} 次` : '一鍵連搖六次 · 約 1 秒');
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
    resultArea.innerHTML = `
      <div class="empty-state" data-empty-state="liuyao">
        <div class="empty-state-icon" aria-hidden="true">爻</div>
        <div class="empty-state-title">卦尚未成</div>
        <div class="empty-state-desc">搖滿六爻後才會排出完整卦盤；趕時間也可以用三數或當下時辰即時起卦。</div>
        <div class="empty-state-actions">
          <button type="button" class="btn-primary" data-empty-action="liuyao-auto">一鍵連搖六次</button>
          <button type="button" class="btn-secondary" data-empty-action="liuyao-time">用當下時辰起卦</button>
        </div>
      </div>`;
  }

  const tossBtn = document.getElementById('ly-toss-btn');
  if (tossBtn) tossBtn.textContent = '搖第 1 次（共 6 次）';

  document.querySelectorAll('#ly-coins .ly-coin').forEach(c => {
    c.classList.remove('is-back', 'is-tossing');
  });
  const statusEl = document.getElementById('ly-coins-status');
  if (statusEl) statusEl.textContent = '';

  if (state.guideMode === 'guide') gotoLiuYaoStep(1);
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
    const done = state.lines.length >= pos;
    dot.classList.toggle('done', done);
    dot.classList.toggle('current', state.lines.length + 1 === pos);
    dot.textContent = done ? '✓' : String(pos);
  });

  if (label) {
    const n = state.lines.length;
    if (n === 0) {
      label.textContent = '文王六爻需連搖 6 次成卦 · 請搖第 1 次（也可一鍵連搖）';
    } else if (n < 6) {
      label.textContent = `已完成 ${n} / 6 次 · 再搖 ${6 - n} 次自動揭曉解讀`;
    } else {
      label.textContent = '已完成 6 / 6 次 · 卦象已定';
    }
  }

  // PA6：主按鈕倒數與副按鈕剩餘次數
  const tossBtn = document.getElementById('ly-toss-btn');
  if (tossBtn && !state.tossing) tossBtn.textContent = tossLabel(state.lines.length);
  const autoBtn = document.getElementById('ly-auto-btn');
  if (autoBtn && !state.autoRunning) {
    const n = state.lines.length;
    autoBtn.textContent = n >= 1 && n <= 5 ? `一鍵搖完剩下 ${6 - n} 次` : '一鍵連搖六次 · 約 1 秒';
  }
}

/**
 * PA6：依已搖爻數回傳主按鈕文案
 * @param {number} n 已搖爻數 0–6
 * @returns {string}
 */
function tossLabel(n) {
  if (n >= 6) return '已完成六爻';
  if (n === 0) return '搖第 1 次（共 6 次）';
  if (n === 5) return '搖最後 1 次・立即出解讀';
  return `繼續搖第 ${n + 1} / 6 次（剩 ${6 - n} 次出解讀）`;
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
 * v5.3 V53-2：取得求卦者的紫微命盤摘要（供雙引擎合參）
 *
 * 僅在「使用者已設定生日」時回傳；未設定則回傳 null（Prompt 不含紫微段落）。
 * @returns {{ mingStar: string, shenStar: string, fiveElementsClass: string }|null}
 */
function getZiweiCrossRef() {
  try {
    const birth = getUserBirthData();
    if (!birth || !birth.mingStar) return null;

    const profile = getCurrentProfile();
    return {
      mingStar: birth.mingStar,
      shenStar: birth.shenStar || profile?.shenStar || '',
      fiveElementsClass: birth.fiveElementsClass || profile?.fiveElementsClass || ''
    };
  } catch (e) {
    console.warn('[liuyao-ui] 讀取紫微命盤資料失敗：', e);
    return null;
  }
}

/**
 * v5.3 V53-1：快速應驗覆盤（寫入 storage.addReflection）
 * @param {object} result 排盤結果
 */
function handleLiuYaoReflect(result) {
  const question = document.getElementById('ly-question')?.value?.trim() || '';
  const pattern = result.advanced?.patternLabel || '無特殊格局';
  const useGod = result.useGod;
  const useGodText = useGod
    ? `${useGod.relative}（${useGod.stem}${useGod.branch}・${useGod.strength?.level || '平'}）`
    : '六爻皆靜';

  const text = question
    ? `${question}｜${result.hexagram.name}${result.changedHexagram ? ` 變 ${result.changedHexagram.name}` : ''}｜用神 ${useGodText}｜格局 ${pattern}`
    : `${result.hexagram.name}${result.changedHexagram ? ` 變 ${result.changedHexagram.name}` : ''}｜用神 ${useGodText}｜格局 ${pattern}`;

  try {
    addReflection(result.recordId || `ly-${Date.now()}`, text, '待觀察');
    toast('已加入應驗覆盤清單，到期後回來對照結果', 'success', 3200);
  } catch (e) {
    console.warn('[liuyao-ui] 寫入應驗覆盤失敗：', e);
    toast('覆盤記錄寫入失敗，請稍後再試', 'error');
  }
}

/**
 * v5.3 V53-1｜依目前視圖模式產生「傳統全盤」或「白話簡盤」內容
 * @param {object} result
 * @returns {string} HTML 字串
 */
function buildChartView(result) {
  if (state.chartView === 'simple') {
    return buildSimpleChartView(result);
  }
  return buildTraditionalChartView(result);
}

/**
 * v5.3：白話簡盤（主角爻 + 六獸垂象，零術語）
 * @param {object} result
 * @returns {string}
 */
function buildSimpleChartView(result) {
  const yi = result.yaoList || [];
  const useGod = result.useGod;
  const readings = buildBeastReadings(yi, useGod);
  const shiYao = result.shiYao;

  // 主角爻 = 用神（無則取世爻）
  const hero = useGod || shiYao;
  const heroReading = readings.find(r => r.position === hero?.position);

  const heroBlock = hero ? `
    <div class="ly-simple-hero">
      <div class="ly-simple-hero-label">主角爻 · 第 ${hero.position} 爻</div>
      <div class="ly-simple-hero-main">
        ${hero.stem}${hero.branch}
        <span class="ly-simple-hero-rel">${hero.relative}</span>
        <span class="ly-simple-hero-beast">${hero.beast}</span>
        <span class="ly-simple-hero-strength strength-${hero.strength?.level || '平'}">${hero.strength?.level || '平'}</span>
      </div>
      ${heroReading ? `<div class="ly-simple-hero-plain">${heroReading.plain}</div>` : ''}
      ${hero.states?.length ? `<div class="ly-simple-hero-states">狀態：${hero.states.join('、')}</div>` : ''}
    </div>
  ` : '<div class="placeholder">本卦無用神與世爻，請展開傳統全盤查看。</div>';

  // 六獸垂象清單（僅列有實質判讀者）
  const readingRows = readings.map(r => `
    <div class="ly-simple-reading ${r.isUseGod ? 'is-usegod' : ''}">
      <span class="ly-simple-reading-pos">${r.position}爻</span>
      <span class="ly-simple-reading-tag">${r.beast}・${r.relative}</span>
      <span class="ly-simple-reading-text">${r.plain}</span>
      ${r.isUseGod ? '<span class="ly-mark moving">用神</span>' : ''}
    </div>
  `).join('');

  return `
    <div class="ly-simple-view">
      ${heroBlock}
      <div class="ly-simple-readings">
        <div class="ly-simple-section-title">六獸垂象（${readings.length} 組）</div>
        ${readingRows || '<div class="placeholder">無可解讀之爻象。</div>'}
      </div>
    </div>
  `;
}

/**
 * v5.3：傳統全盤（納甲六親六獸 + 十二長生 + 神煞 + 卦身世身 + 周易卦爻辭）
 * @param {object} result
 * @returns {string}
 */
function buildTraditionalChartView(result) {
  const advanced = result.advanced || {};
  const stages = advanced.twelveStages || {};
  const shenShaLines = advanced.shenShaLines || {};
  const guaShen = advanced.guaShen || {};
  const classics = advanced.classics || {};

  // 十二長生（每爻）
  const stageRows = (stages.lines || []).map(l => `
    <div class="ly-stage-row ${l.isUseGod ? 'is-usegod' : ''}">
      <span class="ly-stage-pos">${l.position}爻</span>
      <span class="ly-stage-branch">${l.branch}</span>
      <span class="ly-stage-value">${l.stageInElement || '—'}</span>
      <span class="ly-stage-stem">${l.stageByStem || '—'}</span>
    </div>
  `).join('');

  // 神煞總覽
  const shenShaRows = (shenShaLines.hits || []).map(h => `
    <div class="ly-shensha-row ${h.isUseGod ? 'is-usegod' : ''}">
      <span class="ly-shensha-name">${h.name}</span>
      <span class="ly-shensha-branch">${h.branch.join('／')}</span>
      <span class="ly-shensha-pos">第 ${h.positions.join('、')} 爻</span>
      ${h.isUseGod ? '<span class="ly-mark moving">用神</span>' : ''}
    </div>
  `).join('');

  // 周易卦辭與爻辭
  const classicBlock = classics.hexagramText ? `
    <div class="ly-classic-block">
      <div class="ly-classic-title">《${classics.hexagramText.fullName}》卦爻辭</div>
      ${(classics.movingTexts || []).map(m => `
        <div class="ly-classic-line">
          <span class="ly-classic-pos">第${m.position}爻</span>
          <span class="ly-classic-text">${m.text}</span>
        </div>
      `).join('')}
      ${classics.shiText ? `
        <div class="ly-classic-line is-shi">
          <span class="ly-classic-pos">世爻</span>
          <span class="ly-classic-text">${classics.shiText}</span>
        </div>
      ` : ''}
    </div>
  ` : '';

  return `
    <div class="ly-traditional-view">
      <div class="ly-pro-sub">
        <div class="ly-pro-sub-title">十二長生</div>
        <div class="ly-stage-list">${stageRows || '<div class="placeholder">無長生資料。</div>'}</div>
      </div>
      <div class="ly-pro-sub">
        <div class="ly-pro-sub-title">十神煞總覽</div>
        <div class="ly-shensha-list">${shenShaRows || '<div class="placeholder">本卦無明顯神煞臨爻。</div>'}</div>
      </div>
      <div class="ly-pro-sub">
        <div class="ly-pro-sub-title">卦身・世身</div>
        <div class="ly-detail-row"><span class="label">月卦身</span><span class="value">${guaShen.guaShen || '—'}</span></div>
        <div class="ly-detail-row"><span class="label">世身</span><span class="value">${guaShen.shiShen || '—'}</span></div>
        ${guaShen.plainText ? `<div class="ly-pro-sub-note">${guaShen.plainText}</div>` : ''}
      </div>
      ${classicBlock}
    </div>
  `;
}

/**
 * v5.3 V53-1：五層因果流步驟過濾（全部／日辰／暗動／動爻／變爻／伏神）
 * @param {object} result
 * @returns {string}
 */
function buildInteractionFilter(result) {
  const filters = [
    { key: 'all', label: '全部' },
    { key: '日辰', label: '日辰' },
    { key: '暗動', label: '暗動' },
    { key: '動爻', label: '動爻' },
    { key: '變爻', label: '變爻' },
    { key: '伏神', label: '伏神' }
  ];

  const chips = filters.map(f => `
    <button type="button" class="ly-filter-chip ${state.interactionFilter === f.key ? 'is-active' : ''}"
            data-interaction-filter="${f.key}" aria-pressed="${state.interactionFilter === f.key}">${f.label}</button>
  `).join('');

  const all = result.interactions || [];
  const filtered = state.interactionFilter === 'all'
    ? all
    : all.filter(i => i.layer === state.interactionFilter);

  const rows = filtered.length
    ? filtered.map(i => `
      <div class="ly-interaction effect-${i.effect}">
        <span class="ly-interaction-step">${i.step}.</span>
        <span class="ly-interaction-layer">${i.layer}</span>
        <span class="ly-interaction-text">${i.plainText}</span>
      </div>
    `).join('')
    : '<div class="placeholder">此層無因果鏈，請切換其他層次查看。</div>';

  return `
    <div class="ly-causal-flow">
      <div class="ly-causal-flow-title">五層因果流（日辰 → 暗動 → 動爻 → 變爻 → 伏神）</div>
      <div class="ly-filter-row" role="group" aria-label="因果流層次篩選">${chips}</div>
      <div class="ly-causal-flow-list">${rows}</div>
    </div>
  `;
}

/**
 * v5.3 V53-1：免費六維全解
 * @param {object} result
 * @returns {string}
 */
function buildSixDimensionBlock(result) {
  const six = result.sixDimensions;
  if (!six || !six.dimensions) {
    return '';
  }

  const labels = ['結果走向', '局勢強弱', '關鍵卡點', '破局轉機', '應期時窗', '具體行動'];
  // 預設展開「結果走向」與「具體行動」，其餘四維收合以降低結果頁首屏壓力
  const defaultOpen = [0, 5];

  const blocks = six.dimensions.map((d, i) => {
    const open = defaultOpen.includes(i);
    return `
    <div class="ly-dim-card tone-${d.tone || 'neutral'} ${open ? 'is-open' : ''}" data-dim-index="${i}">
      <button type="button" class="ly-dim-trigger" aria-expanded="${open}" aria-controls="ly-dim-body-${i}">
        <span class="ly-dim-index">${i + 1}</span>
        <span class="ly-dim-label">${labels[i]}</span>
        ${d.headline ? `<span class="ly-dim-headline">${d.headline}</span>` : ''}
        <span class="ly-dim-caret" aria-hidden="true">${open ? '−' : '+'}</span>
      </button>
      <div class="ly-dim-body" id="ly-dim-body-${i}" ${open ? '' : 'hidden'}>${d.summary}</div>
    </div>`;
  }).join('');

  return `
    <div class="ly-six-dim" id="ly-six-dim">
      <div class="ly-six-dim-head">
        <div class="ly-six-dim-title">六維全解（免費）</div>
        <button type="button" class="btn-ghost ly-dim-expand-all" id="ly-dim-expand-all" aria-pressed="false">展開全部</button>
      </div>
      <div class="ly-six-dim-grid">${blocks}</div>
    </div>
  `;
}

/**
 * v5.3 V53-1：格局徽章列
 * @param {object} result
 * @returns {string}
 */
function buildPatternBadges(result) {
  const advanced = result.advanced || {};
  const patterns = advanced.patterns || [];
  if (!patterns.length) return '';

  const badges = patterns.map(p => `
    <span class="ly-pattern-badge">${p}</span>
  `).join('');

  return `
    <div class="ly-pattern-badges" aria-label="本卦格局">
      ${badges}
    </div>
  `;
}

/**
 * v5.3 V53-1：應期時窗卡
 * @param {object} result
 * @returns {string}
 */
function buildYingQiCard(result) {
  const yingQi = result.advanced?.yingQi;
  if (!yingQi) return '';

  const windows = (yingQi.windows || []).map(w => `
    <div class="ly-yingqi-window">
      <span class="ly-yingqi-type">${w.type}</span>
      <span class="ly-yingqi-branch">${w.branch || '—'}</span>
      <span class="ly-yingqi-note">${w.note}</span>
    </div>
  `).join('');

  return `
    <div class="ly-yingqi">
      <div class="ly-yingqi-title">應期推算 · ${yingQi.pattern}</div>
      <div class="ly-yingqi-plain">${yingQi.plainText}</div>
      <div class="ly-yingqi-windows">${windows}</div>
    </div>
  `;
}

/**
 * v5.2 V52-2：合規免責條（僅健康／官司場景）
 * @param {string} scenario
 * @returns {string}
 */
function buildDisclaimerBlock(scenario) {
  const text = getDisclaimer(scenario);
  if (!text) return '';
  return `
    <div class="ly-disclaimer" role="note">
      <span class="ly-disclaimer-icon" aria-hidden="true">⚠</span>
      <span class="ly-disclaimer-text">${text}</span>
    </div>
  `;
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

  // v5.2 V52-2：代占對象決定用神六親（自占沿用主題用神；代他人依對象六親）
  const castTargetId = document.getElementById('ly-cast-target')?.value || state.castTargetId || 'self';
  const castTarget = getCastTarget(castTargetId);
  const useGodOverride = castTarget && castTarget.id !== 'self' ? castTarget.relative : null;

  // v5.2 V52-1：4 合 1 起卦（銅錢／三數／時間／手動）
  const castMethod = state.castMethod;
  const castTime = state.castTime || time;

  let result;
  try {
    result = castLiuYao({
      year: castTime.year,
      month: castTime.month,
      day: castTime.day,
      hour: castTime.hour,
      scenario,
      question,
      querentGender,
      useGodRelative: useGodOverride,
      castMethod,
      threeNumbers: castMethod === 'threeNumbers' ? state.threeNumbers : null,
      manualValues: castMethod === 'manual' ? state.manualValues : null,
      lines: castMethod === 'coin' ? state.lines : undefined,
      coinsPerLine: castMethod === 'coin' ? state.coinRecords : undefined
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
  const beastReadingMap = {};
  buildBeastReadings(yi, result.useGod).forEach(r => {
    beastReadingMap[r.position] = r;
  });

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
      <div class="ly-row ${l.moving ? 'moving' : ''}" role="button" tabindex="0"
           data-yao-position="${l.position}" aria-expanded="false" aria-label="第${l.position}爻，點擊查看白話垂象">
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

  // v5.3：五層因果流（可依層次過濾）
  const interactionRows = (result.interactions || []).length
    ? result.interactions.map(i => `
      <div class="ly-interaction effect-${i.effect}">
        <span class="ly-interaction-step">${i.step}.</span>
        <span class="ly-interaction-layer">${i.layer}</span>
        <span class="ly-interaction-text">${i.plainText}</span>
      </div>
    `).join('')
    : '<div class="placeholder">本卦無明顯生剋鏈，局勢偏向靜態。</div>';

  // v5.3：因果流（含層次過濾晶片）
  const interactionBlock = buildInteractionFilter(result);

  // v5.3：格局徽章列
  const patternBadges = buildPatternBadges(result);

  // v5.3：應期時窗卡
  const yingQiCard = buildYingQiCard(result);

  // v5.3：六維全解
  const sixDimensionBlock = buildSixDimensionBlock(result);

  // v5.2：合規免責條
  const disclaimerBlock = buildDisclaimerBlock(scenario);

  // v5.3：雙視圖切換（白話簡盤／傳統全盤）
  const viewSwitcher = `
    <div class="ly-view-switch" role="group" aria-label="卦盤視圖切換">
      <button type="button" class="ly-view-btn ${state.chartView === 'simple' ? 'is-active' : ''}"
              data-chart-view="simple" aria-pressed="${state.chartView === 'simple'}">白話簡盤</button>
      <button type="button" class="ly-view-btn ${state.chartView === 'traditional' ? 'is-active' : ''}"
              data-chart-view="traditional" aria-pressed="${state.chartView === 'traditional'}">傳統全盤</button>
    </div>
  `;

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

      ${patternBadges}
      ${disclaimerBlock}

      ${useGodHTML}

      ${sixDimensionBlock}

      <details class="ly-pro-details">
        <summary>展開完整解析與專業納甲盤（詳細逐段・應期・神煞・原典）</summary>
        <div class="ly-pro-details-content">
          ${yingQiCard}

          <div class="ly-summary">
            ${summaryHTML}
          </div>

          ${viewSwitcher}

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
          <div class="ly-yao-detail" id="ly-yao-detail" aria-live="polite" hidden>
            <div class="ly-yao-detail-title" id="ly-yao-detail-title"></div>
            <div class="ly-yao-detail-plain" id="ly-yao-detail-plain"></div>
            <div class="ly-yao-detail-chain" id="ly-yao-detail-chain"></div>
          </div>

          ${buildChartView(result)}

          ${interactionBlock}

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
        <button type="button" class="btn-secondary" id="ly-reflect-btn">加入覆盤</button>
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

  // v5.3 V53-1：快速應驗覆盤（寫入 storage.addReflection）
  const reflectBtn = document.getElementById('ly-reflect-btn');
  if (reflectBtn) reflectBtn.addEventListener('click', () => handleLiuYaoReflect(result));

  // v5.3 V53-1：雙視圖切換（白話簡盤／傳統全盤）
  resultArea.querySelectorAll('[data-chart-view]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.chartView = btn.dataset.chartView;
      renderResult({ silent: true, record: false });
    });
  });

  // v5.3 V53-1：因果流層次過濾
  resultArea.querySelectorAll('[data-interaction-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.interactionFilter = btn.dataset.interactionFilter;
      renderResult({ silent: true, record: false });
    });
  });

  // IB3：六維漸進揭曉（展開全部／收合次要）
  const dimExpandBtn = resultArea.querySelector('#ly-dim-expand-all');
  const dimCards = Array.from(resultArea.querySelectorAll('.ly-dim-card'));
  function setAllDims(expandAll) {
    const coreIndexes = [0, 5];
    dimCards.forEach((card, index) => {
      const open = expandAll || coreIndexes.includes(index);
      const trigger = card.querySelector('.ly-dim-trigger');
      const body = card.querySelector('.ly-dim-body');
      if (!trigger || !body) return;
      card.classList.toggle('is-open', open);
      trigger.setAttribute('aria-expanded', String(open));
      const caret = trigger.querySelector('.ly-dim-caret');
      if (caret) caret.textContent = open ? '−' : '+';
      body.hidden = !open;
    });
    if (dimExpandBtn) {
      dimExpandBtn.textContent = expandAll ? '收合次要' : '展開全部';
      dimExpandBtn.setAttribute('aria-pressed', String(expandAll));
    }
  }
  const allOpen = dimCards.length > 0 && dimCards.every(card => card.classList.contains('is-open'));
  if (dimExpandBtn) {
    dimExpandBtn.textContent = allOpen ? '收合次要' : '展開全部';
    dimExpandBtn.setAttribute('aria-pressed', String(allOpen));
  }
  dimExpandBtn?.addEventListener('click', () => setAllDims(dimExpandBtn.getAttribute('aria-pressed') !== 'true'));

  dimCards.forEach(card => {
    card.querySelector('.ly-dim-trigger')?.addEventListener('click', () => {
      const willOpen = !card.classList.contains('is-open');
      card.classList.toggle('is-open', willOpen);
      card.querySelector('.ly-dim-trigger')?.setAttribute('aria-expanded', String(willOpen));
      const body = card.querySelector('.ly-dim-body');
      if (body) body.hidden = !willOpen;
      const caret = card.querySelector('.ly-dim-caret');
      if (caret) caret.textContent = willOpen ? '−' : '+';
      if (dimExpandBtn) {
        const allOpen = dimCards.every(c => c.classList.contains('is-open'));
        dimExpandBtn.textContent = allOpen ? '收合次要' : '展開全部';
        dimExpandBtn.setAttribute('aria-pressed', String(allOpen));
      }
    });
  });

  // IB3：點爻即解（點擊 / Enter / Space 皆聚焦該爻，過濾因果鏈）
  const yaoDetail = resultArea.querySelector('#ly-yao-detail');
  const yaoTitle = resultArea.querySelector('#ly-yao-detail-title');
  const yaoPlain = resultArea.querySelector('#ly-yao-detail-plain');
  const yaoChain = resultArea.querySelector('#ly-yao-detail-chain');
  function focusYaoRow(row) {
    if (!row || !yaoDetail) return;
    const position = Number(row.dataset.yaoPosition);
    const isSame = yaoDetail.dataset.position === String(position) && !yaoDetail.hidden;
    resultArea.querySelectorAll('.ly-row[data-yao-position]').forEach(r => {
      const active = !isSame && r === row;
      r.classList.toggle('is-focused', active);
      r.setAttribute('aria-expanded', String(active));
    });
    if (isSame) {
      yaoDetail.hidden = true;
      return;
    }
    const l = yi.find(line => line.position === position);
    const reading = beastReadingMap[position];
    const related = (result.interactions || []).filter(i => {
      const text = `${i.plainText || ''}${i.layer || ''}`;
      return text.includes(String(position)) || (l && text.includes(`${l.stem}${l.branch}`));
    });
    if (yaoTitle) {
      yaoTitle.textContent = `第 ${position} 爻｜${l ? `${l.stem}${l.branch} · ${l.relative} · ${l.beast}` : '爻象'}　${l?.moving ? '（動爻）' : ''}`.trim();
    }
    if (yaoPlain) {
      yaoPlain.textContent = reading?.plain
        ? `白話垂象：${reading.plain}`
        : `白話垂象：第 ${position} 爻（${l?.relative || '—'}）${l?.moving ? '動而有力，是本案關鍵變化' : '安靜守位，先照原有節奏推進'}。`;
    }
    if (yaoChain) {
      yaoChain.innerHTML = related.length
        ? `<div class="ly-yao-detail-chain-title">相關因果鏈</div>${related.map(i => `<div class="ly-interaction effect-${i.effect}"><span class="ly-interaction-layer">${i.layer}</span><span class="ly-interaction-text">${i.plainText}</span></div>`).join('')}`
        : '<div class="ly-yao-detail-chain-title">本爻暫無明顯生剋鏈，可對照上方六維解讀。</div>';
    }
    yaoDetail.dataset.position = String(position);
    yaoDetail.hidden = false;
  }
  resultArea.querySelectorAll('.ly-row[data-yao-position]').forEach(row => {
    row.addEventListener('click', () => focusYaoRow(row));
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        focusYaoRow(row);
      }
    });
  });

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
  // 關鍵 1：同步取消「問題輸入防抖」timer，避免舊問題的非同步回寫覆蓋本次新內容。
  // 關鍵 2：一律以「即時讀取」的 #ly-question 值寫入預覽，
  //          不可使用 renderResult 當下的 question 閉包（使用者改完問題後會讀到舊值），
  //          否則「匯出／直開 AI」與「預覽框」內容會不一致。
  if (state.questionDebounceTimer) {
    clearTimeout(state.questionDebounceTimer);
    state.questionDebounceTimer = null;
  }
  fillLiuYaoPromptPreview(result, getLiveQuestion());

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
      question: question || '',
      ziweiResult: getZiweiCrossRef()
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
  // 取消待處理的問題防抖，避免其後把舊問題寫回預覽框
  if (state.questionDebounceTimer) {
    clearTimeout(state.questionDebounceTimer);
    state.questionDebounceTimer = null;
  }

  // 同步刷新預覽框：匯出當下即時讀取 #ly-question，
  // 確保「預覽框內容」與「實際複製出去的內容」永遠一致
  // （使用者可能改完問題直接按匯出，未觸發 input 事件）
  fillLiuYaoPromptPreview(result, question);

  const text = buildLiuYaoPrompt({
    result,
    scenario: result.scenario,
    question: question || '',
    ziweiResult: getZiweiCrossRef()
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
    trackEvent('copy_ai_prompt', {
      engine: 'liuyao',
      target: 'clipboard',
      hexagram: result.hexagram.name,
      method: result.method
    });
    window.showAiNextCastBanner?.(document.querySelector('.ai-prompt-section[data-target="liuyao"]'), 'liuyao');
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

  // 取消待處理的問題防抖，避免其後把舊問題寫回預覽框
  if (state.questionDebounceTimer) {
    clearTimeout(state.questionDebounceTimer);
    state.questionDebounceTimer = null;
  }

  // 同步刷新預覽框，確保與實際開啟 AI 的內容一致
  fillLiuYaoPromptPreview(result, question);

  const text = buildLiuYaoPrompt({
    result,
    scenario: result.scenario,
    question: question || '',
    ziweiResult: getZiweiCrossRef()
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
  trackEvent('copy_ai_prompt', {
    engine: 'liuyao',
    target,
    hexagram: result.hexagram.name,
    method: result.method
  });
  window.showAiNextCastBanner?.(document.querySelector('.ai-prompt-section[data-target="liuyao"]'), 'liuyao');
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
 * 文王六爻卦 9:16 IG 限動圖卡繪製（1080 × 1920）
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
  const mainSvg = mainLines.length === 6
    ? renderHexagramSvg(mainLines, { movingLines: result.movingLines || [], width: 150, height: 176 })
    : '';
  let visualBlock = mainSvg;
  if (result.changedHexagram && mainLines.length === 6) {
    const changedLines = result.yaoList.map(l => (l.moving ? !l.yang : !!l.yang));
    const changedSvg = renderHexagramSvg(changedLines, { width: 150, height: 176 });
    visualBlock = `
      <div style="display:flex;align-items:center;justify-content:center;gap:40px;">
        <div style="display:flex;flex-direction:column;align-items:center;gap:14px;">
          ${mainSvg}
          <div style="font-size:24px;color:#9c968c;">本卦・${escapeCardHtml(h.name)}</div>
        </div>
        <div style="font-size:44px;color:#c9a84c;">→</div>
        <div style="display:flex;flex-direction:column;align-items:center;gap:14px;">
          ${changedSvg}
          <div style="font-size:24px;color:#c9a84c;">變卦・${escapeCardHtml(result.changedHexagram.name)}</div>
        </div>
      </div>
    `;
  }

  const question = document.getElementById('ly-question')?.value?.trim() || '';
  const adviceText = result.summary?.[result.summary.length - 1]?.text || '';
  const useGodLine = useGod
    ? `用神 ${useGod.relative}（${useGod.stem}${useGod.branch}）· ${useGod.strength.level}${useGod.isHidden ? '（伏神）' : ''}`
    : '六爻皆靜 · 以世爻為要';

  const bodyHtml = `
    ${question ? `<div style="font-size:30px;color:#9c968c;max-width:840px;margin-bottom:36px;line-height:1.6;">問：「${escapeCardHtml(question)}」</div>` : ''}
    ${visualBlock ? `<div style="margin-bottom:36px">${visualBlock}</div>` : ''}
    <div style="font-size:96px;font-weight:bold;color:#c9a84c;margin-bottom:12px;letter-spacing:0.08em">${escapeCardHtml(h.name)}</div>
    <div style="font-size:32px;color:#9c968c;margin-bottom:40px">${escapeCardHtml(h.palace)}宮${escapeCardHtml(h.element)} · ${escapeCardHtml(h.type)}卦 · 世${h.shi}應${h.ying}</div>
    <div style="width:520px;height:1.5px;background:#2a2825;margin-bottom:40px"></div>
    <div style="font-size:36px;color:#f0ede6;padding:14px 36px;border:1.5px solid rgba(201,168,76,0.35);border-radius:999px;margin-bottom:36px;">
      ${escapeCardHtml(useGodLine)}
    </div>
    <div style="font-size:32px;color:#9c968c;line-height:1.85;max-width:860px;">
      ${escapeCardHtml(adviceText)}
    </div>
  `;

  await renderAndShowStoryCard({
    eyebrow: '文王六爻卦 · 銅錢起卦',
    bodyHtml,
    footerLabel: '玄機決策所 · 文王六爻卦',
    filename: `${h.name}六爻_限動_${Date.now()}.png`,
    // v5.4：自動讀取當前人物命宮主星，套用五行微光邊框與角飾
    mingStar: getCurrentProfile()?.mingStar || getUserBirthData()?.mingStar || null
  });
}

/**
 * 埋點（與 app.js 的 track 共用 localStorage key）
 */
function trackLiuYao(result, scenario) {
  trackEvent('divination', {
    engine: 'liuyao',
    method: result.method,
    hexagram: result.hexagram.name,
    scenario
  });
}

export { state as liuyaoState };
