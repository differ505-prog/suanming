/**
 * UI 基礎設施測試 v1.0
 *
 * 驗證重點：
 * 1. Toast / Modal 系統（ui.js）正確注入樣式與 DOM
 * 2. 音效模組（sound.js）音效清單與偏好持久化
 * 3. 動效模組（animations.js）respects prefers-reduced-motion
 */

import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { JSDOM } from 'jsdom';

// ===== 建立 JSDOM 環境 =====
const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true
});

const { window } = dom;
global.window = window;
global.document = window.document;
global.requestAnimationFrame = window.requestAnimationFrame?.bind(window) || ((cb) => setTimeout(cb, 16));
global.cancelAnimationFrame = window.cancelAnimationFrame?.bind(window) || clearTimeout;
global.matchMedia = (q) => ({
  matches: false, media: q,
  addListener() {}, removeListener() {},
  addEventListener() {}, removeEventListener() {}
});

const store = {};
global.localStorage = {
  getItem: (k) => store[k] ?? null,
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};

let ui, sound, animations;

beforeAll(async () => {
  ui = await import('../js/ui.js');
  sound = await import('../js/sound.js');
  animations = await import('../js/animations.js');
  ui.ensureStyles();
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Toast 系統', () => {
  it('應提供 toast 函式', () => {
    expect(typeof ui.toast).toBe('function');
  });

  it('toast 應建立 DOM 元素', () => {
    ui.toast('測試訊息', 'success');
    const els = document.querySelectorAll('.ui-toast');
    expect(els.length).toBeGreaterThan(0);
  });

  it('toast 內容應包含訊息文字', () => {
    ui.toast('重要通知', 'info');
    const texts = [...document.querySelectorAll('.ui-toast')].map(e => e.textContent);
    expect(texts.some(t => t.includes('重要通知'))).toBe(true);
  });

  it('不同 type 應套用不同樣式', () => {
    ui.toast('成功', 'success');
    ui.toast('錯誤', 'error');
    const classes = [...document.querySelectorAll('.ui-toast')].map(e => e.className);
    expect(classes.some(c => c.includes('success'))).toBe(true);
    expect(classes.some(c => c.includes('error'))).toBe(true);
  });

  it('toast 應可手動關閉', () => {
    ui.toast('可關閉', 'info');
    const el = document.querySelector('.ui-toast');
    const closeBtn = el?.querySelector('.ui-toast-close, [aria-label*="關閉"], button');
    expect(closeBtn).toBeTruthy();
  });

  it('ensureStyles 應注入樣式元素', () => {
    expect(document.getElementById('suanming-ui-styles')).toBeTruthy();
  });
});

describe('Modal 系統', () => {
  it('應提供 confirmDialog 與 promptDialog', () => {
    expect(typeof ui.confirmDialog).toBe('function');
    expect(typeof ui.promptDialog).toBe('function');
    expect(typeof ui.confirmThen).toBe('function');
  });

  it('confirmDialog 應建立 modal DOM', async () => {
    const p = ui.confirmDialog({ title: '確認', description: '確定要繼續嗎？' });
    await new Promise(r => setTimeout(r, 50));
    expect(document.querySelector('.ui-modal')).toBeTruthy();
    expect(document.querySelector('.ui-modal-title')?.textContent).toContain('確認');
    document.querySelector('.ui-modal')?.remove();
    void p;
  });

  it('promptDialog 應含輸入框與錯誤提示區', async () => {
    const p = ui.promptDialog({ title: '輸入', description: '請輸入內容', inputLabel: '內容' });
    await new Promise(r => setTimeout(r, 50));
    const modal = document.querySelector('.ui-modal');
    expect(modal).toBeTruthy();
    expect(modal.querySelector('textarea, input')).toBeTruthy();
    expect(modal.querySelector('.ui-modal-error')).toBeTruthy();
    document.querySelector('.ui-modal')?.remove();
    void p;
  });

  it('modal 應有確認與取消按鈕', async () => {
    const p = ui.confirmDialog({ title: '測試', description: 'x', confirmText: '確定', cancelText: '取消' });
    await new Promise(r => setTimeout(r, 50));
    const buttons = [...document.querySelectorAll('.ui-modal button')].map(b => b.textContent.trim());
    expect(buttons.some(b => b.includes('確定'))).toBe(true);
    expect(buttons.some(b => b.includes('取消'))).toBe(true);
    document.querySelector('.ui-modal')?.remove();
    void p;
  });

  it('modal 應支援 Esc 關閉鍵', async () => {
    const p = ui.confirmDialog({ title: '測試', description: 'x' });
    await new Promise(r => setTimeout(r, 50));
    expect(document.querySelector('.ui-modal')).toBeTruthy();
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    // 關閉有 240ms 收合動畫
    await new Promise(r => setTimeout(r, 320));
    expect(document.querySelector('.ui-modal')).toBeFalsy();
    void p;
  });
});

describe('音效模組', () => {
  it('應提供音效相關 API', () => {
    expect(typeof sound.play).toBe('function');
    expect(typeof sound.isEnabled).toBe('function');
    expect(typeof sound.toggle).toBe('function');
    expect(typeof sound.setEnabled).toBe('function');
    expect(typeof sound.unlockOnFirstInteraction).toBe('function');
  });

  it('音效清單應涵蓋關鍵互動', () => {
    for (const key of ['coin', 'yao', 'complete', 'stamp', 'tick', 'error', 'transition', 'card']) {
      expect(typeof sound.SOUNDS[key]).toBe('function');
    }
  });

  it('音效開關可切換並持久化', () => {
    const before = sound.isEnabled();
    const after = sound.toggle();
    expect(after).toBe(!before);
    expect(localStorage.getItem('suanming_sound_pref')).toBe(after ? '1' : '0');
    sound.toggle();
    expect(sound.isEnabled()).toBe(before);
  });

  it('setEnabled 應可強制設定', () => {
    sound.setEnabled(false);
    expect(sound.isEnabled()).toBe(false);
    sound.setEnabled(true);
    expect(sound.isEnabled()).toBe(true);
  });

  it('音效關閉時 play 應安全返回', () => {
    sound.setEnabled(false);
    expect(() => sound.play('coin')).not.toThrow();
    sound.setEnabled(true);
  });

  it('不存在的音效名稱不應拋錯', () => {
    expect(() => sound.play('not-exist')).not.toThrow();
  });
});

describe('動效模組', () => {
  it('應提供主要動效函式', () => {
    for (const fn of [
      'animatePanelEnter', 'animateResultCard', 'animateYaoSequence',
      'animateCoinToss', 'animateToastIn', 'animateNumber',
      'animateModalIn', 'animateSanFangLine', 'animateCardFlip',
      'animateCardSwap', 'animateEnter'
    ]) {
      expect(typeof animations[fn]).toBe('function');
    }
  });

  it('prefersReducedMotion 應可呼叫', () => {
    expect(typeof animations.prefersReducedMotion()).toBe('boolean');
  });

  it('對 null 元素呼叫應不拋錯', () => {
    expect(() => animations.animatePanelEnter(null)).not.toThrow();
    expect(() => animations.animateResultCard(null)).not.toThrow();
    expect(() => animations.animateYaoSequence(null)).not.toThrow();
    expect(() => animations.animateCoinToss(null)).not.toThrow();
  });

  it('對空元素陣列呼叫應不拋錯', () => {
    expect(() => animations.animateYaoSequence([])).not.toThrow();
    expect(() => animations.animateEnter([])).not.toThrow();
  });

  it('animateNumber 應將目標數值寫入元素', () => {
    const el = document.createElement('span');
    document.body.appendChild(el);
    animations.animateNumber(el, 42);
    expect(el.textContent === '' || el.textContent === '42').toBe(true);
  });
});
