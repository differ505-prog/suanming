/**
 * 梅花易數引擎測試 v1.0
 *
 * 驗證重點：
 * 1. 64 卦表完整性（無重複、無缺漏、卦碼與上下卦一致）
 * 2. 八卦陰陽畫法正確
 * 3. 真互卦 / 真變卦算法
 * 4. 體用五行生剋 5 級判定
 * 5. 時間起卦公式
 * 6. 農曆轉換與繁簡字轉換
 */

import { describe, it, expect } from 'vitest';
import {
  divinate,
  getHexagramByBits,
  getHexagram,
  getHuGua,
  getBianGua,
  getTiYong,
  getAuspicious,
  getAllHexagrams,
  getLunarInfo,
  castByTime,
  buildSequence,
  TRIGRAMS,
  HEXAGRAMS,
  relationOf
} from '../js/meihua.js';
import { toTraditional, toTraditionalList } from '../js/zh-hant.js';
import { getLineText } from '../js/line-texts.js';

describe('64 卦表完整性', () => {
  it('應有恰好 64 卦', () => {
    expect(HEXAGRAMS).toHaveLength(64);
  });

  it('卦碼不得重複', () => {
    const bits = HEXAGRAMS.map(h => h.bits);
    expect(new Set(bits).size).toBe(64);
  });

  it('應涵蓋全部 2^6 種卦碼組合', () => {
    const all = new Set();
    for (let i = 0; i < 64; i++) {
      all.add(i.toString(2).padStart(6, '0'));
    }
    for (const h of HEXAGRAMS) {
      expect(all.has(h.bits)).toBe(true);
    }
  });

  it('卦碼不得有非法字元', () => {
    for (const h of HEXAGRAMS) {
      expect(h.bits).toMatch(/^[01]{6}$/);
    }
  });

  it('每卦的 upper/lower 必須與 bits 一致', () => {
    for (const h of HEXAGRAMS) {
      const lowerTrigram = TRIGRAMS[h.lower];
      const upperTrigram = TRIGRAMS[h.upper];
      expect(lowerTrigram.binary + upperTrigram.binary).toBe(h.bits);
    }
  });

  it('每個 (upper, lower) 組合不得重複', () => {
    const combos = HEXAGRAMS.map(h => `${h.upper}-${h.lower}`);
    expect(new Set(combos).size).toBe(64);
  });

  it('卦 id 應為 1-64 連續', () => {
    expect(HEXAGRAMS.map(h => h.id)).toEqual(
      Array.from({ length: 64 }, (_, i) => i + 1)
    );
  });
});

describe('八卦基礎', () => {
  it('八卦數量為 8', () => {
    expect(TRIGRAMS).toHaveLength(8);
  });

  it('乾為三陽、坤為三陰', () => {
    const qian = TRIGRAMS.find(t => t.name === '乾');
    const kun = TRIGRAMS.find(t => t.name === '坤');
    expect(qian.binary).toBe('111');
    expect(kun.binary).toBe('000');
  });

  it('八卦卦碼不得重複', () => {
    const bins = TRIGRAMS.map(t => t.binary);
    expect(new Set(bins).size).toBe(8);
  });

  it('先天數對應正確（乾1兌2離3震4巽5坎6艮7坤8）', () => {
    const expected = { '乾': 1, '兌': 2, '離': 3, '震': 4, '巽': 5, '坎': 6, '艮': 7, '坤': 8 };
    for (const t of TRIGRAMS) {
      expect(t.number).toBe(expected[t.name]);
    }
  });
});

describe('卦象查詢', () => {
  it('111111 應為乾', () => {
    expect(getHexagramByBits('111111').name).toBe('乾');
  });

  it('000000 應為坤', () => {
    expect(getHexagramByBits('000000').name).toBe('坤');
  });

  it('100010 應為屯（坎上震下）', () => {
    const h = getHexagramByBits('100010');
    expect(h.name).toBe('屯');
    expect(TRIGRAMS[h.upper].name).toBe('坎');
    expect(TRIGRAMS[h.lower].name).toBe('震');
  });

  it('010101 應為未濟（離上坎下）', () => {
    const h = getHexagramByBits('010101');
    expect(h.name).toBe('未濟');
  });

  it('以上下卦查詢應與卦碼查詢一致', () => {
    for (const h of HEXAGRAMS) {
      expect(getHexagram(h.upper, h.lower).name).toBe(h.name);
    }
  });

  it('不存在的卦碼應回傳 null', () => {
    expect(getHexagramByBits('999999')).toBeNull();
    expect(getHexagram(99, 99)).toBeNull();
  });
});

describe('真互卦', () => {
  it('乾之互卦為乾', () => {
    expect(getHuGua(getHexagramByBits('111111')).name).toBe('乾');
  });

  it('坤之互卦為坤', () => {
    expect(getHuGua(getHexagramByBits('000000')).name).toBe('坤');
  });

  it('互卦應取爻 234 為下互、345 為上互', () => {
    const h = getHexagramByBits('111011'); // 小畜
    const hu = getHuGua(h);
    // bits: 爻1=1 爻2=1 爻3=1 爻4=0 爻5=1 爻6=1
    // 下互 = 爻234 = 110 → 兌
    // 上互 = 爻345 = 101 → 離
    expect(hu.lower.name).toBe('兌');
    expect(hu.upper.name).toBe('離');
    expect(hu.name).toBe('睽');
  });

  it('互卦恆為合法 64 卦之一', () => {
    for (const h of HEXAGRAMS) {
      const hu = getHuGua(h);
      expect(HEXAGRAMS.map(x => x.name)).toContain(hu.name);
    }
  });
});

describe('真變卦', () => {
  it('乾初爻動變為姤', () => {
    expect(getBianGua(getHexagramByBits('111111'), 1).name).toBe('姤');
  });

  it('乾上爻動變為夬', () => {
    expect(getBianGua(getHexagramByBits('111111'), 6).name).toBe('夬');
  });

  it('坤初爻動變為地雷復', () => {
    expect(getBianGua(getHexagramByBits('000000'), 1).name).toBe('復');
  });

  it('僅動爻反轉，其餘爻不變', () => {
    for (const h of HEXAGRAMS) {
      for (let line = 1; line <= 6; line++) {
        const b = getBianGua(h, line);
        for (let i = 0; i < 6; i++) {
          if (i === line - 1) {
            expect(b.bits[i]).not.toBe(h.bits[i]);
          } else {
            expect(b.bits[i]).toBe(h.bits[i]);
          }
        }
      }
    }
  });

  it('變卦應恆為合法 64 卦之一', () => {
    for (const h of HEXAGRAMS) {
      for (let line = 1; line <= 6; line++) {
        expect(HEXAGRAMS.map(x => x.name)).toContain(getBianGua(h, line).name);
      }
    }
  });

  it('非法動爻位置應回傳 null', () => {
    const h = getHexagramByBits('111111');
    expect(getBianGua(h, 0)).toBeNull();
    expect(getBianGua(h, 7)).toBeNull();
  });
});

describe('體用五行生剋', () => {
  it('五行生剋關係判定正確', () => {
    expect(relationOf('木', '火')).toBe('generates');   // 木生火
    expect(relationOf('木', '土')).toBe('overcomes');   // 木剋土
    expect(relationOf('金', '金')).toBe('same');
    expect(relationOf('水', '金')).toBe('other');
  });

  it('體用關係僅有 5 種', () => {
    const relations = new Set();
    for (const h of HEXAGRAMS) {
      for (let line = 1; line <= 6; line++) {
        relations.add(getTiYong(h, line).relation);
      }
    }
    expect(relations.size).toBe(5);
    for (const r of ['比和', '體剋用', '體生用', '用剋體', '用生體']) {
      expect(relations.has(r)).toBe(true);
    }
  });

  it('動爻 1-3 屬下卦（用），4-6 屬上卦（用）', () => {
    // 乾為天：上卦乾(下卦亦乾)，動初爻 → 用卦應為下卦乾
    const h = getHexagramByBits('111111');
    const ty = getTiYong(h, 1);
    expect(ty.yong.name).toBe('乾');
    expect(ty.ti.name).toBe('乾');
  });

  it('體用判定應回傳完整的判斷資訊', () => {
    const h = getHexagramByBits('101101'); // 離為火
    const ty = getTiYong(h, 3);
    expect(ty.relation).toBeTruthy();
    expect(ty.judgment).toBeTruthy();
    expect(ty.level).toBeGreaterThanOrEqual(1);
    expect(ty.level).toBeLessThanOrEqual(5);
    expect(ty.desc).toContain('體卦');
    expect(ty.advice.length).toBeGreaterThan(5);
  });

  it('離卦（火）體剋金：用生體為大吉', () => {
    // 離為火，上卦離(火)，下卦離(火) → 體用比和
    const h = getHexagramByBits('101101');
    const ty = getTiYong(h, 6);
    expect(ty.relation).toBe('比和');
    expect(ty.judgment).toBe('吉');
  });
});

describe('吉凶傾向', () => {
  it('用生體為 good', () => {
    const ty = { relation: '用生體' };
    expect(getAuspicious(null, ty, 'career')).toBe('good');
  });

  it('用剋體為 bad', () => {
    const ty = { relation: '用剋體' };
    expect(getAuspicious(null, ty, 'career')).toBe('bad');
  });

  it('體生用為 bad', () => {
    const ty = { relation: '體生用' };
    expect(getAuspicious(null, ty, 'love')).toBe('bad');
  });

  it('比和為 neutral', () => {
    const ty = { relation: '比和' };
    expect(getAuspicious(null, ty, 'career')).toBe('neutral');
  });
});

describe('六爻序列', () => {
  it('應由上爻排到初爻', () => {
    const seq = buildSequence(getHexagramByBits('111111'), 3);
    expect(seq).toHaveLength(6);
    expect(seq.map(l => l.num)).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it('應正確標記動爻', () => {
    const seq = buildSequence(getHexagramByBits('111111'), 3);
    expect(seq.filter(l => l.moving)).toHaveLength(1);
    expect(seq.find(l => l.moving).num).toBe(3);
  });

  it('陰陽判斷應與卦碼一致', () => {
    const h = getHexagramByBits('100010');
    const seq = buildSequence(h, 1);
    for (const line of seq) {
      expect(line.yang).toBe(h.bits[line.num - 1] === '1');
    }
  });
});

describe('起卦主函式', () => {
  it('時間起卦應回傳完整結果', () => {
    const r = divinate({ type: 'time', year: 2026, month: 12, day: 5, hour: 14 });
    expect(r).toBeTruthy();
    expect(r.engine).toBe('meihua');
    expect(r.method).toBe('時間起卦');
    expect(r.hexagram).toBeTruthy();
    expect(r.tiyong).toBeTruthy();
    expect(r.hugua).toBeTruthy();
    expect(r.biangua).toBeTruthy();
    expect(r.movingLine).toBeGreaterThanOrEqual(1);
    expect(r.movingLine).toBeLessThanOrEqual(6);
  });

  it('數字起卦應回傳完整結果', () => {
    const r = divinate({ type: 'number', a: 7, b: 13 });
    expect(r).toBeTruthy();
    expect(r.method).toBe('數字起卦');
    expect(r.detail.formula).toContain('÷ 8');
  });

  it('字數起卦應回傳完整結果', () => {
    const r = divinate({ type: 'text', text: '今天面試會順利嗎' });
    expect(r).toBeTruthy();
    expect(r.method).toBe('字數起卦');
  });

  it('空白文字起卦應回傳 null', () => {
    expect(divinate({ type: 'text', text: '   ' })).toBeNull();
  });

  it('未知類型應回傳 null', () => {
    expect(divinate({ type: 'unknown' })).toBeNull();
    expect(divinate(null)).toBeNull();
  });

  it('起卦結果應可被完整渲染', () => {
    const r = divinate({ type: 'number', a: 3, b: 5 });
    expect(r.hexagram.name).toBeTruthy();
    expect(r.hexagram.guaci).toBeTruthy();
    expect(r.hexagram.nature).toBeTruthy();
    expect(r.sequence).toHaveLength(6);
    expect(r.movingLineText).toBeTruthy();
  });
});

describe('時間起卦公式', () => {
  it('應依農曆年支數 + 月 + 日計算', () => {
    const cast = castByTime(2026, 12, 5, 14);
    expect(cast).toBeTruthy();
    const { yearNum, lunarMonth, lunarDay, upperNum, lowerNum, movingLine } = cast.detail;
    const sum = yearNum + lunarMonth + lunarDay;
    expect(upperNum).toBe((sum % 8) || 8);
    expect(lowerNum).toBe(((sum + cast.detail.hourNum) % 8) || 8);
    expect(movingLine).toBe(((sum + cast.detail.hourNum) % 6) || 6);
  });

  it('餘數為 0 時應取 8 / 6', () => {
    const cast = castByTime(2026, 12, 5, 14);
    expect(cast.detail.upperNum).toBeGreaterThanOrEqual(1);
    expect(cast.detail.upperNum).toBeLessThanOrEqual(8);
    expect(cast.detail.lowerNum).toBeGreaterThanOrEqual(1);
    expect(cast.detail.lowerNum).toBeLessThanOrEqual(8);
    expect(cast.detail.movingLine).toBeGreaterThanOrEqual(1);
    expect(cast.detail.movingLine).toBeLessThanOrEqual(6);
  });

  it('相同時間應起出相同卦（無隨機）', () => {
    const a = castByTime(2026, 12, 5, 14);
    const b = castByTime(2026, 12, 5, 14);
    expect(a.upper).toBe(b.upper);
    expect(a.lower).toBe(b.lower);
    expect(a.movingLine).toBe(b.movingLine);
  });
});

describe('農曆轉換', () => {
  const info = getLunarInfo(2026, 12, 5, 14);

  it('應回傳干支資料', () => {
    expect(info).toBeTruthy();
    expect(info.yearGanZhi).toHaveLength(2);
    expect(info.monthGanZhi).toHaveLength(2);
    expect(info.dayGanZhi).toHaveLength(2);
    expect(info.hourGanZhi).toHaveLength(2);
  });

  it('應回傳農曆日期', () => {
    expect(info.lunarYear).toBeGreaterThan(2000);
    expect(info.lunarMonth).toBeGreaterThanOrEqual(1);
    expect(info.lunarMonth).toBeLessThanOrEqual(12);
    expect(info.lunarDay).toBeGreaterThanOrEqual(1);
    expect(info.lunarDay).toBeLessThanOrEqual(30);
  });

  it('應回傳宜忌陣列', () => {
    expect(Array.isArray(info.yi)).toBe(true);
    expect(Array.isArray(info.ji)).toBe(true);
  });

  it('農曆文字不應出現重複「年」', () => {
    expect(info.lunarFullText).not.toContain('年年');
    expect(info.lunarFullText).toContain('年');
  });

  it('非法日期應安全回傳 null', () => {
    expect(getLunarInfo(2026, 13, 45, 99)).toBeNull();
  });
});

describe('繁簡字轉換', () => {
  it('多字詞應正確轉換', () => {
    expect(toTraditional('会亲友')).toBe('會親友');
    expect(toTraditional('安机械')).toBe('安機械');
    expect(toTraditional('塑绘')).toBe('塑繪');
  });

  it('宜忌常見詞應正確轉換', () => {
    const cases = {
      '开市': '開市', '嫁娶': '嫁娶', '祈福': '祈福', '斋醮': '齋醮',
      '安葬': '安葬', '塞穴': '塞穴', '结网': '結網', '裁衣': '裁衣',
      '经络': '經絡', '求财': '求財', '移徙': '移徙', '入宅': '入宅',
      '安床': '安床', '修造': '修造', '动土': '動土', '破土': '破土',
      '伐木': '伐木', '开仓': '開倉', '放债': '放債', '词讼': '詞訟',
      '远行': '遠行', '纳财': '納財', '理发': '理髮', '竖柱': '豎柱',
      '上梁': '上樑', '造庙': '造廟', '立券': '立券', '交易': '交易',
      '入学': '入學', '订盟': '訂盟', '纳采': '納採', '纳吉': '納吉',
      '冠笄': '冠笄', '沐浴': '沐浴', '祭祀': '祭祀', '赴任': '赴任',
      '出行': '出行', '开光': '開光', '开路': '開路'
    };
    for (const [simp, trad] of Object.entries(cases)) {
      expect(toTraditional(simp)).toBe(trad);
    }
  });

  it('已是繁體的字不應被破壞', () => {
    for (const trad of ['嫁娶', '祈福', '安葬', '祭祀', '出行', '交易', '沐浴']) {
      expect(toTraditional(trad)).toBe(trad);
    }
  });

  it('陣列轉換應保留順序與長度', () => {
    const list = ['开市', '嫁娶', '塑绘'];
    const out = toTraditionalList(list);
    expect(out).toHaveLength(3);
    expect(out[0]).toBe('開市');
    expect(out[2]).toBe('塑繪');
  });

  it('非陣列輸入應安全回傳空陣列', () => {
    expect(toTraditionalList(null)).toEqual([]);
    expect(toTraditionalList(undefined)).toEqual([]);
  });
});

describe('爻辭庫', () => {
  it('64 卦應皆有爻辭（至少 6 爻）', () => {
    for (const h of HEXAGRAMS) {
      for (let line = 1; line <= 6; line++) {
        expect(getLineText(h.name, line)).toBeTruthy();
        expect(getLineText(h.name, line)).not.toBe('爻辭未錄');
      }
    }
  });

  it('不存在的卦或爻應有安全預設', () => {
    expect(getLineText('不存在的卦', 1)).toBe('爻辭未錄');
  });
});
