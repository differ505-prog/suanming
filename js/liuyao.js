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
  pickKeyInteractions,
  relationOf,
  detectTripleHarmony
} from './liuyao-rules.js';

import { buildAdvancedAnalysis } from './liuyao-advanced.js';
import { buildSixDimensions } from './liuyao-dimensions.js';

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
  yaoList = yaoList.map(l => {
    const { states, flags } = getLineStates(l, { kongBranches: kong, monthBranch, dayBranch });
    return { ...l, states, flags, kong: flags.kong };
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

  // ===== 10. LY3：變爻五大作用 =====
  const changeRelations = [];
  for (const mv of yaoList.filter(l => l.moving && l.changedLine)) {
    const rels = computeChangeRelations({
      original: mv,
      changed: mv.changedLine,
      kongBranches: kong,
      monthBranch,
      dayBranch
    });
    for (const r of rels) {
      changeRelations.push({ ...r, position: mv.position });
    }
  }

  // ===== 11. 用神（多現篩選 → 伏神回退）=====
  // v5.2 V52-2：代占對象可覆寫用神六親（代占父母→父母爻、代占子女→子孫爻…）
  const scenarioCfg = (options.useGodRelative && RELATIVE_MEANING[options.useGodRelative])
    ? { ...resolveScenarioConfig(scenario, querentGender), relative: options.useGodRelative }
    : resolveScenarioConfig(scenario, querentGender);

  const { useGod: foundUseGod, candidates } = selectUseGod(yaoList, scenarioCfg.relative, {
    kongBranches: kong, monthBranch, dayBranch
  });

  let useGod = foundUseGod || null;
  let useGodCandidates = candidates;

  // 本卦無用神 → 自動取伏神作為用神
  if (!useGod && scenarioCfg.relative !== '世爻') {
    const hidden = fallbackToHiddenUseGod(yaoList, scenarioCfg.relative);
    if (hidden) {
      useGod = { ...hidden, strength: judgeStrength(monthBranch, dayBranch, hidden) };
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
    useGod,
    shiYao
  });

  const keyInteractions = pickKeyInteractions(interactions, 3);

  // ===== 14. 白話決策摘要 =====
  const summary = buildSummary({
    hexagram: { ...hexagram, ying: yingPos }, yaoList, changed, movingLines, useGod,
    strength: useGod?.strength || { level: '平', desc: '' },
    scenarioCfg, scenario, dayGanZhi, monthGanZhi, hourGanZhi,
    kong, shiYao, yingYao, keyInteractions, changeRelations
  });

  // ===== 15. v5.1 洋蔥高階斷法（V51-1 ＋ V51-2）=====
  const advanced = buildAdvancedAnalysis({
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
    kongBranches: kong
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
    isLateZiHour: pillars.isLateZiHour,
    changeRelations,
    interactions,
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
    keyInteractions = [], changeRelations = []
  } = ctx;

  const paras = [];

  // 1. 卦象定位
  paras.push({
    title: '卦象定位',
    text: `本卦為「${hexagram.name}」，屬${hexagram.palace}宮${hexagram.element}，${hexagram.type}卦。世爻在${hexagram.shi}爻（代表你），應爻在${hexagram.ying ?? yingYao?.position}爻（代表對方或環境）。` +
      (changed ? `動爻${movingLines.join('、')}爻，變為「${changed.name}」，代表事情下一步會往這個方向走。` : '六爻皆靜，代表局勢穩定但尚未明朗，主看世應與用神。')
  });

  // 2. 用神狀態
  if (useGod) {
    const stateText = useGod.states?.length ? `，目前${useGod.states.join('、')}` : '';
    const strengthDesc = {
      旺: '力量充沛，事在人為',
      相: '中上之勢，可放心推進',
      平: '力量中性，進退皆可但無優勢',
      衰: '力量偏弱，需要外部協助'
    }[strength.level] || '';

    const hiddenNote = useGod.isHidden
      ? `（伏神・藏於第 ${useGod.hiddenHost} 爻下，飛伏關係：${useGod.hiddenRelation === '剋' ? '飛神剋伏神' : (useGod.hiddenRelation === '生' ? '伏神生飛神' : '比和')}。${useGod.emergeReason || ''}）`
      : '';

    paras.push({
      title: `用神狀態（${scenarioCfg.label}）`,
      text: `以${scenarioCfg.relative}為用神（${scenarioCfg.hint}）。用神落${useGod.position}爻${useGod.branch}（${useGod.element}），${useGod.beast}臨${stateText}${hiddenNote}。` +
        `以${dayGanZhi}日推之，${strengthDesc}（${strength.desc || '無明顯生剋'}）。` +
        (useGod.kong ? '需注意：用神逢空亡，此事可能落空或延後，別把希望全押在這一項。' : '') +
        (useGod.states?.includes('日沖') ? '用神受日沖，容易生變或被迫調整，時程上要留彈性。' : '') +
        (useGod.states?.includes('月破') ? '用神逢月破，外部大環境直接壓制這件事，短期內不容易突破。' : '') +
        (useGod.states?.includes('暗動') ? '用神暗動，表面上沒事但底下正在變，看得出「無聲的進展」。' : '')
    });
  } else {
    paras.push({
      title: '局勢總覽',
      text: `此卦不見明顯的${scenarioCfg.relative}用神，代表這件事的答案不在單一對象上，應以世爻自身的狀態判斷：世爻在${shiYao.position}爻${shiYao.branch}（${shiYao.element}），${shiYao.beast}臨${shiYao.states?.length ? shiYao.states.join('、') : '無特殊狀態'}。`
    });
  }

  // 3. 世應關係
  paras.push({
    title: '世應關係',
    text: getShiYingRelation(shiYao, yingYao)
  });

  // 4. 空亡
  if (kong.length) {
    const kongLines = yaoList.filter(l => l.kong);
    paras.push({
      title: '旬空提醒',
      text: `${dayGanZhi}日屬${getXunName(dayGanZhi)}，${kong.join('、')}爻空亡。` +
        (kongLines.length
          ? `其中${kongLines.map(l => `${l.position}爻${l.relative}`).join('、')}落在空亡範圍，這些部分需要「實做」才會落實，光靠計畫容易延後。`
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

  // 6. v5.0：變爻作用摘要
  if (changeRelations.length > 0) {
    const uniq = [];
    const seen = new Set();
    for (const r of changeRelations) {
      if (seen.has(r.type)) continue;
      seen.add(r.type);
      uniq.push(r);
    }
    paras.push({
      title: '變爻作用',
      text: uniq.map(r => `・${r.plainText}`).join('\n')
    });
  }

  // 7. 行動建議
  paras.push({
    title: '行動建議',
    text: buildAdvice({ scenario, hexagram, useGod, strength, movingLines, changed })
  });

  return paras;
}

/**
 * 世應關係白話
 */
function getShiYingRelation(shiYao, yingYao) {
  const shiEl = shiYao.element;
  const yingEl = yingYao.element;

  if (shiEl === yingEl) {
    return `世爻（${shiYao.relative}）與應爻（${yingYao.relative}）同屬${shiEl}，雙方立場接近、頻率相近。這通常代表對方跟你想的是同一件事，但也代表彼此沒有明顯助力，需要靠你自己推進。`;
  }
  if (GENERATES[shiEl] === yingEl) {
    return `世爻${shiEl}生應爻${yingEl}，你在供養對方。這段關係需要你持續投入，對方未必等量回應，容易有「我付出比較多」的感受。要先談清楚界線。`;
  }
  if (GENERATES[yingEl] === shiEl) {
    return `應爻${yingEl}生世爻${shiEl}，對方或環境主動支援你。這是六爻裡相當舒服的組合，代表外部條件站在你這邊，該爭取就爭取。`;
  }
  if (OVERCOMES[shiEl] === yingEl) {
    return `世爻${shiEl}剋應爻${yingEl}，你佔上風、有主導權。但要注意「贏了道理輸了關係」，強壓對方會讓後續合作變難。`;
  }
  if (OVERCOMES[yingEl] === shiEl) {
    return `應爻${yingEl}剋世爻${shiEl}，對方或環境的壓力大於你的支撐。此時硬推代價很高，比較務實的做法是調整目標或尋求外部資源，而不是正面硬碰。`;
  }
  return `世爻（${shiYao.relative}）與應爻（${yingYao.relative}）互不相干，雙方在意的事不同。代表你與對方的目標沒有交集，溝通成本會偏高，需要先找到共同訴求。`;
}

/**
 * 依場景產出行動建議（確定性規則）
 */
function buildAdvice({ scenario, hexagram, useGod, strength, movingLines, changed }) {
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
    parts.push(`${base}目前格局穩定、方向未動，這通常代表「還沒到必須表態的時候」。`);
  } else {
    parts.push(`${base}已有變數（${movingLines.length} 爻動，變為${changed ? changed.name : '變卦'}），代表這件事正在移動中。`);
  }

  if (useGod) {
    const s = strength.level;
    if (s === '旺' || s === '相') {
      parts.push(`用神有力，${base}有實質推進的條件，該行動就行動，猶豫的成本比失敗的成本更高。`);
    } else if (s === '衰') {
      parts.push(`用神偏弱，${base}單靠你推會吃力。務必先找助力或降低目標，硬扛只會消耗自己。`);
    } else {
      parts.push(`用神平和，${base}可做可不做，取捨關鍵在「你願不願意花這個時間」，而不是「能不能成」。`);
    }
    if (useGod.kong) {
      parts.push(`用神逢空，${base}短期內可能看不到實際回報。把焦點放在「把流程走完」而不是「立刻看到結果」。`);
    }
    if (useGod.isHidden) {
      parts.push(`用神藏在伏神之下，${base}目前還沒浮上檯面，需要你主動去啟動、創造機會，才看得到回應。`);
    }
  }

  if (hexagram.type === '本宮') {
    parts.push('本宮卦力量最純粹，代表這件事的本質比表面看起來更單純——別被複雜的外在因素誤導。');
  } else if (hexagram.type === '歸魂') {
    parts.push('歸魂卦主「回頭、收束」，與其開新局不如把手上沒收尾的事收拾好。');
  } else if (hexagram.type === '游魂') {
    parts.push('游魂卦主「心不在焉」，你可能人在這裡、念頭卻在別處。先確認自己真正要的是什麼。');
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
