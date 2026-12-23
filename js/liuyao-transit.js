/**
 * 流日／流時共用因果評估（causalEdges + evaluateTransitBranch）
 *
 * 設計目的：根治「六合／半合硬判扶助」與「流日、流時方向互打」兩大系統性漏洞。
 * 所有方向一律由「五行對用神之生／洩／剋／比和」判定；六合、半合、三合、相破
 * 只是修飾語，絕不翻轉五行方向。若動爻有「主從裁決」（如化絕／化墓優先於回頭生），
 * 命中該變爻之流日與流時強制套用其終局方向。
 */
import { BRANCH_ELEMENT } from './bazi.js';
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

/** 方向在避險（risk）與求成（beneficial）下的風險符號 */
export function riskSignOf(direction, polarity, targetRole = '') {
  if (!direction) return 0;
  // 對主用神：risk 時生扶／比和為升溫，洩耗／剋制為緩衝；beneficial 相反
  const isUseGodTarget = ['用神', '世', '用神持世'].includes(targetRole) || !targetRole;
  if (isUseGodTarget) {
    if (direction === '生扶' || direction === '比和') return polarity === 'risk' ? 1 : -1;
    if (direction === '洩耗' || direction === '剋制') return polarity === 'risk' ? -1 : 1;
    return 0;
  }
  // 忌神（解厄力）與用神方向相反
  if (targetRole === '忌神' || targetRole === '仇神') {
    if (direction === '生扶' || direction === '比和') return polarity === 'risk' ? -1 : 1;
    if (direction === '洩耗' || direction === '剋制') return polarity === 'risk' ? 1 : -1;
  }
  return 0;
}

/**
 * 建立單一 causalEdges 清單：涵蓋明爻、伏神、動變爻、月建、三刑、自刑、三合／半合／拱合、六害、相破
 * 供流日（buildDayEvents）與流時（buildUpcomingHours）共用，杜絕跨區漏列。
 */
export function buildCausalEdges({ yaoList = [], monthBranch = null, tripleHarmonies = [], changeRelations = [] } = {}) {
  const edges = [];
  const push = (edge) => edges.push(edge);
  const roleOf = (l) => (l.isShi ? '世' : (l.isYing ? '應' : (l.relative || '')));

  // 1. 明爻與伏神：值、沖、合、害、刑、三合半合、墓、剋制
  for (const l of yaoList) {
    const label = `${l.position}爻${roleOf(l)}${l.stem || ''}${l.branch}`;
    push({ kind: '值', branches: [l.branch], text: `${label}值支`, line: l, targetRole: l.role });
    if (BRANCH_CLASH[l.branch]) push({ kind: '六沖', branches: [l.branch, BRANCH_CLASH[l.branch]], text: `${label}逢沖${BRANCH_CLASH[l.branch]}`, line: l, targetRole: l.role });
    if (BRANCH_HARM[l.branch]) push({ kind: '相害', branches: [l.branch, BRANCH_HARM[l.branch]], text: `${label}逢${l.branch}${BRANCH_HARM[l.branch]}相害`, line: l, targetRole: l.role });
    if (BRANCH_COMBINE[l.branch]) push({ kind: '六合', branches: [l.branch, BRANCH_COMBINE[l.branch]], text: `${label}逢${l.branch}${BRANCH_COMBINE[l.branch]}六合`, line: l, targetRole: l.role });
    if (BRANCH_BREAK[l.branch]) push({ kind: '相破', branches: [l.branch, BRANCH_BREAK[l.branch]], text: `${label}逢${l.branch}${BRANCH_BREAK[l.branch]}相破`, line: l, targetRole: l.role });
    if (SELF_PUNISH.includes(l.branch)) push({ kind: '自刑', branches: [l.branch], text: `${label}逢${l.branch}${l.branch}自刑`, line: l, targetRole: l.role });
    for (const t of TRIAD_GROUPS) {
      if (!t.branches.includes(l.branch)) continue;
      push({ kind: '三合', branches: t.branches, text: `${label}涉${t.name}`, line: l, targetRole: l.role, element: t.element });
      const others = t.branches.filter(b => b !== l.branch);
      for (const o of others) {
        if (l.branch === t.mid || o === t.mid) {
          push({ kind: '半合', branches: [l.branch, o], text: `${label}與${o}半合${t.element}局（中神在內）`, line: l, targetRole: l.role, element: t.element });
        }
      }
    }
    for (const pt of PUN_TRIOS) {
      if (pt.branches.includes(l.branch)) {
        push({ kind: '三刑', branches: pt.branches, text: `${label}涉${pt.name}${pt.branches.join('')}`, line: l, targetRole: l.role });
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
  const relevant = edges.filter(e => e.branches.includes(branch));
  const notes = [];
  const riskTags = [];
  let riskScore = 0;
  let reliefScore = 0;
  const seen = new Set();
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
    switch (e.kind) {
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
          if (l.role === '用神' && l.relative === '官鬼' && dir === '比和') add(`god-same-${e.text}`, `${branch}${l.branch}比和助長${l.position}爻官鬼${l.branch}`, 1, '助長官鬼(比和)');
        }
        break;
      }
      case '六沖': {
        add(`clash-${e.text}`, e.text, 0);
        if (l) {
          // 沖「被剋方」為壓力、沖「剋人方」為解厄：一律以五行方向對照目標爻角色
          const dir = elementDirection(BRANCH_ELEMENT[branch], l.element);
          const isCore = l.isShi || l.role === '用神';
          if (l.isShi) add(`clash-shi-${e.text}`, '', polarity === 'risk' ? 1 : 1, '沖世');
          if (l.role === '用神') add(`clash-god-${e.text}`, '', polarity === 'risk' ? -1 : 1, polarity === 'risk' ? '沖用神・緩衝' : '沖用神');
          if (l.role === '忌神') add(`clash-taboo-${e.text}`, '', polarity === 'risk' ? 1 : -1, polarity === 'risk' ? '沖解厄忌神・緩衝減弱' : '沖忌神');
          if (l.role === '原神') add(`clash-origin-${e.text}`, '', polarity === 'risk' ? -1 : 1, '沖原神');
          if (l.role === '仇神') add(`clash-foe-${e.text}`, '', polarity === 'risk' ? (dir === '剋制' ? -1 : 1) : 1, polarity === 'risk' ? '沖仇神' : '沖仇神・解厄');
          if (!isCore && !['忌神', '原神', '仇神'].includes(l.role) && l.relative === '官鬼') add(`clash-ghost-${e.text}`, '', polarity === 'risk' ? -1 : 1, '沖官鬼');
        }
        break;
      }
      case '相害': {
        add(`harm-${e.text}`, `${e.text}${l ? `（${role}${l.position}爻）` : ''}`, (l?.role === '用神' || l?.isShi || l?.role === '原神') ? 1 : 0, '相害');
        break;
      }
      case '六合':
      case '半合':
      case '三合': {
        // 關鍵修正：六合／半合／三合不得以「合」字直接判扶助，必須回到五行生洩；
        // 但六親標註仍保留「相生兼六合／相生兼半合／相生兼相破」的可讀組合，避免退化為單一「六合」。
        const dir = elementDirection(BRANCH_ELEMENT[branch], l?.element);
        const sign = l ? riskSignOf(dir, polarity, l.role || (l.isShi ? '世' : '')) : 0;
        const isGen = dir === '生扶';
        const relParts = [
          isGen ? '相生' : '',
          e.kind === '六合' ? '六合' : '',
          e.kind === '半合' ? '半合' : '',
          BRANCH_BREAK[branch] === l?.branch ? '相破' : ''
        ].filter(Boolean).join('兼');
        const dirText = relParts || (dir ? `${dir}（非因合而扶助）` : '合絆');
        add(`comb-${e.kind}-${e.text}`, `${e.text}・${dirText}`, sign,
          sign > 0 ? `${e.kind}助長風險` : (sign < 0 ? `${e.kind}洩耗／制壓風險・緩衝` : e.kind));
        break;
      }
      case '相破': {
        const dir = l ? elementDirection(BRANCH_ELEMENT[branch], l.element) : null;
        add(`break-${e.text}`, `${e.text}${dir === '生扶' ? '・相生兼相破' : ''}`, (l?.role === '用神' || l?.isShi) ? 1 : 0, '相破');
        break;
      }
      case '三刑':
      case '自刑':
      case '半刑': {
        // 三刑／自刑以動盪刑耗論（不直接等同于生扶用神）；僅在命中用神或世爻時計入風險波動
        const punNotes = e.text;
        const hitsCore = l && (l.role === '用神' || l.isShi || l.role === '原神');
        add(`pun-${e.kind}-${e.text}`, `${punNotes}（${e.kind}）`, hitsCore && l?.role !== '原神' ? 1 : 0, e.kind);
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
    const tEl = BRANCH_ELEMENT[branch];
    for (const l of yaoList) {
      if (!l.element || !l.branch) continue;
      // 剋制一律由五行方向判定（土剋水、木剋土…），不可限定流支與爻同五行
      const dir = elementDirection(tEl, l.element);
      if (dir === '剋制' && (l.role === '用神' || l.role === '原神' || l.role === '仇神' || l.role === '忌神' || l.isShi)) {
        const isCore = l.role === '用神' || l.isShi;
        const sign = isCore ? riskSignOf(dir, polarity, l.role === '用神' ? '用神' : '世') : (l.role === '原神' ? (polarity === 'risk' ? -1 : 1) : (polarity === 'risk' ? 1 : -1));
        add(`hour-ke-${l.position}`, `${branch}${tEl}剋制${l.position}爻${l.isShi ? '世' : l.role}${l.relative || ''}${l.branch}`, sign, `剋${l.isShi ? '世' : l.role}`);
      }
    }
    // 半刑：流時支與卦中一支同屬刑局（如寅巳、丑戌、戌未、巳申、申寅）
    const allPresentBranches = [...new Set(yaoList.flatMap(l => [l.branch, l.changedLine?.branch, l.hiddenLine?.branch]).filter(Boolean))];
    for (const pt of PUN_TRIOS) {
      if (!pt.branches.includes(branch)) continue;
      const withHour = [...new Set([branch, ...allPresentBranches])].filter(b => pt.branches.includes(b));
      if (withHour.length === 2) {
        const other = withHour.find(b => b !== branch);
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
    // 自刑：流時支與卦中同支
    if (allPresentBranches.includes(branch)) {
      add(`hour-self-pun-${branch}`, `${branch}與卦中${branch}自刑`, 0, '自刑');
    }
    // 生原神（流時支五行生原神爻）：如 庚戌時 戌土生 3/4爻酉金原神
    const tEl2 = BRANCH_ELEMENT[branch];
    for (const l of yaoList) {
      if (l.role === '原神' && l.element && GENERATES[tEl2] === l.element) {
        add(`hour-gen-origin-${l.position}`, `${branch}${tEl2}生${l.position}爻原神${l.relative || ''}${l.branch}（${l.element}）`, polarity === 'risk' ? 1 : -1, '生原神');
      }
    }
    // 三合局檢查：流時支補足或引動
    for (const th of TRIAD_GROUPS) {
      if (!th.branches.includes(branch)) continue;
      const present = [...new Set([branch, ...yaoList.map(l => l.branch).filter(Boolean)])].filter(b => th.branches.includes(b));
      if (present.length >= 2) {
        const isMid = branch === th.mid;
        const text = `${branch}與卦中${present.filter(b => b !== branch).join('、')}${present.length === 3 ? `成${th.name}` : `${isMid ? '半合' : '拱合'}${th.element}局${isMid ? '（中神在內）' : '（缺中神）'}`}`;
        add(`hour-triad-${th.name}`, text, 0, present.length === 3 ? '三合引動' : '半合引動');
      }
    }
    // 相害：流時支與卦中任一爻相害
    for (const l of yaoList) {
      if (l.branch && BRANCH_HARM[branch] === l.branch) {
        add(`hour-harm-${l.position}`, `${branch}${l.branch}相害（${l.position}爻${l.relative || ''}）`, (l.role === '原神' || l.role === '用神' || l.isShi) ? 1 : 0, '相害');
      }
    }
  }

  // 標籤優先級：值變官／值官／沖世等硬風險標籤（且風險分不為 0）不得被緩衝分數蓋成「走勢偏弱」
  const hasHardRiskTag = riskTags.some(t => /值變官|值官|沖世|完整三刑/.test(t));
  const direction = (hasHardRiskTag && riskScore > 0)
    ? '風險升溫'
    : riskScore > reliefScore
    ? '風險升溫'
    : (reliefScore > riskScore
      ? (polarity === 'risk' ? '風險緩解' : '走勢偏弱')
      : (riskTags.length ? '雙向波動' : '平緩'));
  const cleanTags = [...new Set(riskTags)].map(t => t.replace(/・風險升溫/g, '')).filter(Boolean);
  return {
    branch,
    notes: [...new Set(notes.filter(Boolean))],
    riskTags: cleanTags,
    riskScore,
    reliefScore,
    direction,
    riskTag: cleanTags.length ? `${direction}（${cleanTags.join('・')}）` : '平緩',
    note: [...new Set(notes.filter(Boolean))].join('、') || '無明顯日變沖合'
  };
}
