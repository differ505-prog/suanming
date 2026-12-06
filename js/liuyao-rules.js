/**
 * v5.0 六爻斷卦法則引擎
 *
 * 職責範圍：
 * - B1 變爻六親：一律以「本卦宮五行」計算（禁用變卦宮五行）
 * - B2 旺衰：以「月建地支 ＋ 日辰地支」判旺相休囚死（禁用日干五行）
 * - B3 六沖／六合：完整 6 組沖、6 組合，區分月破／日破／暗動／月合／日合
 * - LY2 飛伏神：由本宮首卦（八純卦）取伏神，判飛伏生剋與出伏狀態
 * - LY2 四神角色：用神／原神／忌神／仇神／閒神
 * - LY3 變爻五大作用：回頭生／剋／合／沖、化進／退／空／破／墓／絕
 * - LY3 五層結構化因果流 interactions
 */

import {
  EARTH_BRANCHES,
  GENERATES,
  OVERCOMES,
  BRANCH_ELEMENT,
  STEM_ELEMENT,
  BRANCH_CLASH,
  BRANCH_COMBINE,
  BRANCH_TRIPLE,
  BRANCH_PROGRESS,
  BRANCH_REGRESS,
  ELEMENT_TOMB,
  ELEMENT_EXTINCT,
  getSixRelative,
  getNaJiaLines,
  getPalaceBaseHexagram
} from './liuyao-core.js';

// ===== 五行生剋判定 =====

/**
 * 兩五行的生剋關係
 * @param {string} from 五行
 * @param {string} to 五行
 * @returns {'生'|'剋'|'比和'|'null'}
 */
export function relationOf(from, to) {
  if (!from || !to) return 'null';
  if (from === to) return '比和';
  if (GENERATES[from] === to) return '生';
  if (OVERCOMES[from] === to) return '剋';
  return 'null';
}

/**
 * 依月建地支＋日辰地支判斷爻的旺相休囚死
 *
 * v5.0 B2 根因修復：原實作誤用「日干五行」判旺衰。
 * 正統判法為：
 *  - 月令（monthBranch）為主要權力：爻五行與月建同氣 → 旺；月建生爻 → 相
 *  - 日辰（dayBranch）為次要權力：日辰生爻 → 扶；爻生日辰 → 洩；日辰剋爻 → 剋
 *  - 月建剋爻 → 休；爻剋月建 → 囚；月建生日辰而爻為月建所生 → 死
 *
 * @param {string} monthBranch 月建地支
 * @param {string} dayBranch 日辰地支
 * @param {object} line 爻（需含 element）
 * @returns {{level: string, score: number, desc: string}}
 */
export function judgeStrength(monthBranch, dayBranch, line) {
  if (!line || !line.element) return { level: '平', score: 0, desc: '' };

  const lineEl = line.element;
  const monthEl = BRANCH_ELEMENT[monthBranch];
  const dayEl = BRANCH_ELEMENT[dayBranch];

  if (!monthEl || !dayEl) return { level: '平', score: 0, desc: '' };

  let score = 0;
  const notes = [];

  // ===== 月令（主要權力）=====
  if (lineEl === monthEl) {
    score += 3;
    notes.push('臨月建');
  } else if (GENERATES[monthEl] === lineEl) {
    score += 2;
    notes.push('得月令之生');
  } else if (OVERCOMES[monthEl] === lineEl) {
    score -= 2;
    notes.push('月令剋之');
  } else if (OVERCOMES[lineEl] === monthEl) {
    score -= 2;
    notes.push('月令為爻所剋');
  } else if (GENERATES[lineEl] === monthEl) {
    score -= 1;
    notes.push('爻生月令');
  }

  // ===== 日辰（次要權力）=====
  if (lineEl === dayEl) {
    score += 1;
    notes.push('與日辰同氣');
  } else if (GENERATES[dayEl] === lineEl) {
    score += 1;
    notes.push('受日辰生扶');
  } else if (OVERCOMES[dayEl] === lineEl) {
    score -= 1;
    notes.push('遭日辰剋');
  } else if (GENERATES[lineEl] === dayEl) {
    score -= 1;
    notes.push('洩於日辰');
  }

  let level;
  if (score >= 3) level = '旺';
  else if (score >= 1) level = '相';
  else if (score >= -1) level = '平';
  else level = '衰';

  return { level, score, desc: notes.length ? notes.join('、') : '無明顯生剋' };
}

/**
 * v5.0 B3：判斷某爻的完整狀態徽章
 *
 * 規則：
 *  - 旬空 → 「空」
 *  - 靜爻逢月沖 → 「月破」
 *  - 旺相靜爻逢日沖 → 「暗動」（暗中有動，日沖起之）
 *  - 休囚靜爻逢日沖 → 「日破」
 *  - 動爻逢日沖 → 「日沖」
 *  - 逢月合 → 「月合」
 *  - 逢日合 → 「日合」
 *
 * @param {object} line 爻
 * @param {object} ctx
 * @param {string[]} ctx.kongBranches 旬空地支
 * @param {string} ctx.monthBranch 月建地支
 * @param {string} ctx.dayBranch 日辰地支
 * @returns {{states: string[], flags: object}}
 */
export function getLineStates(line, ctx) {
  const { kongBranches = [], monthBranch, dayBranch } = ctx;
  const states = [];
  const flags = {
    kong: false, monthBreak: false, dayBreak: false,
    darkMove: false, dayClash: false, monthCombine: false, dayCombine: false
  };

  if (!line || !line.branch) return { states, flags };

  const branch = line.branch;

  // 旬空
  if (kongBranches.includes(branch)) {
    states.push('空');
    flags.kong = true;
  }

  // 月沖 → 月破（僅靜爻；動爻逢月沖為「月破」亦成立，動爻稱「月破動爻」）
  if (monthBranch && BRANCH_CLASH[branch] === monthBranch) {
    states.push('月破');
    flags.monthBreak = true;
  }

  // 日沖
  if (dayBranch && BRANCH_CLASH[branch] === dayBranch) {
    if (line.moving) {
      states.push('日沖');
      flags.dayClash = true;
    } else {
      // 靜爻逢日沖：旺相者暗動，休囚者日破
      const strength = line.strength || { level: '平' };
      const isStrong = strength.level === '旺' || strength.level === '相';
      if (isStrong) {
        states.push('暗動');
        flags.darkMove = true;
      } else {
        states.push('日破');
        flags.dayBreak = true;
      }
    }
  }

  // 月合
  if (monthBranch && BRANCH_COMBINE[branch] === monthBranch) {
    states.push('月合');
    flags.monthCombine = true;
  }

  // 日合
  if (dayBranch && BRANCH_COMBINE[branch] === dayBranch) {
    states.push('日合');
    flags.dayCombine = true;
  }

  return { states, flags };
}

/**
 * v5.0 B1：計算動爻的變爻（變出之爻）
 *
 * 紅線：變爻六親一律以「本卦宮五行（hexagram.element）」計算，
 * 絕不可用變卦宮五行（changed.element），否則異宮變卦六親全錯。
 *
 * @param {object} ctx
 * @param {object} ctx.hexagram 本卦（含 element）
 * @param {object} ctx.changedHexagram 變卦（含 name / element）
 * @param {Array<object>} ctx.yaoList 本卦六爻
 * @param {Array<number>} ctx.movingLines 動爻位置
 * @returns {{changedLines: Array<object>, byPosition: Map<number, object>}}
 */
export function computeChangedLines(ctx) {
  const { hexagram, changedHexagram, yaoList = [], movingLines = [] } = ctx;
  if (!hexagram || !changedHexagram) return { changedLines: [], byPosition: new Map() };

  // 以「本卦宮五行」計算六親 —— B1 核心修正
  const najia = getNaJiaLines(changedHexagram.name, hexagram.element);

  const byPosition = new Map();
  const changedLines = [];

  for (const ml of movingLines) {
    const idx = ml - 1;
    if (idx < 0 || idx >= najia.length) continue;

    const na = najia[idx];
    const original = yaoList[idx];

    const changedLine = {
      position: ml,
      stem: na.stem,
      branch: na.branch,
      element: na.element,
      // B1：六親以本卦宮五行計算
      relative: getSixRelative(hexagram.element, na.branch),
      yang: original ? !original.yang : !na.yang
    };

    byPosition.set(ml, changedLine);
    changedLines.push(changedLine);
  }

  return { changedLines, byPosition };
}

// ===== 飛伏神 =====

/**
 * v5.0 LY2：飛伏神引擎
 *
 * 當本卦六親缺位（未上卦）時，從本卦所屬八宮之「本宮首卦（八純卦）」
 * 對應爻位提取伏神，掛載於該爻（飛神）的 hiddenLine 欄位。
 *
 * @param {object} ctx
 * @param {object} ctx.hexagram 本卦
 * @param {Array<object>} ctx.yaoList 本卦六爻
 * @returns {Array<object>} 帶 hiddenLine 的爻陣列
 */
export function applyHiddenLines(ctx) {
  const {
    hexagram,
    yaoList = [],
    monthBranch = null,
    dayBranch = null,
    kongBranches = []
  } = ctx;
  if (!hexagram) return yaoList;

  const base = getPalaceBaseHexagram(hexagram.name);
  if (!base) return yaoList;

  const baseLines = getNaJiaLines(base.name, base.element);
  // 正統規則：僅本卦「缺位（未上卦）」的六親才需掛載伏神，已上卦者不掛
  const presentRelatives = new Set(yaoList.map(l => l.relative));

  return yaoList.map((line, i) => {
    const hiddenBase = baseLines[i];
    if (!hiddenBase) return { ...line, hiddenLine: null };

    // 伏神之六親同樣以本卦宮五行計算
    const hiddenRelative = getSixRelative(hexagram.element, hiddenBase.branch);
    if (presentRelatives.has(hiddenRelative)) {
      return { ...line, hiddenLine: null };
    }

    const flyRel = relationOf(line.element, hiddenBase.element);
    const hiddenRel = relationOf(hiddenBase.element, line.element);
    const hiddenStrength = (monthBranch && dayBranch)
      ? judgeStrength(monthBranch, dayBranch, hiddenBase)
      : { level: '平', score: 0, desc: '' };

    const hiddenKong = Array.isArray(kongBranches) && kongBranches.includes(hiddenBase.branch);
    const hiddenStrong =
      !hiddenKong && (
        hiddenStrength.level === '旺' ||
        hiddenStrength.level === '相' ||
        (dayBranch && dayBranch === hiddenBase.branch) ||
        (monthBranch && monthBranch === hiddenBase.branch) ||
        (dayBranch && BRANCH_CLASH[line.branch] === dayBranch) ||
        line._hiddenSupported === true
      );

    const flyWeak =
      (line.states || []).some(s => s === '空' || s === '月破' || s === '日破') ||
      line.strength?.level === '衰';

    let canEmerge = false;
    let emergeReason = '';
    if (flyRel === '剋') {
      if (hiddenStrong || flyWeak) {
        canEmerge = true;
        emergeReason = '飛神雖剋伏神，但伏神得助或飛神休囚受制，仍可出伏';
      } else {
        canEmerge = false;
        emergeReason = '飛神剋伏神且伏神休囚無助，暫難出伏';
      }
    } else if (flyRel === '生' || (hiddenRel === '剋' && hiddenStrength.level !== '衰') || hiddenStrong || flyWeak) {
      canEmerge = true;
      emergeReason = flyRel === '生'
        ? '飛神生伏神（長生相生），易於出伏'
        : (hiddenRel === '剋'
          ? '伏神剋飛神（伏去剋飛），可得出伏'
          : '伏神得日月生扶或飛神休囚，可出伏');
    } else {
      canEmerge = false;
      emergeReason = '伏神平和伏藏，待日月生扶或沖飛神之時出伏';
    }

    const hiddenLine = {
      stem: hiddenBase.stem,
      branch: hiddenBase.branch,
      element: hiddenBase.element,
      relative: hiddenRelative,
      position: line.position,
      strength: hiddenStrength,
      // 飛伏生剋關係
      flyRelation: flyRel,
      hiddenRelation: hiddenRel,
      // 出伏狀態
      canEmerge,
      emergeReason
    };

    return { ...line, hiddenLine };
  });
}

/**
 * v5.0 LY2：四神角色標記
 *
 * 依最終選定用神的五行，為全盤 6 爻標記 role：
 *  - 用神：與用神同六親
 *  - 原神：生用神者
 *  - 忌神：剋用神者
 *  - 仇神：剋原神者
 *  - 閒神：其餘
 *
 * @param {Array<object>} yaoList
 * @param {object|null} useGod
 * @returns {Array<object>}
 */
export function assignRoles(yaoList, useGod) {
  if (!Array.isArray(yaoList)) return [];

  if (!useGod || !useGod.element) {
    return yaoList.map(l => ({ ...l, role: '閒神' }));
  }

  const useEl = useGod.element;
  const originEl = Object.keys(GENERATES).find(el => GENERATES[el] === useEl) || null; // 生用神者
  const tabooEl = Object.keys(OVERCOMES).find(el => OVERCOMES[el] === useEl) || null;  // 剋用神者
  const enemyEl = originEl ? (Object.keys(OVERCOMES).find(el => OVERCOMES[el] === originEl) || null) : null; // 剋原神者

  return yaoList.map(l => {
    let role = '閒神';
    if (l.element === useEl) role = '用神';
    else if (originEl && l.element === originEl) role = '原神';
    else if (tabooEl && l.element === tabooEl) role = '忌神';
    else if (enemyEl && l.element === enemyEl) role = '仇神';
    return { ...l, role };
  });
}

// ===== 用神多現篩選 =====

/**
 * v5.0 LY2：用神多現篩選
 *
 * 順序：動爻 > 臨世應 > 旬空/月破/暗動（負面狀態靠後）> 旺相
 * 若本卦無用神，則自動取對應伏神作為用神（useGod.isHidden = true）
 *
 * @param {Array<object>} yaoList
 * @param {string} relative 六親名稱
 * @param {object} ctx
 * @param {string[]} ctx.kongBranches
 * @param {string} ctx.monthBranch
 * @param {string} ctx.dayBranch
 * @returns {{useGod: object|null, candidates: Array<object>}}
 */
export function selectUseGod(yaoList, relative, ctx = {}) {
  if (!Array.isArray(yaoList) || !relative || relative === '世爻') {
    return { useGod: null, candidates: [] };
  }

  const candidates = yaoList.filter(l => l.relative === relative);
  if (candidates.length === 0) return { useGod: null, candidates: [] };

  const scoreCandidate = (l) => {
    let score = 0;
    if (l.moving) score += 100;
    if (l.isShi || l.isYing) score += 50;
    // 負面狀態扣分（旬空／月破／日破）
    const states = l.states || [];
    if (states.includes('空')) score -= 20;
    if (states.includes('月破')) score -= 18;
    if (states.includes('日破')) score -= 15;
    // 旺相加分
    if (l.strength?.level === '旺') score += 10;
    else if (l.strength?.level === '相') score += 6;
    else if (l.strength?.level === '衰') score -= 4;
    return score;
  };

  const sorted = [...candidates].sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
  return { useGod: sorted[0], candidates: sorted };
}

/**
 * v5.0 LY2：本卦無用神時自動取伏神作為用神
 * @param {Array<object>} yaoList
 * @param {string} relative
 * @returns {object|null}
 */
export function fallbackToHiddenUseGod(yaoList, relative) {
  if (!Array.isArray(yaoList) || !relative) return null;

  const withHidden = yaoList.filter(l => l.hiddenLine && l.hiddenLine.relative === relative);
  if (withHidden.length === 0) return null;

  // 伏神多現：優先取可出伏者，其次飛神不剋者
  const sorted = [...withHidden].sort((a, b) => {
    const aEmerge = a.hiddenLine.canEmerge ? 1 : 0;
    const bEmerge = b.hiddenLine.canEmerge ? 1 : 0;
    if (aEmerge !== bEmerge) return bEmerge - aEmerge;
    const aWeak = a.hiddenLine.flyRelation === '剋' ? 1 : 0;
    const bWeak = b.hiddenLine.flyRelation === '剋' ? 1 : 0;
    if (aWeak !== bWeak) return aWeak - bWeak;
    return a.position - b.position;
  });

  const host = sorted[0];
  const h = host.hiddenLine;
  return {
    position: host.position,
    stem: h.stem,
    branch: h.branch,
    element: h.element,
    relative: h.relative,
    beast: host.beast,
    moving: false,
    isShi: host.isShi,
    isYing: host.isYing,
    states: [],
    isHidden: true,
    hiddenHost: host.position,
    hiddenRelation: h.flyRelation,
    canEmerge: h.canEmerge,
    emergeReason: h.emergeReason
  };
}

// ===== 變爻五大作用 =====

/**
 * v5.0 LY3：計算動爻與變爻之間的作用關係
 *
 * @param {object} ctx
 * @param {object} ctx.original 動爻（本卦）
 * @param {object} ctx.changed 變爻
 * @param {string[]} ctx.kongBranches 旬空
 * @param {string} ctx.monthBranch 月建
 * @param {string} ctx.dayBranch 日辰
 * @returns {Array<object>} changeRelations
 */
export function computeChangeRelations(ctx) {
  const { original, changed, kongBranches = [], monthBranch, dayBranch } = ctx;
  if (!original || !changed) return [];

  const relations = [];
  const fromEl = original.element;
  const toEl = changed.element;

  // ===== 回頭生 / 回頭剋（變爻生動爻 / 變爻剋動爻）=====
  if (GENERATES[toEl] === fromEl) {
    relations.push({
      type: '回頭生',
      effect: 'positive',
      plainText: `變出的${changed.branch}爻（${toEl}）生回動爻${original.branch}爻（${fromEl}），力量回補，事情有轉機與後援。`
    });
  } else if (OVERCOMES[toEl] === fromEl) {
    relations.push({
      type: '回頭剋',
      effect: 'negative',
      plainText: `變出的${changed.branch}爻（${toEl}）反剋動爻${original.branch}爻（${fromEl}），力量被反噬受阻，宜防變數。`
    });
  }

  // ===== 回頭合 =====
  if (BRANCH_COMBINE[original.branch] === changed.branch) {
    relations.push({
      type: '回頭合',
      effect: 'positive',
      plainText: `動爻${original.branch}爻與變出的${changed.branch}爻相合，變化被拉住，走向收斂。`
    });
  }

  // ===== 回頭沖 =====
  if (BRANCH_CLASH[original.branch] === changed.branch) {
    relations.push({
      type: '回頭沖',
      effect: 'negative',
      plainText: `動爻${original.branch}爻被變出的${changed.branch}爻沖散，變化劇烈、原有格局被打破。`
    });
  }

  // ===== 化進神 / 化退神 =====
  if (BRANCH_PROGRESS[original.branch] === changed.branch) {
    relations.push({
      type: '化進神',
      effect: 'positive',
      plainText: `${original.branch}化${changed.branch}屬化進神，力量逐漸增強，後勢看漲。`
    });
  }
  if (BRANCH_REGRESS[original.branch] === changed.branch) {
    relations.push({
      type: '化退神',
      effect: 'negative',
      plainText: `${original.branch}化${changed.branch}屬化退神，力量逐步消退，後勢轉弱。`
    });
  }

  // ===== 化空 =====
  if (kongBranches.includes(changed.branch)) {
    relations.push({
      type: '化空',
      effect: 'negative',
      plainText: `變出的${changed.branch}爻落旬空，變化落空、難以落實。`
    });
  }

  // ===== 化破 =====
  if (monthBranch && BRANCH_CLASH[changed.branch] === monthBranch) {
    relations.push({
      type: '化破',
      effect: 'negative',
      plainText: `變出的${changed.branch}爻逢月建沖而破，變化被環境阻力壓碎。`
    });
  }

  // ===== 化墓 =====
  // 「化墓」指動爻本身之五行入墓（如木化未、土化戌、水化辰、火化戌、金化丑），
  // 故以「動爻五行」查墓位，而非變爻五行。
  if (ELEMENT_TOMB[fromEl] === changed.branch) {
    relations.push({
      type: '化墓',
      effect: 'negative',
      plainText: `變出的${changed.branch}爻為${fromEl}之墓，變化被收束、能量潛伏難發。`
    });
  }

  // ===== 化絕 =====
  if (ELEMENT_EXTINCT[fromEl] === changed.branch) {
    relations.push({
      type: '化絕',
      effect: 'negative',
      plainText: `變出的${changed.branch}爻為${fromEl}之絕地，變化走到盡頭、力量用盡。`
    });
  }

  return relations;
}

// ===== 五層結構化因果流 =====

/**
 * v5.0 LY3：建立五層結構化因果流
 *
 * layers：日辰、暗動、動爻、變爻、伏神
 * 每筆含 { step, fromLabel, toLabel, relation, effect, plainText }
 *
 * @param {object} ctx
 * @returns {Array<object>}
 */
export function buildInteractions(ctx) {
  const {
    yaoList = [],
    changedByPosition = new Map(),
    dayGanZhi = '',
    dayBranch,
    monthBranch,
    useGod,
    shiYao
  } = ctx;

  const interactions = [];
  const stepOrder = ['日辰', '暗動', '動爻', '變爻', '伏神'];
  let stepIndex = 0;

  const push = (layer, fromLabel, toLabel, relation, effect, plainText) => {
    const step = stepOrder.indexOf(layer) >= 0 ? stepOrder.indexOf(layer) + 1 : stepIndex;
    interactions.push({
      step,
      layer,
      fromLabel,
      toLabel,
      relation,
      effect,
      plainText
    });
  };

  const targets = [];
  if (shiYao) targets.push({ line: shiYao, label: '世爻' });
  if (useGod) targets.push({ line: useGod, label: '用神' });

  // ===== 日辰層 =====
  if (dayBranch) {
    for (const t of targets) {
      if (!t.line) continue;
      const rel = relationOf(BRANCH_ELEMENT[dayBranch], t.line.element);
      if (rel === 'null') continue;
      const effect = rel === '生' ? 'positive' : (rel === '剋' ? 'negative' : 'neutral');
      const plain = rel === '生'
        ? `日辰${dayGanZhi || dayBranch}生扶${t.label}，外部環境對你有利、有助力。`
        : (rel === '剋'
          ? `日辰${dayGanZhi || dayBranch}剋${t.label}，當下環境對你形成壓力。`
          : `日辰${dayGanZhi || dayBranch}與${t.label}同氣，力量相當、沒有額外助力或阻力。`);
      push('日辰', `日辰 ${dayGanZhi || dayBranch}`, `${t.label} ${t.line.stem}${t.line.branch}`, rel, effect, plain);
    }
  }

  // ===== 暗動層 =====
  const darkMoves = yaoList.filter(l => (l.states || []).includes('暗動'));
  for (const dm of darkMoves) {
    for (const t of targets) {
      if (!t.line || t.line.position === dm.position) continue;
      const rel = relationOf(dm.element, t.line.element);
      if (rel === 'null') continue;
      const effect = rel === '生' ? 'positive' : (rel === '剋' ? 'negative' : 'neutral');
      push('暗動', `暗動 ${dm.stem}${dm.branch}`, `${t.label} ${t.line.stem}${t.line.branch}`, rel, effect,
        `${dm.stem}${dm.branch}爻雖靜但暗中有動，${rel === '生' ? '暗中幫助' : (rel === '剋' ? '暗中消耗' : '暗中牽動')}${t.label}。`);
    }
  }

  // ===== 動爻層 =====
  const moving = yaoList.filter(l => l.moving);
  for (const mv of moving) {
    for (const t of targets) {
      if (!t.line || t.line.position === mv.position) continue;
      const rel = relationOf(mv.element, t.line.element);
      if (rel === 'null') continue;
      const effect = rel === '生' ? 'positive' : (rel === '剋' ? 'negative' : 'neutral');
      push('動爻', `動爻 ${mv.stem}${mv.branch}`, `${t.label} ${t.line.stem}${t.line.branch}`, rel, effect,
        `第${mv.position}爻${mv.stem}${mv.branch}發動，${rel === '生' ? '主動輸送資源給' : (rel === '剋' ? '主動衝撞' : '主動牽動')}${t.label}。`);
    }
  }

  // ===== 變爻層 =====
  for (const mv of moving) {
    const cl = changedByPosition.get(mv.position);
    if (!cl) continue;
    for (const t of targets) {
      if (!t.line) continue;
      const rel = relationOf(cl.element, t.line.element);
      if (rel === 'null') continue;
      const effect = rel === '生' ? 'positive' : (rel === '剋' ? 'negative' : 'neutral');
      push('變爻', `變爻 ${cl.stem}${cl.branch}`, `${t.label} ${t.line.stem}${t.line.branch}`, rel, effect,
        `第${mv.position}爻變為${cl.stem}${cl.branch}之後，${rel === '生' ? '後續力量會補上' : (rel === '剋' ? '後續力量會削弱' : '後續力量與之持平')}${t.label}。`);
    }
  }

  // ===== 伏神層 =====
  const hiddenHosts = yaoList.filter(l => l.hiddenLine);
  for (const hh of hiddenHosts) {
    const h = hh.hiddenLine;
    for (const t of targets) {
      if (!t.line) continue;
      const rel = relationOf(h.element, t.line.element);
      if (rel === 'null') continue;
      const effect = rel === '生' ? 'positive' : (rel === '剋' ? 'negative' : 'neutral');
      push('伏神', `伏神 ${h.stem}${h.branch}`, `${t.label} ${t.line.stem}${t.line.branch}`, rel, effect,
        `第${hh.position}爻下的伏神${h.stem}${h.branch}（${h.relative}）${rel === '生' ? '暗中生助' : (rel === '剋' ? '暗中消耗' : '暗中牽制')}${t.label}。`);
    }
  }

  interactions.sort((a, b) => a.step - b.step);
  return interactions;
}

/**
 * 從 interactions 中挑出最關鍵的 1–3 條因果（供白話摘要使用）
 * @param {Array<object>} interactions
 * @param {number} [limit=3]
 * @returns {Array<object>}
 */
export function pickKeyInteractions(interactions, limit = 3) {
  if (!Array.isArray(interactions) || interactions.length === 0) return [];

  const weight = (i) => {
    let w = 0;
    if (i.effect === 'positive') w += 3;
    else if (i.effect === 'negative') w += 2;
    else w += 1;
    // 涉及用神的因果優先
    if (i.toLabel?.startsWith('用神')) w += 2;
    // 步驟越後面越具決定性
    w += i.step * 0.1;
    return w;
  };

  return [...interactions].sort((a, b) => weight(b) - weight(a)).slice(0, limit);
}

/**
 * 三合局判定輔助
 * @param {string[]} branches 全卦地支
 * @returns {Array<object>}
 */
export function detectTripleHarmony(branches) {
  const set = new Set(branches);
  const result = [];
  for (const t of BRANCH_TRIPLE) {
    const present = t.branches.filter(b => set.has(b));
    if (present.length === 3) {
      result.push({ ...t, type: '真三合', completeness: 'full' });
    } else if (present.length === 2) {
      result.push({ ...t, type: '半合', completeness: 'partial', missing: t.branches.filter(b => !set.has(b)) });
    }
  }
  return result;
}
