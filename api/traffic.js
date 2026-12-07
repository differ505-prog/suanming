/**
 * Vercel Web Analytics 即時查詢端點（/api/traffic）
 *
 * - 從 Vercel Serverless 環境變數讀取 Read-only API Token，前端永不接觸密鑰。
 * - 查詢區間內（預設近 7 日）之 Visitors、Pageviews，以及自訂轉換事件 `cast_done` / `ai_export`。
 * - 缺 Token 或外部 API 例外時，回傳 `connected: false` 供戰情室優雅降級至本機試算。
 */

const VERCEL_ANALYTICS_BASE = 'https://api.vercel.com/v1/query/web-analytics';
const DEFAULT_PROJECT_ID = 'prj_pUcZygaXH1Xao5grmr8HRvwRZAd3';
const DEFAULT_TEAM_ID = 'team_kSDdBdesADdJOOBHz1mGusk7';
const DAY_MS = 86_400_000;

/**
 * 將查詢天數收斂在合法範圍內（1–90 天）
 * @param {unknown} raw
 * @returns {number}
 */
export function clampDays(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 7;
  return Math.min(90, Math.max(1, Math.round(n)));
}

/**
 * 組合 Vercel Web Analytics API 查詢 URL
 * @param {string} path 子路徑（如 '/visits/count'）
 * @param {object} params
 * @returns {string}
 */
function buildQueryUrl(path, { projectId, teamId, since, until, filter }) {
  const url = new URL(`${VERCEL_ANALYTICS_BASE}${path}`);
  url.searchParams.set('projectId', projectId);
  if (teamId) url.searchParams.set('teamId', teamId);
  url.searchParams.set('since', String(since));
  url.searchParams.set('until', String(until));
  if (filter) url.searchParams.set('filter', filter);
  return url.toString();
}

/**
 * 向單一 Vercel Web Analytics 端點發送授權 GET 請求
 * @param {Function} fetchImpl
 * @param {string} url
 * @param {string} token
 */
async function requestVercelMetric(fetchImpl, url, token) {
  const res = await fetchImpl(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  });
  if (!res.ok) {
    const err = new Error(`Vercel Analytics API HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/**
 * 計算 Vercel Web Analytics API 的起迄 ISO 時間區間
 * 注意：Vercel /v1/query/web-analytics 會把 `since` / `until` 無條件向下捨入到 UTC 00:00:00，
 * 若直接傳「現在時間」，會截斷今天整天的新數據；因此 `until` 必須取「明日 UTC 00:00:00」。
 * @param {number} now
 * @param {number} days
 * @returns {{ sinceIso: string, untilIso: string }}
 */
export function buildUtcDayWindow(now, days) {
  const d = new Date(now);
  const untilMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  const sinceMs = untilMs - days * DAY_MS;
  return {
    sinceIso: new Date(sinceMs).toISOString(),
    untilIso: new Date(untilMs).toISOString()
  };
}

/**
 * 抓取並整理專案的即時流量與轉換指標（純函式，便於單元測試注入）
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function fetchVercelTraffic(options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const days = clampDays(options.days);

  const token = (env.VERCEL_TOKEN || env.VERCEL_ANALYTICS_TOKEN || '').trim();
  const projectId = (env.VERCEL_PROJECT_ID || DEFAULT_PROJECT_ID).trim();
  const teamId = (env.VERCEL_TEAM_ID || env.VERCEL_ORG_ID || DEFAULT_TEAM_ID).trim();

  if (!token) {
    return {
      connected: false,
      source: 'vercel',
      reason: 'missing_token',
      message: '尚未在 Vercel 設定唯讀 API Token，目前使用本機試算數據。',
      days,
      visitors: null,
      pageviews: null,
      avgDau: null,
      castDone: null,
      aiExport: null,
      aiExportConversionRate: null
    };
  }

  if (typeof fetchImpl !== 'function') {
    return {
      connected: false,
      source: 'vercel',
      reason: 'no_fetch',
      message: '目前執行環境不支援 fetch。',
      days
    };
  }

  const { sinceIso: since, untilIso: until } = buildUtcDayWindow(now, days);

  try {
    const [visitsJson, castSettled, exportSettled] = await Promise.all([
      requestVercelMetric(
        fetchImpl,
        buildQueryUrl('/visits/count', { projectId, teamId, since, until }),
        token
      ),
      requestVercelMetric(
        fetchImpl,
        buildQueryUrl('/events/count', {
          projectId,
          teamId,
          since,
          until,
          filter: "eventName eq 'cast_done'"
        }),
        token
      ).then(v => ({ status: 'fulfilled', value: v }), r => ({ status: 'rejected', reason: r })),
      requestVercelMetric(
        fetchImpl,
        buildQueryUrl('/events/count', {
          projectId,
          teamId,
          since,
          until,
          filter: "eventName eq 'ai_export'"
        }),
        token
      ).then(v => ({ status: 'fulfilled', value: v }), r => ({ status: 'rejected', reason: r }))
    ]);

    const castJson = castSettled.status === 'fulfilled' ? castSettled.value : null;
    const exportJson = exportSettled.status === 'fulfilled' ? exportSettled.value : null;

    const visitors = Number(visitsJson?.data?.visitors ?? 0) || 0;
    const pageviews = Number(visitsJson?.data?.pageviews ?? 0) || 0;
    const castDoneCount = Number(castJson?.data?.count ?? 0) || 0;
    const castDoneVisitors = Number(castJson?.data?.visitors ?? 0) || 0;
    const aiExportCount = Number(exportJson?.data?.count ?? 0) || 0;
    const aiExportVisitors = Number(exportJson?.data?.visitors ?? 0) || 0;

    const avgDau = Math.round((visitors / days) * 10) / 10;
    const aiExportConversionRate = visitors > 0
      ? Math.min(100, Math.round((aiExportVisitors / visitors) * 1000) / 10)
      : 0;
    const castRate = visitors > 0
      ? Math.min(100, Math.round((castDoneVisitors / visitors) * 1000) / 10)
      : 0;
    // 人均起卦深度：優先以「有起卦的訪客」當分母，反映回訪黏著度（>= 2.0 代表重複使用）
    const castPerVisitor = castDoneVisitors > 0
      ? Math.round((castDoneCount / castDoneVisitors) * 10) / 10
      : (visitors > 0 ? Math.round((castDoneCount / visitors) * 10) / 10 : 0);

    return {
      connected: true,
      source: 'vercel',
      days,
      since,
      until,
      visitors,
      pageviews,
      avgDau,
      dau: avgDau,
      castPerVisitor,
      castDone: {
        count: castDoneCount,
        visitors: castDoneVisitors,
        rate: castRate,
        avgPerCaster: castPerVisitor
      },
      aiExport: {
        count: aiExportCount,
        visitors: aiExportVisitors
      },
      aiExportConversionRate,
      fetchedAt: new Date(now).toISOString()
    };
  } catch (err) {
    return {
      connected: false,
      source: 'vercel',
      reason: 'api_error',
      status: err?.status || null,
      message: err?.status === 401 || err?.status === 403
        ? 'API Token 權限不足或已失效，請檢查 Vercel Token 設定。'
        : `無法讀取 Vercel Analytics（${err?.message || '未知錯誤'}）`,
      days
    };
  }
}

/**
 * Vercel Serverless Function Handler
 * @param {import('http').IncomingMessage & { query?: Record<string, string> }} req
 * @param {import('http').ServerResponse & { status: Function, json: Function }} res
 */
export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  let days = 7;
  if (req.query && req.query.days !== undefined) {
    days = req.query.days;
  } else if (req.url) {
    try {
      const parsed = new URL(req.url, 'https://localhost');
      days = parsed.searchParams.get('days') ?? 7;
    } catch {
      days = 7;
    }
  }

  const payload = await fetchVercelTraffic({ days });
  res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
  res.status(200).json(payload);
}
