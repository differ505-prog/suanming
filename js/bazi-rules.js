/**
 * 八字規則層（可審計）
 * 與 js/liuyao-rules.js 同一套寫法：每條判斷都附 model／appliedRules／trace／warnings，
 * 明確標示流派與能力邊界，不以偽精確的百分比包裝結論。
 *
 * 已實作模型：
 *  - strength-v1：月令（旺相休囚死）＋通根／透干／生扶，判定身強、身弱、中和
 *  - favorable-v1：以日主強弱取「扶抑用神」（喜用五行、忌神五行）
 */
import { STEM_ELEMENT, BRANCH_ELEMENT, tenGodRelation } from './bazi.js';

const GENERATES = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
const OVERCOMES = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

/** 月令旺相休囚死：以日主五行對月支五行 */
export function getSeasonState(dayElement, monthBranch) {
  const monthEl = BRANCH_ELEMENT[monthBranch];
  if (!dayElement || !monthEl) return { state: '未知', score: 0 };
  if (dayElement === monthEl) return { state: '旺', score: 3 };
  if (GENERATES[monthEl] === dayElement) return { state: '相', score: 2 };
  if (GENERATES[dayElement] === monthEl) return { state: '休', score: -1 };
  if (OVERCOMES[dayElement] === monthEl) return { state: '囚', score: -2 };
  if (OVERCOMES[monthEl] === dayElement) return { state: '死', score: -3 };
  return { state: '未知', score: 0 };
}

/**
 * 旺衰分析
 * @param {object} chart castBazi() 的結果
 */
export function analyzeStrength(chart) {
  if (!chart?.dayMaster?.element) return null;
  const dayEl = chart.dayMaster.element;
  const [yearP, monthP, dayP, hourP] = chart.pillars;
  const monthBranch = monthP?.branch;

  const { state, score: seasonScore } = getSeasonState(dayEl, monthBranch);

  const support = []; // 生扶日主
  const drain = [];   // 耗洩剋日主
  const addPillar = (p, label) => {
    if (!p?.stem) return;
    const stemRel = tenGodRelation(p.tenGod);
    const stemEl = p.stemElement;
    if (['同我', '生我'].includes(stemRel)) support.push(`${label}干${p.stem}${p.tenGod}`);
    else if (stemRel) drain.push(`${label}干${p.stem}${p.tenGod}`);
    const brEl = p.branchElement;
    if (brEl === dayEl || GENERATES[brEl] === dayEl) support.push(`${label}支${p.branch}（${brEl}生扶）`);
    else if (brEl) drain.push(`${label}支${p.branch}（${brEl}耗洩）`);
    // 月令本身不重複計分（已以旺相休囚死計入）
    void stemEl;
  };
  addPillar(yearP, '年');
  if (monthP && monthP.branch !== monthBranch) addPillar(monthP, '月');
  addPillar(dayP, '日');
  addPillar(hourP, '時');

  const total = seasonScore * 2 + support.length - drain.length;
  let level;
  if (total >= 3) level = '身強';
  else if (total <= -2) level = '身弱';
  else level = '中和';

  const warnings = [
    chart.hasHour ? '' : '時辰未定：時柱與其生扶未計入，旺衰僅為初步。',
    '旺衰為公開規則模型的結果，不是科學預測，也不應代替現實決策。'
  ].filter(Boolean);

  return {
    model: 'strength-v1',
    level,
    score: total,
    seasonState: state,
    dayElement: dayEl,
    support,
    drain,
    appliedRules: [
      `月令旺相休囚死：日主${dayEl}生於${monthBranch}月 → ${state}（×2 權重）`,
      '通根／透干：以四柱天干十神與地支五行計生扶與耗洩',
      chart.hasHour ? '四柱齊全' : '缺時柱，不計入'
    ],
    trace: [
      `日主${chart.dayMaster.stem}（${dayEl}・${chart.dayMaster.yinYang}）`,
      `月令${monthBranch}（${BRANCH_ELEMENT[monthBranch]}）→ ${state} = ${seasonScore}`,
      `生扶：${support.join('、') || '無'}`,
      `耗洩：${drain.join('、') || '無'}`,
      `加權總分 = ${seasonScore}×2 + ${support.length} − ${drain.length} = ${total} → ${level}`
    ],
    warnings
  };
}

/** 五行分佈（以四柱八字的干支與藏干計點，非偽精確百分比） */
export function getElementDistribution(chart) {
  const counts = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
  for (const p of chart.pillars) {
    if (!p.stem) continue;
    counts[p.stemElement] += 1;
    counts[p.branchElement] += 1;
    for (const h of p.hiddenStems) counts[h.element] += 0.5;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(counts).map(([element, score]) => ({
    element,
    score,
    percent: Math.round((score / total) * 100)
  }));
}

/**
 * 喜用神（扶抑法 v1）
 * 身強 → 喜「剋我／我剋／我生」；身弱 → 喜「生我／同我」。
 */
export function analyzeFavorable(chart, strength) {
  if (!strength) return null;
  const dayEl = chart.dayMaster.element;
  const strong = strength.level === '身強';
  const weak = strength.level === '身弱';

  const generateMe = Object.keys(GENERATES).find(k => GENERATES[k] === dayEl); // 生我
  const iGenerate = GENERATES[dayEl];                                           // 我生
  const iOvercome = OVERCOMES[dayEl];                                           // 我剋
  const overcomeMe = Object.keys(OVERCOMES).find(k => OVERCOMES[k] === dayEl);  // 剋我

  let favorable;
  let unfavorable;
  if (weak) {
    favorable = [generateMe, dayEl];
    unfavorable = [overcomeMe, iOvercome];
  } else if (strong) {
    favorable = [overcomeMe, iOvercome, iGenerate];
    unfavorable = [generateMe, dayEl];
  } else {
    favorable = [];
    unfavorable = [];
  }

  const labelOf = (el) => ({ 木: '木', 火: '火', 土: '土', 金: '金', 水: '水' }[el] || el);
  return {
    model: 'favorable-v1',
    method: '扶抑法',
    favorable: [...new Set(favorable.filter(Boolean))],
    unfavorable: [...new Set(unfavorable.filter(Boolean))],
    appliedRules: [
      '扶抑法：身弱者喜生扶（印、比），身強者喜剋洩耗（官殺、財、食傷）',
      `日主${chart.dayMaster.stem}（${dayEl}）→ ${strength.level}`
    ],
    trace: [
      `生我＝${generateMe}、同我＝${dayEl}、我生＝${iGenerate}、我剋＝${iOvercome}、剋我＝${overcomeMe}`,
      weak ? '判身弱 → 喜用取「生我、同我」' : strong ? '判身強 → 喜用取「剋我、我剋、我生」' : '判中和 → 不強取喜用，以調候與實際命局為準'
    ],
    summary: favorable.length
      ? `日主${dayEl}${strength.level}：喜用偏向${favorable.map(labelOf).join('、')}，${unfavorable.length ? `壓力來自${unfavorable.map(labelOf).join('、')}` : ''}。`
      : `日主${dayEl}${strength.level}：不做單一喜用斷定，宜看大運流年與具體情境。`,
    warnings: [
      '喜用神流派不一（扶抑／調候／通關／病藥），此處僅採扶抑法 v1。',
      '本模型能力邊界：不自動判斷從格、專旺、化氣、假從、調候。'
    ]
  };
}

/**
 * 紫微 × 八字合參（P2）
 * 只做「結構對照」，不硬把兩套系統說成同一件事。
 * @param {object} chart 八字盤
 * @param {object} strength
 * @param {object} favorable
 * @param {{mingStars?: Array, palaceMap?: object}|null} ziwei 紫微結果
 */
export function buildCrossReading(chart, strength, favorable, ziwei) {
  if (!ziwei || (!ziwei.mingStars?.length && !ziwei.palaceMap)) {
    return {
      available: false,
      text: '尚未有紫微命盤：先在上方「紫微斗數」排一張盤，即可與八字交叉對照。'
    };
  }
  const insights = [];
  const mingStars = (ziwei.mingStars || []).map(s => (typeof s === 'string' ? s : s.name)).filter(Boolean);
  const dayEl = chart.dayMaster.element;
  const strong = strength?.level === '身強';
  const weak = strength?.level === '身弱';

  if (mingStars.length) {
    insights.push({
      title: '本質取向',
      body: `紫微命宮主星 ${mingStars.join('、')}，八字日主為 ${chart.dayMaster.stem}${dayEl}（${strength?.level || ''}）。前者描述你「在意什麼、怎麼表現」，後者描述你「能量夠不夠、怎麼調節」。`,
      basis: '紫微：命宮主星｜八字：日主五行＋旺衰'
    });
  }
  if (strong) {
    insights.push({
      title: '節奏建議',
      body: `八字身強（${strength.seasonState}），代表底子厚、能扛；風險是硬撐與過度主導。適合用紫微中「需要協調的宮位」提醒自己留白，而不是再多攬事。`,
      basis: `旺衰模型 ${strength.model}`
    });
  } else if (weak) {
    insights.push({
      title: '節奏建議',
      body: `八字身弱（${strength.seasonState}），代表感受細、易受外界影響；先借力再出力，優先經營支持型關係與固定作息。`,
      basis: `旺衰模型 ${strength.model}`
    });
  } else {
    insights.push({
      title: '節奏建議',
      body: '八字中和，代表有彈性；成敗更看環境與選擇，宜用紫微的宮位強項決定投入方向。',
      basis: `旺衰模型 ${strength.model}`
    });
  }
  if (favorable?.favorable?.length) {
    insights.push({
      title: '喜用對照',
      body: `八字喜用偏向 ${favorable.favorable.join('、')}（${favorable.method}）。可對照紫微受剋或弱勢的宮位，看是哪個生活面向最需要補這股能量。`,
      basis: `${favorable.model}`
    });
  }
  return {
    available: true,
    insights,
    warnings: ['兩套系統的術語與尺度不同，合參只做結構對照，不得視為同一件事的兩種說法。']
  };
}

/** 一句話總覽（供 UI 首屏） */
export function buildOverview(chart, strength, favorable) {
  const dm = chart.dayMaster;
  const levelText = { 身強: '身強', 身弱: '身弱', 中和: '中和' }[strength?.level] || '未定';
  return {
    title: `${dm.stem}${dm.element}日主 · ${levelText}`,
    subtitle: favorable?.favorable?.length
      ? `喜用：${favorable.favorable.join('、')}`
      : '喜用：不強取',
    plain: `你是${dm.stem}${dm.element}日主（${dm.yinYang}${dm.element}）${strength?.seasonState ? `，生於${strength.seasonState === '旺' ? '當令' : `月令為「${strength.seasonState}」`}` : ''}：${levelText === '身強' ? '底子厚、扛得住，但要留意硬撐與過度主導。' : levelText === '身弱' ? '感受細、容易受外界影響，先借力再出力。' : '力量平衡，宜看局勢調整節奏。'}`
  };
}
