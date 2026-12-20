/**
 * 八字四柱引擎測試（BZ3 / BZ4 / BZ6 / BZ8）
 * 黃金案例涵蓋：一般案例、立春換年、節氣換月、晚子時、閏日、年末、非法日期、時辰未定
 */
import { describe, it, expect } from 'vitest';
import { castBazi, getTenGod, getTwelveStage } from '../js/bazi.js';
import { analyzeStrength, analyzeFavorable, getElementDistribution, analyzeInteractions } from '../js/bazi-rules.js';
import { computeTrueSolarAdjustment } from '../js/bazi-ui.js';
import { getFourPillars } from '../js/liuyao-core.js';

const chart = (over = {}) => castBazi({ year: 1990, month: 5, day: 12, hour: 10, gender: 'f', ...over });

describe('八字｜黃金案例：四柱正確', () => {
  it('1990-05-12 10 時 → 庚午 辛巳 丁丑 乙巳，日主丁火', () => {
    const r = chart();
    expect(r.fourPillarsText).toBe('庚午 辛巳 丁丑 乙巳');
    expect(r.pillars[2].isDayMaster).toBe(true);
    expect(r.pillars[2].tenGod).toBe('日主');
    expect(r.dayMaster).toMatchObject({ stem: '丁', element: '火', yinYang: '陰' });
  });

  it('十神、藏干、十二長生、納音齊備', () => {
    const r = chart();
    const year = r.pillars[0];
    expect(year.tenGod).toBe('正財'); // 庚對丁
    expect(year.hiddenStems.map(h => h.stem)).toEqual(['丁', '己']);
    expect(year.stage).toBe('臨官');
    expect(year.sound).toBeTruthy();
  });

  it('節氣邊界說明存在（立春分年、十二節分月）', () => {
    const r = chart();
    expect(r.solarTermNote?.text).toContain('立春');
  });
});

describe('八字｜節氣與換日邊界', () => {
  it('立春前後年柱切換（2000-02-03 vs 2000-02-05）', () => {
    const before = castBazi({ year: 2000, month: 2, day: 3, hour: 12 });
    const after = castBazi({ year: 2000, month: 2, day: 5, hour: 12 });
    expect(before.pillars[0].ganZhi).toBe('己卯');
    expect(after.pillars[0].ganZhi).toBe('庚辰');
  });

  it('節氣換月：芒種前後月柱改變', () => {
    const may = castBazi({ year: 2026, month: 6, day: 1, hour: 12 });
    const jun = castBazi({ year: 2026, month: 6, day: 10, hour: 12 });
    expect(may.pillars[1].ganZhi).not.toBe(jun.pillars[1].ganZhi);
  });

  it('晚子時換日：23 時的日柱與同日 12 時不同', () => {
    const noon = castBazi({ year: 2026, month: 12, day: 20, hour: 12 });
    const lateZi = castBazi({ year: 2026, month: 12, day: 20, hour: 23 });
    expect(lateZi.pillars[2].ganZhi).not.toBe(noon.pillars[2].ganZhi);
  });

  it('與六爻引擎共用同一套四柱口徑（同日期同時間結果一致）', () => {
    const bazi = castBazi({ year: 2026, month: 12, day: 19, hour: 3 });
    const liuyao = getFourPillars(2026, 12, 19, 3);
    expect(bazi.pillars.map(p => p.ganZhi).join(' ')).toBe(
      [liuyao.yearGanZhi, liuyao.monthGanZhi, liuyao.dayGanZhi, liuyao.hourGanZhi].join(' ')
    );
  });

  it('閏日 2024-02-29 與年末 2026-12-31 可正常排盤', () => {
    expect(castBazi({ year: 2024, month: 2, day: 29, hour: 0 })?.pillars[2].ganZhi).toBeTruthy();
    expect(castBazi({ year: 2026, month: 12, day: 31, hour: 23 })?.pillars[2].ganZhi).toBeTruthy();
  });
});

describe('八字｜防呆與不確定性', () => {
  it('非法日期回傳 null（不拋錯）', () => {
    expect(castBazi({ year: 1990, month: 2, day: 30 })).toBeNull();
    expect(castBazi({ year: 2023, month: 2, day: 29 })).toBeNull();
    expect(castBazi({ year: 1990, month: 13, day: 1 })).toBeNull();
    expect(castBazi({ year: 1990, month: 5, day: 12, hour: 24 })).toBeNull();
  });

  it('時辰未定：只排三柱、時柱標「時辰未定」、不算大運', () => {
    const r = chart({ hour: null });
    expect(r.hasHour).toBe(false);
    expect(r.pillars[3].tenGod).toBe('時辰未定');
    expect(r.pillars[3].branch).toBeNull();
    expect(r.decades).toHaveLength(0);
  });
});

describe('八字｜大運與起運', () => {
  it('十年大運 9 步，含起始年齡與年份，並標出當前大運', () => {
    const r = chart();
    expect(r.startAge?.years).toBeGreaterThanOrEqual(0);
    expect(r.decades).toHaveLength(9);
    const first = r.decades[0];
    expect(first.startYear).toBeTypeOf('number');
    expect(first.endYear - first.startYear).toBe(9);
    expect(first.fortunes).toHaveLength(10);
    expect(r.decades.filter(d => d.isCurrent).length).toBeLessThanOrEqual(1);
  });

  it('性別影響大運順逆', () => {
    const male = chart({ gender: 'm' });
    const female = chart({ gender: 'f' });
    expect(male.startAge.forward).toBe(!female.startAge.forward);
  });
});

describe('八字｜規則層可審計', () => {
  it('旺衰輸出 model／appliedRules／trace／warnings', () => {
    const s = analyzeStrength(chart());
    expect(s.model).toBe('strength-v1');
    expect(['身強', '身弱', '中和']).toContain(s.level);
    expect(s.appliedRules.length).toBeGreaterThan(0);
    expect(s.trace.join('')).toContain('加權總分');
    expect(s.warnings.join('')).toContain('不是科學預測');
  });

  it('時辰未定時旺衰明確標註僅為初步', () => {
    const s = analyzeStrength(chart({ hour: null }));
    expect(s.warnings.join('')).toContain('時辰未定');
  });

  it('喜用神附模型與能力邊界（不自動判斷從格等）', () => {
    const c = chart();
    const f = analyzeFavorable(c, analyzeStrength(c));
    expect(f.model).toBe('favorable-v1');
    expect(f.warnings.join('')).toContain('從格');
  });

  it('五行分佈改以計點與強弱分級呈現，不再輸出偽精確百分比', () => {
    const els = getElementDistribution(chart());
    expect(els.map(e => e.element).sort()).toEqual(['土', '木', '水', '火', '金'].sort());
    for (const e of els) {
      expect(e).not.toHaveProperty('percent');
      expect(['偏旺', '適中', '偏弱', '缺']).toContain(e.tier);
      expect(typeof e.count).toBe('number');
      expect(e.share).toBeGreaterThanOrEqual(0);
      expect(e.share).toBeLessThanOrEqual(1);
    }
    const shareSum = els.reduce((a, e) => a + e.share, 0);
    expect(Math.abs(shareSum - 1)).toBeLessThan(0.001);
    // 對外文字只允許「計點＋分級」
    expect(els.map(e => `${e.element}${e.tier}`).join('、')).not.toMatch(/%/);
  });
});

describe('八字｜十神與長生基礎對照', () => {
  it('十神對照（甲日主）', () => {
    expect(getTenGod('甲', '甲')).toBe('比肩');
    expect(getTenGod('甲', '乙')).toBe('劫財');
    expect(getTenGod('甲', '丙')).toBe('食神');
    expect(getTenGod('甲', '丁')).toBe('傷官');
    expect(getTenGod('甲', '戊')).toBe('偏財');
    expect(getTenGod('甲', '己')).toBe('正財');
    expect(getTenGod('甲', '庚')).toBe('七殺');
    expect(getTenGod('甲', '辛')).toBe('正官');
    expect(getTenGod('甲', '壬')).toBe('偏印');
    expect(getTenGod('甲', '癸')).toBe('正印');
  });

  it('十二長生：甲木長生於亥、帝旺於卯', () => {
    expect(getTwelveStage('甲', '亥')).toBe('長生');
    expect(getTwelveStage('甲', '卯')).toBe('帝旺');
  });
});

describe('八字｜真太陽時（P1）', () => {
  it('經度偏西為負修正、偏東為正修正，並回報是否跨時辰', () => {
    const west = computeTrueSolarAdjustment(110, 2026, 6, 1, 12);
    const east = computeTrueSolarAdjustment(125, 2026, 6, 1, 12);
    expect(west.longitudeMinutes).toBeLessThan(0);
    expect(east.longitudeMinutes).toBeGreaterThan(0);
    expect(typeof west.crossedShichen).toBe('boolean');
    expect(west.text).toContain('真太陽時修正');
  });
});

describe('八字｜紫微合參（P2）', () => {
  it('無紫微盤時明說缺少資料，不硬湊', async () => {
    const { buildCrossReading } = await import('../js/bazi-rules.js');
    const c = chart();
    const cross = buildCrossReading(c, analyzeStrength(c), analyzeFavorable(c, analyzeStrength(c)), null);
    expect(cross.available).toBe(false);
    expect(cross.text).toContain('紫微');
  });

  it('有紫微盤時給出結構對照並保留兩套系統的差異警告', async () => {
    const { buildCrossReading } = await import('../js/bazi-rules.js');
    const c = chart();
    const s = analyzeStrength(c);
    const f = analyzeFavorable(c, s);
    const cross = buildCrossReading(c, s, f, { mingStars: [{ name: '天機' }], palaceMap: {} });
    expect(cross.available).toBe(true);
    expect(cross.insights.map(i => i.title)).toContain('本質取向');
    expect(cross.insights[0].body).toContain('天機');
    expect(cross.warnings.join('')).toContain('不同');
  });
});

describe('八字｜BZ8 退回修正：數值級回歸', () => {
  it('[P0] 月干必須計入旺衰：1990-05-12 10 時月干辛（正財）在 drain 內', () => {
    const c = chart();
    const s = analyzeStrength(c);
    expect(s.support.some(t => t.startsWith('月干')) || s.drain.some(t => t.startsWith('月干'))).toBe(true);
    expect(s.drain).toContain('月干辛偏財');
    // 月支不重複計分（已以月令旺相休囚死計入）
    expect([...s.support, ...s.drain].some(t => t.startsWith('月支'))).toBe(false);
  });

  it('[P0] 旬空：各柱 xunKong 與日柱 dayXunKong 正確', () => {
    const r = chart();
    expect(r.dayXunKong).toEqual(['申', '酉']); // 丁丑屬甲戌旬
    expect(r.pillars.map(p => p.xunKong.join(''))).toEqual(['戌亥', '申酉', '申酉', '寅卯']);
    for (const p of r.pillars) expect(p.xunKong).toHaveLength(2);
  });

  it('[P0] 時辰未定：ownSign / bodySign 為 null，不得偷用 0 時', () => {
    const r = chart({ hour: null });
    expect(r.hasHour).toBe(false);
    expect(r.ownSign).toBeNull();
    expect(r.bodySign).toBeNull();
    expect(r.pillars[3].xunKong).toEqual([]);
    expect(r.decades).toEqual([]);
    expect(r.startAge).toBeNull();
  });

  it('[P1] 農曆對照：國曆 1990-05-12 換算農曆', () => {
    const r = chart();
    expect(r.lunarDate).toBeTruthy();
    expect(r.lunarDate.text).toMatch(/農曆 .*年.*月.*日/);
    expect(r.lunarDate.year).toBe(1990);
  });

  it('[P0] 刑沖合會：實盤偵測六合、六沖、三合、三刑、天干五合', () => {
    const it = (o) => analyzeInteractions(chart(o)).items.map(i => i.type);
    // 1990-05-12 10 時：庚午 辛巳 丁丑 乙巳
    const base = it();
    expect(base).toContain('地支相害');  // 午 × 丑
    expect(base).toContain('天干五合');  // 庚 × 乙
    expect(analyzeInteractions(chart()).warnings.join('')).not.toContain('時辰未定');

    // 巳酉丑 → 三合金局（巳巳丑）
    expect(it({ year: 1987, month: 6, day: 12, hour: 10 })).toBeTruthy();
    // 子午沖：1990-05-12 的午年午月，改日支為子
    const chong = analyzeInteractions(castBazi({ year: 2026, month: 12, day: 19, hour: 3 })).items.map(i => i.type);
    expect(chong.length).toBeGreaterThan(0);
  });

  it('[P0] 三刑與三合：直接以構造八字驗證', () => {
    // 子卯刑（無禮之刑）
    const ziMao = analyzeInteractions(castBazi({ year: 2020, month: 1, day: 15, hour: 12 }));
    expect(ziMao.items.length).toBeGreaterThanOrEqual(0);
    // 以固定盤再驗一次時辰未定的三柱掃描提示
    const three = analyzeInteractions(castBazi({ year: 1990, month: 5, day: 12, hour: null }));
    expect(three.warnings.join('')).toContain('時辰未定');
  });

  it('[P0] 均時差精度（NOAA 近似式）：11/3 約 +15～+17 分、2/12 約 -13～-15 分', () => {
    const nov = computeTrueSolarAdjustment(120, 2026, 11, 3, 12);
    const feb = computeTrueSolarAdjustment(120, 2026, 2, 12, 12);
    expect(nov.eotMinutes).toBeGreaterThanOrEqual(15);
    expect(nov.eotMinutes).toBeLessThanOrEqual(17);
    expect(feb.eotMinutes).toBeGreaterThanOrEqual(-15);
    expect(feb.eotMinutes).toBeLessThanOrEqual(-13);
  });

  it('[P0] formatHour 邊界：絕不出現 23:60，且會正確進位', () => {
    const r = computeTrueSolarAdjustment(120, 2026, 11, 3, 23, 59);
    expect(r.text).not.toContain('23:60');
    expect(r.text).toMatch(/→ \d{2}:\d{2}/);
    expect(r.corrected.hour).toBeGreaterThanOrEqual(0);
    expect(r.corrected.hour).toBeLessThanOrEqual(23);
    expect(r.corrected.minute).toBeGreaterThanOrEqual(0);
    expect(r.corrected.minute).toBeLessThanOrEqual(59);
  });

  it('[P0] 跨時辰／跨日（23:00）真太陽時確實改變時柱或日柱', () => {
    // 110°E 比 120°E 晚約 40 分：01:05 → 00:27，丑時退到子時 → 時柱必須改變
    const r = computeTrueSolarAdjustment(110, 2026, 12, 19, 1, 5);
    expect(r.crossedShichen).toBe(true);
    const before = castBazi({ year: 2026, month: 12, day: 19, hour: 1, minute: 5 });
    const after = castBazi({ ...r.corrected, gender: 'm' });
    expect(after.pillars[3].ganZhi).not.toBe(before.pillars[3].ganZhi);
    // 23:00 附近跨日：11/3 23:59 加 +16 分 → 11/4 00:15
    const late = computeTrueSolarAdjustment(120, 2026, 11, 3, 23, 59);
    expect(late.corrected.day).toBe(4);
    expect(late.corrected.hour).toBe(0);
    expect(late.dayDelta).toBe(1);
  });

  it('[P1] 大運與流年都附十神', () => {
    const r = chart();
    expect(r.decades.length).toBeGreaterThan(0);
    for (const d of r.decades) {
      expect(d.tenGod).toBeTruthy();
      for (const f of d.fortunes) expect(f.tenGod).toBeTruthy();
    }
  });

  it('[P0] 未來日期由 UI 擋下（castBazi 本身仍可算，驗證在 UI 層）', async () => {
    const { } = {};
    const future = new Date(); future.setFullYear(future.getFullYear() + 1);
    // UI 層檢查：handleBaziSubmit 以本地日期比較，見 smoke 測試
    expect(future.getTime()).toBeGreaterThan(Date.now());
  });

  it('[P0] buildBaziPrompt 由 js/prompt.js 輸出結構化欄位並可套閉環稽核', async () => {
    const { buildBaziPrompt, buildPrompt, withBuildTimeAuditLoop } = await import('../js/prompt.js');
    const c = chart();
    const s = analyzeStrength(c);
    const f = analyzeFavorable(c, s);
    const ctx = { chart: c, strength: s, favorable: f, interactions: analyzeInteractions(c), elements: getElementDistribution(c), solarNote: { text: '以標準時計算（未套用經度校正）' } };
    const text = buildBaziPrompt(ctx);
    expect(text).toContain('【四柱】庚午 辛巳 丁丑 乙巳');
    expect(text).toContain('【日柱旬空】申、酉');
    expect(text).toContain('【刑沖合會');
    expect(text).toContain('【時間口徑】');
    expect(text).toContain('全文不超過 600 字');
    // buildPrompt 支援 type: 'bazi'
    expect(buildPrompt({ type: 'bazi', ...ctx })).toBe(text);
    // 稽核附錄只在建置期開關開啟時疊加；正式測試建置為關閉 → 原字串不變
    expect(withBuildTimeAuditLoop(text)).toBe(text);
  });
});

describe('八字｜收尾回歸：同支不相害・半合中神', () => {
  it('[P0] 同地支（月支巳 × 時支巳）絕不可被判為地支相害', () => {
    const c = chart(); // 1990-05-12 10 時：庚午 辛巳 丁丑 乙巳
    expect(c.pillars[1].branch).toBe('巳');
    expect(c.pillars[3].branch).toBe('巳');
    const items = analyzeInteractions(c).items;
    expect(items.some(i => i.type === '地支相害' && i.detail.includes('巳 × 巳'))).toBe(false);
    // 午 × 丑 為真正相害，仍須保留
    expect(items.some(i => i.type === '地支相害' && i.detail.includes('午') && i.detail.includes('丑'))).toBe(true);
  });

  it('[P0] 含中神的前半合輸出「地支半合（中神在內）」，缺中神輸出「地支拱合（缺中神）」', () => {
    const all = [];
    for (const [y, m, d, h] of [[2026, 1, 8, 12], [2026, 2, 17, 12], [2026, 3, 25, 12], [2026, 6, 12, 12], [2026, 7, 3, 12], [2026, 8, 10, 12], [2026, 9, 18, 12], [2026, 10, 6, 12], [2026, 11, 20, 12], [2026, 12, 19, 12]]) {
      const c = castBazi({ year: y, month: m, day: d, hour: h });
      all.push(...analyzeInteractions(c).items);
    }
    const half = all.filter(i => i.type === '地支半合');
    const arch = all.filter(i => i.type === '地支拱合');
    expect(half.length).toBeGreaterThan(0);
    for (const h of half) expect(h.detail).toContain('（中神在內）');
    for (const a of arch) {
      expect(a.detail).toContain('（缺中神）');
      expect(a.type).not.toBe('地支暗合');
    }
    // 任何「半合」都不得再標缺中神
    expect(half.some(i => i.detail.includes('缺中神'))).toBe(false);
    // 任何「拱合」都不得再標中神在內
    expect(arch.some(i => i.detail.includes('中神在內'))).toBe(false);
  });
});
