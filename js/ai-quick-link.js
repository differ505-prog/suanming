/**
 * 跨 App 追問 AI 直達模組 v2.0
 *
 * 目的：降低「複製卦盤 → 貼進 ChatGPT / Gemini」的操作摩擦。
 * 使用者點擊一次即完成「複製 + 開啟外部 AI 頁」，開啟後直接貼上即可續問。
 *
 * v2.0 新增「記憶慣用 AI 偏好」：
 *  - 使用者首次選擇 ChatGPT / Gemini / 純複製後，偏好會被記住。
 *  - 回訪時介面從 3 顆按鈕縮為 1 顆專屬主按鈕（1 鍵直達）。
 *  - 偏好透過 `preferredAiChanged` 事件即時同步至梅花／六爻／紫微三引擎。
 *
 * 設計原則：
 *  1. 剪貼簿失敗時不可掉單 —— 一律退回可選取的 Prompt 文字（showPromptFallback）。
 *  2. 使用 `noopener,noreferrer` 開啟外部連結，避免反向竄改本頁。
 *  3. `localStorage` 不可用（隱私模式／權限受限）時安全降級為「不記憶」。
 *  4. 純函式化，不依賴 DOM 結構（僅在點擊時查詢按鈕）。
 */

/** 支援的外部 AI 服務對照表 */
export const AI_TARGETS = {
  chatgpt: {
    label: 'ChatGPT',
    url: 'https://chatgpt.com/'
  },
  gemini: {
    label: 'Gemini',
    url: 'https://gemini.google.com/app'
  }
};

/** 可持久化的偏好值（'copy' 代表純複製模式，不開外部頁） */
export const AI_PREFERENCES = ['chatgpt', 'gemini', 'copy'];

/** localStorage 鍵名 */
export const PREFERRED_AI_KEY = 'suanming_preferred_ai';

/** ChatGPT `?q=` 預填的最大 URL 長度（超過則安全回退，避免開啟失敗） */
export const MAX_PREFILL_URL_LENGTH = 2000;

/**
 * 取得指定 AI 服務的開啟網址
 * @param {string} target 'chatgpt' | 'gemini'
 * @returns {string|null} 網址；不支援的 target 回傳 null
 */
export function getAiTargetUrl(target) {
  const key = String(target || '').toLowerCase();
  return AI_TARGETS[key]?.url || null;
}

/**
 * 取得指定 AI 服務的顯示名稱
 * @param {string} target 'chatgpt' | 'gemini'
 * @returns {string} 顯示名稱（未知則回傳通用名稱）
 */
export function getAiTargetLabel(target) {
  const key = String(target || '').toLowerCase();
  return AI_TARGETS[key]?.label || 'AI 助手';
}

/**
 * 讀取使用者慣用 AI 偏好
 * @returns {'chatgpt'|'gemini'|'copy'|null} 偏好值；未設定或讀取失敗回傳 null
 */
export function getPreferredAi() {
  try {
    const raw = localStorage.getItem(PREFERRED_AI_KEY);
    if (raw == null) return null;
    const key = String(raw).toLowerCase();
    return AI_PREFERENCES.includes(key) ? key : null;
  } catch (e) {
    // localStorage 不可用（隱私模式／權限受限）→ 安全降級為不記憶
    console.warn('[ai-quick-link] 無法讀取慣用 AI 偏好：', e);
    return null;
  }
}

/**
 * 寫入使用者慣用 AI 偏好，並派發 `preferredAiChanged` 事件供三引擎即時同步
 * @param {'chatgpt'|'gemini'|'copy'|null} pref 偏好值；null 代表清除偏好
 * @returns {boolean} 是否寫入成功（localStorage 不可用時回傳 false）
 */
export function setPreferredAi(pref) {
  const key = pref == null ? null : String(pref).toLowerCase();

  // 非法值過濾：僅允許 AI_PREFERENCES 白名單
  if (key !== null && !AI_PREFERENCES.includes(key)) {
    console.warn('[ai-quick-link] 忽略不合法的慣用 AI 偏好：', pref);
    return false;
  }

  let written = true;
  try {
    if (key === null) {
      localStorage.removeItem(PREFERRED_AI_KEY);
    } else {
      localStorage.setItem(PREFERRED_AI_KEY, key);
    }
  } catch (e) {
    // localStorage 不可用 → 不記憶偏好，但操作流程仍可正常進行
    console.warn('[ai-quick-link] 無法寫入慣用 AI 偏好：', e);
    written = false;
  }

  // 派發事件：讓已開啟的三引擎區塊即時同步
  // （即使寫入失敗也同步，避免 UI 與實際狀態不一致）
  try {
    window.dispatchEvent(new CustomEvent('preferredAiChanged', { detail: { pref: key } }));
  } catch (e) {
    console.warn('[ai-quick-link] 無法派發 preferredAiChanged 事件：', e);
  }

  return written;
}

/**
 * 建立外部 AI 開啟網址
 *
 * ChatGPT：短文字時附帶 `?q=` 直接預填（省去手動貼上）；
 *           超過長度上限時安全回退為首頁（仍搭配剪貼簿複製，不會掉單）。
 * Gemini：一律使用固定網址（搭配剪貼簿複製，開啟後直接貼上）。
 *
 * @param {string} target 'chatgpt' | 'gemini'
 * @param {string} promptText 卦盤文字（僅 ChatGPT 會用於預填）
 * @returns {string|null} 網址；不支援的 target 回傳 null
 */
export function buildAiLaunchUrl(target, promptText = '') {
  const key = String(target || '').toLowerCase();
  const base = AI_TARGETS[key]?.url;
  if (!base) return null;

  if (key !== 'chatgpt') return base;

  const text = typeof promptText === 'string' ? promptText.trim() : '';
  if (!text) return base;

  const prefilled = `${base}?q=${encodeURIComponent(text)}`;
  // 超長網址可能導致開啟失敗 → 安全回退到首頁（剪貼簿仍會複製，不掉單）
  if (prefilled.length > MAX_PREFILL_URL_LENGTH) return base;

  return prefilled;
}

/**
 * 開啟外部 AI 頁（pop-up 被瀏覽器阻擋時回傳 false，讓呼叫端決定降級策略）
 * @param {string} url 目標網址
 * @returns {boolean} 是否成功開啟
 */
export function openExternalAi(url) {
  if (!url) return false;
  try {
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    // window.open 回傳 null 代表被瀏覽器攔截（通常是因為非使用者直接觸發）
    return !!win;
  } catch (e) {
    console.warn('[ai-quick-link] 無法開啟外部 AI 頁：', e);
    return false;
  }
}

/**
 * 偏好主按鈕文案
 * @param {string} pref 'chatgpt' | 'gemini' | 'copy'
 * @param {string} copyLabel 純複製模式文案
 * @returns {string}
 */
export function getPreferredCtaLabel(pref, copyLabel = '一鍵複製完整卦盤') {
  if (pref === 'chatgpt') return '一鍵送去 ChatGPT 解讀 ↗';
  if (pref === 'gemini') return '一鍵送去 Gemini 解讀 ↗';
  if (pref === 'copy') return copyLabel;
  return copyLabel;
}

/**
 * 偏好狀態列文案
 * @param {string} pref 'chatgpt' | 'gemini' | 'copy'
 * @returns {string}
 */
export function getPreferredStatusLabel(pref) {
  if (pref === 'chatgpt') return '已記住慣用 ChatGPT';
  if (pref === 'gemini') return '已記住慣用 Gemini';
  if (pref === 'copy') return '純複製模式';
  return '';
}

/**
 * 共用 UI 控制器：同步「記憶慣用 AI」單一主按鈕狀態
 *
 * 未設定偏好 → 隱藏 `.ai-preferred-wrap`，直接顯示對稱的 `.ai-quick-links` 與純複製鈕。
 * 已設定偏好 → 顯示 `.ai-preferred-wrap`（1 顆主按鈕 + 極簡狀態列），
 *              並將 `.ai-other-options` 收合（3 鈕縮為 1 鈕）。
 *
 * @param {HTMLElement} sectionEl `.ai-prompt-section` 容器
 * @param {object} options
 * @param {Function} options.onPreferredAction 點擊主按鈕時的動作（(pref) => void）
 * @param {string} [options.copyLabel] 純複製模式文案
 * @returns {object|null} 目前偏好（null 代表未設定）
 */
export function syncPreferredAiSection(sectionEl, options = {}) {
  if (!sectionEl) return null;

  const { onPreferredAction, copyLabel = '一鍵複製完整卦盤' } = options;
  const pref = getPreferredAi();

  const preferredWrap = sectionEl.querySelector('.ai-preferred-wrap');
  const ctaBtn = sectionEl.querySelector('.ai-preferred-cta');
  const statusEl = sectionEl.querySelector('.ai-pref-status');
  const switchBtn = sectionEl.querySelector('.ai-pref-switch-btn');
  const otherOptions = sectionEl.querySelector('.ai-other-options');
  const quickLinks = sectionEl.querySelector('.ai-quick-links');

  // 首次使用（無偏好）：隱藏主按鈕區塊，直接攤開雙選一 + 純複製鈕（零額外點擊）
  if (!pref) {
    preferredWrap?.classList.add('hidden');
    ctaBtn?.classList.remove('hidden');
    otherOptions?.classList.remove('is-collapsed');
    quickLinks?.classList.remove('hidden');
    return null;
  }

  // 已記住偏好：3 鈕縮為 1 鈕
  preferredWrap?.classList.remove('hidden');
  if (ctaBtn) {
    ctaBtn.classList.remove('hidden');
    ctaBtn.textContent = getPreferredCtaLabel(pref, copyLabel);
    ctaBtn.dataset.aiTarget = pref;
  }
  if (statusEl) statusEl.textContent = getPreferredStatusLabel(pref);
  // 收合整個 .ai-other-options 即可達成「3 鈕縮為 1 鈕」。
  // 注意：不可對 .ai-quick-links 額外加 hidden —— 展開時若仍帶 hidden，
  //       ChatGPT / Gemini 雙按鈕會完全消失，用戶將永遠無法切換回另一個 AI。
  otherOptions?.classList.add('is-collapsed');
  quickLinks?.classList.remove('hidden');

  // 主按鈕：依目前偏好直接派發對應動作
  if (ctaBtn && typeof onPreferredAction === 'function') {
    ctaBtn.onclick = () => onPreferredAction(pref);
  }

  // 切換鈕：展開／收合其他選項，讓用戶隨時改選
  if (switchBtn) {
    switchBtn.onclick = () => {
      const collapsed = otherOptions?.classList.toggle('is-collapsed');
      switchBtn.textContent = collapsed ? '切換其他 AI ▾' : '收起選項 ▴';
      switchBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    };
    switchBtn.textContent = '切換其他 AI ▾';
    switchBtn.setAttribute('aria-expanded', 'false');
  }

  return pref;
}

/**
 * 建立「記憶慣用 AI」區塊的 HTML（供三引擎共用同一份結構）
 * @param {string} copyLabel 純複製模式文案
 * @returns {string} HTML 字串
 */
export function buildPreferredAiHtml(copyLabel = '一鍵複製完整卦盤') {
  return `
        <div class="ai-preferred-wrap hidden">
          <button type="button" class="btn-primary ai-preferred-cta">${copyLabel}</button>
          <div class="ai-pref-switch-row">
            <span class="ai-pref-status"></span>
            <button type="button" class="ai-pref-switch-btn" aria-expanded="false">切換其他 AI ▾</button>
          </div>
        </div>
  `;
}
