import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { describe, it, expect, vi } from 'vitest';
import handler, { clampDays, buildUtcDayWindow, fetchVercelTraffic } from '../api/traffic.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

describe('Vercel Analytics /api/traffic 與戰情室連動', () => {
  it('clampDays 正確收斂天數範圍（1–90，非數字退回 7）', () => {
    expect(clampDays('14')).toBe(14);
    expect(clampDays(0)).toBe(1);
    expect(clampDays(999)).toBe(90);
    expect(clampDays('abc')).toBe(7);
  });

  it('buildUtcDayWindow 將 until 對齊明日 UTC 00:00 以涵蓋今日即時數據', () => {
    const midDay = Date.parse('2026-12-07T08:48:00.000Z');
    const win = buildUtcDayWindow(midDay, 7);
    expect(win.untilIso).toBe('2026-12-08T00:00:00.000Z');
    expect(win.sinceIso).toBe('2026-12-01T00:00:00.000Z');
  });

  it('缺少 VERCEL_TOKEN 時安全降級且不發送外部請求', async () => {
    const fetchMock = vi.fn();
    const res = await fetchVercelTraffic({
      env: {},
      fetchImpl: fetchMock,
      days: 7
    });

    expect(res.connected).toBe(false);
    expect(res.reason).toBe('missing_token');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('已設定 Token 時平行查詢 visits / cast_done / ai_export 並正確換算 DAU 與轉換率', async () => {
    const calls = [];
    const fetchMock = vi.fn(async (url, init) => {
      calls.push({ url, headers: init.headers });
      if (url.includes('/visits/count')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { visitors: 700, pageviews: 1520 } })
        };
      }
      if (url.includes("cast_done")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { count: 490, visitors: 420 } })
        };
      }
      if (url.includes("ai_export")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { count: 260, visitors: 210 } })
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const out = await fetchVercelTraffic({
      env: { VERCEL_TOKEN: 'secret-test-token' },
      fetchImpl: fetchMock,
      days: 7,
      now: 1_700_000_000_000
    });

    expect(out.connected).toBe(true);
    expect(out.visitors).toBe(700);
    expect(out.pageviews).toBe(1520);
    expect(out.avgDau).toBe(100);
    expect(out.castDone).toEqual({ count: 490, visitors: 420, rate: 60, avgPerCaster: 1.2 });
    expect(out.castPerVisitor).toBe(1.2);
    expect(out.aiExport).toEqual({ count: 260, visitors: 210 });
    expect(out.aiExportConversionRate).toBe(30);

    expect(calls).toHaveLength(3);
    expect(calls[0].headers.Authorization).toBe('Bearer secret-test-token');
    expect(calls.some(c => new URL(c.url).searchParams.get('filter') === "eventName eq 'cast_done'")).toBe(true);
    expect(calls.some(c => new URL(c.url).searchParams.get('filter') === "eventName eq 'ai_export'")).toBe(true);
  });

  it('API 回傳 401 時安全降級且絕不洩漏 Token', async () => {
    const secret = 'super-secret-vercel-token-xyz';
    const fetchMock = vi.fn(async () => ({ ok: false, status: 401 }));

    const out = await fetchVercelTraffic({
      env: { VERCEL_TOKEN: secret },
      fetchImpl: fetchMock
    });

    expect(out.connected).toBe(false);
    expect(out.status).toBe(401);
    expect(JSON.stringify(out)).not.toContain(secret);
  });

  it('visits 成功但事件查詢失敗時仍保留訪客數據不整體失敗', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url.includes('/visits/count')) {
        return { ok: true, status: 200, json: async () => ({ data: { visitors: 140, pageviews: 300 } }) };
      }
      return { ok: false, status: 500 };
    });

    const out = await fetchVercelTraffic({
      env: { VERCEL_TOKEN: 'tok' },
      fetchImpl: fetchMock,
      days: 7
    });

    expect(out.connected).toBe(true);
    expect(out.visitors).toBe(140);
    expect(out.avgDau).toBe(20);
    expect(out.aiExportConversionRate).toBe(0);
  });

  it('HTTP handler 只允許 GET 並回傳 JSON', async () => {
    const headers = {};
    let statusCode = null;
    let body = null;
    const res = {
      setHeader: (k, v) => { headers[k] = v; },
      status: (s) => { statusCode = s; return res; },
      json: (j) => { body = j; }
    };

    await handler({ method: 'POST' }, res);
    expect(statusCode).toBe(405);
    expect(headers.Allow).toBe('GET');

    const prevToken = process.env.VERCEL_TOKEN;
    delete process.env.VERCEL_TOKEN;
    try {
      await handler({ method: 'GET', url: '/api/traffic?days=14' }, res);
      expect(statusCode).toBe(200);
      expect(body.days).toBe(14);
      expect(body.connected).toBe(false);
    } finally {
      if (prevToken !== undefined) process.env.VERCEL_TOKEN = prevToken;
    }
  });

  it('dashboard.html 具備 /api/traffic 連動與雙階段目標預設按鈕', () => {
    const html = readFileSync(`${ROOT}dashboard.html`, 'utf8');
    expect(html).toContain('/api/traffic');
    expect(html).toContain('computeEffectiveStatus');
    expect(html).toContain('id="goal-dau"');
    expect(html).toContain('id="goal-conv"');
    expect(html).toContain('id="preset-v1"');
    expect(html).toContain('id="preset-gate3"');
    expect(html).toContain('id="refresh-traffic"');
    expect(html).toContain('<link rel="icon"');
    expect(html).toContain('id="kpi-grid"');
    expect(html).toContain('id="ignore-self-toggle"');
    expect(html).toContain('id="goal-mode"');
    expect(html).toContain('id="goal-depth"');
    expect(html).toContain('id="ov-paid"');
    expect(html).toContain('tech-details');
    expect(html).toContain('Gate 2｜買網域線');
    expect(html).toContain('Gate 3｜免 API 試賣線');
  });
});
