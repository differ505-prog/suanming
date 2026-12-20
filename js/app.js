/**
 * 算命助手 — 主程式 v2.0
 * 含：主星認領、交叉解讀、晨間氣場、個人化稱呼
 */

import { divinate, getAuspicious, getTodayLunarInfo } from './meihua.js';
import { castZiwei, generateReading, getCrossReading, normalizeDiZhi, STAR_TRAITS, PALACE_NAME_MAP } from './ziwei.js';
import { getSaying } from './sayings.js';
import { getCurrentCard, drawRandomCard, saveTodayCard, getTodayCard, getActiveMingStar } from './card.js';
import { ARCHETYPES } from './archetypes.js';
import {
  addRecord, getStats, getRecords, clearAll, exportJSON, importJSON,
  addWeeklyReview, addReflection,
  saveUserBirthData, getUserBirthData,
  scheduleReflectionReminder, getPendingReminders,
  getCurrentProfile, recordProfileUsage,
  loadData, saveData
} from './storage.js';
const loadSyncUi = () => import('./sync-ui.js');
import { getDailyVibe, hasCheckedIn, getCheckInStreak, checkIn } from './card.js';
import { initPersonaSystem } from './persona.js';
import { toast, confirmDialog, promptDialog, showShareCardModal, copyToClipboard } from './ui.js';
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
import * as Sound from './sound.js';
import { initLiuYaoMode } from './liuyao-ui.js';
import { drawSanFangOverlay, bindPalaceClickForSanFang } from './chart-overlay.js';
import { buildPrompt, buildZiweiPrompt } from './prompt.js';
import { renderYaoSvg, renderHexagramSvg, getHexagramUnicode } from './hexagram-svg.js';
import { renderAndShowStoryCard, escapeCardHtml } from './share-card.js';
import { icon } from './icons.js';
import { animatePanelEnter } from './animations.js';
import { trackEvent } from './analytics.js';
import { initChartModeSwitch, initBaziForm, fillBaziFromProfile, setZiweiContext } from './bazi-ui.js';

// ===== 全域狀態 =====
let currentMode = 'liuyao';
let currentResult = null;
let latestEnergySnapshot = null; // 今日能量卡快照（供 9:16 限動圖卡使用，不與占卜結果互覆）
let userBirthData = null; // 命宮主星資料
let birthData = null; // 當前命盤輸入資料

// 最近一次產生的紫微完整命盤文字
// （`preferredAiChanged` 事件會以無參數方式重綁主按鈕，需由此快取補回命盤文字，
//   否則點擊主按鈕會因缺少 zwPrompt 而變成「命盤文字產生失敗」的死按鈕）
let latestZiweiPrompt = '';

// ===== 埋點輔助（本機 + Vercel Web Analytics 橋接）=====
// 用法：track('divination', { engine: 'meihua', method: 'time', hexagram: '乾' })

function track(event, properties = {}) {
  trackEvent(event, properties);
}

// ===== PA3：AI 匯出成功後的「順便問下一件事」二刷引導 =====
// 同一區塊內重複匯出時更新而非重複插入，尊重 prefers-reduced-motion
function showAiNextCastBanner(sectionEl, engine = 'meihua') {
  if (!sectionEl) return;
  let banner = sectionEl.querySelector('.ai-next-cast-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.className = 'ai-next-cast-banner';
    banner.setAttribute('role', 'status');
    banner.innerHTML = `
      <span class="ai-next-cast-text">✓ 已複製卦盤，貼給 AI 後還有別的事想問嗎？</span>
      <button type="button" class="btn-secondary ai-next-cast-btn">再問下一件事 →</button>`;
    sectionEl.appendChild(banner);
  }
  banner.dataset.engine = engine;
  const btn = banner.querySelector('.ai-next-cast-btn');
  if (btn && btn.dataset.bound !== '1') {
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => handleNextCast(engine, sectionEl));
  }
}

function handleNextCast(engine, sectionEl) {
  if (engine === 'liuyao') {
    track('next_cast_after_export', { engine: 'liuyao' });
    window.dispatchEvent(new CustomEvent('ly:next-cast'));
  } else {
    track('next_cast_after_export', { engine: 'meihua' });
    const q = document.getElementById('div-question');
    if (q) q.value = '';
    sectionEl?.querySelector('.ai-next-cast-banner')?.remove();
    const target = document.querySelector('[data-panel="decision"] .input-section');
    target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    q?.focus?.({ preventScroll: true });
  }
}

window.showAiNextCastBanner = showAiNextCastBanner;

// 讀取埋點數據（供儀表板顯示）
function getEventStats() {
  try {
    const data = JSON.parse(localStorage.getItem('suanming_events') || '[]');
    const total = data.length;
    const byEvent = {};
    data.forEach(d => {
      byEvent[d.event] = (byEvent[d.event] || 0) + 1;
    });
    // 計算正面回饋率
    const feedbackEvents = data.filter(d => d.event === 'feedback');
    const upCount = feedbackEvents.filter(d => d.properties.feedback === 'up').length;
    const feedbackRate = feedbackEvents.length > 0
      ? Math.round((upCount / feedbackEvents.length) * 100)
      : null;
    return { total, byEvent, feedbackEvents: feedbackEvents.length, upCount, feedbackRate };
  } catch {
    return { total: 0, byEvent: {}, feedbackEvents: 0, upCount: 0, feedbackRate: null };
  }
}

// ===== DOM 初始化 =====
document.addEventListener('DOMContentLoaded', () => {
  // 讀取用戶命宮資料
  userBirthData = getUserBirthData();

  initNav();
  initTabs();
  initTodayMode();
  initDecisionMode();
  initLiuYaoMode();
  initChartMode();
  initChartModeSwitch();
  initBaziForm();
  loadDashboard();
  initSoundToggle();

  // 音效：等待第一次使用者互動後解鎖 AudioContext（瀏覽器自動播放政策）
  Sound.unlockOnFirstInteraction();

  // MAPS 初始化
  initPersonaSystem();

  // 如果有今日卡片，直接顯示；否則自動抽取
  const savedCard = getTodayCard();
  if (savedCard) {
    showCard(savedCard);
  } else {
    const firstCard = getCurrentCard();
    showCard(firstCard);
    saveTodayCard(firstCard);
  }

  // 支援網址 #hash 直達分頁（例：https://<你的網域>/#liuyao 適合 IG 限動連結）
  // HASH_ALIASES：對外友善別名 → 內部 panel mode
  //   meihua → decision（梅花易數面板，同時保留 #decision 相容）
  const VALID_MODES = ['today', 'decision', 'liuyao', 'chart', 'dashboard'];
  const HASH_ALIASES = { meihua: 'decision' };
  const applyHashMode = () => {
    const raw = window.location.hash.replace('#', '').trim().toLowerCase();
    const target = HASH_ALIASES[raw] || raw;
    if (VALID_MODES.includes(target) && target !== currentMode) {
      switchMode(target);
    }
  };
  applyHashMode();
  window.addEventListener('hashchange', applyHashMode);

  // 檢查待複盤提醒
  const pending = getPendingReminders();
  if (pending.length > 0) {
    const reminder = pending[0];
    showReflectionReminder(reminder);
  }

  // MAPS：監聽人物切換，重新渲染視圖
  window.addEventListener('personaChanged', () => {
    const profile = getCurrentProfile();
    const contextMap = { today: 'daily', decision: 'divination', chart: 'chart', liuyao: 'divination' };
    const mode = document.querySelector('.nav-btn.active')?.dataset.mode;
    if (profile) recordProfileUsage(profile.id, contextMap[mode] || 'general');
    // 重新渲染今日卡片（人物改變，卡片 seed 跟變）
    const todayPanel = document.querySelector('[data-panel="today"]');
    if (todayPanel && !todayPanel.classList.contains('hidden')) {
      const card = getCurrentCard();
      showCard(card);
      saveTodayCard(card);
    }

    // 刷新命盤面板（人物改變時強制更新欄位，避免顯示上一位人物的資料）
    autoFillChartForm(true);
    // 八字與紫微共用同一份生辰資料，切換人物時同步刷新
    fillBaziFromProfile(getCurrentProfile(), true);

    // 刷新儀表板
    loadDashboard();
  });

  // ===== v4.8 跨裝置同步（按需動態載入以守住主 bundle < 800 KB）=====
  // 人物抽屜與人物面板的「同步到手機」按鈕皆透過此事件開啟同步 Modal
  window.addEventListener('openSyncModal', () => {
    loadSyncUi().then((m) => m.openSyncModal());
  });

  // 同步完成後刷新命盤欄位（命盤面板預填）
  window.addEventListener('syncApplied', () => {
    autoFillChartForm(true);
    fillBaziFromProfile(getCurrentProfile(), true);
    loadDashboard();
  });

  // 啟動時偵測網址中的 #sync= 連結並自動套用（3 秒跨裝置同步）
  if (typeof window !== 'undefined' && window.location?.hash?.includes('sync=')) {
    loadSyncUi()
      .then((m) => m.handleSyncLinkOnStartup())
      .catch((e) => console.error('Sync startup failed:', e));
  }

  // 記憶慣用 AI：三引擎共用同一份偏好，任一處變更即時同步所有已開啟區塊
  window.addEventListener('preferredAiChanged', () => {
    document.querySelectorAll('.ai-prompt-section').forEach((section) => {
      const target = section.dataset.target;
      if (target === 'meihua') {
        syncMeihuaPreferredAi(section);
      } else if (target === 'liuyao') {
        window.syncLiuYaoPreferredAi?.(section);
      } else if (target === 'ziwei') {
        syncZiweiPreferredAi(section);
      }
    });
  });
});

// ===== 音效開關 =====
/**
 * 初始化音效開關按鈕（音效靜音鈕）
 * 音效預設開啟，但使用者可關閉（偏好持久化於 localStorage）
 */
function initSoundToggle() {
  const btn = document.getElementById('sound-toggle');
  if (!btn) return;

  const render = () => {
    const muted = Sound.isMuted();
    btn.setAttribute('aria-pressed', muted ? 'false' : 'true');
    btn.setAttribute('aria-label', muted ? '開啟音效' : '關閉音效');
    btn.title = muted ? '開啟音效' : '關閉音效';
    const iconEl = btn.querySelector('.sound-icon');
    if (iconEl) iconEl.innerHTML = muted ? icon('volumeOff', 16) : icon('volumeOn', 16);
    btn.classList.toggle('muted', muted);
  };

  render();

  btn.addEventListener('click', () => {
    const nowMuted = Sound.setMuted(!Sound.isMuted());
    render();
    toast(nowMuted ? '音效已靜音' : '音效已開啟', 'info');
    track('sound_toggle', { muted: nowMuted });
  });
}

// ===== 導航切換 =====
function initNav() {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      switchMode(btn.dataset.mode);
    });
  });
}

function switchMode(mode) {
  currentMode = mode;
  document.querySelectorAll('.nav-btn').forEach(b => {
    const active = b.dataset.mode === mode;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.panel').forEach(p => {
    p.classList.toggle('hidden', p.dataset.panel !== mode);
  });

  // 面板切換動效
  const activePanel = document.querySelector(`[data-panel="${mode}"]`);
  if (activePanel) animatePanelEnter(activePanel);

  Sound.play('transition');

  // 進入命盤面板時，若已有資料則自動重新渲染三方四正
  if (mode === 'chart' && currentResult?.type === 'ziwei') {
    renderZiweiResult(currentResult.data, currentResult.readings);
  }
  // 八字表單與紫微共用人物生辰：進入命盤時補齊尚未填寫的欄位
  if (mode === 'chart') fillBaziFromProfile(getCurrentProfile());

  // 手機端切頁自動平滑回捲頂部：
  // 底部 Tab Bar 讓拇指輕鬆切頁，但切頁後若停在上一頁的深處，
  // 使用者會誤以為沒有換頁。此處在窄螢幕自動回到頂端，
  // 桌機版維持原本的捲動位置不變（不干擾桌面閱讀）。
  if (typeof window !== 'undefined' && window.innerWidth <= 640) {
    try {
      if (typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch {
      // 降級：不支援物件式 scrollTo 的舊環境
      try {
        window.scrollTo(0, 0);
      } catch {
        // 無法捲動時靜默忽略（不影響切頁功能）
      }
    }
  }
}

// ===== 今日模式 =====
function initTodayMode() {
  initTodayIntent();
  const cardArea = document.getElementById('card-area');
  if (!cardArea) return;

  // 點擊刷新與產生限動圖卡
  cardArea.addEventListener('click', (e) => {
    if (e.target.closest('.refresh-btn') && e.target.id === 'card-refresh') {
      const card = drawRandomCard(currentResult?.card?.id);
      showCard(card);
      saveTodayCard(card);
      addRecord({ mode: '每日能量卡', card: card.title });
      track('card_draw', { cardId: card.id, period: card.period });
      return;
    }
    if (e.target.closest('#card-share-btn')) {
      generateEnergyShareCard();
    }
  });
}

// ===== 首屏「一句話起占」智慧分流（IB1） =====
// 依問句關鍵字與長度推薦：快決／買不買 → 梅花；深度抉擇／感情 → 六爻。
const INTENT_CHIP_QUESTIONS = {
  work: '我該接下這個新工作機會嗎？',
  love: '他對我的真實心意是什麼？',
  spend: '這筆花費值得買嗎？',
  blocked: '近期卡關該怎麼突破？'
};

const INTENT_RULES = [
  { mode: 'decision', keywords: ['買不買', '要不要買', '值得買', '花費', '多少錢', '速度快', '快決', '現在就', '今天要不要'] },
  { mode: 'liuyao', keywords: ['感情', '心意', '愛情', '伴侶', '曖昧', '轉職', '離職', 'offer', '跳槽', '重要', '長遠', '人生', '婚姻', '合作'] }
];

function recommendEngine(text = '') {
  const normalized = String(text).toLowerCase();
  const hit = (keywords) => keywords.find(k => normalized.includes(String(k).toLowerCase()));
  for (const rule of INTENT_RULES) {
    const keyword = hit(rule.keywords);
    if (keyword) {
      return {
        mode: rule.mode,
        reason: rule.mode === 'decision'
          ? `問的是「${keyword}」，屬當下快決，用梅花快占 3 秒看方向最省力。`
          : `問到「${keyword}」需要看細節與用神，用文王六爻深看局勢更合適。`
      };
    }
  }
  // 預設以正統文王六爻起卦，資訊最細緻
  return {
    mode: 'liuyao',
    reason: '預設以正統文王六爻起卦（看用神旺衰與事件細節最準）；若只想 3 秒快看方向可改用梅花快占。'
  };
}

function getIntentAlternate(mode) {
  return mode === 'liuyao'
    ? { mode: 'decision', label: '改用梅花快占' }
    : { mode: 'liuyao', label: '改用文王六爻' };
}

function applyIntentToForm(mode, question) {
  const safeQuestion = String(question || '').trim();
  const lower = safeQuestion.toLowerCase();
  const scenario = ['感情', '心意', '愛情', '伴侶', '曖昧', '婚姻'].some(k => lower.includes(k)) ? 'love'
    : ['買', '花費', '消費', '了多少', '多少錢'].some(k => lower.includes(k)) ? 'consumption'
    : ['工作', '職涯', '轉職', '離職', 'offer', '跳槽', '面試'].some(k => lower.includes(k)) ? 'career'
    : 'general';

  if (mode === 'liuyao') {
    const scenarioEl = document.getElementById('ly-scenario');
    const questionEl = document.getElementById('ly-question');
    if (scenarioEl) scenarioEl.value = scenario;
    if (questionEl) questionEl.value = safeQuestion;
    // 讓既有場景連動（細項／智慧推薦／用神重算）同步生效
    scenarioEl?.dispatchEvent(new Event('change', { bubbles: true }));
    questionEl?.dispatchEvent(new Event('input', { bubbles: true }));
    // 導引模式下先停在第 1 步，讓用戶確認選題再搖卦
    window.dispatchEvent(new CustomEvent('ly:goto-step', { detail: { step: 1 } }));
  } else {
    const scenarioEl = document.getElementById('scenario-select');
    const questionEl = document.getElementById('div-question');
    if (scenarioEl) scenarioEl.value = scenario;
    if (questionEl) questionEl.value = safeQuestion;
    // 一句話提問直接走「時間起卦」，免選起卦法即可成卦
    const textRadio = document.getElementById('type-time');
    if (textRadio) textRadio.checked = true;
    document.querySelectorAll('[name="div-type"]').forEach(r => r.dispatchEvent(new Event('change', { bubbles: true })));
  }
}

function showIntentRecommendation(mode, reason) {
  const row = document.getElementById('today-intent-recommend');
  const reasonEl = document.getElementById('today-intent-reason');
  const alternate = getIntentAlternate(mode);
  const alternateBtn = document.getElementById('today-intent-alternate');
  if (!row || !reasonEl || !alternateBtn) return;
  row.dataset.mode = mode;
  reasonEl.textContent = reason;
  alternateBtn.textContent = alternate.label;
  alternateBtn.dataset.mode = alternate.mode;
  row.hidden = false;
}

function showIntentHandoff(mode, reason) {
  const id = mode === 'liuyao' ? 'liuyao-intent-handoff' : 'decision-intent-handoff';
  const banner = document.getElementById(id);
  if (!banner) return;
  const textEl = banner.querySelector('.intent-handoff-text');
  const altBtn = banner.querySelector('[data-handoff-alt]');
  const alternate = getIntentAlternate(mode);
  if (textEl) textEl.textContent = reason;
  if (altBtn) {
    altBtn.textContent = alternate.label;
    altBtn.dataset.mode = alternate.mode;
  }
  banner.dataset.mode = mode;
  banner.hidden = false;
}

function closeIntentHandoff(mode = null) {
  document.querySelectorAll('.intent-handoff-banner').forEach(banner => {
    if (mode === null || banner.dataset.mode === mode) banner.hidden = true;
  });
}

function submitTodayIntent(forceMode = null, forcedQuestion = null) {
  const input = document.getElementById('today-intent-input');
  const errorEl = document.getElementById('today-intent-error');
  const question = forcedQuestion?.trim() || input?.value?.trim() || '';
  if (!question) {
    if (errorEl) {
      errorEl.textContent = '先寫下一句想問的事，或點上方生活痛點快選。';
      errorEl.hidden = false;
    }
    input?.focus();
    return;
  }
  if (errorEl) errorEl.hidden = true;
  const { mode, reason } = forceMode ? { mode: forceMode, reason: forceMode === 'liuyao' ? '已改為文王六爻，帶入剛才的問題。' : '已改為梅花快占，帶入剛才的問題。' } : recommendEngine(question);
  showIntentRecommendation(mode, reason);
  applyIntentToForm(mode, question);
  showIntentHandoff(mode, reason);
  switchMode(mode);
  track('intent_route', { mode, length: question.length });
  toast(mode === 'liuyao' ? '已為你選用文王六爻，問題與場景已帶入' : '已為你選用梅花快占，問題已帶入', 'success');
}

function initTodayIntent() {
  const input = document.getElementById('today-intent-input');
  const goBtn = document.getElementById('today-intent-go');
  const errorEl = document.getElementById('today-intent-error');
  const alternateBtn = document.getElementById('today-intent-alternate');

  goBtn?.addEventListener('click', () => submitTodayIntent());
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitTodayIntent();
    }
  });
  input?.addEventListener('input', () => {
    if (errorEl && !errorEl.hidden) errorEl.hidden = true;
    document.getElementById('today-intent-recommend')?.setAttribute('hidden', '');
  });

  document.querySelectorAll('[data-intent]').forEach(chip => {
    chip.addEventListener('click', () => {
      const question = INTENT_CHIP_QUESTIONS[chip.dataset.intent] || '';
      if (input) input.value = question;
      document.querySelectorAll('[data-intent]').forEach(c => c.classList.toggle('active', c === chip));
      if (errorEl) errorEl.hidden = true;
      const { mode, reason } = recommendEngine(question);
      showIntentRecommendation(mode, reason);
    });
  });

  alternateBtn?.addEventListener('click', () => {
    const current = document.getElementById('today-intent-recommend')?.dataset.mode;
    const mode = alternateBtn.dataset.mode || (current ? getIntentAlternate(current).mode : 'decision');
    submitTodayIntent(mode);
  });

  document.querySelectorAll('.intent-handoff-banner').forEach(banner => {
    banner.querySelector('[data-handoff-alt]')?.addEventListener('click', (e) => {
      const nextMode = e.currentTarget.dataset.mode;
      const question = document.getElementById('today-intent-input')?.value?.trim()
        || document.getElementById('ly-question')?.value?.trim()
        || document.getElementById('div-question')?.value?.trim()
        || '';
      closeIntentHandoff();
      if (question) {
        // 手動帶入原問題，避免依賴今日輸入框是否仍保留值
        const targetMode = nextMode || 'decision';
        const { reason } = targetMode === 'liuyao'
          ? { reason: '已改為文王六爻，帶入剛才的問題。' }
          : { reason: '已改為梅花快占，帶入剛才的問題。' };
        showIntentRecommendation(targetMode, reason);
        applyIntentToForm(targetMode, question);
        showIntentHandoff(targetMode, reason);
        switchMode(targetMode);
        track('intent_route', { mode: targetMode, length: question.length });
      }
    });
    banner.querySelector('[data-handoff-close]')?.addEventListener('click', () => {
      banner.hidden = true;
    });
  });
}

function showCard(card) {
  const area = document.getElementById('card-area');
  if (!area) return;

  // 每日簽到顯示
  const vibe = getDailyVibe();
  const checkedIn = hasCheckedIn();
  const vibeHTML = `
    <div class="vibe-drop ${checkedIn ? 'checked-in' : ''}" id="vibe-drop">
      <div class="vibe-color-dot" style="background:${vibe.color.hex}"></div>
      <div class="vibe-info">
        <div class="vibe-color">今日幸運色：${vibe.color.name} <span style="font-size:0.75rem;color:var(--text-muted)">${vibe.color.desc}</span></div>
        <div class="vibe-energy">今日能量關鍵字：<strong style="color:var(--accent)">${vibe.energy}</strong></div>
        ${vibe.personalized && vibe.dailyTip ? `<div class="vibe-tip">${icon('sparkles', 13)} ${escapeHtml(vibe.dailyTip)}</div>` : ''}
      </div>
      ${!checkedIn ? `<button class="vibe-checkin-btn" id="vibe-checkin-btn" onclick="handleVibeCheckIn()">簽到 ✓</button>` : '<div class="vibe-checked-in">✓ 已簽到</div>'}
    </div>
  `;

  // 晨間特別標題
  const hour = new Date().getHours();
  const isMorning = hour >= 6 && hour < 12;
  const morningBadge = isMorning ? `<div class="card-morning-badge">${icon('sun', 14)} 今日晨間氣場</div>` : '';

  // 個人化稱呼
  const personalGreeting = getPersonalGreeting();

  // 今日老黃曆（農曆、干支、節氣、宜/忌）
  const lunarHTML = buildTodayLunarBlock();

  area.innerHTML = `
    <div class="energy-card">
      ${vibeHTML}
      ${morningBadge}
      ${personalGreeting ? `<div class="personal-greeting">${personalGreeting}</div>` : ''}
      <div class="card-period">${card.period}</div>
      <div class="card-title">${card.title}</div>
      <div class="card-text">${card.text}</div>
      <div class="card-action">${card.action ? '↳ ' + card.action : ''}</div>
      <div class="energy-card-actions">
        <button class="refresh-btn" id="card-refresh">↺ 換一張</button>
        <button type="button" class="refresh-btn energy-share-btn" id="card-share-btn">${icon('image', 14)} 限動圖卡</button>
      </div>
    </div>
    ${lunarHTML}
  `;
  currentResult = { card };
  latestEnergySnapshot = { card, vibe, mingStar: getActiveMingStar() };
}

/**
 * 產生「今日能量卡」專屬 9:16 IG 限動圖卡（1080 × 1920）
 */
async function generateEnergyShareCard() {
  const snap = latestEnergySnapshot;
  if (!snap?.card) {
    toast('請先抽取今日能量卡', 'warn');
    return;
  }

  const shareBtn = document.getElementById('card-share-btn');
  const { card, vibe, mingStar } = snap;
  const starBadge = mingStar
    ? `<div style="display:inline-flex;align-items:center;gap:12px;padding:12px 28px;border:1.5px solid rgba(201,168,76,0.45);border-radius:999px;font-size:28px;color:#c9a84c;letter-spacing:4px;margin-bottom:36px;">✦ ${escapeCardHtml(mingStar)}坐命</div>`
    : '';
  const colorChip = vibe?.color
    ? `
      <div style="display:inline-flex;align-items:center;gap:18px;padding:16px 32px;background:#141311;border:1.5px solid #2a2825;border-radius:999px;margin-bottom:44px;">
        <span style="width:24px;height:24px;border-radius:50%;background:${escapeCardHtml(vibe.color.hex || '#c9a84c')};display:inline-block;"></span>
        <span style="font-size:28px;color:#f0ede6;">幸運色：${escapeCardHtml(vibe.color.name)}</span>
        <span style="font-size:26px;color:#c9a84c;">・${escapeCardHtml(vibe.energy || '')}</span>
      </div>
    `
    : '';
  const dailyTipHtml = vibe?.personalized && vibe?.dailyTip
    ? `<div style="font-size:28px;color:#c9a84c;line-height:1.75;max-width:820px;margin-top:34px;padding:18px 28px;border:1px solid rgba(201,168,76,0.28);border-radius:16px;background:rgba(201,168,76,0.06);">${escapeCardHtml(vibe.dailyTip)}</div>`
    : '';

  const bodyHtml = `
    ${starBadge}
    ${colorChip}
    <div style="font-size:30px;color:#9c968c;letter-spacing:8px;margin-bottom:18px">${escapeCardHtml(card.period || '')}</div>
    <div style="font-size:92px;font-weight:bold;color:#c9a84c;margin-bottom:36px;letter-spacing:0.08em;line-height:1.2;">${escapeCardHtml(card.title)}</div>
    <div style="width:520px;height:1.5px;background:#2a2825;margin-bottom:44px"></div>
    <div style="font-size:40px;color:#f0ede6;line-height:1.9;max-width:860px;margin-bottom:36px">${escapeCardHtml(card.text)}</div>
    ${card.action ? `<div style="font-size:32px;color:#9c968c;line-height:1.7;max-width:820px">↳ ${escapeCardHtml(card.action)}</div>` : ''}
    ${dailyTipHtml}
  `;

  await renderAndShowStoryCard({
    shareBtn,
    eyebrow: '今日能量指引',
    bodyHtml,
    footerLabel: mingStar ? `玄機決策所 · ${mingStar}星專屬` : '玄機決策所 · 今日能量卡',
    filename: `今日能量卡_${Date.now()}.png`,
    // v5.4：依命宮主星套用五行微光邊框與角飾
    mingStar,
    onSuccess: () => track('card_download', { mode: 'energy_card', cardId: card.id })
  });
}

/**
 * 建立「今日老黃曆」精簡區塊
 * 顯示：農曆日期、年月日干支、時辰干支、節氣、今日宜 / 忌
 * @returns {string} HTML 字串（取得失敗時回傳空字串，不阻斷主流程）
 */
function buildTodayLunarBlock() {
  let lunar = null;
  try {
    lunar = getTodayLunarInfo();
  } catch (e) {
    console.warn('[app] 今日老黃曆取得失敗：', e);
    return '';
  }
  if (!lunar) return '';

  const yi = Array.isArray(lunar.yi) ? lunar.yi : [];
  const ji = Array.isArray(lunar.ji) ? lunar.ji : [];

  return `
    <div class="today-lunar" role="region" aria-label="今日老黃曆">
      <div class="today-lunar-header">
        <span class="today-lunar-title">${icon('calendar', 14)} 今日老黃曆</span>
        <span class="today-lunar-term">${escapeHtml(lunar.term || '—')}</span>
      </div>
      <div class="today-lunar-main">${escapeHtml(lunar.lunarFullText || '—')}</div>
      <div class="today-lunar-gz">
        <span>${escapeHtml(lunar.yearGanZhi || '—')}年</span>
        <span>${escapeHtml(lunar.monthGanZhi || '—')}月</span>
        <span>${escapeHtml(lunar.dayGanZhi || '—')}日</span>
        <span>${escapeHtml(lunar.hourGanZhi || '—')}時</span>
      </div>
      <div class="today-lunar-yiji">
        <div class="today-lunar-row">
          <span class="today-lunar-key key-yi">宜</span>
          <span class="today-lunar-val">${yi.length ? escapeHtml(yi.slice(0, 6).join('、')) : '—'}</span>
        </div>
        <div class="today-lunar-row">
          <span class="today-lunar-key key-ji">忌</span>
          <span class="today-lunar-val">${ji.length ? escapeHtml(ji.slice(0, 6).join('、')) : '—'}</span>
        </div>
      </div>
      ${lunar.festival ? `<div class="today-lunar-festival">${icon('sparkles', 14)} ${escapeHtml(lunar.festival)}</div>` : ''}
    </div>
  `;
}

// 個人化稱呼：根據當前人物的命宮主星生成問候語
function getPersonalGreeting() {
  const profile = getCurrentProfile();
  const star = profile?.mingStar || userBirthData?.mingStar;
  if (!star) return '';
  const traits = STAR_TRAITS[star];
  if (!traits) return '';

  const greetings = [
    `【${star}坐命】的專屬決策所，今日來了`,
    `今日的${star}星人，準備好遇見今天的卦象了`,
    `${star}人專屬的時空能量場，歡迎回來`,
  ];
  const idx = (new Date().getDate() + star.charCodeAt(0)) % greetings.length;
  return greetings[idx];
}

// ===== 主星認領 Modal =====
// 建立 Modal DOM（懶載，只建立一次）
function ensureClaimModal() {
  if (document.getElementById('claim-modal')) return;
  const modal = document.createElement('div');
  modal.id = 'claim-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', '認領你的命宮主星');
  modal.innerHTML = `
    <div class="modal-overlay" id="claim-overlay"></div>
    <div class="modal-content">
      <div class="modal-header">
        <div class="modal-icon">${icon('sparkles', 24)}</div>
        <h2>認領你的命宮主星</h2>
        <p class="modal-subtitle">解鎖專屬於你的性格底色，從此每次占卜都有雙引擎護航</p>
        <button type="button" class="modal-close claim-modal-close" id="claim-modal-close" aria-label="關閉">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label class="form-label">出生年份</label>
          <input type="number" id="claim-year" placeholder="如 1990" min="1900" max="2026">
        </div>
        <div class="form-group">
          <label class="form-label">出生月份</label>
          <input type="number" id="claim-month" placeholder="1-12" min="1" max="12">
        </div>
        <div class="form-group">
          <label class="form-label">出生日期</label>
          <input type="number" id="claim-day" placeholder="1-31" min="1" max="31">
        </div>
        <div class="form-group">
          <label class="form-label">出生時辰（24小時制）</label>
          <input type="number" id="claim-hour" placeholder="如 8" min="0" max="23">
          <div class="form-hint">子時=23 / 丑時=1 / 寅時=3 / 卯時=5 / 辰時=7<br>巳時=9 / 午時=11 / 未時=13 / 申時=15 / 酉時=17<br>戌時=19 / 亥時=21</div>
        </div>
        <button class="btn-primary" id="claim-submit">解鎖我的主星</button>
        <button class="btn-secondary" id="claim-skip" style="margin-top:8px">稍後再說</button>
      </div>
      <div class="modal-result hidden" id="claim-result">
        <div class="result-star-icon">${icon('sparkles', 24)}</div>
        <div class="result-star-name" id="result-star-name"></div>
        <div class="result-star-type" id="result-star-type"></div>
        <div class="result-star-desc" id="result-star-desc"></div>
        <div class="result-star-strength" id="result-star-strength"></div>
        <button class="btn-primary" id="claim-close">開始使用</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  // 事件綁定
  document.getElementById('claim-skip')?.addEventListener('click', closeClaimModal);
  document.getElementById('claim-overlay')?.addEventListener('click', closeClaimModal);
  document.getElementById('claim-modal-close')?.addEventListener('click', closeClaimModal);
  document.getElementById('claim-submit')?.addEventListener('click', handleClaimSubmit);
  document.getElementById('claim-close')?.addEventListener('click', () => {
    closeClaimModal();
    // 認領主星完成後立刻重抽並覆寫今日專屬卡片，同時移除認領入口鈕
    const freshCard = getCurrentCard();
    showCard(freshCard);
    saveTodayCard(freshCard);
    document.querySelector('.claim-entry-btn')?.remove();
  });
}

function openClaimModal() {
  ensureClaimModal();
  document.getElementById('claim-modal').classList.add('open');
  document.getElementById('claim-result').classList.add('hidden');
  document.getElementById('claim-result').previousElementSibling?.classList.remove('hidden');
}

function closeClaimModal() {
  document.getElementById('claim-modal')?.classList.remove('open');
}

function handleClaimSubmit() {
  const rawYear = parseInt(document.getElementById('claim-year').value, 10);
  const rawMonth = parseInt(document.getElementById('claim-month').value, 10);
  const rawDay = parseInt(document.getElementById('claim-day').value, 10);
  // 早子時（0 時）不可被 `|| 8` 吃掉：NaN 才回退預設值
  const rawHour = parseInt(document.getElementById('claim-hour').value, 10);
  const hour = Number.isNaN(rawHour) ? 8 : rawHour;

  if (Number.isNaN(rawYear) || Number.isNaN(rawMonth) || Number.isNaN(rawDay)) {
    toast('請填寫完整的出生日期', 'error');
    return;
  }
  if (rawMonth < 1 || rawMonth > 12 || rawDay < 1 || rawDay > 31 || hour < 0 || hour > 23) {
    toast('出生日期或時辰格式不正確（時辰需為 0-23）', 'error');
    return;
  }

  const year = rawYear;
  const month = rawMonth;
  const day = rawDay;

  try {
    const result = castZiwei(year, month, day, hour);
    const mingStar = result.mingStar || '天同';
    const mingStars = result.mingStars || [];
    const traits = STAR_TRAITS[mingStar];

    // 保存到 localStorage
    saveUserBirthData({ year, month, day, hour }, mingStar, mingStars);
    userBirthData = { year, month, day, hour, mingStar, mingStars };

    // 顯示結果
    document.getElementById('result-star-name').textContent = `你是【${mingStar}】星人`;
    document.getElementById('result-star-type').textContent = `性格類型：${traits?.type || '未知'}`;
    document.getElementById('result-star-desc').textContent = traits?.desc || '';
    document.getElementById('result-star-strength').textContent = `核心優勢：${traits?.strength || '待探索'} · 成長功課：${traits?.weakness || '待發現'}`;

    document.getElementById('claim-result').classList.remove('hidden');
    document.querySelector('.modal-body > .form-group')?.parentElement?.classList.add('hidden');
    document.querySelector('.modal-body > button')?.parentElement?.classList.add('hidden');

    // 添加「查看完整人格卡」按鈕（先移除舊按鈕，避免重複建立）
    const descEl = document.getElementById('result-star-desc');
    if (descEl) {
      document.getElementById('claim-archetype-btn')?.remove();
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'claim-archetype-btn';
      btn.className = 'btn-primary';
      btn.style.cssText = 'margin-top:12px';
      btn.innerHTML = `${icon('sparkles', 15)} 查看完整人格卡`;
      btn.onclick = () => { closeClaimModal(); showArchetypeCard(mingStar); };
      descEl.insertAdjacentElement('afterend', btn);
    }
  } catch (e) {
    console.error('排盤失敗:', e);
    toast('排盤失敗，請檢查日期是否正確', 'error');
  }
}

// 顯示認領按鈕（當沒有認領過時，在今日面板顯示引導）
function showClaimButtonIfNeeded() {
  if (userBirthData) return; // 已經認領過
  const cardArea = document.getElementById('card-area');
  if (!cardArea) return;

  // 在 energy-card 後面加一個認領入口
  const existingBtn = cardArea.querySelector('.claim-entry-btn');
  if (existingBtn) return;

  const btn = document.createElement('button');
  btn.className = 'claim-entry-btn btn-secondary';
  btn.innerHTML = `${icon('sparkles', 15)} 認領你的命宮主星，解鎖專屬每日能量卡`;
  btn.style.cssText = 'margin-top:12px; width:100%; font-size:0.85rem; border: 1px solid var(--accent); color: var(--accent);';
  btn.addEventListener('click', openClaimModal);
  cardArea.appendChild(btn);
}

// ===== 決策模式 =====
/**
 * 帶入「當下」年月日時到梅花時間起卦欄位
 * @param {boolean} force true=強制覆寫（按鈕點擊），false=僅在欄位為空時填入
 */
function fillMeihuaCurrentTime(force = false) {
  const now = new Date();
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el && (force || !el.value)) el.value = val;
  };
  set('input-year', now.getFullYear());
  set('input-month', now.getMonth() + 1);
  set('input-day', now.getDate());
  set('input-hour', now.getHours());
  updateMeihuaTimeSummary();
}

/**
 * 更新梅花起卦時間摘要（#mh-time-summary）
 * 例：起卦時間：2026/12/6 08 時（點此自訂）
 */
function updateMeihuaTimeSummary() {
  const summary = document.getElementById('mh-time-summary');
  if (!summary) return;
  const year = document.getElementById('input-year')?.value;
  const month = document.getElementById('input-month')?.value;
  const day = document.getElementById('input-day')?.value;
  const hour = document.getElementById('input-hour')?.value;
  if (!year || !month || !day) {
    summary.textContent = '起卦時間：自動帶入當下時辰（點此自訂）';
    return;
  }
  const hh = hour === '' || hour === undefined ? '--' : String(hour).padStart(2, '0');
  summary.textContent = `起卦時間：${year}/${month}/${day} ${hh} 時（點此自訂）`;
}

function initDecisionMode() {
  const form = document.getElementById('decision-form');
  if (!form) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    handleDivination();
  });

  const clearBtn = document.getElementById('decision-clear');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      document.getElementById('result-area').innerHTML = `
        <div class="empty-state" data-empty-state="meihua">
          <div class="empty-state-icon" aria-hidden="true">✦</div>
          <div class="empty-state-title">尚未起卦</div>
          <div class="empty-state-desc">直接用當下時辰起一卦，3 秒看見方向；也可以輸入問題再起卦。</div>
          <div class="empty-state-actions">
            <button type="button" class="btn-primary" data-empty-action="meihua-now">直接用當下時辰起一卦</button>
            <button type="button" class="btn-secondary" data-empty-action="meihua-form">輸入我的問題</button>
          </div>
        </div>`;
      bindEmptyStateActions();
      clearMeihuaFieldError(['input-year', 'input-month', 'input-day', 'input-hour', 'input-num-a', 'input-num-b', 'input-text']);
      currentResult = null;
    });
  }

  // 預設帶入當下年月日時（用戶仍可自行修改）
  fillMeihuaCurrentTime();

  // 時間欄位變更 → 同步更新收合摘要文字
  ['input-year', 'input-month', 'input-day', 'input-hour'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', updateMeihuaTimeSummary);
  });

  // 「帶入當下時辰」：強制覆寫為最新時間
  const useNowBtn = document.getElementById('mh-use-now');
  if (useNowBtn) {
    useNowBtn.addEventListener('click', () => {
      fillMeihuaCurrentTime(true);
      const now = new Date();
      toast(`已帶入當下時辰：${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()} ${now.getHours()} 時`, 'info');
    });
  }

  // 快選提問晶片：1 點即填入場景 + 問題（零填表起卦）
  document.querySelectorAll('[data-target="meihua"] .quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const scenario = chip.dataset.scenario;
      const question = chip.dataset.question;
      const scenarioEl = document.getElementById('scenario-select');
      const questionEl = document.getElementById('div-question');
      if (scenario && scenarioEl) scenarioEl.value = scenario;
      if (question && questionEl) questionEl.value = question;
      // 標記選取態
      chip.parentElement?.querySelectorAll('.quick-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
    });
  });

  // 隨機報兩數（1–99）：一鍵填入並清除錯誤態
  const randomNumsBtn = document.getElementById('mh-random-nums');
  const aEl = document.getElementById('input-num-a');
  const bEl = document.getElementById('input-num-b');
  randomNumsBtn?.addEventListener('click', () => {
    if (aEl) aEl.value = String(1 + Math.floor(Math.random() * 99));
    if (bEl) bEl.value = String(1 + Math.floor(Math.random() * 99));
    clearMeihuaFieldError(['input-num-a', 'input-num-b']);
    toast('已隨機報出兩個數字，可直接起卦', 'info');
  });

  // 即時防呆：輸入後立即清除對應欄位的錯誤態
  ['input-num-a', 'input-num-b', 'input-text', 'input-year', 'input-month', 'input-day', 'input-hour'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => clearMeihuaFieldError([id]));
  });

  bindEmptyStateActions();

  // 0.8 秒長按聚氣起卦（仍完全相容一般輕點）
  const castBtn = document.getElementById('mh-cast-btn');
  if (castBtn) {
    let holdTimer = null;
    let holdCompleted = false;
    const cancelHold = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      castBtn.classList.remove('holding');
    };
    castBtn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      holdCompleted = false;
      castBtn.classList.add('holding');
      if (navigator.vibrate) navigator.vibrate(10);
      holdTimer = setTimeout(() => {
        holdCompleted = true;
        castBtn.classList.remove('holding');
        Sound.play('tick');
        if (navigator.vibrate) navigator.vibrate([15, 30, 15]);
        handleDivination();
      }, 800);
    });
    castBtn.addEventListener('pointerup', cancelHold);
    castBtn.addEventListener('pointerleave', cancelHold);
    castBtn.addEventListener('pointercancel', cancelHold);
    castBtn.addEventListener('click', (e) => {
      if (holdCompleted) {
        e.preventDefault();
        holdCompleted = false;
      }
    });
  }
}

function markMeihuaFieldError(ids, message) {
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.classList.add('has-error');
      el.setAttribute('aria-invalid', 'true');
    }
  });
  const errorId = ids.includes('input-text') ? 'mh-text-error'
    : ids.some(id => ['input-year', 'input-month', 'input-day', 'input-hour'].includes(id)) ? 'mh-time-error'
    : 'mh-number-error';
  const errorEl = document.getElementById(errorId);
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.hidden = false;
  }
  if (errorId === 'mh-time-error') {
    const details = document.getElementById('mh-time-details');
    if (details) details.open = true;
  }
}

function clearMeihuaFieldError(ids) {
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.classList.remove('has-error');
      el.removeAttribute('aria-invalid');
    }
  });
  if (ids.includes('input-text')) {
    const el = document.getElementById('mh-text-error');
    if (el) el.hidden = true;
  }
  if (ids.some(id => ['input-num-a', 'input-num-b'].includes(id))) {
    const el = document.getElementById('mh-number-error');
    if (el) el.hidden = true;
  }
  if (ids.some(id => ['input-year', 'input-month', 'input-day', 'input-hour'].includes(id))) {
    const el = document.getElementById('mh-time-error');
    if (el) el.hidden = true;
  }
}

function bindEmptyStateActions() {
  const area = document.getElementById('result-area');
  if (!area || area.dataset.emptyDelegated === '1') return;
  area.dataset.emptyDelegated = '1';
  area.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-empty-action]');
    if (!btn) return;
    const action = btn.dataset.emptyAction;
    if (action === 'meihua-now') {
      const timeRadio = document.getElementById('type-time');
      if (timeRadio) {
        timeRadio.checked = true;
        timeRadio.dispatchEvent(new Event('change', { bubbles: true }));
      }
      fillMeihuaCurrentTime(true);
      handleDivination();
    } else if (action === 'meihua-form') {
      document.getElementById('div-question')?.focus();
    }
  });
}

function handleDivination() {
  const type = document.querySelector('input[name="div-type"]:checked')?.value;
  const scenario = document.querySelector('#scenario-select')?.value || 'career';

  let input;

  if (type === 'time') {
    const year = parseInt(document.getElementById('input-year').value);
    const month = parseInt(document.getElementById('input-month').value);
    const day = parseInt(document.getElementById('input-day').value);
    const hour = parseInt(document.getElementById('input-hour').value);
    const missing = [
      Number.isInteger(year) && year >= 1900 ? null : 'input-year',
      Number.isInteger(month) && month >= 1 && month <= 12 ? null : 'input-month',
      Number.isInteger(day) && day >= 1 && day <= 31 ? null : 'input-day'
    ].filter(Boolean);
    if (missing.length) {
      markMeihuaFieldError(missing, `請填寫完整的日期：${missing.map(id => ({ 'input-year': '年', 'input-month': '月', 'input-day': '日' }[id])).join('、')}。`);
      toast('請填寫完整的日期時間', 'error');
      return;
    }
    input = { type: 'time', year, month, day, hour: Number.isInteger(hour) ? hour : 0 };

  } else if (type === 'number') {
    const a = parseInt(document.getElementById('input-num-a').value);
    const b = parseInt(document.getElementById('input-num-b').value);
    const invalidA = !Number.isInteger(a) || a < 1;
    const invalidB = !Number.isInteger(b) || b < 1;
    if (invalidA || invalidB) {
      markMeihuaFieldError([invalidA ? 'input-num-a' : null, invalidB ? 'input-num-b' : null].filter(Boolean),
        `請填入兩個正整數：${invalidA ? '第一個數字' : ''}${invalidA && invalidB ? '、' : ''}${invalidB ? '第二個數字' : ''}未填或格式不正確。`);
      toast('請填寫兩個正確的數字', 'error');
      return;
    }
    input = { type: 'number', a, b };

  } else if (type === 'text') {
    const text = document.getElementById('input-text').value.trim();
    if (!text) {
      markMeihuaFieldError(['input-text'], '請輸入一句想問的話，再做字數起卦。');
      toast('請輸入文字', 'error');
      return;
    }
    input = { type: 'text', text };
  }

  clearMeihuaFieldError(['input-year', 'input-month', 'input-day', 'input-num-a', 'input-num-b', 'input-text']);
  const result = divinate(input);
  if (!result) return;

  currentResult = { ...result, scenario };
  const isGood = getAuspicious(result.hexagram, result.tiyong, scenario) === 'good';
  const saying = getSaying(scenario, isGood);

  track('divination', {
    engine: 'meihua',
    method: result.method,
    hexagram: result.hexagram.name,
    auspicious: isGood ? 'good' : 'bad',
    scenario
  });

  renderDivinationResult(result, saying, scenario);
  addRecord({
    mode: '梅花易數',
    method: result.method,
    hexagram: result.hexagram.name,
    scenario,
    auspicious: isGood ? '吉' : '凶',
    tiyong: result.tiyong.relation,
    profileNickname: getCurrentProfile()?.nickname || null
  });
}

/**
 * 渲染梅花易數起卦結果
 * @param {object} result 起卦結果
 * @param {object} saying 籤言
 * @param {string} scenario 場景（career/love/consumption/health/study/general）
 */
async function renderDivinationResult(result, saying, scenario = 'career') {
  const area = document.getElementById('result-area');
  if (!area) return;

  // 2.5 秒起卦儀式動畫
  area.innerHTML = `
    <div class="divination-ritual">
      <div class="ritual-symbols">
        <div class="ritual-symbol s1">☰</div>
        <div class="ritual-symbol s2">☱</div>
        <div class="ritual-symbol s3">☲</div>
        <div class="ritual-symbol s4">☳</div>
        <div class="ritual-symbol s5">☴</div>
        <div class="ritual-symbol s6">☵</div>
        <div class="ritual-symbol s7">☶</div>
        <div class="ritual-symbol s8">☷</div>
      </div>
      <div class="ritual-glow"></div>
      <div class="ritual-text">靜心起卦中…</div>
    </div>
  `;

  await new Promise(resolve => setTimeout(resolve, 700));

  const { hexagram, upperTrigram, lowerTrigram, movingLine, movingLineText, tiyong, hugua, biangua, sequence } = result;

  const linesHTML = sequence.map(line => {
    const color = line.moving ? 'var(--cinnabar, #b83b3b)' : (line.yang ? 'var(--accent)' : 'var(--text-muted)');
    return `<span class="yao" style="color:${color}">${renderYaoSvg(!!line.yang, !!line.moving, { width: 72, height: 14, color })}</span>`;
  }).join('');

  const mainLines = (hexagram.bits || '').split('').map(c => c === '1');
  const mainUnicode = getHexagramUnicode(hexagram.bits || '');
  const mainSvg = mainLines.length === 6
    ? renderHexagramSvg(mainLines, { movingLines: [movingLine], width: 64, height: 76 })
    : `${upperTrigram.symbol} / ${lowerTrigram.symbol}`;

  let bianguaSymbolBlock = '';
  if (biangua && biangua.bits) {
    const bianLines = biangua.bits.split('').map(c => c === '1');
    const bianUnicode = getHexagramUnicode(biangua.bits);
    const bianSvg = renderHexagramSvg(bianLines, { width: 64, height: 76 });
    bianguaSymbolBlock = `
      <span class="hexagram-pair-arrow" aria-hidden="true">→</span>
      <div class="hexagram-pair-item changed">
        ${bianSvg}
        <div class="hexagram-pair-caption">變卦 · ${biangua.name}卦</div>
      </div>
    `;
  }

  // === 交叉解讀：梅花卦象 × 命宮主星 ===
  let crossReadingHTML = '';
  if (userBirthData && userBirthData.mingStar) {
    const cross = getCrossReading(hexagram.name, tiyong, userBirthData.mingStar);
    if (cross) {
      const crossAction = {
        '生': '趁勢而為：外部條件站在你這邊，主動出手',
        '比和': '保持平常心：雙方頻率一致，按原計畫推進',
        '剋': '先緩後動：強行推進只會招致反效果，先退一步'
      }[cross.relation] || '保持平常心';

      crossReadingHTML = `
        <div class="cross-reading-section">
          <div class="cross-reading-header">${icon('sparkles', 14)} 【${escapeHtml(cross.mingStar)}提醒】</div>
          <div class="cross-reading-type">${escapeHtml(cross.type)} · ${escapeHtml(cross.strength)}　<span style="color:var(--purple)">${escapeHtml(cross.relationLabel)}</span></div>
          <div class="cross-reading-text">${escapeHtml(cross.text)}</div>
          <div class="cross-reading-relation">
            今日卦象給你的功課：${escapeHtml(crossAction)}
          </div>
        </div>
      `;
    }
  }

  area.innerHTML = `
    <div class="result-card">
      <span class="result-seal-stamp" aria-hidden="true">卦成</span>
      <div class="hexagram-symbol hexagram-pair">
        <div class="hexagram-pair-item main">
          ${mainSvg}
          <div class="hexagram-pair-caption">本卦 · ${hexagram.name}卦</div>
        </div>
        ${bianguaSymbolBlock}
      </div>
      <div class="hexagram-name">${hexagram.name}卦</div>
      <div class="hexagram-meta">${hexagram.guaci}</div>

      <div class="yao-sequence">${linesHTML}</div>
      <div class="yao-labels">
        <span>六</span><span>五</span><span>四</span>
        <span>三</span><span>二</span><span>初</span>
      </div>

      <div class="moving-line">
        <span class="label">動爻</span>
        <span class="value">${movingLine}爻 — ${movingLineText}</span>
      </div>

      <div class="hexagram-detail">
        <div class="detail-row">
          <span class="label">上卦</span>
          <span class="value">${upperTrigram.name}（${upperTrigram.symbol}）${upperTrigram.nature}屬</span>
        </div>
        <div class="detail-row">
          <span class="label">下卦</span>
          <span class="value">${lowerTrigram.name}（${lowerTrigram.symbol}）${lowerTrigram.nature}屬</span>
        </div>
        <div class="detail-row highlight">
          <span class="label">體用</span>
          <span class="value">${tiyong.ti.name}（體）${tiyong.relation}${tiyong.yong.name}（用）— ${tiyong.judgment}</span>
        </div>
        <div class="detail-row">
          <span class="label">互卦</span>
          <span class="value">${hugua.name}，${hugua.upper.nature}上${hugua.lower.nature}下</span>
        </div>
        <div class="detail-row">
          <span class="label">變卦</span>
          <span class="value">${biangua ? biangua.name + '卦' : '無變爻'}</span>
        </div>
      </div>

      <div class="saying-section">
        <div class="saying-tone">【${saying.tone}】</div>
        <div class="saying-text">${saying.text}</div>
      </div>

      <div class="tiyong-desc">${tiyong.desc}</div>

      <div class="advice-section">
        <div class="advice-label">具體建議</div>
        <div class="advice-text">${tiyong.advice}</div>
      </div>

      ${crossReadingHTML}

      <button class="btn-secondary" onclick="openReflection(${Date.now()})" style="margin-top:12px">
        ↪ 記下這個決定 → 3天後回來複盤
      </button>

      <div class="feedback-section" id="feedback-section">
        <div class="feedback-label">這個卦象有戳中你嗎？</div>
        <div class="feedback-buttons">
          <button class="feedback-btn up" id="feedback-up" onclick="handleFeedback('up')">
            ${icon('thumbsUp', 15)} 有
          </button>
          <button class="feedback-btn down" id="feedback-down" onclick="handleFeedback('down')">
            ${icon('thumbsDown', 15)} 還好
          </button>
        </div>
        <div class="feedback-thanks hidden" id="feedback-thanks">謝謝你的回饋</div>
      </div>

      <div class="ai-prompt-section" data-target="meihua">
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
          <button type="button" class="btn-secondary ai-copy-only-btn" onclick="copyAiPrompt()" style="width:100%">
            ${icon('copy', 15)} 匯出卦盤到 ChatGPT / Gemini
          </button>
        </div>
        <details class="ai-prompt-preview" id="mh-prompt-preview">
          <summary>預覽完整卦盤文字</summary>
          <div class="ai-prompt-preview-body">
            <div class="ai-prompt-preview-meta">預覽為唯讀結構，點擊上方按鈕即可複製並貼至 ChatGPT / Gemini。</div>
            <textarea class="ai-prompt-preview-text" id="mh-prompt-preview-text" readonly rows="12"></textarea>
          </div>
        </details>
      </div>

      <button type="button" class="btn-secondary" id="mh-share-btn" onclick="generateShareCard()" style="margin-top:8px; width:100%">
        ${icon('image', 15)} 生成可分享圖卡
      </button>
    </div>
  `;

  // 填入預覽文字（非阻塞，失敗時靜默略過）
  fillPromptPreview('mh-prompt-preview-text', result, scenario);

  // 低摩擦：起卦後自動捲動至結果區（手機端立即看見卦象，不卡在上方表單）
  scrollToResultArea(area);

  // 「複製並開 ChatGPT / Gemini」直達按鈕
  area.querySelectorAll('[data-target="meihua"] .ai-quick-link').forEach((btn) => {
    btn.addEventListener('click', () => handleMeihuaAiQuickLink(btn.dataset.aiTarget));
  });

  // 記憶慣用 AI：同步單一主按鈕狀態（首次使用顯示雙選一，已記住則 3 鈕縮為 1 鈕）
  syncMeihuaPreferredAi(area.querySelector('[data-target="meihua"]'));

  Sound.play('stamp');
  if (navigator.vibrate) navigator.vibrate(15);
}

/**
 * 同步梅花面板的「記憶慣用 AI」單一主按鈕
 * @param {HTMLElement} sectionEl `.ai-prompt-section[data-target="meihua"]`
 */
function syncMeihuaPreferredAi(sectionEl) {
  if (!sectionEl) return;
  syncPreferredAiSection(sectionEl, {
    copyLabel: '一鍵複製完整卦盤',
    onPreferredAction: (pref) => {
      if (pref === 'copy') {
        window.copyAiPrompt();
      } else {
        handleMeihuaAiQuickLink(pref);
      }
    }
  });
}

/**
 * 平滑捲動至結果區
 * @param {HTMLElement} area 結果容器
 */
function scrollToResultArea(area) {
  if (!area || typeof area.scrollIntoView !== 'function') return;
  try {
    area.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (e) {
    // 老舊瀏覽器可能不支援 options 物件，退回基本呼叫
    try {
      area.scrollIntoView();
    } catch (e2) {
      console.warn('[app] 捲動至結果區失敗：', e2);
    }
  }
}

/**
 * 填入 Prompt 預覽文字
 * @param {string} textareaId
 * @param {object} result 起卦結果
 * @param {string} scenario 場景
 */
function fillPromptPreview(textareaId, result, scenario) {
  const ta = document.getElementById(textareaId);
  if (!ta) return;
  try {
    const prompt = buildPrompt({
      engine: 'meihua',
      result,
      scenario,
      question: document.getElementById('div-question')?.value?.trim() || ''
    });
    ta.value = prompt || '（完整卦盤產生失敗，請按匯出按鈕重試）';
  } catch (e) {
    console.warn('[app] 預覽文字產生失敗：', e);
    ta.value = '（完整卦盤產生失敗，請按匯出按鈕重試）';
  }
}

// ===== handleFeedback =====
// 說明：以下函式會被 HTML 內嵌 onclick 呼叫，必須掛載到 window，
// 否則點擊會出現「handleFeedback is not defined」而完全無作用（上市紅線 Bug）。
function handleFeedback(type) {
  const hex = currentResult?.hexagram?.name || 'unknown';
  const method = currentResult?.method || 'unknown';
  track('feedback', { feedback: type, hexagram: hex, method });

  document.getElementById('feedback-up')?.classList.add('hidden');
  document.getElementById('feedback-down')?.classList.add('hidden');
  document.getElementById('feedback-thanks')?.classList.remove('hidden');
  Sound.play(type === 'up' ? 'tick' : 'error');
}

function handleVibeCheckIn() {
  const ok = checkIn();
  if (ok) {
    const el = document.getElementById('vibe-drop');
    if (el) {
      el.classList.add('checked-in');
      const btn = el.querySelector('#vibe-checkin-btn');
      if (btn) btn.remove();
      const checked = document.createElement('div');
      checked.className = 'vibe-checked-in';
      checked.textContent = '✓ 已簽到';
      el.querySelector('.vibe-info')?.insertAdjacentElement('afterend', checked);
    }
    track('checkin', { energy: getDailyVibe().energy });
    Sound.play('tick');
    toast('簽到成功，連續 ' + getCheckInStreak() + ' 天', 'success');
  } else {
    toast('今天已經簽到過了', 'info');
  }
}

// 掛載全域（HTML inline onclick 依賴）
window.handleFeedback = handleFeedback;
window.handleVibeCheckIn = handleVibeCheckIn;

// ===== Decision Journal 3天後提醒 =====
function showReflectionReminder(reminder) {
  // 只在今日、決策或六爻面板顯示
  if (currentMode !== 'today' && currentMode !== 'decision' && currentMode !== 'liuyao') return;

  const panel = document.querySelector(`[data-panel="${currentMode}"]`);
  if (!panel) return;

  const existing = document.getElementById('reflection-reminder-banner');
  if (existing) return; // 只顯示一條

  const banner = document.createElement('div');
  banner.id = 'reflection-reminder-banner';
  banner.innerHTML = `
    <div class="reminder-banner">
      <div class="reminder-icon">${icon('calendar', 18)}</div>
      <div class="reminder-content">
        <div class="reminder-title">3天前你問了這個：</div>
        <div class="reminder-text">"${reminder.decisionText.slice(0, 50)}${reminder.decisionText.length > 50 ? '...' : ''}"</div>
        <div class="reminder-actions">
          <button class="reminder-btn yes" onclick="handleReflectionResult('${reminder.recordId}', true)">靈驗了 ✓</button>
          <button class="reminder-btn no" onclick="handleReflectionResult('${reminder.recordId}', false)">踩坑了 ×</button>
          <button class="reminder-btn later" onclick="snoozeReminder('${reminder.recordId}')">再緩緩</button>
        </div>
      </div>
      <button class="reminder-dismiss" onclick="dismissReminder()">✕</button>
    </div>
  `;

  const cardArea = panel.querySelector('#card-area') || panel.querySelector('.input-section');
  if (cardArea) {
    cardArea.insertAdjacentElement('beforebegin', banner);
  }
}

function handleReflectionResult(recordId, worked) {
  addReflection(parseInt(recordId), '', worked ? '靈驗了' : '踩坑了');
  dismissReminder();
  track('reflection_result', { recordId, worked });
}

function snoozeReminder(recordId) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);

  // 使用 storage.js 的資料層存取（先前誤用未匯出的 loadData/saveData，會拋 ReferenceError）
  const data = loadData();
  data.pendingReminders = (data.pendingReminders || []).map(r => {
    if (String(r.recordId) === String(recordId)) {
      return { ...r, remindAt: d.getTime() };
    }
    return r;
  });
  saveData(data);
  dismissReminder();
  toast('已延後至明天早上 9:00 再提醒你', 'info');
}

function dismissReminder() {
  document.getElementById('reflection-reminder-banner')?.remove();
}

window.handleReflectionResult = handleReflectionResult;
window.snoozeReminder = snoozeReminder;
window.dismissReminder = dismissReminder;

// ===== 渲染 Archetype 視覺卡 =====
function showArchetypeCard(starName, brightness, mutagen) {
  const data = ARCHETYPES[starName];
  if (!data) return;

  // === 亮度 × 四化 → 狀態描述 ===
  const BRIGHTNESS_DESC = {
    '廟': '力量充沛，能量完整釋放',
    '旺': '狀態良好，得地有力',
    '得': '有所得力，條件具備',
    '利': '中平狀態，需配合格局',
    '平': '普通狀態，力量一般',
    '不': '力量受限，需補足條件',
    '陷': '失位耗損，需謹慎應對'
  };
  const MUTAGEN_DESC = {
    '祿': '帶來加分與機會',
    '權': '帶來強化與動力',
    '科': '帶來名聲與榮耀',
    '忌': '帶來耗損與課題'
  };

  const brightDesc = brightness ? (BRIGHTNESS_DESC[brightness] || `亮度：${brightness}`) : null;
  const mutagenDesc = mutagen ? (MUTAGEN_DESC[mutagen] || `化${mutagen}`) : null;
  const stateTag = (brightDesc || mutagenDesc)
    ? `<div class="archetype-state-bar">
        ${brightDesc ? `<span class="state-tag state-${brightness}">${brightDesc}</span>` : ''}
        ${mutagenDesc ? `<span class="state-tag state-mutagen">${mutagenDesc}</span>` : ''}
       </div>`
    : '';

  const modal = document.createElement('div');
  modal.id = 'archetype-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', `${starName}人格卡`);
  modal.innerHTML = `
    <div class="modal-overlay" onclick="closeArchetypeCard()"></div>
    <div class="archetype-card">
      <button class="archetype-close" onclick="closeArchetypeCard()" aria-label="關閉">✕</button>
      <div class="archetype-header" style="background:linear-gradient(135deg, ${data.color}20, ${data.colorCodes[2]})">
        ${stateTag}
        <div class="archetype-symbol" style="font-size:4rem">${data.symbol}</div>
        <div class="archetype-name" style="color:${data.color}">【${starName}】</div>
        <div class="archetype-type">${data.archetype}</div>
        <div class="archetype-tagline">"${data.tagline}"</div>
      </div>
      <div class="archetype-body">
        <div class="archetype-section">
          <div class="as-label">核心優勢</div>
          <div class="as-value">${data.strength}</div>
        </div>
        <div class="archetype-section">
          <div class="as-label">成長功課</div>
          <div class="as-value growth">${data.growthTask}</div>
        </div>
        <div class="archetype-section">
          <div class="as-label">理想環境</div>
          <div class="as-value">${data.idealEnv}</div>
        </div>
        <div class="archetype-section avoid">
          <div class="as-label">避開</div>
          <div class="as-value">${data.avoid}</div>
        </div>
        <div class="archetype-quote">${data.quote}</div>
        <div class="archetype-colors">
          <div class="as-label">專屬色彩</div>
          <div class="color-chips">
            ${data.colorCodes.map(c => `<div class="color-chip" style="background:${c}" title="${c}"></div>`).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  setTimeout(() => modal.classList.add('open'), 10);
}

// 掛載全域（HTML inline onclick 與模組內直接呼叫皆依賴）
window.showArchetypeCard = showArchetypeCard;

function closeArchetypeCard() {
  const modal = document.getElementById('archetype-modal');
  if (modal) {
    modal.classList.remove('open');
    setTimeout(() => modal.remove(), 300);
  }
}

window.closeArchetypeCard = closeArchetypeCard;

// ===== 匯出完整卦盤給外部助手 =====
window.copyAiPrompt = async function() {
  if (!currentResult?.hexagram) {
    toast('請先起一卦再匯出', 'warn');
    return;
  }

  const scenario = document.getElementById('scenario-select')?.value || 'career';
  const question = document.getElementById('div-question')?.value?.trim() || '';
  const personaName = document.getElementById('persona-name')?.textContent?.trim() || '';

  const text = buildPrompt({
    engine: 'meihua',
    result: currentResult,
    scenario,
    question,
    personaName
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
    track('copy_ai_prompt', { engine: 'meihua', target: 'clipboard', hexagram: currentResult.hexagram.name, method: currentResult?.method });
    showAiNextCastBanner(document.querySelector('.ai-prompt-section[data-target="meihua"]'), 'meihua');
  } else {
    console.warn('剪貼簿複製失敗，改用備援方案');
    showPromptFallback(text);
  }
};

/**
 * 「複製並開 ChatGPT / Gemini」直達（低摩擦跨 App 追問）
 *
 * 點擊一次即完成「複製卦盤 + 開啟外部 AI」：
 *  - 複製成功 → Toast 提示 + 開啟外部頁（開啟後直接貼上即可續問）
 *  - 複製失敗 → 退回可選取的 Prompt 文字（確保不掉單），仍嘗試開啟外部頁
 *
 * @param {string} target 'chatgpt' | 'gemini'
 */
async function handleMeihuaAiQuickLink(target) {
  if (!getAiTargetUrl(target)) {
    toast('不支援的 AI 服務', 'error');
    return;
  }

  if (!currentResult?.hexagram) {
    toast('請先起一卦再匯出', 'warn');
    return;
  }

  const scenario = document.getElementById('scenario-select')?.value || 'career';
  const question = document.getElementById('div-question')?.value?.trim() || '';
  const personaName = document.getElementById('persona-name')?.textContent?.trim() || '';

  const text = buildPrompt({
    engine: 'meihua',
    result: currentResult,
    scenario,
    question,
    personaName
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
  track('copy_ai_prompt', { engine: 'meihua', hexagram: currentResult.hexagram.name, method: currentResult?.method, target });
  showAiNextCastBanner(document.querySelector('.ai-prompt-section[data-target="meihua"]'), 'meihua');
}

/**
 * 取得最近一次的交叉解讀（命宮主星 × 卦象），供紫微 Prompt 合參
 * @returns {object|null}
 */
function getLatestCrossReading() {
  const hex = currentResult?.hexagram;
  if (!hex || !userBirthData?.mingStar) return null;
  try {
    return getCrossReading(hex.name, currentResult?.tiyong, userBirthData.mingStar);
  } catch (e) {
    console.warn('[app] 交叉解讀產生失敗：', e);
    return null;
  }
}

/**
 * 取得最近一次起卦結果（梅花或六爻），供紫微 Prompt 雙引擎合參
 * @returns {object|null}
 */
function getLatestDivinationResult() {
  const r = currentResult;
  if (!r) return null;
  if (r.type === 'ziwei') return null;
  if (r.hexagram) return r;              // 梅花易數
  if (r.yaoList && r.hexagram) return r; // 六爻
  return null;
}

/**
 * 取得最近一卦的引擎類型
 * @returns {'meihua'|'liuyao'|null}
 */
function getLatestDivinationEngine() {
  const r = currentResult;
  if (!r || r.type === 'ziwei') return null;
  if (r.yaoList) return 'liuyao';
  if (r.hexagram) return 'meihua';
  return null;
}

/**
 * 複製文字到剪貼簿（含備援方案）
 * @param {string} text
 * @param {string} successMsg
 */
async function copyTextToClipboard(text, successMsg) {
  if (!text) {
    toast('文字產生失敗，請稍後再試', 'error');
    return;
  }
  // 統一剪貼簿降級：copyToClipboard 內含 Clipboard API → execCommand 兩段降級
  const ok = await copyToClipboard(text);
  if (ok) {
    toast(successMsg, 'success');
    track('copy_ai_prompt', { engine: 'ziwei', target: 'clipboard' });
  } else {
    console.warn('剪貼簿複製失敗，改用備援方案');
    showPromptFallback(text);
  }
}

/**
 * 備援方案：無法使用剪貼簿時，直接顯示可選取的 Prompt 文字
 * （確保使用者一定拿得到內容，不會卡在「複製失敗」）
 * @param {string} prompt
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

  const section = document.querySelector('.ai-prompt-section');
  (section || document.getElementById('result-area'))?.appendChild(box);

  // 自動選取，方便使用者直接複製
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, prompt.length);

  box.querySelector('.ai-prompt-fallback-close')?.addEventListener('click', () => box.remove());
  toast('已顯示完整卦盤文字，請手動複製', 'info');
}

// ===== IG 圖卡生成 =====
/**
 * HTML 轉義（防止使用者輸入注入到圖卡）
 */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

window.generateShareCard = async function() {
  if (!currentResult?.hexagram) {
    toast('請先起一卦再產生圖卡', 'warn');
    return;
  }

  // Loading 鎖：避免使用者連點造成重複生成
  // 注意：按鈕內含 Lucide SVG 圖示，必須以 innerHTML 保存／還原，
  //       若用 textContent 會把 <svg> 圖示一併吃掉（圖卡生成後按鈕變成純文字）。
  const shareBtn = document.getElementById('mh-share-btn');
  const shareBtnHtml = shareBtn ? shareBtn.innerHTML : '';
  if (shareBtn) {
    shareBtn.disabled = true;
    shareBtn.setAttribute('aria-busy', 'true');
    shareBtn.innerHTML = '圖卡繪製中…';
  }

  try {
    await doGenerateShareCard();
  } finally {
    if (shareBtn) {
      shareBtn.disabled = false;
      shareBtn.setAttribute('aria-busy', 'false');
      shareBtn.innerHTML = shareBtnHtml || `${icon('image', 15)} 生成可分享圖卡`;
    }
  }
};

/**
 * 梅花快占 9:16 IG 限動圖卡繪製實作（1080 × 1920）
 */
async function doGenerateShareCard() {
  const hexName = escapeHtml(currentResult.hexagram.name || '卦');
  const mainLines = (currentResult.hexagram.bits || '').split('').map(c => c === '1');
  const hexSvg = mainLines.length === 6
    ? renderHexagramSvg(mainLines, { movingLines: [currentResult.movingLine], width: 170, height: 200 })
    : `<div style="font-size:80px">${escapeHtml(currentResult.upperTrigram?.symbol || '☰')} / ${escapeHtml(currentResult.lowerTrigram?.symbol || '☰')}</div>`;
  const tiyong = escapeHtml(currentResult.tiyong?.relation || '');
  const guaci = escapeHtml(currentResult.guaci || '');
  const sayingText = escapeHtml(document.querySelector('.saying-text')?.textContent || '');
  const sayingTone = escapeHtml(document.querySelector('.saying-tone')?.textContent || '');
  const question = document.getElementById('div-question')?.value?.trim() || '';

  const bodyHtml = `
    ${question ? `<div style="font-size:30px;color:#9c968c;max-width:840px;margin-bottom:36px;line-height:1.6;">問：「${escapeCardHtml(question)}」</div>` : ''}
    <div style="margin-bottom:32px">${hexSvg}</div>
    <div style="font-size:108px;font-weight:bold;color:#c9a84c;margin-bottom:14px;letter-spacing:0.08em">${hexName}卦</div>
    <div style="font-size:34px;color:#9c968c;margin-bottom:44px;max-width:860px;line-height:1.6;">${guaci}</div>
    <div style="width:520px;height:1.5px;background:#2a2825;margin-bottom:44px"></div>
    <div style="font-size:40px;color:#f0ede6;line-height:1.9;max-width:860px;margin-bottom:44px">${sayingTone}${sayingText}</div>
    <div style="font-size:30px;color:#c9a84c;padding:12px 32px;border:1.5px solid rgba(201,168,76,0.35);border-radius:999px;">體用${tiyong}</div>
  `;

  const filename = `${currentResult.hexagram.name}卦_限動_${Date.now()}.png`;
  await renderAndShowStoryCard({
    eyebrow: '梅花快占 · 梅花易數',
    bodyHtml,
    footerLabel: '玄機決策所 · 梅花易數',
    filename,
    // v5.4：自動讀取當前人物命宮主星，套用五行微光邊框
    mingStar: getCurrentProfile()?.mingStar || getUserBirthData()?.mingStar || null,
    onSuccess: () => track('card_download', { hexagram: currentResult.hexagram.name, method: currentResult?.method })
  });
}

// ===== 紫微十二時辰點選盤（IB4） =====
// 子時代表小時取 0（早子時），23 時視為晚子時；換日 logic 由 ziwei.js 處理。
const SHICHEN_LIST = [
  { name: '子', hours: '23–01', representative: 0 },
  { name: '丑', hours: '01–03', representative: 2 },
  { name: '寅', hours: '03–05', representative: 4 },
  { name: '卯', hours: '05–07', representative: 6 },
  { name: '辰', hours: '07–09', representative: 8 },
  { name: '巳', hours: '09–11', representative: 10 },
  { name: '午', hours: '11–13', representative: 12 },
  { name: '未', hours: '13–15', representative: 14 },
  { name: '申', hours: '15–17', representative: 16 },
  { name: '酉', hours: '17–19', representative: 18 },
  { name: '戌', hours: '19–21', representative: 20 },
  { name: '亥', hours: '21–23', representative: 22 }
];

function getShichenByHour(hour) {
  const h = Number(hour);
  if (!Number.isFinite(h) || h < 0 || h > 23) return null;
  return SHICHEN_LIST[Math.floor((h + 1) / 2) % 12];
}

function renderShichenGrid(container) {
  if (!container || container.dataset.built === '1') return;
  container.innerHTML = SHICHEN_LIST.map(s => `
    <button type="button" class="shichen-cell" data-shichen="${s.representative}" aria-pressed="false"
            aria-label="${s.name}時 ${s.hours}">
      <span class="shichen-name">${s.name}</span>
      <span class="shichen-hours">${s.hours}</span>
    </button>
  `).join('');
  container.dataset.built = '1';
}

function syncShichenGrid(grid, hour, badge) {
  if (!grid) return;
  const active = getShichenByHour(hour);
  grid.querySelectorAll('.shichen-cell').forEach(cell => {
    const matches = active && Number(cell.dataset.shichen) === active.representative;
    cell.classList.toggle('is-active', Boolean(matches));
    cell.setAttribute('aria-pressed', String(Boolean(matches)));
  });
  if (badge) {
    badge.textContent = active
      ? `${active.name}時（${active.hours}）・代表 ${active.representative} 時`
      : '尚未選擇時辰';
  }
}

// ===== 命盤模式 =====
function initChartMode() {
  const form = document.getElementById('chart-form');
  if (!form) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    handleChartCast();
  });

  const grid = document.getElementById('chart-shichen-grid');
  const hourEl = document.getElementById('birth-hour');
  const badge = document.getElementById('chart-shichen-badge');
  renderShichenGrid(grid);
  syncShichenGrid(grid, parseInt(hourEl?.value, 10), badge);

  grid?.addEventListener('click', (e) => {
    const cell = e.target.closest('.shichen-cell');
    if (!cell) return;
    const value = cell.dataset.shichen;
  if (hourEl) {
    hourEl.value = value;
    syncShichenGrid(grid, Number(value), badge);
  }
  });

  const handleHourChange = () => {
    // 空值傳入 NaN 以清除過期高亮；0（早子時）仍為有效值
    syncShichenGrid(grid, hourEl.value === '' ? NaN : parseInt(hourEl.value, 10), badge);
  };
  hourEl?.addEventListener('input', handleHourChange);
  hourEl?.addEventListener('change', handleHourChange);

  document.getElementById('chart-shichen-unknown')?.addEventListener('click', () => {
    if (hourEl) hourEl.value = 12;
    syncShichenGrid(grid, 12, badge);
    updateChartShichen();
    toast('已以午時（12 時）作為參考，可再點選調整', 'info');
  });
}

function updateChartShichen() {
  const hourEl = document.getElementById('birth-hour');
  const grid = document.getElementById('chart-shichen-grid');
  const badge = document.getElementById('chart-shichen-badge');
  syncShichenGrid(grid, hourEl?.value === '' ? NaN : parseInt(hourEl?.value, 10), badge);
}

// MAPS：自動帶入當前人物資料到命盤表單
// @param {boolean} [force=false] true=強制覆寫既有欄位（人物切換時必須呼叫）
function autoFillChartForm(force = false) {
  const profile = getCurrentProfile();
  if (!profile || !profile.birthData?.year) return;

  const { birthData } = profile;
  const yearEl = document.getElementById('birth-year');
  const monthEl = document.getElementById('birth-month');
  const dayEl = document.getElementById('birth-day');
  const hourEl = document.getElementById('birth-hour');
  const genderEl = document.getElementById('gender-select');

  if (yearEl && (force || !yearEl.value)) yearEl.value = birthData.year || '';
  if (monthEl && (force || !monthEl.value)) monthEl.value = birthData.month || '';
  if (dayEl && (force || !dayEl.value)) dayEl.value = birthData.day || '';
  // `?? ''` 正確支援 0 時（早子時），不可用 `||` 吃掉 0
  if (hourEl && (force || !hourEl.value)) hourEl.value = birthData.hour ?? '';
  if (genderEl && (force || !genderEl.value)) genderEl.value = birthData.gender || 'm';
  updateChartShichen();
}

// 命盤面板顯示時自動帶入（由 personaChanged 事件統一觸發，見 DOMContentLoaded 中的監聽器）

function handleChartCast() {
  const rawYear = parseInt(document.getElementById('birth-year').value, 10);
  const rawMonth = parseInt(document.getElementById('birth-month').value, 10);
  const rawDay = parseInt(document.getElementById('birth-day').value, 10);
  // 早子時（0 時）不可被 `|| 12` 吃掉：NaN 才回退預設值
  const rawHour = parseInt(document.getElementById('birth-hour').value, 10);
  const hour = Number.isNaN(rawHour) ? 12 : rawHour;
  const gender = document.getElementById('gender-select')?.value || 'm';

  if (Number.isNaN(rawYear) || Number.isNaN(rawMonth) || Number.isNaN(rawDay)) {
    toast('請填寫完整的出生日期', 'error');
    return;
  }
  if (rawMonth < 1 || rawMonth > 12 || rawDay < 1 || rawDay > 31 || hour < 0 || hour > 23) {
    toast('出生日期或時辰格式不正確（時辰需為 0-23）', 'error');
    return;
  }

  const year = rawYear;
  const month = rawMonth;
  const day = rawDay;

  birthData = { year, month, day, hour, gender };

  try {
    // 修正：先前未傳入 gender，導致坤/乾命盤男女同盤、判讀錯誤（上市紅線 Bug）
    const result = castZiwei(year, month, day, hour, gender);
    const readings = generateReading(result);
    currentResult = { type: 'ziwei', data: result, readings };
    renderZiweiResult(result, readings);
    // 供八字頁合參（P2）：命宮主星＋宮位資料
    setZiweiContext({ mingStars: result.mingStars, palaceMap: result.palaces });

    // 如果用戶還沒認領過主星，自動儲存
    if (!userBirthData) {
      saveUserBirthData({ year, month, day, hour, gender }, result.mingStar, result.mingStars);
      userBirthData = { year, month, day, hour, gender, mingStar: result.mingStar, mingStars: result.mingStars };
    }

    addRecord({
      mode: '紫微斗數',
      birth: `${year}/${month}/${day} ${hour}時`,
      gender,
      yearGZ: `${result.yearGZ.gan}${result.yearGZ.zhi}`
    });
    track('divination', { engine: 'ziwei', method: 'chart' });
    Sound.play('stamp');
  } catch (e) {
    console.error(e);
    toast('排盤計算錯誤，請檢查日期是否正確', 'error');
  }
}

function renderZiweiResult(result, readings) {
  const area = document.getElementById('chart-result');
  if (!area) return;

  const { yearGZ, dayGZ, mingGongDi, wuxingJu, fourHua, mingStars } = result;

  // === 順時針閉環排列 ===
  // grid 4×4，底邊從左至右：寅→丑→子→亥，右上角連回頂邊
  // grid 位置對照：
  //   (0,0)巳  (0,1)午  (0,2)未  (0,3)申
  //   (1,0)辰                    (1,3)酉
  //   (2,0)卯                    (2,3)戌
  //   (3,0)寅  (3,1)丑  (3,2)子  (3,3)亥
  // 對宮：子↔午、卯↔酉、辰↔戌、丑↔未、寅↔申、巳↔亥
  // 註：ziwei.js 已於邊界將 iztro 的「醜」正規化為正統地支「丑」。
  const DI_ZHI_ORDER = ['巳','午','未','申','辰','酉','卯','戌','寅','丑','子','亥'];

  // 建立地支→宮位資料的映射
  const palaceByDi = {};
  for (const r of readings) {
    palaceByDi[r.di] = r;
  }

  // 依地支順序生成 12 格（對應 grid 位置 0-11）
  const orderedPalaces = DI_ZHI_ORDER.map(di => palaceByDi[di] || { palace:'', di, stars:[], hua:[], starsDesc:'', huaDesc:'' });

  // === 頂部摘要（簡化版，供滾動時參考）===
  // mingStars 現在是 [{name, brightness, mutagen}] 格式
  const mingStarsForHeader = (mingStars || []).map(s => {
    if (typeof s === 'string') return s;
    const badge = s.brightness
      ? `<span class="brightness-badge ${getBrightnessClass(s.brightness)}">${s.brightness}</span>`
      : '';
    return `${s.name}${badge}`;
  }).join('');

  // 用於人格卡呼叫（取命宮第一顆星的狀態）
  const primaryMingStar = (mingStars && mingStars.length > 0)
    ? (typeof mingStars[0] === 'string' ? mingStars[0] : mingStars[0]?.name)
    : '';
  const primaryBrightness = (mingStars && mingStars.length > 0)
    ? (typeof mingStars[0] === 'string' ? '' : (mingStars[0]?.brightness || ''))
    : '';
  const primaryMutagen = (mingStars && mingStars.length > 0)
    ? (typeof mingStars[0] === 'string' ? '' : (mingStars[0]?.mutagen || ''))
    : '';

  // === 頂部摘要 ===
  // 農曆顯示：補上西元年（避免與國曆混淆）
  const rawLunar = result._astrolabe?.rawDates?.lunarDate;
  const lunarFullStr = rawLunar
    ? `${rawLunar.lunarYear}年${rawLunar.lunarMonth}月${rawLunar.lunarDay}日`
    : (result.lunarDateStr || '');

  const headerHTML = `
    <div class="chart-header">
      ${mingStars && mingStars.length > 0 ? `<div class="chart-ming-star" role="button" tabindex="0" onclick="showArchetypeCard('${primaryMingStar}', '${primaryBrightness}', '${primaryMutagen}')" onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); showArchetypeCard('${primaryMingStar}', '${primaryBrightness}', '${primaryMutagen}'); }" style="cursor:pointer" title="點擊查看完整人格卡">命宮主星：${mingStarsForHeader} ${icon('sparkles', 14)}</div>` : ''}
      <div class="chart-info-row">
        <div class="chart-info-item" style="flex-basis: 100%;">
          <span class="ci-label">農曆</span>
          <span class="ci-value">${lunarFullStr} ${result.zodiac ? '· ' + result.zodiac + '屬' : ''} ${result.sign ? '· ' + result.sign + '（國曆）' : ''}</span>
        </div>
        <div class="chart-info-item">
          <span class="ci-label">國曆</span>
          <span class="ci-value">${birthData.year}/${birthData.month}/${birthData.day}</span>
        </div>
        <div class="chart-info-item">
          <span class="ci-label">年干支</span>
          <span class="ci-value">${yearGZ.gan}${yearGZ.zhi}</span>
        </div>
        <div class="chart-info-item">
          <span class="ci-label">日干支</span>
          <span class="ci-value">${dayGZ.gan}${dayGZ.zhi}</span>
        </div>
        <div class="chart-info-item">
          <span class="ci-label">命宮</span>
          <span class="ci-value">${mingGongDi}</span>
        </div>
        <div class="chart-info-item">
          <span class="ci-label">身宮</span>
          <span class="ci-value">${result.shenGongDi || '—'} ${result.shenPalaceName || ''}${result.shenStar ? '（身主 ' + result.shenStar + '）' : ''}</span>
        </div>
        <div class="chart-info-item">
          <span class="ci-label">五行局</span>
          <span class="ci-value">${wuxingJu}</span>
        </div>
        <div class="chart-info-item">
          <span class="ci-label">四化</span>
          <span class="ci-value">化${fourHua.huaLu}·化${fourHua.huaQuan}·化${fourHua.huaKe}·化${fourHua.huaJi}</span>
        </div>
      </div>
    </div>
  `;

  // === 宮位卡片（依地支順序）===
  const palacesHTML = orderedPalaces.map(r => {
    const isMing = r.palace === '命';
    // stars 現為 [{name, brightness, mutagen}] 格式，fallback 為字串
    const starsStr = (r.stars && r.stars.length > 0)
      ? r.stars.map(s => {
          if (typeof s === 'string') return s;
          const brightness = s.brightness
            ? `<span class="brightness-badge ${getBrightnessClass(s.brightness)}">${s.brightness}</span>`
            : '';
          const mutagen = s.mutagen
            ? `<span class="mutagen-inline ${getMutagenClass(s.mutagen)}">${s.mutagen}</span>`
            : '';
          return `${s.name}${brightness}${mutagen}`;
        }).join('·')
      : '<span class="empty-palace">空</span>';

    // 計算該宮的輔星與雜曜總數，用於上下文提示
    const minorCount = (r.minorStars || []).length;
    const adjCount = (r.adjectiveStars || []).length;
    const hasExtraStars = minorCount > 0 || adjCount > 0;
    const extraStarsHint = hasExtraStars
      ? `<div class="palace-extra-hint">含${minorCount > 0 ? `${minorCount}輔星` : ''}${minorCount > 0 && adjCount > 0 ? ' · ' : ''}${adjCount > 0 ? `${adjCount}雜曜` : ''}</div>`
      : '';

    // 檢查該宮主星是否有「不」或「陷」的亮度（視為 critical）
    const hasCritical = (r.stars || []).some(s =>
      (typeof s === 'string' ? false : (s.brightness === '不' || s.brightness === '陷'))
    );
    const criticalClass = hasCritical ? ' has-critical-brightness' : '';

    // 十二長生 tooltip
    const tooltipTitle = `${r.palace}宮${r.changsheng12 ? ' · ' + r.changsheng12 : ''}`;
    return `
      <div class="palace-card ${isMing ? 'palace-ming' : ''}${criticalClass}" role="button" tabindex="0" onclick="openPalaceDetail('${r.di}', '${r.palace}')" onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPalaceDetail('${r.di}', '${r.palace}'); }" data-di="${r.di}" data-palace="${r.palace}" title="${tooltipTitle}">
        <div class="palace-name">${r.palace}</div>
        <div class="palace-di">${r.di}</div>
        <div class="palace-stars">${starsStr}</div>
        ${r.hua && r.hua.length > 0 ? `<div class="palace-hua">${r.hua.join('·')}</div>` : ''}
        ${extraStarsHint}
        <div class="palace-expanded hidden">
          ${r.changsheng12 ? `<div class="palace-changsheng">長生位：${r.changsheng12}</div>` : ''}
          <div class="palace-stars-desc">${r.starsDesc || ''}</div>
          <div class="palace-hua-desc">${r.huaDesc || '本宮無四化'}</div>
        </div>
      </div>
    `;
  }).join('');

  // === 中央摘要卡（2×2 區域）===
  // mingStars 中央卡顯示（支援物件格式）
  const mingStarsCenter = (mingStars || []).map(s => {
    if (typeof s === 'string') return s;
    const b = s.brightness ? `<span class="brightness-sm ${getBrightnessClass(s.brightness)}">${s.brightness}</span>` : '';
    const m = s.mutagen ? `<span class="mutagen-sm ${getMutagenClass(s.mutagen)}">${s.mutagen}</span>` : '';
    return `${s.name}${b}${m}`;
  }).join('·');

  const centerHTML = `
    <div class="chart-center">
      <div class="center-name">${mingStars && mingStars.length > 0 ? (typeof mingStars[0] === 'string' ? mingStars[0] : mingStars[0]?.name) + '坐命' : '命主'}</div>
      <div class="center-birth">${birthData.year}/${birthData.month}/${birthData.day}</div>
      <div class="center-wuxing">${wuxingJu}</div>
      <div class="center-stars">${mingStarsCenter}</div>
      <div class="center-four-hua">
        <span class="hua-lu">${fourHua.huaLu}</span>·
        <span class="hua-quan">${fourHua.huaQuan}</span>·
        <span class="hua-ke">${fourHua.huaKe}</span>·
        <span class="hua-ji">${fourHua.huaJi}</span>
      </div>
      <div class="center-gan-zhi">${yearGZ.gan}${yearGZ.zhi} · ${dayGZ.gan}${dayGZ.zhi}</div>
    </div>
  `;

  // === 當前大限計算 ===
  // 直接從 ziwei.js 傳來的 result.currentDecadal 取得正確資料：
  // - palaceName: 當前大限的本命宮位名（如「事業」）
  // - palaceBranch: 當前大限的地支（如「辰」）
  // - startAge/endAge: 該宮位的實際年齡範圍（從 astrolabe.palaces[i].decadal.range）
  // 注意：currentDecadal.name 是 iztro 的運限類型字串（永遠是「大限」），不可用作宮位名！
  const currentDecadal = result.currentDecadal;
  const currentDecadalPalace = currentDecadal?.palaceName || '—';
  const decadalAgeStart = currentDecadal?.startAge ?? 0;
  const decadalAgeEnd = currentDecadal?.endAge ?? 0;

  const decadalBannerHTML = currentDecadal ? `
    <div class="decadal-banner">
      <div class="decadal-label">${icon('zap', 14)} 當前大限</div>
      <div class="decadal-info">
        <span class="decadal-gz">${currentDecadal.heavenlyStem}${currentDecadal.earthlyBranch}</span>
        <span class="decadal-palace">走 ${currentDecadalPalace} 宮</span>
        <span class="decadal-ages">${decadalAgeStart}-${decadalAgeEnd}歲</span>
      </div>
    </div>
  ` : '';

  area.innerHTML = headerHTML + decadalBannerHTML + `
    <div class="palace-grid" id="palace-grid">
      ${palacesHTML}
      ${centerHTML}
    </div>
    <div class="chart-enhancement-tabs" id="chart-enhancement-tabs">
      <button class="enhancement-tab active" onclick="showEnhancementTab('decadal')">大限時間軸</button>
      <button class="enhancement-tab" onclick="showEnhancementTab('minor')">桃花·貴人星</button>
    </div>
    <div id="enhancement-decadal" class="enhancement-content hidden"></div>
    <div id="enhancement-minor" class="enhancement-content hidden"></div>

    <div class="ai-prompt-section chart-ai-prompt" data-target="ziwei">
      <div class="ai-prompt-label">想針對細節繼續追問？</div>
      <div class="ai-prompt-hint">
        站內已完成十二宮主星、四化與大限排盤；若想延伸細問，可一鍵匯出完整命盤結構，貼進你慣用的 ChatGPT / Gemini 續聊。
      </div>
      ${buildPreferredAiHtml('一鍵複製完整命盤')}
      <div class="ai-other-options">
        <div class="ai-quick-links">
          <button type="button" class="btn-secondary ai-quick-link" data-ai-target="chatgpt">複製並開 ChatGPT ↗</button>
          <button type="button" class="btn-secondary ai-quick-link" data-ai-target="gemini">複製並開 Gemini ↗</button>
        </div>
        <button type="button" class="btn-secondary ai-copy-only-btn" id="zw-ai-prompt-btn">${icon('copy', 15)} 匯出命盤到 ChatGPT / Gemini</button>
      </div>
      <details class="ai-prompt-preview" id="zw-prompt-preview">
        <summary>預覽完整命盤文字</summary>
        <div class="ai-prompt-preview-body">
          <div class="ai-prompt-preview-meta">預覽為唯讀結構，點擊上方按鈕即可複製並貼至 ChatGPT / Gemini。</div>
          <textarea class="ai-prompt-preview-text" id="zw-prompt-preview-text" readonly rows="12"></textarea>
        </div>
      </details>
    </div>

    <div class="chart-note chart-sf-hint" id="chart-sf-hint">三方四正中心：命宮　·　點擊任一宮位可切換至該宮之三方四正</div>
  `;

  // === 紫微 AI Prompt 預覽 + 複製按鈕（T6）===
  const zwPrompt = buildZiweiPrompt({
    data: result,
    readings,
    personaName: getCurrentProfile()?.nickname || '',
    crossReading: getLatestCrossReading(),
    divination: getLatestDivinationResult(),
    divinationEngine: getLatestDivinationEngine()
  });
  // 快取完整命盤文字：供 preferredAiChanged 無參數重綁時補回（避免主按鈕變死按鈕）
  latestZiweiPrompt = zwPrompt || '';
  const zwPreview = document.getElementById('zw-prompt-preview-text');
  if (zwPreview) {
    zwPreview.value = zwPrompt || '（完整命盤產生失敗，請按匯出按鈕重試）';
  }

  // 純複製鈕：點擊即記住「純複製模式」偏好
  document.getElementById('zw-ai-prompt-btn')?.addEventListener('click', () => {
    setPreferredAi('copy');
    copyTextToClipboard(zwPrompt, '已複製完整命盤，貼進 ChatGPT / Gemini 即可續聊');
  });

  // 「複製並開 ChatGPT / Gemini」直達按鈕（與梅花／六爻共用完全一致邏輯）
  area.querySelectorAll('[data-target="ziwei"] .ai-quick-link').forEach((btn) => {
    btn.addEventListener('click', () => handleZiweiAiQuickLink(zwPrompt, btn.dataset.aiTarget));
  });

  // 記憶慣用 AI：同步單一主按鈕狀態
  syncZiweiPreferredAi(area.querySelector('[data-target="ziwei"]'), zwPrompt);

  // === 三方四正 SVG 連線疊層（T5）===
  // 以地支數學索引計算：任一宮 idx 連線至對宮 (idx+6)%12 與三合 (idx+4)%12、(idx+8)%12
  requestAnimationFrame(() => {
    drawSanFangOverlay(area, result, readings);
    const grid = area.querySelector('#palace-grid');
    if (grid) bindPalaceClickForSanFang(grid, readings);
  });

  // === 預設展開「大限時間軸」分頁（R3）===
  // 用戶進入命盤即可直接看到真實大限歲數與桃花貴人星，無需再點一次分頁
  showEnhancementTab('decadal');
}

window.togglePalace = function(el) {
  const expanded = el.querySelector('.palace-expanded');
  if (expanded) expanded.classList.toggle('hidden');
};

/**
 * 「複製並開 ChatGPT / Gemini」直達（紫微命盤）
 *
 * 與梅花／六爻共用完全一致的降級邏輯：
 *  - 複製成功 → 開啟外部頁（開啟後直接貼上即可續問）
 *  - 複製失敗 → 退回可選取的命盤文字（確保不掉單），仍嘗試開啟外部頁
 *  - 彈窗被攔截 → 依實際結果給出對應提示
 *
 * @param {string} zwPrompt 完整命盤文字
 * @param {string} target 'chatgpt' | 'gemini'
 */
async function handleZiweiAiQuickLink(zwPrompt, target) {
  if (!getAiTargetUrl(target)) {
    toast('不支援的 AI 服務', 'error');
    return;
  }

  if (!zwPrompt) {
    toast('命盤文字產生失敗，請稍後再試', 'error');
    return;
  }

  // 點擊即記住慣用 AI（下次回訪即為 1 鍵直達）
  setPreferredAi(target);

  // ChatGPT 短文字以 `?q=` 直接預填；超長自動回退首頁（仍搭配剪貼簿複製，不掉單）
  const url = buildAiLaunchUrl(target, zwPrompt);

  const ok = await copyToClipboard(zwPrompt);
  if (!ok) {
    console.warn('剪貼簿複製失敗，改用備援方案');
    showPromptFallback(zwPrompt);
    // 仍嘗試開啟外部頁，讓使用者可手動貼上；若被瀏覽器攔截則一併提示
    const label = getAiTargetLabel(target);
    const opened = openExternalAi(url);
    if (!opened) {
      toast(`已顯示命盤文字，請手動開啟 ${label} 貼上`, 'info');
    }
    return;
  }

  // Safari / 行動瀏覽器常攔截 window.open → 依實際結果給出對應提示
  const label = getAiTargetLabel(target);
  const opened = openExternalAi(url);
  if (opened) {
    toast(`已複製命盤，開啟 ${label} 後直接貼上即可`, 'success');
  } else {
    toast(`已複製命盤，若未自動跳轉請手動開啟 ${label} 貼上`, 'info');
  }
  track('copy_ai_prompt', { engine: 'ziwei', target });
}

/**
 * 同步紫微命盤的「記憶慣用 AI」單一主按鈕
 *
 * 參數可省略：`preferredAiChanged` 事件會以無參數方式重綁（避免覆寫成死按鈕），
 * 此時自動退回模組快取 `latestZiweiPrompt`。
 *
 * @param {HTMLElement} sectionEl `.ai-prompt-section[data-target="ziwei"]`
 * @param {string} [zwPrompt] 完整命盤文字（省略時退回 latestZiweiPrompt）
 */
function syncZiweiPreferredAi(sectionEl, zwPrompt) {
  if (!sectionEl) return;
  syncPreferredAiSection(sectionEl, {
    copyLabel: '一鍵複製完整命盤',
    onPreferredAction: (pref) => {
      const activePrompt = zwPrompt || latestZiweiPrompt;
      if (!activePrompt) {
        toast('請先排盤再匯出命盤', 'warn');
        return;
      }
      if (pref === 'copy') {
        setPreferredAi('copy');
        copyTextToClipboard(activePrompt, '已複製完整命盤，貼進 ChatGPT / Gemini 即可續聊');
      } else {
        handleZiweiAiQuickLink(activePrompt, pref);
      }
    }
  });
}

// ===== 場景標籤對照表 =====
// 完整對照所有問事場景，避免三元誤標（過往僅 career/love 兩種，其餘全被標成「情感」）
const SCENARIO_LABELS = {
  career: '職場',
  love: '情感',
  consumption: '消費',
  health: '身心',
  study: '學習',
  general: '雜問'
};

function getScenarioLabel(scenario) {
  return SCENARIO_LABELS[scenario] || '雜問';
}

// ===== 儀表板 =====
function loadDashboard() {
  const stats = getStats();
  const eventStats = getEventStats();
  const records = getRecords().slice(0, 10);
  const ud = getUserBirthData();

  const statsEl = document.getElementById('stats-area');
  if (statsEl) {
    statsEl.innerHTML = `
      <div class="stat-grid">
        ${ud && ud.mingStar ? `
        <div class="stat-item" role="button" tabindex="0" style="grid-column:1/-1; text-align:center; margin-bottom:8px; cursor:pointer" onclick="showArchetypeCard('${escapeHtml(ud.mingStar)}')" onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); showArchetypeCard('${escapeHtml(ud.mingStar)}'); }">
          <div class="stat-value" style="color:var(--accent)">${icon('sparkles', 16)} ${escapeHtml(ud.mingStar)}坐命</div>
        </div>
        ` : ''}
        <div class="stat-item">
          <div class="stat-value">${stats.totalUses}</div>
          <div class="stat-label">總使用次數</div>
        </div>
        <div class="stat-item streak">
          <div class="stat-value">${stats.streak}天</div>
          <div class="stat-label">當前連續</div>
        </div>
        <div class="stat-item">
          <div class="stat-value">${stats.streakHistory}天</div>
          <div class="stat-label">歷史最高</div>
        </div>
        <div class="stat-item">
          <div class="stat-value">${stats.topMode}</div>
          <div class="stat-label">最常用模式</div>
        </div>
        <div class="stat-item">
          <div class="stat-value">${stats.topHexagrams.slice(0, 2).join('·') || '—'}</div>
          <div class="stat-label">常見卦象</div>
        </div>
        <div class="stat-item">
          <div class="stat-value">${eventStats.feedbackRate !== null ? eventStats.feedbackRate + '%' : '—'}</div>
          <div class="stat-label">神準率</div>
        </div>
        <div class="stat-item">
          <div class="stat-value">${getCheckInStreak()}天</div>
          <div class="stat-label">簽到連續</div>
        </div>
      </div>
    `;
  }

  const recordsEl = document.getElementById('records-list');
  if (recordsEl) {
    if (records.length === 0) {
      // 引導式空狀態：提供明確的下一步行動入口（不可只留一句話）
      recordsEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">${icon('sparkles', 28)}</div>
          <div class="empty-state-title">尚無問事記錄</div>
          <div class="empty-state-desc">起的第一卦會自動存進這裡，成為你回看決策的足跡。</div>
          <div class="empty-state-actions">
            <button type="button" class="btn-primary" data-empty-action="liuyao">${icon('sparkles', 15)} 文王六爻卦</button>
            <button type="button" class="btn-secondary" data-empty-action="meihua">${icon('zap', 15)} 梅花快占</button>
          </div>
        </div>
      `;
      recordsEl.querySelectorAll('[data-empty-action]').forEach(btn => {
        btn.addEventListener('click', () => {
          const action = btn.getAttribute('data-empty-action');
          if (action === 'liuyao') {
            switchMode('liuyao');
          } else if (action === 'meihua') {
            switchMode('decision');
          }
        });
      });
    } else {
      recordsEl.innerHTML = records.map(r => `
        <div class="record-item">
          <div class="record-meta">
            <span class="record-mode">${escapeHtml(r.mode || '')}</span>
            <span class="record-date">${escapeHtml(r.date || '')} ${escapeHtml(r.time || '')}</span>
          </div>
          <div class="record-detail">
            ${r.hexagram ? `<span class="record-tag gua">${escapeHtml(r.hexagram)}卦</span>` : ''}
            ${r.scenario ? `<span class="record-tag">${escapeHtml(getScenarioLabel(r.scenario))}</span>` : ''}
            ${r.yearGZ ? `<span class="record-tag">${escapeHtml(r.yearGZ)}</span>` : ''}
            ${r.card ? `<span class="record-tag">${escapeHtml(r.card)}</span>` : ''}
          </div>
          ${r.hexagram
            ? `<div class="record-sub">${escapeHtml(r.method || '')}${r.method ? ' · ' : ''}${escapeHtml(r.auspicious || '')}${r.auspicious ? ' · ' : ''}${escapeHtml(r.tiyong || '')}</div>`
            : ''}
          ${!r.hexagram && r.card
            ? `<div class="record-sub">每日能量卡${r.profileNickname ? ' · ' + escapeHtml(r.profileNickname) : ''}</div>`
            : ''}
        </div>
      `).join('');
    }
  }

  const exportBtn = document.getElementById('export-btn');
  const clearBtn = document.getElementById('clear-btn');
  const reviewBtn = document.getElementById('add-review-btn');
  const importBtn = document.getElementById('import-btn');
  const importFileInput = document.getElementById('import-file-input');
  const syncBtn = document.getElementById('sync-btn');

  // 修正：loadDashboard 會被重複呼叫（切換人物、快捷鍵等），
  // 若每次都 addEventListener 會造成監聽器累積、點一下觸發多次。
  // 改為以 dataset 標記，只在首次綁定。
  if (exportBtn && !exportBtn.dataset.bound) {
    exportBtn.dataset.bound = '1';
    exportBtn.addEventListener('click', () => {
      try {
        exportJSON();
        toast('資料已匯出為 JSON 檔', 'success');
      } catch (e) {
        console.error(e);
        toast('匯出失敗，請稍後再試', 'error');
      }
    });
  }

  // ===== v4.8 匯入備份（JSON 完整還原）=====
  if (importBtn && !importBtn.dataset.bound) {
    importBtn.dataset.bound = '1';
    importBtn.addEventListener('click', () => {
      importFileInput?.click();
    });
  }

  if (importFileInput && !importFileInput.dataset.bound) {
    importFileInput.dataset.bound = '1';
    importFileInput.addEventListener('change', async () => {
      const file = importFileInput.files?.[0];
      importFileInput.value = ''; // 允許重複選同一檔案
      if (!file) return;

      try {
        const text = await file.text();
        const result = importJSON(text);

        if (!result.ok) {
          toast(result.error || '匯入失敗：檔案格式不正確', 'error', 4200);
          return;
        }

        const { records = 0, profiles = 0, reflections = 0 } = result.imported || {};
        const parts = [];
        if (records) parts.push(`${records} 筆問事紀錄`);
        if (profiles) parts.push(`${profiles} 位人物`);
        if (reflections) parts.push(`${reflections} 則回看`);

        toast(
          parts.length ? `已匯入：${parts.join('・')}` : '已匯入備份，本機資料已是最新',
          'success',
          4200
        );

        // 刷新全站 UI
        loadDashboard();
        showCard(getCurrentCard());
        saveTodayCard(getCurrentCard());
        window.dispatchEvent(new CustomEvent('personaChanged', { detail: { profileId: null } }));
      } catch (e) {
        console.error(e);
        toast('匯入失敗：無法讀取檔案，請確認是有效的 JSON 備份', 'error', 4200);
      }
    });
  }

  // ===== v4.8 跨裝置同步入口 =====
  if (syncBtn && !syncBtn.dataset.bound) {
    syncBtn.dataset.bound = '1';
    syncBtn.addEventListener('click', () => {
      loadSyncUi().then((m) => m.openSyncModal());
    });
  }

  if (clearBtn && !clearBtn.dataset.bound) {
    clearBtn.dataset.bound = '1';
    clearBtn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '清除所有資料',
        description: '此操作將刪除本機上的所有問事記錄、統計與人物資料，且無法復原。確定要繼續嗎？',
        confirmText: '永久清除',
        cancelText: '取消',
        confirmVariant: 'danger'
      });
      if (!ok) return;
      performClearAll();
    });
  }

  if (reviewBtn && !reviewBtn.dataset.bound) {
    reviewBtn.dataset.bound = '1';
    reviewBtn.addEventListener('click', async () => {
      const text = await promptDialog({
        title: '本週複盤',
        description: '回想這一週：什麼決定做對了？什麼可以更好？寫下來，年底回頭看會很有力量。',
        inputLabel: '複盤心得',
        placeholder: '例如：這週最對的決定是拒掉那個不適合的合作案…',
        confirmText: '儲存'
      });
      if (text) {
        addWeeklyReview(text);
        toast('已儲存本週複盤', 'success');
      }
    });
  }
}

/**
 * 執行「清除所有資料」的完整流程
 * 清除後必須重設記憶體狀態並刷新今日面板，否則儀表板仍殘留舊數據。
 */
function performClearAll() {
  try {
    clearAll();
  } catch (e) {
    console.error('清除資料失敗：', e);
    toast('清除失敗，請稍後再試', 'error');
    return;
  }

  // 重設記憶體中的使用者狀態
  userBirthData = null;
  currentResult = null;
  latestZiweiPrompt = '';

  // 刷新儀表板統計與記錄
  loadDashboard();

  // 刷新今日面板（能量卡 + 老黃曆 + 簽到狀態）
  const cardArea = document.getElementById('card-area');
  if (cardArea) {
    const freshCard = getCurrentCard();
    showCard(freshCard);
    saveTodayCard(freshCard);
  }

  toast('所有資料已清除', 'success');
}

// ===== 面板初始化（tabs）=====
function initTabs() {
  document.querySelectorAll('input[name="div-type"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      document.getElementById('time-inputs').classList.toggle('hidden', e.target.value !== 'time');
      document.getElementById('number-inputs').classList.toggle('hidden', e.target.value !== 'number');
      document.getElementById('text-inputs').classList.toggle('hidden', e.target.value !== 'text');
    });
  });
}

// ===== 決策回看 =====
window.openReflection = function(recordId) {
  (async () => {
    const text = await promptDialog({
      title: '決策回看',
      description: '描述你做的這個決定。我會在 3 天後提醒你回來看看結果。',
      inputLabel: '你的決定',
      placeholder: '例如：決定接下那個外案，暫停原有的產品線…',
      confirmText: '記錄並設定提醒'
    });
    if (!text) return;
    addReflection(recordId, text, '待觀察');
    scheduleReflectionReminder(recordId, text);
    toast('已記錄，3 天後我會提醒你回來看看結果', 'success');
  })();
};

// ===== 匯出所有記錄 =====
window.exportAllData = function() { exportJSON(); };
window.clearAllData = async function() {
  const ok = await confirmDialog({
    title: '清除所有資料',
    description: '此操作將刪除本機上的所有問事記錄、統計與人物資料，且無法復原。確定要繼續嗎？',
    confirmText: '永久清除',
    confirmVariant: 'danger'
  });
  if (!ok) return;
  performClearAll();
};

// ===== 快捷鍵 =====
// 修正（上市紅線）：原本只擋 input/textarea/select，會劫持瀏覽器快捷鍵
// Cmd/Ctrl+T/D/L/M/S（開新分頁、書籤、搜尋…），使用者完全無法正常操作瀏覽器。
// 現在：
//   1. 一律放行 Cmd / Ctrl / Alt 組合鍵
//   2. 任何 Modal 開啟中時不觸發分頁切換
//   3. Escape 統一關閉開啟中的 Modal
document.addEventListener('keydown', (e) => {
  // 輸入框內不攔截（e.target 可能是 document / window，需型別守衛）
  if (e.target instanceof HTMLElement && e.target.matches('input, textarea, select, [contenteditable]')) return;

  // 放行瀏覽器快捷鍵（Cmd/Ctrl/Alt 組合）
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  // Modal 開啟中：交由 Modal 自己的 Esc 處理，不切換分頁
  const modalOpen = hasOpenModal();
  if (e.key === 'Escape') {
    if (modalOpen) {
      e.preventDefault();
      closeTopModal();
    }
    return;
  }

  if (modalOpen) return;

  if (e.key === 'd') switchMode('decision');
  if (e.key === 't') switchMode('today');
  if (e.key === 'l') switchMode('liuyao');
  if (e.key === 'm') switchMode('chart');
  if (e.key === 's') {
    document.querySelector('.nav-btn[data-mode="dashboard"]')?.click();
    loadDashboard();
  }
});

/**
 * 判斷目前是否有任何 Modal 開啟中
 * @returns {boolean}
 */
function hasOpenModal() {
  return !!document.querySelector(
    '.ui-modal-backdrop.open, #claim-modal.open, #archetype-modal.open, #palace-detail-modal, #share-preview-modal, #persona-add-modal:not(.hidden)'
  );
}

/**
 * 關閉最上層的 Modal（供 Escape 統一呼叫）
 */
function closeTopModal() {
  // 依開啟層級由上到下嘗試關閉
  const sharePreview = document.getElementById('share-preview-modal');
  if (sharePreview) {
    sharePreview.querySelector('.share-preview-close')?.click();
    return;
  }

  const palaceDetail = document.getElementById('palace-detail-modal');
  if (palaceDetail) {
    closePalaceDetail();
    return;
  }

  const archetypeModal = document.getElementById('archetype-modal');
  if (archetypeModal) {
    closeArchetypeCard();
    return;
  }

  const claimModal = document.getElementById('claim-modal');
  if (claimModal?.classList.contains('open')) {
    closeClaimModal();
    return;
  }

  const personaModal = document.getElementById('persona-add-modal');
  if (personaModal && !personaModal.classList.contains('hidden')) {
    personaModal.classList.add('hidden');
  }
}

// ===== PWA 安裝提示 =====
window.addEventListener('load', () => {
  // 延遲顯示認領按鈕（等卡片渲染完）
  setTimeout(showClaimButtonIfNeeded, 300);

  // PWA 安裝提示
  let deferredPrompt;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    // 在今日面板顯示安裝提示
    const cardArea = document.getElementById('card-area');
    if (cardArea && !document.getElementById('pwa-install-btn')) {
      const btn = document.createElement('button');
      btn.id = 'pwa-install-btn';
      btn.className = 'btn-secondary';
      btn.style.cssText = 'margin-top:8px; width:100%; font-size:0.8rem;';
      btn.innerHTML = `${icon('smartphone', 15)} 安裝到手機主畫面`;
      btn.addEventListener('click', async () => {
        if (deferredPrompt) {
          deferredPrompt.prompt();
          const { outcome } = await deferredPrompt.userChoice;
          if (outcome === 'accepted') btn.remove();
        }
      });
      cardArea.appendChild(btn);
    }
  });
});

// ===== 四化 inline Helper =====
function getMutagenClass(m) {
  if (!m) return '';
  const map = { '祿': 'mutagen-lu', '權': 'mutagen-quan', '科': 'mutagen-ke', '忌': 'mutagen-ji' };
  return map[m] || '';
}

// ===== Enhancement Tabs =====
function showEnhancementTab(tab) {
  document.querySelectorAll('.enhancement-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.enhancement-content').forEach(c => c.classList.add('hidden'));
  document.querySelector(`[onclick="showEnhancementTab('${tab}')"]`)?.classList.add('active');
  const content = document.getElementById(`enhancement-${tab}`);
  if (content) {
    content.classList.remove('hidden');
    // 填充內容（lazy render）
    if (tab === 'decadal') content.innerHTML = buildDecadalTimeline(currentResult?.data, birthData?.year);
    if (tab === 'minor') content.innerHTML = buildMinorStarsPanel(currentResult?.readings);
  }
  // 顯示 tab bar
  document.getElementById('chart-enhancement-tabs')?.classList.remove('hidden');
}

// 掛載全域（HTML inline onclick 依賴）
window.showEnhancementTab = showEnhancementTab;

// ===== 大限時間軸 =====
// 關鍵修復：改讀 data._astrolabe.palaces 的真實 p.decadal.range，
// 依 range[0] 升冪排序輸出 12 大限，取代錯誤的 birthYear + i * 10 推算。
// 真實大限歲數會依性別順逆而不同（iztro 已依性別計算），不可自行推算。
function buildDecadalTimeline(data, birthYear) {
  if (!data || !birthYear) return '<div class="placeholder">無大限資料</div>';

  const astrolabe = data._astrolabe;
  if (!astrolabe || !Array.isArray(astrolabe.palaces) || astrolabe.palaces.length === 0) {
    return '<div class="placeholder">無大限資料</div>';
  }

  // 由 iztro 原生 palaces 取真實大限區間
  const segments = astrolabe.palaces
    .map((p) => {
      const range = p?.decadal?.range;
      if (!Array.isArray(range) || range[0] == null) return null;
      const startAge = range[0];
      const endAge = range[1] != null ? range[1] : startAge + 9;
      return {
        startAge,
        endAge,
        palace: PALACE_NAME_MAP[p.name] || p.name,
        palaceName: p.name,
        di: normalizeDiZhi(p.earthlyBranch || ''),
        index: p.index ?? null
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.startAge - b.startAge);

  if (segments.length === 0) {
    return '<div class="placeholder">無大限資料</div>';
  }

  // 以出生年換算各段起訖西元年份
  const birth = Number(birthYear);
  const currentAge = new Date().getFullYear() - birth;

  return `
    <div class="decadal-timeline">
      ${segments.map(s => {
        const yearStart = birth + s.startAge;
        const yearEnd = birth + s.endAge;
        const isCurrent = currentAge >= s.startAge && currentAge <= s.endAge;
        return `
        <div class="decadal-segment ${isCurrent ? 'current' : ''}">
          <div class="decadal-ages-label">${s.startAge}-${s.endAge}歲</div>
          <div class="decadal-bar">
            <div class="decadal-palace-label">${isCurrent ? icon('zap', 13) + ' ' : ''}${s.palace}宮${s.di ? `（${s.di}）` : ''}</div>
            <div class="decadal-years-label">${yearStart}-${yearEnd}</div>
          </div>
        </div>
      `;
      }).join('')}
    </div>
  `;
}

// ===== 三方四正 Modal =====
const REVERSE_PALACE_MAP = {
  '命':'命宮','兄':'兄弟','夫妻':'夫妻','子女':'子女',
  '財帛':'財帛','疾厄':'疾厄','遷移':'遷移','奴僕':'僕役',
  '事業':'官祿','田宅':'田宅','福德':'福德','父母':'父母'
};

// 注意：astrolabe.palaces 以「地支順序（寅=0）」索引，並非「命宮=0」。
// 因此不可用宮名換算索引，必須以 earthlyBranch / name 直接比對（見 openPalaceDetail）。

window.openPalaceDetail = function(di, palaceName) {
  const astrolabe = currentResult?.data?._astrolabe;
  if (!astrolabe) return;

  const iztroName = REVERSE_PALACE_MAP[palaceName] || palaceName;

  // 關鍵修復（R3）：astrolabe.palaces 以地支順序（寅=0）索引，而非「命宮=0」。
  // 原 PALACE_INDEX_MAP 會導致點「命宮」卻顯示「寅宮（如福德）」星曜。
  // 改以地支 / 宮名直接比對，確保開啟的就是使用者點擊的那一宮。
  const normalizedDi = normalizeDiZhi(di);
  const palaceData = astrolabe.palaces.find(
    p => normalizeDiZhi(p.earthlyBranch) === normalizedDi || p.name === iztroName
  );
  if (!palaceData) return;

  let surr;
  try { surr = astrolabe.surroundedPalaces(palaceData.name); } catch { return; }
  if (!surr) return;

  // === 三層星曜分類 ===
  const rawMajor = palaceData?.majorStars || [];

  // 第一層：主星（含亮度 + 四化）
  const majorList = rawMajor
    .filter(s => s.type === 'major')
    .map(s => {
      const hua = s.mutagen
        ? `<span class="mutagen-inline ${getMutagenClass(typeof s.mutagen === 'string' ? s.mutagen : s.mutagen.type || '')}">${typeof s.mutagen === 'string' ? s.mutagen : s.mutagen.type || ''}</span>`
        : '';
      const bright = s.brightness
        ? `<span class="brightness-badge ${getBrightnessClass(s.brightness)}">${s.brightness}</span>`
        : '';
      return `<span class="chip-major">${s.name}${bright}${hua}</span>`;
    });

  // 第二層：14 輔星（type=lucun/tianma + palace.minorStars[]）
  const minorRaw = rawMajor.filter(s => ['lucun', 'tianma'].includes(s.type)).map(s => s.name);
  const minorFromField = (palaceData?.minorStars || []).map(s => s.name || s);
  const minorList = [...minorRaw, ...minorFromField]
    .filter((v, i, a) => a.indexOf(v) === i); // 去重
  const minorChips = minorList.map(s => `<span class="chip-minor">${s}</span>`);

  // 第三層：雜曜（palace.adjectiveStars[]）
  const adjList = (palaceData?.adjectiveStars || []).map(s => s.name || s);
  const adjChips = adjList.map(s => `<span class="chip-adj">${s}</span>`);

  // === 博士 / 歲驛 / 喪門（目前未使用的四個欄位）===
  const boshi = palaceData?.boshi12 || '';
  const jiangqian = palaceData?.jiangqian12 || '';
  const suiqian = palaceData?.suiqian12 || '';

  const extraInfoHTML = (boshi || jiangqian || suiqian)
    ? `<div class="detail-extra-info">
        ${boshi ? `<span class="extra-tag">博士：${boshi}</span>` : ''}
        ${jiangqian ? `<span class="extra-tag">歲驛：${jiangqian}</span>` : ''}
        ${suiqian ? `<span class="extra-tag">喪門：${suiqian}</span>` : ''}
       </div>`
    : '';

  // === 三方四正宮位建構 ===
  const buildPalaceHTML = (p) => {
    if (!p) return '';
    const rawM = p.majorStars || [];
    const majors = rawM.filter(s => s.type === 'major').map(s => {
      const hua = s.mutagen
        ? `<span class="mutagen-inline ${getMutagenClass(typeof s.mutagen === 'string' ? s.mutagen : s.mutagen.type || '')}">${typeof s.mutagen === 'string' ? s.mutagen : s.mutagen.type || ''}</span>`
        : '';
      const bright = s.brightness
        ? `<span class="brightness-badge ${getBrightnessClass(s.brightness)}">${s.brightness}</span>`
        : '';
      return `<span class="chip-major-sm">${s.name}${bright}${hua}</span>`;
    });
    const minors = [...rawM.filter(s => ['lucun', 'tianma'].includes(s.type)).map(s => s.name), ...(p.minorStars || []).map(s => s.name || s)]
      .filter((v, i, a) => a.indexOf(v) === i)
      .map(s => `<span class="chip-minor-sm">${s}</span>`);

    return `<div class="surr-palace">
      <div class="surr-palace-name">${p.name || ''}</div>
      <div class="surr-palace-di">${normalizeDiZhi(p.earthlyBranch || '')}</div>
      <div class="surr-palace-stars">${[...majors, ...minors].join(' ')}</div>
    </div>`;
  };

  const html = `
    <div class="modal-overlay" id="palace-detail-overlay" onclick="closePalaceDetail()"></div>
    <div class="palace-detail-modal" id="palace-detail-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(palaceName)}三方四正詳情">
      <button class="palace-detail-close" onclick="closePalaceDetail()" aria-label="關閉">✕</button>
      <div class="palace-detail-header">
        <div class="palace-detail-title">${palaceName}</div>
        <div class="palace-detail-sub">三方四正：對宮與三合宮位（${surr.opposite?.name || ''}・${(surr.together || []).map(p => p.name).join('・')}）</div>
      </div>

      <!-- 第一層：主星（含亮度 + 四化）-->
      <div class="detail-layer">
        <div class="detail-layer-label">主星</div>
        <div class="detail-chips">${majorList.join('') || '<span class="detail-empty">空宮</span>'}</div>
      </div>

      <!-- 第二層：14 輔星 -->
      ${minorChips.length > 0 ? `
      <div class="detail-layer">
        <div class="detail-layer-label">14 輔星</div>
        <div class="detail-chips">${minorChips.join('')}</div>
      </div>` : ''}

      <!-- 第三層：雜曜 -->
      ${adjChips.length > 0 ? `
      <div class="detail-layer">
        <div class="detail-layer-label">雜曜</div>
        <div class="detail-chips">${adjChips.join('')}</div>
      </div>` : ''}

      <!-- 長生位 + 博士 / 歲驛 / 喪門 -->
      ${palaceData?.changsheng12 ? `<div class="detail-changsheng">長生位：${palaceData.changsheng12}</div>` : ''}
      ${extraInfoHTML}

      <div class="detail-divider"></div>

      <div class="palace-detail-grid">
        ${buildPalaceHTML(surr.opposite)}
        ${(surr.together || []).map(p => buildPalaceHTML(p)).join('')}
      </div>
    </div>
  `;

  document.getElementById('palace-detail-modal')?.remove();
  document.body.insertAdjacentHTML('beforeend', html);
};

window.closePalaceDetail = function() {
  document.getElementById('palace-detail-modal')?.remove();
  document.getElementById('palace-detail-overlay')?.remove();
};

// ===== 桃花/貴人星 Panel =====
const PEACH_BLOSSOM_STARS = ['紅鸞', '天姚', '咸池', '天喜', '貪狼'];
const NOBLE_STARS = ['天魁', '天鉞', '文昌', '文曲', '左輔', '右弼'];
const WISDOM_STARS = ['天機', '紫微', '太陰'];

function buildMinorStarsPanel(readings) {
  if (!readings) return '<div class="placeholder">無星曜資料</div>';

  const peachStars = [];
  const nobleStars = [];
  const wisdomStars = [];

  for (const r of readings) {
    // 收集所有星曜（majorStars 物件 + minorStars 字串 + adjectiveStars 字串）
    const allStarNames = [];
    if (r.stars) {
      for (const s of r.stars) {
        const name = typeof s === 'string' ? s : s.name;
        if (!allStarNames.includes(name)) allStarNames.push(name);
      }
    }
    if (r.minorStars) {
      for (const s of r.minorStars) {
        const name = typeof s === 'string' ? s : s.name;
        if (!allStarNames.includes(name)) allStarNames.push(name);
      }
    }
    if (r.adjectiveStars) {
      for (const s of r.adjectiveStars) {
        const name = typeof s === 'string' ? s : s.name;
        if (!allStarNames.includes(name)) allStarNames.push(name);
      }
    }

    for (const name of allStarNames) {
      // 注意：peachStars 等陣列存放的是「物件」，不可用 .includes(name) 比對字串
      // （會永遠回傳 false，導致重複星曜），改用 .some(s => s.name === name)
      if (PEACH_BLOSSOM_STARS.includes(name) && !peachStars.some(s => s.name === name))
        peachStars.push({ name, palace: r.palace });
      if (NOBLE_STARS.includes(name) && !nobleStars.some(s => s.name === name))
        nobleStars.push({ name, palace: r.palace });
      if (WISDOM_STARS.includes(name) && !wisdomStars.some(s => s.name === name))
        wisdomStars.push({ name, palace: r.palace });
    }
  }

  return `
    <div class="minor-stars-panel">
      <div class="minor-stars-section">
        <div class="ms-label">${icon('flower', 14)} 桃花/感情星</div>
        <div class="ms-items">
          ${peachStars.length > 0
            ? peachStars.map(s => `<span class="ms-star peach" title="${s.palace}宮">${s.name}</span>`).join('')
            : '<span class="ms-empty">此命盤中無明顯桃花星</span>'}
        </div>
      </div>
      <div class="minor-stars-section">
        <div class="ms-label">${icon('crown', 14)} 貴人星</div>
        <div class="ms-items">
          ${nobleStars.length > 0
            ? nobleStars.map(s => `<span class="ms-star noble" title="${s.palace}宮">${s.name}</span>`).join('')
            : '<span class="ms-empty">無</span>'}
        </div>
      </div>
      <div class="minor-stars-section">
        <div class="ms-label">${icon('brain', 14)} 智慧星</div>
        <div class="ms-items">
          ${wisdomStars.length > 0
            ? wisdomStars.map(s => `<span class="ms-star wisdom" title="${s.palace}宮">${s.name}</span>`).join('')
            : '<span class="ms-empty">無</span>'}
        </div>
      </div>
    </div>
  `;
}

// ===== 主星亮度 Helper =====
function getBrightnessClass(b) {
  if (!b) return '';
  const good = ['廟', '旺', '得'];
  const mid  = ['利', '平'];
  const bad  = ['不', '陷'];
  if (good.includes(b)) return 'brightness-廟';
  if (mid.includes(b))  return 'brightness-平';
  if (bad.includes(b))  return 'brightness-不';
  return '';
}

window.suanmingShichen = { renderShichenGrid, syncShichenGrid, getShichenByHour };

export { switchMode, loadDashboard, openClaimModal };
