/**
 * 跨 App 追問 AI 直達模組 v1.0
 *
 * 目的：降低「複製卦盤 → 貼進 ChatGPT / Gemini」的操作摩擦。
 * 使用者點擊一次即完成「複製 + 開啟外部 AI 頁」，開啟後直接貼上即可續問。
 *
 * 設計原則：
 *  1. 剪貼簿失敗時不可掉單 —— 一律退回可選取的 Prompt 文字（showPromptFallback）。
 *  2. 使用 `noopener,noreferrer` 開啟外部連結，避免反向竄改本頁。
 *  3. 純函式化，不依賴 DOM 結構（僅在點擊時查詢按鈕）。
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
