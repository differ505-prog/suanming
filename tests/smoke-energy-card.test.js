/**
 * 每日能量卡真個人化閉環 煙霧測試（v4.7｜EC1–EC4）
 *
 * 驗證項目：
 *  - EC1 打通「認領主星／排紫微盤 → 人物檔案 → 能量卡」資料同步斷層
 *  - EC2 補齊完整紫微 14 主星（「天相」「天梁」）＋「主星五行 × 今日流日」動態幸運色與專屬流日一句
 *  - EC3 前端呈現 .vibe-tip 專屬流日提示＋更新認領按鈕文案＋認領完立即重抽專屬卡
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
window.localStorage.clear();

const FOURTEEN_STARS = [
  '紫微', '天機', '太陽', '武曲', '天同', '廉貞', '天府',
  '太陰', '貪狼', '巨門', '天相', '天梁', '七殺', '破軍'
];

let Card;
let Storage;
let errors = [];

beforeAll(async () => {
  window.addEventListener('error', (e) => errors.push(String(e.error || e.message)));
  try {
    Storage = await import('../js/storage.js');
    Card = await import('../js/card.js');
    await import('../js/app.js');
  } catch (e) {
    errors.push(`import failed: ${e.message}`);
  }
  window.document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
});

beforeEach(() => {
  window.localStorage.clear();
});

describe('EC2｜紫微 14 主星全覆蓋與動態流日', () => {
  it('14 主星皆有獨立 seed、personalized: true、有效 hex 與專屬流日提示', () => {
    const seeds = new Set();
    for (const star of FOURTEEN_STARS) {
      window.localStorage.setItem('suanming_v1', JSON.stringify({
        currentPersonaId: 'p_self',
        profiles: [{ id: 'p_self', mingStar: star }]
      }));

      const seed = Card.getPersonaSeed();
      expect(seed, `${star} 應在 STAR_ORDER 內`).toBeGreaterThanOrEqual(0);
      seeds.add(seed);

      const vibe = Card.getDailyVibe(new Date('2026-12-06T09:00:00Z'));
      expect(vibe.personalized, `${star} 應為個人化`).toBe(true);
      expect(vibe.mingStar).toBe(star);
      expect(vibe.dailyTip).toContain(`${star}坐命`);
      expect(vibe.color?.hex).toMatch(/^#[0-9a-fA-F]{6}$/);

      const dna = Storage.getDefaultColorDNA(star);
      expect(dna?.primary).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
    expect(seeds.size).toBe(14);
    expect(Storage.getDefaultColorDNA('天相').primary).toBe('#4b87a8');
    expect(Storage.getDefaultColorDNA('天梁').primary).toBe('#b89352');
  });

  it('同一主星跨 5 天應出現至少 3 種不同幸運色與不同流日提示（不鎖死同色）', () => {
    window.localStorage.setItem('suanming_v1', JSON.stringify({
      currentPersonaId: 'p_self',
      profiles: [{ id: 'p_self', mingStar: '天梁' }]
    }));

    const colorNames = new Set();
    const tips = new Set();
    const baseMs = Date.UTC(2026, 11, 6, 4, 0, 0);
    for (let i = 0; i < 5; i++) {
      const vibe = Card.getDailyVibe(new Date(baseMs + i * 86400000));
      colorNames.add(vibe.color.name);
      tips.add(vibe.dailyTip);
    }
    expect(colorNames.size).toBeGreaterThanOrEqual(3);
    expect(tips.size).toBeGreaterThanOrEqual(3);
  });
});

describe('EC1｜認領主星／人物檔案／能量卡資料同步', () => {
  it('saveUserBirthData 會同步寫入預設人物檔案 p_self，getDailyVibe 立即生效', () => {
    Storage.migrateLegacyData();
    Storage.saveUserBirthData({ year: 1995, month: 6, day: 15, hour: 10 }, '天梁', [{ name: '天梁' }]);

    const profiles = Storage.getProfiles();
    const selfProfile = profiles.find(p => p.id === 'p_self');
    expect(selfProfile.mingStar).toBe('天梁');
    expect(selfProfile.colorDNA.primary).toBe('#b89352');

    const vibe = Card.getDailyVibe();
    expect(vibe.personalized).toBe(true);
    expect(vibe.mingStar).toBe('天梁');
    expect(vibe.dailyTip).toContain('天梁坐命');
  });

  it('僅存在 userBirthData（無 profiles）時 getDailyVibe 仍能正確個人化兜底', () => {
    window.localStorage.setItem('suanming_v1', JSON.stringify({
      userBirthData: { year: 1992, month: 3, day: 8, hour: 14, mingStar: '天相' }
    }));
    const vibe = Card.getDailyVibe();
    expect(vibe.personalized).toBe(true);
    expect(vibe.mingStar).toBe('天相');
    expect(Card.getPersonaSeed()).toBe(FOURTEEN_STARS.indexOf('天相'));
  });

  it('未認領主星（空白 localStorage）安全回傳 personalized: false 且正常出卡', () => {
    const vibe = Card.getDailyVibe();
    expect(vibe.personalized).toBe(false);
    expect(vibe.mingStar).toBeNull();
    expect(vibe.dailyTip).toBe('');

    const card = Card.getCurrentCard();
    expect(card).toBeTruthy();
    expect(card.title).toBeTruthy();
  });
});

describe('EC3｜前端呈現 .vibe-tip 與認領流程刷新', () => {
  it('已認領狀態下點擊換一張能量卡，畫面渲染 .vibe-tip 專屬流日提示', () => {
    Storage.migrateLegacyData();
    Storage.saveUserBirthData({ year: 1995, month: 6, day: 15, hour: 10 }, '天梁', [{ name: '天梁' }]);

    const refreshBtn = window.document.getElementById('card-refresh');
    expect(refreshBtn).toBeTruthy();
    refreshBtn.click();

    const tipEl = window.document.querySelector('#card-area .vibe-tip');
    expect(tipEl, '應渲染 .vibe-tip 專屬流日提示').toBeTruthy();
    expect(tipEl.textContent).toContain('天梁坐命');
  });

  it('認領按鈕文案已更新且 #claim-close 會重抽專屬卡片', () => {
    const appSrc = readFileSync(`${ROOT}js/app.js`, 'utf8');
    expect(appSrc).toContain('認領你的命宮主星，解鎖專屬每日能量卡');
    expect(appSrc).not.toContain('認領你的命宮主星，解鎖雙引擎解讀');
    expect(appSrc).toMatch(/getElementById\('claim-close'\)[\s\S]*?const freshCard = getCurrentCard\(\);[\s\S]*?saveTodayCard\(freshCard\);/);
  });

  it('.vibe-tip 樣式字級 >= 0.75rem（12px）且無 JS 執行錯誤', () => {
    const css = readFileSync(`${ROOT}css/style.css`, 'utf8');
    const rule = css.match(/\.vibe-tip\s*\{([^}]*)\}/)?.[1] || '';
    expect(rule).toMatch(/font-size:\s*0\.75rem/);
    expect(errors.filter(e => !/Could not parse CSS|Not implemented|Could not load/.test(e))).toEqual([]);
  });
});
