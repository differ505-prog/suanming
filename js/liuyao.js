/**
 * 周易六爻（文王卦）— 京房納甲起卦引擎 v5.0
 *
 * v5.0 架構重構（LY1–LY3）：
 *  - `js/liuyao-core.js`  純排盤層（八宮、納甲、六親六獸、世應、旬空、四柱、變爻、飛伏）
 *  - `js/liuyao-rules.js` 斷卦法則層（旺衰、六沖六合、變爻作用、四神角色、因果流）
 *  - 本檔為**相容整合層**：保留所有既有匯出名稱與簽名，行為一致但底層已修正四項正統演算法紅線。
 *
 * 修正的四項紅線：
 *  - B1 變爻六親改以「本卦宮五行」計算（原本誤用變卦宮五行）
 *  - B2 旺衰改以「月建地支 ＋ 日辰地支」判定（原本誤用日干五行）
 *  - B3 補齊完整 6 組六沖／六合，並區分月破／日破／暗動／月合／日合
 *  - B4 Prompt 爻序改為由上而下（6 爻 → 1 爻）
 *
 * 另修正：
 *  - 23:00 晚子時換日（原本用 SolarDay 取日柱，導致 23:00 後日柱錯誤）
 *  - 飛伏神引擎、四神角色（用神／原神／忌神／仇神／閒神）
 *  - 用神多現篩選與伏神回退
 *  - 感情場景依求卦者性別取用神（女看官鬼／男看妻財）
 */

import { toTraditionalList } from './zh-hant.js';
import {
  EARTH_BRANCHES,
  HEAVEN_STEMS,
  GENERATES,
  OVERCOMES,
  BRANCH_ELEMENT,
  STEM_ELEMENT,
  BRANCH_CLASH,
  BRANCH_COMBINE,
  NAJIA_TRIGRAMS,
  EIGHT_PALACES,
  PALACE_INDEX,
  RELATIVE_MEANING,
  SCENARIO_USE_GOD,
  parseTrigrams,
  getSixRelative,
  getSixBeasts,
  getXunKong,
  getXunName,
  getYingPosition,
  castCoin,
  rollCoins,
  buildHexagramFromLines,
  getChangedHexagram,
  getNaJiaLines,
  getPalaceBaseHexagram,
  getFourPillars,
  resolveScenarioConfig,
  castByThreeNumbers,
  castByTime,
  castByManualValues,
  rollThreeNumbers
} from './liuyao-core.js';

import {
  judgeStrength,
  getLineStates,
  computeChangedLines,
  applyHiddenLines,
  assignRoles,
  selectUseGod,
  fallbackToHiddenUseGod,
  computeChangeRelations,
  buildInteractions,
  buildNetImpactLedger,
  pickKeyInteractions,
  relationOf,
  detectTripleHarmony
} from './liuyao-rules.js';

import { buildAdvancedAnalysis } from './liuyao-advanced.js';
import { buildSixDimensions } from './liuyao-dimensions.js';
import { inferUseGodFromQuestion, inferUseGodPolarity } from './liuyao-scenarios.js';

/**
 * 六爻起卦主函式
 * @param {Object} options
 * @param {number[]} [options.lines] 6 爻（初→上），true=陽；不傳則自動搖卦
 * @param {number[]} [options.coinsPerLine] 每爻三枚銅錢的原始結果（用於還原）
 * @param {number} options.year
 * @param {number} options.month
 * @param {number} options.day
 * @param {number} options.hour
 * @param {string} [options.scenario] 場景
 * @param {'female'|'male'|null} [options.querentGender] 求卦者性別（感情場景取用神用）
 */
function castLiuYao(options = {}) {
  const {
    year, month, day, hour = 0,
    scenario = 'general',
    querentGender = null,
    question = '',
    // v5.2 V52-1｜4 合 1 起卦
    castMethod = 'coin',   // 'coin' | 'threeNumbers' | 'time' | 'manual'
    threeNumbers = null,    // [n1, n2, n3]
    manualValues = null     // 六爻真銅錢值 [6|7|8|9 × 6]
  } = options;

  // ===== 1. 起卦（4 合 1：銅錢／三數／時間／手動）=====
  let lines = options.lines;
  let coinRecords = options.coinsPerLine || null;
  let castMethodLabel = '銅錢六爻';
  let castDetail = null;
  let movingLinesSeed = null;

  if (castMethod === 'threeNumbers' && Array.isArray(threeNumbers)) {
    const result = castByThreeNumbers(threeNumbers[0], threeNumbers[1], threeNumbers[2]);
    if (!result) return null;
    lines = result.lines;
    movingLinesSeed = result.movingLines;
    castMethodLabel = result.method;
    castDetail = result.detail;
    coinRecords = null;
  } else if (castMethod === 'time') {
    const result = castByTime({ year, month, day, hour });
    if (!result) return null;
    lines = result.lines;
    movingLinesSeed = result.movingLines;
    castMethodLabel = result.method;
    castDetail = result.detail;
    coinRecords = null;
  } else if (castMethod === 'manual' && Array.isArray(manualValues)) {
    const result = castByManualValues(manualValues);
    if (!result) return null;
    lines = result.lines;
    movingLinesSeed = result.movingLines;
    castMethodLabel = result.method;
    castDetail = result.detail;
    coinRecords = result.coinRecords;
  }

  if (!lines) {
    lines = [];
    coinRecords = [];
    for (let i = 0; i < 6; i += 1) {
      const coins = rollCoins();
      const cast = castCoin(coins);
      lines.push(cast.yang);
      coinRecords.push({ coins, sum: cast.sum, value: cast.value });
    }
  } else if (Array.isArray(coinRecords)) {
    // 正規化：允許傳入原始銅錢陣列（[2,2,1]）或已整理的紀錄物件
    coinRecords = coinRecords.map((rec, i) => {
      if (Array.isArray(rec)) {
        const cast = castCoin(rec);
        return { coins: rec, sum: cast.sum, value: cast.value };
      }
      if (rec && typeof rec === 'object' && typeof rec.value === 'number') {
        return { coins: rec.coins || [], sum: rec.sum, value: rec.value };
      }
      // 無法解析 → 以爻性推導（陽為少陽 7、陰為少陰 8，皆為靜爻）
      return { coins: [], sum: 0, value: lines[i] ? 7 : 8 };
    });
  }

  // ===== 2. 判定本卦 =====
  const hexagram = buildHexagramFromLines(lines);
  if (!hexagram) return null;

  // ===== 3. 動爻與變卦 =====
  const movingLines = [];
  const lineValues = [];
  if (coinRecords) {
    coinRecords.forEach((rec, i) => {
      lineValues.push(rec.value);
      if (rec.value === 9 || rec.value === 6) movingLines.push(i + 1);
    });
  } else if (movingLinesSeed && movingLinesSeed.length) {
    // 三數／時間起卦：動爻由起卦法直接決定
    lineValues.push(...lines.map(l => (l ? 7 : 8)));
    movingLines.push(...movingLinesSeed);
  } else {
    lines.forEach((l, i) => {
      lineValues.push(l ? 7 : 8);
      if (movingLines.length === 0) movingLines.push(i + 1);
    });
  }

  const changed = movingLines.length > 0 ? getChangedHexagram(hexagram.name, movingLines) : null;

  // ===== 4. 四柱（節氣定月建、23:00 晚子時換日）=====
  const pillars = getFourPillars(year, month, day, hour);
  const {
    lunarDay, dayGanZhi, monthGanZhi, yearGanZhi, hourGanZhi,
    dayStem, dayBranch, monthBranch
  } = pillars;

  // ===== 5. 納甲、六親、六獸、世應、空亡 =====
  const naJiaLines = getNaJiaLines(hexagram.name, hexagram.element);
  const beasts = getSixBeasts(dayStem);
  const kong = getXunKong(dayGanZhi);
  const yingPos = getYingPosition(hexagram.shi);

  // 先組裝基本爻（不含旺衰），以便 getLineStates 判斷暗動／日破
  let yaoList = naJiaLines.map((line, i) => {
    const pos = i + 1;
    const isMoving = movingLines.includes(pos);
    return {
      ...line,
      position: pos,
      yang: lines[i],
      value: lineValues[i] ?? (lines[i] ? 7 : 8),
      moving: isMoving,
      beast: beasts[i],
      isShi: pos === hexagram.shi,
      isYing: pos === yingPos,
      states: [],
      kong: false
    };
  });

  // ===== 6. B2：旺衰（以月建地支 ＋ 日辰地支判定）=====
  yaoList = yaoList.map(l => ({
    ...l,
    strength: judgeStrength(monthBranch, dayBranch, l)
  }));

  // ===== 7. B3：完整狀態徽章（月破／日破／暗動／月合／日合）=====
  // 空破優先級：休囚靜爻逢空又逢日沖，一律裁決為「日破（空破）」，並下調旺衰，不可再標沖起／沖實
  yaoList = yaoList.map(l => {
    const { states, flags } = getLineStates(l, { kongBranches: kong, monthBranch, dayBranch });
    if (!flags.dayBreak || !l.strength || l.strength.level === '衰') {
      return { ...l, states, flags, kong: flags.kong };
    }
    return {
      ...l,
      states,
      flags,
      kong: flags.kong,
      strength: {
        ...l.strength,
        level: '衰',
        score: Math.min(l.strength.score ?? 0, -2),
        desc: `${l.strength.desc || '無明顯生剋'}、日破（沖散偏弱，非沖起）`
      }
    };
  });

  // ===== 8. LY2：飛伏神（僅缺位六親掛載伏神，含日月出伏判定）=====
  yaoList = applyHiddenLines({ hexagram, yaoList, monthBranch, dayBranch, kongBranches: kong });

  // ===== 9. B1：變爻（變爻六親一律以本卦宮五行計算）=====
  const { changedLines, byPosition: changedByPosition } = computeChangedLines({
    hexagram,
    changedHexagram: changed,
    yaoList,
    movingLines
  });

  // 將變爻掛回動爻
  yaoList = yaoList.map(l => {
    const cl = changedByPosition.get(l.position);
    return cl ? { ...l, changedLine: cl } : l;
  });

  // ===== 10. 用神與極性先決（風險型官鬼回頭生不得誤寫「轉機與後援」）=====
  let scenarioCfg;
  let inferredQuestionMapping = null;
  if (options.useGodRelative && RELATIVE_MEANING[options.useGodRelative]) {
    scenarioCfg = { ...resolveScenarioConfig(scenario, querentGender), relative: options.useGodRelative };
  } else if (scenario === 'general' && question) {
    inferredQuestionMapping = inferUseGodFromQuestion(question);
    if (inferredQuestionMapping?.primary) {
      const p = inferredQuestionMapping.primary;
      const s = inferredQuestionMapping.secondary;
      scenarioCfg = {
        relative: p.relative,
        secondaryRelative: s ? s.relative : null,
        label: s
          ? `自動映射：主「${p.relative}」／副「${s.relative}」`
          : `自動映射：主「${p.relative}」`,
        hint: `依提問關鍵字「${p.matched.join('、')}」判定主用神為${p.relative}（${p.hint}）${s ? `；副用神為${s.relative}（關鍵字：${s.matched.join('、')}）` : ''}`,
        autoMapped: true,
        inferred: inferredQuestionMapping
      };
    } else {
      scenarioCfg = resolveScenarioConfig(scenario, querentGender);
    }
  } else {
    scenarioCfg = resolveScenarioConfig(scenario, querentGender);
  }

  const { useGod: foundUseGod, candidates } = selectUseGod(yaoList, scenarioCfg.relative, {
    kongBranches: kong, monthBranch, dayBranch
  });

  let useGod = foundUseGod || null;
  let useGodCandidates = candidates;

  // 本卦無用神 → 自動取伏神作為用神（同步計算旺衰與月破／日沖／日合等狀態，保持單一事實源）
  if (!useGod && scenarioCfg.relative !== '世爻') {
    const hidden = fallbackToHiddenUseGod(yaoList, scenarioCfg.relative);
    if (hidden) {
      const hStrength = judgeStrength(monthBranch, dayBranch, hidden);
      const { states: hStates, flags: hFlags } = getLineStates({ ...hidden, strength: hStrength }, { kongBranches: kong, monthBranch, dayBranch });
      useGod = { ...hidden, strength: hStrength, states: hStates, flags: hFlags, kong: hFlags.kong };
    }
  }

  const useGodPolarity = inferUseGodPolarity(question, useGod);
  if (useGodPolarity === 'risk' && scenarioCfg.autoMapped) {
    scenarioCfg.hint = scenarioCfg.hint.replace('壓力、負荷趕工、加班、審核考核、主管責任、查緝約束與風險', '查緝約束、官司麻煩與安全風險');
  }

  // ===== 11. LY3：變爻五大作用（帶入用神極性：主用神與助長風險之原神回頭生皆翻轉）=====
  const prelimRoles = assignRoles(yaoList, useGod);
  const roleByPos = new Map(prelimRoles.map(l => [l.position, l.role]));
  const changeRelations = [];
  for (const mv of yaoList.filter(l => l.moving && l.changedLine)) {
    const isRiskFeed = useGodPolarity === 'risk' && (
      (useGod && !useGod.isHidden && useGod.position === mv.position) ||
      roleByPos.get(mv.position) === '原神'
    );
    const rels = computeChangeRelations({
      original: mv,
      changed: mv.changedLine,
      kongBranches: kong,
      monthBranch,
      dayBranch,
      useGodPolarity,
      isUseGodLine: Boolean(isRiskFeed)
    });
    for (const r of rels) {
      changeRelations.push({ ...r, position: mv.position });
    }
  }

  // ===== 12. LY2：四神角色標記 =====
  yaoList = assignRoles(yaoList, useGod);

  const shiYao = yaoList.find(l => l.isShi) || yaoList[yaoList.length - 1];
  const yingYao = yaoList.find(l => l.isYing) || yaoList[0];

  // ===== 13. LY3：五層結構化因果流 =====
  const interactions = buildInteractions({
    yaoList,
    changedByPosition,
    dayGanZhi,
    dayBranch,
    monthBranch,
    kongBranches: kong,
    useGod,
    shiYao,
    secondaryRelative: scenarioCfg.secondaryRelative || null
  });

  const keyInteractions = pickKeyInteractions(interactions, 3);

  // ===== 15. 主要角色淨作用結算表（先算結算表，再供高階分析與應期同源讀取動態淨分）=====
  const prelimAdvanced = buildAdvancedAnalysis({
    yaoList,
    hexagram,
    changedHexagram: changed,
    lines,
    changedLines: changed ? changed.lines : [],
    movingLines,
    useGod,
    shiPosition: hexagram.shi,
    dayBranch,
    monthBranch,
    dayStem,
    yearBranch: pillars.yearBranch,
    hourBranch: pillars.hourBranch,
    kongBranches: kong,
    dayGanZhi,
    calendarYear: year,
    calendarMonth: month,
    calendarDay: day,
    changeRelations,
    useGodPolarity,
    interactions
  });
  const netImpactLedger = buildNetImpactLedger({
    yaoList,
    useGod,
    shiYao,
    yingYao,
    secondaryRelative: scenarioCfg.secondaryRelative || null,
    monthBranch,
    dayBranch,
    changeRelations,
    changedByPosition,
    tripleHarmonies: prelimAdvanced.tripleHarmonies || []
  });
  const advanced = {
    ...prelimAdvanced,
    yingQi: buildAdvancedAnalysis({
      yaoList,
      hexagram,
      changedHexagram: changed,
      lines,
      changedLines: changed ? changed.lines : [],
      movingLines,
      useGod,
      shiPosition: hexagram.shi,
      dayBranch,
      monthBranch,
      dayStem,
      yearBranch: pillars.yearBranch,
      hourBranch: pillars.hourBranch,
      kongBranches: kong,
      dayGanZhi,
      calendarYear: year,
      calendarMonth: month,
      calendarDay: day,
      changeRelations,
      useGodPolarity,
      netImpactLedger
    }).yingQi
  };

  // ===== 15b. 逐爻權威狀態仲裁表（Canonical Line State，單一事實來源）=====
  // 每爻只保留唯一最終裁決，供【本卦格局】【五層因果流】【應期時窗】【方案風險映射】【白話摘要】統一引用
  const canonicalLineStates = yaoList.map(l => {
    const st = l.states || [];
    const isVoid = st.includes('空');
    const isDayBreak = st.includes('日破');
    const flag = isVoid && isDayBreak ? '空破並見' : isDayBreak ? '日破' : isVoid ? '旬空' : st.includes('月破') ? '月破' : '';
    const tombBranches = { 木: '未', 火: '戌', 土: '戌', 金: '丑', 水: '辰' };
    const isDayTomb = Boolean(dayBranch && tombBranches[l.element] === dayBranch);
    const extraStates = [
      ...st.filter(x => !['空', '日破', '月破'].includes(x)),
      ...(isDayTomb ? ['日墓'] : [])
    ];
    const extraText = extraStates.length ? `；兼見${extraStates.join('、')}` : '';
    const body = flag === '空破並見'
      ? '忌沖起：空且日破、非旺相，按散亂難用論'
      : flag === '日破' ? '沖散偏弱，非沖起（因日破降階）'
        : flag === '旬空' ? '待填實／出空'
          : flag === '月破' ? '受月令壓制，力道打折'
            : (extraStates.length ? `狀態：${extraStates.join('・')}` : '無特殊空破');
    const h = l.hiddenLine;
    return {
      position: l.position,
      stemBranch: `${l.stem}${l.branch}`,
      relative: l.relative,
      role: l.role || '閒神',
      moving: l.moving,
      isShi: l.isShi,
      isYing: l.isYing,
      strength: l.strength?.level || '平',
      flags: [...(flag ? [flag] : []), ...extraStates],
      verdict: `${flag ? `${flag}｜` : ''}${body}${flag && extraText ? extraText : ''}${h ? `；伏神${h.stem}${h.branch}（${h.relative}・${h.strength?.level || '平'}）${h.canEmerge ? '可出伏' : '暫難出伏'}：${h.emergeReason}` : ''}`
    };
  });

  // ===== 16. 白話決策摘要 =====
  const summary = buildSummary({
    hexagram: { ...hexagram, ying: yingPos }, yaoList, changed, movingLines, useGod,
    strength: useGod?.strength || { level: '平', desc: '' },
    scenarioCfg, scenario, dayGanZhi, monthGanZhi, hourGanZhi,
    kong, shiYao, yingYao, keyInteractions, changeRelations, netImpactLedger, useGodPolarity
  });

  // ===== 16. v5.3 免費六維全解 =====
  const sixDimensions = buildSixDimensions({
    yaoList, hexagram, changed, useGod, shiYao, advanced,
    scenarioCfg, dayGanZhi, monthGanZhi
  });

  return {
    engine: 'liuyao',
    method: castMethodLabel,
    castDetail,
    hexagram: {
      name: hexagram.name,
      palace: hexagram.palace,
      element: hexagram.element,
      type: hexagram.type,
      shi: hexagram.shi,
      ying: yingPos,
      upperTrigram: hexagram.upperTrigram,
      lowerTrigram: hexagram.lowerTrigram
    },
    changedHexagram: changed ? {
      name: changed.name,
      palace: changed.palace,
      element: changed.element,
      type: changed.type,
      shi: changed.shi
    } : null,
    yaoList,
    changedLines,
    movingLines,
    coinRecords,
    dayGanZhi,
    monthGanZhi,
    yearGanZhi,
    hourGanZhi,
    kong,
    useGod: useGod ? { ...useGod, strength: useGod.strength || judgeStrength(monthBranch, dayBranch, useGod) } : null,
    useGodCandidates,
    scenario,
    scenarioConfig: scenarioCfg,
    querentGender,
    shiYao,
    yingYao,
    // v5.0 新增欄位
    dayStem,
    monthBranch,
    dayBranch,
    monthStem: pillars.monthStem,
    yearStem: pillars.yearStem,
    yearBranch: pillars.yearBranch,
    hourBranch: pillars.hourBranch,
    isLateZiHour: pillars.isLateZiHour,
    calendarDate: `${year}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`,
    questionMapping: inferredQuestionMapping,
    useGodPolarity,
    changeRelations,
    interactions,
    netImpactLedger,
    canonicalLineStates,
    keyInteractions,
    tripleHarmony: detectTripleHarmony(yaoList.map(l => l.branch)),
    summary,
    // v5.1 新增欄位（洋蔥高階斷法）
    advanced,
    // v5.3 新增欄位（免費六維全解）
    sixDimensions,
    lunar: {
      lunarFullText: `${lunarDay.getLunarMonth().getName()}${lunarDay.getName()}`,
      term: lunarDay.getSolarDay().getTerm().getName(),
      yi: toTraditionalList(lunarDay.getRecommends().map(t => t.getName())),
      ji: toTraditionalList(lunarDay.getAvoids().map(t => t.getName()))
    }
  };
}

/**
 * 建立白話決策摘要（確定性、無幻覺）
 */
function buildSummary(ctx) {
  const {
    hexagram, yaoList, changed, movingLines, useGod, strength,
    scenarioCfg, scenario, dayGanZhi, kong, shiYao, yingYao,
    keyInteractions = [], changeRelations = [], netImpactLedger = []
  } = ctx;

  // 統計實際逆風訊號：僅計入「損害世爻／用神／原神」之破局或變爻逆風（忌神／仇神逢月破或回頭剋屬利多，不得誤算為逆風！）
  const headwinds = [];
  const lineByPos = new Map(yaoList.map(l => [l.position, l]));
  const isHelpfulLine = (l) => Boolean(l && (l.isShi || l.role === '用神' || l.role === '原神'));
  if (yaoList.some(l => l.role === '忌神' && l.moving && !(l.states || []).includes('月破'))) headwinds.push('忌神發動剋用神');
  if (shiYao?.kong) headwinds.push('世爻落旬空');
  if (yaoList.some(l => l.moving && isHelpfulLine(l) && (l.states || []).includes('月破'))) headwinds.push('關鍵動爻逢月破');
  const hitCrTypes = [...new Set(
    changeRelations
      .filter(r => ['伏吟', '回頭剋', '化洩', '相害'].includes(r.type) && isHelpfulLine(lineByPos.get(r.position)))
      .map(r => r.type)
  )];
  if (hitCrTypes.length) headwinds.push(`關鍵變爻見${hitCrTypes.join('、')}`);
  const hasHeadwinds = headwinds.length > 0;

  const paras = [];

  // 1. 卦象定位
  paras.push({
    title: '卦象定位',
    text: `本卦為「${hexagram.name}」，屬${hexagram.palace}宮${hexagram.element}，${hexagram.type}卦。世爻在${hexagram.shi}爻（代表你），應爻在${hexagram.ying ?? yingYao?.position}爻（代表對方或環境）。` +
      (changed ? `動爻${movingLines.join('、')}爻，變為「${changed.name}」，代表事情下一步會往這個方向走。` : '六爻皆靜，代表局勢穩定但尚未明朗，主看世應與用神。')
  });

  // 2. 用神狀態
  const dayBranchFromGz = dayGanZhi ? dayGanZhi.slice(-1) : '';
  const shiDayTags = [
    ...(shiYao.states || []),
    ...(dayBranchFromGz && OVERCOMES[BRANCH_ELEMENT[dayBranchFromGz]] === shiYao.element ? [`受日辰${dayBranchFromGz}剋`] : []),
    ...(dayBranchFromGz && BRANCH_CLASH[shiYao.branch] === dayBranchFromGz ? [`日辰${dayBranchFromGz}沖`] : []),
    ...(dayBranchFromGz && BRANCH_COMBINE[shiYao.branch] === dayBranchFromGz && !shiYao.states?.includes('日合') ? [`日辰${dayBranchFromGz}合`] : [])
  ].filter(Boolean);
  const uniqueShiTags = [...new Set(shiDayTags)];
  if (useGod) {
    // 六親語意依領域切分：感情／社交題不得外洩金錢、報價、預算等財務詞彙
    const socialHint = scenario === 'love' || (scenarioCfg.hint || '').includes('異性');
    const SOCIAL_MEANING = { 妻財: '異性對象／互動關係（非本題的財務意涵）', 官鬼: '對方態度、壓力與關係中的制約' };
    const hintText = socialHint ? (SOCIAL_MEANING[scenarioCfg.relative] || RELATIVE_MEANING[scenarioCfg.relative] || scenarioCfg.relative) : scenarioCfg.hint;
    // 持世（isWorldLine）與伏於世下（isHiddenUnderWorld）嚴格分開：後者飛神為世、伏神是用神，絕不可標「用神持世」
    const isWorldLine = typeof useGod.isWorldLine === 'boolean' ? useGod.isWorldLine : Boolean(useGod.isShi && !useGod.isHidden);
    const isHiddenUnderWorld = typeof useGod.isHiddenUnderWorld === 'boolean'
      ? useGod.isHiddenUnderWorld
      : Boolean(useGod.isHidden && useGod.hiddenHost === shiYao?.position);
    const shiUseGodNote = isWorldLine
      ? '（※ 用神持世：核心訊號）'
      : (isHiddenUnderWorld
        ? `（※ 用神伏於第${useGod.hiddenHost}爻世爻之下：風險暗藏、並非持世）`
        : '');
    const stateText = useGod.states?.length ? `，目前${useGod.states.join('、')}` : '';
    const strengthDesc = {
      旺: ctx.useGodPolarity === 'risk' ? '靜態當令偏強（風險基數偏高）' : '力量充沛，事在人為',
      相: ctx.useGodPolarity === 'risk'
        ? '靜態月日有氣（風險基數仍在，須併參動態淨分與解厄力道）'
        : (hasHeadwinds ? '單看月日底子尚可，但卦中有逆風牽制，宜審慎推進' : '中上之勢，可放心推進'),
      平: ctx.useGodPolarity === 'risk' ? '靜態力量中性（風險未完全消退）' : '力量中性，進退皆可但無明顯優勢',
      衰: ctx.useGodPolarity === 'risk' ? '靜態力量偏弱（風險底子較低）' : '力量偏弱，需要外部協助'
    }[strength.level] || '';

    const hiddenHostLine = useGod.isHidden ? yaoList.find(l => l.position === useGod.hiddenHost) : null;
    const flyHideLabel = useGod.hiddenRelation === '剋'
      ? '飛神剋伏神'
      : (useGod.hiddenRelation === '生'
        ? '飛神生伏神'
        : (useGod.hiddenToFlyRelation === '生'
          ? '伏神生飛神（伏生飛・洩氣）'
          : (useGod.hiddenToFlyRelation === '剋' ? '伏神剋飛神（伏去剋飛）' : '飛伏比和')));
    const posDesc = useGod.isHidden
      ? `伏神${useGod.stem || ''}${useGod.branch}（${useGod.element}）藏於第${useGod.hiddenHost}爻${hiddenHostLine?.beast || ''}飛神${hiddenHostLine?.stem || ''}${hiddenHostLine?.branch || ''}（${hiddenHostLine?.element || ''}）之下（飛伏關係：${flyHideLabel}${hiddenHostLine?.kong ? '；飛神落旬空暫緩壓制' : ''}${hiddenHostLine?.states?.includes('月破') ? '；飛神逢月破壓制大減' : ''}。${useGod.emergeReason || ''}）`
      : `用神落${useGod.position}爻${useGod.branch}（${useGod.element}），${useGod.beast}臨${stateText}`;

    paras.push({
      title: `用神狀態（${scenarioCfg.label}）`,
      text: `以${scenarioCfg.relative}為用神（${hintText}）${shiUseGodNote}。${posDesc}。` +
        // 旺衰歸因必須說明來源：臨月建屬月令，不可寫進「以某日推之」的日辰句。
        `整體對照${ctx.monthGanZhi ? `${ctx.monthGanZhi}月、` : ''}${dayGanZhi}日，${strengthDesc}（${strength.desc || '無明顯生剋'}${strength.desc?.includes('臨月建') ? '；臨月建旺來自月令，非日辰' : ''}）。` +
        (useGod.kong
          ? (ctx.useGodPolarity === 'risk'
            ? '需注意：風險用神逢空，代表風險當下尚未落地成形，但出空填實後仍須提防。'
            : '需注意：用神逢空亡，此事可能落空或延後，別把希望全押在這一項。')
          : '') +
        (useGod.states?.includes('日沖') ? '用神受日沖，容易生變或被迫調整，時程上要留彈性。' : '') +
        (useGod.states?.includes('月破')
          ? (ctx.useGodPolarity === 'risk'
            ? '用神逢月破，外部大環境直接壓制這件事，風險不易成形、暫時受到壓制。'
            : '用神逢月破，外部大環境直接壓制這件事，短期內不容易突破。')
          : '') +
        (useGod.states?.includes('暗動') ? '用神暗動，表面上沒事但底下正在變，看得出「無聲的進展」。' : '')
    });
  } else if (scenarioCfg.relative === '世爻') {
    paras.push({
      title: '局勢總覽',
      text: `本題未指定單一六親用神，改以世爻自身狀態判斷：世爻在${shiYao.position}爻${shiYao.branch}（${shiYao.element}），${shiYao.beast}臨${uniqueShiTags.length ? '，狀態：' + uniqueShiTags.join('、') : '，無特殊狀態'}。`
    });
  } else {
    paras.push({
      title: '局勢總覽',
      text: `此卦不見明顯的${scenarioCfg.relative}用神，代表核心對象尚未浮上檯面，改併參世爻狀態：世爻在${shiYao.position}爻${shiYao.branch}（${shiYao.element}），${shiYao.beast}臨${uniqueShiTags.length ? '，狀態：' + uniqueShiTags.join('、') : '，無特殊狀態'}。`
    });
  }

  // 3. 世應關係
  paras.push({
    title: '世應關係',
    text: getShiYingRelation(shiYao, yingYao, ctx.useGodPolarity || 'beneficial')
  });

  // 4. 空亡
  if (kong.length) {
    const kongLines = yaoList.filter(l => l.kong);
    paras.push({
      title: '旬空提醒',
      text: `${dayGanZhi}日屬${getXunName(dayGanZhi)}，${kong.join('、')}爻空亡。` +
        (kongLines.length
          ? `其中${kongLines.map(l => `${l.position}爻${l.relative}${l.role && l.role !== '閒神' ? `（${l.role}）` : ''}`).join('、')}落在空亡範圍。` +
            kongLines.map(l => {
              if (ctx.useGodPolarity === 'risk' && (l.role === '用神' || l.role === '原神')) {
                return `${l.position}爻為風險／助長風險之${l.role}：逢空代表風險暫未落地，但要防出空填實，不宜主動觸發。`;
              }
              if (ctx.useGodPolarity === 'risk' && (l.role === '忌神' || l.role === '仇神')) {
                return `${l.position}爻兼${l.role}：空亡代表削弱風險之力量暫懸未實，出空後方能真正緩衝，切勿趁空冒險。`;
              }
              if (l.role === '忌神' || l.role === '仇神') {
                return `${l.position}爻兼${l.role}：空亡代表阻礙暫懸，可趁出空前推進，但要防填實後阻力轉重，不宜主動去「落實」它。`;
              }
              if (l.role === '用神' || l.role === '原神') {
                return `${l.position}爻為${l.role}：這一部分需要「實做」才會落實，光靠計畫容易延後。`;
              }
              return ctx.useGodPolarity === 'risk'
                ? `${l.position}爻為${l.role || '閒神'}${l.hiddenLine ? `（飛神，下伏${l.hiddenLine.relative}${l.hiddenLine.branch}）` : ''}：短期懸而未決，等填實或沖空後才見明確變化。`
                : `${l.position}爻為${l.role || '閒神'}：短期懸而未決，等填實或沖空後才有明確進展。`;
            }).join('')
          : '本卦無爻落空亡，事情較能如實反映。')
    });
  }

  // 5. v5.0：動變與核心作用（白話因果）
  if (keyInteractions.length > 0) {
    paras.push({
      title: '動變與核心作用',
      text: keyInteractions.map(i => `・${i.plainText}`).join('\n')
    });
  }

  // 6. v5.0：變爻作用摘要（依 爻位:類型 去重，不可誤刪同類型不同爻如 2爻/3爻 雙伏吟）
  if (changeRelations.length > 0) {
    const uniq = [];
    const seen = new Set();
    for (const r of changeRelations) {
      const key = `${r.position}:${r.type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      uniq.push(r);
    }
    paras.push({
      title: '變爻作用',
      text: uniq.map(r => `・第${r.position}爻 ${r.type}：${r.plainText}`).join('\n')
    });
  }

  // 7. 行動建議
  paras.push({
    title: '行動建議',
    text: buildAdvice({ scenario, hexagram, useGod, strength, movingLines, changed, headwinds, netImpactLedger, shiYao, useGodPolarity: ctx.useGodPolarity || 'beneficial' })
  });

  return paras;
}

/**
 * 世應關係白話
 */
function getShiYingRelation(shiYao, yingYao, useGodPolarity = 'beneficial') {
  const shiEl = shiYao.element;
  const yingEl = yingYao.element;
  const isClash = Boolean(shiYao.branch && yingYao.branch && BRANCH_CLASH[shiYao.branch] === yingYao.branch);
  const isCombine = Boolean(shiYao.branch && yingYao.branch && BRANCH_COMBINE[shiYao.branch] === yingYao.branch);
  const clashSuffix = isClash
    ? `但地支${shiYao.branch}${yingYao.branch}相沖${yingYao.moving ? '（應爻發動沖世）' : ''}${shiYao.kong ? '（世爻落空被沖）' : ''}，執行節奏與作法存在正面摩擦，不宜視為平和無礙。`
    : '';

  if (shiEl === yingEl) {
    if (isClash) {
      return `世爻（${shiYao.relative}・${shiYao.branch}）與應爻（${yingYao.relative}・${yingYao.branch}）雖同屬${shiEl}、大方向相近，${clashSuffix}`;
    }
    if (isCombine) {
      return `世爻（${shiYao.relative}・${shiYao.branch}）與應爻（${yingYao.relative}・${yingYao.branch}）同屬${shiEl}且地支相合，立場與節奏高度契合。`;
    }
    return `世爻（${shiYao.relative}）與應爻（${yingYao.relative}）同屬${shiEl}，雙方立場接近、頻率相近。這通常代表對方跟你想的是同一件事，但也代表彼此沒有明顯助力，${useGodPolarity === 'risk' ? '若決定行動仍須自行承擔風險與節奏。' : '需要靠你自己推進。'}`;
  }
  if (GENERATES[shiEl] === yingEl) {
    if (useGodPolarity === 'risk') {
      const sourceRel = yingYao.relative || '對方';
      return `世爻${shiEl}生應爻${yingEl}，你的行動／花費持續供養風險助源（應爻${sourceRel}），宜止損控支出、勿再投入。${clashSuffix}`;
    }
    return `世爻${shiEl}生應爻${yingEl}，你在供養對方。${clashSuffix || '這段關係需要你持續投入，對方未必等量回應，容易有「我付出比較多」的感受。要先談清楚界線。'}`;
  }
  if (GENERATES[yingEl] === shiEl) {
    return `應爻${yingEl}生世爻${shiEl}，對方或環境在方向上較願意配合你。${clashSuffix || '這是有利的立場，但仍要實際推進才會落地，不代表事情自動成。'}`;
  }
  if (OVERCOMES[shiEl] === yingEl) {
    const shiWeakTags = (!shiYao.moving ? (shiYao.states || []).filter(s => s === '日破' || s === '月破' || s === '空') : []);
    if (shiWeakTags.length || (!shiYao.moving && shiYao.strength?.level === '衰')) {
      const stateLabel = shiWeakTags.join('・') || '衰弱';
      return `世爻${shiEl}雖名義剋應爻${yingEl}，但世爻靜守且${stateLabel}，無力反制${yingYao.moving ? '旺動之' : ''}應爻，當下並不佔上風，主導權偏弱。${clashSuffix}`;
    }
    return `世爻${shiEl}剋應爻${yingEl}，你佔上風、有主導權。${clashSuffix || '宜留意互動分寸，強推反易讓對方感到壓力而退縮。'}`;
  }
  if (OVERCOMES[yingEl] === shiEl) {
    if (useGodPolarity === 'risk') {
      const shiIsUseGod = shiYao.relative === '官鬼';
      const yingIsRisk = yingYao.relative === '子孫' || yingYao.relative === '妻財';
      const yingState = `應爻${yingYao.position}爻${yingYao.branch}${yingYao.relative}目前${yingYao.strength?.level || '平'}${yingYao.strength?.level === '衰' ? '（剎車力道偏弱，踩不太住）' : ''}`;
      if (shiIsUseGod && yingIsRisk) {
        return `應爻${yingEl}（${yingYao.relative}）剋世爻${shiEl}（${shiYao.relative}），在問風險的題目裡代表緩衝／解厄力量正在制壓你身上的風險因子（子孫主避險放鬆，非監管查緝；監管查緝屬官鬼），屬於「環境替你踩剎車」的結構，並非對方壓力大於你。${yingState}。${clashSuffix || '但被剋的一方仍會感到緊繃，請順勢收斂，不要誤以為有保護就放膽衝。'}`;
      }
      return `應爻${yingEl}剋世爻${shiEl}，在風險題中代表外部環境正在壓制你的行動空間，該時段被盯上的機率偏高。${yingState}。${clashSuffix || '此時硬闖代價很高，比較務實的做法是降低曝光、調整時段或目標。'}`;
    }
    return `應爻${yingEl}剋世爻${shiEl}，對方或環境的壓力大於你的支撐。${clashSuffix || '此時硬推代價很高，比較務實的做法是調整目標或尋求外部資源，而不是正面硬碰。'}`;
  }
  return `世爻（${shiYao.relative}）與應爻（${yingYao.relative}）互不相干。${clashSuffix || '雙方在意的事不同，溝通成本偏高，需要先找到共同訴求。'}`;
}

/**
 * 依場景產出行動建議（確定性規則）
 */
function buildAdvice({ scenario, hexagram, useGod, strength, movingLines, changed, headwinds = [], shiYao = null, netImpactLedger = [], useGodPolarity = 'beneficial' }) {
  const parts = [];

  const base = {
    career: '事業',
    love: '感情',
    love_female: '感情',
    love_male: '感情',
    consumption: '這筆消費',
    health: '身心狀況',
    study: '這次進修',
    general: '這件事'
  }[scenario] || '這件事';

  if (movingLines.length === 0) {
    parts.push(`${base}目前格局穩定、六爻皆靜，尚未出現明確轉折訊號。`);
  } else {
    parts.push(`${base}已有變數（共 ${movingLines.length} 個動爻：第 ${movingLines.join('、')} 爻動，變為${changed ? changed.name : '變卦'}）。`);
  }

  if (useGod) {
    const s = strength.level;
    const godRow = (netImpactLedger || []).find(a => a.label === '主用神');
    const netMatch = godRow?.externalAxis?.match(/加權淨分：([+-]?[\d.]+)/);
    const netNote = netMatch ? `（動態加權淨分 ${netMatch[1]}：${godRow.verdict}）` : '';
    if (useGodPolarity === 'risk') {
      const netVal = netMatch ? parseFloat(netMatch[1]) : 0;
      if (netMatch && netVal <= -1) {
        parts.push(`風險用神（${useGod.relative}）靜態雖為「${s}」，但動態已受制承壓${netNote}：風險與解厄力量拉扯，仍宜保守避險、勿輕忽硬闖。`);
      } else if (netVal >= 1 || (!netMatch && (s === '旺' || s === '相'))) {
        parts.push(`風險用神（${useGod.relative}）偏強${netNote}，代表壓力與潛在風險正在升溫，建議暫緩或保守避險，勿硬闖。`);
      } else {
        parts.push(`風險用神（${useGod.relative}）力量拉扯持平${netNote}，風險並未完全解除，宜控管敞口、留退路。`);
      }
    } else if (s === '旺' || s === '相') {
      if (headwinds.length) {
        parts.push(`用神底子尚在${netNote}，但卦見逆風（${headwinds.join('、')}），不宜硬衝；建議保留緩衝與退路，優先控管風險。`);
      } else {
        parts.push(`用神有力${netNote}，${base}具備推進條件，可依計畫執行。`);
      }
    } else if (s === '衰') {
      parts.push(`用神偏弱${netNote}，${base}單靠你推會吃力。務必先找助力或降低目標，硬扛只會消耗自己。`);
    } else {
      parts.push(`用神力量中性（平）${netNote}，${base}靜態未見一面倒優勢，請併參動態加權淨分與實際風險承擔。`);
    }
    if (useGod.kong) {
      parts.push(useGodPolarity === 'risk'
        ? `風險用神逢空不代表安全，切勿抱僥倖心理硬闖；先避開高風險場域。`
        : `用神逢空，${base}短期內可能看不到實際回報。把焦點放在「把流程走完」而不是「立刻看到結果」。`);
    }
    if (useGod.isHidden) {
      const hiddenUnderWorld = typeof useGod.isHiddenUnderWorld === 'boolean'
        ? useGod.isHiddenUnderWorld
        : Boolean(useGod.hiddenHost === shiYao?.position);
      if (useGodPolarity === 'risk') {
        parts.push(hiddenUnderWorld
          ? `用神（${useGod.relative}）伏於世爻之下，風險暗藏在你身邊、尚未浮上檯面；${base}暫處潛伏，切勿主動觸發、試探或制造接觸，先收斂曝光並保留退路。`
          : `用神（${useGod.relative}）伏藏未出，${base}風險尚未浮上檯面；暫勿主動觸發，避免驚動或引來查緝，先觀察並保留退路。`);
      } else {
        parts.push(`用神藏在伏神之下，${base}目前還沒浮上檯面，需要你主動去啟動、創造機會，才看得到回應。`);
      }
    }
  }

  if (hexagram.type === '本宮') {
    parts.push(`本卦為${hexagram.name}（${hexagram.palace}宮本宮六沖卦），內外六爻皆相沖，節奏起伏較明顯。`);
  } else if (hexagram.type === '歸魂') {
    parts.push(useGodPolarity === 'risk'
      ? '歸魂卦主「回頭、收束」，宜收束止損、勿外出開新局。'
      : '歸魂卦主「回頭、收束」，與其開新局不如把手上沒收尾的事收拾好。');
  } else if (hexagram.type === '游魂') {
    const hints = [
      shiYao?.kong ? `世爻${shiYao.position}爻落空` : '',
      movingLines.length ? `第${movingLines.join('、')}爻發動` : '六爻皆靜'
    ].filter(Boolean).join('、');
    parts.push(`游魂卦主局勢游移未定（${hints}），建議先定好停損界線與時限再決定進退。`);
  }

  return parts.join('');
}

export {
  castLiuYao,
  castCoin,
  rollCoins,
  buildHexagramFromLines,
  getChangedHexagram,
  getNaJiaLines,
  getSixRelative,
  getSixBeasts,
  getXunKong,
  getXunName,
  getYingPosition,
  parseTrigrams,
  NAJIA_TRIGRAMS,
  EIGHT_PALACES,
  PALACE_INDEX,
  RELATIVE_MEANING,
  SCENARIO_USE_GOD,
  BRANCH_ELEMENT,
  STEM_ELEMENT,
  BRANCH_CLASH,
  BRANCH_COMBINE,
  EARTH_BRANCHES,
  HEAVEN_STEMS,
  GENERATES,
  OVERCOMES,
  // v5.0 新增匯出
  judgeStrength,
  getLineStates,
  computeChangedLines,
  applyHiddenLines,
  assignRoles,
  selectUseGod,
  fallbackToHiddenUseGod,
  computeChangeRelations,
  buildInteractions,
  buildNetImpactLedger,
  pickKeyInteractions,
  relationOf,
  detectTripleHarmony,
  getFourPillars,
  getPalaceBaseHexagram,
  resolveScenarioConfig,
  // v5.1–v5.3 新增匯出
  castByThreeNumbers,
  castByTime,
  castByManualValues,
  rollThreeNumbers,
  buildAdvancedAnalysis,
  buildSixDimensions
};
