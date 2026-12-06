/**
 * v4.8 跨裝置命盤同步模組（零後端・零登入・生辰絕不外洩）
 *
 * 設計原則：
 * 1. 同步資料全部編碼在 URL Hash（#sync=）中，**絕不使用 query string**，
 *    因此生辰資料不會出現在任何伺服器日誌、Referer 或瀏覽器歷史記錄中。
 * 2. 匯入後立即以 history.replaceState 清除 URL Hash。
 * 3. QR 碼完全在瀏覽器端離線產生（純 JS 實作），**絕不呼叫任何外部 QR API**。
 * 4. 所有解析路徑皆為「失敗回傳 null / 錯誤物件」，絕不拋錯、絕不毀損既有資料。
 */

import {
  loadData,
  saveData,
  getUserBirthData,
  getProfiles,
  getDefaultColorDNA
} from './storage.js';

// ===== 常數 =====
export const SYNC_VERSION = 1;
export const SYNC_HASH_KEY = 'sync';
export const MAX_PROFILE_PAYLOAD = 6;
export const MAX_NICKNAME_LENGTH = 24;
export const MAX_STRING_LENGTH = 64;

// ===== Base64URL 編碼（UTF-8 安全）=====

/**
 * UTF-8 字串 → Base64URL
 * @param {string} str
 * @returns {string}
 */
function encodeBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(bytes).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Base64URL → UTF-8 字串
 * @param {string} b64url
 * @returns {string|null} 解碼失敗回傳 null
 */
function decodeBase64Url(b64url) {
  try {
    const normalized = String(b64url).replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    let binary;
    if (typeof atob === 'function') {
      binary = atob(padded);
    } else {
      binary = Buffer.from(padded, 'base64').toString('binary');
    }
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return null;
  }
}

// ===== 驗證工具 =====

/**
 * 去除 HTML 標籤並裁切字串長度（防注入）
 * @param {any} value
 * @param {number} [maxLength]
 * @returns {string|null}
 */
function sanitizeString(value, maxLength = MAX_STRING_LENGTH) {
  if (typeof value !== 'string') return null;
  const stripped = value.replace(/<[^>]*>/g, '').trim();
  if (!stripped) return null;
  return stripped.slice(0, maxLength);
}

/**
 * 驗證生辰欄位範圍
 * @param {any} birthData
 * @returns {object|null}
 */
function sanitizeBirthData(birthData) {
  if (!birthData || typeof birthData !== 'object' || Array.isArray(birthData)) return null;

  const year = Number(birthData.year);
  const month = Number(birthData.month);
  const day = Number(birthData.day);
  const hour = Number(birthData.hour);

  const validYear = Number.isInteger(year) && year >= 1900 && year <= 2100;
  const validMonth = Number.isInteger(month) && month >= 1 && month <= 12;
  const validDay = Number.isInteger(day) && day >= 1 && day <= 31;
  const validHour = hour === 0 || (Number.isInteger(hour) && hour >= 0 && hour <= 23);

  if (!validYear || !validMonth || !validDay || !validHour) return null;

  const gender = birthData.gender === 'm' || birthData.gender === 'f'
    ? birthData.gender
    : (birthData.gender === '男' ? 'm' : (birthData.gender === '女' ? 'f' : null));

  return { year, month, day, hour, gender };
}

// ===== 建立同步Payload =====

/**
 * 建立跨裝置同步 Payload（精簡核心身分資料）
 * @param {object} [options]
 * @param {object} [options.data] 來源資料（預設取 localStorage）
 * @param {boolean} [options.primaryOnly=false] true=只打包主要人物（QR 容量降級用）
 * @returns {object}
 */
export function buildSyncPayload(options = {}) {
  const { data, primaryOnly = false } = options;
  const source = data || loadData();

  const ubd = source.userBirthData;
  const userBirthData = ubd ? {
    year: ubd.year ?? null,
    month: ubd.month ?? null,
    day: ubd.day ?? null,
    hour: ubd.hour ?? null,
    gender: ubd.gender ?? null,
    mingStar: sanitizeString(ubd.mingStar, MAX_STRING_LENGTH),
    mingStars: Array.isArray(ubd.mingStars)
      ? ubd.mingStars.map(s => sanitizeString(typeof s === 'string' ? s : s?.name, MAX_STRING_LENGTH)).filter(Boolean).slice(0, 14)
      : []
  } : null;

  const allProfiles = Array.isArray(source.profiles) ? source.profiles : [];
  let profiles = allProfiles.map(p => ({
    id: sanitizeString(p.id, MAX_STRING_LENGTH),
    nickname: sanitizeString(p.nickname, MAX_NICKNAME_LENGTH),
    isDefault: Boolean(p.isDefault),
    relationship: sanitizeString(p.relationship, MAX_STRING_LENGTH) || 'friend',
    birthData: sanitizeBirthData(p.birthData),
    mingStar: sanitizeString(p.mingStar, MAX_STRING_LENGTH),
    mingStars: Array.isArray(p.mingStars)
      ? p.mingStars.map(s => sanitizeString(typeof s === 'string' ? s : s?.name, MAX_STRING_LENGTH)).filter(Boolean).slice(0, 14)
      : [],
    colorDNA: p.colorDNA && typeof p.colorDNA === 'object' ? {
      primary: sanitizeString(p.colorDNA.primary, 32),
      secondary: sanitizeString(p.colorDNA.secondary, 32),
      font: sanitizeString(p.colorDNA.font, 32),
      iconStyle: sanitizeString(p.colorDNA.iconStyle, 32),
      accentPattern: sanitizeString(p.colorDNA.accentPattern, 32)
    } : null
  })).filter(p => p.id && p.nickname);

  // 降級策略分兩層：
  // 1) 完整 payload 最多帶 MAX_PROFILE_PAYLOAD 位人物（避免連結過長）
  // 2) primaryOnly=true（QR 容量降級）時只帶主要人物（預設人物 + 目前人物）
  if (profiles.length > MAX_PROFILE_PAYLOAD) {
    profiles = profiles.slice(0, MAX_PROFILE_PAYLOAD);
  }

  if (primaryOnly) {
    const primaryIds = new Set(['p_self', source.currentPersonaId]);
    const primary = profiles.filter(p => primaryIds.has(p.id) || p.isDefault);
    profiles = primary.length > 0 ? primary.slice(0, 2) : profiles.slice(0, 1);
  }

  return {
    v: SYNC_VERSION,
    userBirthData,
    profiles,
    preferredAi: sanitizeString(source.preferredAi, MAX_STRING_LENGTH)
  };
}

// ===== 精簡短鍵格式（v4.8.1：單人「武曲坐命」連結壓縮至 <= 220 bytes）=====

/**
 * 精簡後的短鍵欄位對照表
 * 說明：`colorDNA` 可由 `getDefaultColorDNA(mingStar)` 於匯入端重建，
 *      故不打包（大幅縮減連結長度）；欄位名縮短以壓縮 Base64 編碼後的體積。
 */
const COMPACT_KEYS = {
  userBirthData: 'b',
  profiles: 'p',
  preferredAi: 'ai'
};

/**
 * 將完整 payload 轉為精簡短鍵格式
 * @param {object} payload
 * @returns {object}
 */
function toCompactPayload(payload) {
  const compact = { v: SYNC_VERSION };

  const ubd = payload.userBirthData;
  // 精簡關鍵：預設人物（p_self）與 userBirthData 通常是同一份資料，
  // 故 p 陣列中省略「與 userBirthData 重複」的項目，由匯入端自動還原。
  const defaultProfile = (payload.profiles || []).find(p => p.isDefault || p.id === 'p_self') || null;
  const defaultId = defaultProfile ? defaultProfile.id : null;

  if (ubd) {
    // [year, month, day, hour, gender, mingStar, mingStars]
    compact[COMPACT_KEYS.userBirthData] = [
      ubd.year ?? null,
      ubd.month ?? null,
      ubd.day ?? null,
      ubd.hour ?? null,
      ubd.gender ?? null,
      ubd.mingStar ?? null,
      Array.isArray(ubd.mingStars) && ubd.mingStars.length ? ubd.mingStars : null
    ];
  }

  if (Array.isArray(payload.profiles) && payload.profiles.length) {
    // [id, nickname, isDefault, relationship, birthData, mingStar, mingStars]
    // 刻意省略 colorDNA（匯入端可由 getDefaultColorDNA 重建）
    // 刻意省略「預設人物的 birthData / mingStar / mingStars」（與 userBirthData 重複）
    compact[COMPACT_KEYS.profiles] = payload.profiles.map(p => {
      const isDefault = Boolean(p.isDefault) || p.id === 'p_self';
      const bd = p.birthData;
      const dupDefault = isDefault && ubd && defaultId === p.id;
      return [
        p.id ?? null,
        p.nickname ?? null,
        isDefault ? 1 : 0,
        p.relationship ?? null,
        dupDefault ? null : (bd ? [bd.year ?? null, bd.month ?? null, bd.day ?? null, bd.hour ?? null, bd.gender ?? null] : null),
        dupDefault ? null : (p.mingStar ?? null),
        (dupDefault || !Array.isArray(p.mingStars) || !p.mingStars.length) ? null : p.mingStars
      ];
    });
  }

  if (payload.preferredAi) {
    compact[COMPACT_KEYS.preferredAi] = payload.preferredAi;
  }

  return compact;
}

/**
 * 將精簡短鍵格式還原為完整 payload
 * @param {object} compact
 * @returns {object|null}
 */
function fromCompactPayload(compact) {
  if (!compact || typeof compact !== 'object') return null;

  const payload = { v: SYNC_VERSION, userBirthData: null, profiles: [], preferredAi: null };

  const ubd = compact[COMPACT_KEYS.userBirthData];
  if (Array.isArray(ubd)) {
    payload.userBirthData = {
      year: ubd[0] ?? null,
      month: ubd[1] ?? null,
      day: ubd[2] ?? null,
      hour: ubd[3] ?? null,
      gender: ubd[4] ?? null,
      mingStar: typeof ubd[5] === 'string' ? ubd[5] : null,
      mingStars: Array.isArray(ubd[6]) ? ubd[6] : []
    };
  }

  const profiles = compact[COMPACT_KEYS.profiles];
  if (Array.isArray(profiles)) {
    payload.profiles = profiles.map(arr => {
      if (!Array.isArray(arr)) return null;
      const bd = Array.isArray(arr[4]) ? arr[4] : null;
      const isDefault = Boolean(arr[2]);
      // 精簡格式會省略「預設人物與 userBirthData 重複」的欄位 → 於此還原
      const needRestore = isDefault && payload.userBirthData;
      return {
        id: typeof arr[0] === 'string' ? arr[0] : null,
        nickname: typeof arr[1] === 'string' ? arr[1] : null,
        isDefault,
        relationship: typeof arr[3] === 'string' ? arr[3] : 'friend',
        birthData: bd ? {
          year: bd[0] ?? null,
          month: bd[1] ?? null,
          day: bd[2] ?? null,
          hour: bd[3] ?? null,
          gender: bd[4] ?? null
        } : (needRestore ? { ...payload.userBirthData } : null),
        mingStar: typeof arr[5] === 'string' ? arr[5] : (needRestore ? payload.userBirthData.mingStar : null),
        mingStars: Array.isArray(arr[6]) ? arr[6] : (needRestore ? payload.userBirthData.mingStars : []),
        // colorDNA 不打包 → 匯入端以 getDefaultColorDNA 重建
        colorDNA: null
      };
    }).filter(Boolean);
  }

  if (typeof compact[COMPACT_KEYS.preferredAi] === 'string') {
    payload.preferredAi = compact[COMPACT_KEYS.preferredAi];
  }

  return payload;
}

/**
 * 判斷 raw 是否為精簡短鍵格式
 * @param {any} raw
 * @returns {boolean}
 */
function isCompactPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  if (raw.userBirthData !== undefined || raw.profiles !== undefined) return false;
  return raw[COMPACT_KEYS.userBirthData] !== undefined
    || raw[COMPACT_KEYS.profiles] !== undefined
    || raw[COMPACT_KEYS.preferredAi] !== undefined;
}

/**
 * 產生同步 Token（Base64URL 字串）
 * 預設輸出「精簡短鍵格式」以大幅縮短連結長度（單人 <= 220 bytes）。
 * @param {object} [options] 同 buildSyncPayload
 * @param {boolean} [options.legacy=false] true=輸出舊完整鍵名格式（相容用）
 * @returns {string}
 */
export function buildSyncToken(options = {}) {
  const payload = buildSyncPayload(options);
  const output = options.legacy ? payload : toCompactPayload(payload);
  return encodeBase64Url(JSON.stringify(output));
}

/**
 * 產生完整同步連結（使用 URL Hash #sync=，絕不使用 query string）
 * @param {object} [options] 同 buildSyncPayload
 * @returns {string}
 */
export function buildSyncLink(options = {}) {
  const token = buildSyncToken(options);
  const base = (typeof location !== 'undefined' && location.origin && location.origin !== 'null')
    ? `${location.origin}${location.pathname}`
    : '';
  return `${base}#sync=${token}`;
}

// ===== 解析同步Payload =====

/**
 * 解析 #sync= Hash 字串為驗證後的 Payload
 * @param {string} hashStr 例如 "#sync=xxxx" 或 "sync=xxxx" 或 "xxxx"
 * @returns {object|null} 損毀或惡意 payload 一律回傳 null（絕不拋錯）
 */
export function parseSyncPayload(hashStr) {
  if (typeof hashStr !== 'string' || !hashStr.trim()) return null;

  // 取出 token：支援 "#sync=xxx" / "sync=xxx" / "#xxx"
  let token = hashStr.trim();
  const hashIndex = token.indexOf('#');
  if (hashIndex >= 0) token = token.slice(hashIndex + 1);
  if (!token) return null;

  const syncIndex = token.indexOf('sync=');
  if (syncIndex >= 0) {
    token = token.slice(syncIndex + 5);
  }
  // 移除可能存在的其他 hash 參數
  token = token.split('&')[0].trim();
  if (!token) return null;

  // Base64URL 特性檢查：只允許 [A-Za-z0-9\-_]
  if (!/^[A-Za-z0-9\-_]+$/.test(token)) return null;
  if (token.length > 20000) return null;

  const json = decodeBase64Url(token);
  if (!json) return null;

  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }

  // 同時相容「精簡短鍵格式」與「舊完整鍵名格式」
  if (isCompactPayload(parsed)) {
    parsed = fromCompactPayload(parsed);
  }

  return sanitizePayload(parsed);
}

/**
 * 白名單型別與欄位範圍驗證
 * @param {any} raw
 * @returns {object|null}
 */
function sanitizePayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (Number(raw.v) !== SYNC_VERSION) return null;

  let userBirthData = null;
  if (raw.userBirthData && typeof raw.userBirthData === 'object') {
    const bd = sanitizeBirthData(raw.userBirthData);
    if (bd) {
      userBirthData = {
        ...bd,
        mingStar: sanitizeString(raw.userBirthData.mingStar, MAX_STRING_LENGTH),
        mingStars: Array.isArray(raw.userBirthData.mingStars)
          ? raw.userBirthData.mingStars.map(s => sanitizeString(typeof s === 'string' ? s : s?.name, MAX_STRING_LENGTH)).filter(Boolean).slice(0, 14)
          : []
      };
    }
  }

  let profiles = [];
  if (Array.isArray(raw.profiles)) {
    profiles = raw.profiles
      .map(p => {
        if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
        const id = sanitizeString(p.id, MAX_STRING_LENGTH);
        const nickname = sanitizeString(p.nickname, MAX_NICKNAME_LENGTH);
        if (!id || !nickname) return null;
        return {
          id,
          nickname,
          isDefault: Boolean(p.isDefault),
          relationship: sanitizeString(p.relationship, MAX_STRING_LENGTH) || 'friend',
          birthData: sanitizeBirthData(p.birthData),
          mingStar: sanitizeString(p.mingStar, MAX_STRING_LENGTH),
          mingStars: Array.isArray(p.mingStars)
            ? p.mingStars.map(s => sanitizeString(typeof s === 'string' ? s : s?.name, MAX_STRING_LENGTH)).filter(Boolean).slice(0, 14)
            : [],
          colorDNA: p.colorDNA && typeof p.colorDNA === 'object' ? {
            primary: sanitizeString(p.colorDNA.primary, 32),
            secondary: sanitizeString(p.colorDNA.secondary, 32),
            font: sanitizeString(p.colorDNA.font, 32),
            iconStyle: sanitizeString(p.colorDNA.iconStyle, 32),
            accentPattern: sanitizeString(p.colorDNA.accentPattern, 32)
          } : null
        };
      })
      .filter(Boolean)
      .slice(0, 20);
  }

  const preferredAi = sanitizeString(raw.preferredAi, MAX_STRING_LENGTH);

  // 至少要有可用資料才視為有效 payload
  if (!userBirthData && profiles.length === 0) return null;

  return { v: SYNC_VERSION, userBirthData, profiles, preferredAi };
}

// ===== 套用同步Payload =====

/**
 * 判斷本地是否已排盤
 * @param {object} data
 * @returns {boolean}
 */
function hasLocalChart(data) {
  const pSelf = data.profiles?.find(p => p.id === 'p_self' || p.isDefault);
  return Boolean(data.userBirthData?.mingStar || pSelf?.mingStar);
}

/**
 * 套用同步 Payload 至本機
 * @param {object} payload parseSyncPayload 的結果
 * @param {'merge'|'replace'} [mode='merge']
 * @returns {{ ok: boolean, error?: string, needsConfirm?: boolean, imported?: { profiles: number }, mingStar?: string }}
 */
export function applySyncPayload(payload, mode = 'merge') {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, error: '同步資料格式錯誤，無法匯入' };
  }

  const data = loadData();

  // 情況一：本地尚未排盤 → 靜默零摩擦自動匯入
  if (!hasLocalChart(data)) {
    const imported = applyToData(data, payload, { replaceMain: false });
    saveData(data);
    return {
      ok: true,
      auto: true,
      imported: { profiles: imported },
      mingStar: payload.userBirthData?.mingStar || payload.profiles?.[0]?.mingStar || null
    };
  }

  // 情況二：本地已有命盤 → 需要用戶確認（絕不無聲覆蓋）
  if (mode !== 'replace') {
    return { ok: false, needsConfirm: true, error: '本機已有命盤資料，需確認是否合併同步' };
  }

  // 情況三：使用者已於確認對話框明確點選「合併同步」→ 允許覆寫主命盤
  const imported = applyToData(data, payload, { replaceMain: true });
  saveData(data);
  return {
    ok: true,
    auto: false,
    imported: { profiles: imported },
    mingStar: payload.userBirthData?.mingStar || payload.profiles?.[0]?.mingStar || null
  };
}

/**
 * 將 payload 合併寫入 data（就地修改）
 * @param {object} data
 * @param {object} payload
 * @param {object} [options]
 * @param {boolean} [options.replaceMain=false] true=允許覆寫本地主命盤與同名人物
 * @returns {number} 新增人物數
 */
function applyToData(data, payload, options = {}) {
  const { replaceMain = false } = options;
  let added = 0;

  // 匯入 userBirthData
  // replaceMain=true（用戶已明確點選「合併同步」）→ 直接採用對方命盤
  // replaceMain=false（本地尚未排盤）→ 僅在本地無主星時採用
  if (payload.userBirthData && (replaceMain || !data.userBirthData?.mingStar)) {
    data.userBirthData = {
      ...payload.userBirthData,
      savedAt: new Date().toISOString().slice(0, 10)
    };
  }

  // 合併 profiles（本地優先，僅新增不存在的 id）
  if (!Array.isArray(data.profiles)) data.profiles = [];
  const existingIds = new Set(data.profiles.map(p => p.id));

  for (const p of payload.profiles) {
    if (existingIds.has(p.id)) {
      const local = data.profiles.find(x => x.id === p.id);

      if (replaceMain && p.mingStar) {
        // 合併同步：允許覆寫同名人物（特別是 p_self）之命盤欄位，
        // 但完整保留 data.records / reflections / streak（不在此函式觸碰）
        if (local) {
          local.mingStar = p.mingStar;
          local.mingStars = p.mingStars || [];
          if (p.birthData) {
            local.birthData = p.birthData;
          }
          if (p.relationship) local.relationship = p.relationship;
          local.colorDNA = p.colorDNA || getDefaultColorDNA(p.mingStar);
        }
        continue;
      }

      // 本地同名但缺少命盤 → 補齊（自癒）
      if (local && !local.mingStar && p.mingStar) {
        local.mingStar = p.mingStar;
        local.mingStars = p.mingStars || [];
        if (!local.birthData || !local.birthData.year) local.birthData = p.birthData;
        if (!local.colorDNA || !local.colorDNA.primary) {
          local.colorDNA = p.colorDNA || getDefaultColorDNA(p.mingStar);
        }
      }
      continue;
    }

    data.profiles.push({
      id: p.id,
      isDefault: Boolean(p.isDefault) && data.profiles.length === 0,
      nickname: p.nickname,
      avatar: null,
      birthData: p.birthData || { year: null, month: null, day: null, hour: null, gender: null },
      mingStar: p.mingStar || null,
      mingStars: p.mingStars || [],
      relationship: p.relationship || 'friend',
      colorDNA: p.colorDNA || getDefaultColorDNA(p.mingStar),
      usageStats: { lastUsed: Date.now(), usageCount: 0, lastContext: null },
      contextHistory: []
    });
    existingIds.add(p.id);
    added += 1;
  }

  // 確保預設人物存在
  if (!data.profiles.some(p => p.id === 'p_self')) {
    data.profiles.unshift({
      id: 'p_self',
      isDefault: true,
      nickname: '我',
      avatar: null,
      birthData: { year: null, month: null, day: null, hour: null, gender: null },
      mingStar: null,
      mingStars: [],
      relationship: 'self',
      colorDNA: getDefaultColorDNA(null),
      usageStats: { lastUsed: Date.now(), usageCount: 0, lastContext: null },
      contextHistory: []
    });
  }

  if (!data.currentPersonaId || !data.profiles.some(p => p.id === data.currentPersonaId)) {
    data.currentPersonaId = 'p_self';
  }

  if (payload.preferredAi) data.preferredAi = payload.preferredAi;

  return added;
}

// ===== 清除網址列 Hash =====

/**
 * 立即清除 URL 中的 #sync=（避免生辰殘留歷史紀錄或重新整理重複觸發）
 * @returns {boolean} 是否成功清除
 */
export function clearSyncHash() {
  try {
    // 同時相容瀏覽器全域與 JSDOM（global.window = window）兩種環境
    const win = (typeof window !== 'undefined' && window) || null;
    const hist = win?.history || (typeof history !== 'undefined' ? history : null);
    const loc = win?.location || (typeof location !== 'undefined' ? location : null);

    if (!hist || typeof hist.replaceState !== 'function') return false;
    if (!loc) return false;

    const pathname = loc.pathname || '/';
    const search = loc.search || '';
    hist.replaceState(null, '', pathname + search);
    return true;
  } catch {
    return false;
  }
}

/**
 * 檢查目前網址是否帶有 #sync= 參數
 * @param {string} [hashStr]
 * @returns {boolean}
 */
export function hasSyncHash(hashStr) {
  const h = typeof hashStr !== 'undefined'
    ? hashStr
    : (typeof location !== 'undefined' ? location.hash : '');
  return typeof h === 'string' && /(^|#|&)sync=/.test(h);
}

/**
 * 從目前網址自動偵測並套用同步（啟動時呼叫）
 * @param {object} [options]
 * @param {'merge'|'replace'} [options.mode='merge']
 * @returns {{ applied: boolean, needsConfirm?: boolean, error?: string, mingStar?: string, payload?: object }}
 */
export function detectAndApplySync(options = {}) {
  const { mode = 'merge' } = options;
  if (typeof location === 'undefined') return { applied: false };

  const hash = location.hash || '';
  if (!hasSyncHash(hash)) return { applied: false };

  const payload = parseSyncPayload(hash);
  if (!payload) {
    clearSyncHash();
    return { applied: false, error: '同步連結已損毀或格式不正確' };
  }

  const result = applySyncPayload(payload, mode);
  if (result.ok) {
    clearSyncHash();
    return { applied: true, mingStar: result.mingStar, payload };
  }

  if (result.needsConfirm) {
    // 保留 hash 供使用者確認後再次套用（確認流程結束後會再 clearSyncHash）
    return { applied: false, needsConfirm: true, payload };
  }

  clearSyncHash();
  return { applied: false, error: result.error };
}

export { encodeBase64Url, decodeBase64Url, sanitizeString, sanitizeBirthData, getUserBirthData, getProfiles };
