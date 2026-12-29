/**
 * 流日／流時共用因果評估（causalEdges + evaluateTransitBranch）
 *
 * 設計目的：根治「六合／半合硬判扶助」與「流日、流時方向互打」兩大系統性漏洞。
 * 所有方向一律由「五行對用神之生／洩／剋／比和」判定；六合、半合、三合、相破
 * 只是修飾語，絕不翻轉五行方向。若動爻有「主從裁決」（如化絕／化墓優先於回頭生），
 * 命中該變爻之流日與流時強制套用其終局方向。
 */
import { BRANCH_ELEMENT } from './bazi.js';
import { shiftGanZhi } from './liuyao-core.js';
export { BRANCH_ELEMENT };

export const GENERATES = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
export const OVERCOMES = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };
export const BRANCH_CLASH = { 子: '午', 午: '子', 丑: '未', 未: '丑', 寅: '申', 申: '寅', 卯: '酉', 酉: '卯', 辰: '戌', 戌: '辰', 巳: '亥', 亥: '巳' };
export const BRANCH_COMBINE = { 子: '丑', 丑: '子', 寅: '亥', 亥: '寅', 卯: '戌', 戌: '卯', 辰: '酉', 酉: '辰', 巳: '申', 申: '巳', 午: '未', 未: '午' };
export const BRANCH_HARM = { 子: '未', 未: '子', 丑: '午', 午: '丑', 寅: '巳', 巳: '寅', 卯: '辰', 辰: '卯', 申: '亥', 亥: '申', 酉: '戌', 戌: '酉' };
export const BRANCH_BREAK = { 子: '酉', 酉: '子', 卯: '午', 午: '卯', 寅: '亥', 亥: '寅', 辰: '丑', 丑: '辰', 巳: '申', 申: '巳', 未: '戌', 戌: '未' };
export const TRIAD_GROUPS = [
  { name: '申子辰合水局', branches: ['申', '子', '辰'], mid: '子', element: '水' },
  { name: '亥卯未合木局', branches: ['亥', '卯', '未'], mid: '卯', element: '木' },
  { name: '寅午戌合火局', branches: ['寅', '午', '戌'], mid: '午', element: '火' },
  { name: '巳酉丑合金局', branches: ['巳', '酉', '丑'], mid: '酉', element: '金' }
];
export const PUN_TRIOS = [
  { name: '無恩之刑', branches: ['寅', '巳', '申'] },
  { name: '恃勢之刑', branches: ['丑', '戌', '未'] }
];
export const SELF_PUNISH = ['辰', '午', '酉', '亥'];
export const SELF_PENALTY_BRANCHES = new Set(SELF_PUNISH);
export const isRealSelfPenalty = (branch) => SELF_PENALTY_BRANCHES.has(branch);
export const TOMB_OF = { 木: '未', 火: '戌', 土: '戌', 金: '丑', 水: '辰' };

/**
 * 五行方向（以「目標爻」為參照，不管流支是生、洩、剋、比和）
 * @returns {'生扶'|'洩耗'|'剋制'|'比和'|null}
 */
export function elementDirection(transitElement, targetElement) {
  if (!transitElement || !targetElement) return null;
  if (GENERATES[transitElement] === targetElement) return '生扶';
  if (GENERATES[targetElement] === transitElement) return '洩耗';
  if (OVERCOMES[transitElement] === targetElement) return '剋制';
  if (transitElement === targetElement) return '比和';
  return null;
}

/** 方向在避險（risk）與求成（beneficial）下的風險符號
 *  fixedRole 可指定判準角色（例如合局成形一律以用神為準），避免依被牽動爻的六親翻轉方向。 */
export function riskSignOf(direction, polarity, targetRole = '', fixedRole = null) {
  if (!direction) return 0;
  // 對主用神：risk 時生扶／比和為升溫，洩耗／剋制為緩衝；beneficial 相反
  const role = fixedRole || targetRole;
  const isUseGodTarget = ['用神', '世', '用神持世'].includes(role) || !role;
  if (isUseGodTarget) {
    if (direction === '生扶' || direction === '比和') return polarity === 'risk' ? 1 : -1;
    if (direction === '洩耗' || direction === '剋制') return polarity === 'risk' ? -1 : 1;
    return 0;
  }
  // 忌神（解厄力）與用神方向相反
  if (role === '忌神' || role === '仇神') {
    if (direction === '生扶' || direction === '比和') return polarity === 'risk' ? -1 : 1;
    if (direction === '洩耗' || direction === '剋制') return polarity === 'risk' ? 1 : -1;
  }
  return 0;
}

/**
 * 單一合局／五行判定中樞：流日、流時、應期與本卦格局一律由此取得「是否成形」及「合局五行對目標的關係」。
 * - 缺支（含拱合／半合）永遠不標「成形X局」；僅標「半合」「拱合（缺中神）」或「虛一待用」。
 * - 有旬空支參與的合局降為「空損」，不可直接標「成形X局」。
 * - 五行方向一律由 elementDirection 推導（土對水＝剋制、木對土＝剋制，絕不誤標比和或洩耗）。
 */
export function resolveTriadFormation({ group, branch = null, presentBranches = [], voidBranches = [] }) {
  const voids = new Set(voidBranches || []);
  const hexPresent = [...new Set((presentBranches || []).filter(Boolean))];
  const active = [...new Set([branch, ...hexPresent].filter(Boolean))];
  const inTrio = active.filter(b => group.branches.includes(b));
  const hexInTrio = hexPresent.filter(b => group.branches.includes(b));
  const missing = group.branches.filter(b => !active.includes(b));
  const voidParticipants = inTrio.filter(b => voids.has(b));
  const complete = missing.length === 0;
  const isFormed = complete && voidParticipants.length === 0;
  // 拱合：流支與卦中一支出現在非中神位置，缺的正是中神
  const isArched = Boolean(branch) && branch !== group.mid && inTrio.length === 2 && missing.includes(group.mid);
  const isHalf = Boolean(branch) && inTrio.length === 2 && inTrio.includes(group.mid);
  const shape = isFormed ? `成形${group.element}局`
    : (complete
      ? `空損${group.element}局（參與支${voidParticipants.join('、')}落旬空，不成形）`
      : isArched ? `拱合${group.element}局（缺中神${group.mid}）`
        : isHalf ? `半合${group.element}局（中神在內・缺${missing.join('、')}）`
          : `虛一待用（缺${missing.join('、')}）`);
  return {
    inTrio,
    hexInTrio,
    missing,
    voidParticipants,
    complete,
    isFormed,
    isArched,
    isHalf,
    shape,
    element: group.element
  };
}

const hexInTrioHas = (hexBranches, pair) => pair.every(b => hexBranches.includes(b));

/** 由陽曆起卦日與「約 N 日後」推算對應陽曆日期（YYYY/MM/DD），供應期表直讀。 */
export function calendarDateAfter(year, month, day, offsetDays) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const d = new Date(Date.UTC(year, month - 1, day + Number(offsetDays || 0)));
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`;
}

/**
 * 建立單一 causalEdges 清單：涵蓋明爻、伏神、動變爻、月建、三刑、自刑、三合／半合／拱合、六害、相破
 * 供流日（buildDayEvents）與流時（buildUpcomingHours）共用，杜絕跨區漏列。
 *
 * edge.branches 永遠是「激活該邊所需的地支集合」，evaluateTransitBranch 以子集比對把關，
 * 避免非主角流支誤吃到他支的合沖刑事件（例：亥時誤抓寅亥六合）。
 */
export function buildCausalEdges({ yaoList = [], monthBranch = null, tripleHarmonies = [], changeRelations = [], kongBranches = [] } = {}) {
  const edges = [];
  const push = (edge) => edges.push(edge);
  const roleOf = (l) => (l.isShi ? '世' : (l.isYing ? '應' : (l.relative || '')));
  const hexBranches = [...new Set(yaoList.map(l => l.branch).filter(Boolean))];
  const voids = new Set(kongBranches || []);

  // 1. 明爻與伏神：值、沖、合、害、刑、三合半合、墓、剋制
  for (const l of yaoList) {
    const label = `${l.position}爻${roleOf(l)}${l.stem || ''}${l.branch}`;
    push({ kind: '值', branches: [l.branch], text: `${label}值支`, line: l, targetRole: l.role });
    if (BRANCH_CLASH[l.branch]) push({ kind: '六沖', branches: [l.branch, BRANCH_CLASH[l.branch]], text: `${label}逢沖${BRANCH_CLASH[l.branch]}`, line: l, targetRole: l.role });
    if (BRANCH_HARM[l.branch]) push({ kind: '相害', branches: [l.branch, BRANCH_HARM[l.branch]], text: `${label}逢${l.branch}${BRANCH_HARM[l.branch]}相害`, line: l, targetRole: l.role });
    if (BRANCH_COMBINE[l.branch]) push({ kind: '六合', branches: [l.branch, BRANCH_COMBINE[l.branch]], text: `${label}逢${l.branch}${BRANCH_COMBINE[l.branch]}六合`, line: l, targetRole: l.role });
    if (BRANCH_BREAK[l.branch]) push({ kind: '相破', branches: [l.branch, BRANCH_BREAK[l.branch]], text: `${label}逢${l.branch}${BRANCH_BREAK[l.branch]}相破`, line: l, targetRole: l.role });
    if (isRealSelfPenalty(l.branch)) push({ kind: '自刑', branches: [l.branch], text: `${label}逢${l.branch}${l.branch}自刑`, line: l, targetRole: l.role });
    for (const t of TRIAD_GROUPS) {
      if (!t.branches.includes(l.branch)) continue;
      const f = resolveTriadFormation({ group: t, presentBranches: hexBranches });
      // 卦中三支未齊者（缺支／空損）僅由流支實際補入時成立，交由流支側的半合／拱合／成形判定
      if (f.isFormed) push({ kind: '三合', branches: t.branches, text: `${label}涉${t.name}`, line: l, targetRole: l.role, element: t.element, formed: true });
      const others = t.branches.filter(b => b !== l.branch);
      for (const o of others) {
        if ((l.branch === t.mid || o === t.mid) && hexInTrioHas(hexBranches, [l.branch, o])) {
          push({ kind: '半合', branches: [l.branch, o], text: `${label}與${o}半合${t.element}局（中神在內）`, line: l, targetRole: l.role, element: t.element });
        }
      }
    }
    for (const pt of PUN_TRIOS) {
      if (pt.branches.includes(l.branch)) {
        const voidHit = pt.branches.filter(b => voids.has(b));
        push({
          kind: '三刑',
          branches: pt.branches,
          text: `${label}涉${pt.name}${pt.branches.join('')}`,
          line: l,
          targetRole: l.role,
          voidFlags: voidHit
        });
      }
    }
    if (TOMB_OF[l.element] && ['用神', '忌神', '世'].includes(roleOf(l)) || l.isShi || l.role === '用神' || l.role === '忌神') {
      push({ kind: '日墓', branches: [TOMB_OF[l.element]], text: `${label}入${l.element}墓（${TOMB_OF[l.element]}）`, line: l, targetRole: l.role });
    }

    if (l.hiddenLine?.branch) {
      const hLabel = `${l.position}爻伏神${l.hiddenLine.relative || ''}${l.hiddenLine.stem || ''}${l.hiddenLine.branch}`;
      push({ kind: '值', branches: [l.hiddenLine.branch], text: `${hLabel}出伏值支`, line: l.hiddenLine, targetRole: l.hiddenLine.relative });
      if (BRANCH_CLASH[l.hiddenLine.branch]) push({ kind: '六沖', branches: [l.hiddenLine.branch, BRANCH_CLASH[l.hiddenLine.branch]], text: `${hLabel}逢沖`, line: l.hiddenLine, targetRole: l.hiddenLine.relative });
      if (BRANCH_HARM[l.hiddenLine.branch]) push({ kind: '相害', branches: [l.hiddenLine.branch, BRANCH_HARM[l.hiddenLine.branch]], text: `${hLabel}與${BRANCH_HARM[l.hiddenLine.branch]}相害`, line: l.hiddenLine, targetRole: l.hiddenLine.relative });
      // 伏神出伏值支：risk 極性下「官鬼值支／出伏」固定計為風險升溫（+1），不因流支剋他爻而被抵銷
      if (l.hiddenLine.relative === '官鬼') {
        push({ kind: '伏神出伏', branches: [l.hiddenLine.branch], text: `${hLabel}出伏值支`, line: l.hiddenLine, targetRole: '用神' });
      }
      // 伏神與飛神／他爻的洩耗／暗耗邊
      for (const other of yaoList) {
        if (other.position === l.position || !other.branch || !l.hiddenLine.element) continue;
        const dir = elementDirection(other.branch ? BRANCH_ELEMENT[l.hiddenLine.branch] : null, other.element);
        if (dir === '洩耗') push({ kind: '伏神洩耗', branches: [other.branch], text: `${hLabel}洩${other.position}爻${other.relative || ''}${other.branch}`, line: l.hiddenLine, targetRole: other.relative });
        if (dir === '剋制') push({ kind: '伏神暗耗', branches: [other.branch], text: `${hLabel}暗耗${other.position}爻${other.relative || ''}${other.branch}`, line: l.hiddenLine, targetRole: other.relative });
      }
    }

    if (l.changedLine?.branch) {
      const cLabel = `${l.position}爻變${l.changedLine.branch}${l.changedLine.relative ? `・${l.changedLine.relative}` : ''}`;
      const ruling = (changeRelations || []).find(r => r.position === l.position && r.type === '主從裁決');
      push({ kind: '值變', branches: [l.changedLine.branch], text: `${cLabel}值支`, line: l.changedLine, targetRole: l.changedLine.relative, ruling });
      if (BRANCH_CLASH[l.changedLine.branch]) push({ kind: '沖變', branches: [BRANCH_CLASH[l.changedLine.branch]], text: `沖${cLabel}`, line: l.changedLine, targetRole: l.changedLine.relative, ruling });
      // 變爻與其他明爻的比和／半刑／合邊
      for (const other of yaoList) {
        if (other.position === l.position || !other.branch) continue;
        if (other.branch === l.changedLine.branch) push({ kind: '變爻比和', branches: [other.branch], text: `${cLabel}比和${other.position}爻${other.stem || ''}${other.branch}`, line: l.changedLine, ruling });
        for (const pt of PUN_TRIOS) {
          if (pt.branches.includes(l.changedLine.branch) && pt.branches.includes(other.branch) && pt.branches.filter(b => b === l.changedLine.branch || b === other.branch).length >= 2) {
            const present = [...new Set([l.changedLine.branch, other.branch, ...yaoList.map(x => x.branch)])].filter(b => pt.branches.includes(b));
            if (present.length >= 2) push({ kind: '半刑', branches: pt.branches, text: `${cLabel}與${other.position}爻${other.branch}構成${pt.name}半刑`, line: l.changedLine, ruling });
          }
        }
      }
    }
  }

  if (monthBranch) {
    push({ kind: '值月建', branches: [monthBranch], text: `值月建${monthBranch}` });
    if (BRANCH_CLASH[monthBranch]) push({ kind: '沖月建', branches: [BRANCH_CLASH[monthBranch]], text: `沖月建${monthBranch}` });
  }
  for (const th of (Array.isArray(tripleHarmonies) ? tripleHarmonies : [])) {
    if (th.missing) {
      const miss = Array.isArray(th.missing) ? th.missing : [th.missing];
      for (const b of miss) push({ kind: '補三合缺支', branches: [b], text: `補${th.name}缺支${b}`, element: th.element });
    }
  }
  return edges;
}

/**
 * 單一流支評估（evaluateTransitBranch）：給定流日或流時地支，回傳全量事件與 RiskSign。
 * 六合／半合／三合不再硬判扶助：一律以 elementDirection() 判五行方向；
 * 命中主從裁決的變爻直接套用其終局（negative → risk）。
 */
export function evaluateTransitBranch({ branch, polarity = 'beneficial', useGod = null, yaoList = [], monthBranch = null, kongBranches = [], causalEdges = [], tripleHarmonies = [], changeRelations = [], isHour = false } = {}) {
  const edges = causalEdges.length ? causalEdges : buildCausalEdges({ yaoList, monthBranch, tripleHarmonies, changeRelations });
  // 單源激活閘門：一條邊必須其所有必需地支都被「本次流支 ∪ 本卦／伏神／變爻既有支」覆蓋才成立，
  // 且至少一端必須由本次流支提供；杜絕非主角時段誤吃到靜態配對邊。
  const staticBranches = new Set(yaoList.flatMap(l => [l.branch, l.hiddenLine?.branch, l.changedLine?.branch]).filter(Boolean));
  const relevant = edges.filter(e => {
    if (!Array.isArray(e.branches) || !e.branches.includes(branch)) return false;
    return e.branches.every(b => b === branch || staticBranches.has(b));
  });
  const notes = [];
  const riskTags = [];
  let riskScore = 0;
  let reliefScore = 0;
  const seen = new Set();
  // 同類合局事件（六合／半合／三合）淨方向聚合：避免同一時段同時輸出「助長風險」與「制壓風險・緩衝」
  const combineNet = { 六合: 0, 半合: 0, 三合: 0 };
  const add = (key, text, sign, tag = '') => {
    if (seen.has(key)) return;
    seen.add(key);
    notes.push(text);
    if (tag) riskTags.push(tag);
    if (sign > 0) riskScore += sign;
    else if (sign < 0) reliefScore += -sign;
  };

  for (const e of relevant) {
    const l = e.line;
    const role = l ? (l.isShi ? '世' : (l.isYing ? '應' : (l.relative || l.role || ''))) : '';
    // 單源契約：靜態配對邊只有在「兩端都與本次流支相關」時才成立。
    // 流支與該爻同支時，只允許單支邊（值支／自刑白名單），禁止把該爻在靜態表中的所有對象（酉／丑／亥）一併倒出。
    if (l && e.branches.length > 1) {
      if (!e.branches.includes(l.branch)) continue;
      if (l.branch === branch && e.branches.length !== 1) continue;
    }
    switch (e.kind) {
      case '伏神出伏': {
        if (polarity === 'risk' && l?.relative === '官鬼') {
          add(`hidden-emerge-${e.text}`, e.text, 1, '官鬼出伏・風險升溫');
        }
        break;
      }
      case '值': {
        const isVoid = l && ((l.states || []).includes('空') || (kongBranches || []).includes(l.branch));
        const fill = isVoid ? '（填實）' : '';
        add(`val-${e.text}`, `${e.text}${fill}`, 0);
        if (l) {
          const targetRole = l.role || (l.isShi ? '世' : '');
          const dir = elementDirection(BRANCH_ELEMENT[branch], BRANCH_ELEMENT[l.branch]);
          const sign = riskSignOf(dir, polarity, targetRole);
          if (dir && dir !== '比和' && (targetRole === '用神' || targetRole === '忌神' || targetRole === '世')) {
            add(`dir-${e.text}`, `${branch}${l.branch}${dir}${role}${l.position}爻${l.relative || ''}${l.branch}`, sign,
              sign > 0 ? (polarity === 'risk' ? `扶助${l.relative || '用神'}・風險升溫` : `生扶${l.relative || '用神'}`) : (polarity === 'risk' ? '洩耗／制壓風險・緩衝' : `洩耗${l.relative || '用神'}`));
          }
          if (l.isShi) add(`shi-${e.text}`, '', isVoid ? 2 : 0, isVoid ? '世填實' : '值世');
          if (l.role === '用神' && l.relative === '官鬼' && polarity === 'risk') add(`god-${e.text}`, '', 1, '值官');
          if (l.role === '用神' && l.relative === '官鬼' && dir === '比和' && (!l.isShi || isVoid)) {
            add(`god-same-${e.text}`, `${branch}${l.branch}比和助長${l.position}爻官鬼${l.branch}`, 0, '助長官鬼(比和)');
          }
        }
        break;
      }
      case '六沖': {
        // 單源閘門：只有「流支」施沖於「爻支」才成立；爻支自身的靜態沖 partner 绝不可反標為流時沖事件
        if (l && BRANCH_CLASH[branch] !== l.branch) break;
        add(`clash-${e.text}`, e.text, 0);
        if (l) {
          // 沖「被剋方」為壓力、沖「剋人方」為解厄：一律以五行方向對照目標爻角色
          const dir = elementDirection(BRANCH_ELEMENT[branch], l.element);
          const isCore = l.isShi || l.role === '用神';
          if (l.isShi) add(`clash-shi-${e.text}`, '', polarity === 'risk' ? 1 : 1, '沖世');
          if (l.role === '用神') add(`clash-god-${e.text}`, '', polarity === 'risk' ? -1 : 1, polarity === 'risk' ? '沖用神・緩衝' : '沖用神');
          if (l.role === '忌神') add(`clash-taboo-${e.text}`, '', polarity === 'risk' ? 1 : -1, polarity === 'risk' ? '沖解厄忌神・緩衝減弱' : '沖忌神');
          if (l.role === '原神') add(`clash-origin-${e.text}`, '', polarity === 'risk' ? -1 : 1, '沖原神');
          if (l.role === '仇神' && polarity === 'risk') {
            // 沖仇神（兄弟火）在 risk 下不代表解厄：流支水剋仇神火，水為官鬼之氣，反為風險加壓；
            // 且與「剋世」同源，不可在同一時段分列相反標籤。
            add(`clash-foe-${e.text}`, '', dir === '剋制' ? 1 : (dir === '生扶' ? -1 : 0), '沖仇神');
          } else if (l.role === '仇神') {
            add(`clash-foe-${e.text}`, '', 1, '沖仇神・解厄');
          }
          if (!isCore && !['忌神', '原神', '仇神'].includes(l.role) && l.relative === '官鬼') add(`clash-ghost-${e.text}`, '', polarity === 'risk' ? -1 : 1, '沖官鬼');
        }
        break;
      }
      case '相害': {
        if (l && BRANCH_HARM[branch] !== l.branch) break;
        add(`harm-${e.text}`, `${e.text}${l ? `（${role}${l.position}爻）` : ''}`, (l?.role === '用神' || l?.isShi || l?.role === '原神') ? 1 : 0, '相害');
        break;
      }
      case '六合': {
        if (l && BRANCH_COMBINE[branch] !== l.branch) break;
        const dir = l ? elementDirection(BRANCH_ELEMENT[branch], l.element) : null;
        const relParts = [dir === '生扶' ? '相生' : '', '六合', BRANCH_BREAK[branch] === l?.branch ? '相破' : ''].filter(Boolean).join('兼');
        const sign = l ? riskSignOf(dir, polarity, l.role || (l.isShi ? '世' : '')) : 0;
        combineNet['六合'] += sign;
        add(`comb-六合-${e.text}`, `${e.text}・${relParts || (dir ? `${dir}（非因合而扶助）` : '合絆')}`, 0, '六合');
        break;
      }
      case '半合':
      case '三合': {
        // 單源合局判定：缺支或旬空支參與一律不得標「成形X局」；五行方向一律由 elementDirection 推導
        const group = TRIAD_GROUPS.find(t => t.name === e.text.match(/(申子辰合水局|亥卯未合木局|寅午戌合火局|巳酉丑合金局)/)?.[0]);
        const formation = group
          ? resolveTriadFormation({ group, branch, presentBranches: yaoList.map(l => l.branch), voidBranches: kongBranches })
          : null;
        const godEl = useGod?.element || (useGod?.branch ? BRANCH_ELEMENT[useGod.branch] : null);
        const effectiveEl = formation
          ? (formation.isFormed ? formation.element : null)
          : (e.formed ? e.element : null);
        // 只有成形合局才以「合局五行 vs 用神五行」論方向；半合／拱合／空損以流支對實際爻支的五行生剋論，
        // 且一律標明缺支，杜絕「辰土涉申子辰合水局・比和」或「未土涉亥卯未合木局・洩耗（成形木局）」
        const dir = effectiveEl && godEl
          ? elementDirection(effectiveEl, godEl)
          : (l ? elementDirection(BRANCH_ELEMENT[branch], l.element) : null);
        const roleForSign = effectiveEl ? '用神' : (l ? (l.role || (l.isShi ? '世' : '')) : '');
        const sign = l ? riskSignOf(dir, polarity, roleForSign, effectiveEl ? '用神' : null) : 0;
        const isGen = dir === '生扶';
        const dirLabel = dir === '剋制' ? '受剋（剋制）' : (dir || '合絆');
        // 相生兼半合／相生兼三合：保留原本動詞複合表述，括號內由單源 formation.shape 標明成形／缺支／空損
        const relParts = [isGen ? '相生' : '', e.kind === '半合' ? '半合' : '', e.kind === '三合' ? '三合' : ''].filter(Boolean).join('兼');
        const shapeText = formation?.shape || (e.formed ? `成形${e.element}局` : '合局未成形');
        const dirText = `${relParts || dirLabel}（${shapeText}）`;
        combineNet[e.kind] += sign;
        add(`comb-${e.kind}-${e.text}`, `${e.text}・${dirText}`, sign,
          sign > 0 ? `${e.kind}助長風險` : (sign < 0 ? `${e.kind}洩耗／制壓風險・緩衝` : e.kind));
        break;
      }
      case '相破': {
        if (l && BRANCH_BREAK[branch] !== l.branch) break;
        const dir = l ? elementDirection(BRANCH_ELEMENT[branch], l.element) : null;
        add(`break-${e.text}`, `${e.text}${dir === '生扶' ? '・相生兼相破' : ''}`, (l?.role === '用神' || l?.isShi) ? 1 : 0, '相破');
        break;
      }
      case '三刑':
      case '自刑':
      case '半刑': {
        // 自刑硬綁白名單：僅 辰辰、午午、酉酉、亥亥；巳／申／戌遇同支屬值支並氣
        if (e.kind === '自刑' && !isRealSelfPenalty(branch)) break;
        // 缺支的刑局只能標半刑：完整三刑保留給湊齊三支（或明爻＋變爻＋伏神）者
        let kind = e.kind;
        if (kind === '三刑') {
          const present = [...new Set([branch, ...yaoList.flatMap(x => [x.branch, x.changedLine?.branch, x.hiddenLine?.branch]).filter(Boolean)])]
            .filter(b => e.branches.includes(b));
          if (present.length < 3) kind = '半刑';
        }
        const punVoid = [...new Set([...(e.voidFlags || []), ...(kongBranches || []).filter(b => e.branches.includes(b))])];
        const voidNote = punVoid.length ? `（參與支${punVoid.join('、')}落旬空／化空，刑力打折）` : '';
        const punNotes = kind === e.kind ? e.text : `${e.text}（缺支，僅半刑）`;
        const hitsCore = l && (l.role === '用神' || l.isShi || l.role === '原神');
        add(`pun-${kind}-${e.text}`, `${punNotes}（${kind}）${voidNote}`, hitsCore && l?.role !== '原神' ? (punVoid.length ? 0.5 : 1) : 0, kind);
        // 刑局同時生扶／剋制涉事爻的五行方向
        if (l) {
          const dir = elementDirection(BRANCH_ELEMENT[branch], l.element);
          if (dir === '生扶' && l.role === '原神') add(`pun-gen-${e.text}`, `${branch}生${l.position}爻原神${l.branch}`, polarity === 'risk' ? 1 : -1, '生原神');
          if (dir === '剋制' && l.role === '用神') add(`pun-ke-${e.text}`, `${branch}剋${l.position}爻用神${l.branch}`, polarity === 'risk' ? -1 : 1, '剋用神');
        }
        break;
      }
      case '日墓': {
        add(`tomb-${e.text}`, e.text, polarity === 'risk' ? -1 : 1, '入墓');
        break;
      }
      case '值變': {
        const clVoid = l && ((l.states || []).includes('化空') || (kongBranches || []).includes(l.branch));
        const rulingText = e.ruling ? `（${e.ruling.plainText}）` : '';
        add(`chg-${e.text}`, `${e.text}${clVoid ? '（化空・填實）' : ''}${rulingText}`, 0, e.ruling ? '主從裁決' : '');
        // 強制套用主從裁決：化絕／化墓為終局，不得因「回頭生」反向判為轉機
        if (e.ruling) {
          if (e.ruling.effect === 'negative') add(`chg-ruling-${e.text}`, '', polarity === 'risk' ? 1 : 1, '主從裁決・終局受制');
          else add(`chg-ruling-${e.text}`, '', 0, '主從裁決');
        }
        if (l?.relative === '官鬼') add(`chg-god-${e.text}`, '', 1, '值變官・風險升溫');
        break;
      }
      case '沖變': {
        add(`chg-clash-${e.text}`, e.text, e.ruling?.effect === 'negative' ? 1 : 0, e.ruling ? '沖變爻・主從裁決' : '沖變爻');
        break;
      }
      case '補三合缺支': {
        add(`sanhe-${e.text}`, e.text, polarity === 'risk' && e.element && useGod && GENERATES[e.element] === useGod.element ? -1 : 0, '補三合缺支');
        break;
      }
      case '伏神洩耗':
      case '伏神暗耗': {
        add(`hidden-${e.text}`, e.text, polarity === 'risk' ? 1 : -1, e.kind);
        break;
      }
      case '值月建': {
        add(`month-${e.text}`, e.text, 0);
        break;
      }
      case '沖月建': {
        add(`month-clash-${e.text}`, isHour ? `時沖月建${monthBranch}` : `日沖月建${monthBranch}`, 0);
        break;
      }
      case '變爻比和': {
        add(`var-same-${e.text}`, e.text, 0, '變爻比和');
        break;
      }
      default: break;
    }
  }

  // 流時額外補齊：對用神／副用神／仇神的五行剋制、半刑與三刑全支檢查
  if (isHour) {
    const hourGodEl = useGod?.element || (useGod?.branch ? BRANCH_ELEMENT[useGod.branch] : null);
    for (const l of yaoList) {
      if (!l.element || !l.branch) continue;
      // 剋制一律由五行方向判定（土剋水、木剋土…），不可限定流支與爻同五行
      const dir = elementDirection(BRANCH_ELEMENT[branch], l.element);
      if (dir === '剋制' && (l.role === '用神' || l.role === '原神' || l.role === '仇神' || l.role === '忌神' || l.isShi)) {
        const isCore = l.role === '用神' || l.isShi;
        const sign = isCore ? riskSignOf(dir, polarity, l.role === '用神' ? '用神' : '世') : (l.role === '原神' ? (polarity === 'risk' ? -1 : 1) : (polarity === 'risk' ? 1 : -1));
        // 仇神在 risk 下被流支剋制＝官鬼之氣加壓，與「剋世」同向，不得標為緩衝
        const keTag = l.isShi ? '剋世' : (l.role === '仇神' && polarity === 'risk' ? '剋仇神' : `剋${l.role}`);
        add(`hour-ke-${l.position}`, `${branch}${BRANCH_ELEMENT[branch]}剋制${l.position}爻${l.isShi ? '世' : l.role}${l.relative || ''}${l.branch}`, sign, keTag);
      }
      // 流時支與卦中爻五行同氣（比和）且該爻為用神：以用神五行立場判升溫；
      // 僅在無其他高訊號事件時補上比和助長（避免擠掉世填實／沖變爻／完整三刑）
      const godSame = l.role === '用神' && BRANCH_ELEMENT[branch] === l.element && branch === l.branch;
      if (godSame && polarity === 'risk' && !riskTags.some(t => /值官|世填實|沖變爻|完整三刑/.test(t))) {
        add(`hour-god-same-${l.position}`, `${branch}${l.branch}比和助長${l.position}爻官鬼`, 1, '助長官鬼(比和)');
      }
    }
    // 半刑：流時支與卦中一支同屬刑局（如寅巳、丑戌、戌未、巳申、申寅）
    const allPresentBranches = [...new Set(yaoList.flatMap(l => [l.branch, l.changedLine?.branch, l.hiddenLine?.branch]).filter(Boolean))];
    const halfPunDone = new Set();
    for (const pt of PUN_TRIOS) {
      if (!pt.branches.includes(branch)) continue;
      const withHour = [...new Set([branch, ...allPresentBranches])].filter(b => pt.branches.includes(b));
      if (withHour.length === 2) {
        const other = withHour.find(b => b !== branch);
        halfPunDone.add(pt.name);
        add(`hour-half-pun-${pt.name}-${other}`, `${branch}${other}構成${pt.name}半刑（${pt.branches.join('')}）`, 0.5, '半刑');
      }
    }
    for (const pt of PUN_TRIOS) {
      if (!pt.branches.includes(branch)) continue;
      const present = [...new Set([branch, ...allPresentBranches])].filter(b => pt.branches.includes(b));
      if (present.length >= 3) {
        const text = `${branch}與卦中${present.filter(b => b !== branch).join('、')}湊成完整${pt.name}（${pt.branches.join('')}三刑）`;
        add(`hour-full-pun-${pt.name}`, text, 1.5, '完整三刑');
      }
    }
    // 自刑：京房僅限 辰辰、午午、酉酉、亥亥 四組；未／申／戌遇同支屬值支並氣，不得標自刑
    if (isRealSelfPenalty(branch) && allPresentBranches.includes(branch)) {
      add(`hour-self-pun-${branch}`, `${branch}與卦中${branch}自刑`, 0, '自刑');
    }
    // 生原神（流時支五行生原神爻）：如 庚戌時 戌土生 3/4爻酉金原神
    const tEl2 = BRANCH_ELEMENT[branch];
    for (const l of yaoList) {
      if (l.role === '原神' && l.element && GENERATES[tEl2] === l.element) {
        add(`hour-gen-origin-${l.position}`, `${branch}${tEl2}生${l.position}爻原神${l.relative || ''}${l.branch}（${l.element}）`, polarity === 'risk' ? 1 : -1, '生原神');
      }
    }
    // 三合局檢查：統一由 resolveTriadFormation 判定成形／空損／半合／拱合，禁止流時另寫標籤邏輯
    for (const th of TRIAD_GROUPS) {
      if (!th.branches.includes(branch)) continue;
      const f = resolveTriadFormation({ group: th, branch, presentBranches: yaoList.map(l => l.branch), voidBranches: kongBranches });
      if (f.inTrio.length >= 2 && !f.isFormed) {
        const others = f.inTrio.filter(b => b !== branch);
        const text = `${branch}與卦中${others.join('、')}${f.shape}`;
        add(`hour-triad-${th.name}`, text, 0, f.isArched ? '拱合引動' : (f.isHalf ? '半合引動' : '合局空損'));
      }
    }
    // 相害：流時支與卦中任一爻相害（含伏神）；申落旬空之害記「化空」，不視為已落實
    for (const l of yaoList) {
      if (l.branch && BRANCH_HARM[branch] === l.branch) {
        const voidMark = kongBranches.includes(branch) ? '（流支落旬空）' : '';
        add(`hour-harm-${l.position}`, `${branch}${l.branch}相害${voidMark}（${l.position}爻${l.relative || ''}）`, (l.role === '原神' || l.role === '用神' || l.isShi) ? 1 : 0, '相害');
      }
    }
    for (const hl of yaoList.map(l => l.hiddenLine).filter(Boolean)) {
      if (hl.branch && BRANCH_HARM[branch] === hl.branch) {
        add(`hour-harm-hidden-${hl.branch}`, `${branch}${hl.branch}相害（伏神${hl.relative || ''}${hl.stem || ''}${hl.branch}）`, 0, '相害');
      }
    }
  }

  // 標籤優先級：值變官／官鬼出伏／值官／沖世／剋世等硬風險標籤（且風險分不為 0）不得被緩衝分數蓋成「走勢偏弱」
  const hasHardRiskTag = riskTags.some(t => /值變官|官鬼出伏|值官|沖世|剋世|完整三刑/.test(t));
  const isVoidFill = riskTags.some(t => /世填實/.test(t));
  const direction = (hasHardRiskTag && riskScore > 0)
    ? '風險升溫'
    : riskScore > reliefScore
    ? '風險升溫'
    : (reliefScore > riskScore
      ? (polarity === 'risk' ? (isVoidFill ? '雙向波動' : '風險緩解') : '走勢偏弱')
      : (riskTags.length ? '雙向波動' : '平緩'));
  const cleanTags = [...new Set(riskTags)].map(t => t.replace(/・風險升溫/g, '')).filter(Boolean);
  // 標籤瘦身：合局類同義標籤只留淨方向最高訊號者，並把清單壓到前 4 個關鍵詞
  const combineTags = cleanTags.filter(t => /^(六合|半合|三合)/.test(t));
  if (combineTags.length > 1) {
      const keep = combineTags.reduce((best, t) => {
      const netOf = (x) => combineNet[x.match(/^(六合|半合|三合)/)[1]] || 0;
      return Math.abs(netOf(t)) > Math.abs(netOf(best)) ? t : best;
    });
    for (const t of combineTags) if (t !== keep) cleanTags.splice(cleanTags.indexOf(t), 1);
  }
  // 已有「完整三刑」時，泛用的「三刑」屬同義重複，佔用高訊號名額
  if (cleanTags.includes('完整三刑')) {
    const dup = cleanTags.indexOf('三刑');
    if (dup >= 0) cleanTags.splice(dup, 1);
  }
  // 值官與值變官同屬「流支值用神」的重複表述，合併為單一「值官」
  if (cleanTags.includes('值官')) {
    const dup = cleanTags.indexOf('值變官');
    if (dup >= 0) cleanTags.splice(dup, 1);
  }
  const SOFT_TAGS = /^(六合|半合|三合|相破|變爻比和|半合引動|三合引動|合絆)$/;
  const SAME_QI_VALUE = 78;
  const tagWeight = (t) => {
    if (/完整三刑/.test(t)) return 100;
    if (/值變官|值官|沖世|剋世|沖用神|剋用神|扶助|助長/.test(t)) return /^助長官鬼\(比和\)$/.test(t) ? 79.5 : (/助長/.test(t) ? SAME_QI_VALUE : 80);
    if (/三刑|自刑|半刑|入墓|世填實|相害|剋忌神|剋原神|剋仇神|生原神|沖原神|沖仇神|沖變爻|解厄/.test(t)) return /生原神|剋原神|世填實/.test(t) ? 79 : 77;
    if (SOFT_TAGS.test(t)) return 10;
    return 40;
  };
  const prioritizedTags = [...cleanTags]
    .map((t, i) => ({ t, i, w: tagWeight(t) }))
    .sort((a, b) => b.w - a.w || a.i - b.i)
    .slice(0, 3)
    .map(x => x.t);
  return {
    branch,
    notes: [...new Set(notes.filter(Boolean))],
    riskTags: cleanTags,
    topTags: prioritizedTags,
    riskScore,
    reliefScore,
    netRiskScore: riskScore - reliefScore,
    riskDirection: direction,
    voidFlags: [...new Set((kongBranches || []).filter(b => notes.some(n => n.includes(b)) || relevant.some(e => e.voidFlags?.includes(b))))],
    direction,
    riskTag: prioritizedTags.length ? `${direction}（${prioritizedTags.join('・')}）` : '平緩',
    note: [...new Set(notes.filter(Boolean))].join('、') || '無明顯日變沖合'
  };
}
