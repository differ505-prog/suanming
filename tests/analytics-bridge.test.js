import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { describe, it, expect, vi } from 'vitest';
import { trackEvent } from '../js/analytics.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function createMockStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
}

describe('Vercel Web Analytics 橋接與隱私防線', () => {
  it('index.html 必須載入 window.va 佇列與 /_vercel/insights/script.js', () => {
    const html = readFileSync(`${ROOT}index.html`, 'utf8');
    expect(html).toContain('window.va = window.va ||');
    expect(html).toContain('/_vercel/insights/script.js');
  });

  it('sw.js 必須放行 /_vercel/ 請求以免快取分析腳本', () => {
    const sw = readFileSync(`${ROOT}sw.js`, 'utf8');
    expect(sw).toContain("startsWith('/_vercel/')");
  });

  it('divination 事件會同時存本機並轉送去識別化的 cast_done（<= 2 個屬性）', () => {
    const storage = createMockStorage();
    const va = vi.fn();

    trackEvent('divination', {
      engine: 'liuyao',
      method: 'coins',
      hexagram: '水火既濟',
      scenario: 'career'
    }, { localStorage: storage, va });

    const saved = JSON.parse(storage.getItem('suanming_events'));
    expect(saved).toHaveLength(1);
    expect(saved[0].event).toBe('divination');

    expect(va).toHaveBeenCalledTimes(1);
    expect(va).toHaveBeenCalledWith('event', {
      name: 'cast_done',
      data: { engine: 'liuyao', method: 'coins' }
    });
    expect(Object.keys(va.mock.calls[0][1].data)).toHaveLength(2);
  });

  it('copy_ai_prompt 事件會轉送為 ai_export（<= 2 個屬性）', () => {
    const storage = createMockStorage();
    const va = vi.fn();

    trackEvent('copy_ai_prompt', {
      engine: 'meihua',
      target: 'chatgpt',
      hexagram: '乾為天'
    }, { localStorage: storage, va });

    expect(va).toHaveBeenCalledTimes(1);
    expect(va).toHaveBeenCalledWith('event', {
      name: 'ai_export',
      data: { engine: 'meihua', target: 'chatgpt' }
    });
    expect(Object.keys(va.mock.calls[0][1].data)).toHaveLength(2);
  });

  it('非核心雜訊事件（如 sound_toggle）僅寫入本機，不浪費 Vercel 事件額度', () => {
    const storage = createMockStorage();
    const va = vi.fn();

    trackEvent('sound_toggle', { muted: true }, { localStorage: storage, va });

    const saved = JSON.parse(storage.getItem('suanming_events'));
    expect(saved).toHaveLength(1);
    expect(va).not.toHaveBeenCalled();
  });

  it('window.va 或 localStorage 例外時仍安全靜默不拋錯', () => {
    const brokenStorage = {
      getItem: () => { throw new Error('quota'); },
      setItem: () => { throw new Error('quota'); }
    };
    const brokenVa = () => { throw new Error('network'); };

    expect(() => {
      trackEvent('divination', { engine: 'ziwei', method: 'chart' }, {
        localStorage: brokenStorage,
        va: brokenVa
      });
    }).not.toThrow();
  });

  it('開啟 suanming_ignore_self=1 時僅存本機、不轉送 window.va（防止站長測試污染流量）', () => {
    const storage = createMockStorage({ suanming_ignore_self: '1' });
    const va = vi.fn();

    trackEvent('divination', { engine: 'meihua', method: 'time' }, { localStorage: storage, va });
    trackEvent('copy_ai_prompt', { engine: 'meihua', target: 'gemini' }, { localStorage: storage, va });

    const saved = JSON.parse(storage.getItem('suanming_events'));
    expect(saved).toHaveLength(2);
    expect(va).not.toHaveBeenCalled();

    const html = readFileSync(`${ROOT}index.html`, 'utf8');
    expect(html).toContain("window.va('beforeSend'");
    expect(html).toContain('suanming_ignore_self');
  });
});
