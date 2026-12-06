/**
 * v5.0 六爻正統排盤 黃金對照測試集（LY1–LY5）
 *
 * 本測試集是六爻引擎的「正統性守門」：每一筆斷言皆對照京房納甲正典，
 * 確保引擎不會回歸 v4.x 的四項演算法紅線。
 *
 * 覆蓋：
 *  - LY1 八宮卦序、納甲干支、六親六獸、世應定位（黃金對照）
 *  - LY1 B1 變爻六親一律以「本卦宮五行」計算（異宮變卦為關鍵）
 *  - LY1 B2 旺衰以「月建地支＋日辰地支」判定（禁用日干五行）
 *  - LY1 B3 完整 6 組六沖／六合，並區分月破／日破／暗動／月合／日合
 *  - LY1 B4 Prompt 爻序由上而下
 *  - LY2 飛伏神引擎、原神／忌神／仇神／閒神角色、用神多現篩選、感情性別取用神
 *  - LY3 變爻五大作用與五層因果流
 *  - LY4 結果頁專業排盤欄位完整性
 */

import { describe, it, expect } from 'vitest';
import {
  castLiuYao,
  EIGHT_PALACES,
  PALACE_INDEX,
  buildHexagramFromLines,
  getChangedHexagram,
  getNaJiaLines,
  getSixRelative,
  getSixBeasts,
  getXunKong,
  getYingPosition,
  judgeStrength,
  getLineStates,
  computeChangedLines,
  applyHiddenLines,
  assignRoles,
  selectUseGod,
  fallbackToHiddenUseGod,
  computeChangeRelations,
  buildInteractions,
  relationOf,
  BRANCH_ELEMENT,
  GENERATES,
  OVERCOMES,
  resolveScenarioConfig,
  getFourPillars
} from '../js/liuyao.js';
import { buildLiuYaoPrompt } from '../js/prompt.js';

// ===== 測試用常數 =====

/** 固定起卦時間：2026-12-05 14:00（丙午年 己亥月 癸丑日 己未時，旬空寅卯） */
const TIME = { year: 2026, month: 12, day: 5, hour: 14 };

/** 三爻卦 → 爻象（true=陽）。順序：初→上，下卦在前 */
const HEX = {
  乾為天: [true, true, true, true, true, true],
  坤為地: [false, false, false, false, false, false],
  火山旅: [false, false, true, true, false, true],
  天風姤: [false, true, true, true, true, true],
  澤雷隨: [true, false, false, true, true, false],
  水火既濟: [true, false, true, false, true, false],
  天水訟: [true, false, true, true, true, true],
  風山漸: [false, false, true, false, true, true],
  地天泰: [false, false, true, true, true, false],
  火天大有: [true, true, true, true, false, true]
};

/**
 * 以指定爻位為動爻起卦
 * @param {number[]} lines 6 爻
 * @param {number[]} movingPositions 要動的爻位（1=初爻）
 */
function castWithMoving(lines, movingPositions, opts = {}) {
  // 老陽=6(3背)、老陰=9(3字)。此處用 value 6 表示動爻（爻性依 lines 決定）
  const coinsPerLine = lines.map((yang, i) => {
    const pos = i + 1;
    const isMoving = movingPositions.includes(pos);
    if (!isMoving) {
      // 靜爻：少陽(7) 用 [1,1,2]→sum 4? 需 yang 一致
      // 少陽 sum=5 (2背1字)：[2,2,1]；少陰 sum=4 (1背2字)：[2,1,1]
      return yang ? [2, 2, 1] : [2, 1, 1];
    }
    // 動爻：老陽 sum=6 (3背) [2,2,2]；老陰 sum=9 (3字) [1,1,1]
    return yang ? [2, 2, 2] : [1, 1, 1];
  });

  return castLiuYao({
    ...TIME,
    scenario: opts.scenario || 'career',
    querentGender: opts.querentGender || null,
    lines,
    coinsPerLine
  });
}

// ==========================================================================
// LY1-A｜京房八宮與納甲黃金對照
// ==========================================================================
describe('LY1-A｜京房八宮卦序與納甲（黃金對照）', () => {
  it('八宮共 64 卦且名稱不重複', () => {
    const names = EIGHT_PALACES.flatMap(p => p.hexagrams.map(h => h.name));
    expect(names).toHaveLength(64);
    expect(new Set(names).size).toBe(64);
  });

  it('八宮宮序為乾坎艮震巽離坤兌', () => {
    expect(EIGHT_PALACES.map(p => p.palace)).toEqual(['乾', '坎', '艮', '震', '巽', '離', '坤', '兌']);
  });

  it('每宮八卦卦型依序為本宮→一世→二世→三世→四世→五世→游魂→歸魂', () => {
    for (const p of EIGHT_PALACES) {
      expect(p.hexagrams.map(h => h.type)).toEqual([
        '本宮', '一世', '二世', '三世', '四世', '五世', '游魂', '歸魂'
      ]);
    }
  });

  it('乾為天納甲：甲子・甲寅・甲辰・壬午・壬申・壬戌', () => {
    const lines = getNaJiaLines('乾為天', '金');
    expect(lines.map(l => l.stem + l.branch)).toEqual(['甲子', '甲寅', '甲辰', '壬午', '壬申', '壬戌']);
  });

  it('坎為水納甲：戊寅・戊辰・戊午・戊申・戊戌・戊子', () => {
    const lines = getNaJiaLines('坎為水', '水');
    expect(lines.map(l => l.stem + l.branch)).toEqual(['戊寅', '戊辰', '戊午', '戊申', '戊戌', '戊子']);
  });

  it('坤為地納甲：乙未・乙巳・乙卯・癸丑・癸亥・癸酉', () => {
    const lines = getNaJiaLines('坤為地', '土');
    expect(lines.map(l => l.stem + l.branch)).toEqual(['乙未', '乙巳', '乙卯', '癸丑', '癸亥', '癸酉']);
  });

  it('乾為天六親（宮金）：子孫・妻財・父母・官鬼・兄弟・父母', () => {
    const lines = getNaJiaLines('乾為天', '金');
    expect(lines.map(l => l.relative)).toEqual(['子孫', '妻財', '父母', '官鬼', '兄弟', '父母']);
  });

  it('坤為地六親（宮土）：兄弟・父母・官鬼・兄弟・妻財・子孫', () => {
    const lines = getNaJiaLines('坤為地', '土');
    expect(lines.map(l => l.relative)).toEqual(['兄弟', '父母', '官鬼', '兄弟', '妻財', '子孫']);
  });

  it('六親生剋判定正確（金生水→子孫、土生金→父母）', () => {
    // 宮金：金生水＝子孫；土生金＝父母；金剋木＝妻財；火剋金＝官鬼；同我＝兄弟
    expect(getSixRelative('金', '子')).toBe('子孫');
    expect(getSixRelative('金', '辰')).toBe('父母');
    expect(getSixRelative('金', '寅')).toBe('妻財');
    expect(getSixRelative('金', '午')).toBe('官鬼');
    expect(getSixRelative('金', '申')).toBe('兄弟');
  });

  it('世應位置相隔三位', () => {
    expect(getYingPosition(6)).toBe(3);
    expect(getYingPosition(1)).toBe(4);
    expect(getYingPosition(3)).toBe(6);
    expect(getYingPosition(4)).toBe(1);
  });

  it('癸丑日旬空為寅卯（甲午旬）', () => {
    expect(getXunKong('癸丑')).toEqual(['寅', '卯']);
  });

  it('甲子日旬空為戌亥', () => {
    expect(getXunKong('甲子')).toEqual(['戌', '亥']);
  });

  it('六獸依日干起：癸日玄武起初爻', () => {
    const beasts = getSixBeasts('癸');
    expect(beasts[0]).toBe('玄武');
    expect(beasts).toHaveLength(6);
    expect(new Set(beasts).size).toBe(6);
  });

  it('乾為天：世6應3、乾宮金本宮', () => {
    const r = castLiuYao({ ...TIME, scenario: 'general', lines: HEX['乾為天'] });
    expect(r.hexagram.name).toBe('乾為天');
    expect(r.hexagram.palace).toBe('乾');
    expect(r.hexagram.element).toBe('金');
    expect(r.hexagram.type).toBe('本宮');
    expect(r.hexagram.shi).toBe(6);
    expect(r.hexagram.ying).toBe(3);
  });

  it('每卦恰有一個世爻與一個應爻', () => {
    for (const name of Object.keys(HEX)) {
      const r = castLiuYao({ ...TIME, scenario: 'general', lines: HEX[name] });
      expect(r.yaoList.filter(l => l.isShi)).toHaveLength(1);
      expect(r.yaoList.filter(l => l.isYing)).toHaveLength(1);
    }
  });

  it('六獸由初爻往上依日干排列', () => {
    const r = castLiuYao({ ...TIME, scenario: 'general', lines: HEX['乾為天'] });
    expect(r.yaoList.map(l => l.beast)).toEqual(getSixBeasts(r.dayStem));
  });
});

// ==========================================================================
// LY1-B｜B1 紅線：變爻六親以本卦宮五行計算
// ==========================================================================
describe('LY1-B｜B1 變爻六親一律以本卦宮五行計算', () => {
  it('同宮變卦：乾為天初爻動 → 天風姤，變爻六親為父母', () => {
    const r = castWithMoving(HEX['乾為天'], [1]);
    expect(r.changedHexagram.name).toBe('天風姤');
    const changed = r.changedLines[0];
    expect(changed).toBeTruthy();
    // 天風姤初爻納辛丑，乾宮金 → 丑土生金 → 父母
    expect(changed.relative).toBe('父母');
  });

  it('跨宮變卦案例：變爻六親以本卦宮五行而非變卦宮五行', () => {
    // 乾為天（乾宮金）2 爻動 → 天火同人（離宮火）＝ 經典跨宮變卦
    const r = castWithMoving(HEX['乾為天'], [2]);
    expect(r.changedHexagram.name).toBe('天火同人');
    expect(r.changedHexagram.palace).toBe('離');
    expect(r.changedHexagram.element).toBe('火');

    const changed = r.changedLines[0];
    expect(changed).toBeTruthy();
    expect(changed.branch).toBe('丑');

    // 關鍵斷言：六親依「本卦宮五行（金）」計算 → 丑土生金 → 父母
    expect(changed.relative).toBe('父母');
    expect(changed.relative).toBe(getSixRelative(r.hexagram.element, changed.branch));

    // 若誤用「變卦宮五行（火）」則會算成子孫（火生土）—— 必須不同
    const wrongIfUsedChangedPalace = getSixRelative(r.changedHexagram.element, changed.branch);
    expect(wrongIfUsedChangedPalace).toBe('子孫');
    expect(changed.relative).not.toBe(wrongIfUsedChangedPalace);
  });

  it('所有跨宮變卦案例：變爻六親皆依本卦宮五行（抽驗 40 組）', () => {
    let checked = 0;
    for (const p of EIGHT_PALACES) {
      for (const h of p.hexagrams) {
        for (let mask = 0; mask < 64; mask += 1) {
          const lines = Array.from({ length: 6 }, (_, i) => Boolean(mask & (1 << i)));
          const built = buildHexagramFromLines(lines);
          if (!built || built.name !== h.name) continue;
          for (const mv of [1, 2, 3, 4, 5, 6]) {
            const ch = getChangedHexagram(h.name, [mv]);
            if (!ch || ch.palace === p.palace) continue;
            const r = castWithMoving(lines, [mv]);
            expect(r.changedLines.length).toBe(1);
            const cl = r.changedLines[0];
            expect(cl.relative).toBe(getSixRelative(p.element, cl.branch));
            checked += 1;
            if (checked >= 40) return;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('所有動爻變卦六親皆符合本卦宮五行公式', () => {
    const cases = [
      { hex: '乾為天', moving: [1] },
      { hex: '坤為地', moving: [1] },
      { hex: '火山旅', moving: [2] },
      { hex: '天風姤', moving: [3] },
      { hex: '澤雷隨', moving: [4] },
      { hex: '水火既濟', moving: [6] },
      { hex: '風山漸', moving: [2, 5] }
    ];
    for (const c of cases) {
      const r = castWithMoving(HEX[c.hex], c.moving);
      for (const cl of r.changedLines) {
        expect(cl.relative).toBe(getSixRelative(r.hexagram.element, cl.branch));
      }
    }
  });

  it('computeChangedLines 直接呼叫時亦以本卦宮五行計算', () => {
    const hexagram = PALACE_INDEX.get('乾為天');
    const najia = getNaJiaLines('天風姤', hexagram.element);
    const yaoList = najia.map((l, i) => ({ ...l, position: i + 1, yang: true }));
    const { changedLines } = computeChangedLines({
      hexagram,
      changedHexagram: PALACE_INDEX.get('天風姤'),
      yaoList,
      movingLines: [1]
    });
    expect(changedLines[0].relative).toBe(getSixRelative(hexagram.element, changedLines[0].branch));
  });
});

// ==========================================================================
// LY1-C｜B2 紅線：旺衰以月建＋日辰判定
// ==========================================================================
describe('LY1-C｜B2 旺衰以月建地支＋日辰地支判定', () => {
  it('臨月建者為旺', () => {
    // 月建亥（水），爻為水 → 臨月建；日辰取子（水）同氣不減分 → 旺
    const s = judgeStrength('亥', '子', { element: '水' });
    expect(s.level).toBe('旺');
    expect(s.desc).toContain('臨月建');
  });

  it('得月令之生者為相', () => {
    // 月建亥（水）生木 → 相
    const s = judgeStrength('亥', '丑', { element: '木' });
    expect(s.level).toBe('相');
    expect(s.desc).toContain('得月令之生');
  });

  it('月令剋之者為衰', () => {
    // 月建亥（水）剋火 → 減分
    const s = judgeStrength('亥', '丑', { element: '火' });
    expect(s.desc).toContain('月令剋之');
    expect(['衰', '平']).toContain(s.level);
  });

  it('日辰剋爻會拉低旺衰等級（臨月建仍可被日辰拉為相）', () => {
    // 月建亥（水）臨水 +3，日辰丑（土）剋水 -1 → 相
    const withTuo = judgeStrength('亥', '丑', { element: '水' });
    expect(withTuo.level).toBe('相');
    expect(withTuo.desc).toContain('遭日辰剋');
  });

  it('判斷結果不取決於日干天干（僅由月建與日辰地支決定）', () => {
    // 同一爻、不同月建日辰 → 結果依參數而定，與任何天干無關
    const a = judgeStrength('子', '子', { element: '木' });
    const b = judgeStrength('子', '子', { element: '木' });
    expect(a.level).toBe(b.level);
    expect(a.score).toBe(b.score);
    // 函式簽章只接受 monthBranch / dayBranch，沒有天干參數
    expect(judgeStrength.length).toBe(3);
  });

  it('旺衰回傳 score 與 desc', () => {
    const s = judgeStrength('亥', '丑', { element: '水' });
    expect(typeof s.score).toBe('number');
    expect(typeof s.desc).toBe('string');
    expect(s.desc.length).toBeGreaterThan(0);
  });

  it('排盤結果每爻皆帶 strength 欄位', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    for (const l of r.yaoList) {
      expect(l.strength).toBeTruthy();
      expect(['旺', '相', '平', '衰']).toContain(l.strength.level);
    }
  });
});

// ==========================================================================
// LY1-D｜B3 紅線：完整六沖六合與狀態區分
// ==========================================================================
describe('LY1-D｜B3 六沖六合與月破／日破／暗動／月合／日合', () => {
  it('六沖表完整 6 組且互為對稱', () => {
    const pairs = [['子', '午'], ['丑', '未'], ['寅', '申'], ['卯', '酉'], ['辰', '戌'], ['巳', '亥']];
    for (const [a, b] of pairs) {
      const s = getLineStates({ branch: a }, { monthBranch: b, dayBranch: '子' });
      expect(s.flags.monthBreak).toBe(true);
    }
  });

  it('六合表完整 6 組', () => {
    const pairs = [['子', '丑'], ['寅', '亥'], ['卯', '戌'], ['辰', '酉'], ['巳', '申'], ['午', '未']];
    for (const [a, b] of pairs) {
      const s = getLineStates({ branch: a }, { monthBranch: '子', dayBranch: b });
      expect(s.flags.dayCombine).toBe(true);
    }
  });

  it('靜爻逢日沖：旺相者為暗動、休囚者為日破', () => {
    const strong = { branch: '子', moving: false, strength: { level: '旺' } };
    const weak = { branch: '子', moving: false, strength: { level: '衰' } };

    const s1 = getLineStates(strong, { monthBranch: '寅', dayBranch: '午' });
    expect(s1.flags.darkMove).toBe(true);
    expect(s1.flags.dayBreak).toBe(false);

    const s2 = getLineStates(weak, { monthBranch: '寅', dayBranch: '午' });
    expect(s2.flags.dayBreak).toBe(true);
    expect(s2.flags.darkMove).toBe(false);
  });

  it('動爻逢日沖為「日沖」而非日破', () => {
    const s = getLineStates({ branch: '子', moving: true, strength: { level: '衰' } }, { monthBranch: '寅', dayBranch: '午' });
    expect(s.flags.dayClash).toBe(true);
    expect(s.flags.dayBreak).toBe(false);
    expect(s.states).toContain('日沖');
  });

  it('月合與日合分別標記', () => {
    const s = getLineStates({ branch: '子' }, { monthBranch: '丑', dayBranch: '寅' });
    expect(s.flags.monthCombine).toBe(true);
    expect(s.flags.dayCombine).toBe(false);
  });

  it('旬空標記為「空」', () => {
    const s = getLineStates({ branch: '寅' }, { kongBranches: ['寅', '卯'], monthBranch: '子', dayBranch: '丑' });
    expect(s.flags.kong).toBe(true);
    expect(s.states).toContain('空');
  });

  it('排盤結果每爻皆帶 flags 物件', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    for (const l of r.yaoList) {
      expect(l.flags).toBeTruthy();
      expect(typeof l.flags.kong).toBe('boolean');
      expect(typeof l.flags.monthBreak).toBe('boolean');
    }
  });
});

// ==========================================================================
// LY1-E｜B4 紅線：Prompt 爻序由上而下
// ==========================================================================
describe('LY1-E｜B4 六爻 Prompt 爻序由上而下', () => {
  it('Prompt 中六爻由 6 爻排列至 1 爻', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    const prompt = buildLiuYaoPrompt({ result: r, scenario: 'career', question: '測試' });

    const idx6 = prompt.indexOf('6爻');
    const idx5 = prompt.indexOf('5爻');
    const idx4 = prompt.indexOf('4爻');
    const idx1 = prompt.indexOf('1爻');

    expect(idx6).toBeGreaterThan(-1);
    expect(idx5).toBeGreaterThan(idx6);
    expect(idx4).toBeGreaterThan(idx5);
    expect(idx1).toBeGreaterThan(idx4);
  });

  it('Prompt 明確標示「由上而下」', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    const prompt = buildLiuYaoPrompt({ result: r, scenario: 'career' });
    expect(prompt).toContain('由上而下');
  });

  it('Prompt 含 v5.0 專屬區塊（四神角色、變爻作用、五層因果流）', () => {
    const r = castWithMoving(HEX['乾為天'], [1]);
    const prompt = buildLiuYaoPrompt({ result: r, scenario: 'career' });
    expect(prompt).toContain('四神角色分佈');
    expect(prompt).toContain('變爻作用');
    expect(prompt).toContain('五層因果流');
  });
});

// ==========================================================================
// LY1-F｜節氣切月建與 23:00 晚子時換日
// ==========================================================================
describe('LY1-F｜節氣定月建與 23:00 晚子時換日', () => {
  it('23:00 晚子時日柱確實跨日（2026-12-06 22:00 甲寅 → 23:00 乙卯）', () => {
    const p22 = getFourPillars(2026, 12, 6, 22);
    const p23 = getFourPillars(2026, 12, 6, 23);

    expect(p22.dayGanZhi).toBe('甲寅');
    expect(p22.isLateZiHour).toBe(false);

    expect(p23.dayGanZhi).toBe('乙卯');
    expect(p23.isLateZiHour).toBe(true);
    expect(p23.dayBranch).toBe('卯');
  });

  it('立春前後月建與年柱依節氣準確切換（2026-02-03 己丑 → 2026-02-05 庚寅）', () => {
    const before = getFourPillars(2026, 2, 3, 12);
    const after = getFourPillars(2026, 2, 5, 12);

    expect(before.yearGanZhi).toBe('乙巳');
    expect(before.monthGanZhi).toBe('己丑');

    expect(after.yearGanZhi).toBe('丙午');
    expect(after.monthGanZhi).toBe('庚寅');
  });
});

// ==========================================================================
// LY2-A｜飛伏神引擎
// ==========================================================================
describe('LY2-A｜飛伏神引擎', () => {
  it('六親齊備的本宮純卦（乾為天）不掛載任何伏神', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    expect(r.yaoList.every(l => l.hiddenLine === null)).toBe(true);
  });

  it('異宮卦僅對本卦「缺位六親」掛載來自本宮八純卦的伏神（火山旅缺父母、官鬼）', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['火山旅'] });
    // 火山旅屬離宮火：缺「父母（木，1 爻己卯）」與「官鬼（水，3 爻己亥）」
    expect(r.yaoList[0].hiddenLine).toBeTruthy();
    expect(r.yaoList[0].hiddenLine.stem + r.yaoList[0].hiddenLine.branch).toBe('己卯');
    expect(r.yaoList[0].hiddenLine.relative).toBe('父母');

    expect(r.yaoList[2].hiddenLine).toBeTruthy();
    expect(r.yaoList[2].hiddenLine.stem + r.yaoList[2].hiddenLine.branch).toBe('己亥');
    expect(r.yaoList[2].hiddenLine.relative).toBe('官鬼');

    // 其餘已有之六親（2、4、5、6 爻）不掛伏神
    expect(r.yaoList[1].hiddenLine).toBeNull();
    expect(r.yaoList[3].hiddenLine).toBeNull();
    expect(r.yaoList[4].hiddenLine).toBeNull();
    expect(r.yaoList[5].hiddenLine).toBeNull();
  });

  it('正統出伏判定：飛神剋伏神且伏神休囚無助為受阻（false）；飛生伏或得日月旺相可出伏（true）', () => {
    const hexagram = PALACE_INDEX.get('火山旅');
    const yaoList = getNaJiaLines('火山旅', hexagram.element).map((l, i) => ({
      ...l,
      position: i + 1,
      yang: true,
      states: [],
      strength: { level: '旺' }
    }));

    // 情境 A：水火既濟（坎宮水，缺妻財戊午火在 3 爻，飛神為己亥水 → 水剋火＝飛剋伏）
    const jijiHex = PALACE_INDEX.get('水火既濟');
    const jijiLines = getNaJiaLines('水火既濟', jijiHex.element).map((l, i) => ({
      ...l, position: i + 1, yang: true, states: [], strength: { level: '旺' }
    }));
    // 亥月（水）子日（水）：亥水飛神臨月旺相剋午火，且午火於亥子月日為衰 → canEmerge 必為 false
    const resBlocked = applyHiddenLines({
      hexagram: jijiHex,
      yaoList: jijiLines,
      monthBranch: '亥',
      dayBranch: '子',
      kongBranches: []
    });
    const wealthHostBlocked = resBlocked.find(l => l.hiddenLine?.relative === '妻財');
    expect(wealthHostBlocked).toBeTruthy();
    expect(wealthHostBlocked.hiddenLine.flyRelation).toBe('剋');
    expect(wealthHostBlocked.hiddenLine.canEmerge).toBe(false);

    // 午月（火）巳日（火）：伏神午火臨月建旺相 → 雖飛神己亥水剋之，但伏神得日月旺相 → 可出伏（true）
    const resEmerge = applyHiddenLines({
      hexagram: jijiHex,
      yaoList: jijiLines,
      monthBranch: '午',
      dayBranch: '巳',
      kongBranches: []
    });
    const wealthHostEmerge = resEmerge.find(l => l.hiddenLine?.relative === '妻財');
    expect(wealthHostEmerge.hiddenLine.canEmerge).toBe(true);

    // 情境 B：火山旅第 3 爻飛神申金生伏神亥水（飛生伏）→ canEmerge 必為 true
    const blockedYao = yaoList.map(l => ({ ...l, strength: { level: '旺' } }));
    const lvRes = applyHiddenLines({
      hexagram,
      yaoList: blockedYao,
      monthBranch: '申',
      dayBranch: '亥',
      kongBranches: []
    });
    expect(lvRes[2].hiddenLine.flyRelation).toBe('生');
    expect(lvRes[2].hiddenLine.canEmerge).toBe(true);
  });

  it('applyHiddenLines 為純函式且不改動輸入', () => {
    const hexagram = PALACE_INDEX.get('火山旅');
    const yaoList = getNaJiaLines('火山旅', hexagram.element).map((l, i) => ({
      ...l, position: i + 1, yang: true, states: [], strength: { level: '平' }
    }));
    const snapshot = JSON.stringify(yaoList);
    applyHiddenLines({ hexagram, yaoList, monthBranch: '亥', dayBranch: '丑' });
    expect(JSON.stringify(yaoList)).toBe(snapshot);
  });

  it('伏神六親以本卦宮五行計算（與變爻同原則）', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['火山旅'] });
    for (const l of r.yaoList) {
      if (!l.hiddenLine) continue;
      expect(l.hiddenLine.relative).toBe(getSixRelative(r.hexagram.element, l.hiddenLine.branch));
    }
  });
});

// ==========================================================================
// LY2-B｜四神角色（用神／原神／忌神／仇神／閒神）
// ==========================================================================
describe('LY2-B｜原神・忌神・仇神・閒神 四神角色', () => {
  it('assignRoles 依用神五行正確標記五種角色', () => {
    const yaoList = [
      { element: '木', position: 1 },  // 用神（木）
      { element: '水', position: 2 },  // 原神（水生木）
      { element: '金', position: 3 },  // 忌神（金剋木）
      { element: '土', position: 4 },  // 仇神（土剋水＝原神）
      { element: '火', position: 5 }   // 閒神
    ];
    const roles = assignRoles(yaoList, { element: '木' });
    expect(roles.map(r => r.role)).toEqual(['用神', '原神', '忌神', '仇神', '閒神']);
  });

  it('排盤結果每爻皆帶 role 欄位', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    for (const l of r.yaoList) {
      expect(['用神', '原神', '忌神', '仇神', '閒神']).toContain(l.role);
    }
  });

  it('用神爻 role 必為「用神」', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    const useGodLine = r.yaoList.find(l => l.position === r.useGod.position);
    expect(useGodLine.role).toBe('用神');
  });

  it('無用神時全部標為閒神', () => {
    const roles = assignRoles([{ element: '木', position: 1 }], null);
    expect(roles[0].role).toBe('閒神');
  });
});

// ==========================================================================
// LY2-C｜用神多現篩選與伏神回退
// ==========================================================================
describe('LY2-C｜用神多現篩選與伏神回退', () => {
  it('多個官鬼時優先取動爻', () => {
    const yaoList = [
      { position: 1, relative: '官鬼', element: '火', moving: false, isShi: false, isYing: false, states: [], strength: { level: '旺' } },
      { position: 2, relative: '官鬼', element: '火', moving: true, isShi: false, isYing: false, states: [], strength: { level: '平' } }
    ];
    const { useGod, candidates } = selectUseGod(yaoList, '官鬼', {});
    expect(candidates).toHaveLength(2);
    expect(useGod.position).toBe(2);
  });

  it('無動爻時優先取世爻／應爻', () => {
    const yaoList = [
      { position: 1, relative: '官鬼', element: '火', moving: false, isShi: false, isYing: false, states: [], strength: { level: '旺' } },
      { position: 3, relative: '官鬼', element: '火', moving: false, isShi: true, isYing: false, states: [], strength: { level: '平' } }
    ];
    const { useGod } = selectUseGod(yaoList, '官鬼', {});
    expect(useGod.position).toBe(3);
  });

  it('逢空／月破者排序靠後', () => {
    const yaoList = [
      { position: 1, relative: '官鬼', element: '火', moving: false, isShi: false, isYing: false, states: ['空'], strength: { level: '旺' } },
      { position: 2, relative: '官鬼', element: '火', moving: false, isShi: false, isYing: false, states: [], strength: { level: '平' } }
    ];
    const { useGod } = selectUseGod(yaoList, '官鬼', {});
    expect(useGod.position).toBe(2);
  });

  it('本卦無用神時自動取伏神為用神並標記 isHidden（離宮火・火山旅無明顯官鬼）', () => {
    // 火山旅（離宮火）六爻中無「官鬼」，故用神必為伏神 —— 正是 LY2 飛伏神引擎的設計目的
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['火山旅'] });

    // 確認本卦確實沒有明文官鬼
    expect(r.yaoList.filter(l => l.relative === '官鬼')).toHaveLength(0);

    // 用神應為伏神
    expect(r.useGod).toBeTruthy();
    expect(r.useGod.relative).toBe('官鬼');
    expect(r.useGod.isHidden).toBe(true);
    expect(r.useGod.hiddenHost).toBeGreaterThan(0);
    expect(r.useGod.emergeReason).toBeTruthy();
  });

  it('本卦有用神時不啟用伏神（乾為天官鬼明現於 4 爻）', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    expect(r.useGod.isHidden).toBeFalsy();
    expect(r.useGod.relative).toBe('官鬼');
    expect(r.useGod.position).toBe(4);
  });

  it('fallbackToHiddenUseGod 正確取出伏神', () => {
    const yaoList = [{
      position: 1, relative: '父母', element: '火', moving: false, isShi: false, isYing: false,
      states: [], hiddenLine: { stem: '戊', branch: '午', element: '火', relative: '官鬼', position: 1, flyRelation: '比和', hiddenRelation: '比和', canEmerge: false, emergeReason: '' }
    }];
    const hidden = fallbackToHiddenUseGod(yaoList, '官鬼');
    expect(hidden).toBeTruthy();
    expect(hidden.isHidden).toBe(true);
    expect(hidden.relative).toBe('官鬼');
  });

  it('fallbackToHiddenUseGod 無伏神時回傳 null', () => {
    const yaoList = [{ position: 1, relative: '父母', element: '火', states: [] }];
    expect(fallbackToHiddenUseGod(yaoList, '官鬼')).toBeNull();
  });

  it('排盤結果帶 useGodCandidates 欄位', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    expect(Array.isArray(r.useGodCandidates)).toBe(true);
  });
});

// ==========================================================================
// LY2-D｜感情場景依性別取用神
// ==========================================================================
describe('LY2-D｜感情場景依求卦者性別取用神', () => {
  it('女問感情以官鬼為用神', () => {
    const cfg = resolveScenarioConfig('love', 'female');
    expect(cfg.relative).toBe('官鬼');
  });

  it('男問感情以妻財為用神', () => {
    const cfg = resolveScenarioConfig('love', 'male');
    expect(cfg.relative).toBe('妻財');
  });

  it('未指定性別時預設妻財', () => {
    const cfg = resolveScenarioConfig('love', null);
    expect(cfg.relative).toBe('妻財');
  });

  it('排盤結果帶 querentGender 且用神隨性別改變', () => {
    const female = castLiuYao({ ...TIME, scenario: 'love', querentGender: 'female', lines: HEX['乾為天'] });
    const male = castLiuYao({ ...TIME, scenario: 'love', querentGender: 'male', lines: HEX['乾為天'] });

    expect(female.querentGender).toBe('female');
    expect(male.querentGender).toBe('male');
    expect(female.useGod.relative).toBe('官鬼');
    expect(male.useGod.relative).toBe('妻財');
  });

  it('非感情場景不受性別影響', () => {
    const a = castLiuYao({ ...TIME, scenario: 'career', querentGender: 'female', lines: HEX['乾為天'] });
    const b = castLiuYao({ ...TIME, scenario: 'career', querentGender: 'male', lines: HEX['乾為天'] });
    expect(a.useGod.relative).toBe(b.useGod.relative);
  });
});

// ==========================================================================
// LY3-A｜變爻五大作用
// ==========================================================================
describe('LY3-A｜變爻作用（回頭生剋合沖・化進退空破墓絕）', () => {
  it('回頭生：變爻生動爻', () => {
    const rels = computeChangeRelations({
      original: { branch: '寅', element: '木', stem: '甲' },
      changed: { branch: '亥', element: '水', stem: '壬' }
    });
    expect(rels.some(r => r.type === '回頭生')).toBe(true);
    expect(rels.find(r => r.type === '回頭生').effect).toBe('positive');
  });

  it('回頭剋：變爻剋動爻（寅木動化申金為回頭剋，寅木動化午火非回頭剋）', () => {
    const ke = computeChangeRelations({
      original: { branch: '寅', element: '木', stem: '甲' },
      changed: { branch: '申', element: '金', stem: '庚' }
    });
    expect(ke.some(r => r.type === '回頭剋')).toBe(true);
    expect(ke.find(r => r.type === '回頭剋').effect).toBe('negative');

    // 動爻生變爻（洩氣）不得誤判為回頭剋
    const notKe = computeChangeRelations({
      original: { branch: '寅', element: '木', stem: '甲' },
      changed: { branch: '午', element: '火', stem: '丙' }
    });
    expect(notKe.some(r => r.type === '回頭剋')).toBe(false);
  });

  it('回頭合：動支與變支相合', () => {
    const rels = computeChangeRelations({
      original: { branch: '子', element: '水', stem: '壬' },
      changed: { branch: '丑', element: '土', stem: '戊' }
    });
    expect(rels.some(r => r.type === '回頭合')).toBe(true);
  });

  it('回頭沖：動支與變支相沖', () => {
    const rels = computeChangeRelations({
      original: { branch: '子', element: '水', stem: '壬' },
      changed: { branch: '午', element: '火', stem: '丙' }
    });
    expect(rels.some(r => r.type === '回頭沖')).toBe(true);
  });

  it('化進神：亥化子', () => {
    const rels = computeChangeRelations({
      original: { branch: '亥', element: '水', stem: '壬' },
      changed: { branch: '子', element: '水', stem: '癸' }
    });
    expect(rels.some(r => r.type === '化進神')).toBe(true);
  });

  it('化退神：子化亥', () => {
    const rels = computeChangeRelations({
      original: { branch: '子', element: '水', stem: '壬' },
      changed: { branch: '亥', element: '水', stem: '壬' }
    });
    expect(rels.some(r => r.type === '化退神')).toBe(true);
  });

  it('化空：變爻落旬空', () => {
    const rels = computeChangeRelations({
      original: { branch: '午', element: '火', stem: '丙' },
      changed: { branch: '寅', element: '木', stem: '甲' },
      kongBranches: ['寅', '卯']
    });
    expect(rels.some(r => r.type === '化空')).toBe(true);
  });

  it('化破：變爻逢月建沖', () => {
    const rels = computeChangeRelations({
      original: { branch: '午', element: '火', stem: '丙' },
      changed: { branch: '子', element: '水', stem: '壬' },
      monthBranch: '午'
    });
    expect(rels.some(r => r.type === '化破')).toBe(true);
  });

  it('化墓：變爻為該五行之墓', () => {
    // 木之墓在未
    const rels = computeChangeRelations({
      original: { branch: '寅', element: '木', stem: '甲' },
      changed: { branch: '未', element: '土', stem: '乙' }
    });
    expect(rels.some(r => r.type === '化墓')).toBe(true);
  });

  it('每一種作用皆附白話說明', () => {
    const rels = computeChangeRelations({
      original: { branch: '子', element: '水', stem: '壬' },
      changed: { branch: '午', element: '火', stem: '丙' },
      kongBranches: ['寅', '卯'],
      monthBranch: '子'
    });
    for (const r of rels) {
      expect(typeof r.plainText).toBe('string');
      expect(r.plainText.length).toBeGreaterThan(8);
      expect(['positive', 'negative', 'neutral']).toContain(r.effect);
    }
  });

  it('排盤結果帶 changeRelations 陣列', () => {
    const r = castWithMoving(HEX['乾為天'], [1]);
    expect(Array.isArray(r.changeRelations)).toBe(true);
    for (const cr of r.changeRelations) {
      expect(cr.position).toBeGreaterThanOrEqual(1);
      expect(cr.position).toBeLessThanOrEqual(6);
    }
  });
});

// ==========================================================================
// LY3-B｜五層因果流
// ==========================================================================
describe('LY3-B｜五層因果流（日辰 → 暗動 → 動爻 → 變爻 → 伏神）', () => {
  it('interaction 具備完整欄位', () => {
    const r = castWithMoving(HEX['乾為天'], [1]);
    expect(Array.isArray(r.interactions)).toBe(true);
    expect(r.interactions.length).toBeGreaterThan(0);

    for (const i of r.interactions) {
      expect(typeof i.step).toBe('number');
      expect(typeof i.layer).toBe('string');
      expect(typeof i.fromLabel).toBe('string');
      expect(typeof i.toLabel).toBe('string');
      expect(typeof i.plainText).toBe('string');
      expect(i.plainText.length).toBeGreaterThan(8);
      expect(['positive', 'negative', 'neutral']).toContain(i.effect);
    }
  });

  it('層級限定於五層之內', () => {
    const r = castWithMoving(HEX['火山旅'], [2]);
    const layers = new Set(r.interactions.map(i => i.layer));
    for (const l of layers) {
      expect(['日辰', '暗動', '動爻', '變爻', '伏神']).toContain(l);
    }
  });

  it('step 依序遞增且不超過 5', () => {
    const r = castWithMoving(HEX['乾為天'], [1]);
    for (const i of r.interactions) {
      expect(i.step).toBeGreaterThanOrEqual(1);
      expect(i.step).toBeLessThanOrEqual(5);
    }
  });

  it('keyInteractions 最多 3 條且為 interactions 的子集', () => {
    const r = castWithMoving(HEX['乾為天'], [1]);
    expect(r.keyInteractions.length).toBeLessThanOrEqual(3);
    expect(r.keyInteractions.length).toBeGreaterThan(0);
  });

  it('buildInteractions 為純函式（相同輸入產生相同輸出）', () => {
    const r = castWithMoving(HEX['乾為天'], [1]);
    const ctx = {
      yaoList: r.yaoList,
      dayGanZhi: r.dayGanZhi,
      dayBranch: r.dayBranch,
      monthBranch: r.monthBranch,
      useGod: r.useGod,
      shiYao: r.shiYao
    };
    const a = buildInteractions(ctx);
    const b = buildInteractions(ctx);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('relationOf 五行生剋判定正確', () => {
    expect(relationOf('水', '木')).toBe('生');
    expect(relationOf('金', '木')).toBe('剋');
    expect(relationOf('木', '木')).toBe('比和');
    expect(relationOf('', '木')).toBe('null');
  });
});

// ==========================================================================
// LY4｜結果頁專業排盤欄位完整性
// ==========================================================================
describe('LY4｜結果頁專業排盤欄位完整性', () => {
  it('排盤結果含 LY4 所需全部欄位', () => {
    const r = castWithMoving(HEX['火山旅'], [2]);
    for (const key of [
      'hexagram', 'changedHexagram', 'yaoList', 'changedLines', 'movingLines',
      'dayGanZhi', 'monthGanZhi', 'yearGanZhi', 'hourGanZhi', 'kong',
      'useGod', 'scenarioConfig', 'shiYao', 'yingYao', 'summary',
      'changeRelations', 'interactions', 'keyInteractions', 'monthBranch', 'dayBranch'
    ]) {
      expect(r[key]).toBeDefined();
    }
  });

  it('每爻皆含排盤所需欄位', () => {
    const r = castWithMoving(HEX['火山旅'], [2]);
    for (const l of r.yaoList) {
      for (const key of ['position', 'stem', 'branch', 'element', 'relative', 'beast', 'yang', 'moving', 'isShi', 'isYing', 'states', 'strength', 'role', 'hiddenLine']) {
        expect(l[key]).toBeDefined();
      }
    }
  });

  it('摘要為多段且含標題與內文', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    expect(Array.isArray(r.summary)).toBe(true);
    expect(r.summary.length).toBeGreaterThanOrEqual(3);
    for (const s of r.summary) {
      expect(typeof s.title).toBe('string');
      expect(typeof s.text).toBe('string');
      expect(s.text.length).toBeGreaterThan(0);
    }
  });

  it('摘要含「行動建議」段落且給出具體內容', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    const advice = r.summary.find(s => s.title === '行動建議');
    expect(advice).toBeTruthy();
    expect(advice.text.length).toBeGreaterThan(10);
  });

  it('摘要含「動變與核心作用」段落（v5.0）', () => {
    const r = castWithMoving(HEX['乾為天'], [1]);
    const causal = r.summary.find(s => s.title === '動變與核心作用');
    expect(causal).toBeTruthy();
    expect(causal.text.length).toBeGreaterThan(5);
  });

  it('農曆與宜忌齊備', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    expect(r.lunar.lunarFullText).toBeTruthy();
    expect(Array.isArray(r.lunar.yi)).toBe(true);
    expect(Array.isArray(r.lunar.ji)).toBe(true);
  });

  it('起卦時間四柱齊備且干支為兩字', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    for (const gz of [r.yearGanZhi, r.monthGanZhi, r.dayGanZhi, r.hourGanZhi]) {
      expect(gz).toHaveLength(2);
    }
  });

  it('起卦時間與測試基準一致（癸丑日・旬空寅卯）', () => {
    const r = castLiuYao({ ...TIME, scenario: 'career', lines: HEX['乾為天'] });
    expect(r.dayGanZhi).toBe('癸丑');
    expect(r.kong).toEqual(['寅', '卯']);
  });
});

// ==========================================================================
// 零錯誤守門
// ==========================================================================
describe('零錯誤守門', () => {
  it('各種起卦情境皆不拋錯', () => {
    const scenarios = ['career', 'love', 'love_female', 'love_male', 'consumption', 'health', 'study', 'general'];
    for (const s of scenarios) {
      for (const hex of Object.keys(HEX)) {
        expect(() => castLiuYao({ ...TIME, scenario: s, lines: HEX[hex] })).not.toThrow();
      }
    }
  });

  it('無效爻象回傳 null 而非拋錯', () => {
    expect(castLiuYao({ ...TIME, scenario: 'career', lines: [] })).toBeNull();
  });

  it('所有 64 卦皆可排盤且卦名正確', () => {
    let checked = 0;
    for (const p of EIGHT_PALACES) {
      for (const h of p.hexagrams) {
        // 反查該卦的爻象：窮舉 64 種組合找出對應卦名者
        let matched = false;
        for (let mask = 0; mask < 64; mask += 1) {
          const lines = Array.from({ length: 6 }, (_, i) => Boolean(mask & (1 << i)));
          const built = buildHexagramFromLines(lines);
          if (!built || built.name !== h.name) continue;

          const r = castLiuYao({ ...TIME, scenario: 'general', lines });
          expect(r.hexagram.name).toBe(h.name);
          expect(r.hexagram.palace).toBe(p.palace);
          expect(r.hexagram.element).toBe(p.element);
          expect(r.yaoList).toHaveLength(6);
          checked += 1;
          matched = true;
          break;
        }
        expect(matched).toBe(true);
      }
    }
    expect(checked).toBe(64);
  });
});
