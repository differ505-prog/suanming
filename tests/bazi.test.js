/**
 * 八字四柱引擎測試（BZ3 / BZ4 / BZ6 / BZ8）
 * 黃金案例涵蓋：一般案例、立春換年、節氣換月、晚子時、閏日、年末、非法日期、時辰未定
 */
import { describe, it, expect } from 'vitest';
import { castBazi, getTenGod, getTwelveStage } from '../js/bazi.js';
import { analyzeStrength, analyzeFavorable, getElementDistribution } from '../js/bazi-rules.js';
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

  it('五行分佈加總為 100% 左右且五種元素齊全', () => {
    const els = getElementDistribution(chart());
    expect(els.map(e => e.element).sort()).toEqual(['土', '木', '水', '火', '金'].sort());
    const sum = els.reduce((a, e) => a + e.percent, 0);
    expect(Math.abs(sum - 100)).toBeLessThanOrEqual(5);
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
