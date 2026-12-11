#!/usr/bin/env node
/**
 * v5.0 DB1｜專案狀態自動採集腳本
 *
 * 設計原則：
 *  - **零手填**：所有數據自動解析自 repo 內既有檔案（task.md / git / dist / js）
 *  - **零重型依賴**：僅用 Node 內建模組，不引入圖表或解析套件
 *  - **零機密外洩**：Umami API Token 僅用於即時請求，**絕不寫入輸出 JSON**
 *  - **安全降級**：缺少環境變數或網路失敗時一律降級為 `connected: false`，絕不阻斷建置
 *
 * 產出：`dist/project-status.json`
 *
 * 用法：
 *   node scripts/generate-status.mjs             # 快速模式（不跑測試）
 *   node scripts/generate-status.mjs --with-tests # 完整模式（含真實測試統計）
 */

import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'fs';
import { execSync } from 'child_process';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = join(ROOT, 'dist');
const OUT_FILE = join(DIST_DIR, 'project-status.json');

// ===== 通用工具 =====

/**
 * 安全執行 shell，失敗回傳 fallback（永不拋錯）
 * @param {string} cmd
 * @param {string} fallback
 * @returns {string}
 */
function safeExec(cmd, fallback = '') {
  try {
    return execSync(cmd, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 120000
    }).trim();
  } catch {
    return fallback;
  }
}

/**
 * 格式化 bytes 為 KB 字串
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * 將「目前值 / 目標值」換算為 0–100 的進度百分比（缺值視為 0）
 * @param {number|null|undefined} value
 * @param {number} goal
 * @returns {number}
 */
export function clampPercent(value, goal) {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isFinite(goal) || goal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((n / goal) * 100)));
}

/**
 * 遞迴列出目錄內檔案（相對於 dir）
 * @param {string} dir
 * @param {string} [base]
 * @returns {string[]}
 */
function readdirRecursive(dir, base = '') {
  const out = [];
  let entries = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...readdirRecursive(join(dir, entry.name), rel));
    } else {
      out.push(rel);
    }
  }
  return out;
}

// ==========================================================================
// 1. 任務進度自動解析（task.md）
// ==========================================================================

/**
 * 統計單一階段的完成率
 * @param {string} markdown task.md 內容
 * @param {RegExp} scopeReg 決定此階段包含哪些任務項目的規則
 * @returns {{ total: number, done: number, percent: number, breakdown: object }}
 */
export function parseStageProgress(markdown, scopeReg) {
  const lines = String(markdown || '').split('\n');
  const breakdown = { done: 0, pendingReview: 0, rejected: 0, todo: 0 };
  let total = 0;

  for (const line of lines) {
    // 只取任務條目行（以 "- [x] " / "- [ ] " 開頭）
    const m = line.match(/^\s*[-*]\s*\[([x?!\s])\]\s*(.+)$/);
    if (!m) continue;

    const status = m[1];
    const title = m[2];
    if (!scopeReg.test(title)) continue;

    total += 1;
    if (status === 'x') breakdown.done += 1;
    else if (status === '?') breakdown.pendingReview += 1;
    else if (status === '!') breakdown.rejected += 1;
    else breakdown.todo += 1;
  }

  const percent = total > 0 ? Math.round((breakdown.done / total) * 100) : 0;
  return { total, done: breakdown.done, percent, breakdown };
}

/**
 * 解析 task.md 全部階段進度
 * @param {string} markdown
 * @returns {object}
 */
export function parseTaskProgress(markdown) {
  const stages = {
    'v4.8 (CS)': parseStageProgress(markdown, /\bCS\d/),
    'v5.0 (LY)': parseStageProgress(markdown, /\bLY\d/),
    'dashboard (DB)': parseStageProgress(markdown, /\bDB\d/),
    'v5.5 (B)': parseStageProgress(markdown, /\bB\d｜/),
    '歷史封存': parseStageProgress(markdown, /\b(EC|LF|L|A1)-?\d/)
  };

  // v5.x 主線（LY + DB）合併
  const v5Total = stages['v5.0 (LY)'].total + stages['dashboard (DB)'].total;
  const v5Done = stages['v5.0 (LY)'].done + stages['dashboard (DB)'].done;
  stages['v5.0 主線 (LY+DB)'] = {
    total: v5Total,
    done: v5Done,
    percent: v5Total > 0 ? Math.round((v5Done / v5Total) * 100) : 0,
    breakdown: {
      done: v5Done,
      pendingReview: stages['v5.0 (LY)'].breakdown.pendingReview + stages['dashboard (DB)'].breakdown.pendingReview,
      rejected: stages['v5.0 (LY)'].breakdown.rejected + stages['dashboard (DB)'].breakdown.rejected,
      todo: stages['v5.0 (LY)'].breakdown.todo + stages['dashboard (DB)'].breakdown.todo
    }
  };

  return stages;
}

// ==========================================================================
// 2. 測試與版控指標
// ==========================================================================

/**
 * 取得最新 commit 資訊
 * @returns {object}
 */
export function readGitInfo() {
  const hash = safeExec('git rev-parse --short HEAD', '');
  const fullHash = safeExec('git rev-parse HEAD', '');
  const date = safeExec('git log -1 --format=%cI', '');
  const subject = safeExec('git log -1 --format=%s', '');
  const branch = safeExec('git rev-parse --abbrev-ref HEAD', '');
  const dirty = safeExec('git status --porcelain', '');

  return {
    hash: hash || null,
    fullHash: fullHash || null,
    date: date || null,
    subject: subject || null,
    branch: branch || null,
    hasUncommittedChanges: dirty.length > 0
  };
}

/**
 * 執行測試並抓取真實統計（vitest json reporter）
 * @returns {object}
 */
export function readTestStats() {
  const jsonFile = join(ROOT, '.vitest-status.json');
  safeExec('npx vitest run --reporter=json --outputFile=.vitest-status.json', '');

  if (!existsSync(jsonFile)) {
    return { available: false, total: null, passed: null, failed: null, passRate: null, source: 'unavailable' };
  }

  try {
    const data = JSON.parse(readFileSync(jsonFile, 'utf8'));
    const total = data.numTotalTests ?? null;
    const passed = data.numPassedTests ?? null;
    const failed = data.numFailedTests ?? 0;
    const passRate = total > 0 ? Math.round((passed / total) * 100) : null;

    return {
      available: true,
      total,
      passed,
      failed,
      passRate,
      source: 'vitest'
    };
  } catch {
    return { available: false, total: null, passed: null, failed: null, passRate: null, source: 'unavailable' };
  } finally {
    // 清理暫存檔（避免污染 repo）
    try { unlinkSync(jsonFile); } catch { /* 忽略 */ }
  }
}

/**
 * 從測試檔案內容統計測試案例數（快速模式的降級方案）
 * @returns {object}
 */
export function countTestsBySource() {
  const testDir = join(ROOT, 'tests');
  if (!existsSync(testDir)) {
    return { available: false, files: 0, estimatedCases: 0, source: 'source-scan' };
  }
  const files = readdirSync(testDir).filter(f => f.endsWith('.test.js'));
  let estimatedCases = 0;

  for (const f of files) {
    try {
      const content = readFileSync(join(testDir, f), 'utf8');
      const matches = content.match(/\bit\s*\(/g);
      estimatedCases += matches ? matches.length : 0;
    } catch {
      /* 忽略單一檔案錯誤 */
    }
  }

  return { available: true, files: files.length, estimatedCases, source: 'source-scan' };
}

// ==========================================================================
// 3. 靜態健康探針
// ==========================================================================

/**
 * 檢查關鍵模組與黃金測試檔是否存在
 * @returns {object}
 */
export function probeModules() {
  const required = [
    { path: 'js/sync.js', label: '跨裝置同步模組', stage: 'v4.8', critical: true },
    { path: 'js/qr.js', label: '離線 QR 產生器', stage: 'v4.8', critical: true },
    { path: 'js/liuyao-core.js', label: '六爻核心引擎', stage: 'v5.0', critical: true },
    { path: 'js/liuyao-rules.js', label: '六爻斷卦法則', stage: 'v5.0', critical: true },
    { path: 'js/liuyao-scenarios.js', label: '六爻情境矩陣', stage: 'v5.2', critical: false }
  ];

  const goldenTests = [
    { path: 'tests/liuyao-orthodox.test.js', label: '六爻正統黃金測試集', critical: true },
    { path: 'tests/smoke-cross-device-sync.test.js', label: '跨裝置同步測試集', critical: true },
    { path: 'tests/dashboard-status.test.js', label: '指揮室隔離測試集', critical: false }
  ];

  const modules = required.map(m => ({
    ...m,
    exists: existsSync(join(ROOT, m.path))
  }));

  const tests = goldenTests.map(t => ({
    ...t,
    exists: existsSync(join(ROOT, t.path))
  }));

  return {
    modules,
    tests,
    criticalModulesPresent: modules.filter(m => m.critical).every(m => m.exists),
    goldenTestsPresent: tests.filter(t => t.critical).every(t => t.exists)
  };
}

/**
 * 檢查 Bundle 體積是否低於手機紅線
 * @returns {object}
 */
export function probeBundleSize() {
  const bundlePath = join(DIST_DIR, 'bundle.js');
  const limitBytes = 800 * 1024;

  if (!existsSync(bundlePath)) {
    return { exists: false, bytes: 0, sizeLabel: '未建置', limitBytes, limitLabel: '800 KB', underLimit: true, percent: 0 };
  }

  const bytes = statSync(bundlePath).size;
  const underLimit = bytes < limitBytes;

  return {
    exists: true,
    bytes,
    sizeLabel: formatBytes(bytes),
    limitBytes,
    limitLabel: '800 KB',
    underLimit,
    percent: Math.round((bytes / limitBytes) * 100)
  };
}

/**
 * 移除 JS/CSS 註解，避免「文件說明文字」被誤判為硬編碼缺陷
 * @param {string} content
 * @param {string} ext
 * @returns {string}
 */
function stripComments(content, ext) {
  if (ext === '.css') {
    return content.replace(/\/\*[\s\S]*?\*\//g, '');
  }
  // 簡易但實用的 JS 註解去除：行註解 + 區塊註解（保留字串內容以免誤刪）
  return content
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
}

/**
 * 掃描是否有殘留硬編碼網域
 * 以「URL 語意」比對，避免誤判比較字串（如 host === 'localhost'）與字串內的斜線
 * @returns {object}
 */
export function probeHardcodedDomains() {
  // 僅偵測「真正的網址／網域硬編碼」：含協定或 .vercel.app 之類的完整網域
  const urlPatterns = [
    /https?:\/\/[a-z0-9.-]+\.vercel\.app/gi,
    /https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/gi,
    /['"`]https?:\/\/(?:www\.)?[a-z0-9-]+\.(?:com|app|io|dev|net|tw|cn)(?:\/[a-z0-9./-]*)?['"`]/gi
  ];
  // 合法第三方服務白名單（這些是使用者主動點擊的外部目標，非本專案部署網域）
  const allowedHosts = [
    'chatgpt.com', 'gemini.google.com', 'claude.ai', 'anthropic.com',
    'openai.com', 'api.openai.com', 'api.anthropic.com', 'generativelanguage.googleapis.com',
    'twitter.com', 'x.com', 'instagram.com', 'facebook.com', 'threads.net', 'line.me',
    'youtube.com', 'github.com', 'vercel.com', 'google.com', 'microsoft.com'
  ];
  const scanTargets = ['js', 'css'];
  const hits = [];

  for (const target of scanTargets) {
    const targetPath = join(ROOT, target);
    if (!existsSync(targetPath)) continue;

    const files = readdirRecursive(targetPath).filter(f => /\.(js|css|html)$/.test(f));

    for (const f of files) {
      const filePath = join(ROOT, target, f);
      try {
        const raw = readFileSync(filePath, 'utf8');
        const ext = f.slice(f.lastIndexOf('.'));
        const content = stripComments(raw, ext);
        for (const pat of urlPatterns) {
          const re = new RegExp(pat.source, pat.flags);
          let m;
          while ((m = re.exec(content)) !== null) {
            // 白名單服務不計為缺陷
            const hostMatch = m[0].match(/https?:\/\/(?:www\.)?([a-z0-9.-]+)/i);
            const host = hostMatch ? hostMatch[1].toLowerCase() : '';
            if (allowedHosts.some(h => host === h || host.endsWith(`.${h}`))) continue;

            const line = content.slice(0, m.index).split('\n').length;
            hits.push({ file: `${target}/${f}`, pattern: m[0], line });
          }
        }
      } catch {
        /* 忽略 */
      }
    }
  }

  return { count: hits.length, hits: hits.slice(0, 20) };
}

// ==========================================================================
// 4. Umami 開源流量插槽
// ==========================================================================

/**
 * 抓取 Umami 近 7 日 DAU 與事件轉換率
 * 未設定環境變數或請求失敗時一律降級為 connected: false
 * @returns {object}
 */
export async function fetchUmamiStats() {
  const apiUrl = process.env.UMAMI_API_URL;
  const websiteId = process.env.UMAMI_WEBSITE_ID;
  const apiToken = process.env.UMAMI_API_TOKEN;

  // 未設定 → 安全降級（絕不報錯、絕不阻斷）
  if (!apiUrl || !websiteId || !apiToken) {
    const missing = [];
    if (!apiUrl) missing.push('UMAMI_API_URL');
    if (!websiteId) missing.push('UMAMI_WEBSITE_ID');
    if (!apiToken) missing.push('UMAMI_API_TOKEN');
    return {
      connected: false,
      reason: `未設定 ${missing.join(' / ')}`,
      dau: null,
      dauChangePercent: null,
      castVisitors: null,
      castDepth: null,
      aiExportConversionRate: null,
      events: null,
      windowDays: 7
    };
  }

  try {
    const endAt = Date.now();
    const startAt = endAt - 7 * 24 * 60 * 60 * 1000;
    const base = apiUrl.replace(/\/$/, '');

    // Umami v2 API：/api/websites/:websiteId/stats
    const statsUrl = `${base}/api/websites/${encodeURIComponent(websiteId)}/stats?startAt=${startAt}&endAt=${endAt}`;
    const statsRes = await fetch(statsUrl, {
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(10000)
    });

    if (!statsRes.ok) {
      return {
        connected: false,
        reason: `Umami 回應 HTTP ${statsRes.status}`,
        dau: null,
        dauChangePercent: null,
        castVisitors: null,
        castDepth: null,
        aiExportConversionRate: null,
        events: null,
        windowDays: 7
      };
    }

    const statsData = await statsRes.json();

    // 事件統計（用於計算「實際起卦人數／深度」與「複製／開啟 AI」轉換率）
    let aiExportConversionRate = null;
    let castVisitors = null;
    let castDepth = null;
    try {
      const eventsUrl = `${base}/api/websites/${encodeURIComponent(websiteId)}/events?startAt=${startAt}&endAt=${endAt}`;
      const eventsRes = await fetch(eventsUrl, {
        headers: { Authorization: `Bearer ${apiToken}` },
        signal: AbortSignal.timeout(10000)
      });
      if (eventsRes.ok) {
        const eventsData = await eventsRes.json();
        const list = Array.isArray(eventsData?.data?.events)
          ? eventsData.data.events
          : (Array.isArray(eventsData?.data) ? eventsData.data : []);
        const views = list.filter(e => e.eventName === 'pageview' || e.eventType === 'pageview').length;
        const aiEvents = list.filter(e => /ai|copy|export|gemini|chatgpt|openai/i.test(String(e.eventName || ''))).length;
        // 實際起卦：cast_done 事件的獨立訪客數與總次數（人均深度 = 次數 / 起卦人數）
        const castEvents = list.filter(e => /cast_done|castdone|起卦完成/i.test(String(e.eventName || e.eventType || '')));
        const castDoneCount = castEvents.reduce((sum, e) => sum + (Number(e.count ?? e.value ?? 1) || 1), 0);
        const castVisitorSet = new Set();
        for (const e of castEvents) {
          if (e.visitorId) castVisitorSet.add(e.visitorId);
        }
        castVisitors = castVisitorSet.size > 0 ? castVisitorSet.size : castEvents.length;
        castDepth = castVisitors > 0 ? Math.round((castDoneCount / castVisitors) * 10) / 10 : null;
        if (views > 0) {
          aiExportConversionRate = Math.round((aiEvents / views) * 100);
        }
      }
    } catch {
      // 事件統計失敗不阻斷主流程
    }

    const dau = statsData?.visitors?.value ?? statsData?.pageviews?.value ?? null;

    return {
      connected: true,
      reason: null,
      dau: Number.isFinite(dau) ? dau : null,
      dauChangePercent: null,
      castVisitors,
      castDepth,
      aiExportConversionRate,
      events: null,
      windowDays: 7
    };
  } catch (e) {
    // 網路錯誤一律安全降級
    return {
      connected: false,
      reason: `Umami 請求失敗：${e?.message || '未知錯誤'}`,
      dau: null,
      dauChangePercent: null,
      castVisitors: null,
      castDepth: null,
      aiExportConversionRate: null,
      events: null,
      windowDays: 7
    };
  }
}

// ==========================================================================
// 主流程
// ==========================================================================

/**
 * 產生「一鍵複製給 AI／Cursor 的執行指令」
 * @returns {string}
 */
export function buildInstruction(gate, blockers, stages, bundle, modules, domains, umami) {
  const lines = [];
  lines.push(`【目前唯一焦點】${gate.title}（${gate.scope}）｜完成度 ${gate.progress}%`);
  lines.push('');
  lines.push('請嚴格依照 .cursor/rules/ui-executor.mdc 規範，讀取 ./task.md 後，批次實作以下未完成條件：');
  lines.push('');
  blockers.forEach((b, i) => {
    lines.push(`${i + 1}. ${b.label}（目前 ${b.detail}）`);
  });
  lines.push('');
  lines.push('完成後執行 npm run verify 靜態驗證，並將 task.md 對應狀態改為 [?]。');
  lines.push('');
  lines.push('--- 現況快取 ---');
  lines.push(`v4.8 (CS)：${stages['v4.8 (CS)'].percent}%（${stages['v4.8 (CS)'].done}/${stages['v4.8 (CS)'].total}）`);
  lines.push(`v5.0 (LY)：${stages['v5.0 (LY)'].percent}%（${stages['v5.0 (LY)'].done}/${stages['v5.0 (LY)'].total}）`);
  lines.push(`dashboard (DB)：${stages['dashboard (DB)'].percent}%（${stages['dashboard (DB)'].done}/${stages['dashboard (DB)'].total}）`);
  lines.push(`Bundle：${bundle.sizeLabel} / 上限 ${bundle.limitLabel}`);
  lines.push(`硬編碼網域殘留：${domains.count} 處`);
  lines.push(`Umami 流量：${umami.connected ? '已串接' : `未串接（${umami.reason || 'OK'}）`}`);
  return lines.join('\n');
}

/**
 * 組裝完整狀態物件
 * @param {object} [options]
 * @param {boolean} [options.withTests=false]
 * @returns {Promise<object>}
 */
export async function buildStatus(options = {}) {
  const { withTests = false } = options;

  const taskPath = join(ROOT, 'task.md');
  const markdown = existsSync(taskPath) ? readFileSync(taskPath, 'utf8') : '';

  const stages = parseTaskProgress(markdown);
  const git = readGitInfo();
  const modules = probeModules();
  const bundle = probeBundleSize();
  const domains = probeHardcodedDomains();

  const tests = withTests ? readTestStats() : { ...countTestsBySource(), available: false };

  const umami = await fetchUmamiStats();

  // ===== Gate 結構（9.4 分防過度開發 · 收款導向四關卡）=====
  const gates = [
    {
      id: 'gate-1',
      order: 1,
      title: '最小可用核心與品保',
      scope: '核心起卦 + AI 匯出 + Bundle < 800KB + 無硬編碼',
      unlockLabel: '發給親友小圈實測（嚴禁回頭加內功）',
      criteria: [
        { label: '跨裝置同步與核心六爻引擎（CS + LY）', met: stages['v4.8 (CS)'].percent >= 100 && stages['v5.0 (LY)'].percent >= 100, percent: Math.round((stages['v4.8 (CS)'].percent + stages['v5.0 (LY)'].percent) / 2) },
        { label: '核心模組與黃金測試就位', met: modules.criticalModulesPresent && modules.goldenTestsPresent, percent: (modules.criticalModulesPresent && modules.goldenTestsPresent) ? 100 : 0 },
        { label: 'Bundle < 800KB 且無殘留硬編碼網域', met: bundle.underLimit && domains.count === 0, percent: bundle.percent }
      ]
    },
    {
      id: 'gate-2',
      order: 2,
      title: '真實留存與買網域線',
      // v5.5 方案 B：漏斗緩衝破關黃金門檻（含測試緩衝，防路人假達標）
      scope: '外部不重複訪客 >= 30（含測試緩衝）、實際起卦 >= 12 人、人均起卦 >= 1.5 次/人、AI 匯出 >= 20%',
      unlockLabel: '購買正式網域＋啟動公開社群引流',
      criteria: [
        { label: '外部不重複訪客 >= 30', met: (umami.dau ?? 0) >= 30, percent: clampPercent(umami.dau, 30) },
        { label: '實際起卦人數 >= 12 人', met: (umami.castVisitors ?? 0) >= 12, percent: clampPercent(umami.castVisitors, 12) },
        { label: '人均起卦深度 >= 1.5 次/人', met: (umami.castDepth ?? 0) >= 1.5, percent: clampPercent(umami.castDepth, 1.5) },
        { label: 'AI 匯出轉換率 >= 20%', met: (umami.aiExportConversionRate ?? 0) >= 20, percent: clampPercent(umami.aiExportConversionRate, 20) }
      ]
    },
    {
      id: 'gate-3',
      order: 3,
      title: '免後端輕商業試賣',
      scope: '近 7 日外部訪客 >= 80、實際起卦 >= 30 人、人均起卦 >= 1.8 次/人、AI 匯出 >= 25%',
      unlockLabel: '啟動免 API 輕商業化（進階報告／單頁結帳）',
      criteria: [
        { label: '近 7 日外部訪客 >= 80', met: (umami.dau ?? 0) >= 80, percent: clampPercent(umami.dau, 80) },
        { label: '實際起卦人數 >= 30 人', met: (umami.castVisitors ?? 0) >= 30, percent: clampPercent(umami.castVisitors, 30) },
        { label: '人均起卦深度 >= 1.8 次/人', met: (umami.castDepth ?? 0) >= 1.8, percent: clampPercent(umami.castDepth, 1.8) },
        { label: 'AI 匯出轉換率 >= 25%', met: (umami.aiExportConversionRate ?? 0) >= 25, percent: clampPercent(umami.aiExportConversionRate, 25) }
      ]
    },
    {
      id: 'gate-4',
      order: 4,
      title: '付費 LLM API 與雲端基建',
      scope: '真實付費 >= 5 筆（或 DAU >= 150）、毛利 >= 70%、防刷與條款',
      unlockLabel: '正式開發雲端帳務與接入付費 LLM API',
      criteria: [
        { label: '真實付費 >= 5 筆（或自然 DAU >= 150）', met: (umami.dau ?? 0) >= 150, percent: 0 },
        { label: '毛利率 >= 70%（成本試算）', met: false, percent: 0 },
        { label: '防刷機制與免責條款就緒', met: false, percent: 0 }
      ]
    }
  ];

  // Gate 進度 = 條件達成比例
  for (const g of gates) {
    const total = g.criteria.length;
    const met = g.criteria.filter(c => c.met).length;
    g.progress = total > 0 ? Math.round((met / total) * 100) : 0;
    g.metCount = met;
    g.totalCount = total;
    g.unlocked = g.progress >= 100;
    g.blocking = g.criteria.filter(c => !c.met);
  }

  // ===== NOW：唯一焦點卡 =====
  const currentGate = gates.find(g => !g.unlocked) || gates[gates.length - 1];
  const describeCriterion = (c) => {
    if (c.label.includes('Bundle')) return `目前 ${bundle.sizeLabel} / 上限 ${bundle.limitLabel}`;
    if (c.label.includes('Umami')) return umami.connected ? '已串接' : '未串接（可先手動覆寫）';
    if (c.label.includes('硬編碼網域')) return domains.count === 0 ? '已清零' : `仍有 ${domains.count} 處殘留`;
    if (c.label.includes('模組')) return modules.criticalModulesPresent ? '已就位' : '有缺口';
    if (c.label.includes('測試集')) return modules.goldenTestsPresent ? '已就位' : '有缺口';
    if (c.label.includes('實際起卦人數')) {
      const goal = /\d+/.exec(c.label)?.[0] ?? '?';
      return umami.castVisitors != null ? `${umami.castVisitors} / ${goal} 人` : `0 / ${goal} 人（待接數）`;
    }
    if (c.label.includes('人均起卦深度')) {
      const goal = /([\d.]+)/.exec(c.label)?.[1] ?? '?';
      return umami.castDepth != null ? `${umami.castDepth} / ${goal} 次` : `0 / ${goal} 次（待接數）`;
    }
    if (c.label.includes('AI 匯出轉換率')) {
      const goal = /\d+/.exec(c.label)?.[0] ?? '?';
      return umami.aiExportConversionRate != null ? `${umami.aiExportConversionRate}% / ${goal}%` : `0% / ${goal}%（待接數）`;
    }
    if (c.label.includes('訪客')) {
      const goal = /\d+/.exec(c.label)?.[0] ?? '?';
      return umami.dau != null ? `${umami.dau} / ${goal} 人` : `0 / ${goal} 人（待接數）`;
    }
    return '待完成';
  };

  const focusCriteria = currentGate.blocking.slice(0, 3).map(c => ({
    label: c.label,
    percent: c.percent || 0,
    detail: describeCriterion(c)
  }));

  const now = {
    gateId: currentGate.id,
    gateTitle: currentGate.title,
    gateScope: currentGate.scope,
    progress: currentGate.progress,
    unlockLabel: currentGate.unlockLabel,
    blockers: focusCriteria,
    instruction: buildInstruction(currentGate, focusCriteria, stages, bundle, modules, domains, umami)
  };

  return {
    generatedAt: new Date().toISOString(),
    version: '5.0',
    stages,
    gates,
    now,
    tests,
    git,
    health: {
      bundle,
      modules,
      hardcodedDomains: domains,
      allChecksPass:
        bundle.underLimit &&
        modules.criticalModulesPresent &&
        modules.goldenTestsPresent &&
        domains.count === 0
    },
    umami: {
      connected: umami.connected,
      reason: umami.reason,
      dau: umami.dau,
      dauChangePercent: umami.dauChangePercent,
      castVisitors: umami.castVisitors,
      castDepth: umami.castDepth,
      aiExportConversionRate: umami.aiExportConversionRate,
      windowDays: umami.windowDays,
      // 明確聲明：Token 絕不落地
      tokenExposed: false
    }
  };
}

/**
 * 寫入輸出檔
 * @param {object} status
 * @returns {string}
 */
export function writeStatus(status) {
  if (!existsSync(DIST_DIR)) mkdirSync(DIST_DIR, { recursive: true });
  writeFileSync(OUT_FILE, JSON.stringify(status, null, 2), 'utf8');
  return OUT_FILE;
}

// 直接執行時（非被 import）
const isDirectRun = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  try {
    const withTests = process.argv.includes('--with-tests');
    const status = await buildStatus({ withTests });
    const outPath = writeStatus(status);

    console.log('✅ 專案狀態已產出');
    console.log(`   → ${outPath}`);
    console.log('');
    console.log('【NOW】' + status.now.gateTitle + '｜' + status.now.progress + '%');
    for (const b of status.now.blockers) {
      console.log(`   ・${b.label}（${b.detail}）`);
    }
    console.log('');
    console.log('【Gate 進度】');
    for (const g of status.gates) {
      const mark = g.unlocked ? '🔓' : '🔒';
      console.log(`   ${mark} Gate ${g.order}｜${g.title}｜${g.progress}%｜解鎖：${g.unlockLabel}`);
    }
    console.log('');
    console.log('【健康檢查】');
    console.log(`   Bundle：${status.health.bundle.sizeLabel} / ${status.health.bundle.limitLabel} ${status.health.bundle.underLimit ? '✓' : '✗'}`);
    console.log(`   核心模組：${status.health.modules.criticalModulesPresent ? '✓' : '✗'}`);
    console.log(`   黃金測試：${status.health.modules.goldenTestsPresent ? '✓' : '✗'}`);
    console.log(`   硬編碼網域：${status.health.hardcodedDomains.count} 處`);
    console.log(`   測試統計：${status.tests.available
      ? `${status.tests.passed}/${status.tests.total}（${status.tests.passRate}%）`
      : `估算 ${status.tests.estimatedCases} 筆（${status.tests.files} 個測試檔）`}`);
    console.log(`   Umami：${status.umami.connected ? '已串接' : `未串接（${status.umami.reason}）`}`);
  } catch (e) {
    // 絕不阻斷建置流程：僅記錄警告
    console.warn('⚠️  專案狀態採集失敗（已略過，不阻斷建置）：', e?.message || e);
    process.exitCode = 0;
  }
}

export { ROOT, DIST_DIR, OUT_FILE, safeExec, formatBytes, readdirRecursive };
