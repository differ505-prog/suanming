/**
 * v5.0 DB3｜指揮室安全隔離與自動化驗證
 *
 * 覆蓋：
 *  1. generate-status.mjs 正確解析 task.md 各區塊完成 % 與四個 Gate 結構
 *  2. 缺少 Umami 環境變數時安全降級為 connected:false，絕不出現 Token
 *  3. 架構探針正確偵測檔案存在性與 Bundle 體積門檻
 *  4. dashboard.html 隔離性（不打包進 bundle、不引入重型圖表套件）
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync, existsSync, statSync } from 'fs';
import { join } from 'path';

import {
  parseTaskProgress,
  parseStageProgress,
  probeModules,
  probeBundleSize,
  probeHardcodedDomains,
  readGitInfo,
  fetchUmamiStats,
  buildStatus,
  buildInstruction,
  writeStatus,
  ROOT
} from '../scripts/generate-status.mjs';

const TASK_MD = join(ROOT, 'task.md');
const DASHBOARD_HTML = join(ROOT, 'dashboard.html');

// ==========================================================================
// DB3-1｜task.md 解析與 Gate 結構
// ==========================================================================
describe('DB3-1｜generate-status.mjs 任務解析與 Gate 結構', () => {
  const markdown = readFileSync(TASK_MD, 'utf8');

  it('task.md 存在且可讀', () => {
    expect(existsSync(TASK_MD)).toBe(true);
    expect(markdown.length).toBeGreaterThan(100);
  });

  it('parseStageProgress 正確統計單一階段的完成率', () => {
    const sample = [
      '- [x] CS1｜已完成的任務',
      '- [ ] CS2｜待實作的任務',
      '- [?] CS3｜待驗收的任務',
      '- [!] CS4｜被退回的任務',
      '- 這不是任務條目',
      '#### 標題也不算'
    ].join('\n');

    const r = parseStageProgress(sample, /\bCS\d/);
    expect(r.total).toBe(4);
    expect(r.done).toBe(1);
    expect(r.breakdown.done).toBe(1);
    expect(r.breakdown.todo).toBe(1);
    expect(r.breakdown.pendingReview).toBe(1);
    expect(r.breakdown.rejected).toBe(1);
    expect(r.percent).toBe(25); // 1/4 = 25%
  });

  it('parseStageProgress 對空輸入回傳 0% 而非 NaN', () => {
    const r = parseStageProgress('', /\bCS\d/);
    expect(r.total).toBe(0);
    expect(r.percent).toBe(0);
    expect(Number.isFinite(r.percent)).toBe(true);
  });

  it('parseTaskProgress 回傳 CS / LY / DB 三階段與合併主線', () => {
    const stages = parseTaskProgress(markdown);

    expect(stages).toHaveProperty('v4.8 (CS)');
    expect(stages).toHaveProperty('v5.0 (LY)');
    expect(stages).toHaveProperty('dashboard (DB)');
    expect(stages).toHaveProperty('v5.0 主線 (LY+DB)');

    // 每個階段都必須有合法的百分比（封存階段可能已無條目，total 可為 0）
    for (const key of Object.keys(stages)) {
      const s = stages[key];
      expect(Number.isFinite(s.percent)).toBe(true);
      expect(s.percent).toBeGreaterThanOrEqual(0);
      expect(s.percent).toBeLessThanOrEqual(100);
    }

    // 現役三階段必須實際偵測到任務
    expect(stages['v4.8 (CS)'].total).toBeGreaterThan(0);
    expect(stages['v5.0 (LY)'].total).toBeGreaterThan(0);
    expect(stages['dashboard (DB)'].total).toBeGreaterThan(0);
  });

  it('CS 階段至少偵測到 4 個任務項目（CS1–CS4）', () => {
    const stages = parseTaskProgress(markdown);
    expect(stages['v4.8 (CS)'].total).toBeGreaterThanOrEqual(4);
  });

  it('LY 階段至少偵測到 5 個任務項目（LY1–LY5）', () => {
    const stages = parseTaskProgress(markdown);
    expect(stages['v5.0 (LY)'].total).toBeGreaterThanOrEqual(5);
  });

  it('DB 階段至少偵測到 3 個任務項目（DB1–DB3）', () => {
    const stages = parseTaskProgress(markdown);
    expect(stages['dashboard (DB)'].total).toBeGreaterThanOrEqual(3);
  });

  it('v5.0 主線 = LY + DB 的合併計算', () => {
    const s = parseTaskProgress(markdown);
    const ly = s['v5.0 (LY)'];
    const db = s['dashboard (DB)'];
    const main = s['v5.0 主線 (LY+DB)'];
    expect(main.total).toBe(ly.total + db.total);
    expect(main.done).toBe(ly.done + db.done);
  });

  it('buildStatus 回傳完整四個 Gate 結構（id / order / title / criteria / unlocked）', async () => {
    const status = await buildStatus({ withTests: false });

    expect(Array.isArray(status.gates)).toBe(true);
    expect(status.gates).toHaveLength(4);

    const expectedOrders = [1, 2, 3, 4];
    expect(status.gates.map(g => g.order)).toEqual(expectedOrders);

    for (const g of status.gates) {
      expect(g.id).toBe(`gate-${g.order}`);
      expect(typeof g.title).toBe('string');
      expect(g.title.length).toBeGreaterThan(0);
      expect(typeof g.scope).toBe('string');
      expect(typeof g.unlockLabel).toBe('string');
      expect(g.unlockLabel.length).toBeGreaterThan(0);
      expect(Array.isArray(g.criteria)).toBe(true);
      expect(g.criteria.length).toBeGreaterThan(0);
      expect(typeof g.unlocked).toBe('boolean');
      expect(g.progress).toBeGreaterThanOrEqual(0);
      expect(g.progress).toBeLessThanOrEqual(100);
      expect(g.metCount + g.blocking.length).toBe(g.totalCount);
    }
  });

  it('NOW 焦點卡指向第一個未解鎖的 Gate', async () => {
    const status = await buildStatus({ withTests: false });
    const firstLocked = status.gates.find(g => !g.unlocked);

    if (firstLocked) {
      expect(status.now.gateId).toBe(firstLocked.id);
      expect(status.now.gateTitle).toBe(firstLocked.title);
      // 最多 3 個具體未完成條件
      expect(status.now.blockers.length).toBeLessThanOrEqual(3);
      expect(status.now.blockers.length).toBeGreaterThan(0);
    } else {
      expect(status.now.gateId).toBe(status.gates[status.gates.length - 1].id);
    }
  });

  it('NOW 執行指令包含焦點標題與可操作步驟', async () => {
    const status = await buildStatus({ withTests: false });
    const cmd = status.now.instruction;

    expect(typeof cmd).toBe('string');
    expect(cmd.length).toBeGreaterThan(50);
    expect(cmd).toContain(status.now.gateTitle);
    expect(cmd).toContain('task.md');
    expect(cmd).toContain('npm run verify');
  });

  it('buildInstruction 產出的指令列出每個卡住條件', () => {
    const gate = {
      title: '測試關卡',
      scope: 'v9.9',
      progress: 42
    };
    const blockers = [
      { label: '條件甲', detail: '目前 0%' },
      { label: '條件乙', detail: '目前 50%' }
    ];
    const stages = {
      'v4.8 (CS)': { percent: 100, done: 4, total: 4 },
      'v5.0 (LY)': { percent: 50, done: 2, total: 4 },
      'dashboard (DB)': { percent: 0, done: 0, total: 3 }
    };
    const bundle = { sizeLabel: '700 KB', limitLabel: '800 KB' };
    const modules = { criticalModulesPresent: true, goldenTestsPresent: true };
    const domains = { count: 0 };
    const umami = { connected: false, reason: '未設定' };

    const cmd = buildInstruction(gate, blockers, stages, bundle, modules, domains, umami);
    expect(cmd).toContain('測試關卡');
    expect(cmd).toContain('條件甲');
    expect(cmd).toContain('條件乙');
    expect(cmd).toContain('目前 0%');
    expect(cmd).toContain('700 KB / 上限 800 KB');
  });
});

// ==========================================================================
// DB3-2｜Umami 安全降級與 Token 隔離
// ==========================================================================
describe('DB3-2｜Umami 開源插槽安全降級與 Token 隔離', () => {
  const savedEnv = {};
  const envKeys = ['UMAMI_API_URL', 'UMAMI_WEBSITE_ID', 'UMAMI_API_TOKEN'];

  beforeEach(() => {
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  it('缺少所有環境變數時降級為 connected:false 且不拋錯', async () => {
    const r = await fetchUmamiStats();
    expect(r.connected).toBe(false);
    expect(r.reason).toContain('UMAMI_API_URL');
    expect(r.dau).toBeNull();
    expect(r.aiExportConversionRate).toBeNull();
    expect(r.windowDays).toBe(7);
  });

  it('只設定 API_URL 仍安全降級並指出缺少的變數', async () => {
    process.env.UMAMI_API_URL = 'https://umami.example.com';
    const r = await fetchUmamiStats();
    expect(r.connected).toBe(false);
    expect(r.reason).toContain('UMAMI_WEBSITE_ID');
    expect(r.reason).toContain('UMAMI_API_TOKEN');
  });

  it('只設定 URL + WEBSITE_ID 但缺 Token 時仍降級（不發任何請求）', async () => {
    process.env.UMAMI_API_URL = 'https://umami.example.com';
    process.env.UMAMI_WEBSITE_ID = 'site-123';
    const r = await fetchUmamiStats();
    expect(r.connected).toBe(false);
    expect(r.reason).toContain('UMAMI_API_TOKEN');
  });

  it('設定假 Token 且網域無法連線時安全降級，Token 絕不出現在結果中', async () => {
    const fakeToken = 'FAKE_TOKEN_SUPER_SECRET_12345';
    process.env.UMAMI_API_URL = 'https://umami.invalid-domain-that-does-not-exist.test';
    process.env.UMAMI_WEBSITE_ID = 'site-abc';
    process.env.UMAMI_API_TOKEN = fakeToken;

    const r = await fetchUmamiStats();
    expect(r.connected).toBe(false);
    expect(r.reason).toBeTruthy();

    const serialized = JSON.stringify(r);
    expect(serialized).not.toContain(fakeToken);
    expect(serialized).not.toContain('FAKE_TOKEN');
    expect(serialized).not.toContain('umami.invalid-domain-that-does-not-exist.test');
  });

  it('完整輸出的 project-status.json 絕不包含任何 Token 字串', async () => {
    const fakeToken = 'SECRET_TOKEN_ABCDEFGHIJKLMNOP';
    process.env.UMAMI_API_URL = 'https://umami.invalid-domain-that-does-not-exist.test';
    process.env.UMAMI_WEBSITE_ID = 'site-xyz';
    process.env.UMAMI_API_TOKEN = fakeToken;

    const status = await buildStatus({ withTests: false });
    const serialized = JSON.stringify(status);

    expect(serialized).not.toContain(fakeToken);
    expect(serialized).not.toContain('SECRET_TOKEN');
    expect(serialized).not.toContain('umami.invalid-domain-that-does-not-exist.test');
    expect(status.umami.tokenExposed).toBe(false);

    // 狀態物件本身也必須沒有 token 欄位
    expect(status.umami).not.toHaveProperty('token');
    expect(status.umami).not.toHaveProperty('apiToken');
    expect(status.umami).not.toHaveProperty('apiKey');
  });

  it('writeStatus 寫出的檔案內容不含 Token', async () => {
    const fakeToken = 'WRITE_TOKEN_9876543210';
    process.env.UMAMI_API_URL = 'https://umami.invalid.test';
    process.env.UMAMI_WEBSITE_ID = 'site-write';
    process.env.UMAMI_API_TOKEN = fakeToken;

    const status = await buildStatus({ withTests: false });
    const outPath = writeStatus(status);

    expect(existsSync(outPath)).toBe(true);
    const content = readFileSync(outPath, 'utf8');
    expect(content).not.toContain(fakeToken);
    expect(content).not.toContain('WRITE_TOKEN');

    // JSON 必須可被正常解析（結構完整）
    const parsed = JSON.parse(content);
    expect(parsed).toHaveProperty('gates');
    expect(parsed).toHaveProperty('now');
    expect(parsed).toHaveProperty('health');
    expect(parsed).toHaveProperty('umami');
  });
});

// ==========================================================================
// DB3-3｜架構探針
// ==========================================================================
describe('DB3-3｜架構探針：檔案存在性與 Bundle 體積門檻', () => {
  it('probeModules 正確偵測關鍵模組存在性', () => {
    const r = probeModules();
    expect(Array.isArray(r.modules)).toBe(true);
    expect(r.modules.length).toBeGreaterThan(0);

    for (const m of r.modules) {
      expect(typeof m.path).toBe('string');
      expect(typeof m.exists).toBe('boolean');
      expect(m.exists).toBe(existsSync(join(ROOT, m.path)));
    }
  });

  it('核心模組（sync / liuyao-core / liuyao-rules / qr）必須存在', () => {
    const r = probeModules();
    const critical = r.modules.filter(m => m.critical);
    expect(critical.length).toBeGreaterThanOrEqual(4);
    for (const m of critical) {
      expect(m.exists, `${m.path} 必須存在`).toBe(true);
    }
    expect(r.criticalModulesPresent).toBe(true);
  });

  it('黃金測試檔偵測正確', () => {
    const r = probeModules();
    const orthodox = r.tests.find(t => t.path === 'tests/liuyao-orthodox.test.js');
    expect(orthodox).toBeTruthy();
    expect(orthodox.exists).toBe(true);
  });

  it('probeBundleSize 回傳 800KB 紅線與合規旗標', () => {
    const r = probeBundleSize();
    expect(r.limitBytes).toBe(800 * 1024);
    expect(r.limitLabel).toBe('800 KB');
    expect(typeof r.underLimit).toBe('boolean');
    expect(r.percent).toBeGreaterThanOrEqual(0);
    expect(r.percent).toBeLessThanOrEqual(100);

    if (r.exists) {
      expect(r.bytes).toBe(statSync(join(ROOT, 'dist/bundle.js')).size);
      expect(r.underLimit).toBe(r.bytes < r.limitBytes);
    } else {
      expect(r.sizeLabel).toBe('未建置');
    }
  });

  it('probeHardcodedDomains 正確識別殘留部署網域', () => {
    const r = probeHardcodedDomains();
    expect(typeof r.count).toBe('number');
    expect(r.count).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(r.hits)).toBe(true);
    expect(r.hits.length).toBeLessThanOrEqual(r.count);

    for (const h of r.hits) {
      expect(typeof h.file).toBe('string');
      expect(typeof h.pattern).toBe('string');
      expect(h.line).toBeGreaterThan(0);
    }
  });

  it('readGitInfo 回傳完整版控資訊', () => {
    const g = readGitInfo();
    expect(g).toHaveProperty('hash');
    expect(g).toHaveProperty('date');
    expect(g).toHaveProperty('subject');
    expect(g).toHaveProperty('branch');
    expect(typeof g.hasUncommittedChanges).toBe('boolean');
  });
});

// ==========================================================================
// DB3-4｜dashboard.html 隔離性與安全性
// ==========================================================================
describe('DB3-4｜dashboard.html 架構隔離與安全護欄', () => {
  const html = readFileSync(DASHBOARD_HTML, 'utf8');

  it('dashboard.html 存在且為完整 HTML 文件', () => {
    expect(existsSync(DASHBOARD_HTML)).toBe(true);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('lang="zh-Hant"');
    expect(html).toContain('</html>');
    expect(html.length).toBeGreaterThan(10000);
  });

  it('嚴禁引入重型圖表／甘特圖套件', () => {
    const banned = ['frappe-gantt', 'echarts', 'chart.js', 'chartjs', 'apexcharts', 'highcharts', 'd3.js', 'd3js', 'plotly'];
    for (const b of banned) {
      expect(html.toLowerCase(), `不得引入 ${b}`).not.toContain(b);
    }
  });

  it('僅使用純 SVG 與原生 CSS，不得引入外部 CDN 資源', () => {
    // 不得引用任何外部 script/link（離線可用）
    const externalRefs = html.match(/<(script|link)[^>]*(src|href)\s*=\s*["']https?:\/\//gi);
    expect(externalRefs).toBeNull();
  });

  it('不得使用任何 inline onkeydown／onclick 屬性（與全站規範一致）', () => {
    expect(html).not.toMatch(/\son(click|keydown|keyup|keypress|mouseover|focus)\s*=/i);
  });

  it('支援 ./project-status.json 與 dist/project-status.json 雙路徑自動容錯載入', () => {
    expect(html).toContain('./project-status.json');
    expect(html).toContain('dist/project-status.json');
  });

  it('所有字體大小皆 >= 12px（0.75rem）', () => {
    const remMatches = html.match(/font-size:\s*([\d.]+)rem/g) || [];
    expect(remMatches.length).toBeGreaterThan(0);
    for (const m of remMatches) {
      const val = parseFloat(m.replace(/[^0-9.]/g, ''));
      expect(val, `字級 ${m} 必須 >= 0.75rem`).toBeGreaterThanOrEqual(0.75);
    }

    const pxMatches = html.match(/font-size:\s*(\d+(?:\.\d+)?)px/g) || [];
    for (const m of pxMatches) {
      const val = parseFloat(m.replace(/[^0-9.]/g, ''));
      expect(val, `字級 ${m} 必須 >= 12px`).toBeGreaterThanOrEqual(12);
    }
  });

  it('所有按鈕與可點擊元素觸控區 >= 44px', () => {
    // .btn 必須宣告 min-height >= 44px
    const btnRule = html.match(/\.btn\s*\{([\s\S]*?)\}/);
    expect(btnRule).toBeTruthy();
    const minH = btnRule[1].match(/min-height:\s*(\d+)px/);
    expect(minH).toBeTruthy();
    expect(Number(minH[1])).toBeGreaterThanOrEqual(44);

    const minW = btnRule[1].match(/min-width:\s*(\d+)px/);
    expect(minW).toBeTruthy();
    expect(Number(minW[1])).toBeGreaterThanOrEqual(44);
  });

  it('NOW 唯一焦點卡結構存在（焦點卡 / 進度條 / 卡住條件 / 執行指令）', () => {
    expect(html).toContain('now-card');
    expect(html).toContain('progress-bar');
    expect(html).toContain('progress-fill');
    expect(html).toContain('blockers');
    expect(html).toContain('copy-instruction');
    expect(html).toContain('instruction-text');
  });

  it('四階段關卡地圖容器存在且使用純 SVG', () => {
    expect(html).toContain('gate-map-holder');
    expect(html).toContain("const NS = 'http://www.w3.org/2000/svg'");
    expect(html).toContain('document.createElementNS(NS,');
    expect(html).toContain('renderGateMap');
  });

  it('體檢燈號與本機營運預覽槽存在', () => {
    expect(html).toContain('health-grid');
    expect(html).toContain('ops-slot');
    expect(html).toContain('suanming_admin_overrides');
    expect(html).toContain('suanming_events');
  });

  it('本機覆寫值使用獨立 localStorage key，絕不混用正式用戶資料', () => {
    expect(html).toContain("const OVERRIDES_KEY = 'suanming_admin_overrides'");
    // 不得使用正式用戶的儲存 key 來存覆寫值
    expect(html).not.toMatch(/OVERRIDES_KEY\s*=\s*['"](suanming_user|suanming_profiles|suanming_records|suanming_birth)/);
  });

  it('提供「重設」按鈕', () => {
    expect(html).toContain('reset-overrides');
    expect(html).toContain('重設');
  });

  it('Umami 環境變數與 Token 絕不出現在前端檔案中', () => {
    expect(html).not.toContain('UMAMI_API_TOKEN');
    expect(html).not.toContain('UMAMI_API_URL');
    expect(html).not.toContain('UMAMI_WEBSITE_ID');
  });

  it('具備手機 375px 響應式斷點', () => {
    expect(html).toMatch(/@media\s*\(max-width:\s*720px\)/);
    expect(html).toContain('viewport');
  });

  it('尊重 prefers-reduced-motion', () => {
    expect(html).toContain('prefers-reduced-motion');
  });

  it('含完整狀態覆蓋：Loading / Error /  Empty 空狀態 + 重試入口', () => {
    expect(html).toContain('id="loading"');
    expect(html).toContain('id="error-box"');
    expect(html).toContain('id="retry-btn"');
    expect(html).toContain('state-msg');
  });

  it('不得引入任何 <script src>（確保零外部依賴）', () => {
    expect(html).not.toMatch(/<script[^>]+src\s*=/i);
  });
});

// ==========================================================================
// DB3-5｜build 與 package.json 整合
// ==========================================================================
describe('DB3-5｜build 與 npm scripts 整合', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

  it('package.json 含 dashboard 指令', () => {
    expect(pkg.scripts).toHaveProperty('dashboard');
    expect(pkg.scripts.dashboard).toContain('scripts/generate-status.mjs');
  });

  it('dashboard 指令執行 node（零重型依賴）', () => {
    expect(pkg.scripts.dashboard).toMatch(/^node\s/);
  });

  it('既有 verify 指令仍存在且未被破壞', () => {
    expect(pkg.scripts).toHaveProperty('verify');
    expect(pkg.scripts.verify).toContain('npm run test');
    expect(pkg.scripts.verify).toContain('npm run build');
  });

  it('scripts/generate-status.mjs 存在且為 ESM', () => {
    const p = join(ROOT, 'scripts/generate-status.mjs');
    expect(existsSync(p)).toBe(true);
    const src = readFileSync(p, 'utf8');
    expect(src).toContain('export');
    expect(src).toContain('buildStatus');
  });

  it('build.mjs 複製 dashboard.html 但不打包進 bundle', () => {
    const buildSrc = readFileSync(join(ROOT, 'build.mjs'), 'utf8');
    expect(buildSrc).toContain('dashboard.html');
    // 主 bundle 的 entryPoints 必須只有 js/app.js（dashboard 不得入 bundle）
    expect(buildSrc).toContain("entryPoints: ['js/app.js']");
    expect(buildSrc).not.toMatch(/entryPoints:\s*\[[^\]]*dashboard/);
  });

  it('dashboard.html 不得出現在正式用戶主導航（index.html）', () => {
    const indexHtml = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(indexHtml).not.toContain('dashboard.html');
  });
});
