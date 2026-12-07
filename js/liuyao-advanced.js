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
  BRANCH_TRIPLE,
  ELEMENT_TOMB,
  getXunKong
} from './liuyao-core.js';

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
  const { hexagram, changedHexagram } = ctx;
  const name = hexagram?.name || '';
  const changedName = changedHexagram?.name || '';

  const rootClash = isSixClashHexagram(name);
  const rootCombine = isSixCombineHexagram(name);
  const changedClash = changedName ? isSixClashHexagram(changedName) : false;
  const changedCombine = changedName ? isSixCombineHexagram(changedName) : false;

  let pattern = null;
  let plainText = '';
  let effect = 'neutral';

  if (rootCombine && changedClash) {
    pattern = '六合變六沖';
    effect = 'negative';
    plainText = '本卦六合，遇動爻變為六沖：合勢驟散，原本順遂的牽絆轉為阻礙，宜防中途生變。';
  } else if (rootClash && changedCombine) {
    pattern = '六沖變六合';
    effect = 'positive';
    plainText = '本卦六沖，遇動爻變為六合：沖勢漸解，原本僵滯的局面轉為和解、復合有望。';
  } else if (rootClash) {
    pattern = '六沖卦';
    effect = 'negative';
    plainText = '本卦為六沖卦：內外相沖、動盪不寧，事情多阻、多變，宜速戰速決不宜久拖。';
  } else if (rootCombine) {
    pattern = '六合卦';
    effect = 'positive';
    plainText = '本卦為六合卦：內外相合、事情易成，人事關係和諧，宜把握當下順勢促成。';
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
export function analyzeTripleHarmony(branches = [], ctx = {}) {
  const { monthBranch = null, dayBranch = null } = ctx;
  const list = (Array.isArray(branches) ? branches : []).map(normBranch).filter(Boolean);

  for (const trio of BRANCH_TRIPLE) {
    const present = trio.branches.filter(b => list.includes(b));

    // V51-2 修復：原本 `present.length < 2` 與 `missing.length !== 1` 的條件，
    // 會讓「三支俱全」的真三合局被 `missing.length === 0` 直接 continue 跳過，
    // 導致申子辰全數現於卦中時反而回傳 null（真三合是最重要的格局）。
    if (present.length < 2) continue;

    const missing = trio.branches.filter(b => !list.includes(b));
    const gap = missing.length === 1 ? missing[0] : null;
    const borrowedByMonth = gap !== null && gap === monthBranch;
    const borrowedByDay = gap !== null && gap === dayBranch;

    let kind;
    let plainText;

    if (present.length === 3) {
      kind = '真三合';
      plainText = `卦中${trio.branches.join('、')}三支俱全，真三合${trio.name}，局勢力量完整匯聚，事有結果、格局成形。`;
    } else if (borrowedByMonth || borrowedByDay) {
      kind = '借日月三合';
      const src = borrowedByMonth ? '月建' : '日辰';
      plainText = `卦中缺${gap}支，但${src}正臨${gap}，借${src}之力補成${trio.name}，事雖未全、氣勢已到八成，宜耐心候時。`;
    } else {
      kind = '虛一待用';
      plainText = `卦中${present.join('、')}兩支獨力，缺${gap}支方成${trio.name}，屬虛一待用——須待外應或時機補入方能成局，現階段不宜強求。`;
    }

    return {
      kind,
      element: trio.element,
      name: trio.name,
      present,
      missing: gap,
      borrowedBy: borrowedByMonth ? '月建' : (borrowedByDay ? '日辰' : null),
      complete: present.length === 3,
      plainText,
      effect: kind === '真三合' ? 'positive' : (kind === '借日月三合' ? 'neutral' : 'negative')
    };
  }

  return null;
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
export function analyzePunishment(branches = []) {
  const list = (Array.isArray(branches) ? branches : []).map(normBranch).filter(Boolean);
  if (list.length < 2) return null;

  // 三刑類（含三支）
  for (const [name, trio] of Object.entries(BRANCH_PUNISHMENTS)) {
    if (name === '自刑') continue;
    if (trio.length === 3) {
      const hit = trio.filter(b => list.includes(b));
      if (hit.length >= 2) {
        return {
          type: name,
          branches: trio,
          present: hit,
          complete: hit.length === 3,
          plainText: `卦中${hit.join('、')}相犯${name}（${trio.join('、')}）：彼此消耗、恩情變質，人際或合作易生磨擦、耗損，宜留退路不宜全託。`,
          effect: 'negative'
        };
      }
    }
  }

  // 無禮之刑（子卯相刑，僅兩支）
  const ziMao = ['子', '卯'].filter(b => list.includes(b));
  if (ziMao.length === 2) {
    return {
      type: '無禮之刑',
      branches: ['子', '卯'],
      present: ziMao,
      complete: true,
      plainText: '卦中子、卯相犯無禮之刑：上下無禮、規矩失序，事易因失禮、越矩而生變，宜謹言慎行、先禮後兵。',
      effect: 'negative'
    };
  }

  // 自刑（同一地支出現兩次或以上）
  for (const b of BRANCH_PUNISHMENTS['自刑']) {
    const count = list.filter(x => x === b).length;
    if (count >= 2) {
      return {
        type: '自刑',
        branches: [b, b],
        present: [b, b],
        complete: true,
        plainText: `卦中${b}${b}自刑：自己折騰自己、耗於內耗，事情反覆拖延、原地打轉，宜決斷切割、換個作法。`,
        effect: 'negative'
      };
    }
  }

  return null;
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
  const { kongBranches = [], dayBranch = null, monthBranch = null, useGod = null } = ctx;
  const voids = (Array.isArray(kongBranches) ? kongBranches : []).map(normBranch).filter(Boolean);

  if (voids.length === 0) {
    return { hasVoid: false, type: null, plainText: '', effect: 'neutral', voidBranches: [] };
  }

  const dayHit = voids.includes(normBranch(dayBranch));
  const monthHit = voids.includes(normBranch(monthBranch));

  let type;
  let plainText;
  let effect;

  if (dayHit || monthHit) {
    type = '真空';
    const src = dayHit ? '日辰' : '月建';
    plainText = `旬空${voids.join('、')}，但${src}正臨空支，屬真空：空亡被沖實、實力仍存，凶險減輕、事情尚有轉圜。`;
    effect = 'positive';
  } else {
    type = '假空';
    plainText = `旬空${voids.join('、')}，日辰與月建皆不臨空支，屬假空：空亡之力為真，待時機到或沖空之時方能落實。`;
    effect = 'negative';
  }

  const useGodVoid = useGod && voids.includes(normBranch(useGod.branch));

  return {
    hasVoid: true,
    type,
    voidBranches: voids,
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
  const { yaoList = [], useGod = null, monthBranch = null, dayBranch = null, changedHexagram = null } = ctx;

  const lines = Array.isArray(yaoList) ? yaoList : [];
  const god = useGod || lines.find(l => l.relative === '官鬼') || null;
  const gui = lines.find(l => l.relative === '官鬼') || null;
  const origin = lines.find(l => l.relative === '原神') || null;
  const taboo = lines.find(l => l.relative === '忌神') || null;

  const godStrong = Boolean(god && (god.strength?.level === '旺' || god.strength?.level === '相'));
  const guiStrong = Boolean(gui && (gui.strength?.level === '旺' || gui.strength?.level === '相'));
  const tabooStrong = Boolean(taboo && (taboo.strength?.level === '旺' || taboo.strength?.level === '相'));
  const originStrong = Boolean(origin && (origin.strength?.level === '旺' || origin.strength?.level === '相'));

  let pattern;
  let target;
  let plainText;
  let effect;

  if (godStrong && !guiStrong) {
    pattern = '藥旺病輕';
    target = god.branch;
    plainText = `用神${god.branch}爻旺相有力（藥旺）、官鬼休囚（病輕）：事情本身根基穩健，應期在用神值日或值月之時前後，為順利成就之期。`;
    effect = 'positive';
  } else if (!godStrong && tabooStrong) {
    pattern = '藥弱忌旺';
    target = taboo.branch;
    plainText = `用神${god?.branch || '—'}休囚無力（藥弱）、忌神${taboo.branch}爻有氣（忌旺）：阻力為主，宜待忌神值日或值月、壓力宣洩之時方見轉機，此時宜守宜避。`;
    effect = 'negative';
  } else if (!godStrong && guiStrong) {
    pattern = '藥弱病重';
    target = gui.branch;
    plainText = `用神休囚無力（藥弱）、官鬼${gui.branch}爻有氣（病重）：事情困擾為主，須待官鬼值日或值月、難關走完之時方能了局。`;
    effect = 'negative';
  } else if (godStrong && originStrong) {
    pattern = '藥旺有源';
    target = origin?.branch || god.branch;
    plainText = `用神${god.branch}爻旺相、原神${origin.branch}爻亦有氣：後援充足、事情有底，應期在用神或原神值日／值月之時，可望穩定推展。`;
    effect = 'positive';
  } else {
    pattern = '藥病均平';
    target = god?.branch || dayBranch;
    plainText = '用神與忌神力量相當，應期取用神值日之時；整體平順無大起伏，宜按既定步驟穩定推進。';
    effect = 'neutral';
  }

  // 變卦參考：變爻地支亦可作為應期參考點
  const changedBranch = changedHexagram?.name ? null : null;

  return {
    pattern,
    targetBranch: target,
    targetMonth: monthBranch,
    targetDay: dayBranch,
    changedBranch,
    godStrong,
    guiStrong,
    tabooStrong,
    originStrong,
    plainText,
    effect,
    // 建議觀察的干支時窗（以目標支為主，含相鄰月份）
    windows: buildYingQiWindows(target, monthBranch, dayBranch)
  };
}

/**
 * 產生應期觀察時窗
 * @param {string} targetBranch
 * @param {string} monthBranch
 * @param {string} dayBranch
 * @returns {object[]}
 */
function buildYingQiWindows(targetBranch, monthBranch, dayBranch) {
  const t = normBranch(targetBranch);
  if (!t) return [];

  const ti = branchIndex(t);
  const windows = [];

  // 用神值日：未來 12 日中的該日（以目前日辰往後推算）
  const di = branchIndex(dayBranch);
  if (di >= 0) {
    for (let step = 1; step <= 12; step += 1) {
      const idx = (di + step) % 12;
      if (idx === ti) {
        windows.push({ type: '值日', branch: branchAt(idx), daysLater: step, note: `約 ${step} 日後${branchAt(idx)}日，用神值日之應期` });
        break;
      }
    }
  }

  // 用神值月：下一個含目標支的月份（三合局相鄰月亦列入）
  const mi = branchIndex(monthBranch);
  if (mi >= 0) {
    for (let step = 1; step <= 12; step += 1) {
      const idx = (mi + step) % 12;
      if (idx === ti) {
        windows.push({ type: '值月', branch: branchAt(idx), monthsLater: step, note: `約 ${step} 個月後${branchAt(idx)}月，用神值月之應期` });
        break;
      }
    }
  }

  // 沖用神之日：沖動可解鬱結
  const clash = BRANCH_CLASH[t];
  if (clash) {
    windows.push({ type: '沖日', branch: clash, note: `${clash}日沖用神${t}，逢沖可解鬱、事情易有明確進展` });
  }

  // 合用神之日：逢合易成
  const comb = BRANCH_COMBINE[t];
  if (comb) {
    windows.push({ type: '合日', branch: comb, note: `${comb}日合用神${t}，逢合事易成、人事牽絆明顯` });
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
    useGod = null, shiPosition = null, dayBranch = null, monthBranch = null,
    dayStem = null, yearBranch = null, kongBranches = []
  } = ctx;

  const branches = (Array.isArray(yaoList) ? yaoList : []).map(l => l.branch).filter(Boolean);

  const sixClashCombine = analyzeSixClashCombine({ hexagram, changedHexagram });
  const tripleHarmony = analyzeTripleHarmony(branches, { monthBranch, dayBranch });
  const punishment = analyzePunishment(branches);
  const fanyin = analyzeFanyin({ hexagram, changedHexagram, lines, changedLines });
  const voidInfo = analyzeVoid({ kongBranches, dayBranch, monthBranch, useGod });
  const tomb = analyzeTomb({ yaoList, dayBranch, monthBranch, useGod });
  const yingQi = estimateYingQi({ yaoList, useGod, monthBranch, dayBranch, changedHexagram });
  const twelveStages = analyzeTwelveStages({ yaoList, useGod, dayBranch, monthBranch, shiPosition });
  const shenSha = computeShenSha({ dayStem, dayBranch, monthBranch, yearBranch });
  const shenShaLines = analyzeShenShaOnLines({ shenSha, yaoList, useGod });
  const guaShen = computeGuaShen({ monthBranch, shiPosition });
  const classics = buildClassicTexts({ hexagram, movingLines: ctx.movingLines, shiPosition, useGod });

  // ===== 格局徽章（用於 UI 徽章列）=====
  const patterns = [];
  if (sixClashCombine.hasPattern) patterns.push(sixClashCombine.pattern);
  if (tripleHarmony) patterns.push(tripleHarmony.kind);
  if (punishment) patterns.push(punishment.type);
  if (fanyin.kind) patterns.push(fanyin.kind);
  if (voidInfo.hasVoid) patterns.push(voidInfo.type);  if (tomb.hasTomb) patterns.push(...tomb.types);
  if (yingQi.pattern) patterns.push(yingQi.pattern);

  return {
    sixClashCombine,
    tripleHarmony,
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
