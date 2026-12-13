/**
 * MAPS (Moment-Aware Persona System)
 * 人物系統控制層
 */

import * as Storage from './storage.js';
import { castZiwei } from './ziwei.js';
import { toast } from './ui.js';
import { icon } from './icons.js';

// ===== DOM 元素快取 =====
let elements = {};
let addModalStep = 1;

// ===== 初始化 =====
export function initPersonaSystem() {
  Storage.migrateLegacyData();
  cacheElements();
  bindEvents();
  loadCurrentPersona();
  applyPredictivePersona();
}

// ===== 十二時辰快選（IB4） =====

function shichenHelpers() {
  return window.suanmingShichen || null;
}

function syncPersonaShichen() {
  const helpers = shichenHelpers();
  if (!helpers) return;
  const hour = elements.inputs.hour?.value;
  helpers.syncShichenGrid(
    document.getElementById('persona-shichen-grid'),
    hour === '' ? NaN : parseInt(hour, 10),
    document.getElementById('new-persona-shichen-badge')
  );
}

function initPersonaShichen() {
  const grid = document.getElementById('persona-shichen-grid');
  const helpers = shichenHelpers();
  if (!grid || !helpers || grid.dataset.built === '1') return;
  helpers.renderShichenGrid(grid);
  grid.dataset.built = '1';
  grid.addEventListener('click', (e) => {
    const cell = e.target.closest('.shichen-cell');
    if (!cell || !elements.inputs.hour) return;
    elements.inputs.hour.value = cell.dataset.shichen;
    syncPersonaShichen();
  });
  document.getElementById('new-persona-shichen-unknown')?.addEventListener('click', () => {
    if (!elements.inputs.hour) return;
    elements.inputs.hour.value = '12';
    syncPersonaShichen();
  });
  syncPersonaShichen();
}

// ===== 元素快取 =====
function cacheElements() {
  elements = {
    indicator: document.getElementById('persona-indicator'),
    avatar: document.getElementById('persona-avatar'),
    name: document.getElementById('persona-name'),
    panel: document.getElementById('persona-panel'),
    overlay: document.getElementById('persona-overlay'),
    panelClose: document.getElementById('persona-panel-close'),
    list: document.getElementById('persona-list'),
    addBtn: document.getElementById('persona-add-btn'),
    syncBtn: document.getElementById('persona-sync-btn'),
    modal: document.getElementById('persona-add-modal'),
    modalClose: document.getElementById('persona-modal-close'),
    stepNext: document.getElementById('persona-step-next'),
    stepPrev: document.getElementById('persona-step-prev'),
    saveBtn: document.getElementById('persona-save-btn'),
    preview: document.getElementById('persona-preview'),
    inputs: {
      nickname: document.getElementById('new-persona-nickname'),
      relationship: document.getElementById('new-persona-relationship'),
      year: document.getElementById('new-persona-year'),
      month: document.getElementById('new-persona-month'),
      day: document.getElementById('new-persona-day'),
      hour: document.getElementById('new-persona-hour'),
      gender: document.getElementById('new-persona-gender')
    }
  };
}

// ===== 事件綁定 =====
function bindEvents() {
  elements.indicator?.addEventListener('click', togglePersonaPanel);
  elements.panelClose?.addEventListener('click', closePersonaPanel);
  elements.overlay?.addEventListener('click', closePersonaPanel);
  elements.addBtn?.addEventListener('click', openAddModal);
  // v4.8：跨裝置同步入口（人物抽屜）
  elements.syncBtn?.addEventListener('click', () => {
    closePersonaPanel();
    window.dispatchEvent(new CustomEvent('openSyncModal'));
  });
  elements.inputs.hour?.addEventListener('input', syncPersonaShichen);
  elements.inputs.hour?.addEventListener('change', syncPersonaShichen);

  elements.modalClose?.addEventListener('click', closeAddModal);
  elements.modal?.querySelector('.modal-backdrop')?.addEventListener('click', closeAddModal);
  elements.stepNext?.addEventListener('click', handleStepNext);
  elements.stepPrev?.addEventListener('click', handleStepPrev);
  elements.saveBtn?.addEventListener('click', handleSaveNewPersona);

  // v4.8.2：跨裝置同步完成後即時更新人物標記與主題屬性（修復舊星曜顏色殘留）
  window.addEventListener('syncApplied', () => {
    loadCurrentPersona();
    if (elements.panel && !elements.panel.classList.contains('hidden')) {
      renderPersonaList();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;

    // 只在人物面板或人物 Modal 開啟時才響應，避免關掉其他 Modal（認領 / 人格卡）時誤傷
    const panelOpen = !elements.panel?.classList.contains('hidden');
    const addModalOpen = elements.modal && !elements.modal.classList.contains('hidden');
    if (!panelOpen && !addModalOpen) return;

    closePersonaPanel();
    closeAddModal();
  });
}

// ===== 預測式人物套用（首次開啟）=====
function applyPredictivePersona() {
  const data = Storage.loadData();
  if (!data.autoSuggestionEnabled || data._hasInteracted) return;
  const predictedId = Storage.predictCurrentProfile();
  if (predictedId && predictedId !== data.currentPersonaId) {
    Storage.setCurrentProfile(predictedId);
    applyPersonaTheme(predictedId);
    updatePersonaIndicator();
  }
  data._hasInteracted = true;
  Storage.saveData(data);
}

// ===== 面板開關 =====
function togglePersonaPanel() {
  const isOpen = !elements.panel.classList.contains('hidden');
  isOpen ? closePersonaPanel() : openPersonaPanel();
}

function openPersonaPanel() {
  renderPersonaList();
  elements.panel.classList.remove('hidden');
  elements.overlay.classList.remove('hidden');
  elements.indicator.classList.add('open');
  elements.indicator.setAttribute('aria-expanded', 'true');
  vibrate(10);
}

function closePersonaPanel() {
  elements.panel.classList.add('hidden');
  elements.overlay.classList.add('hidden');
  elements.indicator.classList.remove('open');
  elements.indicator.setAttribute('aria-expanded', 'false');
}

// ===== 渲染人物列表 =====
function renderPersonaList() {
  const profiles = Storage.getProfiles();
  const currentId = Storage.getCurrentProfile()?.id;
  // v4.8：預設人物主星 fallback，允許讀取 userBirthData.mingStar，
  // 避免「電腦已排武曲坐命、手機顯示尚未排盤」的跨裝置斷層。
  const fallbackStar = Storage.getUserBirthData()?.mingStar || null;

  elements.list.innerHTML = profiles.map(p => {
    const isActive = p.id === currentId;
    const effectiveStar = p.mingStar || ((p.id === 'p_self' || p.isDefault) ? fallbackStar : null);
    const starText = effectiveStar ? `${effectiveStar}坐命` : '尚未排盤';

    return `
      <div class="persona-list-item ${isActive ? 'active' : ''}"
           data-profile-id="${p.id}"
           role="button"
           tabindex="0"
           aria-pressed="${isActive ? 'true' : 'false'}"
           onclick="window.__selectPersona('${p.id}')"
           onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); window.__selectPersona('${p.id}'); }">
        <div class="persona-list-item-avatar">${renderAvatar(p)}</div>
        <div class="persona-list-item-info">
          <div class="persona-list-item-name">${escapeHtml(p.nickname)}</div>
          <div class="persona-list-item-meta">${getRelLabel(p.relationship)}</div>
        </div>
        <div class="persona-list-item-star">${escapeHtml(starText)}</div>
      </div>
    `;
  }).join('');

  renderSyncGuidance(profiles);
}

/**
 * v4.8：當所有人物都「尚未排盤」時，在人物面板加一行極簡引導提示
 * 「已在電腦排過盤？在電腦點『同步到手機』掃碼 3 秒帶入」
 */
function renderSyncGuidance(profiles) {
  const hintId = 'persona-sync-hint';
  const existing = document.getElementById(hintId);
  if (existing) existing.remove();

  const allEmpty = profiles.every(p => !p.mingStar);
  if (!allEmpty) return;

  const hint = document.createElement('div');
  hint.id = hintId;
  hint.className = 'persona-sync-hint';
  hint.innerHTML = `
    <div class="persona-sync-hint-text">已在電腦排過盤？在電腦點「同步到手機」掃碼 3 秒帶入</div>
    <button type="button" class="persona-sync-hint-btn" id="persona-sync-open-btn">同步到手機</button>
  `;
  elements.list?.after(hint);

  hint.querySelector('#persona-sync-open-btn')?.addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent('openSyncModal'));
  });
}

// ===== 選擇人物 =====
export function selectPersona(profileId) {
  const success = Storage.setCurrentProfile(profileId);
  if (!success) return;

  applyPersonaTheme(profileId);
  updatePersonaIndicator();
  closePersonaPanel();
  vibrate(30);

  // 通知其他模組刷新視圖
  window.dispatchEvent(new CustomEvent('personaChanged', { detail: { profileId } }));
}

// ===== 應用人物主題 =====
function applyPersonaTheme(profileId) {
  const profile = Storage.getProfiles().find(p => p.id === profileId);
  if (!profile) return;

  const fallbackStar = (profile.id === 'p_self' || profile.isDefault)
    ? Storage.getUserBirthData()?.mingStar
    : null;
  const effectiveStar = profile.mingStar || fallbackStar || null;

  const themeMap = {
    '紫微': 'zrw', '天機': 'tjj', '太陽': 'tyy', '武曲': 'wqx',
    '天同': 'ttd', '廉貞': 'lzh', '天府': 'tfs', '太陰': 'tyyin',
    '貪狼': 'tlq', '巨門': 'jmk', '破軍': 'pjj', '七殺': 'qsh',
    // v4.8：補齊天相／天梁，確保全部 14 主星主題一致
    '天相': 'txx', '天梁': 'tlx'
  };

  const themeId = themeMap[effectiveStar] || 'default';
  document.body.removeAttribute('data-persona-theme');
  document.body.setAttribute('data-persona-theme', themeId);

  // 全站鎖定品牌鎏金（#c9a84c）：清除任何舊版本遺留的 --accent 覆寫，
  // 主星專屬色僅供 --persona-accent 參考，絕不把整顆主按鈕改成灰階或赤紅。
  const root = document.documentElement;
  root.style.removeProperty('--accent');
  root.style.removeProperty('--accent-alpha');
  root.style.removeProperty('--accent-glow');

  const starColor = profile.colorDNA?.primary || Storage.getDefaultColorDNA(effectiveStar).primary;
  if (starColor) {
    root.style.setProperty('--persona-accent', starColor);
  } else {
    root.style.removeProperty('--persona-accent');
  }
}

// ===== 更新頂部指示器 =====
function updatePersonaIndicator() {
  const profile = Storage.getCurrentProfile();
  if (!profile) return;
  if (elements.avatar) {
    // 保護頂部 Lucide SVG 頭像：不可用文字/Emoji 覆蓋既有向量圖示
    elements.avatar.innerHTML = renderAvatar(profile);
  }
  if (elements.name) elements.name.textContent = profile.nickname;
}

/**
 * 渲染人物頭像（安全處理使用者自訂 avatar 與預設向量圖示）
 * @param {object} profile 人物物件
 * @returns {string} HTML 字串
 */
function renderAvatar(profile) {
  const custom = typeof profile?.avatar === 'string' ? profile.avatar.trim() : '';
  if (!custom) return getDefaultAvatar(profile?.relationship);
  // 允許使用者自訂的 SVG 圖示原樣輸出（向量圖示為本產品既有格式）
  if (/^<svg[\s>]/i.test(custom)) return custom;
  // 其他字串一律轉義，避免 XSS
  return `<span class="persona-avatar-text">${escapeHtml(custom)}</span>`;
}

// ===== 載入當前人物 =====
function loadCurrentPersona() {
  const profile = Storage.getCurrentProfile();
  if (profile) {
    applyPersonaTheme(profile.id);
    updatePersonaIndicator();
  }
}

// ===== 新增人物 Modal =====

function openAddModal() {
  addModalStep = 1;
  resetForm();
  initPersonaShichen();
  showAddModalStep(1);
  closePersonaPanel();
  elements.modal.classList.remove('hidden');
}

function closeAddModal() {
  elements.modal.classList.add('hidden');
}

function resetForm() {
  Object.values(elements.inputs).forEach(input => { if (input) input.value = ''; });
  elements.inputs.relationship.value = 'self';
  elements.inputs.gender.value = 'm';
  if (elements.preview) elements.preview.innerHTML = '';
  syncPersonaShichen();
}

function showAddModalStep(step) {
  elements.modal.querySelectorAll('.persona-step').forEach(el => el.classList.remove('active'));
  const target = elements.modal.querySelector(`[data-step="${step}"]`);
  if (target) target.classList.add('active');

  // 按鈕狀態
  const isFirst = step === 1;
  const isLast = step === 3;

  if (elements.stepPrev) elements.stepPrev.classList.toggle('hidden', isFirst);
  if (elements.stepNext) elements.stepNext.classList.toggle('hidden', isLast);
  if (elements.saveBtn) elements.saveBtn.classList.toggle('hidden', !isLast);

  addModalStep = step;
}

async function handleStepNext() {
  if (addModalStep === 1) {
    if (!elements.inputs.nickname.value.trim()) {
      elements.inputs.nickname.focus();
      return;
    }
    showAddModalStep(2);
  } else if (addModalStep === 2) {
    if (!elements.inputs.year.value || !elements.inputs.month.value || !elements.inputs.day.value) {
      elements.inputs.year.focus();
      return;
    }
    showAddModalStep(3);
    await computeAndPreview();
  }
}

function handleStepPrev() {
  if (addModalStep > 1) showAddModalStep(addModalStep - 1);
}

async function computeAndPreview() {
  try {
    // 早子時（0 時）不可被 `|| 12` 吃掉：NaN 才回退預設值
    const rawHour = parseInt(elements.inputs.hour.value, 10);
    const hour = Number.isNaN(rawHour) ? 12 : rawHour;
    const rawYear = parseInt(elements.inputs.year.value, 10);
    const rawMonth = parseInt(elements.inputs.month.value, 10);
    const rawDay = parseInt(elements.inputs.day.value, 10);

    if (Number.isNaN(rawYear) || Number.isNaN(rawMonth) || Number.isNaN(rawDay)) {
      toast('請填寫完整的出生日期', 'error');
      showAddModalStep(2);
      return;
    }
    if (rawMonth < 1 || rawMonth > 12 || rawDay < 1 || rawDay > 31 || hour < 0 || hour > 23) {
      toast('出生日期或時辰格式不正確', 'error');
      showAddModalStep(2);
      return;
    }

    const birthData = {
      year: rawYear,
      month: rawMonth,
      day: rawDay,
      hour,
      gender: elements.inputs.gender.value
    };

    // 關鍵修復：必須傳入 gender，否則新增人物時會用預設男命排盤，
    // 導致女性人物的命盤與大限完全錯誤（上市紅線 Bug）
    const result = castZiwei(birthData.year, birthData.month, birthData.day, birthData.hour, birthData.gender);
    const mingStar = result.mingStar || '天同';
    const colorDNA = Storage.getDefaultColorDNA(mingStar);

    // 正規化星名：mingStars 可能為字串或 { name } 物件，不可直接 .join()
    const starNames = (result.mingStars || [])
      .map(s => (typeof s === 'string' ? s : s?.name))
      .filter(Boolean);

    elements._pendingProfile = {
      nickname: elements.inputs.nickname.value.trim(),
      relationship: elements.inputs.relationship.value,
      birthData,
      mingStar,
      mingStars: result.mingStars || [],
      colorDNA
    };

    if (elements.preview) {
      elements.preview.innerHTML = `
        <div class="persona-preview-header">
          <div class="persona-preview-avatar">${getDefaultAvatar(elements.inputs.relationship.value)}</div>
          <div>
            <div class="persona-preview-name">${escapeHtml(elements.inputs.nickname.value.trim())}</div>
            <div class="persona-preview-detail">${birthData.year}/${birthData.month}/${birthData.day} ${birthData.hour}時</div>
          </div>
        </div>
        <div class="persona-preview-star">${icon('sparkles', 14)} ${escapeHtml(mingStar)}坐命</div>
        <div class="persona-preview-detail" style="margin-top:8px">${escapeHtml(starNames.slice(0, 3).join(' · '))}</div>
      `;
    }
  } catch (err) {
    console.error('排盤失敗:', err);
    toast('排盤失敗，請確認出生日期是否正確', 'error');
    showAddModalStep(2);
  }
}

function handleSaveNewPersona() {
  const pending = elements._pendingProfile;
  if (!pending) return;
  const newProfile = Storage.addProfile(pending);
  selectPersona(newProfile.id);
  closeAddModal();
  elements._pendingProfile = null;
}

// ===== 工具函式 =====

function getRelLabel(rel) {
  return { self: '自己', partner: '伴侶', family: '家人', friend: '朋友', client: '客戶' }[rel] || rel;
}

/**
 * 取得預設人物頭像（極細線向量 SVG，統一取代系統 Emoji）
 * @param {string} rel 人物關係
 * @returns {string} SVG 字串
 */
function getDefaultAvatar(rel) {
  const map = {
    self: 'user',
    partner: 'flower',
    family: 'flower',
    friend: 'sparkles',
    client: 'crown'
  };
  return icon(map[rel] || 'user', 15);
}

/**
 * HTML 轉義（防止使用者輸入注入到 DOM）
 * @param {*} str
 * @returns {string}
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

function hexToRgba(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function vibrate(ms) {
  if ('vibrate' in navigator) navigator.vibrate(ms);
}

// 暴露全域
window.__selectPersona = selectPersona;
