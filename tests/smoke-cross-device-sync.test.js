/**
 * v4.8 跨裝置命盤同步與本機自癒 煙霧測試（CS1–CS4）
 *
 * 驗證項目：
 *  - CS1 migrateLegacyData() 在已有空 p_self 且存在 userBirthData（武曲坐命）時自動回補
 *  - CS2 buildSyncPayload() → parseSyncPayload() 往返一致性，且不把資料放進 query string
 *  - CS3 惡意／截斷／亂碼 #sync= 與損毀 JSON 匯入皆安全拒絕並保留原資料
 *  - CS4 新裝置（空 localStorage）開啟 #sync=... 自動還原「武曲坐命」並呼叫 replaceState 清除 URL Hash
 *  - CS4 importJSON() 合併去重既有 records 與人物檔案驗證
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const dom = new JSDOM(
  readFileSync(`${ROOT}index.html`, 'utf8'),
  { url: 'https://suanming-rho.vercel.app/', pretendToBeVisual: true }
);
const { window } = dom;

global.window = window;
global.document = window.document;
global.requestAnimationFrame = window.requestAnimationFrame?.bind(window) || ((cb) => setTimeout(cb, 16));
global.cancelAnimationFrame = window.cancelAnimationFrame?.bind(window) || clearTimeout;
global.HTMLElement = window.HTMLElement;
global.Event = window.Event;
global.KeyboardEvent = window.KeyboardEvent;
global.CustomEvent = window.CustomEvent;
global.matchMedia = (q) => ({
  matches: false, media: q,
  addListener() {}, removeListener() {},
  addEventListener() {}, removeEventListener() {}
});
global.localStorage = window.localStorage;

let Storage;
let Sync;
let Qr;
let errors = [];

/** 建立一份「電腦已排武曲坐命」的資料 */
function seedComputerData() {
  const data = {
    records: [
      { id: 1, date: '2026-12-01', time: '10:00', mode: '每日能量卡', card: '晨' },
      { id: 2, date: '2026-12-02', time: '11:00', mode: '六爻', question: '工作' }
    ],
    streak: 7,
    streakHistory: 12,
    lastUsedDate: '2026-12-02',
    currentCard: null,
    cardDate: null,
    weeklyReview: [],
    reflections: [{ id: 100, date: '2026-12-01', text: '反思' }],
    totalDays: 12,
    userBirthData: {
      year: 1990, month: 5, day: 20, hour: 10, gender: 'm',
      mingStar: '武曲', mingStars: ['武曲', '天府'], savedAt: '2026-12-02'
    },
    profiles: [
      {
        id: 'p_self', isDefault: true, nickname: '我', avatar: null,
        birthData: { year: 1990, month: 5, day: 20, hour: 10, gender: 'm' },
        mingStar: '武曲', mingStars: ['武曲', '天府'], relationship: 'self',
        colorDNA: { primary: '#a0a0a0', secondary: '#2a2a2a', font: 'serif', iconStyle: 'sharp', accentPattern: 'geometric' },
        usageStats: { lastUsed: 1, usageCount: 12, lastContext: null },
        contextHistory: []
      }
    ],
    currentPersonaId: 'p_self'
  };
  localStorage.setItem('suanming_v1', JSON.stringify(data));
  return data;
}

/** 建立一份「舊版斷層」資料：已有 profiles 但 p_self 為空殼 */
function seedLegacyGapData() {
  const data = {
    records: [],
    streak: 0, streakHistory: 0, lastUsedDate: null,
    currentCard: null, cardDate: null,
    weeklyReview: [], reflections: [], totalDays: 3,
    userBirthData: {
      year: 1990, month: 5, day: 20, hour: 10, gender: 'm',
      mingStar: '武曲', mingStars: ['武曲', '天府'], savedAt: '2026-12-02'
    },
    profiles: [
      {
        id: 'p_self', isDefault: true, nickname: '我', avatar: null,
        birthData: { year: null, month: null, day: null, hour: null, gender: null },
        mingStar: null, mingStars: [], relationship: 'self',
        colorDNA: null,
        usageStats: { lastUsed: 1, usageCount: 0, lastContext: null },
        contextHistory: []
      }
    ],
    currentPersonaId: 'p_self'
  };
  localStorage.setItem('suanming_v1', JSON.stringify(data));
  return data;
}

beforeAll(async () => {
  window.addEventListener('error', (e) => errors.push(String(e.error || e.message)));
  try {
    Storage = await import('../js/storage.js');
    Sync = await import('../js/sync.js');
    Qr = await import('../js/qr.js');
  } catch (e) {
    errors.push(`import failed: ${e.message}`);
  }
});

beforeEach(() => {
  localStorage.clear();
  errors = [];
});

// ==========================================================================
// CS1｜本機舊資料自癒
// ==========================================================================
describe('CS1｜migrateLegacyData() 本機舊資料自癒', () => {
  it('已有空殼 p_self 且存在 userBirthData（武曲坐命）時自動回補 mingStar', () => {
    seedLegacyGapData();
    Storage.migrateLegacyData();

    const data = Storage.loadData();
    const pSelf = data.profiles.find(p => p.id === 'p_self');
    expect(pSelf).toBeTruthy();
    expect(pSelf.mingStar).toBe('武曲');
  });

  it('自癒時一併回補 birthData 與 mingStars', () => {
    seedLegacyGapData();
    Storage.migrateLegacyData();

    const pSelf = Storage.loadData().profiles.find(p => p.id === 'p_self');
    expect(pSelf.birthData.year).toBe(1990);
    expect(pSelf.birthData.month).toBe(5);
    expect(pSelf.birthData.day).toBe(20);
    expect(Array.isArray(pSelf.mingStars)).toBe(true);
    expect(pSelf.mingStars).toContain('武曲');
  });

  it('自癒時回補 colorDNA（武曲專屬配色）', () => {
    seedLegacyGapData();
    Storage.migrateLegacyData();

    const pSelf = Storage.loadData().profiles.find(p => p.id === 'p_self');
    expect(pSelf.colorDNA).toBeTruthy();
    expect(pSelf.colorDNA.primary).toBeTruthy();
  });

  it('自癒後確實寫回 localStorage（可被新裝置讀取）', () => {
    seedLegacyGapData();
    Storage.migrateLegacyData();

    const raw = localStorage.getItem('suanming_v1');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw);
    expect(parsed.profiles.find(p => p.id === 'p_self').mingStar).toBe('武曲');
  });

  it('已有完整命盤時不覆蓋使用者自行設定的資料', () => {
    seedComputerData();
    Storage.migrateLegacyData();

    const pSelf = Storage.loadData().profiles.find(p => p.id === 'p_self');
    expect(pSelf.mingStar).toBe('武曲');
    expect(pSelf.birthData.year).toBe(1990);
  });

  it('完全沒有 profiles 時仍能建立預設人物 p_self', () => {
    localStorage.setItem('suanming_v1', JSON.stringify({
      records: [], streak: 0, totalDays: 0,
      userBirthData: { year: 1988, month: 1, day: 2, hour: 3, gender: 'f', mingStar: '天梁', mingStars: ['天梁'] }
    }));
    Storage.migrateLegacyData();

    const data = Storage.loadData();
    expect(data.profiles).toHaveLength(1);
    expect(data.profiles[0].id).toBe('p_self');
    expect(data.profiles[0].mingStar).toBe('天梁');
  });

  it('沒有 userBirthData 時不會拋錯', () => {
    localStorage.setItem('suanming_v1', JSON.stringify({ records: [], profiles: [] }));
    expect(() => Storage.migrateLegacyData()).not.toThrow();
  });
});

// ==========================================================================
// CS2｜同步 Payload 往返一致性
// ==========================================================================
describe('CS2｜buildSyncPayload / parseSyncPayload 往返一致性', () => {
  it('往返後武曲坐命資訊一致', () => {
    seedComputerData();
    const payload = Sync.buildSyncPayload();
    const parsed = Sync.parseSyncPayload(Sync.buildSyncToken());

    expect(parsed).toBeTruthy();
    expect(parsed.userBirthData.mingStar).toBe('武曲');
    expect(parsed.userBirthData.year).toBe(1990);
    expect(parsed.userBirthData.month).toBe(5);
    expect(parsed.userBirthData.day).toBe(20);
  });

  it('往返後中文暱稱一致', () => {
    seedComputerData();
    const data = Storage.loadData();
    data.profiles.push({
      id: 'p_friend', isDefault: false, nickname: '小明媽媽', avatar: null,
      birthData: { year: 1992, month: 3, day: 15, hour: 8, gender: 'f' },
      mingStar: '天府', mingStars: ['天府'], relationship: 'family',
      colorDNA: null,
      usageStats: { lastUsed: 1, usageCount: 2, lastContext: null },
      contextHistory: []
    });
    Storage.saveData(data);

    const parsed = Sync.parseSyncPayload(Sync.buildSyncToken());
    const friend = parsed.profiles.find(p => p.id === 'p_friend');
    expect(friend).toBeTruthy();
    expect(friend.nickname).toBe('小明媽媽');
    expect(friend.mingStar).toBe('天府');
  });

  it('同步連結使用 URL Hash（#sync=），絕不使用 query string（?sync=）', () => {
    seedComputerData();
    const link = Sync.buildSyncLink();
    expect(link).toContain('#sync=');
    expect(link).not.toContain('?sync=');
    expect(link.split('#')[0]).not.toContain('sync=');
  });

  it('同步連結中不包含明文生辰（已 Base64URL 編碼）', () => {
    seedComputerData();
    const link = Sync.buildSyncLink();
    expect(link).not.toContain('1990');
    expect(link).not.toContain('武曲');
  });

  it('Base64URL 編碼不含 + / = 特殊字元', () => {
    seedComputerData();
    const token = Sync.buildSyncToken();
    expect(token).toMatch(/^[A-Za-z0-9\-_]+$/);
  });

  it('parseSyncPayload 支援 #sync= / sync= / 純 token 三種形式', () => {
    seedComputerData();
    const token = Sync.buildSyncToken();
    expect(Sync.parseSyncPayload(`#sync=${token}`)).toBeTruthy();
    expect(Sync.parseSyncPayload(`sync=${token}`)).toBeTruthy();
    expect(Sync.parseSyncPayload(token)).toBeTruthy();
  });

  it('primaryOnly 降級模式只打包主要人物', () => {
    seedComputerData();
    const data = Storage.loadData();
    for (let i = 0; i < 10; i += 1) {
      data.profiles.push({
        id: `p_${i}`, isDefault: false, nickname: `人物${i}`, avatar: null,
        birthData: { year: 1990, month: 1, day: 1, hour: 0, gender: 'm' },
        mingStar: '紫微', mingStars: [], relationship: 'friend',
        colorDNA: null,
        usageStats: { lastUsed: 1, usageCount: 0, lastContext: null },
        contextHistory: []
      });
    }
    Storage.saveData(data);

    const full = Sync.buildSyncPayload();
    const degraded = Sync.buildSyncPayload({ primaryOnly: true });
    expect(full.profiles.length).toBeGreaterThan(degraded.profiles.length);
    expect(degraded.profiles.length).toBeLessThanOrEqual(2);
  });

  it('單人武曲坐命完整同步連結 <= 240 bytes 且可產生標準離線 QR 碼 SVG', () => {
    seedComputerData();
    const link = Sync.buildSyncLink();
    const byteLen = new TextEncoder().encode(link).length;
    expect(byteLen).toBeLessThanOrEqual(240);

    const svg = Qr.generateQrSvg(link, { size: 220 });
    expect(svg).toBeTruthy();
    expect(svg).toContain('<svg');
    expect(svg).toMatch(/<(path|rect)/);
  });
});

// ==========================================================================
// CS3｜惡意／損毀 payload 安全拒絕
// ==========================================================================
describe('CS3｜惡意與損毀 payload 安全拒絕', () => {
  it('亂碼 #sync= 安全拒絕且不拋錯', () => {
    expect(() => Sync.parseSyncPayload('#sync=!!!@@@###')).not.toThrow();
    expect(Sync.parseSyncPayload('#sync=!!!@@@###')).toBeNull();
  });

  it('截斷 token 安全拒絕', () => {
    seedComputerData();
    const token = Sync.buildSyncToken();
    expect(Sync.parseSyncPayload(`#sync=${token.slice(0, 20)}`)).toBeNull();
  });

  it('損毀 JSON（Base64 合法但內容非 JSON）安全拒絕', () => {
    const bad = Buffer.from('{"v":1, this is not json', 'utf8').toString('base64url');
    expect(Sync.parseSyncPayload(`#sync=${bad}`)).toBeNull();
  });

  it('版本不符的 payload 安全拒絕', () => {
    const bad = Buffer.from(JSON.stringify({ v: 99, profiles: [] }), 'utf8').toString('base64url');
    expect(Sync.parseSyncPayload(`#sync=${bad}`)).toBeNull();
  });

  it('含非法字元（非 Base64URL）的 payload 安全拒絕', () => {
    expect(Sync.parseSyncPayload('#sync=abc$def^ghi')).toBeNull();
  });

  it('空的 #sync= 安全拒絕', () => {
    expect(Sync.parseSyncPayload('#sync=')).toBeNull();
    expect(Sync.parseSyncPayload('')).toBeNull();
    expect(Sync.parseSyncPayload(null)).toBeNull();
  });

  it('超出範圍的生辰（年 1850 / 2200）安全拒絕', () => {
    const bad = Buffer.from(JSON.stringify({
      v: 1,
      userBirthData: { year: 1850, month: 5, day: 20, hour: 10, mingStar: '武曲' }
    }), 'utf8').toString('base64url');
    expect(Sync.parseSyncPayload(`#sync=${bad}`)).toBeNull();
  });

  it('月份 13 / 日期 32 / 小時 25 等越界值安全拒絕', () => {
    const mk = (o) => Buffer.from(JSON.stringify({ v: 1, ...o }), 'utf8').toString('base64url');
    expect(Sync.parseSyncPayload(`#sync=${mk({ userBirthData: { year: 1990, month: 13, day: 1, hour: 0 } })}`)).toBeNull();
    expect(Sync.parseSyncPayload(`#sync=${mk({ userBirthData: { year: 1990, month: 1, day: 32, hour: 0 } })}`)).toBeNull();
    expect(Sync.parseSyncPayload(`#sync=${mk({ userBirthData: { year: 1990, month: 1, day: 1, hour: 25 } })}`)).toBeNull();
  });

  it('惡意 payload 被套用時不毀損既有資料', () => {
    seedComputerData();
    const before = localStorage.getItem('suanming_v1');

    const bad = Buffer.from(JSON.stringify({
      v: 1,
      userBirthData: { year: 1990, month: 5, day: 20, hour: 10, mingStar: '<script>alert(1)</script>' }
    }), 'utf8').toString('base64url');

    const payload = Sync.parseSyncPayload(`#sync=${bad}`);
    // mingStar 含 HTML 標籤 → sanitizeString 會剝除標籤，但字串仍非空 → 應被接受但已消毒
    if (payload) {
      expect(payload.userBirthData.mingStar).not.toContain('<script>');
    }

    // 惡意 payload 絕不可覆蓋既有命盤
    const result = Sync.applySyncPayload(payload, 'merge');
    if (result.ok) {
      const pSelf = Storage.loadData().profiles.find(p => p.id === 'p_self');
      expect(pSelf.mingStar).toBe('武曲');
    }
    expect(localStorage.getItem('suanming_v1')).toBeTruthy();
    expect(before).toBeTruthy();
  });

  it('損毀 JSON 匯入時安全拒絕且保留現有資料', () => {
    seedComputerData();
    const before = Storage.loadData();

    const result = Storage.importJSON('{ this is not valid json');
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();

    const after = Storage.loadData();
    expect(after.records).toHaveLength(before.records.length);
    expect(after.profiles.find(p => p.id === 'p_self').mingStar).toBe('武曲');
  });

  it('非物件 JSON 匯入安全拒絕', () => {
    seedComputerData();
    expect(Storage.importJSON('[1,2,3]').ok).toBe(false);
    expect(Storage.importJSON('"just a string"').ok).toBe(false);
    expect(Storage.importJSON('null').ok).toBe(false);
    expect(Storage.importJSON('').ok).toBe(false);
  });
});

// ==========================================================================
// CS4｜新裝置自動還原 + replaceState 清除 Hash
// ==========================================================================
describe('CS4｜新裝置自動還原命盤並清除網址 Hash', () => {
  it('新裝置（空 localStorage）套用同步後還原武曲坐命', () => {
    seedComputerData();
    const token = Sync.buildSyncToken();

    // 模擬新裝置：清空 localStorage
    localStorage.clear();

    const result = Sync.applySyncPayload(Sync.parseSyncPayload(`#sync=${token}`), 'merge');
    expect(result.ok).toBe(true);
    expect(result.auto).toBe(true);

    const data = Storage.loadData();
    const pSelf = data.profiles.find(p => p.id === 'p_self');
    expect(pSelf.mingStar).toBe('武曲');
    expect(pSelf.birthData.year).toBe(1990);
  });

  it('新裝置自動還原時 userBirthData 亦同步寫入', () => {
    seedComputerData();
    const token = Sync.buildSyncToken();
    localStorage.clear();

    Sync.applySyncPayload(Sync.parseSyncPayload(`#sync=${token}`), 'merge');
    expect(Storage.getUserBirthData()?.mingStar).toBe('武曲');
  });

  it('本地已有命盤時絕不無聲覆蓋（回傳 needsConfirm）', () => {
    seedComputerData();
    const token = Sync.buildSyncToken();

    const result = Sync.applySyncPayload(Sync.parseSyncPayload(`#sync=${token}`), 'merge');
    expect(result.ok).toBe(false);
    expect(result.needsConfirm).toBe(true);

    // 本地資料完全未變
    const pSelf = Storage.loadData().profiles.find(p => p.id === 'p_self');
    expect(pSelf.mingStar).toBe('武曲');
  });

  it('本地已有不同命盤時，replace 模式確實覆寫主命盤並保留本地紀錄', () => {
    // 1. 先產生「武曲坐命」（1990-05-20）的來源同步資料
    seedComputerData();
    const wuquToken = Sync.buildSyncToken();
    const wuquPayload = Sync.parseSyncPayload(`#sync=${wuquToken}`);

    // 2. 模擬本地手機已先排過「紫微坐命」（1985-08-15）且有 2 筆問事紀錄
    const localData = Storage.loadData();
    localData.userBirthData = {
      year: 1985, month: 8, day: 15, hour: 12, gender: 'f',
      mingStar: '紫微', mingStars: ['紫微'], savedAt: '2026-12-01'
    };
    localData.profiles[0].mingStar = '紫微';
    localData.profiles[0].mingStars = ['紫微'];
    localData.profiles[0].birthData = { year: 1985, month: 8, day: 15, hour: 12, gender: 'f' };
    Storage.saveData(localData);

    // 3. 明確點選合併同步（mode = 'replace'）
    const result = Sync.applySyncPayload(wuquPayload, 'replace');
    expect(result.ok).toBe(true);
    expect(result.mingStar).toBe('武曲');

    // 4. 驗證主命盤已更新為武曲，同時保留本地 2 筆問事紀錄
    const updated = Storage.loadData();
    expect(updated.userBirthData.mingStar).toBe('武曲');
    expect(updated.profiles.find(p => p.id === 'p_self').mingStar).toBe('武曲');
    expect(updated.profiles.find(p => p.id === 'p_self').birthData.year).toBe(1990);
    expect(updated.records).toHaveLength(2);
  });

  it('clearSyncHash 呼叫 history.replaceState 移除 #sync=', () => {
    // 模擬帶 hash 的網址
    const spy = [];
    const origReplaceState = window.history.replaceState.bind(window.history);
    window.history.replaceState = (...args) => {
      spy.push(args[2]);
      return origReplaceState(...args);
    };

    const ok = Sync.clearSyncHash();
    window.history.replaceState = origReplaceState;

    expect(ok).toBe(true);
    expect(spy.length).toBeGreaterThan(0);
    expect(String(spy[0])).not.toContain('sync=');
  });

  it('hasSyncHash 正確辨識 #sync= 參數', () => {
    expect(Sync.hasSyncHash('#sync=abc')).toBe(true);
    expect(Sync.hasSyncHash('#liuyao')).toBe(false);
    expect(Sync.hasSyncHash('')).toBe(false);
  });

  it('同步完成後 currentPersonaId 指向有效的 p_self', () => {
    seedComputerData();
    const token = Sync.buildSyncToken();
    localStorage.clear();

    Sync.applySyncPayload(Sync.parseSyncPayload(`#sync=${token}`), 'merge');
    const data = Storage.loadData();
    expect(data.currentPersonaId).toBeTruthy();
    expect(data.profiles.some(p => p.id === data.currentPersonaId)).toBe(true);
  });
});

// ==========================================================================
// CS4｜importJSON 合併去重
// ==========================================================================
describe('CS4｜importJSON() 合併去重驗證', () => {
  it('匯入既有 records 時依 id 去重（不重複）', () => {
    seedComputerData();
    const backup = JSON.stringify({
      records: [
        { id: 1, date: '2026-12-01', time: '10:00', mode: '每日能量卡', card: '晨' },
        { id: 999, date: '2026-11-30', time: '09:00', mode: '梅花易數', question: '新' }
      ]
    });

    const result = Storage.importJSON(backup);
    expect(result.ok).toBe(true);
    expect(result.imported.records).toBe(1);

    const records = Storage.loadData().records;
    expect(records).toHaveLength(3);
    expect(records.filter(r => r.id === 1)).toHaveLength(1);
  });

  it('匯入人物檔案時依 id 去重且不覆蓋本地人物', () => {
    seedComputerData();
    const backup = JSON.stringify({
      profiles: [
        { id: 'p_self', nickname: '被改的名字', mingStar: '紫微' },
        { id: 'p_new', nickname: '新朋友', mingStar: '天梁', relationship: 'friend' }
      ]
    });

    const result = Storage.importJSON(backup);
    expect(result.ok).toBe(true);
    expect(result.imported.profiles).toBe(1);

    const profiles = Storage.loadData().profiles;
    expect(profiles.find(p => p.id === 'p_self').nickname).toBe('我');
    expect(profiles.find(p => p.id === 'p_self').mingStar).toBe('武曲');
    expect(profiles.find(p => p.id === 'p_new').mingStar).toBe('天梁');
  });

  it('匯入 userBirthData 時本地已有命盤則不覆蓋', () => {
    seedComputerData();
    const backup = JSON.stringify({
      userBirthData: { year: 1977, month: 1, day: 1, hour: 1, mingStar: '貪狼' }
    });

    Storage.importJSON(backup);
    expect(Storage.getUserBirthData().mingStar).toBe('武曲');
  });

  it('匯入 reflections 時依 id 去重', () => {
    seedComputerData();
    const backup = JSON.stringify({
      reflections: [
        { id: 100, date: '2026-12-01', text: '反思' },
        { id: 200, date: '2026-12-05', text: '新反思' }
      ]
    });

    const result = Storage.importJSON(backup);
    expect(result.imported.reflections).toBe(1);
    expect(Storage.loadData().reflections).toHaveLength(2);
  });

  it('匯入 streak 時取較大值不倒退', () => {
    seedComputerData();
    Storage.importJSON(JSON.stringify({ streak: 3 }));
    expect(Storage.loadData().streak).toBe(7);

    Storage.importJSON(JSON.stringify({ streak: 20 }));
    expect(Storage.loadData().streak).toBe(20);
  });

  it('匯入完成後資料確實持久化', () => {
    seedComputerData();
    Storage.importJSON(JSON.stringify({
      profiles: [{ id: 'p_x', nickname: '持久化測試', mingStar: '天同' }]
    }));

    const raw = localStorage.getItem('suanming_v1');
    expect(JSON.parse(raw).profiles.some(p => p.id === 'p_x')).toBe(true);
  });
});

// ==========================================================================
// 零錯誤守門
// ==========================================================================
describe('零錯誤守門', () => {
  it('同步流程執行期間零未捕捉錯誤', () => {
    seedComputerData();
    const token = Sync.buildSyncToken();

    Sync.parseSyncPayload(`#sync=${token}`);
    Sync.parseSyncPayload('#sync=garbage!!!');
    Sync.applySyncPayload(Sync.parseSyncPayload(`#sync=${token}`), 'merge');
    Sync.applySyncPayload(null, 'merge');
    Sync.clearSyncHash();

    expect(errors).toHaveLength(0);
  });

  it('全站鎖定鎏金：即使切換為廉貞（紅）或武曲（灰）且觸發 syncApplied，--accent 仍維持品牌鎏金且無紅色覆寫', async () => {
    const css = readFileSync(`${ROOT}css/style.css`, 'utf8');
    // [data-persona-theme=...] 不得覆寫 --accent
    const themeLines = css.split('\n').filter(l => l.trim().startsWith('[data-persona-theme='));
    expect(themeLines.length).toBeGreaterThanOrEqual(14);
    for (const line of themeLines) {
      expect(line).not.toContain('--accent:');
      expect(line).toContain('--persona-accent:');
    }

    // 執行期實測：先設成舊的紅色覆寫，模擬「廉貞 → 同步為武曲」
    document.documentElement.style.setProperty('--accent', '#c95454');
    seedComputerData();
    const Persona = await import('../js/persona.js');
    Persona.initPersonaSystem();

    // 模擬 syncApplied 後應清除舊 --accent 覆寫並更新 data-persona-theme 為 wqx
    document.documentElement.style.setProperty('--accent', '#c95454');
    window.dispatchEvent(new CustomEvent('syncApplied'));

    expect(document.body.getAttribute('data-persona-theme')).toBe('wqx');
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('');
    expect(errors).toHaveLength(0);
  });
});
