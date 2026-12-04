/**
 * AI Prompt 防幻覺機制測試 v1.0
 *
 * 驗證重點：
 * 1. Prompt 必須包含事實資料段（卦象事實來源）
 * 2. Prompt 必須包含禁止捏造的規則
 * 3. Prompt 輸出格式約束完整
 * 4. 幻覺檢測器能抓出捏造的卦名
 */

import { describe, it, expect } from 'vitest';
import {
  buildPrompt,
  buildMeihuaPrompt,
  buildLiuYaoPrompt,
  buildDailyPrompt,
  checkHallucination,
  scenarioLabel
} from '../js/prompt.js';
import { divinate } from '../js/meihua.js';
import { castLiuYao } from '../js/liuyao.js';

const meihuaResult = divinate({ type: 'time', year: 2026, month: 12, day: 5, hour: 14 });
const liuyaoResult = castLiuYao({
  year: 2026, month: 12, day: 5, hour: 14,
  scenario: 'career',
  lines: [true, false, true, false, true, false]
});

describe('梅花易數 Prompt', () => {
  const prompt = buildMeihuaPrompt({
    result: meihuaResult, scenario: 'career', question: '該不該接這份工作？'
  });

  it('應生成非空 Prompt', () => {
    expect(prompt).toBeTruthy();
    expect(prompt.length).toBeGreaterThan(200);
  });

  it('應包含本卦名稱', () => {
    expect(prompt).toContain(meihuaResult.hexagram.name);
  });

  it('應包含卦辭與動爻爻辭原文', () => {
    expect(prompt).toContain(meihuaResult.guaci);
    expect(prompt).toContain(meihuaResult.movingLineText);
  });

  it('應包含體用關係與判定依據', () => {
    expect(prompt).toContain(meihuaResult.tiyong.relation);
    expect(prompt).toContain(meihuaResult.tiyong.desc);
  });

  it('應包含互卦與變卦名稱', () => {
    expect(prompt).toContain(meihuaResult.hugua.name);
    expect(prompt).toContain(meihuaResult.biangua.name);
  });

  it('應包含禁止捏造的規則', () => {
    expect(prompt).toContain('絕不可杜撰');
    expect(prompt).toContain('唯一事實來源');
    expect(prompt).toContain('不可推測或編造');
  });

  it('應要求引用原文', () => {
    expect(prompt).toContain('引用');
  });

  it('應包含固定輸出格式與白話解讀段', () => {
    expect(prompt).toContain('## 白話解讀');
    expect(prompt).toContain('## 卦象直說');
    expect(prompt).toContain('## 關鍵提醒');
    expect(prompt).toContain('## 具體行動');
  });

  it('應包含字數限制', () => {
    expect(prompt).toMatch(/不超過\s*\d+\s*字/);
  });

  it('應包含使用者提問與情境', () => {
    expect(prompt).toContain('該不該接這份工作？');
    expect(prompt).toContain(scenarioLabel('career'));
  });

  it('無結果時應回傳空字串', () => {
    expect(buildMeihuaPrompt({ result: null, scenario: 'career' })).toBe('');
  });
});

describe('六爻 Prompt', () => {
  const prompt = buildLiuYaoPrompt({
    result: liuyaoResult, scenario: 'career', question: '這份 offer 要不要簽？'
  });

  it('應生成非空 Prompt', () => {
    expect(prompt).toBeTruthy();
    expect(prompt.length).toBeGreaterThan(200);
  });

  it('應包含卦名、宮位與五行', () => {
    expect(prompt).toContain(liuyaoResult.hexagram.name);
    expect(prompt).toContain(liuyaoResult.hexagram.palace);
    expect(prompt).toContain(liuyaoResult.hexagram.element);
  });

  it('應包含六爻完整資料', () => {
    for (const yao of liuyaoResult.yaoList) {
      expect(prompt).toContain(yao.stem + yao.branch);
      expect(prompt).toContain(yao.relative);
      expect(prompt).toContain(yao.beast);
    }
  });

  it('應包含世應與旬空', () => {
    expect(prompt).toContain(`世爻】第 ${liuyaoResult.hexagram.shi} 爻`);
    expect(prompt).toContain(`應爻】第 ${liuyaoResult.hexagram.ying} 爻`);
    expect(prompt).toContain(liuyaoResult.kong.join('、'));
  });

  it('應包含干支時間', () => {
    expect(prompt).toContain(liuyaoResult.dayGanZhi);
    expect(prompt).toContain(liuyaoResult.hourGanZhi);
  });

  it('應包含禁止捏造的規則', () => {
    expect(prompt).toContain('絕不可杜撰');
    expect(prompt).toContain('唯一事實來源');
  });

  it('應要求引用兩處原文', () => {
    expect(prompt).toContain('兩處');
  });

  it('應包含固定輸出格式與白話解讀段', () => {
    expect(prompt).toContain('## 白話解讀');
    expect(prompt).toContain('## 六爻直說');
    expect(prompt).toContain('## 關鍵提醒');
    expect(prompt).toContain('## 具體行動');
  });

  it('無結果時應回傳空字串', () => {
    expect(buildLiuYaoPrompt({ result: null, scenario: 'career' })).toBe('');
  });
});

describe('今日運勢 Prompt', () => {
  const prompt = buildDailyPrompt({
    persona: { mingStar: '紫微', mingStars: ['紫微', '天機'] },
    lunar: {
      lunarFullText: '丙午年十月廿七',
      yearGanZhi: '丙午', monthGanZhi: '己亥', dayGanZhi: '癸丑',
      term: '小雪', yi: ['嫁娶', '開市'], ji: ['動土']
    },
    vibe: { color: { name: '玄黑', desc: '沉穩' }, energy: '沉澱' },
    streak: 3
  });

  it('應生成非空 Prompt', () => {
    expect(prompt).toBeTruthy();
  });

  it('應包含命宮主星與幸運色', () => {
    expect(prompt).toContain('紫微');
    expect(prompt).toContain('玄黑');
  });

  it('應包含宜忌與節氣', () => {
    expect(prompt).toContain('小雪');
    expect(prompt).toContain('嫁娶');
    expect(prompt).toContain('動土');
  });

  it('應包含禁止捏造的規則', () => {
    expect(prompt).toContain('絕不可杜撰');
  });
});

describe('buildPrompt 自動分流', () => {
  it('liuyao 引擎應走六爻模板', () => {
    const p = buildPrompt({ engine: 'liuyao', result: liuyaoResult, scenario: 'career' });
    expect(p).toContain('## 六爻直說');
  });

  it('meihua 引擎應走梅花模板', () => {
    const p = buildPrompt({ engine: 'meihua', result: meihuaResult, scenario: 'career' });
    expect(p).toContain('## 卦象直說');
  });

  it('缺少引擎應回傳空字串', () => {
    expect(buildPrompt({ result: meihuaResult, scenario: 'career' })).toBe('');
  });
});

describe('幻覺檢測器', () => {
  it('回覆若含未授權卦名應被偵測到', () => {
    const allowed = [meihuaResult.hexagram.name, meihuaResult.hugua.name];
    const check = checkHallucination('這卦其實是既濟卦', allowed);
    expect(check.ok).toBe(false);
    expect(check.hallucinated).toContain('既濟');
  });

  it('回覆僅含授權卦名應通過', () => {
    const allowed = [meihuaResult.hexagram.name, meihuaResult.hugua.name];
    const check = checkHallucination(`這是${meihuaResult.hexagram.name}卦`, allowed);
    expect(check.ok).toBe(true);
    expect(check.hallucinated).toHaveLength(0);
  });

  it('空回覆應視為通過', () => {
    expect(checkHallucination('').ok).toBe(true);
    expect(checkHallucination(null).ok).toBe(true);
  });

  it('允許清單為空時，任何卦名都視為未授權', () => {
    const check = checkHallucination('乾卦', []);
    expect(check.ok).toBe(false);
    expect(check.hallucinated).toContain('乾');
  });
});

describe('場景標籤', () => {
  it('所有場景都應有中文說明', () => {
    const scenarios = ['career', 'love', 'consumption', 'health', 'study', 'general'];
    for (const s of scenarios) {
      expect(scenarioLabel(s)).toBeTruthy();
      expect(scenarioLabel(s).length).toBeGreaterThan(3);
    }
  });

  it('未知場景應有預設值', () => {
    expect(scenarioLabel('unknown')).toBeTruthy();
  });
});
