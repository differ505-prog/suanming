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
  BRANCH_HARM,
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
    notes.push(!line.branch || line.branch === monthBranch ? '臨月建' : '與月建同氣');
  } else if (GENERATES[monthEl] === lineEl) {
    score += 2;
    notes.push('得月令之生');
  } else if (OVERCOMES[monthEl] === lineEl) {
    score -= 2;
    notes.push('月令剋之');
  } else if (OVERCOMES[lineEl] === monthEl) {
    // 爻剋月為囚（受牽制而非遭月令直剋），權重取 -1，避免對非旺相五行過度偏空
    score -= 1;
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

    // 飛神受制需程式實算：不只自身空破衰，還要計入「月令剋飛神」與「動爻剋飛神」
    // 飛神受制需程式實算，且理由文字必須動態反映實際關係（生剋／六沖／六合／六害），禁止寫死字串。
    const monthEl = BRANCH_ELEMENT[monthBranch];
    const flyMonthClash = Boolean(monthBranch && BRANCH_CLASH[line.branch] === monthBranch);
    const flyMonthOvercome = Boolean(monthBranch && OVERCOMES[monthEl] === line.element);
    const flyOverMonth = Boolean(monthBranch && OVERCOMES[line.element] === monthEl); // 爻剋月為囚
    const flyMonthHarm = Boolean(monthBranch && BRANCH_HARM[line.branch] === monthBranch);
    const flyMonthCombine = Boolean(monthBranch && BRANCH_COMBINE[line.branch] === monthBranch);
    const flyMonthSuppressed = flyMonthClash || flyMonthOvercome || flyOverMonth;
    const flyMovingOvercome = yaoList.some(m =>
      m.moving && m.position !== line.position && OVERCOMES[m.element] === line.element
    );
    const isHighStrength = line.strength?.level === '旺' || line.strength?.level === '相';
    const flyIntrinsicWeak = !isHighStrength && (
      (line.states || []).some(s => s === '空' || s === '月破' || s === '日破') ||
      line.strength?.level === '衰' ||
      flyMonthSuppressed
    );
    const flySuppressed = flyMonthSuppressed || flyMovingOvercome || (line.states || []).some(s => s === '空' || s === '月破' || s === '日破');
    const flyWeak = flyIntrinsicWeak || flySuppressed;

    const flySuppressNote = [
      (line.states || []).includes('空') && '飛神落旬空',
      flyMonthClash && `月令${monthBranch}沖飛神`,
      flyMonthOvercome && `月令${monthBranch}剋飛神`,
      flyOverMonth && `飛神${line.element}剋月令${monthEl}（爻剋月為囚）`,
      flyMonthHarm && `月令${monthBranch}與飛神${line.branch}相害`,
      flyMonthCombine && `月令${monthBranch}與飛神${line.branch}相合（合絆）`,
      flyMovingOvercome && '飛神受動爻剋'
    ].filter(Boolean).join('、');

    // 飛神狀態措辭嚴格區分「自身休囚」與「當令旺相但受動爻／旬空牽制」，絕不可在「相／旺」爻上印「休囚」
    const flyStrengthTag = isHighStrength
      ? `飛神${line.branch}（${line.element}）雖${line.strength.level}但受牽制`
      : (flyIntrinsicWeak
        ? `飛神${line.branch}（${line.element}）休囚受制`
        : `飛神${line.branch}（${line.element}）雖${line.strength?.level || '平'}但受牽制`);
    // 伏神自身狀態（月破／日合／旬空），同步輸出供仲裁表／五層因果流／應期表引用
    const hiddenStates = [];
    if (hiddenKong) hiddenStates.push('空');
    if (monthBranch && BRANCH_CLASH[hiddenBase.branch] === monthBranch) hiddenStates.push('月破');
    if (dayBranch && BRANCH_COMBINE[hiddenBase.branch] === dayBranch) hiddenStates.push('日合');
    if (dayBranch && BRANCH_CLASH[hiddenBase.branch] === dayBranch) hiddenStates.push('日沖');
    const hiddenStateNote = hiddenStates.length ? `（伏神自身：${hiddenStates.join('・')}）` : '';
    const flyCombinesHidden = Boolean(line.branch && hiddenBase.branch && BRANCH_COMBINE[line.branch] === hiddenBase.branch);

    let canEmerge = false;
    let emergeReason = '';
    if (flyRel === '剋') {
      if (hiddenStrong || flyWeak) {
        canEmerge = true;
        emergeReason = `飛神雖剋伏神，但${[hiddenStrong ? `伏神${hiddenBase.branch}得日月旺相` : '', flyWeak ? `${flyStrengthTag}${flySuppressNote ? `（${flySuppressNote}）` : ''}` : ''].filter(Boolean).join('、')}，仍可出伏`;
      } else {
        canEmerge = false;
        emergeReason = '飛神剋伏神且伏神休囚無助，暫難出伏';
      }
    } else if (flyRel === '生' || (hiddenRel === '剋' && hiddenStrength.level !== '衰') || hiddenStrong || flyWeak) {
      canEmerge = true;
      emergeReason = flyRel === '生'
        ? `飛神生伏神（${line.element}生${hiddenBase.element}${flyCombinesHidden ? `兼${line.branch}${hiddenBase.branch}六合相生` : ''}），易於出伏`
        : (hiddenRel === '剋'
          ? '伏神剋飛神（伏去剋飛），可得出伏'
          : `${hiddenStrong ? '伏神得日月生扶' : flyStrengthTag}${flySuppressNote ? `（${flySuppressNote}）` : ''}，可出伏`);
    } else {
      canEmerge = false;
      emergeReason = '伏神平和伏藏，待日月生扶或沖飛神之時出伏';
    }

    // 出伏閘門：日辰與動爻剋制伏神時，出伏判定必須同步檢核（不可只看飛神關係）
    const hiddenDayOvercome = Boolean(dayBranch && OVERCOMES[BRANCH_ELEMENT[dayBranch]] === hiddenBase.element);
    const hiddenMovingOvercome = yaoList
      .filter(m => m.moving && m.position !== line.position && OVERCOMES[m.element] === hiddenBase.element)
      .map(m => `${m.position}爻動${m.branch}`);
    if (canEmerge && (hiddenDayOvercome || hiddenMovingOvercome.length) && hiddenStrength.level === '衰') {
      canEmerge = false;
      emergeReason = `雖${emergeReason.replace(/，?可(得)?出伏$/, '')}，但${[hiddenDayOvercome ? `日辰${dayBranch}${BRANCH_ELEMENT[dayBranch]}剋伏神${hiddenBase.element}` : '', hiddenMovingOvercome.length ? `${hiddenMovingOvercome.join('、')}剋伏神${hiddenBase.element}` : ''].filter(Boolean).join('、')}且伏神衰弱，暫難出伏`;
    } else if (canEmerge && (hiddenDayOvercome || hiddenMovingOvercome.length)) {
      emergeReason = `${emergeReason}（惟${[hiddenDayOvercome ? `日辰${dayBranch}剋伏神` : '', hiddenMovingOvercome.length ? `${hiddenMovingOvercome.join('、')}剋伏神` : ''].filter(Boolean).join('、')}，出伏力道打折）`;
    }

    const hiddenLine = {
      stem: hiddenBase.stem,
      branch: hiddenBase.branch,
      element: hiddenBase.element,
      relative: hiddenRelative,
      position: line.position,
      strength: hiddenStrength,
      states: hiddenStates,
      // 飛伏生剋關係
      flyRelation: flyRel,
      hiddenRelation: hiddenRel,
      // 出伏狀態
      canEmerge,
      emergeReason: `${emergeReason}${hiddenStateNote}`,
      overcomeByMoving: hiddenMovingOvercome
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
    // 語意拆分：用神「持世」指世爻本身即用神（isWorldLine）；伏於世下僅表示飛神 host 為世爻（isHiddenUnderWorld）
    isWorldLine: false,
    isHiddenUnderWorld: Boolean(host.isShi),
    isShi: false,
    isYing: false,
    states: [],
    isHidden: true,
    hiddenHost: host.position,
    hiddenRelation: h.flyRelation,
    hiddenToFlyRelation: h.hiddenRelation,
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
  const { original, changed, kongBranches = [], monthBranch, dayBranch, useGodPolarity = 'beneficial', isUseGodLine = false } = ctx;
  if (!original || !changed) return [];

  const relations = [];
  const fromEl = original.element;
  const toEl = changed.element;

  // ===== 回頭生 / 回頭剋（變爻生動爻 / 變爻剋動爻）=====
  if (GENERATES[toEl] === fromEl) {
    const isRiskGain = useGodPolarity === 'risk' && isUseGodLine;
    relations.push({
      type: '回頭生',
      effect: isRiskGain ? 'negative' : 'positive',
      plainText: isRiskGain
        ? `變出的${changed.branch}爻（${toEl}）生回助長風險之爻${original.branch}（${fromEl}），屬壓力與風險回補升溫，不宜視為轉機與後援。`
        : `變出的${changed.branch}爻（${toEl}）生回動爻${original.branch}爻（${fromEl}），力量回補，事情有轉機與後援。`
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
      plainText: `${original.branch}化${changed.branch}屬化進神，該爻自身力量逐漸增強。`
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

  // ===== 化破（月沖）=====
  if (monthBranch && BRANCH_CLASH[changed.branch] === monthBranch) {
    relations.push({
      type: '化破',
      effect: relations.some(r => r.type === '回頭剋') ? 'neutral' : 'negative',
      plainText: `變出的${changed.branch}爻逢月建沖而破，變化被環境阻力壓碎${relations.some(r => r.type === '回頭剋') ? '；變爻自身受傷，回頭剋之力隨之減弱，不另計為原動爻的第二層折損' : ''}。`
    });
  }

  // ===== 變爻逢日沖（變爻日破／受阻）=====
  if (dayBranch && BRANCH_CLASH[changed.branch] === dayBranch) {
    relations.push({
      type: '變爻日沖',
      effect: 'negative',
      plainText: `變出的${changed.branch}爻遭日辰${dayBranch}相沖，當下進氣受阻、效果打折（不宜無條件看漲）。`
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

  // ===== 伏吟（同支不變，如寅變寅、辰變辰）=====
  if (original.branch === changed.branch) {
    relations.push({
      type: '伏吟',
      effect: 'negative',
      plainText: `${original.branch}化${changed.branch}（同支不變）屬「爻伏吟」，原地反覆、推進遲緩，同一課題易卡住重演。`
    });
  }

  // ===== 動爻生洩（化洩：動爻生變爻）=====
  if (GENERATES[fromEl] === toEl) {
    relations.push({
      type: '化洩',
      effect: 'negative',
      plainText: `動爻${original.branch}（${fromEl}）生變爻${changed.branch}（${toEl}），屬「動爻生洩／化洩」，力量往外消耗付出，宜防出力多、回報被稀釋。`
    });
  }

  // ===== 相害（六害／相穿，如午變丑）=====
  if (BRANCH_HARM[original.branch] === changed.branch) {
    relations.push({
      type: '相害',
      effect: 'negative',
      plainText: `動爻${original.branch}與變爻${changed.branch}相害（六害／相穿），變化中暗藏消耗、阻礙或意見拉扯，表面推進實則彼此折損。`
    });
  }

  // ===== 化空時序註記（回頭剋／沖遇變爻落空，延至出空填實或沖空時兌現）=====
  if (kongBranches.includes(changed.branch) && relations.some(r => r.type === '回頭剋' || r.type === '回頭沖')) {
    const kIdx = relations.findIndex(r => r.type === '化空');
    if (kIdx >= 0) {
      relations[kIdx] = {
        ...relations[kIdx],
        plainText: `${relations[kIdx].plainText}（回頭剋／沖之力待變爻出空填實或沖空時顯現）`
      };
    }
  }

  // ===== 主從裁決（同一動爻並存方向相反的變爻作用時，給出明確取捨，免得下游自行猜）=====
  const has = (t) => relations.some(r => r.type === t);
  const priorityNotes = [];
  if (has('回頭生') && has('化墓')) {
    priorityNotes.push('主從裁決：先取「化墓」為終局（能量收束），「回頭生」僅作起頭回補，不可視為長線轉機');
  }
  if (has('回頭生') && has('化絕')) {
    priorityNotes.push('主從裁決：先取「化絕」為終局（力量用盡），「回頭生」僅為短暫回補，後續力道遞減');
  }
  if (has('回頭剋') && has('回頭生')) {
    priorityNotes.push('主從裁決：起頭取「回頭生」、終局取「回頭剋」（先揚後抑，防中途反噬）');
  }
  if (has('回頭沖') && has('回頭合')) {
    priorityNotes.push('主從裁決：「回頭合」主收斂、「回頭沖」主突發變局，時序上以先合後沖視之');
  }
  if (priorityNotes.length) {
    // 主從裁決落地：若終局取化墓／化絕／回頭剋，回頭生的「轉機與後援」文案必須降級，避免前後矛盾
    if (has('回頭生') && (has('化墓') || has('化絕'))) {
      const ruling = has('化絕') ? '化絕' : '化墓';
      const rIdx = relations.findIndex(r => r.type === '回頭生');
      if (rIdx >= 0) {
        relations[rIdx] = {
          ...relations[rIdx],
          effect: relations[rIdx].effect === 'positive' ? 'neutral' : relations[rIdx].effect,
          plainText: `${relations[rIdx].plainText.replace('，力量回補，事情有轉機與後援。', '，僅屬起頭短暫回補。')}（主從裁決：終局取「${ruling}」，此回頭生不得解讀為轉機與後援）`
        };
      }
    }
    relations.push({
      type: '主從裁決',
      effect: has('化墓') || has('化絕') || has('回頭剋') ? 'negative' : 'neutral',
      plainText: priorityNotes.join('；')
    });
  }

  // 若動爻自身處於月破，附註發動折扣
  if (relations.length > 0 && Array.isArray(original.states) && original.states.includes('月破')) {
    const lastIdx = relations.map(r => r.type).lastIndexOf(relations.filter(r => r.type !== '主從裁決').pop()?.type);
    if (lastIdx >= 0) {
      relations[lastIdx] = {
        ...relations[lastIdx],
        plainText: `${relations[lastIdx].plainText}（註：本爻逢月破，發動之力先受月令壓制）`
      };
    }
  }

  return relations;
}

// ===== 五層結構化因果流 =====

/**
 * 依月建、日辰與旬空狀態，產生動爻作用折扣說明
 * @param {object} line
 * @param {object} ctx
 * @returns {string}
 */
function describeLineModifier(line, ctx = {}) {
  if (!line || !line.branch) return '';
  const { monthBranch, dayBranch, kongBranches = [] } = ctx;
  const states = Array.isArray(line.states) ? line.states : [];
  const notes = [];

  const isMonthBreak = states.includes('月破') || (monthBranch && BRANCH_CLASH[line.branch] === monthBranch);
  const isDayBreak = states.includes('日破');
  const isKong = states.includes('空') || (Array.isArray(kongBranches) && kongBranches.includes(line.branch));
  const isDayCombine = states.includes('日合') || (dayBranch && BRANCH_COMBINE[line.branch] === dayBranch);
  const isDayClash = states.includes('日沖') || (dayBranch && BRANCH_CLASH[line.branch] === dayBranch);
  const isMonthCombine = states.includes('月合') || (monthBranch && BRANCH_COMBINE[line.branch] === monthBranch);

  if (line.isYing) notes.push('應爻發動');
  if (line.isShi) notes.push('世爻發動');
  if (isMonthBreak) notes.push('逢月破');
  if (isDayBreak) notes.push('逢日破');
  if (isKong) notes.push('落旬空');
  if (isMonthCombine) notes.push(`逢月建${monthBranch}相合（合絆，輸出受牽制）`);

  if (dayBranch) {
    const dayEl = BRANCH_ELEMENT[dayBranch];
    const dayRel = relationOf(dayEl, line.element);
    if (isDayCombine && dayRel === '剋') {
      notes.push(`日辰${dayBranch}合中帶剋`);
    } else if (isDayCombine && dayRel === '生') {
      notes.push(`日辰${dayBranch}合中帶生`);
    } else if (isDayCombine) {
      notes.push(`得日辰${dayBranch}相合`);
    } else if (isDayClash && dayRel === '剋') {
      notes.push(`遭日辰${dayBranch}沖剋`);
    } else if (isDayClash) {
      notes.push(`逢日辰${dayBranch}相沖`);
    } else if (dayRel === '生') {
      notes.push(`得日辰${dayBranch}相生`);
    } else if (dayRel === '剋') {
      notes.push(`遭日辰${dayBranch}相剋`);
    } else if (dayRel === '比和') {
      notes.push(`與日辰${dayBranch}同氣`);
    } else if (GENERATES[line.element] === dayEl) {
      notes.push(`洩於日辰${dayBranch}`);
    } else if (OVERCOMES[line.element] === dayEl) {
      notes.push(`耗力於日辰${dayBranch}`);
    }
  }

  if (!notes.length) return '';

  let verdict = '';
  const hasDayHelp = notes.some(n => n.includes('相生') || n.includes('同氣') || n.includes('合中帶生'));
  if (isMonthBreak && hasDayHelp) verdict = '，破而逢生、力道打折';
  else if (isMonthBreak) verdict = '，力道大打折扣';
  else if (isKong) verdict = '，暫時懸空、實質作用延後';
  else if (notes.some(n => n.includes('遭日辰') && n.includes('剋'))) verdict = '，輸出受日辰牽制';

  return `（狀態修正：${notes.join('、')}${verdict}）`;
}

/**
 * 判別日辰對某爻的複合作用（六合／六沖 ＋ 五行生剋）
 * @param {string} dayBranch
 * @param {object} line
 * @returns {{relation: string, effect: string, detail: string}}
 */
function judgeDayRelation(dayBranch, line) {
  const dayEl = BRANCH_ELEMENT[dayBranch];
  const rel = relationOf(dayEl, line.element);
  const isCombine = BRANCH_COMBINE[line.branch] === dayBranch;
  const isClash = BRANCH_CLASH[line.branch] === dayBranch;

  if (isCombine && rel === '剋') {
    return {
      relation: '合中帶剋',
      effect: 'negative',
      detail: `相合（${dayBranch}${line.branch}合）但${dayEl}剋${line.element}，屬「合中帶剋」——表面有牽絆或妥協空間，實則帶有壓力與約束`
    };
  }
  if (isCombine && rel === '生') {
    return {
      relation: '合中帶生',
      effect: 'positive',
      detail: `相合（${dayBranch}${line.branch}合）且${dayEl}生${line.element}，屬「合中帶生」——外部資源願意主動配合與託底`
    };
  }
  if (isCombine) {
    return {
      relation: '日合',
      effect: 'neutral',
      detail: `相合（${dayBranch}${line.branch}合），牽絆明顯、易收斂但進度易受牽制`
    };
  }
  if (isClash && rel === '剋') {
    return {
      relation: '沖剋',
      effect: 'negative',
      detail: `相沖且${dayEl}剋${line.element}（${dayBranch}${line.branch}沖），衝擊與壓力同時到達`
    };
  }
  if (isClash) {
    if ((line.states || []).includes('日破')) {
      return {
        relation: '日破',
        effect: 'negative',
        detail: `相沖（${dayBranch}${line.branch}沖），靜爻非旺相（偏弱）逢沖為「日破」——主耗損散亂（非暗動催動）`
      };
    }
    return {
      relation: '日沖',
      effect: 'neutral',
      detail: `相沖（${dayBranch}${line.branch}沖），主變數與催動`
    };
  }
  if (rel === '生') {
    return { relation: '生', effect: 'positive', detail: `${dayEl}生${line.element}，外部環境提供助力` };
  }
  if (rel === '剋') {
    return { relation: '剋', effect: 'negative', detail: `${dayEl}剋${line.element}，當下環境形成壓力與制約` };
  }
  if (rel === '比和') {
    return { relation: '比和', effect: 'neutral', detail: `五行同屬${line.element}，力量相當、並氣扶助` };
  }
  if (GENERATES[line.element] === dayEl) {
    return { relation: '洩', effect: 'negative', detail: `${line.element}生${dayEl}，此爻能量洩於日辰（偏向消耗付出）` };
  }
  if (OVERCOMES[line.element] === dayEl) {
    return { relation: '耗', effect: 'neutral', detail: `${line.element}剋${dayEl}，此爻需耗力應對日辰` };
  }
  return { relation: '平', effect: 'neutral', detail: `與日辰五行無直接生剋` };
}

/**
 * v5.0 LY3：建立五層結構化因果流（含六沖／六合／生洩與主要角色淨作用結算表）
 *
 * layers：日辰、暗動、動爻、變爻、伏神
 * 每筆含 { step, layer, fromLabel, toLabel, relation, effect, plainText }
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
    kongBranches = [],
    useGod,
    shiYao,
    secondaryRelative = null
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

  // 核心追蹤角色：世爻、主用神、副用神（若存在）、原神（若存在）
  const targets = [];
  const addTarget = (line, label) => {
    if (!line) return;
    if (targets.some(t => t.line && !t.line.isHidden && !line.isHidden && t.line.position === line.position)) return;
    targets.push({ line, label });
  };

  addTarget(shiYao, '世爻');
  addTarget(useGod, '用神');
  if (secondaryRelative) {
    const sec = yaoList.find(l => l.relative === secondaryRelative && l.moving)
      || yaoList.find(l => l.relative === secondaryRelative);
    if (sec) addTarget(sec, `副用神(${secondaryRelative})`);
  }
  // 追蹤全部原神與忌神（確保【五層因果流】與【主要角色淨作用結算表】同源不漏邊）
  for (const org of yaoList.filter(l => l.role === '原神')) {
    addTarget(org, '原神');
  }
  for (const tab of yaoList.filter(l => l.role === '忌神')) {
    addTarget(tab, '忌神');
  }

  const moving = yaoList.filter(l => l.moving);

  // ===== 1. 日辰層（對世爻、用神、副用神、原神、關鍵動爻、應爻與日破爻）=====
  if (dayBranch) {
    for (const t of targets) {
      if (!t.line) continue;
      const dayJudge = judgeDayRelation(dayBranch, t.line);
      const kongNote = (t.line.states || []).includes('空') ? '（且此爻落旬空，狀態尚未完全落實）' : '';
      const mbNote = (t.line.states || []).includes('月破') ? '；本爻同時逢月破，屬月破得日辰介入' : '';
      const hiddenTag = t.line.isHidden ? '（伏神）' : '';
      const tombNote = (dayBranch && ELEMENT_TOMB[t.line.element] === dayBranch) ? `；兼入日墓（${dayBranch}墓）` : '';
      const harmNote = (dayBranch && BRANCH_HARM[t.line.branch] === dayBranch) ? `；兼${dayBranch}${t.line.branch}相害（暗中折損）` : '';
      // 相破為次要訊號：只在日辰五行剋制該爻時加註，避免主判語仍然正向
      const breakNote = (dayBranch && dayJudge.relation === '剋' && [['子','酉'],['卯','午'],['寅','亥'],['辰','丑'],['巳','申'],['未','戌']].some(([a, b]) => (t.line.branch === a && dayBranch === b) || (t.line.branch === b && dayBranch === a)) && !harmNote) ? `；兼${dayBranch}${t.line.branch}相破（力道受損）` : '';
      push(
        '日辰',
        `日辰 ${dayGanZhi || dayBranch}`,
        `${t.label} ${t.line.stem}${t.line.branch}`,
        dayJudge.relation,
        (harmNote || breakNote) ? 'negative' : dayJudge.effect,
        `日辰${dayGanZhi || dayBranch}對第${t.line.position}爻${t.label}${hiddenTag}${t.line.stem}${t.line.branch}${dayJudge.detail}${tombNote}${harmNote}${breakNote}${mbNote}${kongNote}。`
      );
    }

    // 日辰層須覆蓋忌神、仇神、伏神宿爻（飛神）、同六親用神與受日辰沖／剋／洩／生／同氣／日墓之爻，確保因果流與淨作用結算表同源
    const extraDayLines = yaoList.filter(l =>
      l.moving ||
      l.isYing ||
      l.role === '忌神' ||
      l.role === '仇神' ||
      (useGod && l.relative === useGod.relative) ||
      Boolean(l.hiddenLine) ||
      (l.states || []).includes('日破') ||
      (l.states || []).includes('日合') ||
      (dayBranch && (
        BRANCH_CLASH[l.branch] === dayBranch ||
        BRANCH_COMBINE[l.branch] === dayBranch ||
        OVERCOMES[BRANCH_ELEMENT[dayBranch]] === l.element ||
        GENERATES[l.element] === BRANCH_ELEMENT[dayBranch] ||
        GENERATES[BRANCH_ELEMENT[dayBranch]] === l.element ||
        BRANCH_ELEMENT[dayBranch] === l.element ||
        ELEMENT_TOMB[l.element] === dayBranch
      ))
    );
    for (const lv of extraDayLines) {
      if (targets.some(t => t.line && !t.line.isHidden && t.line.position === lv.position)) continue;
      const dayJudge = judgeDayRelation(dayBranch, lv);
      const roleTags = [
        lv.isYing ? '應爻' : '',
        lv.isShi ? '世爻' : '',
        lv.moving ? '動爻' : '',
        (lv.states || []).includes('日破') ? '日破' : '',
        (lv.states || []).includes('日合') ? '日合' : ''
      ].filter(Boolean).join('・');
      const mbNote = (lv.states || []).includes('月破') ? '；本爻同時逢月破，屬月破得日辰介入' : '';
      const tombNote = (dayBranch && ELEMENT_TOMB[lv.element] === dayBranch) ? `；兼入日墓（${dayBranch}墓）` : '';
      push(
        '日辰',
        `日辰 ${dayGanZhi || dayBranch}`,
        `第${lv.position}爻${lv.stem}${lv.branch}`,
        dayJudge.relation,
        dayJudge.effect,
        `日辰${dayGanZhi || dayBranch}對第${lv.position}爻${lv.stem}${lv.branch}${roleTags ? `（${roleTags}）` : ''}${dayJudge.detail}${tombNote}${mbNote}。`
      );
    }
  }

  // ===== 2. 暗動層 =====
  const darkMoves = yaoList.filter(l => (l.states || []).includes('暗動'));
  for (const dm of darkMoves) {
    for (const t of targets) {
      if (!t.line || t.line.position === dm.position) continue;
      const rel = relationOf(dm.element, t.line.element);
      if (rel === 'null') continue;
      const effect = rel === '生' ? 'positive' : (rel === '剋' ? 'negative' : 'neutral');
      push('暗動', `暗動 ${dm.stem}${dm.branch}`, `${t.label} ${t.line.stem}${t.line.branch}`, rel, effect,
        `第${dm.position}爻${dm.stem}${dm.branch}雖靜但暗中有動，${rel === '生' ? '暗中幫助' : (rel === '剋' ? '暗中消耗' : '暗中牽動')}${t.label}。`);
    }
  }

  // ===== 3. 動爻層（涵蓋全部發動爻；補齊六沖／六合與生洩）=====
  for (const mv of moving) {
    const mod = describeLineModifier(mv, { monthBranch, dayBranch, kongBranches });
    let matchedTarget = false;
    for (const t of targets) {
      if (!t.line || t.line.position === mv.position) continue;
      const rel = relationOf(mv.element, t.line.element);
      const isXie = rel === 'null' && GENERATES[t.line.element] === mv.element;
      const isTargetOvercomes = rel === 'null' && OVERCOMES[t.line.element] === mv.element;
      const isClash = BRANCH_CLASH[mv.branch] === t.line.branch;
      const isCombine = BRANCH_COMBINE[mv.branch] === t.line.branch;
      if (rel === 'null' && !isXie && !isTargetOvercomes && !isClash && !isCombine) continue;
      matchedTarget = true;

      const rolePrefix = mv.isYing ? '（應爻）' : (mv.isShi ? '（世爻）' : '');
      const tPosTag = `（目標第${t.line.position}爻${t.line.branch}）`;
      const specialTags = [];
      if (isClash) {
        const pairKind = mv.element === t.line.element ? `${mv.element}${t.line.element}比和相沖` : `${mv.element}${t.line.element}相沖`;
        specialTags.push(`${mv.branch}${t.line.branch}${pairKind}${(t.line.states || []).includes('空') ? '（動沖空爻）' : ''}`);
      }
      if (isCombine) specialTags.push(`${mv.branch}${t.line.branch}相合`);
      const specialNote = specialTags.length ? `，並與${t.label}${specialTags.join('、')}` : '';

      let relLabel = rel;
      let effect = 'neutral';
      let actionText = '';
      if (rel === '生') {
        effect = 'positive';
        actionText = `欲輸送資源給${t.label}`;
      } else if (rel === '剋') {
        effect = 'negative';
        actionText = `主動剋制／施加壓力給${t.label}`;
      } else if (isXie) {
        relLabel = '洩';
        effect = 'negative';
        actionText = `動而洩耗${t.label}之氣`;
      } else if (isTargetOvercomes) {
        const tBad = (!t.line.moving && (t.line.states || []).filter(s => s === '日破' || s === '月破' || s === '空')) || [];
        if (tBad.length) {
          relLabel = '名義受制';
          effect = 'neutral';
          actionText = `五行名義受${t.label}相剋，但${t.label}靜守且處「${tBad.join('・')}」，當下難實際制衡`;
        } else {
          relLabel = '受制';
          effect = 'negative';
          actionText = `動而反受${t.label}五行相剋（耗力於${t.label}）`;
        }
      } else if (rel === '比和') {
        effect = isClash ? 'negative' : 'neutral';
        actionText = isClash ? `主動牽動${t.label}` : `主動牽動並與${t.label}五行比和`;
      } else {
        effect = isClash ? 'negative' : 'neutral';
        actionText = `主動牽動${t.label}`;
      }
      if (isClash && effect !== 'negative') effect = 'negative';

      push('動爻', `動爻 ${mv.stem}${mv.branch}`, `${t.label} ${t.line.stem}${t.line.branch}`, isClash ? `${relLabel}沖` : relLabel, effect,
        `第${mv.position}爻${mv.stem}${mv.branch}${rolePrefix}發動，${actionText}${tPosTag}${specialNote}${mod}。`);
    }
    // 補列對伏神宿爻、應爻、仇神、同六親用神及直接受動爻生／剋／沖／洩之關鍵爻，確保因果流與結算表同源不漏邊
    for (const extra of yaoList) {
      if (extra.position === mv.position) continue;
      if (targets.some(t => t.line && !t.line.isHidden && t.line.position === extra.position)) continue;
      const rel = relationOf(mv.element, extra.element);
      const isXie = rel === 'null' && GENERATES[extra.element] === mv.element;
      const isClash = BRANCH_CLASH[mv.branch] === extra.branch;
      const isCombine = BRANCH_COMBINE[mv.branch] === extra.branch;
      const isSameUseRel = Boolean(useGod && extra.relative === useGod.relative);
      if (!extra.hiddenLine && !extra.isYing && extra.role !== '仇神' && !isSameUseRel && !isClash && rel !== '生') continue;
      if (rel !== '剋' && rel !== '生' && !isXie && !isClash && !isCombine) continue;
      matchedTarget = true;
      const roleTag = extra.isYing ? '應爻' : (extra.hiddenLine ? `飛神・下伏${extra.hiddenLine.relative}` : (extra.role && extra.role !== '閒神' ? extra.role : extra.relative));
      const verb = rel === '剋' ? '主動剋制' : (rel === '生' ? '生扶' : (isXie ? '動而洩耗' : (isClash ? '相沖牽動' : '相合牽絆')));
      const eff = (rel === '剋' || isXie || isClash) ? 'negative' : (rel === '生' ? 'positive' : 'neutral');
      const relLbl = isClash ? `${rel === 'null' ? '' : rel}沖` : (isXie ? '洩' : (rel === 'null' ? '合' : rel));
      push('動爻', `動爻 ${mv.stem}${mv.branch}`, `第${extra.position}爻${extra.stem}${extra.branch}`, relLbl, eff,
        `第${mv.position}爻${mv.stem}${mv.branch}發動，${verb}第${extra.position}爻${extra.stem}${extra.branch}（${roleTag}）${isClash ? `（${mv.branch}${extra.branch}相沖）` : (isCombine ? `（${mv.branch}${extra.branch}相合）` : '')}${mod}。`);
    }
    if (!matchedTarget) {
      push('動爻', `動爻 ${mv.stem}${mv.branch}`, '全局', '發動', 'neutral',
        `第${mv.position}爻${mv.stem}${mv.branch}發動${mod}。`);
    }
  }

  // ===== 3b. 動爻對動爻作用（雙動合剋／相沖）=====
  for (let i = 0; i < moving.length; i += 1) {
    for (let j = i + 1; j < moving.length; j += 1) {
      const a = moving[i];
      const b = moving[j];
      const isComb = BRANCH_COMBINE[a.branch] === b.branch;
      const isClash = BRANCH_CLASH[a.branch] === b.branch;
      const aOverB = OVERCOMES[a.element] === b.element;
      const bOverA = OVERCOMES[b.element] === a.element;
      if (!isComb && !isClash) continue;
      if (isComb) {
        const keNote = aOverB
          ? `（合中帶剋：${a.element}剋${b.element}）`
          : (bOverA ? `（合中帶剋：${b.element}剋${a.element}）` : '');
        push('動爻', `動爻 ${a.stem}${a.branch}`, `動爻 ${b.stem}${b.branch}`, keNote ? '合中帶剋' : '六合',
          keNote ? 'negative' : 'neutral',
          `雙動爻互動：第${a.position}爻${a.stem}${a.branch}與第${b.position}爻${b.stem}${b.branch}${a.branch}${b.branch}相合${keNote}，兩股動能相互牽絆。`);
      } else if (isClash) {
        push('動爻', `動爻 ${a.stem}${a.branch}`, `動爻 ${b.stem}${b.branch}`, '六沖', 'negative',
          `雙動爻互動：第${a.position}爻${a.stem}${a.branch}與第${b.position}爻${b.stem}${b.branch}${a.branch}${b.branch}相沖，兩股力量正面拉扯。`);
      }
    }
  }

  // ===== 4. 變爻層（含伏吟／化洩／相害與六沖／六合）=====
  for (const mv of moving) {
    const cl = changedByPosition.get(mv.position);
    if (!cl) continue;
    const changeTag = mv.branch === cl.branch
      ? '（伏吟）'
      : (BRANCH_HARM[mv.branch] === cl.branch && GENERATES[mv.element] === cl.element
        ? '（化洩＋相害）'
        : (BRANCH_HARM[mv.branch] === cl.branch
          ? '（相害）'
          : (GENERATES[mv.element] === cl.element ? '（化洩）' : '')));
    const clStates = [];
    if (Array.isArray(kongBranches) && kongBranches.includes(cl.branch)) clStates.push('變爻落空');
    if (monthBranch && BRANCH_CLASH[cl.branch] === monthBranch) clStates.push('變爻月破');
    const clMod = clStates.length ? `（${clStates.join('、')}）` : '';

    for (const t of targets) {
      if (!t.line) continue;
      const isSelf = !t.line.isHidden && t.line.position === mv.position;
      const rel = relationOf(cl.element, t.line.element);
      const isXie = rel === 'null' && GENERATES[t.line.element] === cl.element;
      const isTargetOvercomes = rel === 'null' && OVERCOMES[t.line.element] === cl.element;
      const isClash = BRANCH_CLASH[cl.branch] === t.line.branch;
      const isCombine = BRANCH_COMBINE[cl.branch] === t.line.branch;
      if (isSelf && !isClash && !isCombine) continue;
      if (rel === 'null' && !isXie && !isTargetOvercomes && !isClash && !isCombine) continue;

      let effect = rel === '生' ? 'positive' : ((rel === '剋' || isXie || isTargetOvercomes) ? 'negative' : 'neutral');
      if (isClash) effect = 'negative';
      const clashNote = isClash ? `且${cl.branch}${t.line.branch}相沖${(t.line.states || []).includes('空') ? '（變爻沖空爻）' : ''}` : '';
      const combNote = isCombine ? `且${cl.branch}${t.line.branch}相合` : '';
      const harmNote = BRANCH_HARM[cl.branch] === t.line.branch ? `且${cl.branch}${t.line.branch}相害` : '';
      const extraNote = [clashNote, combNote, harmNote].filter(Boolean).join('、');

      const tStateBad = (!t.line.moving && (t.line.states || []).filter(s => s === '日破' || s === '月破' || s === '空')) || [];
      const desc = rel === '生'
        ? `後續力量偏向補益${t.label}`
        : (rel === '剋'
          ? `後續力量會削弱${t.label}`
          : (rel === '比和'
            ? `後續力量與${t.label}持平`
            : (isXie
              ? `後續力量會洩耗${t.label}之氣`
              : (isTargetOvercomes
                ? (tStateBad.length
                  ? `五行名義受${t.label}相剋，但${t.label}靜守且處「${tStateBad.join('・')}」，當下難實際制衡`
                  : `反受${t.label}五行相剋（耗損${t.label}之力）`)
                : `牽動${t.label}`))));

      const tPosTag = `（目標第${t.line.position}爻${t.line.branch}）`;
      push('變爻', `變爻 ${cl.stem}${cl.branch}`, `${t.label} ${t.line.stem}${t.line.branch}`, isClash ? `${rel}沖` : rel, effect,
        `第${mv.position}爻變為${cl.stem}${cl.branch}${changeTag}之後，${desc}${tPosTag}${extraNote ? `，${extraNote}` : ''}${clMod}。`);
    }
    // 補列變爻對未入 targets 之應爻／飛神／仇神的作用（例：5變亥剋3爻應午）
    for (const extra of yaoList) {
      if (extra.position === mv.position) continue;
      if (targets.some(t => t.line && !t.line.isHidden && t.line.position === extra.position)) continue;
      if (!extra.isYing && !extra.hiddenLine && extra.role !== '仇神') continue;
      const rel = relationOf(cl.element, extra.element);
      const isXie = rel === 'null' && GENERATES[extra.element] === cl.element;
      const isClash = BRANCH_CLASH[cl.branch] === extra.branch;
      if (rel !== '剋' && rel !== '生' && !isXie && !isClash) continue;
      const roleTag = extra.isYing ? '應爻' : (extra.hiddenLine ? `飛神・下伏${extra.hiddenLine.relative}` : extra.role || extra.relative);
      const desc = rel === '生' ? `後續力量偏向補益${roleTag}` : (rel === '剋' ? `後續力量會削弱${roleTag}` : (isXie ? `後續力量會洩耗${roleTag}之氣` : `牽動${roleTag}`));
      const eff = (rel === '剋' || isXie || isClash) ? 'negative' : 'positive';
      push('變爻', `變爻 ${cl.stem}${cl.branch}`, `第${extra.position}爻${extra.stem}${extra.branch}`, isClash ? `${rel === 'null' ? '' : rel}沖` : (isXie ? '洩' : rel), eff,
        `第${mv.position}爻變為${cl.stem}${cl.branch}${changeTag}之後，${desc}（目標第${extra.position}爻${extra.branch}）${isClash ? `，且${cl.branch}${extra.branch}相沖` : ''}${clMod}。`);
    }
  }

  // ===== 5. 伏神層（排除自我迴圈，並補齊飛神對伏神的生剋與出伏狀態）=====
  const hiddenHosts = yaoList.filter(l => l.hiddenLine);
  for (const hh of hiddenHosts) {
    const h = hh.hiddenLine;
    // 5a. 飛神 ↔ 伏神生剋（雙向判定：飛剋伏／飛生伏／伏生飛洩氣／伏剋飛／比和）
    const flyRel = relationOf(hh.element, h.element);
    const h2fRel = relationOf(h.element, hh.element);
    const flyKong = (hh.states || []).includes('空') || (Array.isArray(kongBranches) && kongBranches.includes(hh.branch));
    const flyMonthBreak = (hh.states || []).includes('月破') || (monthBranch && BRANCH_CLASH[hh.branch] === monthBranch);
    const hOnDay = Boolean(dayBranch && h.branch === dayBranch);
    const flyStateNote = [
      flyKong ? '飛神落旬空暫緩壓制' : '',
      flyMonthBreak ? '飛神逢月破壓制大減' : '',
      hOnDay ? `伏神臨日辰${dayBranch}值日有氣` : ''
    ].filter(Boolean).join('；');

    let flyEffect = 'neutral';
    let flyDetail = `飛神${hh.stem}${hh.branch}（${hh.element}）與伏神${h.stem}${h.branch}（${h.element}）互動`;
    if (flyRel === '剋') {
      // 以 h.canEmerge 為單一事實來源，禁止「壓制伏神難以出伏。（…仍可出伏）」同句矛盾
      flyEffect = h.canEmerge ? 'neutral' : 'negative';
      flyDetail = `飛神${hh.stem}${hh.branch}（${hh.element}）剋伏神${h.stem}${h.branch}（${h.element}）${h.canEmerge ? '，但伏神具備出伏條件' : '，壓制伏神難以出伏'}`;
    } else if (flyRel === '生') {
      flyEffect = 'positive';
      flyDetail = `飛神${hh.stem}${hh.branch}（${hh.element}）生扶伏神${h.stem}${h.branch}（${h.element}），利於出伏`;
    } else if (flyRel === '比和') {
      flyDetail = `飛神${hh.stem}${hh.branch}與伏神${h.stem}${h.branch}五行比和`;
    } else if (h2fRel === '生') {
      flyEffect = 'negative';
      flyDetail = `伏神${h.stem}${h.branch}（${h.element}）生飛神${hh.stem}${hh.branch}（${hh.element}），屬「伏生飛・洩氣」`;
    } else if (h2fRel === '剋') {
      flyEffect = 'neutral';
      flyDetail = `伏神${h.stem}${h.branch}（${h.element}）剋飛神${hh.stem}${hh.branch}（${hh.element}），屬「伏去剋飛」`;
    }
    push('伏神', `飛神 ${hh.stem}${hh.branch}`, `伏神 ${h.stem}${h.branch}`,
      flyRel !== 'null' ? flyRel : (h2fRel === '生' ? '伏生飛' : (h2fRel === '剋' ? '伏剋飛' : '平')),
      flyEffect,
      `第${hh.position}爻${flyDetail}${flyStateNote ? `（${flyStateNote}）` : ''}。${h.emergeReason ? `（${h.emergeReason}）` : ''}`);

    // 5a-2. 動爻剋伏神（仲裁表已採納者必須同步出現在五層因果流，不可僅見於飛伏說明）
    for (const mover of (h.overcomeByMoving || [])) {
      const mv = yaoList.find(x => mover.startsWith(`${x.position}爻動`));
      if (mv) {
        push('伏神', `動爻 ${mv.stem}${mv.branch}`, `伏神 ${h.stem}${h.branch}`,
          '剋', 'negative',
          `第${mv.position}爻動${mv.branch}剋伏神${h.stem}${h.branch}（${h.element}），壓制伏神出伏。`);
      }
    }

    // 5b. 伏神對其他目標角色的作用（嚴格排除伏神對自身的自我迴圈！）
    for (const t of targets) {
      if (!t.line) continue;
      const isSameHidden = t.line.isHidden && t.line.position === hh.position && t.line.branch === h.branch;
      const isSameHost = !t.line.isHidden && t.line.position === hh.position;
      if (isSameHidden || isSameHost) continue;
      const rel = relationOf(h.element, t.line.element);
      if (rel === 'null') continue;
      const effect = rel === '生' ? 'positive' : (rel === '剋' ? 'negative' : 'neutral');
      const hMod = [
        (h.states || []).includes('月破') ? '伏神月破・力道打折' : '',
        (h.states || []).includes('空') ? '伏神落空' : '',
        (h.states || []).includes('日合') ? '伏神日合絆住' : ''
      ].filter(Boolean).join('・');
      push('伏神', `伏神 ${h.stem}${h.branch}`, `${t.label} ${t.line.stem}${t.line.branch}`, rel, effect,
        `第${hh.position}爻下的伏神${h.stem}${h.branch}（${h.relative}）${rel === '生' ? '暗中生助' : (rel === '剋' ? '暗中消耗' : '暗中牽制')}${t.label}第${t.line.position}爻${t.line.stem}${t.line.branch}${hMod ? `（${hMod}）` : ''}。`);
    }
  }

  interactions.sort((a, b) => a.step - b.step);
  return interactions;
}

/**
 * 產出「主要角色淨作用結算表」（Net Impact Ledger）
 * 彙總世爻、主用神、副用神、原神的月／日／動／變助力與阻力，避免 LLM 自行做地支加減法
 * @param {object} ctx
 * @returns {Array<object>}
 */
export function buildNetImpactLedger(ctx = {}) {
  const {
    yaoList = [],
    useGod = null,
    shiYao = null,
    yingYao = null,
    secondaryRelative = null,
    monthBranch = null,
    dayBranch = null,
    changeRelations = [],
    changedByPosition = new Map(),
    tripleHarmonies = []
  } = ctx;

  const actors = [];
  // 複合角色與去重鍵必須是「爻位 + 是否伏神 + 六親」：同一爻位上的飛神忌神不得污染伏神用神。
  const actorKey = (l) => `${l.position}|${l.isHidden ? 'hidden' : 'fly'}|${l.relative || ''}`;
  const pushActor = (line, label) => {
    if (!line) return;
    if (actors.some(a => actorKey(a.line) === actorKey(line))) return;
    actors.push({ line, label });
  };

  pushActor(shiYao, '世爻');
  pushActor(useGod, '主用神');
  if (secondaryRelative) {
    const sec = yaoList.find(l => l.relative === secondaryRelative && l.moving)
      || yaoList.find(l => l.relative === secondaryRelative);
    pushActor(sec, `副用神(${secondaryRelative})`);
  }
  for (const org of yaoList.filter(l => l.role === '原神')) {
    pushActor(org, '原神');
  }
  pushActor(yingYao, '應爻');
  // 忌神列固定納入（可多現），避免日辰生扶忌神之壓力從結算表蒸發；
  // 同一爻已以世／應／用神身分入列時，改為併註「兼忌神」而非另起一列。
  const compositeTabooKeys = new Set();
  for (const tab of yaoList.filter(l => l.role === '忌神')) {
    const existed = actors.find(a => actorKey(a.line) === actorKey(tab));
    if (existed) compositeTabooKeys.add(actorKey(tab));
    else pushActor(tab, '忌神');
  }

  const moving = yaoList.filter(l => l.moving);
  // 暗動效力等同動爻：必須計入助／阻，不得只出現在五層因果流
  const forceMoving = [...moving, ...yaoList.filter(l => !l.moving && (l.states || []).includes('暗動'))];

  return actors.map(({ line, label }) => {
    const helps = [];
    const drags = [];
    const discounts = [];

    // 月令（嚴格區分 line.branch === monthBranch 的「臨月建」與同五行「同氣月扶」）
    if (monthBranch) {
      const mEl = BRANCH_ELEMENT[monthBranch];
      if (line.branch === monthBranch) helps.push(`臨月建${monthBranch}`);
      else if (mEl === line.element) helps.push(`與月建${monthBranch}同氣（月扶）`);
      else if (GENERATES[mEl] === line.element) helps.push(`月令${monthBranch}生`);
      else if (OVERCOMES[mEl] === line.element) drags.push(`月令${monthBranch}剋`);
      else if (OVERCOMES[line.element] === mEl) drags.push(`月令${monthBranch}${mEl}（爻${line.element}剋月為囚）`);
      else if (GENERATES[line.element] === mEl) drags.push(`洩於月${monthBranch}`);
      if (BRANCH_CLASH[line.branch] === monthBranch) discounts.push('月破');
      if (BRANCH_COMBINE[line.branch] === monthBranch) discounts.push(`月合${monthBranch}（合絆，輸出受牽制）`);
    }

    // 日辰（日沖一律入阻力欄；日洩／日合同步寫入避免世爻漏記）
    if (dayBranch) {
      const dj = judgeDayRelation(dayBranch, line);
      const dayClash = BRANCH_CLASH[line.branch] === dayBranch;
      const dEl = BRANCH_ELEMENT[dayBranch];
      if (dj.effect === 'positive') helps.push(`日${dayBranch}${dj.relation}`);
      else if (dj.effect === 'negative') drags.push(`日${dayBranch}${dj.relation}`);
      else if (dj.relation === '比和') helps.push(`日${dayBranch}同氣`);
      else if (dj.relation === '耗') drags.push(`耗於日${dayBranch}`);
      else if (GENERATES[line.element] === dEl) drags.push(`洩於日${dayBranch}`);
      if (dayClash && !drags.some(d => d.includes('日沖') || d.includes(`日${dayBranch}沖`) || d.includes(`日${dayBranch}日破`))) {
        drags.push(`日${dayBranch}沖（${line.moving ? '動爻受沖' : ((line.states || []).includes('暗動') ? '暗動' : '日破')}）`);
      }
    }

    // 日辰層：同步標註日墓（ELEMENT_TOMB）與日辰合絆（BRANCH_COMBINE）
    if (dayBranch && ELEMENT_TOMB[line.element] === dayBranch) {
      discounts.push(`日墓（入${dayBranch}墓，暫時受困）`);
    }
    if (dayBranch && BRANCH_COMBINE[line.branch] === dayBranch && !drags.some(d => d.includes('合')) && !helps.some(h => h.includes('合'))) {
      discounts.push(`日合${dayBranch}（合絆）`);
    }
    // 動爻（含暗動：暗動效力等同動爻，只是標註不同）
    for (const mv of forceMoving) {
      if (mv.position === line.position) continue;
      const isDark = !mv.moving;
      const mvTag = isDark ? '暗動' : '動';
      const rel = relationOf(mv.element, line.element);
      const isXie = rel === 'null' && GENERATES[line.element] === mv.element;
      const isClash = BRANCH_CLASH[mv.branch] === line.branch;
      if (rel === '生') {
        const mb = (mv.states || []).includes('月破') ? '（月破打折）' : '';
        helps.push(`${mv.position}爻${mv.branch}${mvTag}生${mb}`);
      } else if (rel === '剋') {
        const mb = (mv.states || []).includes('月破') ? '（月破力減）' : '';
        drags.push(`${mv.position}爻${mv.branch}${mvTag}剋${mb}`);
      } else if (isXie) {
        drags.push(`${mv.position}爻${mv.branch}${mvTag}洩`);
      }
      if (isClash) drags.push(`${mv.position}爻${mv.branch}${mvTag}沖`);
    }
    // 靜爻世應關係亦計入：相沖入阻力、相生入助力（不可只在摘要有、結算表卻漏計）
    if (line.isShi && yingYao && !yingYao.moving) {
      if (BRANCH_CLASH[line.branch] === yingYao.branch) {
        drags.push(`應爻${yingYao.position}爻${yingYao.branch}靜沖`);
      } else if (GENERATES[yingYao.element] === line.element) {
        helps.push(`應爻${yingYao.branch}靜生`);
      } else if (OVERCOMES[yingYao.element] === line.element) {
        drags.push(`應爻${yingYao.branch}靜剋`);
      }
    }

    // 自身狀態折扣、飛伏壓制（若為伏神）、本位變爻作用與跨爻變爻參考
    if ((line.states || []).includes('空')) {
      // 空破優先級：已判日破者不得再寫「待沖實」
      discounts.push((line.states || []).includes('日破') ? '空破並見（非沖實）' : '旬空（待填實／沖實）');
    }
    if (line.isHidden) {
      const host = yaoList.find(l => l.position === (line.hiddenHost || line.position));
      const hostKong = host && (host.states || []).includes('空');
      const hostMB = host && (host.states || []).includes('月破');
      if (host && line.hiddenRelation === '剋') {
        discounts.push(`伏藏受飛神${host.branch}剋${hostKong ? '（飛空暫緩）' : ''}${hostMB ? '（飛破減壓）' : ''}`);
      } else if (host && line.hiddenToFlyRelation === '生') {
        discounts.push(`伏生飛${host.branch}（洩氣${hostMB ? '・飛破減壓' : ''}）`);
      } else {
        discounts.push('伏藏未透（待出伏）');
      }
    }
    const ownCr = (changeRelations || []).filter(r => r.position === line.position);
    const hasOwnBackOvercome = ownCr.some(r => r.type === '回頭剋');
    for (const cr of ownCr) {
      const tag = cr.type.startsWith('變爻') ? cr.type : `變爻${cr.type}`;
      // 若變爻同時遇日沖且該變爻正在「回頭剋」本爻，日沖實為削弱回頭剋（微減壓），不得反當本爻額外折損
      if (cr.type === '變爻日沖' && hasOwnBackOvercome) {
        helps.push('變爻日沖（削弱回頭剋）');
      } else if (cr.type === '化破' && hasOwnBackOvercome) {
        // 變爻月破＝攻擊動爻的變爻自身受傷，只能減弱回頭剋，不得再記為原動爻第二層折損
        helps.push('變爻化破（削弱回頭剋）');
      } else if (cr.type === '回頭生' || cr.type === '化進神') {
        // 物理旺衰與風險極性解耦：回頭生／化進神永遠增強本爻氣力（歸入助欄），對求卦者的吉凶方向僅由 risk 極性映射文案
        helps.push(tag);
      } else if (cr.effect === 'positive') {
        helps.push(tag);
      } else {
        discounts.push(tag);
      }
    }
    const crossChanged = [];
    for (const mv of moving) {
      if (mv.position === line.position) continue;
      const cl = changedByPosition?.get ? changedByPosition.get(mv.position) : null;
      if (!cl) continue;
      const cRel = relationOf(cl.element, line.element);
      const cXie = cRel === 'null' && GENERATES[line.element] === cl.element;
      const cClash = BRANCH_CLASH[cl.branch] === line.branch;
      const cComb = BRANCH_COMBINE[cl.branch] === line.branch;
      if (cRel === '生' || cRel === '剋' || cRel === '比和' || cXie || cClash || cComb) {
        const tag = [
          cRel !== 'null' ? (cRel === '比和' ? '比' : cRel) : (cXie ? '洩' : ''),
          cClash ? '沖' : '',
          cComb ? '合' : ''
        ].filter(Boolean).join('');
        if (tag) crossChanged.push(`${mv.position}變${cl.branch}${tag}`);
      }
    }

    // 所涉三合局備註：標出角色（剋/生/洩）與受損旗標，避免「真三合」只宣告不入因果
    const trioNotes = (Array.isArray(tripleHarmonies) ? tripleHarmonies : [])
      .filter(th => (th.present || []).includes(line.branch))
      .map(th => {
        const rel = relationOf(th.element, line.element);
        const role = rel === '剋' ? '剋' : (rel === '生' ? '生' : (GENERATES[line.element] === th.element ? '洩' : (rel === '比和' ? '比和' : '')));
        const flag = th.centerDamaged ? '・中神受損' : '';
        return `${th.displayKind || th.kind}（${th.name}${role ? `→${role}本爻` : ''}${flag}）`;
      });

    // 日辰、動爻對伏神的剋制閘門：與出伏判定同源，避免「可出伏」卻未交代被剋
    const hiddenGateNotes = [];
    if (line.hiddenLine) {
      const hEl = line.hiddenLine.element;
      if (dayBranch && OVERCOMES[BRANCH_ELEMENT[dayBranch]] === hEl) hiddenGateNotes.push(`日辰${dayBranch}剋伏神`);
      for (const m of moving) {
        if (m.position !== line.position && OVERCOMES[m.element] === hEl) hiddenGateNotes.push(`${m.position}爻動${m.branch}剋伏神`);
      }
    }

    // 淨偏向評定（嚴格區分「動沖」與「動剋」，禁止無沖時誤標「受沖」）
    let verdict;
    const isBroken = discounts.includes('月破');
    const isVoid = discounts.some(d => d.startsWith('旬空'));
    const hasClashDrag = drags.some(d => d.includes('動沖') || d.includes('日沖'));
    const hasKeDrag = drags.some(d => d.includes('動剋') || d.includes('合中帶剋') || d.includes('日剋'));
    const hasHardDrag = hasClashDrag || hasKeDrag;
    // 淨分依層級加權（旺/臨月建 3、月生/月剋 2、囚/洩於月 1、日辰 2、動爻 2、靜爻 1），
    // 對齊月令生剋對稱性，避免休囚洩三項各 -3 造成結構性偏空。
    const weightOf = (text, isHelp) => {
      if (/臨月建|與月建.*同氣/.test(text)) return 3;
      if (/^月令.*(?:生|剋)/.test(text) && !/爻.*剋月/.test(text)) return 2;
      if (/^月令|^洩於月/.test(text)) return 1;
      if (/^日/.test(text) || /^耗於日/.test(text)) return 2;
      if (/應爻.*靜/.test(text)) return 1;
      if (/變爻/.test(text)) return 2;
      if (/^伏/.test(text)) return 2;
      if (/動(生|剋|沖|洩)/.test(text)) return /月破/.test(text) ? 1 : 2;
      return isHelp ? 1 : 1;
    };
    const helpScore = helps.reduce((s, t) => s + weightOf(t, true), 0);
    const dragScore = drags.reduce((s, t) => s + weightOf(t, false), 0);
    const discountScore = discounts.length * 0.5;
    const net = helpScore - dragScore - discountScore;
    const netLabel = `${Math.round(net * 10) / 10 >= 0 ? '+' : ''}${Math.round(net * 10) / 10}`;

    const curStrong = line.moving && (line.strength?.level === '旺' || line.strength?.level === '相');
    // 自身旺衰 vs 外部受力：嚴格區分「回頭剋／沖反制」、「化洩／相害／墓絕折損」與「伏吟反覆」
    const selfStrong = line.strength?.level === '旺' || line.strength?.level === '相';
    const hasBackOvercome = ownCr.some(r => ['回頭剋', '回頭沖'].includes(r.type));
    const backDrainTypes = [...new Set(ownCr.filter(r => ['化洩', '相害', '化墓', '化絕'].includes(r.type)).map(r => r.type))];
    const hasOwnCombine = ownCr.some(r => r.type === '回頭合');
    const hasOwnFuyin = ownCr.some(r => r.type === '伏吟');
    const externalKeDrags = drags.filter(d => d.includes('動剋') || d.includes('動沖'));
    if (isBroken) verdict = helps.length ? '破而微救（輸出打折）' : '月破受損';
    else if (curStrong && hasBackOvercome) verdict = '當下旺動，終局受變爻反制';
    else if (curStrong && backDrainTypes.length) {
      verdict = `當下旺動，終局受變爻${backDrainTypes.join('／')}${hasOwnCombine ? '・合絆' : ''}`;
    } else if (curStrong && hasOwnFuyin) {
      verdict = externalKeDrags.length
        ? `當下旺動、變爻伏吟反覆，並受${externalKeDrags.join('、')}`
        : '當下旺動、變爻伏吟反覆（推進遲緩）';
    }
    else if (selfStrong && hasClashDrag) verdict = '旺而受沖（攻守拉扯）';
    else if (isVoid) {
      if (hasClashDrag && hasKeDrag) verdict = '空而受沖剋（落實遲緩）';
      else if (hasClashDrag) verdict = '空而逢沖（落實遲緩）';
      else if (hasKeDrag) verdict = '空而受剋（落實遲緩）';
      else verdict = '懸空待實';
    } else if (selfStrong && net < 0) verdict = '旺而受制（底子仍在，外力拉扯）';
    else if (net >= 1 && !hasHardDrag) verdict = '偏強';
    else if (net >= 0 && hasHardDrag) verdict = '底子在但受牽制';
    else if (net <= -1) verdict = '偏弱受制';
    else verdict = '持平偏緊';

    return {
      label,
      position: line.position,
      stemBranch: `${line.stem}${line.branch}`,
      relative: line.relative,
      strengthLevel: line.strength?.level || '平',
      // 結算表拆為「自身旺衰」與「外部受力」兩欄，避免旺爻被外部壓力直接蓋成偏弱
      selfAxis: `自身旺衰：${line.strength?.level || '平'}${line.strength?.desc ? `（${line.strength.desc}）` : ''}`,
      externalAxis: `外部受力：助 ${helps.length}／阻 ${drags.length}／折損 ${discounts.length}${hasClashDrag ? '（含沖）' : ''}｜加權淨分：${netLabel}`,
      helps,
      drags,
      discounts,
      crossChanged,
      trioNotes,
      hiddenGateNotes,
      verdict,
      compositeTaboo: compositeTabooKeys.has(actorKey(line))
    };
  });
}

/**
 * 從 interactions 中挑出最關鍵的 1–3 條因果（供白話摘要使用），
 * 並維持嚴格的五層因果順序（日辰 → 暗動 → 動爻 → 變爻 → 伏神）
 * @param {Array<object>} interactions
 * @param {number} [limit=3]
 * @returns {Array<object>}
 */
export function pickKeyInteractions(interactions, limit = 3) {
  if (!Array.isArray(interactions) || interactions.length === 0) return [];

  const score = (i) => {
    let w = 0;
    if (i.effect === 'negative') w += 3;
    else if (i.effect === 'positive') w += 2.5;
    else w += 1;
    if (i.layer === '日辰' && i.toLabel?.startsWith('世爻')) w += 2;
    if (i.toLabel?.includes('用神')) w += 2.5;
    if (i.toLabel?.startsWith('世爻')) w += 1.5;
    if (i.layer === '動爻' || i.layer === '伏神') w += 0.5;
    return w;
  };

  // 正反平衡選取：優先各取最具代表性的負面阻力與正面助力，再補第 3 條
  const sorted = [...interactions].sort((a, b) => score(b) - score(a));
  const picked = [];
  const topNeg = sorted.find(i => i.effect === 'negative');
  const topPos = sorted.find(i => i.effect === 'positive');
  if (topNeg && picked.length < limit) picked.push(topNeg);
  if (topPos && picked.length < limit) picked.push(topPos);
  for (const item of sorted) {
    if (picked.length >= limit) break;
    if (!picked.includes(item)) picked.push(item);
  }

  return picked.sort((a, b) => a.step - b.step);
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
