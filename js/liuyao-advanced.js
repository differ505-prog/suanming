/**
 * v5.1 六爻洋蔥高階斷法引擎（V51-1 ＋ V51-2）
 *
 * 本模組刻意與 `liuyao-rules.js` 分離，保持單一職責：
 *  - `liuyao-core.js`  ：純起卦／排盤基礎資料（八宮、納甲、四柱）
 *  - `liuyao-rules.js` ：v5.0 十大基本斷卦法則（旺衰、飛伏、變爻作用、因果流）
 *  - `liuyao-advanced.js`：v5.1 洋蔥高階斷法（本檔）
 *
 * 涵蓋範圍：
 *  V51-1 高階斷法
 *   1. 六沖卦／六合卦（含「六合變六沖」「六沖變六合」變化）
 *   2. 進階三合局（真三合／借日月三合／虛一待用）
 *   3. 地支三刑（無恩之刑／恃勢之刑／無禮之刑／自刑）
 *   4. 反吟／伏吟（卦反吟／爻伏吟）
 *   5. 真空 vs 假空細分
 *   6. 日墓／動墓／化墓／隨鬼入墓
 *  V51-2 應期與命理附加層
 *   7. 應期推算（病藥原則 `estimateYingQi()`）
 *   8. 十二長生
 *   9. 10 大神煞（天乙貴人／桃花／驛馬／祿神／文昌／羊刃／劫煞／華蓋／天醫／謀星）
 *  10. 月卦身／世身
 *  11. 周易卦辭與動爻／世爻爻辭（直接複用 `meihua.js` 與 `line-texts.js`，禁止重複硬編碼）
 */

import {
  EARTH_BRANCHES,
  HEAVEN_STEMS,
  GENERATES,
  OVERCOMES,
  BRANCH_ELEMENT,
  BRANCH_CLASH,
  BRANCH_COMBINE,
  BRANCH_HARM,
  BRANCH_TRIPLE,
  ELEMENT_TOMB,
  getXunKong,
  shiftGanZhi
} from './liuyao-core.js';

import { calendarDateAfter } from './liuyao-transit.js';

import { HEXAGRAMS } from './meihua.js';
import { LINE_TEXTS } from './line-texts.js';

// ==========================================================================
// 0. 基礎工具
// ==========================================================================

/**
 * 正規化地支（處理「丑/醜」「子/孑」等異體）
 * @param {string} branch
 * @returns {string|null}
 */
function normBranch(branch) {
  if (typeof branch !== 'string') return null;
  const b = branch.trim();
  if (!b) return null;
  const map = { 醜: '丑', 剋: '克', 兌: '兌' };
  const fixed = map[b] || b;
  return EARTH_BRANCHES.includes(fixed) ? fixed : null;
}

/**
 * 取得地支索引（0–11）
 * @param {string} branch
 * @returns {number} -1 = 非合法地支
 */
function branchIndex(branch) {
  const b = normBranch(branch);
  return b ? EARTH_BRANCHES.indexOf(b) : -1;
}

/**
 * 以地支索引取地支
 * @param {number} idx
 * @returns {string|null}
 */
function branchAt(idx) {
  return EARTH_BRANCHES[idx] || null;
}

// ==========================================================================
// V51-1-1｜六沖卦／六合卦（含變化）
// ==========================================================================

/**
 * 六沖卦 10 個（正統《卜筮正宗》／《增刪卜易》定案）
 *
 * 判準為「六爻納支各自成三組六沖」：
 *   八純卦（乾為天、兌為澤、離為火、震為雷、巽為風、坎為水、艮為山、坤為地）
 *   ＋ 天雷無妄 ＋ 雷天大壯
 * 這 10 卦不論有無動爻，六爻皆自成一組三對六沖，故稱六沖卦。
 */
export const SIX_CLASH_HEXAGRAMS = [
  '乾為天', '兌為澤', '離為火', '震為雷', '巽為風', '坎為水', '艮為山', '坤為地',
  '天雷無妄', '雷天大壯'
];

/**
 * 六合卦 8 個（正統定案）
 *
 *   天地否、地天泰、地雷復、雷地豫、山火賬、火山旅、水澤節、澤水困
 * 這 8 卦六爻皆自成一組三對六合，故稱六合卦。
 */
export const SIX_COMBINE_HEXAGRAMS = [
  '天地否', '地天泰', '地雷復', '雷地豫',
  '山火賁', '火山旅', '水澤節', '澤水困'
];

/**
 * 判定卦是否為六沖卦
 * @param {string} hexagramName
 * @returns {boolean}
 */
export function isSixClashHexagram(hexagramName) {
  if (typeof hexagramName !== 'string' || !hexagramName.trim()) return false;
  return SIX_CLASH_HEXAGRAMS.includes(hexagramName.trim());
}

/**
 * 判定卦是否為六合卦
 * @param {string} hexagramName
 * @returns {boolean}
 */
export function isSixCombineHexagram(hexagramName) {
  if (typeof hexagramName !== 'string' || !hexagramName.trim()) return false;
  return SIX_COMBINE_HEXAGRAMS.includes(hexagramName.trim());
}

/**
 * 列出全部六沖卦
 * @returns {string[]}
 */
export function listSixClashHexagrams() {
  return [...SIX_CLASH_HEXAGRAMS];
}

/**
 * 列出全部六合卦
 * @returns {string[]}
 */
export function listSixCombineHexagrams() {
  return [...SIX_COMBINE_HEXAGRAMS];
}

/**
 * 判定六沖／六合卦並分析變化（六合變六沖、六沖變六合）
 * @param {object} ctx
 * @param {object} ctx.hexagram 本卦
 * @param {object} [ctx.changedHexagram] 變卦
 * @returns {object}
 */
export function analyzeSixClashCombine(ctx = {}) {
  const { hexagram, changedHexagram, movingLines = [], changeRelations = [] } = ctx;
  const name = hexagram?.name || '';
  const changedName = changedHexagram?.name || '';

  const rootClash = isSixClashHexagram(name);
  const rootCombine = isSixCombineHexagram(name);
  const changedClash = changedName ? isSixClashHexagram(changedName) : false;
  const changedCombine = changedName ? isSixCombineHexagram(changedName) : false;

  const movingNote = Array.isArray(movingLines) && movingLines.length
    ? `第 ${movingLines.join('、')} 爻發動，`
    : '';

  let pattern = null;
  let plainText = '';
  let effect = 'neutral';

  if (rootCombine && changedClash) {
    pattern = '六合變六沖';
    effect = 'negative';
    plainText = `本卦${name}（六合），${movingNote}變為${changedName}（六沖）：由合轉沖、合勢驟散，原本順遂的牽絆轉為拉扯阻礙，宜防中途生變。`;
  } else if (rootClash && changedCombine) {
    pattern = '六沖變六合';
    effect = 'positive';
    plainText = `本卦${name}（六沖），${movingNote}變為${changedName}（六合）：由沖轉合、沖勢漸解，原本震盪分散的局面轉向收斂與整合（須併看動爻與旬空判斷落實度）。`;
  } else if (rootClash) {
    pattern = '六沖卦';
    effect = 'negative';
    const escaped = changedName && !changedClash
      ? `（變卦${changedName}${changedCombine ? '為六合卦' : '已非六沖卦'}：沖勢於動後收斂，並非全程六沖，建議不必一味速戰速決，宜趁沖勢減弱時收尾。）`
      : '';
    plainText = `本卦${name}為六沖卦：內外相沖、動盪不寧，事情多阻多變，宜速戰速決不宜久拖。${escaped}`;
  } else if (rootCombine) {
    pattern = '六合卦';
    effect = 'positive';
    // 依動變結果動態降權：若動爻見回頭剋／化絕等逆風，不得再輸出「事情易成」的樂觀模板
    const backfire = (Array.isArray(changeRelations) ? changeRelations : [])
      .filter(r => r.type === '回頭剋' || r.type === '化絕' || r.type === '化墓' || r.type === '回頭沖');
    if (backfire.length) {
      effect = 'neutral';
      plainText = `本卦${name}為六合卦（表象和諧），但見${[...new Set(backfire.map(r => `第${r.position}爻${r.type}`))].join('、')}：合中帶逆，宜防硬衝、先講清界線，不宜強行促成。`;
    } else {
      plainText = `本卦${name}為六合卦：內外相合、事情易成，人事關係和諧，宜把握當下順勢促成。`;
    }
  }

  return {
    pattern,
    rootClash,
    rootCombine,
    changedClash,
    changedCombine,
    effect,
    plainText,
    hasPattern: Boolean(pattern)
  };
}

// ==========================================================================
// V51-1-2｜進階三合局（真三合／借日月三合／虛一待用）
// ==========================================================================

/**
 * 判斷三合局類型
 *
 * 真三合：卦中三支俱全
 * 借日月三合：卦中僅得兩支，但缺支為「月建」或「日辰」所補
 * 虛一待用：卦中僅得兩支，缺支既非月建亦非日辰，待外應補入
 *
 * @param {string[]} branches 卦中所見地支
 * @param {object} [ctx]
 * @param {string} [ctx.monthBranch] 月建地支
 * @param {string} [ctx.dayBranch] 日辰地支
 * @returns {object|null}
 */
export function analyzeAllTripleHarmonies(branches = [], ctx = {}) {
  const {
    monthBranch = null,
    dayBranch = null,
    yaoList = [],
    kongBranches = []
  } = ctx;
  const list = (Array.isArray(branches) ? branches : []).map(normBranch).filter(Boolean);
  const lines = Array.isArray(yaoList) ? yaoList : [];
  const voids = (Array.isArray(kongBranches) ? kongBranches : []).map(normBranch).filter(Boolean);
  const mb = normBranch(monthBranch);
  const db = normBranch(dayBranch);
  const results = [];

  for (const trio of BRANCH_TRIPLE) {
    const present = trio.branches.filter(b => list.includes(b));
    if (present.length < 2) continue;

    const missing = trio.branches.filter(b => !list.includes(b));
    const gap = missing.length === 1 ? missing[0] : null;
    const borrowedByMonth = gap !== null && gap === mb;
    const borrowedByDay = gap !== null && gap === db;

    const centerBranch = trio.branches[1];
    const centerMonthBreak = Boolean(mb && BRANCH_CLASH[centerBranch] === mb);
    const centerOnMonth = Boolean(mb && centerBranch === mb);
    const centerVoid = voids.includes(centerBranch);
    // 中神完整度檢核：日沖、月合／日合（合絆）、化墓皆會折損合局力道
    const centerLines = lines.filter(l => normBranch(l.branch) === centerBranch);
    const centerDayClash = Boolean(db && BRANCH_CLASH[centerBranch] === db);
    const centerMonthCombine = Boolean(mb && BRANCH_COMBINE[centerBranch] === mb);
    const centerDayCombine = Boolean(db && BRANCH_COMBINE[centerBranch] === db);
    const centerTombLine = centerLines.find(l => l.changedLine && ELEMENT_TOMB[l.element] === normBranch(l.changedLine.branch)) || null;
    const centerTomb = Boolean(centerTombLine);
    const centerDamaged = centerMonthBreak || centerVoid || centerDayClash || centerTomb;

    const sources = [];
    let movingCount = 0;
    const voidParticipants = [];
    const brokenParticipants = [];
    for (const b of present) {
      const matched = lines.filter(l => normBranch(l.branch) === b);
      if (matched.length) {
        for (const ml of matched) {
          const tags = [
            ml.moving ? '動' : '靜',
            ml.isShi ? '世' : '',
            ml.isYing ? '應' : '',
            voids.includes(b) ? '空' : '',
            (ml.states || []).includes('月破') ? '月破' : '',
            (ml.states || []).includes('日破') ? '日破' : '',
            (ml.states || []).includes('月合') ? '月合' : '',
            (ml.states || []).includes('日合') ? '日合' : ''
          ].filter(Boolean).join('・');
          sources.push(`${ml.position}爻${ml.stem || ''}${b}（${tags}）`);
          if (ml.moving) movingCount += 1;
        }
      } else {
        sources.push(`${b}`);
      }
      if (voids.includes(b)) voidParticipants.push(b);
      if (mb && BRANCH_CLASH[b] === mb) brokenParticipants.push(b);
    }

    const centerNotes = [];
    if (centerMonthBreak) centerNotes.push(`中神${centerBranch}逢月破`);
    else if (centerOnMonth) centerNotes.push(`中神${centerBranch}臨月建當令`);
    else centerNotes.push(`中神${centerBranch}不逢月破（無月破）`);
    if (centerVoid) centerNotes.push(`中神${centerBranch}落旬空`);
    if (centerDayClash) centerNotes.push(`中神${centerBranch}逢日辰${db}沖（合局核心受衝擊，力道折損）`);
    if (centerMonthCombine) centerNotes.push(`中神${centerBranch}逢月建${mb}合絆`);
    if (centerDayCombine) centerNotes.push(`中神${centerBranch}逢日辰${db}合絆`);
    if (centerTomb) centerNotes.push(`中神${centerBranch}所在${centerTombLine.position}爻化墓（${centerTombLine.changedLine.branch}），能量收束`);

    const participantNotes = [];
    if (voidParticipants.length) participantNotes.push(`參與支「${voidParticipants.join('、')}」落旬空`);
    else participantNotes.push('參與支皆不落空');
    if (brokenParticipants.length) participantNotes.push(`參與支「${brokenParticipants.join('、')}」逢月破`);
    if (lines.length && present.length === 3) {
      if (movingCount === 0) participantNotes.push('三支皆靜，合勢待引動');
      else if (movingCount < 3) {
        const staticTag = voidParticipants.length ? '兩動帶一空' : '兩動帶一靜';
        participantNotes.push(`共 ${movingCount} 支發動（${movingCount === 2 ? staticTag : '靜多動少'}，非全動真合）`);
      } else participantNotes.push(centerDamaged ? '三支全動，但中神受沖／墓／合折損，合局力道打折' : '三支全動，合局力道強勁');
    }

    let kind;
    let displayKind;
    let plainText;

    if (present.length === 3) {
      kind = '真三合';
      if (voidParticipants.length || brokenParticipants.length || centerMonthBreak || centerVoid) {
        displayKind = '破空合局';
      } else if (centerDamaged) {
        // 中神受日沖／化墓／合絆：不得再標「真三合・力道強勁」，降級為受損合局
        displayKind = '受損合局';
      } else if (lines.length && movingCount < 3) {
        displayKind = '待合局';
      } else {
        displayKind = '真三合';
      }
      const detailSource = sources.length ? `來源：${sources.join('、')}；` : '';
      plainText = `卦中${trio.branches.join('、')}三支俱全（${displayKind}・${trio.name}）。${detailSource}${centerNotes.join('、')}；${participantNotes.join('；')}。`;
    } else if (borrowedByMonth || borrowedByDay) {
      kind = '借日月三合';
      displayKind = kind;
      const src = borrowedByMonth ? '月建' : '日辰';
      const detailSource = sources.length ? `卦中來源：${sources.join('、')}；` : '';
      plainText = `卦中缺${gap}支，由${src}正臨${gap}補成${trio.name}。${detailSource}${centerNotes.join('、')}；${participantNotes.join('；')}。`;
    } else {
      kind = '虛一待用';
      displayKind = kind;
      const detailSource = sources.length ? `卦中來源：${sources.join('、')}；` : '';
      plainText = `卦中${present.join('、')}兩支獨力，缺${gap}支方成${trio.name}，屬虛一待用——${detailSource}${centerNotes.join('、')}；須待外應或時機補入${gap}方能成局。`;
    }

    results.push({
      kind,
      displayKind,
      element: trio.element,
      name: trio.name,
      present,
      missing: gap,
      centerBranch,
      centerMonthBreak,
      centerOnMonth,
      centerVoid,
      centerDayClash,
      centerMonthCombine,
      centerDayCombine,
      centerTomb,
      centerDamaged,
      voidParticipants,
      brokenParticipants,
      sources,
      movingCount,
      borrowedBy: borrowedByMonth ? '月建' : (borrowedByDay ? '日辰' : null),
      complete: present.length === 3,
      plainText,
      effect: kind === '真三合' ? (centerDamaged || voidParticipants.length ? 'neutral' : 'positive') : (kind === '借日月三合' ? 'neutral' : 'negative')
    });
  }

  return results;
}

export function analyzeTripleHarmony(branches = [], ctx = {}) {
  const all = analyzeAllTripleHarmonies(branches, ctx);
  return all.length ? all[0] : null;
}

/**
 * 合局作用層（triad_effect_layer）：把成形的三合局五行，折算成對世爻／用神／忌神的淨作用。
 * 只做五行生剋與沖墓折損描述，不自行增減分數，避免下游模型再猜。
 * @param {object} ctx
 * @param {Array<object>} [ctx.tripleHarmonies]
 * @param {Array<object>} [ctx.yaoList]
 * @param {object} [ctx.useGod]
 * @param {number} [ctx.shiPosition]
 * @returns {Array<{name:string, element:string, damaged:boolean, text:string, effects:object}>}
 */
export function buildTriadEffectLayer(ctx = {}) {
  const { tripleHarmonies = [], yaoList = [], useGod = null, shiPosition = null } = ctx;
  const lines = Array.isArray(yaoList) ? yaoList : [];
  const shi = lines.find(l => l.isShi || (shiPosition && l.position === shiPosition)) || null;
  const taboo = lines.find(l => l.role === '忌神') || null;
  const origin = lines.find(l => l.role === '原神') || null;

  // 五行關係 → 對該爻的作用詞（單一來源，避免各處各寫一套）
  const describe = (el, line) => {
    if (!line?.element) return null;
    const t = line.element;
    const text = el === t ? `與${t}比和（同氣疊加）`
      : GENERATES[el] === t ? `生${t}（助力）`
        : OVERCOMES[el] === t ? `剋${t}（壓力）`
          : GENERATES[t] === el ? `洩${t}（消耗）`
            : OVERCOMES[t] === el ? `本爻${t}反剋${el}局（合局受本爻所剋）` : null;
    return text ? { text } : null;
  };

  return (Array.isArray(tripleHarmonies) ? tripleHarmonies : [])
    .filter(t => t.complete)
    .map(t => {
      const effects = {};
      const parts = [];
      const merged = new Map();
      for (const [key, label, line] of [['shi', '世爻', shi], ['useGod', '用神', useGod], ['taboo', '忌神', taboo], ['origin', '原神', origin]]) {
        const d = describe(t.element, line);
        if (!d) continue;
        effects[key] = d;
        const mKey = `${line.position}:${line.isHidden ? 'h' : 'v'}`;
        if (!merged.has(mKey)) merged.set(mKey, { labels: [label], line, text: d.text });
        else merged.get(mKey).labels.push(label);
      }
      for (const item of merged.values()) {
        parts.push(`${item.labels.join('兼')}${item.line.stem || ''}${item.line.branch}：${item.text}`);
      }
      const damageNote = t.centerDamaged
        ? `（中神${t.centerBranch}受${[t.centerDayClash && '日沖', t.centerTomb && '化墓', (t.centerMonthCombine || t.centerDayCombine) && '合絆', t.centerVoid && '旬空', t.centerMonthBreak && '月破'].filter(Boolean).join('、')}，力道打折）`
        : '';
      const text = `${t.name}${damageNote}：${parts.length ? parts.join('；') : '未直接作用於主要角色'}。`;
      return { name: t.name, element: t.element, damaged: Boolean(t.centerDamaged), text, effects };
    });
}

// ==========================================================================
// V51-1-3｜地支三刑（無恩／恃勢／無禮／自刑）
// ==========================================================================

/** 地支三刑定義 */
export const BRANCH_PUNISHMENTS = {
  // 無恩之刑：寅巳申（彼此相刑又相剋）
  '無恩之刑': ['寅', '巳', '申'],
  // 恃勢之刑：丑戌未（恃勢相刑）
  '恃勢之刑': ['丑', '戌', '未'],
  // 無禮之刑：子卯（無禮相刑）
  '無禮之刑': ['子', '卯'],
  // 自刑：辰辰、午午、酉酉、亥亥
  '自刑': ['辰', '午', '酉', '亥']
};

/**
 * 判定地支三刑
 * @param {string[]} branches
 * @returns {object|null}
 */
export function analyzeAllPunishments(branches = [], ctx = {}) {
  const { pillarBranches = [], pillarLabels = [], changedBranches = [], yaoList = [], kongBranches = [] } = ctx;
  const hexList = (Array.isArray(branches) ? branches : []).map(normBranch).filter(Boolean);
  const changedList = (Array.isArray(changedBranches) ? changedBranches : []).map(normBranch).filter(Boolean);
  const pillarList = (Array.isArray(pillarBranches) ? pillarBranches : []).map(normBranch).filter(Boolean);
  const combined = [...hexList, ...changedList, ...pillarList];
  if (hexList.length < 2 && combined.length < 2) return [];

  const results = [];
  const lines = Array.isArray(yaoList) ? yaoList : [];
  // 四柱參與口徑：年、月、日、時全計；每支皆標明來源柱位，避免只寫「四柱」卻無法交代哪一柱參與
  const PILLAR_NAMES = ['年柱', '月柱', '日柱', '時柱'];
  const pillarNameOf = (b) => {
    const i = pillarList.indexOf(b);
    return i >= 0 ? (pillarLabels[i] || PILLAR_NAMES[i] || '四柱') : '';
  };
  const voids = new Set((Array.isArray(kongBranches) ? kongBranches : []).map(normBranch).filter(Boolean));
  // 空亡／沖合單一來源：三刑標註 participating void branches（例：無恩之刑寅巳申，申落旬空／化空）
  const describeVoidHits = (hitBranches) => {
    const hits = hitBranches.filter(b => voids.has(b));
    return hits.length ? `；參與支${hits.map(b => `${b}落旬空（化空）`).join('、')}，刑力打折` : '';
  };
  const describeBranchHits = (hitBranches) => hitBranches.map(b => {
    const lineHits = lines.filter(l => normBranch(l.branch) === b).map(l => `${l.position}爻${l.stem || ''}${b}`);
    const inChanged = changedList.includes(b);
    const pn = pillarNameOf(b);
    const locs = [...lineHits, inChanged ? '變爻' : '', pn ? `${pn}${b}` : ''].filter(Boolean);
    return locs.length ? `${b}（${locs.join('、')}）` : b;
  }).join('、');

  // 三刑類（含三支）：檢查卦中與四柱／變爻是否集齊三支；亦納入「卦爻＋日辰」組成之兩支半刑（例：5爻戊戌＋日辰未＝恃勢之刑半刑缺丑）
  const dayBrForPun = pillarList.length >= 3 ? pillarList[2] : null;
  for (const [name, trio] of Object.entries(BRANCH_PUNISHMENTS)) {
    if (name === '自刑') continue;
    if (trio.length === 3) {
      const hexHit = trio.filter(b => hexList.includes(b));
      const allHit = trio.filter(b => combined.includes(b));
      const hitWithDay = hexHit.length >= 1 && dayBrForPun && trio.includes(dayBrForPun) && allHit.length >= 2;
      if (hexHit.length >= 2 || hitWithDay) {
        const missing = trio.filter(b => !combined.includes(b));
        const complete = missing.length === 0;
        const voidHit = allHit.filter(b => voids.has(b));
        const voidSuffix = describeVoidHits(allHit);
        const label = complete
          ? (voidHit.length ? `${name}（參與支${voidHit.join('、')}落旬空）` : name)
          : `${name}（半刑・缺${missing.join('、')}）`;
        const plainText = complete
          ? `涉事三支俱全：${describeBranchHits(allHit)}，成完整${name}（${trio.join('、')}）：彼此消耗、合作易生摩擦，宜留退路、把規則講明${voidSuffix}。`
          : `涉事兩支：${describeBranchHits(allHit)}；${pillarList.length ? '四柱與本變卦' : '本卦'}皆缺「${missing.join('、')}」，屬不完整「半刑」，力道弱於完整${name}（${trio.join('、')}），宜防磨擦但勿按全刑重論${voidSuffix}。`;
        results.push({
          type: label,
          baseType: name,
          branches: trio,
          present: allHit,
          missingBranches: missing,
          voidFlags: voidHit,
          isHalf: !complete,
          complete,
          plainText,
          effect: complete ? (voidHit.length ? 'neutral' : 'negative') : 'neutral'
        });
      }
    }
  }

  // 無禮之刑（子卯相刑：本卦兩支、本卦動變出另一支，或卦中有子且臨卯日）
  const hexAndChanged = [...hexList, ...changedList];
  const ziMao = ['子', '卯'].filter(b => hexAndChanged.includes(b));
  const dayBr = pillarList.length >= 3 ? pillarList[2] : null;
  const monthBr = pillarList.length >= 2 ? pillarList[1] : null;
  const other = ziMao.length === 1 ? ziMao[0] : null;
  const partnerSource = other
    ? (dayBr && ((other === '子' && dayBr === '卯') || (other === '卯' && dayBr === '子'))
      ? `日辰${dayBr}`
      : (monthBr && ((other === '子' && monthBr === '卯') || (other === '卯' && monthBr === '子')) ? `月建${monthBr}` : null))
    : null;
  const ziMaoWithPillar = Boolean(partnerSource);
  if (ziMao.length === 2 || ziMaoWithPillar) {
    const label = ziMao.length === 2
      ? (['子', '卯'].every(b => hexList.includes(b)) ? '無禮之刑' : '無禮之刑（動變子卯刑）')
      : `無禮之刑（卦與${partnerSource}成子卯刑）`;
    const hitPair = ziMao.length === 2 ? ziMao : ['子', '卯'];
    results.push({
      type: label,
      baseType: '無禮之刑',
      branches: ['子', '卯'],
      present: hitPair,
      missingBranches: [],
      isHalf: false,
      complete: true,
      plainText: `涉事兩支：${describeBranchHits(hitPair)}，犯${label}：互動易因越矩、失禮或界線不清而生摩擦，宜謹言慎行。`,
      effect: 'negative'
    });
  }

  // 自刑（同一地支於卦中出現兩次或以上）
  for (const b of BRANCH_PUNISHMENTS['自刑']) {
    const count = hexList.filter(x => x === b).length;
    if (count >= 2) {
      results.push({
        type: '自刑',
        baseType: '自刑',
        branches: [b, b],
        present: [b, b],
        missingBranches: [],
        isHalf: false,
        complete: true,
        plainText: `卦中${b}${b}重複自刑：耗於內耗、反覆拖延，宜決斷切割、換個作法。`,
        effect: 'negative'
      });
    }
  }

  return results;
}

export function analyzePunishment(branches = [], ctx = {}) {
  const all = analyzeAllPunishments(branches, ctx);
  return all.length ? all[0] : null;
}

// ==========================================================================
// V51-1-4｜反吟／伏吟（卦與爻）
// ==========================================================================

/**
 * 判定卦反吟／伏吟
 *
 * 伏吟：本卦與變卦相同（或變卦六爻陰陽全同）
 * 反吟：本卦與變卦之六爻陰陽全相反
 *
 * @param {object} ctx
 * @param {object} ctx.hexagram
 * @param {object} [ctx.changedHexagram]
 * @param {boolean[]} [ctx.lines] 本卦六爻（初→上）
 * @param {boolean[]} [ctx.changedLines] 變卦六爻（初→上）
 * @returns {object}
 */
export function analyzeFanyin(ctx = {}) {
  const { hexagram, changedHexagram, lines = [], changedLines = [] } = ctx;

  const result = {
    hexagramFuyin: false,
    hexagramFanyin: false,
    lineFuyin: false,
    lineFanyin: false,
    kind: null,
    plainText: '',
    effect: 'neutral'
  };

  // ===== 卦層級 =====
  if (hexagram?.name && changedHexagram?.name) {
    if (hexagram.name === changedHexagram.name) {
      result.hexagramFuyin = true;
      result.kind = '卦伏吟';
      result.plainText = `本卦${hexagram.name}變出同名之卦，卦伏吟：事情原地踏步、進退不前，舊格局循環重演，宜另尋出口而非硬推。`;
      result.effect = 'negative';
    } else if (Array.isArray(lines) && Array.isArray(changedLines) && lines.length === 6 && changedLines.length === 6) {
      let allOpposite = true;
      for (let i = 0; i < 6; i += 1) {
        if (Boolean(lines[i]) === Boolean(changedLines[i])) {
          allOpposite = false;
          break;
        }
      }
      if (allOpposite) {
        result.hexagramFanyin = true;
        result.kind = '卦反吟';
        result.plainText = `本卦${hexagram.name}變為${changedHexagram.name}，六爻陰陽全反，卦反吟：局勢整體逆轉、翻覆不定，宜順勢調整方向，勿硬碰硬。`;
        result.effect = 'negative';
      }
    }
  }

  // ===== 爻層級（單爻動，動爻自身反覆）=====
  if (Array.isArray(lines) && Array.isArray(changedLines) && lines.length === 6 && changedLines.length === 6) {
    const moving = [];
    for (let i = 0; i < 6; i += 1) {
      if (Boolean(lines[i]) !== Boolean(changedLines[i])) moving.push(i);
    }
    if (moving.length === 1) {
      const i = moving[0];
      // 爻伏吟：動爻變出之爻與本爻陰陽相同且位置同 → 六爻皆同
      if (hexagram?.name === changedHexagram?.name) {
        result.lineFuyin = true;
      }
    }
  }

  if (!result.kind && result.lineFuyin) {
    result.kind = '爻伏吟';
    result.plainText = '動爻不變而反覆同樣之象，爻伏吟：同一課題反覆出現，宜察覺模式、跳脫思考。';
    result.effect = 'negative';
  }

  return result;
}

// ==========================================================================
// V51-1-5｜真空 vs 假空細分
// ==========================================================================

/**
 * 細分旬空為「真空」與「假空」
 *
 * 真空：日辰或月建即為該空亡支 → 空亡被沖實，實力仍在（凶險減輕）
 * 假空：日辰、月建皆不臨空亡支，且動爻臨空 → 真空力弱，難以發揮
 *
 * @param {object} ctx
 * @param {string[]} ctx.kongBranches 旬空地支
 * @param {string} ctx.dayBranch
 * @param {string} ctx.monthBranch
 * @param {object} [ctx.useGod] 用神
 * @returns {object}
 */
export function analyzeVoid(ctx = {}) {
  const { kongBranches = [], dayBranch = null, monthBranch = null, useGod = null, yaoList = [], interactions = [] } = ctx;
  const voids = (Array.isArray(kongBranches) ? kongBranches : []).map(normBranch).filter(Boolean);

  if (voids.length === 0) {
    return { hasVoid: false, type: null, plainText: '', effect: 'neutral', voidBranches: [], voidLines: [] };
  }

  const db = normBranch(dayBranch);
  const mb = normBranch(monthBranch);
  const dayHit = voids.includes(db);
  const monthHit = voids.includes(mb);
  const lines = Array.isArray(yaoList) ? yaoList : [];
  const voidLines = lines.filter(l => voids.includes(normBranch(l.branch)));

  const describeLine = (l) => {
    const roleTag = l.isShi ? '世爻' : (l.isYing ? '應爻' : '');
    const moveTag = l.moving ? '動' : '靜';
    const strengthTag = l.strength?.level || '平';
    const extra = [];
    if (db && BRANCH_COMBINE[l.branch] === db) {
      const ke = OVERCOMES[BRANCH_ELEMENT[db]] === l.element;
      extra.push(ke ? `逢日辰${db}合中帶剋` : `逢日辰${db}合`);
    }
    // 空破優先級：已判日破者不得再寫「沖實／沖起」
    if (db && BRANCH_CLASH[l.branch] === db) {
      extra.push((l.states || []).includes('日破') ? `逢日辰${db}沖（已判日破・散亂）` : `逢日辰${db}沖實`);
    }
    if (mb && BRANCH_CLASH[l.branch] === mb) extra.push(`逢月建${mb}破`);
    return `${l.position}爻${roleTag}${l.stem || ''}${l.branch}（${l.relative || ''}・${moveTag}・${strengthTag}${extra.length ? '・' + extra.join('、') : ''}）`;
  };

  let type;
  let plainText;
  let effect;

  if (dayHit || monthHit) {
    type = '填實不空';
    const src = [monthHit ? `月建${mb}` : '', dayHit ? `日辰${db}` : ''].filter(Boolean).join('與');
    plainText = `旬空${voids.join('、')}，但${src}正臨空支（填實／臨空不空）${voidLines.length ? `，涉事爻：${voidLines.map(describeLine).join('、')}` : ''}，實力仍存。`;
    effect = 'positive';
  } else if (lines.length && voidLines.length === 0) {
    const voidChanged = (yaoList || []).filter(l => l.changedLine && voids.includes(normBranch(l.changedLine.branch)));
    const changedVoidNote = voidChanged.length
      ? `（但變爻第${voidChanged.map(l => `${l.position}爻${l.changedLine.stem || ''}${l.changedLine.branch}`).join('、')}落空）`
      : '';
    type = '無爻落空';
    plainText = `旬空${voids.join('、')}，本卦六爻皆未落空${changedVoidNote}，無需按本爻空亡減力論。`;
    effect = 'neutral';
  } else {
    const supportReasons = [];
    const vetoReasons = [];
    for (const l of voidLines) {
      const dayClash = Boolean(db && BRANCH_CLASH[l.branch] === db);
      const isDayBroken = (l.states || []).includes('日破');
      const strong = l.strength?.level === '旺' || l.strength?.level === '相';
      const dayEl = db ? BRANCH_ELEMENT[db] : null;
      const hasDaySupport = Boolean(dayEl && (dayEl === l.element || GENERATES[dayEl] === l.element));
      // 伏神暗生必須有「確實作用該空爻」的有效邊（同爻位伏神或交互表載明）；不得因他爻有伏神就泛濫套用
      const hasHiddenSupport = (yaoList || []).some(h =>
        h.hiddenLine && h.hiddenLine.element && GENERATES[h.hiddenLine.element] === l.element &&
        (h.position === l.position || (interactions || []).some(it => it.layer === '伏神' && it.plainText.includes(`伏神`) && it.plainText.includes(`第${l.position}爻`) && it.plainText.includes('生')))
      );
      const isClashedByMoving = (yaoList || []).some(m => m.moving && m.position !== l.position && BRANCH_CLASH[m.branch] === l.branch);
      // 空破優先級：休囚靜爻逢空又逢日沖 → 空破（偏弱散亂難用），不得再列「沖起」
      if (db && dayClash && (isDayBroken || !strong)) {
        vetoReasons.push(`${l.position}爻日沖已判日破且非旺相（空破，沖之不實反散）`);
        continue;
      }
      if (l.moving) supportReasons.push(`${l.position}爻動`);
      if (strong) supportReasons.push(`${l.position}爻旺相（${l.strength.level}）`);
      if (db && BRANCH_COMBINE[l.branch] === db) supportReasons.push(`${l.position}爻逢日辰${db}合`);
      if (db && dayClash) supportReasons.push(`${l.position}爻逢日辰${db}沖起（旺相）`);
      if (mb && BRANCH_COMBINE[l.branch] === mb) supportReasons.push(`${l.position}爻逢月建${mb}合`);
      if (hasDaySupport) supportReasons.push(`${l.position}爻得日辰${db}生扶／同氣`);
      if (hasHiddenSupport) supportReasons.push(`${l.position}爻得伏神暗生`);
      if (isClashedByMoving) supportReasons.push(`${l.position}爻逢動爻沖空`);
    }
    const hasSupport = supportReasons.length > 0;
    const lineSummary = voidLines.length ? voidLines.map(describeLine).join('、') : `空支${voids.join('、')}`;

    if (voidLines.length && vetoReasons.length && !hasSupport) {
      type = '空破';
      plainText = `旬空${voids.join('、')}，涉事爻：${lineSummary}。判定理由：${[...new Set(vetoReasons)].join('、')}，屬「空破」——偏弱散亂難用，須待出空得月日生扶，不可按沖實樂觀解讀。`;
      effect = 'negative';
    } else if (voidLines.length && hasSupport) {
      type = '假空';
      plainText = `旬空${voids.join('、')}，涉事爻：${lineSummary}。判定理由：雖未臨月建／日辰且仍處旬空，但實際命中保留條件「${[...new Set(supportReasons)].join('、')}」，屬假空（暫時懸空、待出空填實或逢沖後可落實；若同時衰弱或合中帶剋，力道仍偏弱）。${vetoReasons.length ? `另有${[...new Set(vetoReasons)].join('、')}，該部分仍偏弱。` : ''}`;
      effect = 'neutral';
    } else if (voidLines.length) {
      type = '偏真空';
      plainText = `旬空${voids.join('、')}，涉事爻：${lineSummary}。判定理由：日辰與月建皆不臨空支，且該爻靜而休囚無合無生扶，屬偏真空（落實度低、短期難兌現）。`;
      effect = 'negative';
    } else {
      type = '假空';
      plainText = `旬空${voids.join('、')}，日辰與月建皆不臨空支，待時機填實或沖空之時方能落實。`;
      effect = 'negative';
    }
  }

  const useGodVoid = Boolean(useGod && voids.includes(normBranch(useGod.branch)));

  return {
    hasVoid: true,
    type,
    voidBranches: voids,
    voidLines: voidLines.map(l => ({ position: l.position, branch: l.branch, relative: l.relative, isShi: l.isShi })),
    dayHit,
    monthHit,
    useGodVoid,
    plainText,
    effect
  };
}

// ==========================================================================
// V51-1-6｜日墓／動墓／化墓／隨鬼入墓
// ==========================================================================

/**
 * 判定四種入墓
 *
 * 日墓：日辰或月建本身為用神之墓
 * 動墓：用神爻動而變出墓爻
 * 化墓：動爻五行化為其墓位（已在 v5.0 computeChangeRelations 處理，此處彙整）
 * 隨鬼入墓：官鬼（鬼）臨用神之墓爻
 *
 * @param {object} ctx
 * @returns {object}
 */
export function analyzeTomb(ctx = {}) {
  const { yaoList = [], dayBranch = null, monthBranch = null, useGod = null } = ctx;

  const dayB = normBranch(dayBranch);
  const monthB = normBranch(monthBranch);
  const results = [];

  const godElement = useGod?.element || null;

  // ===== 日墓 / 月墓 =====
  if (godElement && ELEMENT_TOMB[godElement]) {
    const tombBranch = ELEMENT_TOMB[godElement];
    if (dayB === tombBranch) {
      results.push({
        type: '日墓',
        effect: 'negative',
        plainText: `用神${useGod.branch}爻正逢日辰入${godElement}之墓（${tombBranch}）：事情被壓入停滯、日暮途窮，宜靜待時機、不可強求。`
      });
    }
    if (monthB === tombBranch) {
      results.push({
        type: '月墓',
        effect: 'negative',
        plainText: `用神${useGod.branch}爻逢月建入${godElement}之墓（${tombBranch}）：月度層面受困、局勢積壓難行，宜降低目標、循序以治。`
      });
    }
  }

  // ===== 非用神關鍵爻之日墓（與【逐爻權威狀態仲裁表】／【日辰】層單一來源同步）=====
  if (dayB) {
    for (const l of (Array.isArray(yaoList) ? yaoList : [])) {
      if (useGod && !useGod.isHidden && l.position === useGod.position) continue;
      if (!l.element || ELEMENT_TOMB[l.element] !== dayB) continue;
      const roleNote = l.isShi ? '世爻' : (l.isYing ? '應爻' : (l.role && l.role !== '閒神' ? l.role : l.relative));
      results.push({
        type: `日墓（${l.position}爻${l.branch}）`,
        effect: l.role === '忌神' ? 'neutral' : 'negative',
        plainText: `第${l.position}爻${l.stem || ''}${l.branch}（${roleNote}）正逢日辰入${l.element}之墓（${dayB}）：暫時受困、出墓方展。`
      });
    }
  }

  // ===== 動墓 =====
  if (useGod && useGod.moving && useGod.changedBranch) {
    const godEl = useGod.element;
    if (godEl && ELEMENT_TOMB[godEl] === normBranch(useGod.changedBranch)) {
      results.push({
        type: '動墓',
        effect: 'negative',
        plainText: `用神${useGod.branch}爻動而變出${useGod.changedBranch}爻，恰為${godEl}之墓：力量一動即入墓，動則陷、靜反安，宜守不宜動。`
      });
    }
  }

  // ===== 隨鬼入墓 =====
  const guiLine = (Array.isArray(yaoList) ? yaoList : []).find(l => l.relative === '官鬼');
  if (guiLine && godElement && ELEMENT_TOMB[godElement]) {
    const tombBranch = ELEMENT_TOMB[godElement];
    if (normBranch(guiLine.branch) === tombBranch) {
      results.push({
        type: '隨鬼入墓',
        effect: 'negative',
        plainText: `官鬼${guiLine.branch}爻正臨用神${godElement}之墓（${tombBranch}）：用神隨鬼入墓，壓力隨身、無力開展，宜主動求援、借助外援。`
      });
    }
  }

  return {
    hasTomb: results.length > 0,
    types: results.map(r => r.type),
    details: results,
    plainText: results.map(r => r.plainText).join(' '),
    effect: results.length ? 'negative' : 'neutral'
  };
}

// ==========================================================================
// V51-2-1｜應期推算（病藥原則）
// ==========================================================================

/**
 * 應期推算（病藥原則）
 *
 * 病藥原則：
 *  - 用神為「藥」：用神旺相有力 → 事吉，當以用神值日／值月之時應之
 *  - 用神休囚無力（為「病」）→ 須待「忌神」值日／值月之時，難關方過、事情方了
 *  - 官鬼為病（原神為藥）：若用神有力而官鬼休囚 → 病退吉來
 *  - 若用神無力而官鬼有力 → 病重藥輕，宜待沖官鬼／合用神之時
 *
 * @param {object} ctx
 * @returns {object}
 */
export function estimateYingQi(ctx = {}) {
  const {
    yaoList = [],
    useGod = null,
    monthBranch = null,
    dayBranch = null,
    dayGanZhi = null,
    calendarYear = null,
    calendarMonth = null,
    calendarDay = null,
    sixClashCombine = null,
    shiPosition = null,
    changeRelations = [],
    tripleHarmonies = [],
    useGodPolarity = 'beneficial',
    netImpactLedger = []
  } = ctx;

  const lines = Array.isArray(yaoList) ? yaoList : [];
  const shiYao = lines.find(l => l.isShi || (shiPosition && l.position === shiPosition)) || null;
  const hasExplicitUseGod = Boolean(useGod && useGod.branch);
  const hasRoles = lines.some(l => l.role && l.role !== '閒神');

  // 修正：病藥論須以「用神 vs 忌神」計算，不得誤把「官鬼」固定當病（官鬼在此卦可能正是原神或用神）
  const god = useGod || null;
  const origin = lines.find(l => l.role === '原神') || null;
  const taboos = lines.filter(l => l.role === '忌神');
  // 優先取「發動之忌神」，否則取旺相之忌神
  const taboo = taboos.find(l => l.moving)
    || taboos.find(l => l.strength?.level === '旺' || l.strength?.level === '相')
    || taboos[0]
    || null;

  const godStrong = Boolean(god && (god.strength?.level === '旺' || god.strength?.level === '相'));
  const tabooMoving = Boolean(taboo && taboo.moving);
  const tabooStrong = Boolean(taboo && (taboo.strength?.level === '旺' || taboo.strength?.level === '相'));
  const tabooThreat = Boolean(taboo && (tabooMoving || tabooStrong));
  // 原神可能同時為世爻／應爻，不可寫死 a.label === '原神'，一律以爻位比對結算表
  const originRow = origin ? (netImpactLedger || []).find(a => a.position === origin.position) : null;
  const originNetMatch = originRow?.externalAxis?.match(/加權淨分：([+-]?[\d.]+)/);
  const originNet = originNetMatch ? parseFloat(originNetMatch[1]) : null;
  const originStrong = Boolean(origin && (
    (originNet !== null && originNet >= 1) ||
    (originNet === null && (origin.strength?.level === '旺' || origin.strength?.level === '相'))
  ));
  const originNeutral = Boolean(origin && originNet !== null && originNet >= 0 && originNet < 1);
  const originWeak = Boolean(origin && !originStrong && !originNeutral);
  const originNote = origin
    ? `；原神${origin.position}爻${origin.branch}（${origin.relative}）${originStrong ? (originNet !== null ? `有氣生扶（動態淨分 ${originNet >= 0 ? '+' : ''}${originNet}）` : '有氣生扶') : (originNeutral ? `持平偏緊（動態淨分 ${originNet >= 0 ? '+' : ''}${originNet}）` : '偏弱（生源不足）')}`
    : '';
  const guiStrong = false;

  // 震盪訊號檢查：若存在下列任一訊號，不得輸出「整體平順無大起伏」
  const movingLines = lines.filter(l => l.moving);
  const monthBreakLines = lines.filter(l => (l.states || []).includes('月破'));
  const volatileReasons = [];
  if (sixClashCombine?.pattern === '六沖變六合' || sixClashCombine?.pattern === '六合變六沖' || sixClashCombine?.pattern === '六沖卦') {
    volatileReasons.push(sixClashCombine.pattern);
  }
  if (movingLines.length >= 2) {
    volatileReasons.push(`多爻發動（第 ${movingLines.map(l => l.position).join('、')} 爻）`);
  }
  if (monthBreakLines.length) {
    volatileReasons.push(`月破（${monthBreakLines.map(l => `${l.position}爻${l.branch}`).join('、')}）`);
  }
  if (shiYao && dayBranch && BRANCH_CLASH[shiYao.branch] === dayBranch) {
    volatileReasons.push(`日沖世爻（${dayBranch}沖${shiYao.branch}）`);
  }
  if (shiYao && dayBranch && BRANCH_COMBINE[shiYao.branch] === dayBranch && OVERCOMES[BRANCH_ELEMENT[dayBranch]] === shiYao.element) {
    volatileReasons.push(`日合帶剋世爻（${dayBranch}合剋${shiYao.branch}）`);
  }
  const isVolatile = volatileReasons.length > 0;

  let pattern;
  let target;
  let plainText;
  let effect;
  let targetLabel = hasExplicitUseGod ? '用神' : '世爻';
  let cautionWindowText = '';

  const daysUntilBranch = (fromB, toB) => {
    const fi = branchIndex(fromB);
    const ti = branchIndex(toB);
    if (fi < 0 || ti < 0) return null;
    for (let step = 1; step <= 12; step += 1) {
      if ((fi + step) % 12 === ti) return step;
    }
    return null;
  };

  const monthBreakNote = (line) => ((line?.states || []).includes('月破') ? '・月破' : '');
  // 月令用詞嚴格分流：僅 branch === monthBranch 才是「臨月建」；同五行異支只能稱「得月扶／與月建同氣」
  const onMonthNote = (line) => {
    if (!line || !monthBranch || BRANCH_ELEMENT[monthBranch] !== line.element) return '';
    if (line.branch === monthBranch) return line.strength?.level === '相' ? '（臨月建當令，日洩記相）' : '（臨月建當令）';
    return '（得月扶／與月建同氣，非同支臨月建）';
  };

  const useGodBackOvercome = Boolean(
    hasExplicitUseGod &&
    Array.isArray(changeRelations) &&
    changeRelations.some(r => r.position === god.position && r.type === '回頭剋')
  );
  const yingLine = lines.find(l => l.isYing) || null;
  const yingBranch = yingLine?.branch || null;
  const yingYaoKong = Boolean(yingLine && (yingLine.states || []).includes('空'));
  const tabooStateTag = (tb) => (tb?.states?.includes('日破') ? '・日破力散' : (tb?.states?.includes('月破') ? '・月破' : ''));
  if (!hasExplicitUseGod || !hasRoles) {
    // 獨立分支：未指定單一用神（例如閒神6爻），嚴禁套用用神／忌神平局模板
    target = shiYao?.branch || dayBranch;
    if (isVolatile) {
      pattern = '無單一用神（局勢震盪）';
      effect = 'neutral';
      const shiDesc = shiYao ? `世爻第${shiYao.position}爻${shiYao.branch}` : '世爻';
      const shiIsVoid = Boolean(shiYao && (shiYao.states || []).includes('空'));
      const voidTargetLine = lines.find(l => (l.states || []).includes('空'));
      const watchClause = shiIsVoid
        ? `${target}填實／沖空`
        : (voidTargetLine ? `${target}值日／沖合，並留意空亡${voidTargetLine.position}爻${voidTargetLine.branch}填實／沖空` : `${target}值日／沖合`);
      plainText = `本卦未指定單一用神（全卦無用神／忌神角色分化），改以${shiDesc}與動變轉折論勢。卦見震盪訊號：${volatileReasons.join('、')}，不得判為平順無起伏；應期重點觀察${watchClause}及關鍵動爻變局之時。`;
    } else {
      pattern = '無單一用神（以世爻為主）';
      effect = 'neutral';
      const shiDesc = shiYao ? `世爻第${shiYao.position}爻${shiYao.branch}` : '世爻';
      plainText = `本卦未指定單一用神，改以${shiDesc}旺衰與動靜為主觀察，不套用用神／忌神平局判斷。`;
    }
  } else if (godStrong && useGodBackOvercome) {
    pattern = '藥旺化回頭剋';
    target = god.branch;
    plainText = `用神${god.branch}爻雖有氣，但本位動而化回頭剋（自損根基）${originNote}：整體不宜視為根基穩健，須防中途返工或自我消耗；應期宜看制住回頭剋變爻或用神逢生扶之時${isVolatile ? `（兼見${volatileReasons.join('、')}）` : ''}。`;
    effect = 'negative';
  } else if (godStrong && originStrong && !tabooThreat) {
    pattern = '藥旺有源';
    target = god.branch;
    targetLabel = '用神';
    plainText = `用神${god.branch}爻旺相、原神${origin.branch}爻亦有氣且無顯忌壓制：後援充足，應期在用神或原神值日／值月前後${isVolatile ? `（惟卦見${volatileReasons.join('、')}，推進時需保留緩衝）` : ''}。`;
    effect = 'positive';
  } else if (godStrong && !tabooThreat) {
    pattern = '藥旺病輕';
    target = god.branch;
    // 忌神狀態一律讀取實際旺衰與動靜，不得寫死「休囚未動」而與仲裁表互打。
    const tabooBrief = taboo
      ? `${taboo.position}爻${taboo.branch}（旺衰：${taboo.strength?.level || '平'}${onMonthNote(taboo)}・${taboo.moving ? '發動' : '靜爻'}${tabooStateTag(taboo)}${tabooThreat ? '・仍有威脅' : '・病輕'}）`
      : '不顯（無顯忌）';
    plainText = `用神${god.branch}爻有氣（藥旺）、忌神${tabooBrief}${originNote}：事情根基較穩，應期在用神值日或值月前後${isVolatile ? `（但卦見${volatileReasons.join('、')}，過程中仍有明顯調整）` : ''}。`;
    effect = 'positive';
  } else if (godStrong && tabooThreat) {
    pattern = tabooMoving ? '藥旺忌動' : '藥旺忌重';
    target = god.branch;
    const threatDesc = tabooMoving
      ? `忌神${taboo.position}爻${taboo.branch}（旺衰：${taboo.strength?.level || '平'}${onMonthNote(taboo)}${tabooStateTag(taboo)}）發動剋用神（有阻礙）`
      : `忌神${taboo.position}爻${taboo.branch}（旺衰：${taboo.strength?.level || '平'}${onMonthNote(taboo)}${tabooStateTag(taboo)}）形成阻力`;
    plainText = `用神${god.branch}爻雖有氣（藥旺），但${threatDesc}${originNote}：過程並非一路順遂，須防忌神掣肘；應期宜看忌神受制／用神逢生扶或值日之時${isVolatile ? `（兼見${volatileReasons.join('、')}）` : ''}。`;
    effect = 'neutral';
  } else if (!godStrong && tabooThreat) {
    pattern = '藥弱忌旺';
    // 重要修正：轉機觀察支必須綁定「用神填實／沖散忌神」，絕不可把忌神本支放進轉機時窗！
    target = god.branch;
    targetLabel = '用神';
    const tabooState = [
      taboo.moving ? '發動' : '靜爻',
      `旺衰：${taboo.strength?.level || '平'}${onMonthNote(taboo)}${tabooStateTag(taboo)}`
    ].join('・');
    const godDesc = god?.isHidden
      ? `伏神${god.branch}（旺衰：${god.strength?.level || '平'}${monthBreakNote(god)}，尚未出伏）`
      : `${god.branch}（旺衰：${god.strength?.level || '平'}${monthBreakNote(god)}）`;
    const tabooDays = daysUntilBranch(dayBranch, taboo.branch);
    if (tabooDays) {
      cautionWindowText = `忌神警戒日：約${tabooDays}日後${taboo.branch}日（忌神臨值壓力偏重，非轉機）。`;
    }
    plainText = `用神${godDesc}（藥弱）、忌神${taboo.position}爻${taboo.branch}（${tabooState}，病重）${originNote}：阻力為主，宜待忌神受制或用神逢生扶／填實之時方見轉機。`;
    effect = 'negative';
  } else if (isVolatile) {
    pattern = '藥病牽制（局勢波動）';
    target = god.branch;
    plainText = `用神${god.branch}與阻力力量接近，但卦見震盪訊號：${volatileReasons.join('、')}，不可誤判為平順無起伏；應期先看${god.branch}逢生扶／出空或關鍵動爻落地之時。`;
    effect = 'neutral';
  } else if (!taboo) {
    pattern = '藥平無顯忌';
    target = god.branch;
    plainText = `用神${god.branch}力量中性、卦中無明顯忌神，走勢相對平緩，應期取用神值日之時。`;
    effect = 'neutral';
  } else {
    pattern = '藥病均平';
    target = god.branch;
    plainText = `用神${god.branch}與忌神${taboo.branch}力量相當，未見明顯震盪訊號，應期取用神值日之時，宜按既定步驟穩定推進。`;
    effect = 'neutral';
  }

  const windows = buildYingQiWindows(target, monthBranch, dayBranch, targetLabel);
  const tabooBranchNorm = taboo ? normBranch(taboo.branch) : null;
  const keyWinParts = [];

  // 應期生成器綁定文字條件：制回頭剋、用神逢生、補合局缺支
  const nearestDay = (branches) => branches
    .map(b => ({ b, d: daysUntilBranch(dayBranch, b) }))
    .filter(x => x.d)
    .sort((x, y) => x.d - y.d)[0] || null;
  if (hasExplicitUseGod) {
    for (const l of lines.filter(x => x.moving && (changeRelations || []).some(r => r.position === x.position && r.type === '回頭剋'))) {
      const cB = normBranch(l.changedLine?.branch);
      const cEl = cB && BRANCH_ELEMENT[cB];
      if (!cEl) continue;
      const isKe = (b) => OVERCOMES[BRANCH_ELEMENT[b]] === cEl;
      const isClash = (b) => BRANCH_CLASH[b] === cB;
      const hit = nearestDay(Object.keys(BRANCH_ELEMENT).filter(b => isKe(b) || isClash(b)));
      if (hit) {
        // 僅在該日真正與變爻相沖時才寫「沖」；午火對申金只有五行相剋（火剋金），寅申才六沖。
        const action = [isKe(hit.b) ? '制' : '', isClash(hit.b) ? '沖' : ''].filter(Boolean).join('／');
        keyWinParts.push(`約${hit.d}日後${hit.b}日（${action}第${l.position}爻變${cB}${cEl}，解回頭剋）`);
      }
    }
    const godEl = god.element;
    const support = nearestDay(Object.keys(BRANCH_ELEMENT).filter(b => GENERATES[BRANCH_ELEMENT[b]] === godEl));
    if (support) keyWinParts.push(`約${support.d}日後${support.b}日（生用神${godEl}）`);
    for (const tg of (Array.isArray(tripleHarmonies) ? tripleHarmonies : []).filter(t => !t.complete && t.missing)) {
      const gap = normBranch(tg.missing);
      const d = gap && daysUntilBranch(dayBranch, gap);
      if (d) keyWinParts.push(`約${d}日後${gap}日（補${tg.name}缺${gap}支）`);
    }
  }
  if (yingYaoKong && dayBranch) {
    const yd = daysUntilBranch(dayBranch, normBranch(yingBranch));
    if (yd) keyWinParts.push(`約${yd}日後${yingBranch}日（應爻出空填實）`);
  }
  if (hasExplicitUseGod && dayBranch && normBranch(god.branch) === normBranch(dayBranch)) {
    keyWinParts.push(`今日（${dayBranch}日）即${targetLabel}值日`);
  }
  const conflictTag = (br, isCombine) => {
    if (!hasExplicitUseGod || !br) return '';
    if (OVERCOMES[BRANCH_ELEMENT[br]] === god.element) {
      return isCombine ? `（合絆帶剋：${BRANCH_ELEMENT[br]}剋用神${god.element}）` : `（注意：${br}${BRANCH_ELEMENT[br]}同時剋用神${god.element}）`;
    }
    return '';
  };
  const changedVoidNote = (br) => {
    const hits = lines.filter(l => l.changedLine?.branch === br && (l.changedLine.kong || (changeRelations || []).some(r => r.position === l.position && r.type === '化空')));
    if (!hits.length) return '';
    return hits.map(l => {
      const harm = BRANCH_HARM[l.branch] === br ? `・${l.branch}${br}相害` : '';
      return `・變爻${br}出空填實${harm}`;
    }).join('');
  };
  for (const w of windows) {
    if (w.type === '值日') keyWinParts.push(`約${w.daysLater}日後${w.branch}日（${targetLabel}值日${changedVoidNote(w.branch)}）`);
    else if (w.type === '合日' && w.branch !== tabooBranchNorm) {
      const d = daysUntilBranch(dayBranch, w.branch);
      keyWinParts.push(`${d ? `約${d}日後` : ''}${w.branch}日（合${targetLabel}${conflictTag(w.branch, true)}${changedVoidNote(w.branch)}）`);
    }
  }
  if (shiYao?.kong && dayBranch) {
    const sd = daysUntilBranch(dayBranch, shiYao.branch);
    if (sd) keyWinParts.push(`約${sd}日後${shiYao.branch}日（世爻出空填實${conflictTag(shiYao.branch, false)}）`);
  }
  // 風險型官鬼（useGodPolarity === 'risk'）：獨立避險文案，禁止套用「藥旺／防忌神掣肘／宜看忌神受制」等正向倒錯字串
  const isRiskPolarity = useGodPolarity === 'risk';
  if (isRiskPolarity && hasExplicitUseGod) {
    const tabooRel = Object.keys(OVERCOMES).find(el => OVERCOMES[el] === god.element);
    const hiddenTaboo = !taboo
      ? lines.find(l => l.hiddenLine && l.hiddenLine.element === tabooRel)
      : null;
    const tabooDesc = taboo
      ? `忌神（解厄子孫）${taboo.position}爻${taboo.branch}（旺衰：${taboo.strength?.level || '平'}${tabooStateTag(taboo)}）`
      : (hiddenTaboo
        ? `忌神（伏神解厄${hiddenTaboo.hiddenLine.relative}）藏${hiddenTaboo.position}爻下${hiddenTaboo.hiddenLine.stem}${hiddenTaboo.hiddenLine.branch}（旺衰：${hiddenTaboo.hiddenLine.strength?.level || '平'}${(hiddenTaboo.hiddenLine.states || []).length ? `・${hiddenTaboo.hiddenLine.states.join('・')}` : ''}・${hiddenTaboo.hiddenLine.canEmerge ? '可出伏' : '難出伏'}）`
        : '解厄子孫不顯');
    const godRow = (netImpactLedger || []).find(a => a.label === '主用神');
    const godNetMatch = godRow?.externalAxis?.match(/加權淨分：([+-]?[\d.]+)/);
    const godNetVal = godNetMatch ? parseFloat(godNetMatch[1]) : null;
    const staticWeak = god.strength?.level === '衰';
    const godDynamicLabel = godNetVal !== null
      ? (godNetVal <= -1
        ? (staticWeak
          ? `靜動皆弱（靜態衰・動態淨分 ${godNetVal}，雙重壓制）`
          : `月令底子雖「${god.strength?.level || '平'}」，但動態淨分 ${godNetVal} 受解厄力牽制（攻守拉扯）`)
        : (godNetVal >= 1 ? `動態淨分 +${godNetVal} 偏強（風險升溫）` : `動態淨分 ${godNetVal} 持平拉扯`))
      : (godStrong ? '偏強（風險升溫）' : '偏弱（風險受抑）');
    plainText = `風險用神（${god.relative}）${god.position}爻${god.branch}（靜態：${god.strength?.level || '平'}${onMonthNote(god)}）→ ${godDynamicLabel}，${tabooDesc}${originNote}。`;

    // 統一依地支去重合併（dedupeByBranch）：同一日不得重複列出且結論相反
    const dayBucket = new Map();
    const addDay = (br, tag, bucketType = 'mixed') => {
      const d = daysUntilBranch(dayBranch, br);
      if (!d) return;
      if (!dayBucket.has(br)) dayBucket.set(br, {
        days: d,
        br,
        tags: new Set(),
        riskScore: 0,
        reliefScore: 0,
        riskFactors: [],
        reliefFactors: [],
        mixedFactors: []
      });
      const entry = dayBucket.get(br);
      entry.tags.add(tag);
      // 月破為月令等級的降溫權重，與升溫項同分計入「雙向拉扯窗」；與巳日共用同一 netRiskScore 門檻，不另寫特例
      const isMonthBreak = monthBranch && BRANCH_CLASH[br] === monthBranch;
      if (bucketType === 'risk') {
        entry.riskScore += 1;
        entry.riskFactors.push(tag);
      } else if (bucketType === 'relief') {
        entry.reliefScore += 1;
        entry.reliefFactors.push(tag);
      } else {
        entry.mixedFactors.push(tag);
      }
      // 月破為月建等級的壓制，強於單一五行生剋：記 +2 降溫權重，使子月午日與升溫兩項同分，套用與巳日相同的 netRiskScore 門檻
      if (isMonthBreak && !entry.monthBreakApplied) {
        entry.monthBreakApplied = true;
        entry.reliefScore += 2;
        entry.reliefFactors.push(`月破${monthBranch}沖${br}（月令降溫權重 +2）`);
      }
    };

    // 統一由 shiftGanZhi 推日干支、由 calendarDateAfter 推陽曆日期，禁止各區塊自行推算
    const dayShift = (d) => dayGanZhi ? shiftGanZhi(dayGanZhi, d) : null;
    const toWindowEntry = (e) => {
      const shifted = dayShift(e.days);
      return {
        days: e.days,
        branch: e.br,
        ganZhi: shifted?.ganZhi || null,
        calendarDate: calendarDateAfter(calendarYear, calendarMonth, calendarDay, e.days),
        netRiskScore: e.riskScore - e.reliefScore,
        riskDirection: e.riskScore > e.reliefScore ? '風險升溫窗'
          : (e.reliefScore > e.riskScore ? '洩耗緩衝窗' : '雙向拉扯窗'),
        factorBreakdown: {
          risk: [...new Set(e.riskFactors)],
          relief: [...new Set(e.reliefFactors)],
          mixed: [...new Set(e.mixedFactors)]
        },
        text: `約${e.days}日後${e.br}日（${[...e.tags].join('・')}）`
      };
    };

    const sideEffectNote = (br) => {
      const notes = [];
      for (const th of (Array.isArray(tripleHarmonies) ? tripleHarmonies : [])) {
        if (th.missing === br || (Array.isArray(th.missing) && th.missing.includes(br))) {
          notes.push(`補${th.name}`);
        }
      }
      if (shiYao?.kong && shiYao.branch === br) notes.push('世爻出空填實');
      else if (shiYao && shiYao.branch === br) notes.push(`值世${shiYao.branch}`);
      if (shiYao && BRANCH_CLASH[shiYao.branch] === br) notes.push(`沖世${shiYao.branch}`);
      for (const vl of lines.filter(l => (l.states || []).includes('空') && !l.isShi && l.branch === br)) {
        notes.push(`${vl.position}爻${vl.relative}${vl.branch}出空填實`);
      }
      if (origin && BRANCH_CLASH[origin.branch] === br) {
        notes.push(`沖原神${origin.position}爻${origin.relative}${origin.branch}`);
      }
      const ying = lines.find(l => l.isYing);
      if (ying && BRANCH_CLASH[ying.branch] === br) notes.push(`沖應${ying.branch}`);
      if (BRANCH_CLASH[god.branch] === br) notes.push(`沖用神${god.branch}`);
      return notes;
    };

    // 1. 用神值日／生扶用神之日（涵蓋全 12 日支，不遺漏 寅／卯 等 >6 日之生扶支）
    addDay(god.branch, '用神值日', 'risk');
    const godIsVoid = (god.states || []).includes('空');
    for (const b of Object.keys(BRANCH_ELEMENT)) {
      const bEl = BRANCH_ELEMENT[b];
      if (GENERATES[bEl] === god.element) {
        addDay(b, '生扶官鬼', 'risk');
      } else if (GENERATES[god.element] === bEl) {
        addDay(b, '洩耗官鬼', 'relief');
      }
      if (BRANCH_CLASH[god.branch] === b) {
        // 假空逢沖＝沖實：沖空不得再當純緩衝，須標為觸發風險
        if (godIsVoid) addDay(b, `沖用神${god.branch}（假空逢沖＝沖實觸發）`, 'risk');
        else addDay(b, `沖用神${god.branch}`, 'relief');
      }
      // 臨月建：月建五行與用神同氣時，該支助長用神
      if (b === monthBranch && bEl === god.element && b !== god.branch) {
        addDay(b, `臨月建${monthBranch}助官鬼`, 'risk');
      }
      // 合絆忌神：日支與解厄子孫相合，解厄力被牽制
      if (taboo && BRANCH_COMBINE[taboo.branch] === b) {
        addDay(b, `合絆忌神${taboo.branch}`, 'risk');
      }
      // 剋原神：日支五行剋原神，生源被斷
      if (origin && OVERCOMES[bEl] === origin.element) {
        addDay(b, `剋原神${origin.relative || ''}${origin.branch}`, 'risk');
      }
      for (const n of sideEffectNote(b)) addDay(b, n, 'mixed');
    }
    if (taboo) addDay(taboo.branch, '忌神子孫值日', 'relief');
    else if (hiddenTaboo) addDay(hiddenTaboo.hiddenLine.branch, `伏神解厄${hiddenTaboo.hiddenLine.relative}值日`, 'relief');
    // 2. 變爻值日：先判「變爻對本位動爻」是回頭生還是回頭剋；若變爻化空／化退則記 mixed 而非 +1 risk
    for (const l of lines.filter(x => x.changedLine)) {
      const cl = l.changedLine;
      const clEl = BRANCH_ELEMENT[cl.branch];
      const baseEl = l.element;
      const weakTags = [...new Set((changeRelations || []).filter(r => r.position === l.position && (r.type === '化空' || r.type === '化退神')).map(r => r.type))];
      const weakSuffix = weakTags.length ? `（${weakTags.join('・')}）` : '';
      if (l.role === '忌神') {
        if (OVERCOMES[clEl] === baseEl) {
          addDay(cl.branch, `值${l.position}爻變${cl.branch}（反制原忌神・緩衝減弱）`, 'risk');
        } else if (GENERATES[clEl] === baseEl) {
          addDay(cl.branch, `值${l.position}爻變${cl.branch}（回頭生忌神・解厄增強）`, 'relief');
        } else {
          addDay(cl.branch, `值${l.position}爻變${cl.branch}${weakSuffix}`, 'mixed');
        }
      } else if (l.role === '用神' || l.role === '原神') {
        // 變爻對風險鏈的真實作用：回頭生→助長、回頭剋→削弱；變爻生用神→升溫、剋用神→緩解
        const toGod = BRANCH_ELEMENT[cl.branch] && BRANCH_ELEMENT[god.branch]
          ? (GENERATES[BRANCH_ELEMENT[cl.branch]] === BRANCH_ELEMENT[god.branch] ? '生'
            : (OVERCOMES[BRANCH_ELEMENT[cl.branch]] === BRANCH_ELEMENT[god.branch] ? '剋'
              : (GENERATES[BRANCH_ELEMENT[god.branch]] === BRANCH_ELEMENT[cl.branch] ? '洩' : '平')))
          : '平';
        const backOvercome = OVERCOMES[clEl] === baseEl;
        const backGenerate = GENERATES[clEl] === baseEl;
        if (weakTags.length) addDay(cl.branch, `值${l.position}爻變${cl.branch}${weakSuffix}`, 'mixed');
        if (toGod === '生' || backGenerate) addDay(cl.branch, `值${l.position}爻變${cl.branch}（生扶風險鏈）`, 'risk');
        if (toGod === '剋' || backOvercome) addDay(cl.branch, `值${l.position}爻變${cl.branch}（回頭剋／剋用神，風險鏈受制）`, 'relief');
        if (toGod === '洩') addDay(cl.branch, `值${l.position}爻變${cl.branch}（洩用神）`, 'relief');
      }
    }

    // 嚴格三分桶（同一門檻：netRiskScore = riskScore - reliefScore）：riskHigh／mixedWin／reliefWin
    const sortedDays = [...dayBucket.values()].sort((a, b) => a.days - b.days);
    const riskHighEntries = sortedDays.filter(e => e.riskScore > e.reliefScore).slice(0, 4);
    const mixedEntries = sortedDays.filter(e => e.riskScore > 0 && e.riskScore === e.reliefScore).slice(0, 4);
    const reliefEntries = sortedDays.filter(e => e.reliefScore > e.riskScore).slice(0, 4);
    // 與巳日同一 netRiskScore 門檻：僅 riskScore === reliefScore 且 riskScore > 0 列「雙向拉扯窗」；
    // 月破額外降溫權重計入 reliefScore，讓午日正反項自然同分，不另寫特例字串
    const mixedForDisplay = mixedEntries;
    const reliefForDisplay = reliefEntries;
    const dayWindows = [...riskHighEntries, ...mixedForDisplay, ...reliefForDisplay].map(toWindowEntry);
    const noonEntry = mixedForDisplay.find(e => e.br === '午');
    const monthBreakNoteText = (monthBranch && BRANCH_CLASH['午'] === monthBranch && noonEntry)
      ? `（午日逢${monthBranch}月月破：升溫 ${noonEntry.riskScore} 與降溫 ${noonEntry.reliefScore} 同分列「雙向拉扯窗」；巳日亦依同一 netRiskScore 門檻判定）`
      : '';

    const riskHeader = '【避險用神極性】官鬼強＝風險升溫，子孫（忌神）強＝解厄力佳；切勿將風險逢生或值日誤作求成轉機。';
    const highText = riskHighEntries.length ? ` 風險升溫窗：${riskHighEntries.map(e => toWindowEntry(e).text).join('／')}。` : '';
    const mixedText = mixedForDisplay.length
      ? ` 雙向拉扯窗：${mixedForDisplay.map(e => toWindowEntry(e).text).join('／')}。`
      : '';
    const reliefLabel = reliefForDisplay.some(e => [...e.tags].some(t => /沖用神|剋/.test(t))) ? '沖剋／洩耗緩衝窗' : '洩耗緩衝窗';
    const reliefText = reliefForDisplay.length
      ? ` ${reliefLabel}：${reliefForDisplay.map(e => toWindowEntry(e).text).join('／')}。`
      : '';
    const riskEffect = (godNetVal !== null ? godNetVal >= 1 : godStrong) ? 'negative' : 'neutral';
    return {
      pattern: riskEffect === 'negative' ? '風險偏強（宜避險）' : (staticWeak && godNetVal !== null && godNetVal <= -1 ? '靜動皆弱（仍留戒心）' : '風險拉扯（仍留戒心）'),
      targetBranch: target,
      targetMonth: monthBranch,
      targetDay: dayBranch,
      godStrong,
      guiStrong,
      tabooStrong,
      originStrong,
      isVolatile,
      volatileReasons,
      hasExplicitUseGod,
      useGodPolarity,
      plainText: `${riskHeader}${plainText}${highText}${mixedText}${reliefText}${monthBreakNoteText}`,
      effect: riskEffect,
      windows: [...windows, ...dayWindows],
      dayWindows
    };
  }
  const winLabel = isRiskPolarity ? '風險高漲／壓力變化時窗' : '轉機觀察時窗';
  const riskHeader = isRiskPolarity
    ? '【避險用神極性】官鬼強＝風險升溫，子孫（忌神）強＝解厄力佳；用神值日／逢生屬風險高漲，勿作求成轉機。'
    : '';
  const winSentence = keyWinParts.length ? ` ${winLabel}：${[...new Set(keyWinParts)].join('／')}。` : '';
  const cautionSentence = cautionWindowText ? ` ${cautionWindowText}` : '';

  return {
    pattern,
    targetBranch: target,
    targetMonth: monthBranch,
    targetDay: dayBranch,
    godStrong,
    guiStrong,
    tabooStrong,
    originStrong,
    isVolatile,
    volatileReasons,
    hasExplicitUseGod,
    useGodPolarity,
    plainText: `${riskHeader}${plainText}${winSentence}${cautionSentence}`,
    effect: isRiskPolarity
      ? (effect === 'positive' ? 'negative' : (effect === 'negative' ? 'positive' : effect))
      : effect,
    windows,
    dayWindows: []
  };
}

/**
 * 產生應期觀察時窗
 * @param {string} targetBranch
 * @param {string} monthBranch
 * @param {string} dayBranch
 * @param {string} [targetLabel='用神']
 * @returns {object[]}
 */
function buildYingQiWindows(targetBranch, monthBranch, dayBranch, targetLabel = '用神') {
  const t = normBranch(targetBranch);
  if (!t) return [];

  const ti = branchIndex(t);
  const windows = [];

  const di = branchIndex(dayBranch);
  if (di >= 0) {
    for (let step = 1; step <= 12; step += 1) {
      const idx = (di + step) % 12;
      if (idx === ti) {
        windows.push({ type: '值日', branch: branchAt(idx), daysLater: step, note: `約 ${step} 日後${branchAt(idx)}日，${targetLabel}值日之應期` });
        break;
      }
    }
  }

  const mi = branchIndex(monthBranch);
  if (mi >= 0) {
    for (let step = 1; step <= 12; step += 1) {
      const idx = (mi + step) % 12;
      if (idx === ti) {
        windows.push({ type: '值月', branch: branchAt(idx), monthsLater: step, note: `約 ${step} 個月後${branchAt(idx)}月，${targetLabel}值月之應期` });
        break;
      }
    }
  }

  const clash = BRANCH_CLASH[t];
  if (clash) {
    windows.push({ type: '沖日', branch: clash, note: `${clash}日沖${targetLabel}${t}，逢沖可解鬱或沖空實動` });
  }

  const comb = BRANCH_COMBINE[t];
  if (comb) {
    windows.push({ type: '合日', branch: comb, note: `${comb}日合${targetLabel}${t}，逢合易成、人事牽絆明顯` });
  }

  return windows;
}

// ==========================================================================
// V51-2-2｜十二長生
// ==========================================================================

/** 十二長生十二階段 */
export const TWELVE_STAGES = ['長生', '沐浴', '冠帶', '臨官', '帝旺', '衰', '病', '死', '墓', '絕', '胎', '養'];

/**
 * 各天干之十二長生起始地支
 */
const CHANG_SHENG_START = {
  甲: '亥', 乙: '午', 丙: '寅', 丁: '酉', 戊: '寅', 己: '酉', 庚: '巳', 辛: '子', 壬: '申', 癸: '卯'
};

/**
 * 取得某五行在某地支的十二長生階段
 * @param {string} element 五行
 * @param {string} branch 地支
 * @returns {string|null}
 */
export function getTwelveStage(element, branch) {
  const b = normBranch(branch);
  if (!b || !element) return null;

  // 五行的長生起點（水生於申、木生於亥、火生於寅、金生於巳、土生於寅）
  const elementStart = { 水: '申', 木: '亥', 火: '寅', 金: '巳', 土: '寅' };
  const start = elementStart[element];
  if (!start) return null;

  const startIdx = branchIndex(start);
  const targetIdx = branchIndex(b);
  if (startIdx < 0 || targetIdx < 0) return null;

  const steps = (targetIdx - startIdx + 12) % 12;
  return TWELVE_STAGES[steps];
}

/**
 * 以天干推十二長生
 * @param {string} stem 天干
 * @param {string} branch 地支
 * @returns {string|null}
 */
export function getStageByStem(stem, branch) {
  if (typeof stem !== 'string') return null;
  const start = CHANG_SHENG_START[stem];
  if (!start) return null;

  const startIdx = branchIndex(start);
  const targetIdx = branchIndex(branch);
  if (startIdx < 0 || targetIdx < 0) return null;

  const steps = (targetIdx - startIdx + 12) % 12;
  return TWELVE_STAGES[steps];
}

/**
 * 為爻位計算十二長生資訊（用神與世爻臨日辰／月建）
 * @param {object} ctx
 * @returns {object}
 */
export function analyzeTwelveStages(ctx = {}) {
  const { yaoList = [], useGod = null, dayBranch = null, monthBranch = null, shiPosition = null } = ctx;

  const dayB = normBranch(dayBranch);
  const monthB = normBranch(monthBranch);
  const shiLine = (Array.isArray(yaoList) ? yaoList : []).find(l => l.position === shiPosition) || null;

  const lines = (Array.isArray(yaoList) ? yaoList : []).map(l => ({
    position: l.position,
    branch: l.branch,
    element: l.element,
    stem: l.stem,
    stageInElement: getTwelveStage(l.element, l.branch),
    stageByStem: getStageByStem(l.stem, l.branch),
    isUseGod: Boolean(useGod && useGod.position === l.position),
    isShi: Boolean(shiLine && shiLine.position === l.position)
  }));

  const useGodStage = useGod ? {
    inElement: getTwelveStage(useGod.element, useGod.branch),
    byStem: getStageByStem(useGod.stem, useGod.branch),
    onDay: useGod.branch === dayB,
    onMonth: useGod.branch === monthB
  } : null;

  const shiStage = shiLine ? {
    position: shiLine.position,
    branch: shiLine.branch,
    element: shiLine.element,
    inElement: getTwelveStage(shiLine.element, shiLine.branch),
    byStem: getStageByStem(shiLine.stem, shiLine.branch),
    onDay: shiLine.branch === dayB,
    onMonth: shiLine.branch === monthB
  } : null;

  let plainText = '';
  if (useGodStage && useGodStage.inElement) {
    const tags = [];
    if (useGodStage.onDay) tags.push('臨日辰');
    if (useGodStage.onMonth) tags.push('臨月建');
    plainText = `用神${useGod.branch}爻於十二長生中為「${useGodStage.inElement}」${tags.length ? `，且${tags.join('、')}` : ''}——生旺有力${useGodStage.inElement === '長生' || useGodStage.inElement === '帝旺' ? '，事有起頭、有發展空間' : '，力道中平、宜循序'}。`;
  }

  return {
    lines,
    useGod: useGodStage,
    shi: shiStage,
    dayStage: dayB ? getTwelveStage(BRANCH_ELEMENT[dayB], dayB) : null,
    monthStage: monthB ? getTwelveStage(BRANCH_ELEMENT[monthB], monthB) : null,
    plainText,
    stages: TWELVE_STAGES
  };
}

// ==========================================================================
// V51-2-3｜10 大神煞
// ==========================================================================

/**
 * 10 大神煞計算
 *
 * 天乙貴人：依日干查
 * 桃花（咸池）：依日干年支查
 * 驛馬：依日支三合局查
 * 祿神：依日干查
 * 文昌：依日干查
 * 羊刃：依日干查
 * 劫煞：依日支三合局查
 * 華蓋：依日支三合局查
 * 天醫：依月支查
 * 謀星：依日干查
 *
 * @param {object} ctx
 * @param {string} ctx.dayStem 日干
 * @param {string} ctx.dayBranch 日支
 * @param {string} ctx.monthBranch 月支
 * @param {string} ctx.yearBranch 年支
 * @returns {object}
 */
export function computeShenSha(ctx = {}) {
  const { dayStem = null, dayBranch = null, monthBranch = null, yearBranch = null } = ctx;

  const stem = typeof dayStem === 'string' ? dayStem.trim() : '';
  const day = normBranch(dayBranch);
  const month = normBranch(monthBranch);
  const year = normBranch(yearBranch);

  const result = {
    tianyi: null,
    taohua: null,
    yima: null,
    lushen: null,
    wenchang: null,
    yangren: null,
    jiesha: null,
    huagai: null,
    // v5.1 V51-2：天醫必須獨立為 tianyiMed，不可與天乙貴人共用 tianyi 鍵名
    // （原本重複宣告 tianyi 造成 esbuild duplicate-object-key 警告，且天乙貴人被覆寫為 null）
    tianyiMed: null,
    moushang: null,
    plainTexts: []
  };

  // ===== 天乙貴人（依日干）=====
  const TIANYI = {
    甲: ['丑', '未'], 乙: ['子', '申'], 丙: ['亥', '酉'], 丁: ['亥', '酉'], 戊: ['丑', '未'],
    己: ['子', '申'], 庚: ['午', '寅'], 辛: ['午', '寅'], 壬: ['卯', '巳'], 癸: ['卯', '巳']
  };
  if (TIANYI[stem]) {
    result.tianyi = TIANYI[stem].filter(b => day === b || month === b || year === b);
    if (result.tianyi.length) {
      result.plainTexts.push(`天乙貴人臨${result.tianyi.join('、')}：逢凶化吉、有人相助，是貴人現身之時。`);
    }
  }

  // ===== 桃花（咸池）依年支三合局 =====
  const TAOHUA = { 申: '酉', 子: '酉', 辰: '酉', 寅: '卯', 午: '卯', 戌: '卯', 亥: '子', 卯: '子', 未: '子', 巳: '申', 酉: '申', 丑: '申' };
  if (year && TAOHUA[year]) {
    result.taohua = TAOHUA[year];
    result.plainTexts.push(`桃花（咸池）臨${result.taohua}：主情感與人緣勃發，易有情愫牽動或形象受矚目。`);
  }

  // ===== 驛馬 依日支三合局 =====
  const YIMA = { 申: '寅', 子: '寅', 辰: '寅', 寅: '申', 午: '申', 戌: '申', 亥: '巳', 卯: '巳', 未: '巳', 巳: '亥', 酉: '亥', 丑: '亥' };
  if (day && YIMA[day]) {
    result.yima = YIMA[day];
    result.plainTexts.push(`驛馬臨${result.yima}：主奔波變動、驛動不安，宜預留彈性、行程從容。`);
  }

  // ===== 祿神 依日干 =====
  const LUSHEN = { 甲: '寅', 乙: '卯', 丙: '巳', 丁: '午', 戊: '巳', 己: '午', 庚: '酉', 辛: '戌', 壬: '亥', 癸: '子' };
  if (LUSHEN[stem]) {
    result.lushen = LUSHEN[stem];
    result.plainTexts.push(`祿神臨${result.lushen}：主衣祿、收入與內心安定，適合談定條件、落實名分。`);
  }

  // ===== 文昌 依日干 =====
  const WENCHANG = { 甲: '巳', 乙: '午', 丙: '申', 丁: '酉', 戊: '申', 己: '酉', 庚: '亥', 辛: '子', 壬: '寅', 癸: '卯' };
  if (WENCHANG[stem]) {
    result.wenchang = WENCHANG[stem];
    result.plainTexts.push(`文昌臨${result.wenchang}：主文書、考試、思緒靈感與名聲亨通，利於簽約、投稿、申請。`);
  }

  // ===== 羊刃 依日干 =====
  const YANGREN = { 甲: '卯', 乙: '寅', 丙: '辰', 丁: '巳', 戊: '辰', 己: '巳', 庚: '午', 辛: '巳', 壬: '子', 癸: '丑' };
  if (YANGREN[stem]) {
    result.yangren = YANGREN[stem];
    result.plainTexts.push(`羊刃臨${result.yangren}：主剛猛過盛、易走極端或傷人傷己，宜收斂脾氣、避免衝動決斷。`);
  }

  // ===== 劫煞 依日支三合局 =====
  const JIESHA = { 申: '亥', 子: '亥', 辰: '亥', 寅: '巳', 午: '巳', 戌: '巳', 亥: '寅', 卯: '寅', 未: '寅', 巳: '申', 酉: '申', 丑: '申' };
  if (day && JIESHA[day]) {
    result.jiesha = JIESHA[day];
    result.plainTexts.push(`劫煞臨${result.jiesha}：主劫奪、破耗與意外損失，宜防小人、慎防詐騙。`);
  }

  // ===== 華蓋 依日支三合局 =====
  const HUAGAI = { 申: '辰', 子: '辰', 辰: '辰', 寅: '戌', 午: '戌', 戌: '戌', 亥: '未', 卯: '未', 未: '未', 巳: '丑', 酉: '丑', 丑: '丑' };
  if (day && HUAGAI[day]) {
    result.huagai = HUAGAI[day];
    result.plainTexts.push(`華蓋臨${result.huagai}：主孤高、玄學宗教緣分，也主被遮蔽不明、宜追根究柢。`);
  }

  // ===== 天醫 依月支 =====
  const TIANYI_MED = { 寅: '丑', 卯: '寅', 辰: '卯', 巳: '辰', 午: '巳', 未: '午', 申: '未', 酉: '申', 戌: '酉', 亥: '戌', 子: '亥', 丑: '子' };
  if (month && TIANYI_MED[month]) {
    // v5.1 V51-2：寫入獨立鍵 tianyiMed，保留 tianyi（天乙貴人）不被覆寫
    result.tianyiMed = TIANYI_MED[month];
    result.plainTexts.push(`天醫臨${result.tianyiMed}：主得醫、遇貴人解厄，疾厄可解、宜及早處理。`);
  }

  // ===== 謀星 依日干 =====
  const MOUSHANG = { 甲: '巳', 乙: '申', 丙: '亥', 丁: '亥', 戊: '巳', 己: '申', 庚: '亥', 辛: '亥', 壬: '巳', 癸: '申' };
  if (MOUSHANG[stem]) {
    result.moushang = MOUSHANG[stem];
    result.plainTexts.push(`謀星臨${result.moushang}：主智謀得宜、籌劃周密，適合布局規劃與協商。`);
  }

  return result;
}

/**
 * 依當前卦爻位判斷神煞是否臨爻
 * @param {object} ctx
 * @param {object} ctx.shenSha computeShenSha 結果
 * @param {object[]} ctx.yaoList
 * @param {object} [ctx.useGod]
 * @returns {object}
 */
export function analyzeShenShaOnLines(ctx = {}) {
  const { shenSha = {}, yaoList = [], useGod = null } = ctx;
  const lines = Array.isArray(yaoList) ? yaoList : [];

  const names = {
    tianyi: '天乙貴人', taohua: '桃花', yima: '驛馬', lushen: '祿神', wenchang: '文昌',
    yangren: '羊刃', jiesha: '劫煞', huagai: '華蓋', tianyiMed: '天醫', moushang: '謀星'
  };

  const branches = {
    tianyi: shenSha.tianyi, taohua: shenSha.taohua, yima: shenSha.yima, lushen: shenSha.lushen,
    wenchang: shenSha.wenchang, yangren: shenSha.yangren, jiesha: shenSha.jiesha,
    // v5.1 V51-2：天醫讀取 tianyiMed，不可誤用天乙貴人的 tianyi
    huagai: shenSha.huagai, tianyiMed: shenSha.tianyiMed, moushang: shenSha.moushang
  };

  const hits = [];
  for (const [key, label] of Object.entries(names)) {
    const br = branches[key];
    if (!br) continue;
    const target = Array.isArray(br) ? br : [br];
    const matched = lines.filter(l => target.includes(normBranch(l.branch)));
    if (matched.length) {
      hits.push({
        key,
        name: label,
        branch: target,
        positions: matched.map(l => l.position),
        isUseGod: Boolean(useGod && matched.some(l => l.position === useGod.position)),
        plainText: `${label}臨${target.join('、')}，於第${matched.map(l => l.position).join('、')}爻發揮作用${useGod && matched.some(l => l.position === useGod.position) ? '（正臨用神）' : ''}。`
      });
    }
  }

  return {
    hits,
    count: hits.length,
    plainText: hits.map(h => h.plainText).join(' '),
    summary: hits.map(h => `${h.name}（${h.branch.join('/')}）`).join('、')
  };
}

// ==========================================================================
// V51-2-4｜月卦身／世身
// ==========================================================================

/**
 * 計算月卦身與世身
 *
 * 月卦身：以月建地支查卦身地支
 *   甲寅月 → 卦身未土；乙卯月 → 卦身申金；丙辰月 → 卦身酉金；丁巳月 → 卦身戌土；
 *   戊午月 → 卦身亥水；己未月 → 卦身子水；庚申月 → 卦身丑土；辛酉月 → 卦身寅木；
 *   壬戌月 → 卦身卯木；癸亥月 → 卦身辰土
 * 世身：世爻所在之爻位對應的地支（世在初爻 → 世身子水，世在二爻 → 世身亥水，依序逆推）
 *
 * @param {object} ctx
 * @param {string} ctx.monthBranch 月建地支
 * @param {number} ctx.shiPosition 世爻位置（1–6）
 * @returns {object}
 */
export function computeGuaShen(ctx = {}) {
  const { monthBranch = null, shiPosition = null } = ctx;

  // ===== 月卦身 =====
  const GUA_SHEN_BY_MONTH = {
    寅: '未', 卯: '申', 辰: '酉', 巳: '戌', 午: '亥', 未: '子',
    申: '丑', 酉: '寅', 戌: '卯', 亥: '辰', 子: '巳', 丑: '午'
  };
  const monthB = normBranch(monthBranch);
  const guaShen = monthB ? GUA_SHEN_BY_MONTH[monthB] : null;

  // ===== 世身（世爻位逆推）=====
  // 世在初爻 → 世身在子；世在二爻 → 亥；三 → 戌；四 → 酉；五 → 申；六 → 未
  const SHI_SHEN = { 1: '子', 2: '亥', 3: '戌', 4: '酉', 5: '申', 6: '未' };
  const shiShen = shiPosition ? (SHI_SHEN[shiPosition] || null) : null;

  let plainText = '';
  const parts = [];
  if (guaShen) parts.push(`月卦身臨${guaShen}`);
  if (shiShen) parts.push(`世身臨${shiShen}`);
  if (parts.length) {
    plainText = `${parts.join('、')}：卦身主自身安危與根本，世身主一己之運勢；${guaShen ? '卦身所臨之爻若受生扶，自身根基穩固' : ''}${guaShen && shiShen ? '；' : ''}${shiShen ? '世身臨用神則我與所求之事相得力' : ''}。`;
  }

  return {
    guaShen,
    guaShenBranch: guaShen,
    shiShen,
    shiShenBranch: shiShen,
    monthBranch: monthB,
    shiPosition,
    plainText
  };
}

// ==========================================================================
// V51-2-5｜周易卦辭與爻辭（複用既有資料庫，禁止重複硬編碼）
// ==========================================================================

/**
 * 由卦名取得卦辭
 * @param {string} hexagramName
 * @returns {object|null}
 */
/**
 * v5.1 V51-2｜卦名還原為 HEXAGRAMS / LINE_TEXTS 的單卦索引
 *
 * 問題：舊實作僅用 `replace(/為[天地水火雷山風澤]$/, '')`，
 * 對八純卦（「乾為天」）有效，但對 56 個非純卦（「風天小畜」「地天泰」
 * 「水火既濟」「天火同人」…）全數回傳 `null`。
 *
 * 新邏輯依序嘗試：
 *   1. `LINE_TEXTS[hexagramName]` 命中（如「乾為天」若已存在則直接用）
 *   2. 含「為」→ 取首字（「乾為天」→「乾」）
 *   3. 後兩字（「風天小畜」→「小畜」、「天火同人」→「同人」）
 *   4. 後一字（「地天泰」→「泰」）
 * 確保全 64 卦 100% 命中。
 *
 * @param {string} hexagramName
 * @returns {string|null} HEXAGRAMS 的 name（如「小畜」）
 */
export function resolveClassicName(hexagramName) {
  if (typeof hexagramName !== 'string' || !hexagramName.trim()) return null;
  const name = hexagramName.trim();

  // 1. 直接命中（純卦全名已存在於字典時）
  if (LINE_TEXTS[name] || HEXAGRAMS.some(h => h.name === name)) return name;

  // 2. 八純卦：「X為X」→ 取首字
  if (name.includes('為')) {
    const head = name[0];
    if (LINE_TEXTS[head] || HEXAGRAMS.some(h => h.name === head)) return head;
  }

  // 3. 後兩字：「風天小畜」→「小畜」
  if (name.length >= 3) {
    const tail2 = name.slice(-2);
    if (LINE_TEXTS[tail2] || HEXAGRAMS.some(h => h.name === tail2)) return tail2;
  }

  // 4. 後一字：「地天泰」→「泰」
  if (name.length >= 2) {
    const tail1 = name.slice(-1);
    if (LINE_TEXTS[tail1] || HEXAGRAMS.some(h => h.name === tail1)) return tail1;
  }

  return null;
}

/**
 * 取得卦辭與爻辭
 * @param {string} hexagramName
 * @returns {object|null}
 */
export function getHexagramText(hexagramName) {
  if (typeof hexagramName !== 'string' || !hexagramName) return null;

  // v5.1 V51-2：以共用 resolveClassicName 還原單卦名，確保 64 卦全命中
  const simple = resolveClassicName(hexagramName);
  if (!simple) return null;

  const found = HEXAGRAMS.find(h => h.name === simple);
  if (!found) return null;

  const lines = LINE_TEXTS[simple] || {};
  return {
    id: found.id,
    name: simple,
    fullName: hexagramName,
    bits: found.bits,
    lineTexts: lines,
    // v5.1 V51-2：回傳卦辭原文與卦性（原本遺漏，導致卦辭從未顯示）
    guaci: found.guaci || '',
    nature: found.nature || '',
    text: lines[1] || ''
  };
}

/**
 * 取得指定爻位爻辭
 * @param {string} hexagramName
 * @param {number} position 爻位（1=初爻 … 6=上爻）
 * @returns {string|null}
 */
export function getLineText(hexagramName, position) {
  if (typeof hexagramName !== 'string' || !hexagramName) return null;
  // v5.1 V51-2：以共用 resolveClassicName 還原單卦名，確保 64 卦全命中
  const simple = resolveClassicName(hexagramName);
  if (!simple) return null;
  const lines = LINE_TEXTS[simple];
  if (!lines) return null;
  const text = lines[position];
  return typeof text === 'string' ? text : null;
}

/**
 * 產生卦辭與爻辭摘要（動爻／世爻原文）
 * @param {object} ctx
 * @param {object} ctx.hexagram
 * @param {number[]} [ctx.movingLines]
 * @param {number} [ctx.shiPosition]
 * @param {object} [ctx.useGod]
 * @returns {object}
 */
export function buildClassicTexts(ctx = {}) {
  const { hexagram, movingLines = [], shiPosition = null, useGod = null } = ctx;
  const name = hexagram?.name || '';
  const hex = getHexagramText(name);

  if (!hex) {
    return { hexagramText: null, movingTexts: [], shiText: null, useGodText: null, plainText: '' };
  }

  const moving = (Array.isArray(movingLines) ? movingLines : []).map(pos => ({
    position: pos,
    text: getLineText(name, pos)
  })).filter(m => m.text);

  const shiText = shiPosition ? getLineText(name, shiPosition) : null;
  const useGodText = useGod && useGod.position ? getLineText(name, useGod.position) : null;

  const parts = [];
  if (moving.length) {
    parts.push(`《${hex.fullName}》動爻爻辭：${moving.map(m => `第${m.position}爻「${m.text}」`).join('；')}。`);
  }
  if (shiText) {
    parts.push(`世爻爻辭：${shiText}。`);
  }
  if (useGodText && (!moving.length || !moving.some(m => m.position === useGod.position))) {
    parts.push(`用神爻辭：${useGodText}。`);
  }

  return {
    hexagramText: hex,
    movingTexts: moving,
    shiText,
    useGodText,
    plainText: parts.join(' ')
  };
}

// ==========================================================================
// 匯整：buildAdvancedAnalysis
// ==========================================================================

/**
 * 一次性產出 v5.1 全部高階斷法結果
 * @param {object} ctx
 * @returns {object}
 */
export function buildAdvancedAnalysis(ctx = {}) {
  const {
    yaoList = [], hexagram = null, changedHexagram = null, lines = [], changedLines = [],
    movingLines = [],
    useGod = null, shiPosition = null, dayBranch = null, monthBranch = null,
    dayStem = null, yearBranch = null, hourBranch = null, kongBranches = [],
    changeRelations = [], useGodPolarity = 'beneficial', netImpactLedger = [],
    dayGanZhi = null, calendarYear = null, calendarMonth = null, calendarDay = null
  } = ctx;

  const branches = (Array.isArray(yaoList) ? yaoList : []).map(l => l.branch).filter(Boolean);
  const changedBranches = (Array.isArray(yaoList) ? yaoList : []).map(l => l.changedLine?.branch).filter(Boolean);
  const pillarBranches = [yearBranch, monthBranch, dayBranch, hourBranch].filter(Boolean);

  const sixClashCombine = analyzeSixClashCombine({ hexagram, changedHexagram, movingLines, changeRelations });
  const tripleHarmonies = analyzeAllTripleHarmonies(branches, { monthBranch, dayBranch, yaoList, kongBranches });
  const tripleHarmony = tripleHarmonies[0] || null;
  const triadEffects = buildTriadEffectLayer({ tripleHarmonies, yaoList, useGod, shiPosition });
  const punishments = analyzeAllPunishments(branches, { pillarBranches, pillarLabels: ['年柱', '月柱', '日柱', '時柱'], changedBranches, yaoList, kongBranches });
  const punishment = punishments[0] || null;
  const fanyin = analyzeFanyin({ hexagram, changedHexagram, lines, changedLines });
  const voidInfo = analyzeVoid({ kongBranches, dayBranch, monthBranch, useGod, yaoList });
  const tomb = analyzeTomb({ yaoList, dayBranch, monthBranch, useGod });
  const yingQi = estimateYingQi({
    yaoList,
    useGod,
    monthBranch,
    dayBranch,
    dayGanZhi,
    calendarYear,
    calendarMonth,
    calendarDay,
    changedHexagram,
    sixClashCombine,
    shiPosition,
    changeRelations,
    tripleHarmonies,
    useGodPolarity,
    netImpactLedger
  });
  const twelveStages = analyzeTwelveStages({ yaoList, useGod, dayBranch, monthBranch, shiPosition });
  const shenSha = computeShenSha({ dayStem, dayBranch, monthBranch, yearBranch });
  const shenShaLines = analyzeShenShaOnLines({ shenSha, yaoList, useGod });
  const guaShen = computeGuaShen({ monthBranch, shiPosition });
  const classics = buildClassicTexts({ hexagram, movingLines, shiPosition, useGod });

  // ===== 格局徽章（用於 UI 徽章列）＋ 條件化說明（用於 LLM 提示詞）=====
  const patterns = [];
  const patternDetails = [];

  if (sixClashCombine.hasPattern) {
    patterns.push(sixClashCombine.pattern);
    patternDetails.push({
      name: sixClashCombine.pattern,
      detail: sixClashCombine.plainText,
      effect: sixClashCombine.effect
    });
  }
  if (tripleHarmonies.length) {
    for (const th of tripleHarmonies) {
      patterns.push(th.displayKind || th.kind);
      patternDetails.push({
        name: `${th.displayKind || th.kind}（${th.name}）`,
        detail: th.plainText,
        effect: th.effect
      });
    }
  }
  if (punishments.length) {
    for (const pm of punishments) {
      patterns.push(pm.type);
      patternDetails.push({
        name: pm.type,
        detail: pm.plainText,
        effect: pm.effect
      });
    }
  }
  if (fanyin.kind) {
    patterns.push(fanyin.kind);
    patternDetails.push({
      name: fanyin.kind,
      detail: fanyin.plainText,
      effect: fanyin.effect
    });
  }
  if (voidInfo.hasVoid) {
    patterns.push(voidInfo.type);
    patternDetails.push({
      name: voidInfo.type,
      detail: voidInfo.plainText,
      effect: voidInfo.effect
    });
  }
  if (tomb.hasTomb) {
    patterns.push(...tomb.types);
    for (const td of tomb.details) {
      patternDetails.push({
        name: td.type,
        detail: td.plainText,
        effect: td.effect
      });
    }
  }
  if (yingQi.pattern) {
    patterns.push(yingQi.pattern);
    // 應期詳細敘述統一放在【應期時窗】，避免【本卦格局】與【應期時窗】重複輸出整段文字
  }

  return {
    sixClashCombine,
    tripleHarmony,
    tripleHarmonies,
    triadEffects,
    punishment,
    fanyin,
    void: voidInfo,
    tomb,
    yingQi,
    twelveStages,
    shenSha,
    shenShaLines,
    guaShen,
    classics,
    patterns,
    patternDetails,
    patternLabel: patterns.join('・') || '無特殊格局',
    plainText: [
      sixClashCombine.plainText,
      tripleHarmony?.plainText,
      punishment?.plainText,
      fanyin.plainText,
      voidInfo.plainText,
      tomb.plainText,
      yingQi.plainText,
      twelveStages.plainText,
      shenShaLines.plainText,
      guaShen.plainText,
      classics.plainText
    ].filter(Boolean).join('\n')
  };
}

export { normBranch, branchIndex, branchAt };
