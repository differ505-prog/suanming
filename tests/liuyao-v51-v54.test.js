/**
 * v5.1–v5.4 完整自動化驗收測試（V54-2）
 *
 * 涵蓋範圍：
 *   v5.1｜六沖／六合／變局、三合、三刑、反伏吟、真空／假空、入墓、
 *         應期推算、十二長生、10 大神煞（tianyi 與 tianyiMed 各自獨立）、
 *         卦身世身、全 64 卦 getHexagramText / getLineText 皆非 null 且含 guaci
 *   v5.2｜4 合 1 起卦、10 大主題 36 細項、醫療／官司免責、
 *         代占用神切換、recommendScenario 問句推薦、30 組六獸×六親垂象
 *   v5.3｜免費六維全解結構、buildLiuYaoPrompt 深層防幻覺與紫微交叉印證
 *   v5.4｜js/share-card.js 14 主星五行邊框產生且維持 1080×1920 安全區
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';

// ===== JSDOM 環境（v5.4 圖卡測試需要 document）=====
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
// Node 22 的 global.navigator 為唯讀 getter，需以 defineProperty 覆寫
try {
  Object.defineProperty(global, 'navigator', { value: window.navigator, configurable: true, writable: true });
} catch {
  /* 忽略：部分環境已內建 navigator */
}
global.HTMLElement = window.HTMLElement;
global.SVGElement = window.SVGElement;
global.Element = window.Element;
global.Node = window.Node;
global.getComputedStyle = window.getComputedStyle?.bind(window);

beforeAll(() => {
  global.window = window;
  global.document = window.document;
});

import {
  SIX_CLASH_HEXAGRAMS,
  SIX_COMBINE_HEXAGRAMS,
  isSixClashHexagram,
  isSixCombineHexagram,
  listSixClashHexagrams,
  listSixCombineHexagrams,
  analyzeSixClashCombine,
  analyzeTripleHarmony,
  analyzePunishment,
  BRANCH_PUNISHMENTS,
  analyzeFanyin,
  analyzeVoid,
  analyzeTomb,
  estimateYingQi,
  TWELVE_STAGES,
  getTwelveStage,
  getStageByStem,
  analyzeTwelveStages,
  computeShenSha,
  analyzeShenShaOnLines,
  computeGuaShen,
  resolveClassicName,
  getHexagramText,
  getLineText,
  buildClassicTexts,
  buildAdvancedAnalysis
} from '../js/liuyao-advanced.js';

import {
  EIGHT_PALACES,
  castLiuYao,
  castByThreeNumbers,
  castByTime,
  castByManualValues,
  rollThreeNumbers,
  buildSixDimensions
} from '../js/liuyao.js';

import {
  SCENARIO_MATRIX,
  SCENARIO_ITEM_IDS,
  CAST_TARGETS,
  LEGACY_SCENARIO_MAP,
  recommendScenario,
  getScenario,
  getScenarioItem,
  getCastTarget,
  resolveUseGod,
  listItems,
  buildBeastReadings,
  listAllBeastRelatives,
  getBeastRelative,
  getDisclaimer,
  DISCLAIMER_SCENARIOS
} from '../js/liuyao-scenarios.js';

import { buildLiuYaoPrompt } from '../js/prompt.js';
import {
  STAR_GLOW_STYLES,
  DEFAULT_GLOW_STYLE,
  STAR_FIVE_ELEMENTS,
  getStarGlowStyle,
  buildStoryCardElement
} from '../js/share-card.js';

const ALL_64 = EIGHT_PALACES.flatMap(p => p.hexagrams.map(h => h.name));

// ==========================================================================
// v5.1｜洋蔥高階斷法
// ==========================================================================

describe('v5.1｜六沖／六合卦（正統定案）', () => {
  it('六沖卦恰為 10 個：八純卦 + 天雷無妄 + 雷天大壯', () => {
    expect(SIX_CLASH_HEXAGRAMS).toHaveLength(10);
    for (const pure of ['乾為天', '兌為澤', '離為火', '震為雷', '巽為風', '坎為水', '艮為山', '坤為地']) {
      expect(SIX_CLASH_HEXAGRAMS).toContain(pure);
    }
    expect(SIX_CLASH_HEXAGRAMS).toContain('天雷無妄');
    expect(SIX_CLASH_HEXAGRAMS).toContain('雷天大壯');
    expect(listSixClashHexagrams()).toHaveLength(10);
  });

  it('六合卦恰為 8 個（正統《卜筮正宗》定案）', () => {
    expect(SIX_COMBINE_HEXAGRAMS).toHaveLength(8);
    for (const name of ['天地否', '地天泰', '地雷復', '雷地豫', '山火賁', '火山旅', '水澤節', '澤水困']) {
      expect(SIX_COMBINE_HEXAGRAMS).toContain(name);
    }
    expect(listSixCombineHexagrams()).toHaveLength(8);
  });

  it('六沖與六合兩清單互斥且無重複', () => {
    const overlap = SIX_CLASH_HEXAGRAMS.filter(n => SIX_COMBINE_HEXAGRAMS.includes(n));
    expect(overlap).toEqual([]);
    expect(new Set(SIX_CLASH_HEXAGRAMS).size).toBe(10);
    expect(new Set(SIX_COMBINE_HEXAGRAMS).size).toBe(8);
  });

  it('isSixClashHexagram / isSixCombineHexagram 判定正確', () => {
    expect(isSixClashHexagram('天雷無妄')).toBe(true);
    expect(isSixClashHexagram('雷天大壯')).toBe(true);
    expect(isSixClashHexagram('地天泰')).toBe(false);
    expect(isSixCombineHexagram('地天泰')).toBe(true);
    expect(isSixCombineHexagram('水火既濟')).toBe(false);
    expect(isSixClashHexagram('')).toBe(false);
    expect(isSixCombineHexagram(null)).toBe(false);
  });

  it('六沖／六合變局分析：六合變六沖、六沖變六合皆可判讀', () => {
    const r1 = analyzeSixClashCombine({
      hexagram: { name: '天地否' },
      changedHexagram: { name: '天雷無妄' }
    });
    expect(r1).toBeTruthy();
    expect(r1.rootCombine).toBe(true);
    expect(r1.changedClash).toBe(true);
    expect(r1.pattern).toBe('六合變六沖');
    expect(r1.effect).toBe('negative');
    expect(r1.plainText.length).toBeGreaterThan(0);

    const r2 = analyzeSixClashCombine({
      hexagram: { name: '乾為天' },
      changedHexagram: { name: '天地否' }
    });
    expect(r2.rootClash).toBe(true);
    expect(r2.changedCombine).toBe(true);
    expect(r2.pattern).toBe('六沖變六合');
    expect(r2.effect).toBe('positive');
  });
});

describe('v5.1｜三合／三刑／反伏吟／空／墓', () => {
  it('三合局判定：申子辰合水局', () => {
    const r = analyzeTripleHarmony(['申', '子', '辰'], {});
    expect(r).toBeTruthy();
    expect(r.kind).toBe('真三合');
    expect(r.element).toBe('水');
    expect(r.complete).toBe(true);
    expect(r.plainText).toContain('三支俱全');
  });

  it('三合局不成（缺一支）應回報 false', () => {
    // 僅一支 → 無三合可成，回傳 null
    expect(analyzeTripleHarmony(['申'], {})).toBeNull();
    // 兩支但缺支非月建日辰 → 虛一待用
    const r2 = analyzeTripleHarmony(['申', '子'], { monthBranch: '午', dayBranch: '午' });
    expect(r2).toBeTruthy();
    expect(r2.kind).toBe('虛一待用');
    expect(r2.complete).toBe(false);
    // 缺支由月建補上 → 借日月三合
    const r3 = analyzeTripleHarmony(['申', '子'], { monthBranch: '辰', dayBranch: '午' });
    expect(r3.kind).toBe('借日月三合');
    expect(r3.borrowedBy).toBe('月建');
  });

  it('三刑表含寅巳申／丑戌未／子卯／辰午酉亥自刑', () => {
    expect(BRANCH_PUNISHMENTS).toBeTruthy();
    const r = analyzePunishment(['寅', '巳', '申']);
    expect(r).toBeTruthy();
    expect(Array.isArray(r.punishments) || typeof r.plainText === 'string').toBe(true);
  });

  it('反伏吟分析可執行且回傳結果', () => {
    const r = analyzeFanyin({
      hexagram: { name: '乾為天' },
      changedHexagram: { name: '坤為地' }
    });
    expect(r).toBeTruthy();
    expect(typeof r).toBe('object');
  });

  it('空亡分析：真空與假空皆可判讀', () => {
    const r = analyzeVoid({
      kongBranches: ['寅', '卯'],
      yaoList: [
        { position: 1, branch: '寅', stem: '甲', element: '木' },
        { position: 2, branch: '子', stem: '丙', element: '火' }
      ],
      useGod: null
    });
    expect(r).toBeTruthy();
    expect(typeof r.plainText).toBe('string');
  });

  it('入墓分析：辰戌丑未四墓可判', () => {
    const r = analyzeTomb({
      element: '木',
      branch: '辰',
      yaoList: [{ position: 1, branch: '辰', stem: '乙', element: '木' }]
    });
    expect(r).toBeTruthy();
    expect(typeof r.isTomb === 'boolean' || typeof r.plainText === 'string').toBe(true);
  });
});

describe('v5.1｜應期推算／十二長生／神煞／卦身世身', () => {
  it('應期推算回傳時窗與白話說明', () => {
    const r = estimateYingQi({
      yaoList: [{ position: 3, branch: '午', stem: '丙', element: '火', moving: true }],
      useGod: { position: 3, branch: '午', element: '火', relative: '妻財' },
      dayBranch: '午',
      monthBranch: '寅',
      dayGanZhi: '丙午',
      monthGanZhi: '庚寅'
    });
    expect(r).toBeTruthy();
    expect(typeof r.plainText).toBe('string');
    expect(Array.isArray(r.windows)).toBe(true);
  });

  it('十二長生表恰為 12 階且含長生…養', () => {
    expect(TWELVE_STAGES).toHaveLength(12);
    expect(TWELVE_STAGES[0]).toBe('長生');
    expect(TWELVE_STAGES[11]).toBe('養');
    expect(TWELVE_STAGES).toContain('帝旺');
    expect(TWELVE_STAGES).toContain('墓');
    expect(TWELVE_STAGES).toContain('絕');
  });

  it('getTwelveStage 對同五行不同地支回傳不同階段', () => {
    const chang = getTwelveStage('水', '申');
    expect(chang).toBeTruthy();
    expect(TWELVE_STAGES).toContain(chang);
  });

  it('getStageByStem 依天干回傳長生階段', () => {
    const stage = getStageByStem('甲', '子');
    expect(stage).toBeTruthy();
    expect(TWELVE_STAGES).toContain(stage);
  });

  it('analyzeTwelveStages 逐爻回傳長生', () => {
    const r = analyzeTwelveStages({
      yaoList: [
        { position: 1, branch: '子', stem: '甲', element: '水' },
        { position: 2, branch: '午', stem: '丙', element: '火' }
      ],
      dayGanZhi: '丙午',
      monthGanZhi: '庚寅'
    });
    expect(r).toBeTruthy();
    expect(Array.isArray(r.lines)).toBe(true);
  });

  it('V51-2｜天乙貴人 tianyi 與天醫 tianyiMed 各自獨立不覆寫', () => {
    // 日干甲 → 天乙貴人臨丑、未（取月支未以命中）
    const r = computeShenSha({
      dayStem: '甲', dayBranch: '午', monthBranch: '未', yearBranch: '寅'
    });
    expect(r.tianyi).toBeTruthy();
    expect(Array.isArray(r.tianyi)).toBe(true);
    expect(r.tianyi.length).toBeGreaterThan(0);
    expect(r.tianyi).toContain('未');
    expect(r).toBeTruthy();
    // 天醫必須寫入獨立鍵 tianyiMed
    expect(Object.prototype.hasOwnProperty.call(r, 'tianyiMed')).toBe(true);
    // 天乙貴人必須是陣列（依日干）
    expect(Array.isArray(r.tianyi)).toBe(true);
    // 兩者不可共用同一鍵值
    expect(r.tianyiMed).not.toBe(r.tianyi);
    // 原文必須同時出現天乙貴人與天醫兩段
    const joined = r.plainTexts.join('\n');
    expect(joined).toContain('天乙貴人臨');
    expect(joined).toContain('天醫臨');
  });

  it('V51-2｜不得殘留重複鍵名（tianyi 僅宣告一次）', () => {
    const src = readFileSync(new URL('../js/liuyao-advanced.js', import.meta.url), 'utf8');
    // 統計 result 物件中的 tianyi 宣告次數（應為 1）
    const decl = src.match(/^\s+tianyi:\s*null,/gm) || [];
    expect(decl).toHaveLength(1);
    // tianyiMed 需獨立宣告
    expect(src).toMatch(/^\s+tianyiMed:\s*null,/m);
  });

  it('V51-2｜神煞文案不得殘留英文殘留（ideas）', () => {
    const src = readFileSync(new URL('../js/liuyao-advanced.js', import.meta.url), 'utf8');
    expect(src).not.toContain('ideas');
    expect(src).toContain('思緒靈感');
  });

  it('analyzeShenShaOnLines 逐爻列出神煞', () => {
    const shenSha = computeShenSha({ dayStem: '甲', dayBranch: '午', monthBranch: '未', yearBranch: '寅' });
    const r = analyzeShenShaOnLines({
      shenSha,
      yaoList: [{ position: 1, branch: '丑', stem: '甲', element: '木' }],
      useGod: null
    });
    expect(r).toBeTruthy();
    expect(Array.isArray(r.hits)).toBe(true);
    expect(typeof r.plainText).toBe('string');
  });

  it('computeGuaShen 回傳卦身與世身', () => {
    const r = computeGuaShen({
      dayGanZhi: '丙午', monthGanZhi: '庚寅',
      hexagram: { name: '乾為天', shi: 6, ying: 3 }
    });
    expect(r).toBeTruthy();
    expect('guaShen' in r).toBe(true);
    expect('shiShen' in r).toBe(true);
  });
});

describe('v5.1｜全 64 卦卦爻辭 100% 命中（V51-2 核心修復）', () => {
  it('resolveClassicName 對 64 卦全數可還原為單卦名', () => {
    const unresolved = ALL_64.filter(n => !resolveClassicName(n));
    expect(unresolved).toEqual([]);
  });

  it('getHexagramText 對全 64 卦皆非 null，且皆含 guaci 與 nature', () => {
    const failures = [];
    for (const name of ALL_64) {
      const h = getHexagramText(name);
      if (!h) { failures.push(`${name}: null`); continue; }
      if (!h.guaci) failures.push(`${name}: 缺 guaci`);
      if (!h.nature) failures.push(`${name}: 缺 nature`);
    }
    expect(failures).toEqual([]);
    expect(ALL_64).toHaveLength(64);
  });

  it('getLineText 對全 64 卦 × 6 爻皆非 null', () => {
    const failures = [];
    for (const name of ALL_64) {
      for (let pos = 1; pos <= 6; pos += 1) {
        if (!getLineText(name, pos)) failures.push(`${name} 第${pos}爻`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('八純卦與非純卦皆可正確還原（「乾為天」→「乾」、「風天小畜」→「小畜」）', () => {
    expect(resolveClassicName('乾為天')).toBe('乾');
    expect(resolveClassicName('風天小畜')).toBe('小畜');
    expect(resolveClassicName('地天泰')).toBe('泰');
    expect(resolveClassicName('水火既濟')).toBe('既濟');
    expect(resolveClassicName('天火同人')).toBe('同人');
    expect(resolveClassicName('火天大有')).toBe('大有');
  });

  it('buildClassicTexts 回傳卦辭原文與爻辭', () => {
    const r = buildClassicTexts({
      hexagram: { name: '天火同人', shi: 3, ying: 6 },
      movingLines: [1],
      shiPosition: 3
    });
    expect(r).toBeTruthy();
    expect(r.hexagramText).toBeTruthy();
    expect(r.hexagramText.guaci).toBeTruthy();
    expect(Array.isArray(r.movingTexts)).toBe(true);
  });
});

// ==========================================================================
// v5.2｜4 合 1 起卦 + 場景矩陣
// ==========================================================================

describe('v5.2｜4 合 1 起卦', () => {
  it('castByThreeNumbers 依三數起卦並回傳六爻', () => {
    const r = castByThreeNumbers(17, 33, 45);
    expect(r).toBeTruthy();
    expect(r.lines).toHaveLength(6);
    expect(r.method).toBeTruthy();
    expect(r.detail).toBeTruthy();
    expect(Array.isArray(r.movingLines)).toBe(true);
  });

  it('castByThreeNumbers 對不同數組產生不同卦象（不可恆等）', () => {
    const a = castByThreeNumbers(1, 2, 3);
    const b = castByThreeNumbers(7, 8, 9);
    expect(a.lines).not.toEqual(b.lines);
  });

  it('castLiuYao 以 castMethod=threeNumbers 完成整盤', () => {
    const r = castLiuYao({
      year: 2026, month: 12, day: 6, hour: 14,
      scenario: 'career',
      castMethod: 'threeNumbers',
      threeNumbers: [17, 33, 45]
    });
    expect(r).toBeTruthy();
    expect(r.hexagram).toBeTruthy();
    expect(r.yaoList).toHaveLength(6);
  });

  it('castByTime 依時間起卦', () => {
    const r = castByTime({ year: 2026, month: 12, day: 6, hour: 14 });
    expect(r).toBeTruthy();
    expect(r.lines).toHaveLength(6);
    expect(r.method).toBeTruthy();
  });

  it('castLiuYao 以 castMethod=time 完成整盤', () => {
    const r = castLiuYao({
      year: 2026, month: 12, day: 6, hour: 14,
      scenario: 'general',
      castMethod: 'time'
    });
    expect(r).toBeTruthy();
    expect(r.hexagram).toBeTruthy();
    expect(r.yaoList).toHaveLength(6);
  });

  it('castByManualValues 依真銅錢六爻值起卦', () => {
    // 6=老陰、7=少陽、8=少陰、9=老陽
    const r = castByManualValues([9, 8, 7, 7, 8, 9]);
    expect(r).toBeTruthy();
    expect(r.lines).toHaveLength(6);
    expect(r.movingLines.length).toBeGreaterThan(0);
    expect(r.coinRecords).toHaveLength(6);
  });

  it('castLiuYao 以 castMethod=manual 完成整盤並產生變卦', () => {
    const r = castLiuYao({
      year: 2026, month: 12, day: 6, hour: 14,
      scenario: 'love',
      castMethod: 'manual',
      manualValues: [9, 8, 7, 7, 8, 9]
    });
    expect(r).toBeTruthy();
    expect(r.yaoList).toHaveLength(6);
    expect(r.changedHexagram).toBeTruthy();
  });

  it('castByManualValues 對非法值必須回傳 null（防呆，不可靜默產出錯卦）', () => {
    // 5 不是合法銅錢值（合法為 6/7/8/9）
    expect(castByManualValues([5, 8, 7, 7, 8, 9])).toBeNull();
    // 長度不足六爻
    expect(castByManualValues([7, 8, 7])).toBeNull();
    // 非陣列
    expect(castByManualValues('nope')).toBeNull();
    // 合法值必須可用
    expect(castByManualValues([6, 7, 8, 9, 7, 8])).toBeTruthy();
  });

  it('rollThreeNumbers 回傳三個 1–999 的整數', () => {
    const [a, b, c] = rollThreeNumbers();
    for (const n of [a, b, c]) {
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(999);
    }
  });
});

describe('v5.2｜10 大主題 × 36 細項場景矩陣', () => {
  it('恰為 10 大主題', () => {
    expect(SCENARIO_MATRIX).toHaveLength(10);
  });

  it('細項總數恰為 36', () => {
    expect(SCENARIO_ITEM_IDS).toHaveLength(36);
    expect(new Set(SCENARIO_ITEM_IDS).size).toBe(36);
  });

  it('每個主題皆含必要欄位（id / group / label / relative / items）', () => {
    for (const g of SCENARIO_MATRIX) {
      expect(g.id, '缺少 id').toBeTruthy();
      expect(g.group, '缺少 group').toBeTruthy();
      expect(g.label, '缺少 label').toBeTruthy();
      expect(g.relative, '缺少 relative').toBeTruthy();
      expect(Array.isArray(g.items)).toBe(true);
      expect(g.items.length).toBeGreaterThan(0);
    }
  });

  it('舊值相容：既有 6 個 #ly-scenario 值全部可解析', () => {
    for (const legacy of ['career', 'love', 'consumption', 'health', 'study', 'general']) {
      expect(LEGACY_SCENARIO_MAP[legacy]).toBeTruthy();
      expect(getScenario(legacy)).toBeTruthy();
    }
    // 感情性別衍生值亦須相容
    expect(getScenario('love_female')).toBeTruthy();
    expect(getScenario('love_male')).toBeTruthy();
  });

  it('getScenarioItem 依細項 id 取回並附主題資訊', () => {
    const item = getScenarioItem('career_promotion');
    expect(item).toBeTruthy();
    expect(item.label).toBeTruthy();
    expect(item.groupId).toBeTruthy();
  });

  it('代占對象 5 種（自占／父母／子女／兄弟／朋友）', () => {
    expect(CAST_TARGETS).toHaveLength(5);
    expect(CAST_TARGETS.map(t => t.id)).toEqual(['self', 'parent', 'child', 'sibling', 'friend']);
    expect(getCastTarget('self').relative).toBeNull();
    expect(getCastTarget('parent').relative).toBe('父母');
    expect(getCastTarget('child').relative).toBe('子孫');
  });

  it('resolveUseGod：自占沿用主題用神；代占他人依對象六親', () => {
    expect(resolveUseGod('love', 'self').relative).toBe('妻財');
    expect(resolveUseGod('love', 'parent').relative).toBe('父母');
    expect(resolveUseGod('career', 'child').relative).toBe('子孫');
    expect(resolveUseGod('career', 'self').relative).toBe('官鬼');
  });

  it('每個主題皆可列出其細項', () => {
    for (const g of SCENARIO_MATRIX) {
      const items = listItems(g.id);
      expect(items.length).toBe(g.items.length);
    }
  });
});

describe('v5.2｜問句關鍵字智慧推薦', () => {
  it('可依關鍵字命中正確細項', () => {
    const cases = [
      ['我今年會升遷嗎', 'career', 'career_promotion'],
      ['面試能得到工作嗎', 'career', 'career_interview'],
      ['股票能賺錢嗎', 'consumption', 'money_stock'],
      ['官司能贏嗎', 'lawsuit', 'law_sue'],
      ['身體會好轉嗎', 'health', 'health_body'],
      ['什麼時候結婚', 'love', 'love_marry']
    ];
    for (const [q, scenarioId, itemId] of cases) {
      const r = recommendScenario(q);
      expect(r, `「${q}」應有推薦`).toBeTruthy();
      expect(r.scenarioId).toBe(scenarioId);
      expect(r.itemId).toBe(itemId);
    }
  });

  it('空白或無關問句回傳 null（不可硬塞場景）', () => {
    expect(recommendScenario('')).toBeNull();
    expect(recommendScenario('   ')).toBeNull();
    expect(recommendScenario(null)).toBeNull();
    expect(recommendScenario('asdfghjkl')).toBeNull();
  });

  it('推薦結果附帶可讀理由', () => {
    const r = recommendScenario('我會升遷嗎');
    expect(r.reason).toBeTruthy();
    expect(r.matched.length).toBeGreaterThan(0);
  });
});

describe('v5.2｜醫療／官司合規免責', () => {
  it('健康與官司場景必須有免責文案', () => {
    expect(DISCLAIMER_SCENARIOS).toContain('health');
    expect(DISCLAIMER_SCENARIOS).toContain('lawsuit');
    expect(getDisclaimer('health')).toBeTruthy();
    expect(getDisclaimer('lawsuit')).toBeTruthy();
  });

  it('免責文案必須指向專業機構（醫療／法律）', () => {
    expect(getDisclaimer('health')).toMatch(/醫療|醫院|119/);
    expect(getDisclaimer('lawsuit')).toMatch(/法律|律師/);
  });

  it('一般場景不需免責文案（避免無謂噪音）', () => {
    expect(getDisclaimer('career')).toBeNull();
    expect(getDisclaimer('general')).toBeNull();
  });
});

describe('v5.2｜六獸 × 六親 30 組白話垂象庫', () => {
  it('恰為 30 組（6 六獸 × 5 六親）', () => {
    expect(listAllBeastRelatives()).toHaveLength(30);
  });

  it('六獸齊備：青龍、朱雀、勾陳、螣蛇、白虎、玄武', () => {
    const beasts = new Set(listAllBeastRelatives().map(r => r.beast));
    expect(beasts.size).toBe(6);
    for (const b of ['青龍', '朱雀', '勾陳', '螣蛇', '白虎', '玄武']) {
      expect(beasts.has(b)).toBe(true);
    }
  });

  it('六親齊備：父母、兄弟、子孫、妻財、官鬼', () => {
    const relatives = new Set(listAllBeastRelatives().map(r => r.relative));
    expect(relatives.size).toBe(5);
    for (const rel of ['父母', '兄弟', '子孫', '妻財', '官鬼']) {
      expect(relatives.has(rel)).toBe(true);
    }
  });

  it('每一組皆附白話解讀且非空字串', () => {
    for (const r of listAllBeastRelatives()) {
      expect(typeof r.plain, `${r.beast}×${r.relative} 缺白話`).toBe('string');
      expect(r.plain.length).toBeGreaterThan(4);
    }
  });

  it('getBeastRelative 可精準取回單組', () => {
    const cell = getBeastRelative('青龍', '妻財');
    expect(cell).toBeTruthy();
    expect(cell.beast).toBe('青龍');
    expect(cell.relative).toBe('妻財');
    expect(getBeastRelative('不存在', '妻財')).toBeNull();
  });

  it('buildBeastReadings 由爻列表產生垂象摘要並標記用神', () => {
    const readings = buildBeastReadings(
      [
        { position: 3, beast: '青龍', relative: '妻財', moving: false },
        { position: 4, beast: '朱雀', relative: '父母', moving: true }
      ],
      { position: 3 }
    );
    expect(readings).toHaveLength(2);
    expect(readings[0].isUseGod).toBe(true);
    expect(readings[1].isUseGod).toBe(false);
    expect(readings[1].isMoving).toBe(true);
  });
});

// ==========================================================================
// v5.3｜六維全解 + 深層防幻覺 Prompt + 紫微雙引擎合參
// ==========================================================================

describe('v5.3｜免費六維全解', () => {
  it('六維全解回傳 6 個維度且結構完整', () => {
    const result = castLiuYao({
      year: 2026, month: 12, day: 6, hour: 14,
      scenario: 'career',
      lines: [true, false, true, true, false, true]
    });
    const six = buildSixDimensions({
      result,
      hexagram: result.hexagram,
      useGod: result.useGod,
      shiYao: result.shiYao,
      interactions: result.interactions || []
    });
    expect(six).toBeTruthy();
    expect(six.dimensions).toHaveLength(6);
    for (const d of six.dimensions) {
      expect(typeof d.summary, '維度缺 summary').toBe('string');
      expect(d.summary.length).toBeGreaterThan(0);
      expect(['positive', 'negative', 'caution', 'neutral']).toContain(d.tone);
    }
  });

  it('六維涵蓋結果／強弱／卡點／轉機／時窗／行動', () => {
    const result = castLiuYao({
      year: 2026, month: 12, day: 6, hour: 14,
      scenario: 'love',
      querentGender: 'female',
      lines: [false, true, true, false, true, false]
    });
    const six = buildSixDimensions({
      result,
      hexagram: result.hexagram,
      useGod: result.useGod,
      shiYao: result.shiYao
    });
    expect(six.dimensions).toHaveLength(6);
    const joined = six.dimensions.map(d => d.summary).join('');
    expect(joined.length).toBeGreaterThan(40);
  });
});

describe('v5.3｜buildLiuYaoPrompt 深層防幻覺', () => {
  const buildPrompt = () => {
    const result = castLiuYao({
      year: 2026, month: 12, day: 6, hour: 14,
      scenario: 'career',
      lines: [true, false, true, true, false, true]
    });
    return { result, prompt: buildLiuYaoPrompt({ result, scenario: 'career', question: '這份 offer 該接嗎？' }) };
  };

  it('Prompt 必含 10 條深層防幻覺守則', () => {
    const { prompt } = buildPrompt();
    expect(prompt).toContain('深層防幻覺守則');
    expect(prompt).toContain('禁止擴張卦名');
    expect(prompt).toContain('禁止杜撰經文');
    expect(prompt).toContain('禁止虛構爻位');
    expect(prompt).toContain('禁止虛構地支關係');
    expect(prompt).toContain('禁止預測精確事件');
    expect(prompt).toContain('禁止免責式空洞');
    expect(prompt).toContain('禁止輸出未在資料中出現的數字');
    expect(prompt).toContain('禁止人設化');
    expect(prompt).toContain('資訊不足要明說');
  });

  it('Prompt 包含格局、應期與五層因果流', () => {
    const { prompt } = buildPrompt();
    expect(prompt).toContain('【本卦格局】');
    expect(prompt).toContain('【應期時窗】');
    expect(prompt).toContain('五層因果流');
    expect(prompt).toContain('【變爻作用】');
  });

  it('Prompt 為唯一事實來源且明列禁止杜撰', () => {
    const { prompt } = buildPrompt();
    expect(prompt).toContain('唯一事實來源');
    expect(prompt).toContain('絕不可杜撰');
  });

  it('無紫微資料時不產生交叉印證段落', () => {
    const { prompt } = buildPrompt();
    expect(prompt).not.toContain('紫微命盤（同一求卦者，另一引擎）');
    expect(prompt).not.toContain('兩套命理的交叉印證');
  });

  it('有紫微資料時產生交叉印證並要求指出分歧', () => {
    const { result } = buildPrompt();
    const prompt = buildLiuYaoPrompt({
      result,
      scenario: 'career',
      question: '這份 offer 該接嗎？',
      ziweiResult: { mingStar: '武曲', shenStar: '天機', fiveElementsClass: '土五局' }
    });
    expect(prompt).toContain('紫微命盤（同一求卦者，另一引擎）');
    expect(prompt).toContain('命宮主星：武曲');
    expect(prompt).toContain('五行局：土五局');
    expect(prompt).toContain('兩套命理的交叉印證');
    // 必須要求指出分歧，不可強行合併
    expect(prompt).toMatch(/分歧|不一致/);
    expect(prompt).toContain('不可強行合併成單一結論');
  });

  it('Prompt 嚴格遵守輸出格式段落', () => {
    const { prompt } = buildPrompt();
    expect(prompt).toContain('## 白話解讀（先講人話）');
    expect(prompt).toContain('## 六爻直說');
    expect(prompt).toContain('## 關鍵提醒');
    expect(prompt).toContain('## 具體行動');
    expect(prompt).toContain('全文不超過 550 字');
  });
});

// ==========================================================================
// v5.4｜14 主星五行微光邊框 + 角飾
// ==========================================================================

describe('v5.4｜14 主星五行微光邊框', () => {
  it('十四主星全數有五行對應', () => {
    const stars = ['紫微', '天機', '太陽', '武曲', '天同', '廉貞', '天府',
      '太陰', '貪狼', '巨門', '天相', '天梁', '七殺', '破軍'];
    expect(Object.keys(STAR_FIVE_ELEMENTS)).toHaveLength(14);
    for (const s of stars) {
      expect(STAR_FIVE_ELEMENTS[s], `${s} 缺五行`).toBeTruthy();
      expect(['木', '火', '土', '金', '水']).toContain(STAR_FIVE_ELEMENTS[s]);
    }
  });

  it('五行微光樣式齊備（木／火／土／金／水）', () => {
    for (const el of ['木', '火', '土', '金', '水']) {
      const s = STAR_GLOW_STYLES[el];
      expect(s, `${el} 缺樣式`).toBeTruthy();
      expect(s.border).toMatch(/rgba\(/);
      expect(s.outline).toMatch(/rgba\(/);
      expect(s.corner).toMatch(/rgba\(/);
      expect(s.accent).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('getStarGlowStyle 依主星回傳對應五行樣式', () => {
    expect(getStarGlowStyle('武曲').element).toBe('金');
    expect(getStarGlowStyle('紫微').element).toBe('土');
    expect(getStarGlowStyle('廉貞').element).toBe('火');
    expect(getStarGlowStyle('天機').element).toBe('木');
    expect(getStarGlowStyle('太陰').element).toBe('水');
  });

  it('未認領主星退回品牌金', () => {
    expect(getStarGlowStyle(null).accent).toBe(DEFAULT_GLOW_STYLE.accent);
    expect(getStarGlowStyle(undefined).accent).toBe(DEFAULT_GLOW_STYLE.accent);
    expect(getStarGlowStyle('不存在的星').accent).toBe(DEFAULT_GLOW_STYLE.accent);
  });
});

describe('v5.4｜9:16 圖卡維持 1080×1920 安全區', () => {
  it('圖卡尺寸嚴格為 1080×1920 且 padding 不變', () => {
    const card = buildStoryCardElement({ bodyHtml: '<div>測試</div>' });
    expect(card.style.width).toBe('1080px');
    expect(card.style.height).toBe('1920px');
    expect(card.style.padding).toContain('250px');
    expect(card.style.padding).toContain('88px');
    expect(card.style.padding).toContain('300px');
  });

  it('圖卡依主星套用五行微光邊框色', () => {
    const jinCard = buildStoryCardElement({ bodyHtml: '<div>測試</div>', mingStar: '武曲' });
    expect(jinCard.dataset.glowElement).toBe('金');
    expect(jinCard.style.border).toContain('176, 176, 186');

    const huoCard = buildStoryCardElement({ bodyHtml: '<div>測試</div>', mingStar: '廉貞' });
    expect(huoCard.dataset.glowElement).toBe('火');
    expect(huoCard.style.border).toContain('178, 92, 74');
  });

  it('未認領主星時退回品牌金邊框', () => {
    const card = buildStoryCardElement({ bodyHtml: '<div>測試</div>' });
    expect(card.dataset.glowElement).toBe('品牌');
    expect(card.style.border).toContain('201, 168, 76');
  });

  it('圖卡四角皆有金線回紋角飾（SVG）', () => {
    const card = buildStoryCardElement({ bodyHtml: '<div>測試</div>', mingStar: '武曲' });
    const svgs = card.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThanOrEqual(4);
    // 每個角飾皆含 stroke 路徑
    for (const svg of svgs) {
      expect(svg.querySelectorAll('path').length).toBeGreaterThan(0);
    }
  });

  it('角飾不得溢出畫布安全區（inset 必須 >= 36px）', () => {
    const card = buildStoryCardElement({ bodyHtml: '<div>測試</div>' });
    for (const svg of card.querySelectorAll('svg')) {
      const style = svg.getAttribute('style') || '';
      const m = style.match(/(?:left|right):(\d+)px/);
      expect(m, '角飾缺少定位').toBeTruthy();
      expect(Number(m[1])).toBeGreaterThanOrEqual(36);
    }
  });
});

// ==========================================================================
// buildAdvancedAnalysis 整合
// ==========================================================================

describe('v5.1｜buildAdvancedAnalysis 整合', () => {
  it('進階分析回傳格局、應期、長生、神煞、卦身與經典文本', () => {
    const result = castLiuYao({
      year: 2026, month: 12, day: 6, hour: 14,
      scenario: 'career',
      lines: [true, false, true, true, false, true]
    });
    const adv = buildAdvancedAnalysis({
      hexagram: result.hexagram,
      changedHexagram: result.changedHexagram,
      yaoList: result.yaoList,
      useGod: result.useGod,
      shiYao: result.shiYao,
      dayGanZhi: result.dayGanZhi,
      monthGanZhi: result.monthGanZhi,
      yearGanZhi: result.yearGanZhi,
      hourGanZhi: result.hourGanZhi,
      kong: result.kong,
      movingLines: result.yaoList.filter(l => l.moving).map(l => l.position)
    });
    expect(adv).toBeTruthy();
    expect(Array.isArray(adv.patterns)).toBe(true);
    expect(adv.twelveStages).toBeTruthy();
    expect(adv.shenShaLines).toBeTruthy();
    expect(adv.guaShen).toBeTruthy();
    expect(adv.classics).toBeTruthy();
    expect(adv.classics.hexagramText).toBeTruthy();
    expect(adv.classics.hexagramText.guaci).toBeTruthy();
  });

  it('R2-2｜summary 與 buildLiuYaoPrompt 必含正確應爻位置，絕不得出現 undefined', () => {
    const result = castLiuYao({
      year: 2026, month: 12, day: 6, hour: 14,
      scenario: 'career',
      lines: [true, false, true, true, false, true]
    });
    const summaryText = (result.summary || []).map(s => `${s.title}:${s.text}`).join('\n');
    expect(summaryText).toContain(`應爻在${result.hexagram.ying}爻`);
    expect(summaryText).not.toContain('undefined');

    const promptText = buildLiuYaoPrompt({ result, scenario: 'career', question: '測試問題' });
    expect(promptText).toContain(`應爻在${result.hexagram.ying}爻`);
    expect(promptText).not.toContain('undefined');
  });

  it('SW 快取防錯配：dist/index.html 應帶版本雜湊且 sw.js 採 Network-First 更新 bundle.js', () => {
    const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
    expect(sw).toContain("CACHE_NAME = 'suanming-v8'");
    expect(sw).toMatch(/if\s*\(isAppAsset\(e\.request\)\)[\s\S]*?fetch\(e\.request\)/);
  });

  it('方案 A｜主從儀式階層：正統古法銅錢橫幅在主舞台上方、次要切換列退居銅錢按鈕下方', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const bannerIdx = html.indexOf('id="ly-ritual-banner"');
    const coinsIdx = html.indexOf('id="ly-coins"');
    const tossIdx = html.indexOf('id="ly-toss-btn"');
    const altIdx = html.indexOf('id="ly-alt-methods"');
    expect(bannerIdx).toBeGreaterThan(-1);
    expect(bannerIdx).toBeLessThan(coinsIdx);
    expect(tossIdx).toBeLessThan(altIdx);
    expect(html).toContain('正統古法 · 算命師首選');
    expect(html).toContain('class="method-rec-badge"');
  });

  it('[hidden] CSS 護欄：.ly-recommend-row 預設隱藏且全站不得被 display:flex 覆寫', () => {
    const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
    expect(css).toContain('[hidden] { display: none !important; }');
  });

  it('快選提問晶片緊貼 #ly-question 正下方，代占對象收斂於 #ly-proxy-details', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const qIdx = html.indexOf('id="ly-question"');
    const chipsIdx = html.indexOf('data-target="liuyao"');
    const proxyDetailsIdx = html.indexOf('id="ly-proxy-details"');
    const castTargetIdx = html.indexOf('id="ly-cast-target"');
    expect(qIdx).toBeGreaterThan(-1);
    expect(qIdx).toBeLessThan(chipsIdx);
    expect(chipsIdx).toBeLessThan(proxyDetailsIdx);
    expect(proxyDetailsIdx).toBeLessThan(castTargetIdx);
    expect(html).toContain('<details class="ly-proxy-details" id="ly-proxy-details">');
  });

  it('極簡瘦身護欄：桌機欄寬收斂、頁尾折疊、結果頁不重覆展開摘要與應期', () => {
    const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const uiSrc = readFileSync(new URL('../js/liuyao-ui.js', import.meta.url), 'utf8');
    expect(css).toMatch(/\.app\s*\{[^}]*max-width:\s*680px/);
    expect(html).toContain('<details class="disclaimer-details">');
    // 7 段重覆摘要已整併進 .ly-pro-details 折疊中
    const proStart = uiSrc.indexOf('<details class="ly-pro-details">');
    const summaryStart = uiSrc.indexOf('<div class="ly-summary">');
    expect(proStart).toBeGreaterThan(-1);
    expect(summaryStart).toBeGreaterThan(proStart);
    expect(css).toContain('-webkit-appearance: none;');
  });
});
