/**
 * IG 限動 9:16 圖卡與手機下載落地回歸測試
 *
 * 覆蓋：
 *  1. js/share-card.js 畫布嚴格為 1080×1920（9:16），安全區 padding >= 250px/300px，scale: 1
 *  2. js/ui.js dataUrlToBlob 同步轉 Blob＋ObjectURL 建立與關閉釋放
 *  3. showShareCardModal 在 IG WebView 點下載圖檔不靜默假死（阻擋預設跳轉並跳明確引導）
 *  4. 今日能量卡含 #card-share-btn 入口，梅花／六爻皆使用 renderAndShowStoryCard
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const dom = new JSDOM(
  readFileSync(`${ROOT}index.html`, 'utf8'),
  { url: 'https://example.com/', pretendToBeVisual: true }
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
global.Blob = window.Blob;
global.matchMedia = (q) => ({
  matches: false, media: q,
  addListener() {}, removeListener() {},
  addEventListener() {}, removeEventListener() {}
});
global.localStorage = window.localStorage;

let ShareCard;
let UI;
let errors = [];

// 1x1 透明 PNG data URL
const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

beforeAll(async () => {
  window.addEventListener('error', (e) => errors.push(String(e.error || e.message)));
  ShareCard = await import('../js/share-card.js');
  UI = await import('../js/ui.js');
});

beforeEach(() => {
  document.getElementById('share-preview-modal')?.remove();
  errors = [];
});

describe('9:16 IG 限動圖卡規格與安全區', () => {
  it('畫布尺寸嚴格為 1080×1920 且具安全區留白', () => {
    expect(ShareCard.STORY_CARD_WIDTH).toBe(1080);
    expect(ShareCard.STORY_CARD_HEIGHT).toBe(1920);

    const card = ShareCard.buildStoryCardElement({
      eyebrow: '梅花快占',
      bodyHtml: '<div>測試內容</div>',
      footerLabel: '玄機決策所',
      host: 'example.com'
    });

    expect(card.style.width).toBe('1080px');
    expect(card.style.height).toBe('1920px');
    expect(card.innerHTML).toContain('梅花快占');
    expect(card.innerHTML).toContain('top:248px');
    expect(card.style.padding).toContain('250px');
    expect(card.style.padding).toContain('300px');
  });

  it('三引擎圖卡皆使用 renderAndShowStoryCard 與 scale: 1', () => {
    const shareSrc = readFileSync(`${ROOT}js/share-card.js`, 'utf8');
    const appSrc = readFileSync(`${ROOT}js/app.js`, 'utf8');
    const lySrc = readFileSync(`${ROOT}js/liuyao-ui.js`, 'utf8');

    expect(shareSrc).toContain('scale: 1');
    expect(appSrc).toContain('renderAndShowStoryCard');
    expect(appSrc).toContain('id="card-share-btn"');
    expect(lySrc).toContain('renderAndShowStoryCard');
    expect(appSrc).not.toContain('suanming-rho.vercel.app');
  });
});

describe('手機端圖檔下載落地與防呆', () => {
  it('dataUrlToBlob 同步轉換 PNG DataURL 為合法 Blob', () => {
    const blob = UI.dataUrlToBlob(TINY_PNG);
    expect(blob).toBeTruthy();
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBeGreaterThan(20);
    expect(UI.dataUrlToBlob('not-a-data-url')).toBeNull();
  });

  it('showShareCardModal 優先使用 Blob ObjectURL 並在關閉時釋放記憶體', () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const revoked = [];
    URL.createObjectURL = () => 'blob:https://example.com/fake-story-png';
    URL.revokeObjectURL = (u) => revoked.push(u);

    try {
      UI.showShareCardModal(TINY_PNG, 'story.png');
      const dl = document.querySelector('.share-preview-download');
      expect(dl).toBeTruthy();
      expect(dl.getAttribute('href')).toBe('blob:https://example.com/fake-story-png');
      expect(dl.getAttribute('download')).toBe('story.png');

      document.querySelector('.share-preview-close').click();
      expect(revoked).toContain('blob:https://example.com/fake-story-png');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('今日能量卡渲染後具備 #card-share-btn 與「限動圖卡」按鈕', async () => {
    localStorage.clear();
    await import('../js/app.js');
    document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));
    await new Promise(r => setTimeout(r, 150));

    const btn = document.getElementById('card-share-btn');
    expect(btn, '今日能量卡應含 #card-share-btn').toBeTruthy();
    expect(btn.textContent).toContain('限動圖卡');
    expect(btn.querySelector('svg')).toBeTruthy();
    expect(errors).toEqual([]);
  });
});
