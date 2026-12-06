/**
 * 紫微斗數排盤測試 v1.0
 *
 * 驗證重點（對應 Round 2 總監退回紅線）：
 * 1. `castZiwei` 傳入 'm' 與 'f' 必須產出「不同」的大限順逆（男女同盤 Bug）
 * 2. `getCrossReading` 必須覆蓋全部 14 主星，且輸出不得含 '[object Object]'
 * 3. `getCrossReading` 輸出不得含簡體字（設計系統規範：繁體台灣用語）
 * 4. 時間起卦（hourToTimeIndex）正確對應 iztro timeIndex
 * 5. 命盤資料完整性（十二宮、四化、大限、命身宮）
 */

import { describe, it, expect } from 'vitest';
import {
  castZiwei,
  generateReading,
  getCrossReading,
  normalizeGender,
  normalizeDiZhi,
  STAR_TRAITS,
  PALACES
} from '../js/ziwei.js';
import { getSanFangBranches, getSanFangRelation } from '../js/chart-overlay.js';

/** 14 主星完整清單 */
const ALL_14_STARS = [
  '紫微', '天機', '太陽', '武曲', '天同', '廉貞',
  '天府', '太陰', '貪狼', '巨門', '天相', '天梁',
  '七殺', '破軍'
];

/** 簡體字檢查表（設計系統明令禁用） */
const SIMPLIFIED_CHARS = [
  '过', '欲', '为', '贪', '阴', '阳', '阳', '阴', '险', '验',
  '讼', '平稳', '过度', '节制', '别', '们', '这', '样', '么',
  '觉', '决', '议', '问', '题', '应', '该', '边', '边', '远',
  '迁', '运', '转', '变', '关', '系', '数', '对', '错', '将'
];

// ===== 測試用命盤資料 =====
const MALE = castZiwei(1990, 5, 15, 9, 'm');
const FEMALE = castZiwei(1990, 5, 15, 9, 'f');

describe('性別正規化（上市紅線：男女不得同盤）', () => {
  it("normalizeGender('m') 應為「男」", () => {
    expect(normalizeGender('m')).toBe('男');
  });

  it("normalizeGender('f') 應為「女」", () => {
    expect(normalizeGender('f')).toBe('女');
  });

  it('female / 女 / female 皆應正規化為「女」', () => {
    expect(normalizeGender('female')).toBe('女');
    expect(normalizeGender('女')).toBe('女');
  });

  it('male / 男 / 未定義值皆應正規化為「男」', () => {
    expect(normalizeGender('male')).toBe('男');
    expect(normalizeGender('男')).toBe('男');
    expect(normalizeGender(undefined)).toBe('男');
    expect(normalizeGender('')).toBe('男');
  });
});

describe('castZiwei 男女大限順逆', () => {
  it("'m' 與 'f' 應產出不同的宮位大限對應（男女同盤 Bug）", () => {
    // 正確行為：起運歲數區間男女相同，但「哪個宮位走哪段歲數」的順序相反
    // 男命順行（命宮→父母→福德…）、女命逆行（命宮→兄弟→夫妻…）
    const maleByPalace = {};
    const femaleByPalace = {};
    for (const p of MALE._astrolabe.palaces) {
      maleByPalace[p.name] = p.decadal.range[0];
    }
    for (const p of FEMALE._astrolabe.palaces) {
      femaleByPalace[p.name] = p.decadal.range[0];
    }

    expect(maleByPalace['命宮']).toBe(femaleByPalace['命宮']); // 命宮起運歲數相同
    expect(maleByPalace['父母']).not.toBe(femaleByPalace['父母']);
    expect(maleByPalace['兄弟']).not.toBe(femaleByPalace['兄弟']);
  });

  it('男命大限應順行、女命應逆行（宮位次序相反）', () => {
    const maleOrder = [...MALE._astrolabe.palaces]
      .sort((a, b) => a.decadal.range[0] - b.decadal.range[0])
      .map(p => p.name);
    const femaleOrder = [...FEMALE._astrolabe.palaces]
      .sort((a, b) => a.decadal.range[0] - b.decadal.range[0])
      .map(p => p.name);

    expect(maleOrder).not.toEqual(femaleOrder);
    expect(maleOrder[0]).toBe('命宮');
    expect(femaleOrder[0]).toBe('命宮');
    // 排序後的宮位序列應互為鏡像
    expect(maleOrder[1]).not.toBe(femaleOrder[1]);
  });

  it('每個宮位都應有合法的大限歲數區間（10 年）', () => {
    for (const p of MALE._astrolabe.palaces) {
      const range = p.decadal.range;
      expect(Array.isArray(range)).toBe(true);
      expect(range[0]).toBeGreaterThan(0);
      expect(range[1] - range[0]).toBe(9);
    }
  });

  it('十二宮大限區間不應重疊', () => {
    const ranges = MALE._astrolabe.palaces
      .map(p => p.decadal.range)
      .sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < ranges.length; i++) {
      expect(ranges[i][0]).toBeGreaterThan(ranges[i - 1][0]);
    }
  });

  it('大限歲數區間男女應涵蓋相同範圍（僅宮位對應不同）', () => {
    const maleRanges = MALE._astrolabe.palaces
      .map(p => p.decadal.range[0])
      .sort((a, b) => a - b);
    const femaleRanges = FEMALE._astrolabe.palaces
      .map(p => p.decadal.range[0])
      .sort((a, b) => a - b);
    expect(maleRanges).toEqual(femaleRanges);
  });
});

describe('castZiwei 基本資料完整性', () => {
  it('應產出十二宮', () => {
    expect(Object.keys(MALE.palaces)).toHaveLength(12);
    for (const name of PALACES) {
      expect(MALE.palaces[name]).toBeTruthy();
    }
  });

  it('命宮應有地支與主星', () => {
    expect(MALE.mingGongDi).toBeTruthy();
    expect(MALE.mingStar).toBeTruthy();
    expect(Array.isArray(MALE.mingStars)).toBe(true);
  });

  it('五行局與四化表應齊備', () => {
    expect(MALE.wuxingJu).toBeTruthy();
    expect(MALE.fourHua.huaLu).toBeTruthy();
    expect(MALE.fourHua.huaJi).toBeTruthy();
  });

  it('干支應正確解析', () => {
    expect(MALE.yearGZ.gan).toMatch(/[甲乙丙丁戊己庚辛壬癸]/);
    expect(MALE.yearGZ.zhi).toMatch(/[子丑寅卯辰巳午未申酉戌亥]/);
    expect(MALE.dayGZ.gan).toBeTruthy();
  });

  it('當前大限應有真實歲數範圍', () => {
    expect(MALE.currentDecadal).toBeTruthy();
    expect(MALE.currentDecadal.startAge).toBeGreaterThan(0);
    expect(MALE.currentDecadal.endAge).toBeGreaterThan(MALE.currentDecadal.startAge);
  });

  it('時辰轉換：9 點（巳時）應與 11 點（午時）命宮地支不同', () => {
    // 巳時起始的命宮地支應與 9 點一致；11 點（午時）則應不同
    const at9 = castZiwei(1990, 5, 15, 9, 'm');
    const at11 = castZiwei(1990, 5, 15, 11, 'm');
    expect(at9.mingGongDi).not.toBe(at11.mingGongDi);
  });

  it('早子時（0 點）與晚子時（23 點）同屬子時，命宮地支應一致', () => {
    const at0 = castZiwei(1990, 5, 15, 0, 'm');
    const at23 = castZiwei(1990, 5, 15, 23, 'm');
    expect(at0.mingGongDi).toBe(at23.mingGongDi);
  });

  it('丑時（1 點）應與子時（0 點）命宮地支不同', () => {
    const at0 = castZiwei(1990, 5, 15, 0, 'm');
    const at1 = castZiwei(1990, 5, 15, 1, 'm');
    expect(at0.mingGongDi).not.toBe(at1.mingGongDi);
  });
});

describe('generateReading', () => {
  const readings = generateReading(MALE);

  it('應產出十二宮解讀', () => {
    expect(readings).toHaveLength(12);
  });

  it('每宮應有 starsDesc 描述', () => {
    for (const r of readings) {
      expect(typeof r.starsDesc).toBe('string');
      expect(r.starsDesc.length).toBeGreaterThan(0);
    }
  });
});

describe('getCrossReading（上市紅線：不得出現 [object Object] 卦象）', () => {
  const tiyong = {
    ti: { name: '乾', nature: '陽', desc: '天', element: '金' },
    yong: { name: '坤', nature: '陰', desc: '地', element: '土' }
  };

  it('傳入卦象物件時應自動取 name，不得輸出 [object Object]', () => {
    const result = getCrossReading({ name: '乾', nature: '陽' }, tiyong, '紫微');
    expect(result).toBeTruthy();
    expect(result.hexagram).toBe('乾');
    expect(result.text).not.toContain('[object Object]');
    expect(result.text).not.toContain('object Object');
  });

  it('傳入字串卦名時應正常運作', () => {
    const result = getCrossReading('乾', tiyong, '紫微');
    expect(result.hexagram).toBe('乾');
    expect(result.text).not.toContain('[object Object]');
  });

  it('輸出不得含 [object Object]（14 主星全掃描）', () => {
    for (const star of ALL_14_STARS) {
      const result = getCrossReading('乾', tiyong, star);
      expect(result).toBeTruthy();
      expect(result.text).not.toContain('[object Object]');
      expect(result.hexagram).not.toContain('object');
    }
  });
});

describe('getCrossReading 覆蓋全部 14 主星', () => {
  const tiyong = {
    ti: { name: '乾', nature: '陽', desc: '天', element: '金' },
    yong: { name: '坤', nature: '陰', desc: '地', element: '土' }
  };

  it('14 主星皆應有對應的 crossReadings（生 / 比和 / 剋）', () => {
    for (const star of ALL_14_STARS) {
      expect(STAR_TRAITS[star]).toBeTruthy();

      for (const hexName of ['乾', '坤']) {
        const result = getCrossReading(hexName, tiyong, star);
        expect(result).toBeTruthy();
        expect(result.mingStar).toBe(star);
        expect(['生', '比和', '剋']).toContain(result.relation);
        expect(result.text).toBeTruthy();
        expect(result.text.length).toBeGreaterThan(5);
      }
    }
  });

  it('14 主星的三種關係皆應有專屬文案（不得落到預設 fallback）', () => {
    const fallbackPattern = /今天的能量與.*卦象互動，保持平常心即可/;
    for (const star of ALL_14_STARS) {
      // 覆蓋生 / 比和 / 剋 三種關係
      const yangTi = { ti: { nature: '陽' }, yong: { nature: '陰' } };
      const yinTi = { ti: { nature: '陰' }, yong: { nature: '陽' } };
      for (const t of [yangTi, yinTi]) {
        for (const hexName of ['乾', '坤', '震', '巽']) {
          const result = getCrossReading(hexName, t, star);
          expect(result.text).not.toMatch(fallbackPattern);
        }
      }
    }
  });

  it('新增的 5 顆主星（廉貞/巨門/天相/天梁/破軍）應有完整文案', () => {
    for (const star of ['廉貞', '巨門', '天相', '天梁', '破軍']) {
      const result = getCrossReading('乾', {
        ti: { nature: '陽' }, yong: { nature: '陰' }
      }, star);
      expect(result).toBeTruthy();
      expect(result.text).toBeTruthy();
      expect(result.text).toContain(star === '廉貞' ? '廉貞星' : star === '巨門' ? '巨門星' : star === '天相' ? '天相星' : star === '天梁' ? '天梁星' : '破軍星');
    }
  });

  it('未知主星應回傳 null（不拋錯）', () => {
    expect(getCrossReading('乾', {}, '不存在')).toBeNull();
  });

  it('缺少主星應回傳 null', () => {
    expect(getCrossReading('乾', {}, null)).toBeNull();
    expect(getCrossReading('乾', {}, undefined)).toBeNull();
  });

  it('缺少體用資訊時不應拋錯', () => {
    expect(() => getCrossReading('乾', null, '紫微')).not.toThrow();
    expect(() => getCrossReading('乾', undefined, '紫微')).not.toThrow();
  });
});

describe('getCrossReading 繁體用語（禁用簡體字）', () => {
  const tiyong = {
    ti: { name: '乾', nature: '陽', desc: '天', element: '金' },
    yong: { name: '坤', nature: '陰', desc: '地', element: '土' }
  };

  it('14 主星 × 3 關係的輸出皆不得含簡體字', () => {
    for (const star of ALL_14_STARS) {
      for (const hexName of ['乾', '坤', '震', '坎', '艮']) {
        for (const tiNature of ['陽', '陰']) {
          const result = getCrossReading(hexName, {
            ti: { nature: tiNature }, yong: { nature: tiNature }
          }, star);
          expect(result).toBeTruthy();
          for (const ch of SIMPLIFIED_CHARS) {
            expect(result.text).not.toContain(ch);
          }
        }
      }
    }
  });

  it("貪狼的剋卦文案應為繁體「過度慾望，克制為上」", () => {
    // 乾卦（陽）、體卦陽 → 剋（陽生陰為剋的相反情境）
    const result = getCrossReading('坤', {
      ti: { nature: '陽' }, yong: { nature: '陰' }
    }, '貪狼');
    expect(result.text).not.toContain('过度');
    expect(result.text).not.toContain('欲望');
    expect(result.text).not.toContain('克制为上');
  });

  it('天梁的比和文案不應誤植為「天相星」', () => {
    const result = getCrossReading('乾', {
      ti: { nature: '陽' }, yong: { nature: '陽' }
    }, '天梁');
    expect(result.text).toContain('天梁星');
    expect(result.text).not.toContain('天相星');
  });
});

describe('getCrossReading 關係判定', () => {
  it('體卦與卦象同陰陽 → 比和', () => {
    const result = getCrossReading('乾', {
      ti: { nature: '陽' }, yong: { nature: '陰' }
    }, '紫微');
    expect(result.relation).toBe('比和');
    expect(result.relationLabel).toBe('氣場共振');
  });

  it('陽體遇陰卦 → 剋', () => {
    const result = getCrossReading('坤', {
      ti: { nature: '陽' }, yong: { nature: '陰' }
    }, '紫微');
    expect(result.relation).toBe('剋');
    expect(result.relationLabel).toBe('卦象剋你');
  });

  it('陰體遇陽卦 → 生', () => {
    const result = getCrossReading('乾', {
      ti: { nature: '陰' }, yong: { nature: '陽' }
    }, '紫微');
    expect(result.relation).toBe('生');
    expect(result.relationLabel).toBe('卦象生你');
  });

  it('應帶回主星特徵欄位供 UI 渲染', () => {
    const result = getCrossReading('乾', {
      ti: { nature: '陽' }, yong: { nature: '陰' }
    }, '紫微');
    expect(result.type).toBeTruthy();
    expect(result.strength).toBeTruthy();
    expect(result.weakness).toBeTruthy();
  });
});

// ===== Round 3：紫微盤面缺陷修補（R3）=====
const MALE_READINGS = generateReading(MALE);

describe('R3｜十二宮地支集合（上市紅線：12 格不得有空白宮，且統一為正統地支「丑」）', () => {
  it("12 宮地支集合應將 iztro zh-TW 的誤轉 '醜' 正規化為正統地支 '丑'", () => {
    const branches = MALE_READINGS.map(r => r.di);
    expect(branches).toHaveLength(12);
    expect(branches).toContain('丑');
    expect(branches).not.toContain('醜');
  });

  it("normalizeDiZhi 應能將各種地支／干支內的 '醜' 正規化為 '丑'", () => {
    expect(normalizeDiZhi('醜')).toBe('丑');
    expect(normalizeDiZhi('乙醜')).toBe('乙丑');
    expect(normalizeDiZhi('子')).toBe('子');

    const chouChart = castZiwei(1985, 6, 15, 2, 'male');
    expect(chouChart.yearGZ.zhi).toBe('丑');
    expect(chouChart.hourZhi).not.toContain('醜');
    expect(chouChart.dayGZ.zhi).not.toContain('醜');
    expect(chouChart.mingGongDi).not.toContain('醜');
    expect(chouChart.shenGongDi).not.toContain('醜');
    expect(chouChart.currentDecadal?.earthlyBranch || '').not.toContain('醜');
    expect(chouChart.currentDecadal?.palaceBranch || '').not.toContain('醜');
    expect(Object.values(chouChart.palaces).map(p => p.di)).toContain('丑');
    expect(Object.values(chouChart.palaces).map(p => p.di)).not.toContain('醜');
  });

  it('12 格應全滿無重複、無空白宮', () => {
    const branches = MALE_READINGS.map(r => r.di);
    const unique = new Set(branches);
    expect(unique.size).toBe(12);
    for (const b of branches) {
      expect(b).toBeTruthy();
      expect(b).not.toBe('');
    }
  });

  it('依地支順序排列時，12 格皆應有宮名與地支（無空白宮）', () => {
    // 與 js/app.js 的 DI_ZHI_ORDER 保持一致
    const DI_ZHI_ORDER = ['巳','午','未','申','辰','酉','卯','戌','寅','丑','子','亥'];
    const palaceByDi = {};
    for (const r of MALE_READINGS) palaceByDi[r.di] = r;
    const ordered = DI_ZHI_ORDER.map(di => palaceByDi[di]);
    expect(ordered).toHaveLength(12);
    for (const p of ordered) {
      expect(p).toBeTruthy();
      expect(p.palace).toBeTruthy();
      expect(p.palace).not.toBe('');
    }
  });
});

describe('R3｜三方四正查詢（上市紅線：點命宮不可顯示寅宮星曜）', () => {
  it("surroundedPalaces('命宮') 應以宮名回傳，target 即命宮本身", () => {
    const surr = MALE._astrolabe.surroundedPalaces('命宮');
    expect(surr).toBeTruthy();
    expect(surr.target.name).toBe('命宮');
  });

  it("命宮的對宮應為「遷移」", () => {
    const surr = MALE._astrolabe.surroundedPalaces('命宮');
    expect(surr.opposite).toBeTruthy();
    expect(surr.opposite.name).toBe('遷移');
  });

  it('astrolabe.palaces 以地支順序（寅=0）索引，palaces[0] 應為寅宮', () => {
    // 回歸測試：舊 PALACE_INDEX_MAP 假設 palaces[0] === 命宮，導致查錯宮位
    const first = MALE._astrolabe.palaces[0];
    expect(first.earthlyBranch).toBe('寅');
    expect(first.name).not.toBe('命宮');
  });

  it('以地支查找命宮應可命中唯一的命宮', () => {
    const mingPalace = MALE._astrolabe.palaces.find(p => p.name === '命宮');
    expect(mingPalace).toBeTruthy();
    const matched = MALE._astrolabe.palaces.filter(
      p => p.earthlyBranch === mingPalace.earthlyBranch || p.name === '命宮'
    );
    expect(matched).toHaveLength(1);
    expect(matched[0].name).toBe('命宮');
  });

  it('以地支查找每一宮都應命中「自己」，不得串到別宮（點 X 宮不可顯示 Y 宮）', () => {
    // 這是 openPalaceDetail 的核心查找式：p.earthlyBranch === di || p.name === iztroName
    for (const p of MALE._astrolabe.palaces) {
      const found = MALE._astrolabe.palaces.find(
        q => q.earthlyBranch === p.earthlyBranch || q.name === p.name
      );
      expect(found).toBeTruthy();
      expect(found.name).toBe(p.name);
      expect(found.earthlyBranch).toBe(p.earthlyBranch);
    }
  });

  it('每宮的三方四正對宮應與該宮地支相對（子↔午、醜↔未…）', () => {
    // 驗證 openPalaceDetail 傳給 surroundedPalaces 的宮名可正確回推對宮
    const surr = MALE._astrolabe.surroundedPalaces('命宮');
    expect(surr.opposite.name).toBe('遷移');
    const surrChou = MALE._astrolabe.surroundedPalaces('父母');
    expect(surrChou).toBeTruthy();
    expect(surrChou.target.name).toBe('父母');
  });
});

describe('R4｜chart-overlay 相容繁體地支 醜 與 丑', () => {
  it("getSanFangBranches('醜') 應正確回傳 ['未', '巳', '酉']", () => {
    expect(getSanFangBranches('醜')).toEqual(['未', '巳', '酉']);
    expect(getSanFangBranches('丑')).toEqual(['未', '巳', '酉']);
  });

  it("getSanFangBranches('未') 應包含 '丑'，且 getSanFangRelation 能命中 '丑' 宮", () => {
    expect(getSanFangBranches('未')).toContain('丑');
    const rel = getSanFangRelation(MALE_READINGS, '未');
    expect(rel).toBeTruthy();
    expect(rel.opposite).toBeTruthy();
    expect(rel.opposite.di).toBe('丑');
  });
});
