/**
 * v5.5 方案 B｜漏斗緩衝破關黃金門檻（B1–B6）自動化驗證
 *
 * 覆蓋：
 *  1. B1｜generate-status.mjs 的 Gate 2/3 門檻、clampPercent、castVisitors 接入
 *  2. B2｜dashboard.html 預設門檻、preset 文案、data-goal-casters 與 #goal-casters 儲存
 *  3. B3｜首屏 KPI 串接 castDone.visitors / rate 與本機純淨度
 *  4. B4｜?ignore_self=1 寫入 suanming_ignore_self、清除網址參數、阻斷 window.va
 *  5. B5｜375px 適配、focus-visible、/api/traffic 降級原因與重試引導
 *  6. B6｜無死按鈕、無假數據佔位符
 */

import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import {
  parseTaskProgress,
  buildStatus,
  fetchUmamiStats,
  clampPercent
} from '../scripts/generate-status.mjs';
import { trackEvent, captureIgnoreSelfFromUrl, isSelfIgnored } from '../js/analytics.js';
import { fetchVercelTraffic } from '../api/traffic.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DASHBOARD_HTML = readFileSync(`${ROOT}dashboard.html`, 'utf8');
const INDEX_HTML = readFileSync(`${ROOT}index.html`, 'utf8');
const TASK_MD = readFileSync(`${ROOT}task.md`, 'utf8');

function createMockStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
    _dump: () => store
  };
}

// ==========================================================================
// B1｜狀態引擎方案 B 黃金門檻
// ==========================================================================
describe('B1｜狀態引擎 Gate 2/3 方案 B 黃金門檻', () => {
  it('clampPercent 正確換算並夾在 0–100', () => {
    expect(clampPercent(15, 30)).toBe(50);
    expect(clampPercent(30, 30)).toBe(100);
    expect(clampPercent(60, 30)).toBe(100);
    expect(clampPercent(null, 30)).toBe(0);
    expect(clampPercent(undefined, 12)).toBe(0);
    expect(clampPercent(5, 0)).toBe(0);
  });

  it('Gate 2 門檻為 30 訪客 / 12 起卦人 / 1.5 深度 / 20% 轉換', async () => {
    const status = await buildStatus({ withTests: false });
    const gate2 = status.gates.find(g => g.id === 'gate-2');
    const labels = gate2.criteria.map(c => c.label);
    expect(labels).toContain('外部不重複訪客 >= 30');
    expect(labels).toContain('實際起卦人數 >= 12 人');
    expect(labels).toContain('人均起卦深度 >= 1.5 次/人');
    expect(labels).toContain('AI 匯出轉換率 >= 20%');
    expect(gate2.scope).toContain('30');
    expect(gate2.scope).toContain('12');
  });

  it('Gate 3 門檻為 80 訪客 / 30 起卦人 / 1.8 深度 / 25% 轉換', async () => {
    const status = await buildStatus({ withTests: false });
    const gate3 = status.gates.find(g => g.id === 'gate-3');
    const labels = gate3.criteria.map(c => c.label);
    expect(labels).toContain('近 7 日外部訪客 >= 80');
    expect(labels).toContain('實際起卦人數 >= 30 人');
    expect(labels).toContain('人均起卦深度 >= 1.8 次/人');
    expect(labels).toContain('AI 匯出轉換率 >= 25%');
  });

  it('四關卡結構完整且 now.blockers <= 3', async () => {
    const status = await buildStatus({ withTests: false });
    expect(status.gates).toHaveLength(4);
    for (const g of status.gates) {
      expect(Array.isArray(g.criteria)).toBe(true);
      expect(typeof g.scope).toBe('string');
      expect(g.metCount + g.blocking.length).toBe(g.totalCount);
    }
    expect(status.now.blockers.length).toBeLessThanOrEqual(3);
  });

  it('parseTaskProgress 納入 v5.5 (B) 階段（B1–B6）', () => {
    const stages = parseTaskProgress(TASK_MD);
    expect(stages).toHaveProperty('v5.5 (B)');
    expect(stages['v5.5 (B)'].total).toBeGreaterThanOrEqual(6);
  });

  it('umami 輸出含 castVisitors / castDepth 欄位（缺資料時為 null，非假數據）', async () => {
    const status = await buildStatus({ withTests: false });
    expect(status.umami).toHaveProperty('castVisitors');
    expect(status.umami).toHaveProperty('castDepth');
    expect(status.umami.tokenExposed).toBe(false);
  });
});

// ==========================================================================
// B2｜戰情室預設門檻與目標起卦人數欄位
// ==========================================================================
describe('B2｜戰情室預設門檻與 #goal-casters 欄位', () => {
  it('DEFAULT_GATE2 / DEFAULT_GATE3 對齊方案 B', () => {
    expect(DASHBOARD_HTML).toContain('const DEFAULT_GATE2 = { dau: 30, casters: 12, depth: 1.5, conv: 20 }');
    expect(DASHBOARD_HTML).toContain('const DEFAULT_GATE3 = { dau: 80, casters: 30, depth: 1.8, conv: 25 }');
  });

  it('preset 按鈕文案與 data-goal-casters 已更新', () => {
    expect(DASHBOARD_HTML).toContain('Gate 2｜買網域線（訪客 30／起卦 12 人／深度 1.5／轉換 20%）');
    expect(DASHBOARD_HTML).toContain('Gate 3｜免 API 試賣線（訪客 80／起卦 30 人／深度 1.8／轉換 25%）');
    expect(DASHBOARD_HTML).toContain('data-goal-casters="12"');
    expect(DASHBOARD_HTML).toContain('data-goal-casters="30"');
  });

  it('#goal-casters 欄位存在並納入 localStorage 儲存與重設', () => {
    expect(DASHBOARD_HTML).toContain('id="goal-casters"');
    expect(DASHBOARD_HTML).toContain('目標實際起卦人數（人）');
    // 儲存
    expect(DASHBOARD_HTML).toContain("next.goalCasters = Math.max(1, Math.round(Number(goalCastersRaw)");
    // 重設
    expect(DASHBOARD_HTML).toMatch(/\$\('goal-casters'\)\.value = String\(DEFAULT_GOAL_CASTERS\)/);
    // 覆寫值 key 不變
    expect(DASHBOARD_HTML).toContain("const OVERRIDES_KEY = 'suanming_admin_overrides'");
  });

  it('computeEffectiveStatus 會以 goalCasters 計分', () => {
    expect(DASHBOARD_HTML).toContain('goalCasters');
    expect(DASHBOARD_HTML).toContain('實際起卦人數 >= ${targetCasters} 人');
  });
});

// ==========================================================================
// B3｜首屏 3 秒判讀與關卡驗真
// ==========================================================================
describe('B3｜首屏 3 秒判讀與關卡驗真', () => {
  it('KPI 串接 castDone.visitors 與 castDone.rate', () => {
    expect(DASHBOARD_HTML).toContain('traffic.castDone?.visitors');
    expect(DASHBOARD_HTML).toContain('traffic.castDone?.rate');
    expect(DASHBOARD_HTML).toContain('實際起卦人數（防路人）');
    expect(DASHBOARD_HTML).toContain('起卦率 ${meta.castRate ?? 0}%');
  });

  it('首屏卡顯示本機純淨度（已排除／未排除）', () => {
    expect(DASHBOARD_HTML).toContain('本機純淨度：已排除');
    expect(DASHBOARD_HTML).toContain('本機純淨度：未排除');
  });

  it('/api/traffic 正確回傳 castDone.visitors / rate（B3 資料來源）', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url.includes('/visits/count')) {
        return { ok: true, status: 200, json: async () => ({ data: { visitors: 50, pageviews: 120 } }) };
      }
      if (url.includes('cast_done')) {
        return { ok: true, status: 200, json: async () => ({ data: { count: 24, visitors: 15 } }) };
      }
      return { ok: true, status: 200, json: async () => ({ data: { count: 10, visitors: 8 } }) };
    });
    const out = await fetchVercelTraffic({ env: { VERCEL_TOKEN: 'tok' }, fetchImpl: fetchMock, days: 7 });
    expect(out.connected).toBe(true);
    expect(out.castDone.visitors).toBe(15);
    expect(out.castDone.rate).toBe(30); // 15 / 50
    expect(out.castDone.avgPerCaster).toBe(1.6); // 24 / 15
  });
});

// ==========================================================================
// B4｜跨裝置免污染測試連結
// ==========================================================================
describe('B4｜?ignore_self=1 免污染測試連結', () => {
  it('captureIgnoreSelfFromUrl 寫入旗標並清除網址參數', () => {
    const storage = createMockStorage();
    const replaced = [];
    const runtime = {
      localStorage: storage,
      location: { search: '?ignore_self=1&x=2', pathname: '/', hash: '' },
      history: { replaceState: (_s, _t, url) => replaced.push(url) }
    };

    const ok = captureIgnoreSelfFromUrl(runtime);
    expect(ok).toBe(true);
    expect(storage.getItem('suanming_ignore_self')).toBe('1');
    expect(replaced).toHaveLength(1);
    expect(replaced[0]).toBe('/?x=2');
    expect(replaced[0]).not.toContain('ignore_self');
  });

  it('無 ignore_self 參數時不動作（不污染正常訪客）', () => {
    const storage = createMockStorage();
    const replaced = [];
    const runtime = {
      localStorage: storage,
      location: { search: '?utm=abc', pathname: '/', hash: '' },
      history: { replaceState: (_s, _t, url) => replaced.push(url) }
    };
    const ok = captureIgnoreSelfFromUrl(runtime);
    expect(ok).toBe(false);
    expect(storage.getItem('suanming_ignore_self')).toBeNull();
    expect(replaced).toHaveLength(0);
  });

  it('清除參數後保留 hash', () => {
    const storage = createMockStorage();
    const replaced = [];
    captureIgnoreSelfFromUrl({
      localStorage: storage,
      location: { search: '?ignore_self=1', pathname: '/', hash: '#liuyao' },
      history: { replaceState: (_s, _t, url) => replaced.push(url) }
    });
    expect(replaced[0]).toBe('/#liuyao');
  });

  it('index.html 會在載入時處理 ?ignore_self=1 並清除網址', () => {
    expect(INDEX_HTML).toContain("__usParams.get('ignore_self') === '1'");
    expect(INDEX_HTML).toContain("localStorage.setItem('suanming_ignore_self', '1')");
    expect(INDEX_HTML).toContain('history.replaceState');
    expect(INDEX_HTML).toContain('__usParams.delete');
  });

  it('已排除時 trackEvent 不上報 window.va', () => {
    const storage = createMockStorage({ suanming_ignore_self: '1' });
    const va = vi.fn();
    trackEvent('divination', { engine: 'liuyao', method: 'coins' }, { localStorage: storage, va });
    expect(va).not.toHaveBeenCalled();
    expect(isSelfIgnored(storage)).toBe(true);
  });

  it('戰情室提供「複製手機免計入測試連結」按鈕（>= 44px、黑金 Toast、失敗降級提示）', () => {
    expect(DASHBOARD_HTML).toContain('id="copy-mobile-test-link"');
    expect(DASHBOARD_HTML).toContain('?ignore_self=1');
    expect(DASHBOARD_HTML).toContain('已複製免污染測試連結');
    expect(DASHBOARD_HTML).toContain('自動複製失敗');
    // 按鈕沿用 .btn（min-height 48px >= 44px）
    expect(DASHBOARD_HTML).toMatch(/class="btn ghost" id="copy-mobile-test-link"/);
  });
});

// ==========================================================================
// B5｜多端適配與降級引導
// ==========================================================================
describe('B5｜375px 適配與 /api/traffic 降級引導', () => {
  it('375px 斷點覆蓋新增欄位與橫向列', () => {
    expect(DASHBOARD_HTML).toContain('@media (max-width: 720px)');
    // 手機斷點內須出現這些選擇器
    const mobileBlock = DASHBOARD_HTML.slice(DASHBOARD_HTML.indexOf('/* v5.5 B5'));
    expect(mobileBlock).toContain('.kpi-grid { grid-template-columns: 1fr;');
    expect(mobileBlock).toContain('.preset-row { flex-direction: column; }');
    expect(mobileBlock).toContain('.ignore-row { flex-direction: column; align-items: stretch;');
    expect(mobileBlock).toContain('.form-grid { grid-template-columns: 1fr; }');
  });

  it('新增元素具備 focus-visible 鍵盤焦點環', () => {
    expect(DASHBOARD_HTML).toContain('.preset-btn:focus-visible');
    expect(DASHBOARD_HTML).toContain('.field select:focus-visible');
    expect(DASHBOARD_HTML).toContain('.field input:focus-visible');
  });

  it('#goal-casters 觸控區 >= 44px（沿用 .field input 規則）', () => {
    const fieldRule = DASHBOARD_HTML.match(/\.field input,\s*\n\.field select\s*\{([\s\S]*?)\}/);
    expect(fieldRule).toBeTruthy();
    const minH = fieldRule[1].match(/min-height:\s*(\d+)px/);
    expect(Number(minH[1])).toBeGreaterThanOrEqual(44);
  });

  it('字級全數 >= 12px（0.75rem）', () => {
    const remMatches = DASHBOARD_HTML.match(/font-size:\s*([\d.]+)rem/g) || [];
    for (const m of remMatches) {
      expect(parseFloat(m.replace(/[^0-9.]/g, ''))).toBeGreaterThanOrEqual(0.75);
    }
    const pxMatches = DASHBOARD_HTML.match(/font-size:\s*(\d+(?:\.\d+)?)px/g) || [];
    for (const m of pxMatches) {
      expect(parseFloat(m.replace(/[^0-9.]/g, ''))).toBeGreaterThanOrEqual(12);
    }
  });

  it('/api/traffic 降級時顯示具體原因與重試引導（零假數據）', () => {
    expect(DASHBOARD_HTML).toContain('流量 API 回應 HTTP');
    expect(DASHBOARD_HTML).toContain('本地預覽沒有 /api/traffic 端點');
    expect(DASHBOARD_HTML).toContain('立即更新流量');
    expect(DASHBOARD_HTML).toContain('id="refresh-traffic"');
    // fetchLiveTraffic 明確回傳 reason，不用 null 假裝成功
    expect(DASHBOARD_HTML).toContain("reason: 'not_json'");
    expect(DASHBOARD_HTML).toContain("reason: 'network'");
  });
});

// ==========================================================================
// B6｜靜態門檻與無半成品
// ==========================================================================
describe('B6｜零半成品與動態門檻一致', () => {
  it('戰情室不得出現 TODO / Lorem ipsum 佔位符', () => {
    expect(DASHBOARD_HTML).not.toMatch(/\bTODO\b/);
    expect(DASHBOARD_HTML.toLowerCase()).not.toContain('lorem ipsum');
  });

  it('所有按鈕都有對應的事件綁定或表單用途（無死按鈕）', () => {
    const ids = ['copy-instruction', 'copy-shortcut', 'refresh-traffic', 'ignore-self-toggle', 'copy-mobile-test-link', 'save-overrides', 'reset-overrides', 'retry-btn'];
    for (const id of ids) {
      expect(DASHBOARD_HTML).toContain(`id="${id}"`);
      expect(DASHBOARD_HTML).toMatch(new RegExp(`\\$\\('${id}'\\)\\.addEventListener`));
    }
  });

  it('dashboard.html 仍維持零外部依賴（無 <script src>）', () => {
    expect(DASHBOARD_HTML).not.toMatch(/<script[^>]+src\s*=/i);
  });
});

// ==========================================================================
// B6（Round 1 退回補強）｜4 欄排版、cleanUrl 與 computeEffectiveStatus 執行期驗證
// ==========================================================================

/** 以 @media 區塊結尾切片取得指定斷點的 CSS 內容 */
function cssBlockAfter(marker) {
  const start = DASHBOARD_HTML.indexOf(marker);
  if (start < 0) return '';
  const open = DASHBOARD_HTML.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < DASHBOARD_HTML.length; i += 1) {
    if (DASHBOARD_HTML[i] === '{') depth += 1;
    else if (DASHBOARD_HTML[i] === '}') {
      depth -= 1;
      if (depth === 0) return DASHBOARD_HTML.slice(open, i + 1);
    }
  }
  return '';
}

/** 從 dashboard.html 抽出 computeEffectiveStatus 函式原始碼並以 new Function 執行 */
function loadComputeEffectiveStatus() {
  const start = DASHBOARD_HTML.indexOf('function computeEffectiveStatus(');
  expect(start).toBeGreaterThan(-1);
  let depth = 0;
  let end = -1;
  for (let i = DASHBOARD_HTML.indexOf('{', start); i < DASHBOARD_HTML.length; i += 1) {
    if (DASHBOARD_HTML[i] === '{') depth += 1;
    else if (DASHBOARD_HTML[i] === '}') {
      depth -= 1;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  expect(end).toBeGreaterThan(start);
  const src = DASHBOARD_HTML.slice(start, end);
  return new Function(`
    const DEFAULT_GATE2 = { dau: 30, casters: 12, depth: 1.5, conv: 20 };
    const DEFAULT_GATE3 = { dau: 80, casters: 30, depth: 1.8, conv: 25 };
    const DEFAULT_GOAL_GATE = 'gate-2';
    const DEFAULT_GOAL_MODE = 'visitors';
    const DEFAULT_DAYS = 7;
    ${src}
    return computeEffectiveStatus;
  `)();
}

const BASE_STATUS = {
  generatedAt: '2026-12-11T00:00:00.000Z',
  umami: { connected: false, dau: null, castVisitors: null, castDepth: null, aiExportConversionRate: null },
  gates: [
    { id: 'gate-1', order: 1, title: '最小可用核心與品保', scope: 'core', unlockLabel: 'u1', criteria: [{ label: 'x', met: true, percent: 100 }], progress: 100, metCount: 1, totalCount: 1, unlocked: true, blocking: [] },
    { id: 'gate-2', order: 2, title: '真實留存與買網域線', scope: 'g2', unlockLabel: 'u2', criteria: [], progress: 0, metCount: 0, totalCount: 0, unlocked: false, blocking: [] },
    { id: 'gate-3', order: 3, title: '免後端輕商業試賣', scope: 'g3', unlockLabel: 'u3', criteria: [], progress: 0, metCount: 0, totalCount: 0, unlocked: false, blocking: [] },
    { id: 'gate-4', order: 4, title: '付費 LLM API 與雲端基建', scope: 'g4', unlockLabel: 'u4', criteria: [], progress: 0, metCount: 0, totalCount: 0, unlocked: false, blocking: [] }
  ],
  now: { gateId: 'gate-2', gateTitle: '真實留存與買網域線', instruction: '' }
};

const TARGET_TRAFFIC = {
  connected: true,
  visitors: 32,
  pageviews: 70,
  avgDau: 4.6,
  castDone: { count: 20, visitors: 13, rate: 40.6, avgPerCaster: 1.5 },
  aiExport: { count: 8, visitors: 7 },
  aiExportConversionRate: 21.9
};

describe('B6（退回補強）｜4 欄對稱排版', () => {
  it('桌機 .kpi-grid 為 repeat(4, minmax(0, 1fr))', () => {
    const rule = DASHBOARD_HTML.match(/\.kpi-grid\s*\{([\s\S]*?)\}/);
    expect(rule).toBeTruthy();
    expect(rule[1]).toContain('repeat(4, minmax(0, 1fr))');
    expect(rule[1]).not.toContain('repeat(3,');
  });

  it('960px 斷點降為雙欄，720px 斷點降為單欄', () => {
    const tablet = cssBlockAfter('@media (max-width: 960px)');
    expect(tablet).toContain('.kpi-grid');
    expect(tablet).toContain('repeat(2, minmax(0, 1fr))');

    const mobile720 = cssBlockAfter('@media (max-width: 720px)');
    expect(mobile720).toContain('.kpi-grid');
  });

  it('HTML 註解對齊 4 卡結構（不再寫 3 大卡）', () => {
    expect(DASHBOARD_HTML).toContain('核心商業決策 4 大卡');
    expect(DASHBOARD_HTML).not.toContain('核心商業決策 3 大卡');
  });

  it('realDepth 具備 Umami castDepth 回退', () => {
    expect(DASHBOARD_HTML).toMatch(/const realDepth = vercelConnected \? \(traffic\.castPerVisitor[^;]*\) : \(umamiConnected \? \(baseData\.umami\.castDepth \?\? null\) : null\);/);
  });
});

describe('B6（退回補強）｜cleanUrl 與降級框', () => {
  it('#mobile-link-fallback 與 #mobile-link-input 存在且預設隱藏', () => {
    expect(DASHBOARD_HTML).toContain('id="mobile-link-fallback"');
    expect(DASHBOARD_HTML).toContain('id="mobile-link-input"');
    expect(DASHBOARD_HTML).toMatch(/class="ignore-fallback hidden" id="mobile-link-fallback"/);
    expect(DASHBOARD_HTML).toContain('readonly');
  });

  it('cleanUrl 可處理無副檔名的 /dashboard 並確保以 / 結尾', () => {
    expect(DASHBOARD_HTML).toContain('window.location.pathname.replace(/\\/dashboard(?:\\.html?)?$/i, \'/\')');

    // 以相同正則邏輯驗證三種路徑
    const clean = (pathname) => {
      let p = pathname.replace(/\/dashboard(?:\.html?)?$/i, '/');
      if (!p.endsWith('/')) p = `${p.replace(/\/[^/]*$/, '')}/`;
      return p;
    };
    expect(clean('/dashboard')).toBe('/');
    expect(clean('/dashboard.html')).toBe('/');
    expect(clean('/dashboard.htm')).toBe('/');
    expect(clean('/')).toBe('/');
    expect(clean('/preview/dashboard')).toBe('/preview/');
  });

  it('複製失敗時填入 input、移除 hidden 並 select()', () => {
    expect(DASHBOARD_HTML).toContain('input.value = link');
    expect(DASHBOARD_HTML).toContain("fallback.classList.remove('hidden')");
    expect(DASHBOARD_HTML).toContain('input.select()');
    // 成功時隱藏降級框
    expect(DASHBOARD_HTML).toContain("fallback.classList.add('hidden')");
  });
});

describe('B6（退回補強）｜computeEffectiveStatus 執行期重算', () => {
  it('目標流量下 Gate 2 四項條件全數達標且 unlocked === true', () => {
    const compute = loadComputeEffectiveStatus();
    const out = compute(BASE_STATUS, TARGET_TRAFFIC, {});

    const gate2 = out.gates.find(g => g.id === 'gate-2');
    expect(gate2.criteria).toHaveLength(4);
    for (const c of gate2.criteria) {
      expect(c.met, `條件未達標：${c.label}（${c.detail}）`).toBe(true);
    }
    expect(gate2.unlocked).toBe(true);
    expect(gate2.metCount).toBe(4);
    expect(gate2.blocking).toHaveLength(0);

    // 實際起卦人數與起卦率確有寫入
    const castCriterion = gate2.criteria.find(c => c.label.includes('實際起卦人數'));
    expect(castCriterion.detail).toContain('13 / 12');
    expect(castCriterion.detail).toContain('起卦率 40.6%');
  });

  it('流量不足時 Gate 2 保持未解鎖且列出卡點', () => {
    const compute = loadComputeEffectiveStatus();
    const weakTraffic = {
      connected: true, visitors: 10, pageviews: 20, avgDau: 1.4,
      castDone: { count: 4, visitors: 3, rate: 30, avgPerCaster: 1.3 },
      aiExport: { count: 1, visitors: 1 }, aiExportConversionRate: 10
    };
    const out = compute(BASE_STATUS, weakTraffic, {});
    const gate2 = out.gates.find(g => g.id === 'gate-2');
    expect(gate2.unlocked).toBe(false);
    expect(gate2.blocking.length).toBeGreaterThan(0);
  });

  it('未連線流量時所有數值為 null（待接數）而非假 0 達標', () => {
    const compute = loadComputeEffectiveStatus();
    const out = compute(BASE_STATUS, null, {});
    const gate2 = out.gates.find(g => g.id === 'gate-2');
    expect(gate2.unlocked).toBe(false);
    expect(gate2.metCount).toBe(0);
    for (const c of gate2.criteria) {
      expect(c.met).toBe(false);
      expect(c.detail).toContain('待接數');
    }
  });

  it('本機覆寫 goalCasters 會改變門檻字串', () => {
    const compute = loadComputeEffectiveStatus();
    const out = compute(BASE_STATUS, TARGET_TRAFFIC, { goalCasters: 20 });
    const gate2 = out.gates.find(g => g.id === 'gate-2');
    expect(gate2.criteria.some(c => c.label.includes('>= 20 人'))).toBe(true);
  });
});
