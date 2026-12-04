/**
 * 周易六爻引擎測試 v1.0
 *
 * 驗證重點：
 * 1. 64 卦皆可由爻象對應到卦名
 * 2. 京房八宮卦序完整性（64 卦不重複）
 * 3. 納甲地支正確（乾為天：子寅辰午申戌）
 * 4. 六親五行生剋判定
 * 5. 六獸依日干起
 * 6. 旬空推算
 * 7. 世應定位（相隔三位）
 * 8. 銅錢起卦規則
 * 9. 完整排盤輸出結構
 */

import { describe, it, expect } from 'vitest';
import {
  castLiuYao,
  castCoin,
  buildHexagramFromLines,
  getChangedHexagram,
  getNaJiaLines,
  getSixRelative,
  getSixBeasts,
  getXunKong,
  getYingPosition,
  parseTrigrams,
  NAJIA_TRIGRAMS,
  EIGHT_PALACES,
  BRANCH_ELEMENT
} from '../js/liuyao.js';

describe('京房八宮卦序', () => {
  it('應有 8 宮', () => {
    expect(EIGHT_PALACES).toHaveLength(8);
  });

  it('每宮應有 8 卦', () => {
    for (const p of EIGHT_PALACES) {
      expect(p.hexagrams).toHaveLength(8);
    }
  });

  it('總卦數應為 64 且不重複', () => {
    const names = EIGHT_PALACES.flatMap(p => p.hexagrams.map(h => h.name));
    expect(names).toHaveLength(64);
    expect(new Set(names).size).toBe(64);
  });

  it('宮卦型態應依序為本宮→一世→…→歸魂', () => {
    const expected = ['本宮', '一世', '二世', '三世', '四世', '五世', '游魂', '歸魂'];
    for (const p of EIGHT_PALACES) {
      expect(p.hexagrams.map(h => h.type)).toEqual(expected);
    }
  });

  it('世爻位置應符合八宮規則', () => {
    const expectedShi = {
      '本宮': 6, '一世': 1, '二世': 2, '三世': 3,
      '四世': 4, '五世': 5, '游魂': 4, '歸魂': 3
    };
    for (const p of EIGHT_PALACES) {
      for (const h of p.hexagrams) {
        expect(h.shi).toBe(expectedShi[h.type]);
      }
    }
  });
});

describe('卦名解析（上下卦）', () => {
  it('純卦應上下同卦', () => {
    const qian = parseTrigrams('乾為天');
    expect(qian.upper).toBe('乾');
    expect(qian.lower).toBe('乾');
  });

  it('三字卦應正確解析上下卦', () => {
    const gou = parseTrigrams('天風姤');
    expect(gou.upper).toBe('乾');
    expect(gou.lower).toBe('巽');
  });

  it('四字卦應正確解析上下卦', () => {
    const wei = parseTrigrams('火水未濟');
    expect(wei.upper).toBe('離');
    expect(wei.lower).toBe('坎');
  });

  it('所有 64 卦都應能解析出上下卦', () => {
    for (const p of EIGHT_PALACES) {
      for (const h of p.hexagrams) {
        const t = parseTrigrams(h.name);
        expect(t.upper).toBeTruthy();
        expect(t.lower).toBeTruthy();
      }
    }
  });
});

describe('爻象對應卦名', () => {
  it('64 種爻象應全部對應到卦名', () => {
    for (let i = 0; i < 64; i++) {
      const bits = i.toString(2).padStart(6, '0');
      const lines = bits.split('').map(b => b === '1');
      const h = buildHexagramFromLines(lines);
      expect(h).toBeTruthy();
      expect(h.name).toBeTruthy();
    }
  });

  it('對應結果應與上下卦一致', () => {
    const TFL = {
      '111': '乾', '110': '兌', '101': '離', '100': '震',
      '011': '巽', '010': '坎', '001': '艮', '000': '坤'
    };
    for (let i = 0; i < 64; i++) {
      const bits = i.toString(2).padStart(6, '0');
      const lines = bits.split('').map(b => b === '1');
      const h = buildHexagramFromLines(lines);
      const t = parseTrigrams(h.name);
      expect(t.lower).toBe(TFL[bits.slice(0, 3)]);
      expect(t.upper).toBe(TFL[bits.slice(3, 6)]);
    }
  });

  it('乾為天應為全陽', () => {
    const h = buildHexagramFromLines([true, true, true, true, true, true]);
    expect(h.name).toBe('乾為天');
  });

  it('坤為地應為全陰', () => {
    const h = buildHexagramFromLines([false, false, false, false, false, false]);
    expect(h.name).toBe('坤為地');
  });
});

describe('京房納甲', () => {
  it('乾為天應納甲子甲寅甲辰壬午壬申壬戌', () => {
    const lines = getNaJiaLines('乾為天', '金');
    expect(lines.map(l => l.stem + l.branch)).toEqual(
      ['甲子', '甲寅', '甲辰', '壬午', '壬申', '壬戌']
    );
  });

  it('坎為水應納戊寅戊辰戊午戊申戊戌戊子', () => {
    const lines = getNaJiaLines('坎為水', '水');
    expect(lines.map(l => l.stem + l.branch)).toEqual(
      ['戊寅', '戊辰', '戊午', '戊申', '戊戌', '戊子']
    );
  });

  it('坤為地應納乙未乙巳乙卯癸丑癸亥癸酉', () => {
    const lines = getNaJiaLines('坤為地', '土');
    expect(lines.map(l => l.stem + l.branch)).toEqual(
      ['乙未', '乙巳', '乙卯', '癸丑', '癸亥', '癸酉']
    );
  });

  it('兌為澤應納丁巳丁卯丁丑丁亥丁酉丁未', () => {
    const lines = getNaJiaLines('兌為澤', '金');
    expect(lines.map(l => l.stem + l.branch)).toEqual(
      ['丁巳', '丁卯', '丁丑', '丁亥', '丁酉', '丁未']
    );
  });

  it('八卦納甲表應完整', () => {
    expect(Object.keys(NAJIA_TRIGRAMS)).toHaveLength(8);
    for (const [name, data] of Object.entries(NAJIA_TRIGRAMS)) {
      expect(data.inner).toHaveLength(3);
      expect(data.outer).toHaveLength(3);
      expect(data.element).toBeTruthy();
    }
  });

  it('地支五行對照應完整', () => {
    const branches = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
    for (const b of branches) {
      expect(BRANCH_ELEMENT[b]).toBeTruthy();
    }
  });
});

describe('六親判定', () => {
  it('同我者為兄弟', () => {
    expect(getSixRelative('金', '申')).toBe('兄弟');
  });

  it('生我者為父母', () => {
    expect(getSixRelative('金', '辰')).toBe('父母');   // 辰土生金
  });

  it('我生者為子孫', () => {
    expect(getSixRelative('金', '亥')).toBe('子孫');   // 金生水
  });

  it('剋我者為官鬼', () => {
    expect(getSixRelative('金', '午')).toBe('官鬼');   // 火剋金
  });

  it('我剋者為妻財', () => {
    expect(getSixRelative('金', '卯')).toBe('妻財');   // 金剋木
  });

  it('五種六親應可被完整產生', () => {
    const found = new Set();
    for (const palaceEl of ['木', '火', '土', '金', '水']) {
      for (const branch of ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥']) {
        found.add(getSixRelative(palaceEl, branch));
      }
    }
    expect(found.size).toBe(5);
    for (const r of ['兄弟', '父母', '子孫', '官鬼', '妻財']) {
      expect(found.has(r)).toBe(true);
    }
  });
});

describe('六獸', () => {
  it('甲乙日 起青龍於初爻', () => {
    expect(getSixBeasts('甲')[0]).toBe('青龍');
    expect(getSixBeasts('乙')[0]).toBe('青龍');
  });

  it('丙丁日 起朱雀', () => {
    expect(getSixBeasts('丙')[0]).toBe('朱雀');
    expect(getSixBeasts('丁')[0]).toBe('朱雀');
  });

  it('戊日起勾陳、己日起螣蛇', () => {
    expect(getSixBeasts('戊')[0]).toBe('勾陳');
    expect(getSixBeasts('己')[0]).toBe('螣蛇');
  });

  it('庚辛日起白虎、壬癸日起玄武', () => {
    expect(getSixBeasts('庚')[0]).toBe('白虎');
    expect(getSixBeasts('辛')[0]).toBe('白虎');
    expect(getSixBeasts('壬')[0]).toBe('玄武');
    expect(getSixBeasts('癸')[0]).toBe('玄武');
  });

  it('應為 6 爻且六獸不重複', () => {
    const beasts = getSixBeasts('甲');
    expect(beasts).toHaveLength(6);
    expect(new Set(beasts).size).toBe(6);
  });
});

describe('旬空（空亡）', () => {
  it('甲子旬空戌亥', () => {
    expect(getXunKong('甲子')).toEqual(['戌', '亥']);
  });

  it('甲戌旬空申酉', () => {
    expect(getXunKong('甲戌')).toEqual(['申', '酉']);
  });

  it('甲申旬空午未', () => {
    expect(getXunKong('甲申')).toEqual(['午', '未']);
  });

  it('甲午旬空辰巳', () => {
    expect(getXunKong('甲午')).toEqual(['辰', '巳']);
  });

  it('甲辰旬空寅卯', () => {
    expect(getXunKong('甲辰')).toEqual(['寅', '卯']);
  });

  it('甲辰旬與乙巳、癸卯同旬', () => {
    expect(getXunKong('乙巳')).toEqual(['寅', '卯']);
    expect(getXunKong('丙午')).toEqual(['寅', '卯']);
  });

  it('甲寅旬空子丑', () => {
    expect(getXunKong('甲寅')).toEqual(['子', '丑']);
  });

  it('同一旬內的日子應有相同旬空', () => {
    expect(getXunKong('甲辰')).toEqual(getXunKong('乙巳'));
    expect(getXunKong('甲子')).toEqual(getXunKong('癸酉'));
  });

  it('非法干支應回傳空陣列', () => {
    expect(getXunKong('XX')).toEqual([]);
  });
});

describe('世應定位', () => {
  it('世應應相隔三位', () => {
    for (let shi = 1; shi <= 6; shi++) {
      const ying = getYingPosition(shi);
      expect(Math.abs(ying - shi)).toBe(3);
    }
  });

  it('世爻 1 對應應爻 4', () => {
    expect(getYingPosition(1)).toBe(4);
  });

  it('世爻 6 對應應爻 3', () => {
    expect(getYingPosition(6)).toBe(3);
  });
});

describe('銅錢起卦', () => {
  it('三枚同背為老陽（9）', () => {
    const r = castCoin([2, 2, 2]);
    expect(r.sum).toBe(6);
    expect(r.value).toBe(9);
    expect(r.yang).toBe(true);
  });

  it('兩背一字為少陽（7）', () => {
    const r = castCoin([2, 2, 1]);
    expect(r.value).toBe(7);
    expect(r.yang).toBe(true);
  });

  it('一背兩字為少陰（8，靜爻）', () => {
    const r = castCoin([2, 1, 1]);
    expect(r.value).toBe(8);
    expect(r.yang).toBe(false);
  });

  it('三字為老陰（6，動爻）', () => {
    const r = castCoin([1, 1, 1]);
    expect(r.sum).toBe(3);
    expect(r.value).toBe(6);
    expect(r.yang).toBe(false);
  });

  it('老陽（9）與老陰（6）為動爻，少陽（7）與少陰（8）為靜爻', () => {
    expect(castCoin([2, 2, 2]).value).toBe(9);
    expect(castCoin([1, 1, 1]).value).toBe(6);
    const res = castLiuYao({
      year: 2026,
      month: 5,
      day: 1,
      hour: 10,
      scenario: 'career',
      lines: [false, false, true, true, false, true],
      coinsPerLine: [
        { coins: [2, 1, 1], sum: 4, value: 8 }, // 初爻：少陰（不應動）
        { coins: [1, 1, 1], sum: 3, value: 6 }, // 二爻：老陰（應動）
        { coins: [2, 2, 1], sum: 5, value: 7 }, // 三爻：少陽（不應動）
        { coins: [2, 2, 2], sum: 6, value: 9 }, // 四爻：老陽（應動）
        { coins: [2, 1, 1], sum: 4, value: 8 }, // 五爻：少陰（不應動）
        { coins: [2, 2, 1], sum: 5, value: 7 }  // 上爻：少陽（不應動）
      ]
    });
    expect(res.movingLines).toEqual([2, 4]);
    expect(res.yaoList[0].moving).toBe(false);
    expect(res.yaoList[1].moving).toBe(true);
    expect(res.yaoList[3].moving).toBe(true);
  });
});

describe('變卦', () => {
  it('應僅反轉指定爻', () => {
    const changed = getChangedHexagram('乾為天', [1]);
    expect(changed.name).toBe('天風姤');
  });

  it('無動爻時不應有變卦', () => {
    const changed = getChangedHexagram('乾為天', []);
    expect(changed).toBeNull();
  });

  it('坤初爻動應變為地雷復', () => {
    const changed = getChangedHexagram('坤為地', [1]);
    expect(changed.name).toBe('地雷復');
  });

  it('多爻同動應產生合法變卦', () => {
    const changed = getChangedHexagram('乾為天', [1, 3, 5]);
    expect(changed).toBeTruthy();
    expect(changed.name).toBeTruthy();
  });
});

describe('完整排盤', () => {
  const result = castLiuYao({
    year: 2026, month: 12, day: 5, hour: 14,
    scenario: 'career',
    lines: [true, false, true, false, true, false]
  });

  it('應回傳完整排盤結果', () => {
    expect(result).toBeTruthy();
    expect(result.engine).toBe('liuyao');
    expect(result.hexagram.name).toBeTruthy();
    expect(result.hexagram.palace).toBeTruthy();
    expect(result.hexagram.element).toBeTruthy();
    expect(result.hexagram.type).toBeTruthy();
  });

  it('應回傳 6 爻資訊', () => {
    expect(result.yaoList).toHaveLength(6);
    for (const yao of result.yaoList) {
      expect(yao.stem).toBeTruthy();
      expect(yao.branch).toBeTruthy();
      expect(yao.element).toBeTruthy();
      expect(yao.relative).toBeTruthy();
      expect(yao.beast).toBeTruthy();
      expect(yao.position).toBeGreaterThanOrEqual(1);
      expect(yao.position).toBeLessThanOrEqual(6);
    }
  });

  it('應恰好一個世爻與一個應爻', () => {
    expect(result.yaoList.filter(l => l.isShi)).toHaveLength(1);
    expect(result.yaoList.filter(l => l.isYing)).toHaveLength(1);
  });

  it('世應應相隔三位', () => {
    expect(Math.abs(result.hexagram.ying - result.hexagram.shi)).toBe(3);
  });

  it('應回傳干支與旬空', () => {
    expect(result.dayGanZhi).toHaveLength(2);
    expect(result.monthGanZhi).toHaveLength(2);
    expect(result.hourGanZhi).toHaveLength(2);
    expect(result.kong).toHaveLength(2);
  });

  it('應回傳白話摘要（多段且有標題與內文）', () => {
    expect(result.summary.length).toBeGreaterThanOrEqual(4);
    for (const s of result.summary) {
      expect(s.title).toBeTruthy();
      expect(s.text).toBeTruthy();
      expect(s.text.length).toBeGreaterThan(10);
    }
  });

  it('摘要應含行動建議且給出具體內容', () => {
    const advice = result.summary.find(s => s.title === '行動建議');
    expect(advice).toBeTruthy();
    expect(advice.text.length).toBeGreaterThan(20);
  });

  it('應回傳農曆與老黃曆宜忌', () => {
    expect(result.lunar.lunarFullText).toBeTruthy();
    expect(Array.isArray(result.lunar.yi)).toBe(true);
    expect(Array.isArray(result.lunar.ji)).toBe(true);
  });

  it('不同場景應取不同用神', () => {
    const career = castLiuYao({ year: 2026, month: 12, day: 5, hour: 14, scenario: 'career', lines: [true, false, true, false, true, false] });
    const health = castLiuYao({ year: 2026, month: 12, day: 5, hour: 14, scenario: 'health', lines: [true, false, true, false, true, false] });
    expect(career.scenarioConfig.relative).toBe('官鬼');
    expect(health.scenarioConfig.relative).toBe('子孫');
  });

  it('自動搖卦應產生合法的 6 爻結果', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 5, hour: 14 });
    expect(r.yaoList).toHaveLength(6);
    expect(r.coinRecords).toHaveLength(6);
    for (const rec of r.coinRecords) {
      expect(rec.coins).toHaveLength(3);
      expect([9, 7, 8, 6]).toContain(rec.value);
    }
  });

  it('全靜卦不應有變卦', () => {
    const r = castLiuYao({
      year: 2026, month: 12, day: 5, hour: 14,
      lines: [true, true, true, true, true, true],
      coinsPerLine: Array.from({ length: 6 }, () => ({ coins: [2, 2, 1], sum: 5, value: 7 }))
    });
    expect(r.movingLines).toHaveLength(0);
    expect(r.changedHexagram).toBeNull();
  });
});
