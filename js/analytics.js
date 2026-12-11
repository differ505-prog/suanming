/**
 * 輕量埋點與 Vercel Web Analytics 橋接模組
 *
 * - 所有事件照常寫入本機 localStorage['suanming_events']（最多 1000 筆），供本機統計與離線回顧使用。
 * - 僅將核心階段轉換事件去識別化轉送至 Vercel Web Analytics（window.va）：
 *   1. divination -> cast_done（{ engine, method }）
 *   2. copy_ai_prompt -> ai_export（{ engine, target }）
 * - 單一事件嚴格控制在 2 個屬性以內（符合 Vercel Pro Web Analytics 限制），
 *   且絕不上傳提問文字、出生年月或任何個人隱私資訊。
 */

const LOCAL_EVENTS_KEY = 'suanming_events';
const IGNORE_SELF_KEY = 'suanming_ignore_self';
const MAX_LOCAL_EVENTS = 1000;

/**
 * 檢查目前裝置是否開啟「排除自己測試流量」
 * @param {Storage|null} storage
 * @returns {boolean}
 */
export function isSelfIgnored(storage) {
  if (!storage) return false;
  try {
    return storage.getItem(IGNORE_SELF_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * 從網址讀取 `?ignore_self=1`，寫入本機排除旗標並清除網址參數（避免分享連結污染他人流量）
 * @param {object} [runtime] 測試注入用（location / history / localStorage）
 * @returns {boolean} 是否成功寫入排除旗標
 */
export function captureIgnoreSelfFromUrl(runtime = {}) {
  const loc = runtime.location !== undefined
    ? runtime.location
    : (typeof window !== 'undefined' ? window.location : null);
  const historyObj = runtime.history !== undefined
    ? runtime.history
    : (typeof window !== 'undefined' ? window.history : null);
  const storage = runtime.localStorage !== undefined
    ? runtime.localStorage
    : (typeof localStorage !== 'undefined' ? localStorage : null);

  if (!loc || !loc.search) return false;
  let params;
  try {
    params = new URLSearchParams(loc.search);
  } catch {
    return false;
  }
  if (params.get('ignore_self') !== '1') return false;

  let saved = false;
  if (storage) {
    try {
      storage.setItem(IGNORE_SELF_KEY, '1');
      saved = true;
    } catch {
      saved = false;
    }
  }

  // 清除網址參數，避免把「排除自己」的設定透過分享連結帶給其他訪客
  if (historyObj && typeof historyObj.replaceState === 'function') {
    params.delete('ignore_self');
    const qs = params.toString();
    const cleanUrl = `${loc.pathname}${qs ? `?${qs}` : ''}${loc.hash || ''}`;
    try {
      historyObj.replaceState({}, '', cleanUrl);
    } catch {
      /* 無法改寫網址時仍保留已寫入的旗標 */
    }
  }

  return saved;
}

/**
 * 寫入事件至本機並轉送核心轉換事件至 Vercel Web Analytics
 * @param {string} event 事件名稱
 * @param {Record<string, unknown>} [properties] 附帶屬性
 * @param {object} [runtime] 測試注入用（預設使用全域 localStorage / window.va）
 */
export function trackEvent(event, properties = {}, runtime = {}) {
  const storage = runtime.localStorage !== undefined
    ? runtime.localStorage
    : (typeof localStorage !== 'undefined' ? localStorage : null);
  const vaFn = runtime.va !== undefined
    ? runtime.va
    : (typeof window !== 'undefined' ? window.va : null);

  if (storage) {
    try {
      const data = JSON.parse(storage.getItem(LOCAL_EVENTS_KEY) || '[]');
      data.push({
        event,
        properties,
        ts: Date.now(),
        date: new Date().toISOString().slice(0, 10)
      });
      if (data.length > MAX_LOCAL_EVENTS) data.splice(0, data.length - MAX_LOCAL_EVENTS);
      storage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(data));
    } catch {
      // 本機埋點寫入失敗不影響主流程
    }
  }

  // 若已於戰情室勾選「排除這台測試裝置」，則僅留本機紀錄，不上傳 Vercel
  if (isSelfIgnored(storage)) return;

  forwardToVercelAnalytics(vaFn, event, properties);
}

/**
 * 將核心階段指標事件轉送至 Vercel Web Analytics
 * @param {Function|null|undefined} vaFn
 * @param {string} event
 * @param {Record<string, unknown>} [properties]
 */
function forwardToVercelAnalytics(vaFn, event, properties = {}) {
  if (typeof vaFn !== 'function') return;

  try {
    if (event === 'divination') {
      vaFn('event', {
        name: 'cast_done',
        data: {
          engine: String(properties.engine || 'meihua'),
          method: String(properties.method || 'unknown')
        }
      });
      return;
    }

    if (event === 'copy_ai_prompt') {
      vaFn('event', {
        name: 'ai_export',
        data: {
          engine: String(properties.engine || 'meihua'),
          target: String(properties.target || 'clipboard')
        }
      });
    }
  } catch {
    // 外部統計異常不阻斷核心占卜與複製功能
  }
}
