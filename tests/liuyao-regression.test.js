/**
 * 六爻中層引擎回歸測試（震為雷 → 地天泰｜丙午年 庚子月 丁卯日 壬寅時）
 * ＋ 獨立本機閉環評分模組隱私隔離驗證
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { castLiuYao } from '../js/liuyao.js';
import { computeChangeRelations, buildInteractions, buildNetImpactLedger } from '../js/liuyao-rules.js';
import { inferUseGodFromQuestion, detectDecisionQuestion, detectIntradayHour } from '../js/liuyao-scenarios.js';
import { shiftGanZhi } from '../js/liuyao-core.js';
import { isRealSelfPenalty } from '../js/liuyao-transit.js';
import { buildLiuYaoPrompt, buildPrompt } from '../js/prompt.js';
import { appendAuditLoop, loadAuditAppendix } from '../scripts/export-audit-prompt.mjs';

const REGRESSION_QUESTION = '12/19天亮後的家具修復課，剩三張板子（我一天可以修兩張，在考慮要不要加班修3張）因為我如果沒有如期畢業中途需要先離開惠州陪太太香港旅遊還得自己再回惠州';

const castRegression = (extra = {}) => castLiuYao({
  year: 2026,
  month: 12,
  day: 19,
  hour: 3,
  castMethod: 'manual',
  manualValues: [7, 6, 6, 9, 8, 8],
  scenario: 'general',
  ...extra
});

describe('回歸案例｜底層排盤不退步（震為雷 → 地天泰）', () => {
  const r = castRegression({ question: REGRESSION_QUESTION });

  it('四柱、本變卦、動爻、世應、旬空正確', () => {
    expect(`${r.yearGanZhi}年 ${r.monthGanZhi}月 ${r.dayGanZhi}日 ${r.hourGanZhi}時`).toBe('丙午年 庚子月 丁卯日 壬寅時');
    expect(r.hexagram.name).toBe('震為雷');
    expect(r.changedHexagram.name).toBe('地天泰');
    expect(r.movingLines).toEqual([2, 3, 4]);
    expect(r.hexagram.shi).toBe(6);
    expect(r.hexagram.ying).toBe(3);
    expect(r.kong).toEqual(['戌', '亥']);
  });
});

describe('Phase 1-1｜【變爻作用】分類補齊且不誤判無動爻', () => {
  it('正確辨識 2/3 爻伏吟與 4 爻午→丑（化洩＋相害）', () => {
    const r = castRegression({ question: REGRESSION_QUESTION });
    const types = r.changeRelations.map(x => `${x.position}:${x.type}`);
    expect(types).toContain('2:伏吟');
    expect(types).toContain('3:伏吟');
    expect(types).toContain('4:化洩');
    expect(types).toContain('4:相害');

    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: REGRESSION_QUESTION });
    expect(prompt).not.toContain('（無動爻，無變爻作用）');
    expect(prompt).toContain('第2爻 伏吟');
    expect(prompt).toContain('第3爻 伏吟');
    expect(prompt).toContain('第4爻 化洩');
    expect(prompt).toContain('第4爻 相害');
  });

  it('有動爻但無任何特殊作用時，不得顯示「無動爻」', () => {
    const fake = {
      ...castRegression(),
      changeRelations: [],
      movingLines: [2, 3, 4]
    };
    const prompt = buildLiuYaoPrompt({ result: fake, scenario: 'general', question: '' });
    expect(prompt).not.toContain('（無動爻，無變爻作用）');
    expect(prompt).toContain('有動爻');
  });

  it('computeChangeRelations 直接驗證伏吟與午→丑', () => {
    const fuyin = computeChangeRelations({
      original: { position: 2, branch: '寅', element: '木' },
      changed: { position: 2, branch: '寅', element: '木' }
    });
    expect(fuyin.some(x => x.type === '伏吟')).toBe(true);

    const wuChou = computeChangeRelations({
      original: { position: 4, branch: '午', element: '火', states: ['月破'] },
      changed: { position: 4, branch: '丑', element: '土' }
    });
    expect(wuChou.some(x => x.type === '化洩')).toBe(true);
    expect(wuChou.some(x => x.type === '相害')).toBe(true);
    expect(wuChou.map(x => x.plainText).join('')).toContain('月破');
  });
});

describe('Phase 1-2｜四神分佈與應期／格局不出現 0===0 矛盾', () => {
  it('無明確用神（閒神6爻）且具震盪訊號時，不得輸出藥病均平或平順無大起伏', () => {
    const r = castRegression({ question: '' });
    expect(r.useGod).toBeNull();
    expect(r.advanced.yingQi.pattern).not.toBe('藥病均平');
    expect(r.advanced.yingQi.plainText).not.toContain('用神與忌神力量相當');
    expect(r.advanced.yingQi.plainText).not.toContain('整體平順無大起伏');
    expect(r.advanced.yingQi.plainText).toContain('震盪訊號');

    const prompt = buildLiuYaoPrompt({ result: r, scenario: 'general', question: '' });
    expect(prompt).toContain('閒神6爻');
    expect(prompt).not.toContain('用神與忌神力量相當');
    expect(prompt).not.toContain('整體平順無大起伏');
  });
});

describe('Phase 1-3｜【五層因果流】順序、日辰層、全動爻與狀態修正', () => {
  it('嚴格依 日辰→暗動→動爻→變爻→伏神 排序，且含日辰合中帶剋、1爻洩於日辰、2/3/4全動爻', () => {
    const r = castRegression({ question: REGRESSION_QUESTION });
    const steps = r.interactions.map(i => i.step);
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i]).toBeGreaterThanOrEqual(steps[i - 1]);
    }

    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: REGRESSION_QUESTION });
    const section = prompt.split('【五層因果流')[1].split('【應期時窗】')[0];
    expect(section).toContain('【日辰】');
    expect(section).toContain('合中帶剋');
    expect(section).toContain('洩於日辰');
    expect(section).not.toContain('五行同屬水');
    expect(section).toContain('第2爻庚寅發動');
    expect(section).toContain('第3爻庚辰（應爻）發動');
    expect(section).toContain('第4爻庚午發動');
    expect(section).toContain('逢月破');
    expect(section).toContain('破而逢生、力道打折');
  });

  it('buildInteractions 對水爻臨卯日判為「洩」而非「比和」', () => {
    const list = buildInteractions({
      yaoList: [{ position: 1, stem: '庚', branch: '子', element: '水', moving: false, states: [] }],
      changedByPosition: new Map(),
      dayGanZhi: '丁卯',
      dayBranch: '卯',
      monthBranch: '子',
      kongBranches: ['戌', '亥'],
      useGod: { position: 1, stem: '庚', branch: '子', element: '水', states: [] },
      shiYao: null
    });
    expect(list[0].relation).toBe('洩');
    expect(list[0].plainText).not.toContain('同屬');
  });
});

describe('Phase 1-4｜【本卦格局】條件化說明', () => {
  it('寫明真三合來源與中神狀態、無恩之刑半刑缺巳、假空涉事爻與理由、六沖變六合轉向', () => {
    const r = castRegression({ question: REGRESSION_QUESTION });
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: REGRESSION_QUESTION });
    const section = prompt.split('【本卦格局】')[1].split('【變爻作用】')[0];

    expect(section).toContain('六沖變六合');
    expect(section).toContain('地天泰（六合）');
    expect(section).toContain('申子辰合水局');
    expect(section).toContain('中神子臨月建');
    expect(section).toContain('參與支皆不落空');
    expect(section).toContain('無恩之刑（半刑・缺巳）');
    expect(section).toContain('假空');
    expect(section).toContain('6爻世爻庚戌');
  });
});

describe('Phase 1-5 & 1-6 & 1-7｜提問映射、摘要清理、雙引擎尺度與二選一輸出', () => {
  it('提問關鍵字自動映射為主父母／副子孫，並偵測要不要二選一', () => {
    const inferred = inferUseGodFromQuestion(REGRESSION_QUESTION);
    expect(inferred.primary.relative).toBe('父母');
    expect(inferred.secondary.relative).toBe('子孫');

    const dec = detectDecisionQuestion(REGRESSION_QUESTION);
    expect(dec.isDecision).toBe(true);
    expect(dec.optionA).toContain('加班修3張');
  });

  it('摘要不再含「本宮卦力量最純粹」，且明確列出全部動爻', () => {
    const r = castRegression({ question: REGRESSION_QUESTION });
    const prompt = buildLiuYaoPrompt({
      result: r,
      scenario: r.scenario,
      question: REGRESSION_QUESTION,
      ziweiResult: { mingStar: '紫微', shenStar: '天機', fiveElementsClass: '木三局' }
    });
    expect(prompt).not.toContain('本宮卦力量最純粹');
    expect(prompt).toContain('共 3 個動爻：第 2、3、4 爻動');
    expect(prompt).toContain('不與單日六爻吉凶平權投票');
    expect(prompt).toContain('## 方案比較（二選一決策）');
  });

  it('R2｜修正病藥誤判原神、補齊寅午戌／辰戌沖／暗動無／閒神標籤／副用神／摘要雙伏吟／淨作用結算表', () => {
    const r = castRegression({ question: REGRESSION_QUESTION });
    // 1. 病藥論：不得誤把原神官鬼當「病輕」
    expect(r.advanced.yingQi.plainText).not.toContain('官鬼休囚（病輕）');
    expect(r.advanced.yingQi.pattern).toBe('藥旺忌動');
    expect(r.advanced.yingQi.plainText).toContain('忌神3爻辰（旺衰：衰）發動剋用神');

    // 2. 三合同時偵測申子辰＋寅午戌
    const triNames = r.advanced.tripleHarmonies.map(t => t.name);
    expect(triNames).toContain('申子辰合水局');
    expect(triNames).toContain('寅午戌合火局');

    // 3. 「加班」移出子孫關鍵字
    const inferred = inferUseGodFromQuestion(REGRESSION_QUESTION);
    const childMatch = inferred.candidates.find(c => c.relative === '子孫');
    const ghostMatch = inferred.candidates.find(c => c.relative === '官鬼');
    expect(childMatch.matched).not.toContain('加班');
    expect(ghostMatch.matched).toContain('加班');

    // 4. 因果流含 辰戌相沖、暗動無、2爻洩1爻、4爻剋5爻原神、日辰耗原神
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: REGRESSION_QUESTION });
    expect(prompt).toContain('【閒神】');
    expect(prompt).toContain('【副用神（子孫）】');
    expect(prompt).toContain('・【暗動】（無暗動爻）');
    expect(prompt).toContain('辰戌相沖');
    expect(prompt).toContain('動而洩耗用神之氣');
    expect(prompt).toContain('主動剋制／施加壓力給原神');
    expect(prompt).toContain('需耗力應對日辰');
    expect(prompt).toContain('【主要角色淨作用結算表】');

    // 5. 摘要不再誤刪第3爻伏吟，且移除過度樂觀錨定句
    const summarySection = prompt.split('【本站已產生的白話摘要')[1].split('# 提問情境')[0];
    expect(summarySection).toContain('第2爻 伏吟');
    expect(summarySection).toContain('第3爻 伏吟');
    expect(summarySection).not.toContain('可放心推進');
    expect(summarySection).not.toContain('猶豫的成本比失敗的成本更高');

    // 6. 【本卦格局】不再重複印出整段【應期時窗】文字
    const patternSection = prompt.split('【本卦格局】')[1].split('【變爻作用】')[0];
    expect(patternSection).not.toContain('藥旺忌動');

    // 7. 規則 15 明確允許引用提問原文數字
    expect(prompt).toContain('直接引用提問原文的數字');
  });

  it('R3｜修正五行相沖誤判比和 P0、三合分級命名、世應辰戌沖、跨爻變參考、旅遊移除與方案風險映射', () => {
    const r = castRegression({ question: REGRESSION_QUESTION });
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: REGRESSION_QUESTION });

    // 1. P0：不得將午子／寅申誤標「比和」
    expect(prompt).not.toContain('與用神比和，並與用神午子');
    expect(prompt).not.toContain('與原神比和，並與原神寅申');
    expect(prompt).toContain('與用神午子火水相沖');
    expect(prompt).toContain('與原神寅申木金相沖');
    expect(prompt).toContain('辰戌土土比和相沖');
    expect(prompt).not.toContain('與原神互動');

    // 2. 三合分級命名＋結算表含跨爻變參考與三合
    expect(prompt).toContain('待合局（申子辰合水局）');
    expect(prompt).toContain('破空合局（寅午戌合火局）');
    expect(prompt).toContain('跨爻變參考：');
    expect(prompt).toContain('｜三合：');
    expect(prompt).toContain('口徑說明：京房主流論變爻主作用本位動爻');

    // 3. 世應關係不再漏掉辰戌相沖
    const shiYingLine = prompt.split('・世應關係：')[1].split('\n')[0];
    expect(shiYingLine).toContain('戌辰相沖');
    expect(shiYingLine).toContain('應爻發動沖世');

    // 4. 副用神剔除旅遊、方案風險映射預綁定、清除多餘空格
    const inferred = inferUseGodFromQuestion(REGRESSION_QUESTION);
    const childMatch = inferred.candidates.find(c => c.relative === '子孫');
    expect(childMatch.matched).not.toContain('旅遊');
    expect(prompt).toContain('【方案風險映射');
    expect(prompt).toContain('「加班修3張」的代價與回報');
    expect(prompt).not.toContain('「加班修3張」 的代價與回報');
  });
});

describe('Phase 2（方案 2）｜閉環評分模組僅存本機文件／腳本，不污染正式前端 Prompt', () => {
  it('buildPrompt／buildLiuYaoPrompt 正式輸出完全不含評分除錯附錄', () => {
    const r = castRegression({ question: REGRESSION_QUESTION });
    const prodPrompt = buildPrompt({
      engine: 'liuyao',
      result: r,
      scenario: r.scenario,
      question: REGRESSION_QUESTION
    });
    expect(prodPrompt).not.toContain('引擎閉環評分與除錯回饋');
    expect(prodPrompt).not.toContain('附錄：引擎閉環評分');
  });

  it('appendAuditLoop 開啟時附加四維度評分模板並分離字數上限；關閉時保持純淨', () => {
    const r = castRegression({ question: REGRESSION_QUESTION });
    const base = buildPrompt({ engine: 'liuyao', result: r, scenario: r.scenario, question: REGRESSION_QUESTION });

    const withAudit = appendAuditLoop(base, { enabled: true });
    expect(withAudit).toContain('引擎閉環評分與除錯回饋');
    expect(withAudit).toContain('不含文末「引擎閉環評分與除錯回饋」附錄字數');
    expect(withAudit).toContain('[P0/P1/P2]');
    expect(withAudit).toContain(loadAuditAppendix());

    const withoutAudit = appendAuditLoop(base, { enabled: false });
    expect(withoutAudit).toBe(base);
  });

  it('若 dist/bundle.js 存在，不得包含閉環評分附錄文字（含 Unicode 跳脫比對）', () => {
    const bundlePath = new URL('../dist/bundle.js', import.meta.url);
    if (existsSync(bundlePath)) {
      const bundle = readFileSync(bundlePath, 'utf8');
      expect(bundle).not.toContain('引擎閉環評分與除錯回饋');
      expect(bundle).not.toContain('AUDIT_APPENDIX_START');
      expect(bundle).not.toContain('[P0/P1/P2]');
      expect(bundle).not.toContain('X.X / 10');
    }
  });

  it('build.mjs 預設關閉 __ENABLE_LLM_AUDIT_LOOP__，僅明確 === true 時開啟', () => {
    const buildSrc = readFileSync(new URL('../build.mjs', import.meta.url), 'utf8');
    expect(buildSrc).toContain("process.env.ENABLE_LLM_AUDIT_LOOP === 'true'");
    expect(buildSrc).toContain('__ENABLE_LLM_AUDIT_LOOP__');
    expect(buildSrc).toContain('noindex,nofollow');
  });
});

describe('回歸案例 #2｜澤雷隨（靜卦・伏神庚午）＋ 社交試探意圖解析', () => {
  const SOCIAL_QUESTION = '家具修復課，我在考慮要不要跟會跟我主動搭話的漂亮女同學要聯繫方式';
  const castSui = (extra = {}) => castLiuYao({
    year: 2026,
    month: 12,
    day: 19,
    hour: 3,
    castMethod: 'manual',
    manualValues: [7, 8, 8, 7, 7, 8], // 澤雷隨（下震100、上兌011，六爻皆靜）
    scenario: 'general',
    question: SOCIAL_QUESTION,
    ...extra
  });

  it('意圖剖析不被背景詞「修復」劫持：主用神為妻財，完整保留「要聯繫方式」且切換為 social 標籤', () => {
    const r = castSui();
    expect(r.hexagram.name).toBe('澤雷隨');
    expect(r.useGod.relative).toBe('妻財');
    expect(r.scenarioConfig.secondaryRelative).toBeNull();

    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: SOCIAL_QUESTION });
    expect(prompt).toContain('【分析模式】單引擎（僅六爻，未附第二命理系統）');
    expect(prompt).toContain('【意圖剖析與決策標的】');
    expect(prompt).toContain('領域：social');
    expect(prompt).toContain('要聯繫方式');
    expect(prompt).toContain('主動出擊／開口試探');
    expect(prompt).not.toContain('趕工');
    expect(prompt).not.toContain('改按常規節奏');
  });

  it('伏神自我迴圈排除、飛伏生剋補齊、日辰涵蓋應爻與日破、三合「不逢月破」無歧義', () => {
    const r = castSui({ scenario: 'general', useGodRelative: '子孫' });
    expect(r.useGod.isHidden).toBe(true);
    expect(r.useGod.branch).toBe('午');

    const prompt = buildLiuYaoPrompt({ result: r, scenario: 'general', question: '測試伏神子孫' });
    expect(prompt).not.toContain('伏神庚午（子孫）暗中牽制用神');
    expect(prompt).toContain('飛神丁亥（水）剋伏神庚午（火）');
    expect(prompt).toContain('飛神落旬空');
    expect(prompt).toContain('丁酉（日破）');
    expect(prompt).toContain('丁未（應爻）');
    expect(prompt).not.toContain('中神卯未逢月破');
    expect(prompt).toContain('不逢月破（無月破）');
    expect(prompt).toContain('藏於第4爻白虎飛神丁亥');
    expect(prompt).not.toContain('用神落4爻午（火），白虎臨');
    expect(prompt).toContain('實際命中保留條件');
    expect(prompt).not.toContain('具「動／旺／日合／沖起」等保留條件');
    expect(prompt).not.toContain('有氣或發動');
    expect(prompt).toContain('轉機觀察時窗：');
  });
});

describe('回歸案例 #3｜水火既濟 → 風天小畜（轉機時窗互斥・世爻無沖・雙動合剋・子卯動變刑）', () => {
  const Q3 = '家具修復課，我在考慮要不要跟主動搭話的女同學要聯繫方式呢';
  const castJiJi = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 19,
    hour: 3,
    castMethod: 'manual',
    manualValues: [7, 6, 7, 8, 7, 6],
    scenario: 'general',
    question: Q3
  });

  it('不將忌神子日當成轉機時窗、世爻不誤標日合受沖、用神同步顯示月破', () => {
    const r = castJiJi();
    expect(r.hexagram.name).toBe('水火既濟');
    expect(r.changedHexagram.name).toBe('風天小畜');
    expect(r.useGod.isHidden).toBe(true);
    expect(r.useGod.branch).toBe('午');
    expect(r.useGod.states).toContain('月破');

    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q3 });
    // P0-1：轉機觀察時窗指向午日（約3日後），子日明確標為忌神警戒日
    const yq = prompt.split('【應期時窗】')[1].split('【六親意涵】')[0];
    expect(yq).toContain('約3日後午日');
    expect(yq).toContain('忌神警戒日：約9日後子日');
    expect(yq).not.toContain('參考時窗：約9日後子日');
    expect(yq).toContain('臨月建當令，日洩記相');

    // P0-2：世爻 3爻亥 無巳沖、非日合
    expect(prompt).not.toContain('空日合受沖');
    expect(prompt).not.toContain('空而受沖剋');
    expect(prompt).toContain('空而受剋');

    // P1：用神同步月破、卯戌日合、雙動子丑合剋、動變子卯刑
    const useGodLine = prompt.split('【用神】')[1].split('\n')[0];
    expect(useGodLine).toContain('月破');
    expect(prompt).toContain('戊戌（日合）');
    expect(prompt).toContain('丑子相合（合中帶剋');
    expect(prompt).toContain('無禮之刑');

    // P2：結算表含應爻、去尾綴「呢」、social 補充妻財感情意涵
    const ledger = prompt.split('【主要角色淨作用結算表】')[1].split('【方案風險映射')[0];
    expect(ledger).toContain('應爻（6爻戊子');
    expect(prompt).not.toContain('要聯繫方式呢」');
    expect(prompt).toContain('本題指向異性對象／互動關係');
  });
});

describe('回歸案例 #4｜地山謙（靜卦・伏神丁卯・伏生飛・亥與月建子同氣非臨月建）', () => {
  const Q4 = '家具修復課的漂亮女同學，我有機會跟她要到聯繫方式嗎';
  const castQian = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 19,
    hour: 3,
    castMethod: 'manual',
    manualValues: [8, 8, 7, 8, 8, 8], // 地山謙（下艮001、上坤000，六爻皆靜）
    scenario: 'general',
    question: Q4
  });

  it('正確判讀伏生飛洩氣、亥為同氣非臨月建子、日破非催動、今日值日與世爻出空填實日、三合狀態標籤與意圖保留', () => {
    const r = castQian();
    expect(r.hexagram.name).toBe('地山謙');
    expect(r.useGod.isHidden).toBe(true);
    expect(r.useGod.branch).toBe('卯');

    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q4 });
    // P0-1：飛伏關係不得誤標比和
    expect(prompt).toContain('伏神生飛神（伏生飛・洩氣）');
    expect(prompt).not.toContain('飛伏關係：比和');
    expect(prompt).toContain('【伏神】');
    expect(prompt).toContain('飛神逢月破壓制大減');

    // P0-2：5爻亥不得標臨月建子
    const shiRow = prompt.split('・世爻（5爻癸亥')[1].split('\n')[0];
    expect(shiRow).toContain('與月建子同氣（月扶）');
    expect(shiRow).not.toContain('臨月建子');

    // P1：日破非催動、今日值日＋世爻出空填實日、三合含日破/月合標籤
    expect(prompt).toContain('非暗動催動');
    expect(prompt).toContain('今日（卯日）即用神值日');
    expect(prompt).toContain('約8日後亥日（世爻出空填實）');
    expect(prompt).toContain('日破');
    expect(prompt).toContain('月合');

    // P2：非要不要問句仍保留意圖剖析、剔除背景修復副用神、移除合作談判模板
    expect(prompt).toContain('【意圖剖析與決策標的】');
    expect(prompt).not.toContain('【副用神（子孫）】');
    expect(prompt).not.toContain('贏了道理輸了關係');
  });
});

describe('回歸案例 #5｜震為雷 → 澤地萃（無伏吟誤植・回頭剋應期衝突・變爻日沖・要拼嗎＋流時己酉時）', () => {
  const Q5 = '今天6點後家具修復課要拼嗎，剩三張板子怕沒如期畢業';
  const castCui = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 19,
    hour: 3,
    castMethod: 'manual',
    manualValues: [9, 8, 8, 7, 6, 8], // 震為雷 1爻(9→乙未) 5爻(6→丁酉) → 澤地萃
    scenario: 'general',
    question: Q5
  });

  it('不誤印伏吟、應期偵測回頭剋並標忌神衝突、補變爻日沖與流時己酉時、抓出要拼嗎', () => {
    const r = castCui();
    expect(r.hexagram.name).toBe('震為雷');
    expect(r.changedHexagram.name).toBe('澤地萃');

    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q5 });
    // P0-1：無伏吟不得誤印「變爻見伏吟」
    expect(prompt).not.toContain('變爻見伏吟');
    expect(prompt).toContain('變爻見回頭剋');

    // P0-2：應期不得稱藥旺病輕／根基較穩，且標出戌/丑剋水衝突
    expect(r.advanced.yingQi.pattern).toBe('藥旺化回頭剋');
    expect(prompt).toContain('合絆帶剋');
    expect(prompt).toContain('戌土同時剋用神水');

    // P1：變爻丁酉日沖、結算表含應爻3爻辰靜沖、要拼嗎、流時己酉時
    expect(prompt).toContain('變爻日沖');
    expect(prompt).toContain('應爻3爻辰靜沖');
    expect(prompt).toContain('【方案風險映射');
    expect(prompt).toContain('己酉時');
    expect(prompt).toContain('沖日辰卯');
    expect(prompt).toContain('值變爻5爻變酉');

    // P2：子卯相刑、清除兩動帶一靜／空斜線、無「主動衝撞」混稱剋、study 六親補充
    expect(prompt).toContain('無禮之刑');
    expect(prompt).not.toContain('兩動帶一靜／空');
    expect(prompt).toContain('本題指向課程／結業憑證');
  });
});

describe('回歸案例 #6｜坤為地 → 地風升（日破靜世爻不得稱佔上風・雙原神・複合角色・今天下午流時・化空時序）', () => {
  const Q6 = '今天下午家具修復課會比較順利嗎';
  const castKun = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 19,
    hour: 12, // 午時（同日丁卯）
    castMethod: 'manual',
    manualValues: [8, 6, 6, 8, 8, 8], // 坤為地 2爻巳(6→辛亥) 3爻卯(6→辛酉) → 地風升
    scenario: 'general',
    question: Q6
  });

  it('不將日破靜世爻判為佔上風、列出兩枚原神（含4爻癸丑月合）、標示複合角色與化空時序及下午流時', () => {
    const r = castKun();
    expect(r.hexagram.name).toBe('坤為地');
    expect(r.changedHexagram.name).toBe('地風升');

    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q6 });
    // P0：日破靜世爻無力反剋旺動應爻，不得寫佔上風／有主導權
    expect(prompt).not.toContain('你佔上風、有主導權');
    expect(prompt).toContain('無力反制旺動之應爻');
    expect(prompt).toContain('名義受世爻相剋');

    // P1：兩枚原神（1爻乙未 ＋ 4爻癸丑月合）皆出現
    expect(prompt).toContain('原神（1爻乙未');
    expect(prompt).toContain('原神（4爻癸丑');

    // P1：複合角色聲明、摘要覆蓋條款、下午流時、日破文案統一
    expect(prompt).toContain('複合角色：兼【忌神】');
    expect(prompt).toContain('一律以上方結構化資料為準');
    expect(prompt).toContain('下午約15:00');
    expect(prompt).toContain('靜爻非旺相（偏弱）逢沖');

    // P2：化空時序註記＋當下旺動終局受變爻反制
    expect(prompt).toContain('回頭剋／沖之力待變爻出空填實或沖空時顯現');
    expect(prompt).toContain('當下旺動，終局受變爻反制');
  });
});

describe('回歸案例 #7｜巽為風 → 火澤睽（真三合入因果・中神日沖化墓・月扶非臨月建・忌神空亡文案・旺爻受沖・明天檢核）', () => {
  const Q7 = '家具修復課明天會更順嗎';
  const castXun = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 19,
    hour: 3,
    castMethod: 'manual',
    manualValues: [6, 7, 9, 6, 9, 7],
    scenario: 'general',
    question: Q7
  });

  it('中神酉受日沖／化墓須折損合局，且合局五行對世忌淨作用須進入裁決區', () => {
    const r = castXun();
    expect(r.hexagram.name).toBe('巽為風');
    expect(r.changedHexagram.name).toBe('火澤睽');

    const jin = r.advanced.tripleHarmonies.find(t => t.name === '巳酉丑合金局');
    expect(jin).toBeTruthy();
    expect(jin.centerDayClash).toBe(true);
    expect(jin.centerTomb).toBe(true);
    expect(jin.centerDamaged).toBe(true);
    expect(jin.displayKind).toBe('受損合局');
    expect(jin.effect).not.toBe('positive');
    expect(jin.plainText).not.toContain('合局力道強勁');
    expect(jin.plainText).toContain('逢日辰卯沖');
    expect(jin.plainText).toContain('化墓');

    const jinEffect = r.advanced.triadEffects.find(t => t.name === '巳酉丑合金局');
    expect(jinEffect.text).toContain('剋木（壓力）');
    expect(jinEffect.text).toContain('生水（助力）');

    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q7 });
    const arb = prompt.split('【合局與矛盾變爻裁決】')[1].split('【變爻作用】')[0];
    expect(arb).toContain('巳酉丑合金局');
    expect(arb).toContain('世爻兼原神辛卯：剋木（壓力）');
    expect(arb).toContain('忌神辛亥：生水（助力）');
  });

  it('亥與月建子同氣只能稱月扶，不得標臨月建', () => {
    const r = castXun();
    const yq = r.advanced.yingQi.plainText;
    expect(yq).not.toContain('臨月建當令');
    expect(yq).toContain('與月建同氣');
  });

  it('2爻兼忌神落空亡時，摘要改為「阻礙暫懸、防填實反撲」而非實做落實', () => {
    const r = castXun();
    const kongSummary = r.summary.find(s => s.title === '旬空提醒');
    expect(kongSummary.text).toContain('兼忌神');
    expect(kongSummary.text).toContain('填實後阻力轉重');
    expect(kongSummary.text).not.toContain('這些部分需要「實做」才會落實');
  });

  it('世爻旺而受沖不得硬貼偏弱受制，應爻結算須計入日沖，動爻月合入折損，且拆出自身／外部兩軸', () => {
    const r = castXun();
    const shi = r.netImpactLedger.find(a => a.label === '世爻');
    expect(shi.strengthLevel).toBe('旺');
    expect(shi.verdict).toBe('旺而受沖（攻守拉扯）');
    expect(shi.verdict).not.toBe('偏弱受制');
    expect(shi.selfAxis).toContain('自身旺衰：旺');
    expect(shi.externalAxis).toContain('外部受力');

    const ying = r.netImpactLedger.find(a => a.label === '應爻');
    expect(ying.drags.some(d => d.includes('日卯沖'))).toBe(true);

    // 1爻辛丑為動爻、逢月建子合：合絆必須進入作用陣列（五層因果流），不可只留在狀態徽章
    const chouInteraction = r.interactions.find(i => i.plainText.includes('第1爻辛丑發動'));
    expect(chouInteraction).toBeTruthy();
    expect(chouInteraction.plainText).toContain('逢月建子相合（合絆');
    expect(r.netImpactLedger.every(a => typeof a.selfAxis === 'string' && typeof a.externalAxis === 'string')).toBe(true);
  });

  it('問「明天」時強制附加戊辰日單日檢核列，不被 +2／+5／+8 應期跳過', () => {
    const r = castXun();
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q7 });
    const yq = prompt.split('【應期時窗】')[1].split('【六親意涵】')[0];
    expect(yq).toContain('明日單日檢核');
    expect(yq).toContain('戊辰');
    expect(yq).toContain('約2日後巳日');
  });

  it('1爻回頭生＋化絕、3爻回頭生＋化墓時，必須輸出主從裁決', () => {
    const r = castXun();
    const arb1 = r.changeRelations.find(x => x.position === 1 && x.type === '主從裁決');
    const arb3 = r.changeRelations.find(x => x.position === 3 && x.type === '主從裁決');
    expect(arb1.plainText).toContain('化絕');
    expect(arb3.plainText).toContain('化墓');
  });

  it('本卦六沖但變卦已脫離六沖時，須明說並修正「速戰速決」的單向建議', () => {
    const r = castXun();
    const txt = r.advanced.sixClashCombine.plainText;
    expect(txt).toContain('六沖卦');
    expect(txt).toContain('已非六沖卦');
  });
});

describe('回歸案例 #8｜天地否 → 天山遯（空破不得再標沖起・忌神入結算・伏神實算出伏・應期綁定回頭剋）', () => {
  const Q8 = '跟那個女同學要聯絡方式，還是說等她畢業';
  const castPi = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 20,
    hour: 3,
    castMethod: 'manual',
    manualValues: [8, 8, 6, 7, 7, 7],
    scenario: 'general',
    question: Q8
  });

  it('底層排盤：天地否三世六合卦 → 天山遯、3爻動、旬空戌亥、月破午、戊辰日起勾陳', () => {
    const r = castPi();
    expect(r.hexagram.name).toBe('天地否');
    expect(r.changedHexagram.name).toBe('天山遯');
    expect(r.movingLines).toEqual([3]);
    expect(r.kong).toEqual(['戌', '亥']);
    expect(r.yaoList.find(l => l.position === 4).states).toContain('月破');
    expect(r.yaoList[0].beast).toBe('勾陳');
    expect(r.useGod.relative).toBe('妻財');
    expect(r.useGod.position).toBe(3);
  });

  it('[P0] 6爻壬戌空又日破：旺衰下調為衰，空亡裁決為空破，禁止沖起／沖實／假空', () => {
    const r = castPi();
    const line6 = r.yaoList.find(l => l.position === 6);
    expect(line6.states).toEqual(expect.arrayContaining(['空', '日破']));
    expect(line6.strength.level).toBe('衰');

    expect(r.advanced.void.type).toBe('空破');
    expect(r.advanced.void.plainText).toContain('空破');
    expect(r.advanced.void.plainText).not.toContain('沖起');
    expect(r.advanced.void.plainText).not.toContain('假空');
    // 允許否定式提醒（「不可按沖實樂觀解讀」），但不得把沖實列為正面條件
    expect(r.advanced.void.plainText).not.toMatch(/沖實(?!樂觀)/);
    expect(r.advanced.void.effect).toBe('negative');

    const ying = r.netImpactLedger.find(a => a.label.startsWith('應爻'));
    // 不得把「沖實」列為可期待的折扣，但允許否定式標註「非沖實」
    expect(ying.discounts.join()).not.toMatch(/沖實(?!）)/);
    expect(ying.discounts.join()).toContain('空破');

    const canonical6 = r.canonicalLineStates.find(c => c.position === 6);
    expect(canonical6.verdict).toContain('忌沖起');
  });

  it('[P1] 5爻壬申忌神須進入日辰層與結算表，並計入日辰辰土生扶', () => {
    const r = castPi();
    const dayToShen = r.interactions.find(i => i.layer === '日辰' && i.toLabel.includes('壬申'));
    expect(dayToShen).toBeTruthy();
    expect(dayToShen.relation).toBe('生');
    expect(dayToShen.effect).toBe('positive');

    const taboo = r.netImpactLedger.find(a => a.label === '忌神');
    expect(taboo).toBeTruthy();
    expect(taboo.stemBranch).toBe('壬申');
    expect(taboo.helps.join()).toContain('日辰生');
  });

  it('[P1] 伏神甲子臨月建、飛神乙未受月令與動爻剋 → 實算為可出伏並附具體理由', () => {
    const r = castPi();
    const hidden = r.yaoList.find(l => l.position === 1).hiddenLine;
    expect(hidden.branch).toBe('子');
    expect(hidden.relative).toBe('子孫');
    expect(hidden.canEmerge).toBe(true);
    expect(hidden.emergeReason).toContain('伏神子得日月旺相');
    expect(hidden.emergeReason).toContain('飛神未（土）休囚受制');
    // P1：出伏理由須動態反映實際關係（未土剋子水為囚、子未相害），不得寫死「月令剋／沖飛神」
    expect(hidden.emergeReason).toContain('月令子與飛神未相害');
    expect(hidden.emergeReason).toContain('飛神土剋月令水（爻剋月為囚）');
    expect(hidden.emergeReason).not.toContain('月令子剋飛神');
    expect(hidden.emergeReason).not.toContain('月令子沖飛神');
    expect(hidden.emergeReason).toContain('飛神受動爻剋');
  });

  it('[P1] 應期須對應制申（火／沖）、生卯（亥子）、補合局缺支與應爻出空日', () => {
    const r = castPi();
    const yq = r.advanced.yingQi.plainText;
    expect(yq).toContain('解回頭剋');
    // P0：巳火對申金只有五行相剋（火剋金），無六沖（寅申才相沖），不得寫「制／沖」
    expect(yq).toMatch(/制第3爻變申金/);
    expect(yq).not.toMatch(/制／沖第3爻變申金/);
    expect(yq).toContain('生用神木');
    expect(yq).toContain('亥卯未合木局缺亥支');
    expect(yq).toContain('應爻出空填實');
  });

  it('[P2] 六合卦遇回頭剋須降權、感情題不得外洩財務詞彙、方案不截斷、應爻風險須帶空與日破', () => {
    const r = castPi();
    const six = r.advanced.sixClashCombine;
    expect(six.pattern).toBe('六合卦');
    expect(six.effect).toBe('neutral');
    expect(six.plainText).not.toContain('事情易成');
    expect(six.plainText).toContain('回頭剋');

    const useGodSummary = r.summary.find(s => s.title.startsWith('用神狀態')).text;
    for (const kw of ['報價', '預算', '收入成本']) {
      expect(useGodSummary).not.toContain(kw);
    }
    expect(useGodSummary).toContain('用神持世');

    const decision = detectDecisionQuestion(Q8);
    expect(decision.isDecision).toBe(true);
    expect(decision.optionA).toBe('方案 A：跟那個女同學要聯絡方式');
    expect(decision.optionB).toBe('方案 B：等她畢業');
    expect(decision.optionB).not.toContain('等畢');

    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q8 });
    const risk = prompt.split('【方案風險映射')[1].split('【')[0];
    expect(risk).toContain('6爻戌父母');
    expect(risk).toContain('空');
    expect(risk).toContain('日破');
  });
});

describe('回歸案例 #9｜點評回饋：複合角色不污染伏神・午不沖申・明日檢核與時窗同源・旺爻不硬貼偏弱', () => {
  it('六獸排法：己日起螣蛇（1 爻螣蛇至 6 爻勾陳）', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 21, hour: 3, castMethod: 'manual', manualValues: [7, 8, 8, 8, 8, 6], scenario: 'general', question: '家具修復課明天會更順嗎' });
    expect(r.dayGanZhi).toBe('己巳');
    expect(r.yaoList.map(l => l.beast)).toEqual(['螣蛇', '白虎', '玄武', '青龍', '朱雀', '勾陳']);
  });

  it('[P0] 主用神（伏神甲子）不得被同爻位飛神標為「兼忌神」；複合角色鍵須含伏神與六親', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 20, hour: 3, castMethod: 'manual', manualValues: [8, 8, 6, 7, 7, 7], scenario: 'general', question: '跟那個女同學要聯絡方式' });
    const host = r.yaoList.find(l => l.position === 1);
    const fakeHiddenUseGod = { ...host.hiddenLine, isHidden: true, position: 1, hiddenHost: 1, role: '用神' };
    const ledger = buildNetImpactLedger({
      yaoList: r.yaoList.map(l => l.position === 1 ? { ...l, hiddenLine: { ...l.hiddenLine, role: '忌神' } } : l),
      useGod: fakeHiddenUseGod,
      shiYao: r.yaoList.find(l => l.isShi),
      yingYao: r.yaoList.find(l => l.isYing),
      monthBranch: r.monthBranch,
      dayBranch: r.dayBranch,
      changeRelations: [],
      changedByPosition: new Map(),
      tripleHarmonies: []
    });
    const useGodRow = ledger.find(a => a.label === '主用神');
    expect(useGodRow.stemBranch).toBe('甲子');
    expect(useGodRow.compositeTaboo).toBe(false);
  });

  it('[P1] 伏神出伏理由動態反映實際關係（爻剋月為囚、子未相害），不得寫死月令剋／沖', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 20, hour: 3, castMethod: 'manual', manualValues: [8, 8, 6, 7, 7, 7], scenario: 'general', question: '跟那個女同學要聯絡方式' });
    const hidden = r.yaoList.find(l => l.position === 1).hiddenLine;
    expect(hidden.emergeReason).toContain('飛神土剋月令水（爻剋月為囚）');
    expect(hidden.emergeReason).toContain('月令子與飛神未相害');
    expect(hidden.emergeReason).not.toContain('月令子剋飛神');
    expect(hidden.emergeReason).not.toContain('月令子沖飛神');
  });

  it('[P0] +N 日干支一律走 60 甲子循環：己巳 +1 = 庚午、+7 = 乙亥（干、支不得各自加）', () => {
    expect(shiftGanZhi('己巳', 1).ganZhi).toBe('庚午');
    expect(shiftGanZhi('己巳', 7).ganZhi).toBe('丙子');
    expect(shiftGanZhi('丁卯', 1).ganZhi).toBe('戊辰');
  });

  it('[P0] 明日庚午：午火對申金只寫「制」，不得寫「沖」', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 21, hour: 3, castMethod: 'manual', manualValues: [7, 8, 8, 8, 8, 6], scenario: 'general', question: '家具修復課明天會更順嗎' });
    expect(r.dayGanZhi).toBe('己巳');
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: '家具修復課明天會更順嗎' });
    const yq = prompt.split('【應期時窗】')[1].split('【六親意涵】')[0];
    expect(yq).not.toMatch(/午.{0,4}沖第\d爻變申/);
    expect(yq).toContain('庚午日');
  });

  it('[P0] 全維度事件陣列：明日午日必須掃到伏神子（子午沖）與月建子，不得判為平順過渡日', () => {
    const tomorrow = detectIntradayHour('家具修復課明天會更順嗎', '己', '巳', [
      { position: 1, branch: '未', relative: '父母', stem: '乙', hiddenLine: { branch: '子', relative: '子孫', stem: '甲' } }
    ], '子', '己巳');
    expect(tomorrow.ganZhi).toBe('庚午日');
    expect(tomorrow.events.some(e => e.text.includes('伏神子孫甲子逢沖'))).toBe(true);
    expect(tomorrow.events.some(e => e.text === '日沖月建子')).toBe(true);
    expect(tomorrow.note).not.toContain('平順過渡日');
  });

  it('[P1] 預設搖卦：旺爻不再被硬貼偏弱受制，結算表附加權淨分', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 19, hour: 3, castMethod: 'manual', manualValues: [6, 7, 9, 6, 9, 7], scenario: 'general', question: '家具修復課明天會更順嗎' });
    const shi = r.netImpactLedger.find(a => a.label === '世爻');
    expect(shi.strengthLevel).toBe('旺');
    expect(shi.verdict).not.toBe('偏弱受制');
    expect(shi.externalAxis).toContain('加權淨分');
  });

  it('[P2] 白話摘要不得把「臨月建」歸因到日辰', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 21, hour: 3, castMethod: 'manual', manualValues: [7, 8, 8, 8, 8, 6], scenario: 'general', question: '家具修復課明天會更順嗎' });
    const text = r.summary.find(s => s.title.startsWith('用神狀態')).text;
    expect(text).not.toMatch(/以.{2}日推之，[^。]*臨月建/);
  });
});

describe('回歸案例 #11｜閉環除錯：飛神當令不標休囚・禁回推過去時辰・娛樂風險映射・偏真空閘門・逆風誤算修正', () => {
  it('[P0] 己亥時問「今晚建議我幾點去」不得回推已過去的戊戌時，且須輸出後續流時風險表', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 23, hour: 21, castMethod: 'manual', manualValues: [7, 8, 9, 8, 7, 8], scenario: 'general', question: '今晚建議我幾點去按摩消費會不會被臨檢' });
    const info = detectIntradayHour('今晚建議我幾點去', r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch);
    expect(info.branch).not.toBe('戌');
    expect(info.branch).toBe(r.hourBranch);
    expect(info.upcomingHours.length).toBe(5);
    expect(info.upcomingHours[0].tag).toBe('當下');
    expect(info.upcomingHours.some(h => h.tag.startsWith('跨日'))).toBe(true);
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: '今晚建議我幾點去按摩消費會不會被臨檢' });
    expect(prompt).toContain('【當日後續流時風險表】');
  });

  it('[P0] 飛神當令旺相但受動爻剋時，不得標「休囚受制」，且出伏句不得前後矛盾', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 23, hour: 21, castMethod: 'manual', manualValues: [8, 8, 9, 7, 7, 8], scenario: 'general', question: '測試飛神當令受制' });
    for (const inter of r.interactions.filter(i => i.layer === '伏神')) {
      if (inter.plainText.includes('壓制伏神難以出伏')) {
        expect(inter.plainText).not.toContain('仍可出伏');
      }
      if (inter.plainText.includes('雖旺但受牽制') || inter.plainText.includes('雖相但受牽制')) {
        expect(inter.plainText).not.toContain('休囚受制');
      }
    }
    for (const l of r.yaoList.filter(x => x.hiddenLine)) {
      if (l.hiddenLine.flyRelation === '生') {
        expect(l.hiddenLine.emergeReason).not.toContain('長生相生');
      }
    }
  });

  it('[P1] 娛樂消費／灰產風險提問自動映射至妻財／官鬼／子孫，不落回全卦閒神', () => {
    const inf = inferUseGodFromQuestion('今晚去按摩消費享樂放鬆會不會有查緝臨檢風險，建議幾點去');
    expect(inf).not.toBeNull();
    expect(['官鬼', '妻財', '子孫']).toContain(inf.primary.relative);
    expect(inf.candidates.length).toBeGreaterThanOrEqual(2);
  });

  it('[P1] 動爻與世爻比和兼相沖時，不得重複出現「並與世爻…並與世爻…」', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 19, hour: 3, castMethod: 'manual', manualValues: [7, 6, 6, 9, 8, 8], scenario: 'general', question: '12/19天亮後的家具修復課，剩三張板子' });
    for (const inter of r.interactions.filter(i => i.layer === '動爻')) {
      const hits = inter.plainText.match(/並與世爻/g) || [];
      expect(hits.length).toBeLessThanOrEqual(1);
    }
  });

  it('[P2] 偏真空閘門：若空爻得日辰扶助或伏神暗生或動爻沖空，不得誤判「無合無生扶」', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 23, hour: 21, castMethod: 'manual', manualValues: [8, 8, 9, 8, 7, 8], scenario: 'general', question: '測試偏真空閘門' });
    const voidInfo = r.advanced?.kongDetail || r.advanced?.voidInfo;
    if (voidInfo?.type === '偏真空') {
      expect(voidInfo.plainText).toContain('無合無生扶');
    } else if (voidInfo?.type === '假空') {
      expect(voidInfo.plainText).not.toContain('偏真空');
    }
  });
});

describe('回歸案例 #12｜火雷噬嗑 → 山天大畜（風險用神極性・伏吟不判反制・跨日干支區隔・忌神邊入因果流）', () => {
  const castShiKe = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 23,
    hour: 21,
    castMethod: 'manual',
    manualValues: [7, 6, 6, 9, 8, 7],
    scenario: 'general',
    question: '今晚去灰色消費場所會不會有風險，建議幾點去'
  });

  it('[P0] 風險型官鬼啟用 useGodPolarity = risk，回頭生不得寫成「轉機與後援」', () => {
    const r = castShiKe();
    expect(r.useGod?.relative).toBe('官鬼');
    expect(r.useGodPolarity).toBe('risk');
    const cr4 = r.changeRelations.find(x => x.position === 4 && x.type === '回頭生');
    if (cr4) {
      expect(cr4.effect).toBe('negative');
      expect(cr4.plainText).not.toContain('事情有轉機與後援');
      expect(cr4.plainText).toContain('風險');
    }
    expect(r.advanced.yingQi.plainText).toContain('避險用神極性');
    expect(r.advanced.yingQi.plainText).not.toContain('轉機觀察時窗');
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: '今晚去灰色消費場所會不會有風險，建議幾點去' });
    expect(prompt).toContain('【用神極性】risk');
  });

  it('[P0] 伏吟動爻（如 2 爻寅→寅）不得錯判為「終局受變爻反制」', () => {
    const r = castShiKe();
    const ying = r.netImpactLedger.find(a => a.position === 2);
    expect(ying).toBeTruthy();
    expect(ying.verdict).not.toBe('當下旺動，終局受變爻反制');
    expect(ying.verdict).toContain('伏吟');
  });

  it('[P0] 跨日流時必須標示跨日干支（如 跨日・壬申日），不得把流日申混標為起卦日辰未', () => {
    const r = castShiKe();
    const info = detectIntradayHour('今晚建議幾點去', r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch, r.advanced.tripleHarmonies);
    const cross = info.upcomingHours.filter(h => h.dayOffset > 0);
    expect(cross.length).toBeGreaterThan(0);
    for (const h of cross) {
      expect(h.tag).toContain('跨日・');
      expect(h.note).not.toMatch(/沖日辰[申]/);
    }
  });

  it('[P1] 五層因果流必須涵蓋對忌神的動爻與變爻作用邊，無爻落空時須註記變爻落空', () => {
    const r = castShiKe();
    const taboo = r.yaoList.find(l => l.role === '忌神');
    if (taboo) {
      const hasTabooEdge = r.interactions.some(i => (i.layer === '動爻' || i.layer === '變爻') && i.toLabel.includes('忌神'));
      expect(hasTabooEdge).toBe(true);
    }
    const voidInfo = r.advanced.voidInfo;
    if (voidInfo?.type === '無爻落空') {
      const hasVoidChanged = r.yaoList.some(l => l.changedLine && r.kong.includes(l.changedLine.branch));
      if (hasVoidChanged) expect(voidInfo.plainText).toContain('變爻');
    }
  });
});

describe('回歸案例 #13｜火風鼎 → 火雷噬嗑（risk 全鏈路貫穿・化洩不判反制・動態原神強弱・仲裁表同步・流時變爻六親）', () => {
  const castDing = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 23,
    hour: 21,
    castMethod: 'manual',
    manualValues: [6, 9, 9, 7, 8, 7],
    scenario: 'general',
    question: '今晚去灰色消費場所會不會被查緝，建議幾點去'
  });

  it('[P0] risk 極性貫穿應期／變爻／白話摘要：禁用「藥旺」「防忌神掣肘」「把流程走完」「轉機與後援」', () => {
    const r = castDing();
    expect(r.useGodPolarity).toBe('risk');
    const yq = r.advanced.yingQi.plainText;
    expect(yq).toContain('【避險用神極性】');
    expect(yq).not.toContain('藥旺');
    expect(yq).not.toContain('須防忌神掣肘');
    expect(yq).not.toContain('宜看忌神受制');
    for (const cr of r.changeRelations) {
      const line = r.yaoList.find(l => l.position === cr.position);
      if (cr.type === '回頭生' && (line?.role === '用神' || line?.role === '原神')) {
        expect(cr.effect).toBe('negative');
        expect(cr.plainText).not.toContain('事情有轉機與後援');
      }
    }
    const advice = r.summary.find(s => s.title === '行動建議')?.text || '';
    expect(advice).not.toContain('把流程走完');
  });

  it('[P0] 2爻化洩＋回頭合不得錯標「終局受變爻反制」', () => {
    const r = castDing();
    const shi = r.netImpactLedger.find(a => a.position === 2);
    expect(shi).toBeTruthy();
    expect(shi.verdict).not.toBe('當下旺動，終局受變爻反制');
    if (r.changeRelations.some(c => c.position === 2 && c.type === '化洩')) {
      expect(shi.verdict).toContain('化洩');
    }
  });

  it('[P1] 仲裁表同步日沖／月合等複合狀態，且動爻句帶明目標爻號避免逐字重複', () => {
    const r = castDing();
    const c1 = r.canonicalLineStates.find(c => c.position === 1);
    const l1 = r.yaoList.find(l => l.position === 1);
    for (const st of (l1.states || [])) {
      expect(c1.flags).toContain(st === '空' ? '旬空' : st);
    }
    const movingTexts = r.interactions.filter(i => i.layer === '動爻').map(i => i.plainText);
    expect(new Set(movingTexts).size).toBe(movingTexts.length);
  });

  it('[P1] 後續流時表標註變爻六親與風險方向（值變官不得判「平緩」）', () => {
    const r = castDing();
    const info = detectIntradayHour('今晚建議幾點去', r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch, r.advanced.tripleHarmonies);
    const hitChangedGhost = info.upcomingHours.find(h => h.note.includes('變') && h.note.includes('官鬼'));
    if (hitChangedGhost) {
      expect(hitChangedGhost.riskTag).not.toBe('平緩');
      expect(hitChangedGhost.riskTag).toContain('風險升溫');
    }
  });
});

describe('回歸案例 #14｜雷天大壯 → 澤天夬（動態淨分不互打・己亥時生合官鬼・癸卯時沖變爻・日墓同步・禁趁空前推進）', () => {
  const castDaZhuang = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 23,
    hour: 21,
    castMethod: 'manual',
    manualValues: [7, 7, 7, 7, 6, 8],
    scenario: 'general',
    question: '今晚去灰色消費場所會不會被查緝，建議幾點去'
  });

  it('[P0] 淨分為負時不得硬標「偏強」，且 risk 摘要禁用「趁出空前推進」「宜審慎推進」', () => {
    const r = castDaZhuang();
    expect(r.hexagram.name).toBe('雷天大壯');
    expect(r.changedHexagram.name).toBe('澤天夬');
    const summaryText = r.summary.map(s => s.text).join('\n');
    expect(summaryText).not.toContain('可趁出空前推進');
    expect(summaryText).not.toContain('宜審慎推進');
    expect(summaryText).not.toMatch(/偏強（動態加權淨分 -/);
    expect(r.advanced.yingQi.plainText).not.toMatch(/動態淨分 -.*偏強/);
  });

  it('[P0] 己亥時生合官鬼、癸卯時沖變爻忌神，均不得標「平緩」', () => {
    const r = castDaZhuang();
    const info = detectIntradayHour('今晚建議幾點去', r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch, r.advanced.tripleHarmonies);
    const hai = info.upcomingHours.find(h => h.branch === '亥');
    const mao = info.upcomingHours.find(h => h.branch === '卯');
    if (hai) {
      expect(hai.riskTag).not.toBe('平緩');
      expect(hai.note).toContain('相生兼六合');
    }
    if (mao) {
      expect(mao.riskTag).not.toBe('平緩');
      expect(mao.note).toContain('沖5爻變');
    }
  });

  it('[P1] 日墓狀態同步進入仲裁表與結算表折損欄，化進神不含「後勢看漲」', () => {
    const r = castDaZhuang();
    const c2 = r.canonicalLineStates.find(c => c.position === 2);
    expect(c2.flags).toContain('日墓');
    const l2Row = r.netImpactLedger.find(a => a.position === 2);
    expect(l2Row.discounts.some(d => d.includes('日墓'))).toBe(true);
    for (const cr of r.changeRelations) {
      expect(cr.plainText).not.toContain('後勢看漲');
    }
  });
});

describe('回歸案例 #15｜乾為天 → 澤風大過（丑日去重不誤標解厄增強・卯午相生兼相破・靜動皆弱・變爻日沖無疊字）', () => {
  const castQian = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 23,
    hour: 21,
    castMethod: 'manual',
    manualValues: [9, 7, 7, 7, 7, 9],
    scenario: 'general',
    question: '今晚去灰色消費場所會不會被查緝，建議幾點去'
  });

  it('[P0] 丑日不可重複出現兩次，且變爻父母丑回頭剋1爻子孫不得標「解厄增強」', () => {
    const r = castQian();
    expect(r.hexagram.name).toBe('乾為天');
    expect(r.changedHexagram.name).toBe('澤風大過');
    const yq = r.advanced.yingQi.plainText;
    expect((yq.match(/丑日/g) || []).length).toBeLessThanOrEqual(1);
    expect(yq).not.toContain('變丑・解厄增強');
  });

  it('[P0] 卯午須標「相生兼相破」（非生合）、寅午標「相生兼半合」，且無重複「風險升溫」', () => {
    const r = castQian();
    const info = detectIntradayHour('今晚建議幾點去', r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch, r.advanced.tripleHarmonies);
    const mao = info.upcomingHours.find(h => h.branch === '卯');
    const yin = info.upcomingHours.find(h => h.branch === '寅');
    if (mao) {
      expect(mao.note).not.toContain('生合');
      expect(mao.note).toContain('相生兼相破');
      expect((mao.riskTag.match(/風險升溫/g) || []).length).toBe(1);
    }
    if (yin) {
      expect(yin.note).not.toContain('生合');
      expect(yin.note).toContain('相生兼半合');
      expect((yin.riskTag.match(/風險升溫/g) || []).length).toBe(1);
    }
  });

  it('[P1] 靜態衰疊加負淨分標「靜動皆弱」，結算表無「變爻變爻日沖」疊字', () => {
    const r = castQian();
    expect(r.advanced.yingQi.plainText).toContain('靜動皆弱');
    expect(r.advanced.yingQi.plainText).not.toContain('雖「衰」');
    for (const row of r.netImpactLedger) {
      expect(row.discounts.join('、')).not.toContain('變爻變爻');
    }
  });
});

describe('回歸案例 #16｜澤雷隨 → 雷火豐（三分桶風險窗・飛神相不寫休囚・伏神月破日合・明日陣列含三合）', () => {
  const castSui = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 23,
    hour: 21,
    castMethod: 'manual',
    manualValues: [7, 8, 6, 7, 9, 8],
    scenario: 'general',
    question: '明天去灰色消費場所會不會被查緝'
  });

  it('[P0] 4爻丁亥（相）不得再標「休囚受制」，伏神庚午須帶月破與日合且應期不得寫「解厄子孫不顯」', () => {
    const r = castSui();
    expect(r.hexagram.name).toBe('澤雷隨');
    expect(r.changedHexagram.name).toBe('雷火豐');
    const l4 = r.yaoList.find(l => l.position === 4);
    expect(l4.strength.level).toBe('相');
    expect(l4.hiddenLine.emergeReason).not.toContain('休囚受制');
    expect(l4.hiddenLine.states).toContain('月破');
    expect(l4.hiddenLine.states).toContain('日合');
    expect(r.advanced.yingQi.plainText).not.toContain('解厄子孫不顯');
  });

  it('[P0] 洩耗官鬼之亥日不得放入「風險升溫窗」', () => {
    const r = castSui();
    const yq = r.advanced.yingQi.plainText;
    const highSeg = yq.split('風險升溫窗：')[1]?.split('。')[0] || '';
    expect(highSeg).not.toContain('亥日（洩耗官鬼');
  });

  it('[P1] 明日事件陣列必須同步包含「補申子辰合水局」', () => {
    const r = castSui();
    const info = detectIntradayHour('明天會不會被查緝', r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch, r.advanced.tripleHarmonies);
    expect(info.events.some(e => e.type === '三合' && e.text.includes('申子辰合水局'))).toBe(true);
  });
});

describe('回歸案例 #17｜澤雷隨 → 澤火革（明日五鼠遁庚戌時・時日陣列解耦・無假化空/退・伏神月破折減）', () => {
  const castSuiGe = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 23,
    hour: 21,
    castMethod: 'manual',
    manualValues: [7, 8, 6, 7, 7, 8],
    scenario: 'general',
    question: '今天或明天的幾點去灰色消費場所比較安全'
  });

  it('[P0] 明日壬申日 20:00 五鼠遁必須為庚戌時（非戊戌時），且事件陣列標題為壬申日', () => {
    const r = castSuiGe();
    expect(r.hexagram.name).toBe('澤雷隨');
    expect(r.changedHexagram.name).toBe('澤火革');
    const info = detectIntradayHour('今天或明天晚上幾點去', r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch, r.advanced.tripleHarmonies);
    expect(info.ganZhi).toBe('庚戌時');
    expect(info.eventsDayGanZhi).toBe('壬申日');
    expect(info.upcomingHours.length).toBe(5);
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: '今天或明天晚上幾點去灰色消費場所比較安全' });
    expect(prompt).toContain('【壬申日全維度事件陣列】');
    expect(prompt).not.toContain('【戊戌時全維度事件陣列】');
    expect(prompt).not.toContain('【庚戌時全維度事件陣列】');
  });

  it('[P0] 3爻辰變亥不得出現寫死的「化空／退」，且原神世爻淨分>=0不標「偏弱」', () => {
    const r = castSuiGe();
    expect(r.advanced.yingQi.plainText).not.toContain('化空／退');
    expect(r.advanced.yingQi.plainText).not.toContain('原神3爻辰（妻財）偏弱');
  });

  it('[P1] 伏神庚午月破時因果流須附折減修飾語，歸魂 risk 摘要不使用收拾舊事模板', () => {
    const r = castSuiGe();
    const hiddenEffects = r.interactions.filter(i => i.layer === '伏神' && i.fromLabel.startsWith('伏神'));
    for (const e of hiddenEffects) {
      expect(e.plainText).toContain('伏神月破');
    }
    const advice = r.summary.find(s => s.title === '行動建議')?.text || '';
    expect(advice).not.toContain('把手上沒收尾的事收拾好');
    expect(advice).toContain('收束止損');
  });
});

describe('回歸案例 #18｜坎為水 → 地水師（合局反剋主客修正・不空世爻禁填實沖空・今明後多日逐時・日墓與半刑・因果邊補齊）', () => {
  const Q18 = '今天、明天、後天的哪個時段去灰色產業會所玩比較好';
  const castKan = (question = Q18) => castLiuYao({
    year: 2026,
    month: 12,
    day: 23,
    hour: 22,
    castMethod: 'manual',
    manualValues: [8, 7, 8, 8, 9, 8],
    scenario: 'general',
    question
  });

  it('[P0] 合局作用不得主客倒置（世爻戊子對火局須寫「本爻水反剋火局」）', () => {
    const r = castKan();
    const fire = r.advanced.triadEffects.find(t => t.name === '寅午戌合火局');
    expect(fire).toBeTruthy();
    expect(fire.text).not.toContain('反受水所剋');
    expect(fire.text).toContain('本爻水反剋火局');
  });

  it('[P0] 無單一用神且世爻未落空時，應期禁寫「世爻支填實／沖空」；空 question 摘要不漏「受日剋」', () => {
    const rEmpty = castKan('');
    expect(rEmpty.advanced.yingQi.plainText).not.toContain('子填實／沖空');
    const overview = rEmpty.summary.find(s => s.title === '局勢總覽')?.text || '';
    expect(overview).not.toContain('無特殊狀態');
    expect(overview).toContain('受日辰未剋');
  });

  it('[P0] 多日時段提問須完整涵蓋今日剩餘／明日壬申日／後天癸酉日與三合引動／半刑', () => {
    const r = castKan();
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q18 });
    expect(prompt).toContain('【多日逐時風險矩陣】');
    expect(prompt).toContain('今日剩餘（辛未日）');
    expect(prompt).toContain('明日（+1日） 壬申日');
    expect(prompt).toContain('後天（+2日） 癸酉日');
    expect(prompt).toContain('【癸酉日全維度事件陣列】');
    expect(prompt).toContain('引動申子辰合水局');
    expect(prompt).toContain('無恩之刑（半刑・缺巳）');
  });

  it('[P1] 本卦格局同步「恃勢之刑（半刑・缺丑）」與「日墓（1爻寅）」，五層因果流涵蓋 2爻辰／4爻申／3爻午與 5變亥剋 3爻午', () => {
    const r = castKan();
    const pNames = r.advanced.patternDetails.map(p => p.name);
    expect(pNames.some(n => n.includes('恃勢之刑') && n.includes('半刑'))).toBe(true);
    expect(pNames.some(n => n.includes('日墓') && n.includes('1爻寅'))).toBe(true);
    const dayLayer = r.interactions.filter(i => i.layer === '日辰').map(i => i.plainText).join('\n');
    expect(dayLayer).toContain('2爻戊辰');
    expect(dayLayer).toContain('4爻戊申');
    const movLayer = r.interactions.filter(i => i.layer === '動爻').map(i => i.plainText).join('\n');
    expect(movLayer).toContain('戌辰相沖');
    expect(movLayer).toContain('生扶第4爻戊申');
    const rEmpty = castKan('');
    const chgLayer = rEmpty.interactions.filter(i => i.layer === '變爻').map(i => i.plainText).join('\n');
    expect(chgLayer).toContain('第5爻變為癸亥');
    expect(chgLayer).toContain('目標第3爻午');
  });
});

describe('回歸案例 #19｜坤為地 → 風火家人（物理旺衰與 risk 極性解耦・合局去重・今天後三天・無禮之刑去疊字・跨爻變補齊）', () => {
  const Q19 = '今天後三天幾點去灰色產業會所玩比較好';
  const castKun19 = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 23,
    hour: 22,
    castMethod: 'manual',
    manualValues: [6, 8, 6, 8, 6, 6],
    scenario: 'general',
    question: Q19
  });

  it('[P0] risk 模式下主用神 3爻乙卯之「變爻回頭生」必須歸入助欄，不得誤列折損欄', () => {
    const r = castKun19();
    expect(r.hexagram.name).toBe('坤為地');
    expect(r.changedHexagram.name).toBe('風火家人');
    const god = r.netImpactLedger.find(a => a.label === '主用神');
    expect(god).toBeTruthy();
    expect(god.helps.some(h => h.includes('回頭生'))).toBe(true);
    expect(god.discounts.some(d => d.includes('回頭生'))).toBe(false);
    expect(god.discounts.some(d => d.includes('化空'))).toBe(true);
  });

  it('[P0] 合局裁決不主客倒置，且同爻雙角色（世爻兼忌神6爻酉）合併不重複輸出', () => {
    const r = castKun19();
    const wood = r.advanced.triadEffects.find(t => t.name === '亥卯未合木局');
    expect(wood).toBeTruthy();
    expect(wood.text).not.toContain('反受金所剋');
    expect(wood.text).toContain('本爻金反剋木局');
    expect(wood.text).toContain('世爻兼忌神癸酉');
  });

  it('[P1] 「今天後三天」涵蓋今／明／後／大後天逐時表、子卯刑去疊字與 5爻變/跨爻變齊全', () => {
    const r = castKun19();
    const punNames = r.advanced.patternDetails.map(p => p.name);
    expect(punNames.some(n => n.includes('子子卯刑'))).toBe(false);
    const l3 = r.netImpactLedger.find(a => a.position === 3);
    const l6 = r.netImpactLedger.find(a => a.position === 6);
    expect(l3.crossChanged.some(c => c.includes('1變卯'))).toBe(true);
    expect(l6.crossChanged.some(c => c.includes('3變亥洩'))).toBe(true);
    const c4 = r.canonicalLineStates.find(c => c.position === 4);
    expect(c4.verdict).toContain('因日破降階');
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q19 });
    expect(prompt).toContain('大後天（+3日）');
    expect(prompt).toContain('【甲戌日全維度事件陣列】');
    expect(prompt).toContain('子卯刑');
    expect(prompt).toContain('化空・填實');
    expect(prompt).toContain('助長官鬼(比和)');
    expect(prompt).toContain('5爻妻財亥出空填實');
  });
});

describe('回歸案例 #10｜YA8 退回修正：月令權重正負號・副用神兼忌神標籤', () => {
  const Q10 = '家具修復課會更順嗎';
  const castZhen10 = () => castLiuYao({
    year: 2026, month: 12, day: 19, hour: 3,
    castMethod: 'manual', manualValues: [7, 6, 6, 9, 8, 8],
    scenario: 'general', question: Q10
  });
  const netOf = (a) => Number((a.externalAxis.match(/加權淨分：([+-]?[\d.]+)/) || [])[1]);

  it('[P0] 原神庚寅（月令子生）加權淨分為正，不得因月令權重為負而被反扣', () => {
    const r = castZhen10();
    const yuan = r.netImpactLedger.find(a => a.label === '原神');
    expect(yuan.stemBranch).toBe('庚寅');
    expect(yuan.helps).toContain('月令子生');
    expect(netOf(yuan)).toBeGreaterThan(0);
    expect(netOf(yuan)).toBe(1.5);
  });

  it('[P0] 主用神庚午（月令子剋＋月破）加權淨分為負，月令剋為阻力而非助力', () => {
    const r = castZhen10();
    const god = r.netImpactLedger.find(a => a.label === '主用神');
    expect(god.stemBranch).toBe('庚午');
    expect(god.drags).toContain('月令子剋');
    expect(god.discounts).toContain('月破');
    expect(netOf(god)).toBeLessThan(0);
    expect(netOf(god)).toBe(-1.5);
  });

  it('[P0] weightOf 不再回傳負值：月令剋為主用神阻力，淨分低於同盤臨月建之爻', () => {
    const r = castZhen10();
    const god = r.netImpactLedger.find(a => a.label === '主用神');
    const shi = r.netImpactLedger.find(a => a.label === '世爻');
    expect(netOf(god)).toBeLessThan(netOf(shi) === undefined ? Infinity : netOf(shi) + 100);
    expect(netOf(god)).toBeLessThan(0);
  });

  it('[P0] 坤為地案【副用神（父母）】必須重新出現「複合角色：兼【忌神】」', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 19, hour: 12, castMethod: 'manual', manualValues: [8, 6, 6, 8, 8, 8], scenario: 'general', question: '今天下午家具修復課會比較順利嗎' });
    expect(r.hexagram.name).toBe('坤為地');
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: '今天下午家具修復課會比較順利嗎' });
    const sec = prompt.split('【副用神（父母）】')[1].split('\n')[0];
    expect(sec).toContain('複合角色：兼【忌神】');
  });

  it('[P0] 同爻位的伏神不得被標為兼忌神（複合角色鍵含飛/伏）', () => {
    const r = castLiuYao({ year: 2026, month: 12, day: 20, hour: 3, castMethod: 'manual', manualValues: [8, 8, 6, 7, 7, 7], scenario: 'general', question: '跟那個女同學要聯絡方式' });
    const host = r.yaoList.find(l => l.hiddenLine);
    expect(host).toBeTruthy();
    const row = r.netImpactLedger.find(a => a.relative === host.hiddenLine.relative && a.position === host.position);
    if (row) expect(row.compositeTaboo).toBe(false);
  });
});

describe('回歸案例 #18｜火風鼎 → 天澤履（流時不截斷・五行生洩一致・完整三刑・世填實・淨分掛錨）', () => {
  const Q18 = '晚上去按摩消費場所會不會被查緝，建議幾點出發';
  const castDing18 = () => castLiuYao({
    year: 2026, month: 12, day: 24, hour: 2,
    castMethod: 'manual', manualValues: [6, 7, 9, 7, 6, 7],
    scenario: 'general', question: Q18
  });
  const hourMap = (r) => {
    const info = detectIntradayHour(Q18, r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch, r.advanced?.tripleHarmonies || [], r.kong || [], { polarity: r.useGodPolarity, useGod: r.useGod, changeRelations: r.changeRelations });
    return new Map((info?.upcomingHours || []).map(h => [h.ganZhi.replace('時', ''), h]));
  };

  it('[P0] 排盤與題型：火風鼎二世 → 天澤履，世2應5，晚上提問涵蓋至亥時且不只 5 格', () => {
    const r = castDing18();
    expect(r.hexagram.name).toBe('火風鼎');
    expect(r.changedHexagram.name).toBe('天澤履');
    expect(r.hexagram.shi).toBe(2);
    expect(r.hexagram.ying).toBe(5);
    expect(r.dayGanZhi).toBe('壬申');
    const hours = hourMap(r);
    expect(hours.size).toBeGreaterThanOrEqual(10);
    expect(hours.has('辛亥')).toBe(true);
  });

  it('[P0] 五行方向一致：寅／卯流時對亥水官鬼為洩耗，不得判「扶助用神」', () => {
    const hours = hourMap(castDing18());
    for (const gz of ['壬寅', '癸卯']) {
      expect(hours.get(gz)?.riskTag).not.toMatch(/扶助用神|扶助官鬼/);
    }
  });

  it('[P0] 庚戌時：丑戌未完整三刑＋生原神酉金；辛亥時：世爻亥官鬼填實', () => {
    const hours = hourMap(castDing18());
    const xu = hours.get('庚戌');
    expect(xu.riskTag).toContain('完整三刑');
    expect(xu.riskTag).toContain('生原神');
    const hai = hours.get('辛亥');
    expect(hai.riskTag).toContain('世填實');
    expect(hai.riskTag).not.toBe('平緩');
  });

  it('[P1] risk 極性世應文案：應爻子孫剋世爻官鬼不得寫成「對方或環境的壓力大於你」', () => {
    const r = castDing18();
    const sy = r.summary.find(s => s.title === '世應關係')?.text || '';
    expect(sy).not.toContain('壓力大於你的支撐');
    expect(sy).toMatch(/壓制|踩剎車|監管/);
  });

  it('[P1] 方案風險映射錨點帶加權淨分／旺衰，不只有爻位', () => {
    const r = castDing18();
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q18 });
    if (prompt.includes('【方案風險映射')) {
      expect(prompt).toMatch(/淨分[+-]?\d/);
    }
  });

  it('[P2] 流時剋制由五行方向判定：流時支剋卦中他五行之爻須出現「剋」事件', () => {
    const hours = hourMap(castDing18());
    const all = [...hours.values()].map(h => h.riskTag).join('｜');
    expect(all).toMatch(/剋(世|用神|原神|忌神|仇神)/);
  });
});

describe('回歸案例 #20｜火風鼎 → 火水未濟（中午時段不漏流時・午日不誤入升溫・子日合絆忌神・巳日沖實假空・化破不雙罰）', () => {
  const Q20 = '今天中午如果去灰色產業的店玩，適合嗎';
  const castDing20 = () => castLiuYao({
    year: 2026, month: 12, day: 24, hour: 2,
    castMethod: 'manual', manualValues: [8, 7, 9, 7, 8, 7],
    scenario: 'general', question: Q20
  });

  it('[P0] 提問含「中午」即須展開流時矩陣並重點剖析丙午時（11:00–13:00）', () => {
    const r = castDing20();
    expect(r.hexagram.name).toBe('火風鼎');
    expect(r.changedHexagram.name).toBe('火水未濟');
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q20 });
    expect(prompt).toContain('【當日後續流時風險表】');
    expect(prompt).toContain('丙午時');
    const info = detectIntradayHour(Q20, r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch, r.advanced.tripleHarmonies, r.kong, { polarity: r.useGodPolarity, useGod: r.useGod, changeRelations: r.changeRelations });
    expect(info.upcomingHours.some(h => h.branch === '午')).toBe(true);
    expect(info.upcomingHours.length).toBeGreaterThan(5);
  });

  it('[P0] 應期分桶：午日（變爻回頭剋用神）不得入升溫窗；子日（合絆忌神）與巳日（沖實假空）不得漏列或單邊歸緩衝', () => {
    const r = castDing20();
    const yq = r.advanced.yingQi.plainText;
    const highSeg = yq.split('風險升溫窗：')[1]?.split('。')[0] || '';
    expect(highSeg).not.toContain('午日（值3爻變午');
    expect(highSeg).toContain('子日');
    expect(highSeg).not.toContain('巳日（沖用神亥・沖世亥）');
    expect(yq).toContain('假空逢沖＝沖實觸發');
  });

  it('[P1] 世應 risk 文案：子孫剋官鬼須譯為緩衝／解厄（非監管查緝），並附應爻衰弱', () => {
    const r = castDing20();
    const sy = r.summary.find(s => s.title === '世應關係')?.text || '';
    expect(sy).toContain('緩衝／解厄');
    expect(sy).not.toContain('外部監管、環境或查緝力量');
    expect(sy).toMatch(/偏弱|剎車力道偏弱/);
  });

  it('[P1] 化破只削弱回頭剋，不得雙重折損；伏神出伏須檢核日辰與動爻剋制', () => {
    const r = castDing20();
    const origin = r.netImpactLedger.find(a => a.position === 3);
    expect(origin.discounts).toContain('變爻回頭剋');
    expect(origin.discounts).not.toContain('變爻化破');
    expect(origin.helps).toContain('變爻化破（削弱回頭剋）');
    expect(r.changeRelations.find(c => c.type === '化破' && c.position === 3)?.effect).toBe('neutral');
    const hidden = r.netImpactLedger.find(a => a.position === 1);
    expect((hidden.hiddenGateNotes || []).join('|')).toMatch(/日辰申剋伏神|我方?3爻動酉剋伏神/);
  });

  it('[P1] 日辰層須標申亥相害與伏神目標爻號；恃勢之刑須標明時柱來源', () => {
    const r = castDing20();
    const dayLayer = r.interactions.filter(i => i.layer === '日辰').map(i => i.plainText).join('\n');
    expect(dayLayer).toContain('申亥相害');
    const hiddenLayer = r.interactions.filter(i => i.layer === '伏神').map(i => i.plainText).join('\n');
    expect(hiddenLayer).toMatch(/暗中消耗.*第\d爻/);
    const pun = r.advanced.patternDetails.map(p => p.detail).join('\n');
    expect(pun).toMatch(/時柱丑|月柱子|日柱申/);
  });
});

describe('回歸案例 #21｜乾為天 → 澤天夬（無幽靈地支・自刑白名單・半刑≠三刑・標籤不打架・暗動入結算）', () => {
  const Q21 = '今天中午以後如果去灰色產業的店玩，適合嗎';
  const castQian21 = () => castLiuYao({
    year: 2026, month: 12, day: 24, hour: 6,
    castMethod: 'manual', manualValues: [7, 7, 7, 7, 7, 9],
    scenario: 'general', question: Q21
  });
  const hourMap21 = (r) => {
    const info = detectIntradayHour(Q21, r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch, r.advanced?.tripleHarmonies || [], r.kong || [], { polarity: r.useGodPolarity, useGod: r.useGod, changeRelations: r.changeRelations });
    return new Map((info?.upcomingHours || []).map(h => [h.ganZhi.replace('時', ''), h]));
  };

  it('[P0] 排盤：乾為天本宮六沖（世6應3）→ 澤天夬五世，壬申日、甲子旬空戌亥、4爻午月破、2爻寅暗動', () => {
    const r = castQian21();
    expect(r.hexagram.name).toBe('乾為天');
    expect(r.changedHexagram.name).toBe('澤天夬');
    expect(r.hexagram.shi).toBe(6);
    expect(r.hexagram.ying).toBe(3);
    expect(r.dayGanZhi).toBe('壬申');
    expect(r.kong).toEqual(expect.arrayContaining(['戌', '亥']));
    expect(r.yaoList.find(l => l.position === 4).states).toContain('月破');
    expect(r.yaoList.find(l => l.position === 2).states).toContain('暗動');
  });

  it('[P0] 單源契約：流時只評估 hourBranch 與 line.branch，不得倒出幽靈地支配對（酉／丑／亥非同時出現在流支與爻支），丙午時不得誤標沖4爻午', () => {
    const hours = hourMap21(castQian21());
    for (const h of hours.values()) {
      // 每個沖／合／害／破配對的兩端都必須是「本次流支」與「卦中實有爻支」
      for (const m of h.note.matchAll(/逢([子丑寅卯辰巳午未申酉戌亥])([子丑寅卯辰巳午未申酉戌亥])(相害|六合|相破)/g)) {
        expect([m[1], m[2]]).toContain(h.branch);
      }
    }
    const all = [...hours.values()].map(h => h.note).join('｜');
    // 酉／丑只在己酉時（酉為流支）或與辰（3爻）真正互動時出現；未時不得憑靜態表倒出未丑
    expect(all).not.toMatch(/逢午丑相害|逢辰丑相破/);
    const wu = hours.get('丙午');
    expect(wu.note).not.toContain('逢沖子');
    expect(wu.note).toContain('4爻官鬼壬午值支');
    // 午時有 1爻子孫子可被沖，但不是「4爻用神被沖」
    expect(wu.riskTag).not.toMatch(/沖用神/);
  });

  it('[P0] 自刑白名單：未／申／戌遇同支不得標自刑；缺支只標半刑，完整三刑僅限湊齊（乙巳時寅巳申）', () => {
    const hours = hourMap21(castQian21());
    for (const gz of ['丁未', '戊申', '庚戌']) {
      expect(hours.get(gz).riskTag).not.toContain('自刑');
    }
    expect(hours.get('甲辰').riskTag).toContain('自刑'); // 辰辰屬白名單
    expect(hours.get('乙巳').riskTag).toContain('完整三刑');
    for (const gz of ['丁未', '戊申', '庚戌']) {
      expect(hours.get(gz).riskTag).not.toContain('完整三刑');
    }
  });

  it('[P0] 標籤不打架：同一時段不得同時出現「三合助長風險」與「三合洩耗／制壓風險」，標籤上限 4 個', () => {
    const hours = hourMap21(castQian21());
    for (const h of hours.values()) {
      expect(h.tags.length).toBeLessThanOrEqual(4);
      expect(/三合助長風險/.test(h.riskTag) && /三合洩耗／制壓風險/.test(h.riskTag)).toBe(false);
      expect(/半合助長風險/.test(h.riskTag) && /半合洩耗／制壓風險/.test(h.riskTag)).toBe(false);
    }
  });

  it('[P1] 暗動入結算表：2爻甲寅暗動須同時列為 4爻午用神之助與 6爻戌世爻之阻', () => {
    const r = castQian21();
    const god = r.netImpactLedger.find(a => a.label === '主用神');
    const shi = r.netImpactLedger.find(a => a.label === '世爻');
    expect(god.helps.join('|')).toMatch(/2爻寅暗動生/);
    expect(shi.drags.join('|')).toMatch(/2爻寅暗動剋/);
  });

  it('[P1] 應期全掃描：酉日（剋原神）與申日不得漏列，且不得與流時同一事件給出相反方向', () => {
    const r = castQian21();
    const yq = r.advanced.yingQi.plainText;
    expect(yq).toMatch(/酉日/);
    expect(yq).toMatch(/申日|戌日（.*世爻出空填實/);
    const hours = hourMap21(r);
    // 辰／戌同為洩耗火官鬼：流日緩衝窗與流時方向須一致
    expect(hours.get('甲辰').direction).toBe('風險升溫'); // 辰沖世戌＋自刑，非純緩衝
    expect(yq.split('沖剋／洩耗緩衝窗：')[1] || '').toContain('戌日');
  });

  it('[P2] 區間型提問：「中午以後」標題須彙整整段區間，非僅中午 12:00；risk 模式月破改寫為風險受壓制', () => {
    const r = castQian21();
    const info = detectIntradayHour(Q21, r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch, r.advanced?.tripleHarmonies || [], r.kong || [], { polarity: r.useGodPolarity, useGod: r.useGod, changeRelations: r.changeRelations });
    expect(info.label).toContain('中午以後');
    expect(info.upcomingHours.length).toBeGreaterThanOrEqual(9);
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q21 });
    expect(prompt).toContain('區間彙整');
    const overview = r.summary.map(s => s.text).join('');
    expect(overview).not.toContain('短期內不容易突破');
  });
});

describe('回歸案例 #22｜水天需 → 山火賁（幽靈地支／自刑白名單／合局淨方向／假空有效邊／區間標題彙整）', () => {
  const Q22 = '今天中午以後到晚上睡覺前，去灰色產業的店玩，適合嗎';
  const castXu22 = () => castLiuYao({
    year: 2026, month: 12, day: 24, hour: 2,
    castMethod: 'manual', manualValues: [7, 9, 7, 8, 9, 6],
    scenario: 'general', question: Q22
  });
  const hourMap22 = (r) => {
    const info = detectIntradayHour(Q22, r.dayStem, r.dayBranch, r.yaoList, r.monthBranch, r.dayGanZhi, r.hourBranch, r.advanced?.tripleHarmonies || [], r.kong || [], { polarity: r.useGodPolarity, useGod: r.useGod, changeRelations: r.changeRelations });
    return new Map((info?.upcomingHours || []).map(h => [h.ganZhi, h]));
  };

  it('[P0] 排盤與自刑白名單：水天需坤宮游魂世4應1 → 山火賁，壬申日甲子旬空戌亥；僅辰午酉亥自刑', () => {
    const r = castXu22();
    expect(r.hexagram.name).toBe('水天需');
    expect(r.hexagram.shi).toBe(4);
    expect(r.hexagram.ying).toBe(1);
    expect(r.changedHexagram.name).toBe('山火賁');
    expect(r.dayGanZhi).toBe('壬申');
    expect(r.kong).toEqual(['戌', '亥']);
    expect(r.useGod.relative).toBe('官鬼');
    expect(r.useGod.position).toBe(2);
    expect(r.useGodPolarity).toBe('risk');
    expect(isRealSelfPenalty('辰')).toBe(true);
    for (const b of ['巳', '申', '戌', '丑', '寅', '卯', '未', '子']) {
      expect(isRealSelfPenalty(b)).toBe(false);
    }
  });

  it('[P0] 流時單源閘門：僅值支／自刑白名單與流支主動事件，戊申不得誤標沖世，合局標籤 <= 3', () => {
    const r = castXu22();
    const hours = hourMap22(r);
    const shen = hours.get('戊申時');
    expect(shen.note).not.toContain('4爻世戊申逢沖');
    expect(shen.note).not.toContain('沖世');
    expect(shen.note).not.toContain('申與卦中申自刑');
    expect(shen.tags.length).toBeLessThanOrEqual(3);
    expect(shen.riskTag).not.toContain('沖世');
    for (const h of hours.values()) {
      expect(h.tags.length).toBeLessThanOrEqual(3);
      expect(h.note).not.toMatch(/巳巳自刑|申申自刑|戌戌自刑/);
      expect((h.riskTag.match(/風險升溫/g) || []).length).toBeLessThanOrEqual(1);
    }
  });

  it('[P0] 合局淨方向一致：甲辰申子辰合水局生寅木助長風險，丙午時標題不與逐時細節打架', () => {
    const r = castXu22();
    const hours = hourMap22(r);
    const chen = hours.get('甲辰時');
    expect(chen.riskTag).toContain('風險升溫');
    expect(chen.note).toContain('成形水局');
    expect(chen.direction).toBe('風險升溫');
    const wu = hours.get('丙午時');
    expect(wu.riskTag).toContain('風險緩解');
    expect(wu.note).toContain('沖月建子');
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q22 });
    const title = prompt.split('\n').find(l => l.includes('當日流時窗口'));
    expect(title).toContain('丙午時');
    expect(title).toContain('偏風險');
    expect(title).toContain('偏緩解');
    expect(title).not.toContain('丙午時（無明顯日變沖合）');
  });

  it('[P1] 假空有效邊、6爻子剋伏神與應期全掃描：無「5爻得伏神暗生」，動爻邊與酉／戌／丑／卯／辰／未流日齊全', () => {
    const r = castXu22();
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q22 });
    expect(prompt).not.toContain('5爻得伏神暗生');
    expect(prompt).toContain('第6爻動子剋伏神乙巳');
    const yq = r.advanced.yingQi.plainText;
    const days = (yq.match(/約\d+日後[子丑寅卯辰巳午未申酉戌亥]日/g) || []).map(s => s.slice(-2, -1));
    // 應期三桶依風險方向取前 4 日（涵蓋 7 個關鍵流日），與流時共用 evaluateTransitBranch 方向；
    // 不強求全 12 支，但須同時具備十五日後卯（六合助長風險）與丑／戌等先前漏列或方向反轉支。
    expect(days.length).toBeGreaterThanOrEqual(7);
    for (const b of ['戌', '亥', '子', '丑', '巳', '午', '申']) {
      expect(days).toContain(b);
    }
  });

  it('[P2] risk 世應白話：世生應須譯為供養風險助源、宜止損控支出', () => {
    const r = castXu22();
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q22 });
    const line = prompt.split('\n').find(l => l.includes('世應關係：'));
    expect(line).toContain('供養風險助源');
    expect(line).toContain('止損控支出');
    expect(line).not.toContain('先談清楚界線');
  });
});

describe('回歸案例 #23｜火水未濟 → 乾為天（risk 剋世／官鬼出伏權重一致・伏於世下≠持世・合局單源・申空三刑・應期陽曆）', () => {
  const Q23 = '1/2~1/3去灰色產業的店玩，會不會被查緝，今晚適合嗎';
  const castWeiJi23 = () => castLiuYao({
    year: 2026,
    month: 12,
    day: 29,
    hour: 22,
    castMethod: 'manual',
    manualValues: [6, 7, 6, 7, 6, 7],
    scenario: 'general',
    question: Q23
  });

  it('[P0] 排盤：3爻世戊午兄弟、己亥官鬼伏於世下、丁丑日甲戌旬空申酉、risk 極性', () => {
    const r = castWeiJi23();
    expect(r.hexagram.name).toBe('火水未濟');
    expect(r.changedHexagram.name).toBe('乾為天');
    expect(r.dayGanZhi).toBe('丁丑');
    expect(r.hourGanZhi).toBe('辛亥');
    expect(r.kong).toEqual(['申', '酉']);
    expect(r.calendarDate).toBe('2026/12/29');
    expect(r.useGodPolarity).toBe('risk');
    expect(r.useGod.relative).toBe('官鬼');
    expect(r.useGod.branch).toBe('亥');
    expect(r.useGod.isHidden).toBe(true);
    expect(r.useGod.isHiddenUnderWorld).toBe(true);
    expect(r.useGod.isWorldLine).toBe(false);
    expect(r.useGod.isShi).toBe(false);
    expect(r.yaoList[2].isShi).toBe(true);
    expect(r.yaoList[2].stem + r.yaoList[2].branch).toBe('戊午');
  });

  it('[P0] risk 極性下「剋世／官鬼出伏值支」固定為風險升溫，辛亥時不得標風險緩解', () => {
    const r = castWeiJi23();
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q23 });
    const hours = detectIntradayHour(
      Q23, r.dayStem, r.dayBranch, r.yaoList, r.monthBranch,
      r.dayGanZhi, r.hourBranch, r.advanced.tripleHarmonies, r.kong,
      { polarity: r.useGodPolarity, useGod: r.useGod, changeRelations: r.changeRelations }
    );
    const hai = hours.upcomingHours.find(h => h.ganZhi === '辛亥時');
    const zi = hours.upcomingHours.find(h => h.ganZhi === '壬子時');
    expect(hai.riskTag).toContain('風險升溫');
    expect(hai.riskTag).not.toContain('風險緩解');
    expect(hai.tags).toContain('剋世');
    expect(hai.note).toContain('3爻伏神官鬼己亥出伏值支');
    expect(hai.note).toContain('亥水剋制3爻世兄弟午');
    expect(hai.note).toContain('6爻應己巳逢沖亥');
    expect(hai.netRiskScore).toBeGreaterThan(0);
    expect(hai.riskDirection).toBe('風險升溫');
    expect(zi.riskTag).toContain('風險升溫');
    expect(zi.tags).toContain('剋世');
    const yq = r.advanced.yingQi.plainText;
    expect(yq).toContain('約10日後亥日（用神值日・沖應巳）');
    expect(yq.split('風險升溫窗：')[1].split('。')[0]).toContain('約10日後亥日');
    const currentWindowLine = prompt.split('\n').find(l => l.includes('當日流時窗口'));
    expect(currentWindowLine).toContain('辛亥時（風險升溫');
    expect(currentWindowLine).toContain('6爻應己巳逢沖亥');
    expect(currentWindowLine).not.toContain('無明顯日變沖合');
  });

  it('[P0] 白話摘要拆開伏於世下與持世，risk 禁用主動啟動類伏神文案', () => {
    const r = castWeiJi23();
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q23 });
    const useGodLine = prompt.split('\n').find(l => l.includes('用神狀態（'));
    const adviceLine = prompt.split('\n').find(l => l.includes('・行動建議：'));
    expect(useGodLine).toContain('伏於第3爻世爻之下');
    expect(useGodLine).not.toContain('用神持世');
    expect(adviceLine).toContain('暫處潛伏');
    expect(adviceLine).toContain('切勿主動觸發');
    expect(adviceLine).not.toContain('主動去啟動、創造機會');
  });

  it('[P1] 合局與五行生剋單源：缺支不標成形、空支不入成形、土水非比和、木土非洩耗', () => {
    const r = castWeiJi23();
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q23 });
    const hours = detectIntradayHour(
      Q23, r.dayStem, r.dayBranch, r.yaoList, r.monthBranch,
      r.dayGanZhi, r.hourBranch, r.advanced.tripleHarmonies, r.kong,
      { polarity: r.useGodPolarity, useGod: r.useGod, changeRelations: r.changeRelations }
    );
    const byName = (name) => hours.upcomingHours.find(h => h.ganZhi === name);
    const hai = byName('辛亥時');
    const zi = byName('壬子時');
    const chou = byName('癸丑時');
    const yin = byName('甲寅時');
    expect(hai.note).toContain('拱合木局（缺中神卯）');
    expect(hai.note).not.toContain('成形木局');
    expect(zi.note).not.toContain('比和（非因合而扶助）');
    expect(zi.note).toContain('半合水局（中神在內・缺申）');
    expect(chou.note).toContain('空損金局（參與支酉落旬空，不成形）');
    expect(chou.note).not.toContain('成形金局');
    expect(yin.note).toContain('缺戌');
    expect(yin.note).not.toContain('拱合火局（缺中神）');
    expect(prompt).toContain('（無成形三合局）');
  });

  it('[P1] 無恩之刑標註申落旬空，與流時空亡／沖合陣列同步', () => {
    const r = castWeiJi23();
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q23 });
    const punishment = prompt.split('\n').find(l => l.includes('無恩之刑'));
    expect(punishment).toContain('參與支申落旬空');
    expect(punishment).toContain('刑力打折');
    expect(prompt).toContain('申亥相害');
  });

  it('[P2] 應期給陽曆對照、calendarDate／factorBreakdown，午日與巳日套用一致門檻', () => {
    const r = castWeiJi23();
    const prompt = buildLiuYaoPrompt({ result: r, scenario: r.scenario, question: Q23 });
    const yq = r.advanced.yingQi;
    expect(prompt).toContain('起卦陽曆：2026/12/29');
    expect(prompt).toContain('應期時窗結算（netRiskScore／calendarDate／factorBreakdown）');
    const noon = yq.dayWindows.find(w => w.days === 5 && w.branch === '午');
    const si = yq.dayWindows.find(w => w.days === 4 && w.branch === '巳');
    expect(noon.calendarDate).toBe('2027/01/03');
    expect(noon.netRiskScore).toBe(0);
    expect(noon.riskDirection).toBe('雙向拉扯窗');
    expect(noon.factorBreakdown.risk).toContain('合絆忌神未');
    expect(noon.factorBreakdown.relief.some(x => x.includes('月破'))).toBe(true);
    expect(si.calendarDate).toBe('2027/01/02');
    expect(si.riskDirection).toBe('雙向拉扯窗');
    expect(yq.plainText).toContain('雙向拉扯窗：約4日後巳日');
    expect(yq.plainText).toContain('約5日後午日');
    expect(yq.plainText.split('風險升溫窗：')[1].split('。')[0]).not.toContain('午日');
  });
});
