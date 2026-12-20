/**
 * v5.0 六爻核心引擎（純排盤層）
 *
 * 職責範圍（純函式、無副作用）：
 * - 京房八宮卦序、納甲干支、六親六獸、世應定位
 * - 旬空推算、四柱（tyme4ts）節氣定月建、23:00 晚子時換日
 * - 變爻推算（變爻六親一律以「本卦宮五行」計算）
 * - 飛伏神（取本宮首卦八純卦對應爻位）
 * - 地支六沖／六合／三合生剋基礎表
 *
 * 設計原則：所有判定皆為確定性純函式，無 Math.random、無 DOM、無網路。
 */

import { SolarDay, SolarTime } from 'tyme4ts';

// ===== 基礎常數 =====
export const EARTH_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
export const HEAVEN_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];

/** 五行相生 */
export const GENERATES = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
/** 五行相剋 */
export const OVERCOMES = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

/** 地支五行 */
export const BRANCH_ELEMENT = {
  子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火',
  午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水'
};

/** 天干五行 */
export const STEM_ELEMENT = {
  甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土',
  己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水'
};

/** 地支索引（子0 丑1 … 亥11） */
export const BRANCH_ORDER = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

/**
 * 依「起柱干支」推算任意天數偏移後的干支（60 甲子循環）。
 * 日辰層專用：明日＋1、應期＋N 一律以此為準，禁止各區塊自行推算而互相矛盾。
 * @param {string} ganZhi 基準干支（例：己巳）
 * @param {number} offset 天數偏移（可為負）
 * @returns {{stem: string, branch: string, ganZhi: string}|null}
 */
export function shiftGanZhi(ganZhi, offset = 0) {
  if (typeof ganZhi !== 'string' || ganZhi.length < 2) return null;
  const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  const si = STEMS.indexOf(ganZhi[0]);
  const bi = BRANCH_ORDER.indexOf(ganZhi[1]);
  if (si < 0 || bi < 0) return null;
  const s = STEMS[((si + offset) % 10 + 10) % 10];
  const b = BRANCH_ORDER[((bi + offset) % 12 + 12) % 12];
  return { stem: s, branch: b, ganZhi: `${s}${b}` };
}

/** 地支六沖（完整 6 組） */
export const BRANCH_CLASH = {
  子: '午', 午: '子',
  丑: '未', 未: '丑',
  寅: '申', 申: '寅',
  卯: '酉', 酉: '卯',
  辰: '戌', 戌: '辰',
  巳: '亥', 亥: '巳'
};

/** 地支六合（完整 6 組） */
export const BRANCH_COMBINE = {
  子: '丑', 丑: '子',
  寅: '亥', 亥: '寅',
  卯: '戌', 戌: '卯',
  辰: '酉', 酉: '辰',
  巳: '申', 申: '巳',
  午: '未', 未: '午'
};

/** 地支六害／相穿（完整 6 組） */
export const BRANCH_HARM = {
  子: '未', 未: '子',
  丑: '午', 午: '丑',
  寅: '巳', 巳: '寅',
  卯: '辰', 辰: '卯',
  申: '亥', 亥: '申',
  酉: '戌', 戌: '酉'
};

/** 地支三合局 */
export const BRANCH_TRIPLE = [
  { branches: ['申', '子', '辰'], element: '水', name: '申子辰合水局' },
  { branches: ['亥', '卯', '未'], element: '木', name: '亥卯未合木局' },
  { branches: ['寅', '午', '戌'], element: '火', name: '寅午戌合火局' },
  { branches: ['巳', '酉', '丑'], element: '金', name: '巳酉丑合金局' }
];

/** 化進神（地支） */
export const BRANCH_PROGRESS = {
  亥: '子', 寅: '卯', 巳: '午', 申: '酉',
  丑: '辰', 辰: '未', 未: '戌', 戌: '丑'
};

/** 化退神（地支） */
export const BRANCH_REGRESS = {
  子: '亥', 卯: '寅', 午: '巳', 酉: '申',
  辰: '丑', 未: '辰', 戌: '未', 丑: '戌'
};

/** 化墓（五行之墓） */
export const ELEMENT_TOMB = { 木: '未', 火: '戌', 土: '戌', 金: '丑', 水: '辰' };
/** 化絕（五行絕地） */
export const ELEMENT_EXTINCT = { 木: '申', 火: '亥', 金: '寅', 水: '巳', 土: '巳' };

// ===== 京房八純卦納甲表 =====
export const NAJIA_TRIGRAMS = {
  乾: {
    yin: false, element: '金',
    inner: [['甲', '子'], ['甲', '寅'], ['甲', '辰']],
    outer: [['壬', '午'], ['壬', '申'], ['壬', '戌']]
  },
  坎: {
    yin: false, element: '水',
    inner: [['戊', '寅'], ['戊', '辰'], ['戊', '午']],
    outer: [['戊', '申'], ['戊', '戌'], ['戊', '子']]
  },
  艮: {
    yin: false, element: '土',
    inner: [['丙', '辰'], ['丙', '午'], ['丙', '申']],
    outer: [['丙', '戌'], ['丙', '子'], ['丙', '寅']]
  },
  震: {
    yin: false, element: '木',
    inner: [['庚', '子'], ['庚', '寅'], ['庚', '辰']],
    outer: [['庚', '午'], ['庚', '申'], ['庚', '戌']]
  },
  巽: {
    yin: true, element: '木',
    inner: [['辛', '丑'], ['辛', '亥'], ['辛', '酉']],
    outer: [['辛', '未'], ['辛', '巳'], ['辛', '卯']]
  },
  離: {
    yin: true, element: '火',
    inner: [['己', '卯'], ['己', '丑'], ['己', '亥']],
    outer: [['己', '酉'], ['己', '未'], ['己', '巳']]
  },
  坤: {
    yin: true, element: '土',
    inner: [['乙', '未'], ['乙', '巳'], ['乙', '卯']],
    outer: [['癸', '丑'], ['癸', '亥'], ['癸', '酉']]
  },
  兌: {
    yin: true, element: '金',
    inner: [['丁', '巳'], ['丁', '卯'], ['丁', '丑']],
    outer: [['丁', '亥'], ['丁', '酉'], ['丁', '未']]
  }
};

// ===== 京房八宮卦序 =====
export const EIGHT_PALACES = [
  {
    palace: '乾', element: '金', trigram: '乾',
    hexagrams: [
      { name: '乾為天', type: '本宮', shi: 6 },
      { name: '天風姤', type: '一世', shi: 1 },
      { name: '天山遯', type: '二世', shi: 2 },
      { name: '天地否', type: '三世', shi: 3 },
      { name: '風地觀', type: '四世', shi: 4 },
      { name: '山地剝', type: '五世', shi: 5 },
      { name: '火地晉', type: '游魂', shi: 4 },
      { name: '火天大有', type: '歸魂', shi: 3 }
    ]
  },
  {
    palace: '坎', element: '水', trigram: '坎',
    hexagrams: [
      { name: '坎為水', type: '本宮', shi: 6 },
      { name: '水澤節', type: '一世', shi: 1 },
      { name: '水雷屯', type: '二世', shi: 2 },
      { name: '水火既濟', type: '三世', shi: 3 },
      { name: '澤火革', type: '四世', shi: 4 },
      { name: '雷火豐', type: '五世', shi: 5 },
      { name: '地火明夷', type: '游魂', shi: 4 },
      { name: '地水師', type: '歸魂', shi: 3 }
    ]
  },
  {
    palace: '艮', element: '土', trigram: '艮',
    hexagrams: [
      { name: '艮為山', type: '本宮', shi: 6 },
      { name: '山火賁', type: '一世', shi: 1 },
      { name: '山天大畜', type: '二世', shi: 2 },
      { name: '山澤損', type: '三世', shi: 3 },
      { name: '火澤睽', type: '四世', shi: 4 },
      { name: '天澤履', type: '五世', shi: 5 },
      { name: '風澤中孚', type: '游魂', shi: 4 },
      { name: '風山漸', type: '歸魂', shi: 3 }
    ]
  },
  {
    palace: '震', element: '木', trigram: '震',
    hexagrams: [
      { name: '震為雷', type: '本宮', shi: 6 },
      { name: '雷地豫', type: '一世', shi: 1 },
      { name: '雷水解', type: '二世', shi: 2 },
      { name: '雷風恆', type: '三世', shi: 3 },
      { name: '地風升', type: '四世', shi: 4 },
      { name: '水風井', type: '五世', shi: 5 },
      { name: '澤風大過', type: '游魂', shi: 4 },
      { name: '澤雷隨', type: '歸魂', shi: 3 }
    ]
  },
  {
    palace: '巽', element: '木', trigram: '巽',
    hexagrams: [
      { name: '巽為風', type: '本宮', shi: 6 },
      { name: '風天小畜', type: '一世', shi: 1 },
      { name: '風火家人', type: '二世', shi: 2 },
      { name: '風雷益', type: '三世', shi: 3 },
      { name: '天雷無妄', type: '四世', shi: 4 },
      { name: '火雷噬嗑', type: '五世', shi: 5 },
      { name: '山雷頤', type: '游魂', shi: 4 },
      { name: '山風蠱', type: '歸魂', shi: 3 }
    ]
  },
  {
    palace: '離', element: '火', trigram: '離',
    hexagrams: [
      { name: '離為火', type: '本宮', shi: 6 },
      { name: '火山旅', type: '一世', shi: 1 },
      { name: '火風鼎', type: '二世', shi: 2 },
      { name: '火水未濟', type: '三世', shi: 3 },
      { name: '山水蒙', type: '四世', shi: 4 },
      { name: '風水渙', type: '五世', shi: 5 },
      { name: '天水訟', type: '游魂', shi: 4 },
      { name: '天火同人', type: '歸魂', shi: 3 }
    ]
  },
  {
    palace: '坤', element: '土', trigram: '坤',
    hexagrams: [
      { name: '坤為地', type: '本宮', shi: 6 },
      { name: '地雷復', type: '一世', shi: 1 },
      { name: '地澤臨', type: '二世', shi: 2 },
      { name: '地天泰', type: '三世', shi: 3 },
      { name: '雷天大壯', type: '四世', shi: 4 },
      { name: '澤天夬', type: '五世', shi: 5 },
      { name: '水天需', type: '游魂', shi: 4 },
      { name: '水地比', type: '歸魂', shi: 3 }
    ]
  },
  {
    palace: '兌', element: '金', trigram: '兌',
    hexagrams: [
      { name: '兌為澤', type: '本宮', shi: 6 },
      { name: '澤水困', type: '一世', shi: 1 },
      { name: '澤地萃', type: '二世', shi: 2 },
      { name: '澤山咸', type: '三世', shi: 3 },
      { name: '水山蹇', type: '四世', shi: 4 },
      { name: '地山謙', type: '五世', shi: 5 },
      { name: '雷山小過', type: '游魂', shi: 4 },
      { name: '雷澤歸妹', type: '歸魂', shi: 3 }
    ]
  }
];

/** 卦名索引 */
export const PALACE_INDEX = new Map();
for (const p of EIGHT_PALACES) {
  for (const h of p.hexagrams) {
    PALACE_INDEX.set(h.name, { palace: p.palace, element: p.element, ...h });
  }
}

/** 卦名首字（純卦用，如「乾為天」首字「乾」）→ 八卦 */
const TRIGRAM_NAMES = {
  乾: '乾', 兌: '兌', 離: '離', 震: '震', 巽: '巽', 坎: '坎', 艮: '艮', 坤: '坤'
};

/** 卦名的兩字簡稱 → 八卦（如「天風姤」的「天」「風」） */
const NAME_TO_TRIGRAM = {
  天: '乾', 澤: '兌', 火: '離', 雷: '震', 風: '巽', 水: '坎', 山: '艮', 地: '坤'
};

const SIX_BEAST_STARTS = {
  甲: '青龍', 乙: '青龍', 丙: '朱雀', 丁: '朱雀', 戊: '勾陳',
  己: '螣蛇', 庚: '白虎', 辛: '白虎', 壬: '玄武', 癸: '玄武'
};
const SIX_BEAST_ORDER = ['青龍', '朱雀', '勾陳', '螣蛇', '白虎', '玄武'];

/**
 * 解析卦名為上下卦
 * @param {string} name
 * @returns {{upper: string|undefined, lower: string|undefined}}
 */
export function parseTrigrams(name) {
  if (!name || typeof name !== 'string') return { upper: undefined, lower: undefined };

  if (name.includes('為')) {
    const t = TRIGRAM_NAMES[name[0]] || NAME_TO_TRIGRAM[name[0]];
    return { upper: t, lower: t };
  }

  const c1 = name[0];
  const c2 = name[1];
  if (NAME_TO_TRIGRAM[c1] && NAME_TO_TRIGRAM[c2]) {
    return { upper: NAME_TO_TRIGRAM[c1], lower: NAME_TO_TRIGRAM[c2] };
  }

  const c4 = name[3];
  if (NAME_TO_TRIGRAM[c2] && NAME_TO_TRIGRAM[c4]) {
    return { upper: NAME_TO_TRIGRAM[c2], lower: NAME_TO_TRIGRAM[c4] };
  }

  return { upper: undefined, lower: undefined };
}

/**
 * 六親判定：以宮卦五行為「我」，依生剋定六親
 * @param {string} palaceElement 宮卦五行
 * @param {string} branch 地支
 * @returns {string}
 */
export function getSixRelative(palaceElement, branch) {
  const el = BRANCH_ELEMENT[branch];
  const me = palaceElement;
  if (!el || !me) return '兄弟';
  if (el === me) return '兄弟';
  if (GENERATES[el] === me) return '父母';
  if (GENERATES[me] === el) return '子孫';
  if (OVERCOMES[el] === me) return '官鬼';
  if (OVERCOMES[me] === el) return '妻財';
  return '兄弟';
}

/**
 * 六獸（依日干起，由初爻往上排）
 * @param {string} dayStem
 * @returns {string[]}
 */
export function getSixBeasts(dayStem) {
  const start = SIX_BEAST_STARTS[dayStem] || '青龍';
  const startIdx = SIX_BEAST_ORDER.indexOf(start);
  const result = [];
  for (let i = 0; i < 6; i += 1) {
    result.push(SIX_BEAST_ORDER[(startIdx + i) % 6]);
  }
  return result;
}

/**
 * 旬空（空亡）推算
 * @param {string} dayGanZhi
 * @returns {string[]}
 */
export function getXunKong(dayGanZhi) {
  if (!dayGanZhi || typeof dayGanZhi !== 'string') return [];
  const gan = HEAVEN_STEMS.indexOf(dayGanZhi[0]);
  const zhi = EARTH_BRANCHES.indexOf(dayGanZhi[1]);
  if (gan < 0 || zhi < 0) return [];

  const xunStartZhi = (zhi - gan + 12) % 12;
  const voidStart = (xunStartZhi + 10) % 12;
  return [EARTH_BRANCHES[voidStart], EARTH_BRANCHES[(voidStart + 1) % 12]];
}

/**
 * 旬名
 * @param {string} dayGanZhi
 * @returns {string}
 */
export function getXunName(dayGanZhi) {
  if (!dayGanZhi || typeof dayGanZhi !== 'string') return '';
  const gan = HEAVEN_STEMS.indexOf(dayGanZhi[0]);
  const zhi = EARTH_BRANCHES.indexOf(dayGanZhi[1]);
  if (gan < 0 || zhi < 0) return '';
  const xunStart = (zhi - gan + 12) % 12;
  return `${HEAVEN_STEMS[0]}${EARTH_BRANCHES[xunStart]}旬`;
}

/**
 * 應爻位置：世爻相隔三位
 * @param {number} shi
 * @returns {number}
 */
export function getYingPosition(shi) {
  const map = { 1: 4, 2: 5, 3: 6, 4: 1, 5: 2, 6: 3 };
  return map[shi] || ((shi + 3 - 1) % 6) + 1;
}

/**
 * 銅錢搖卦（三枚）
 * @param {number[]} coins
 * @returns {{yang:boolean, value:number, sum:number}}
 */
export function castCoin(coins) {
  const sum = coins.reduce((a, b) => a + b, 0);
  let yang;
  let value;
  if (sum === 6) { yang = true; value = 9; }
  else if (sum === 5) { yang = true; value = 7; }
  else if (sum === 4) { yang = false; value = 8; }
  else { yang = false; value = 6; }
  return { yang, value, sum };
}

/**
 * 隨機產生三枚銅錢
 * @returns {number[]}
 */
export function rollCoins() {
  return [1, 2, 3].map(() => (Math.random() < 0.5 ? 1 : 2));
}

// ==========================================================================
// v5.2 V52-1｜4 合 1 起卦（銅錢／三數／時間／手動）
// ==========================================================================

/**
 * 三數起卦（梅花易數正統法）
 *
 * 規則：
 *  - 第一數 n1 → 除 8 取餘數得「下卦」（餘 0 為坤）
 *  - 第二數 n2 → 除 8 取餘數得「上卦」（餘 0 為坤）
 *  - 第三數 n3 → 除 6 取餘數得「動爻」（餘 0 為第六爻）
 *
 * @param {number} n1 第一數（1–999）
 * @param {number} n2 第二數（1–999）
 * @param {number} n3 第三數（1–999）
 * @returns {{ lines: boolean[], movingLines: number[], method: string }|null}
 */
export function castByThreeNumbers(n1, n2, n3) {
  const nums = [n1, n2, n3];
  for (const n of nums) {
    if (!Number.isInteger(n) || n < 1 || n > 999) return null;
  }

  // 三數起卦之上卦下卦對應表（餘數 → 卦）
  const TRIGRAM_BY_MOD8 = {
    0: '坤', 1: '震', 2: '坎', 3: '艮', 4: '巽', 5: '離', 6: '兌', 7: '乾'
  };
  // 動爻：除 6 取餘，餘 0 為上爻（第六爻）
  const LINE_BY_MOD6 = { 0: 6, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 };

  const lowerTrigram = TRIGRAM_BY_MOD8[n1 % 8];
  const upperTrigram = TRIGRAM_BY_MOD8[n2 % 8];
  const movingPosition = LINE_BY_MOD6[n3 % 6];

  // 八卦 → 三爻（初爻在下）
  const TRIGRAM_BITS = {
    乾: [1, 1, 1], 兌: [1, 1, 0], 離: [1, 0, 1], 震: [1, 0, 0],
    巽: [0, 1, 1], 坎: [0, 1, 0], 艮: [0, 0, 1], 坤: [0, 0, 0]
  };

  const lowerBits = TRIGRAM_BITS[lowerTrigram];
  const upperBits = TRIGRAM_BITS[upperTrigram];

  // lines 索引 0 = 初爻 → 下卦三爻在前
  const lines = [...lowerBits, ...upperBits];

  return {
    lines,
    movingLines: [movingPosition],
    method: '三數起卦',
    detail: {
      numbers: [n1, n2, n3],
      lowerTrigram,
      upperTrigram,
      movingPosition,
      plainText: `以 ${n1}、${n2}、${n3} 三數起卦：${n1}÷8 餘 ${n1 % 8} 得下卦${lowerTrigram}，${n2}÷8 餘 ${n2 % 8} 得上卦${upperTrigram}，${n3}÷6 餘 ${n3 % 6} 得第${movingPosition}爻動。`
    }
  };
}

/**
 * 時間起卦（梅花易數正統法）
 *
 * 規則（以年支數＋月＋日為準）：
 *  - 上卦 =（年支數 + 月 + 日）÷ 8 取餘（餘 0 為坤）
 *  - 下卦 =（年支數 + 月 + 日 + 時支數）÷ 8 取餘（餘 0 為坤）
 *  - 動爻 =（年支數 + 月 + 日 + 時支數）÷ 6 取餘（餘 0 為第六爻）
 *
 * 註：23:00 晚子時之「日」已換為隔日之子日，由 `getFourPillars` 處理。
 *
 * @param {object} time
 * @param {number} time.year
 * @param {number} time.month
 * @param {number} time.day
 * @param {number} time.hour
 * @returns {{ lines: boolean[], movingLines: number[], method: string }|null}
 */
export function castByTime(time = {}) {
  const { year, month, day, hour } = time;
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day) || !Number.isInteger(hour)) {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23) return null;

  const pillars = getFourPillars(year, month, day, hour);
  if (!pillars) return null;

  const yearBranch = pillars.yearBranch;
  const dayBranch = pillars.dayBranch;
  const hourBranch = pillars.hourBranch;

  // 地支序數（子=1 … 亥=12）
  const BRANCH_ORDER = { 子: 1, 丑: 2, 寅: 3, 卯: 4, 辰: 5, 巳: 6, 午: 7, 未: 8, 申: 9, 酉: 10, 戌: 11, 亥: 12 };
  const yearNum = BRANCH_ORDER[yearBranch] || 0;
  const hourNum = BRANCH_ORDER[hourBranch] || 0;

  const TRIGRAM_BY_MOD8 = {
    0: '坤', 1: '震', 2: '坎', 3: '艮', 4: '巽', 5: '離', 6: '兌', 7: '乾'
  };
  const LINE_BY_MOD6 = { 0: 6, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 };
  const TRIGRAM_BITS = {
    乾: [1, 1, 1], 兌: [1, 1, 0], 離: [1, 0, 1], 震: [1, 0, 0],
    巽: [0, 1, 1], 坎: [0, 1, 0], 艮: [0, 0, 1], 坤: [0, 0, 0]
  };

  const upperSum = yearNum + month + day;
  const lowerSum = yearNum + month + day + hourNum;

  const upperTrigram = TRIGRAM_BY_MOD8[upperSum % 8];
  const lowerTrigram = TRIGRAM_BY_MOD8[lowerSum % 8];
  const movingPosition = LINE_BY_MOD6[lowerSum % 6];

  const lines = [...TRIGRAM_BITS[lowerTrigram], ...TRIGRAM_BITS[upperTrigram]];

  return {
    lines,
    movingLines: [movingPosition],
    method: '時間起卦',
    detail: {
      yearBranch,
      dayBranch,
      hourBranch,
      upperTrigram,
      lowerTrigram,
      movingPosition,
      isLateZiHour: Boolean(pillars.isLateZiHour),
      plainText: `以 ${year}年${month}月${day}日${hour}時起卦（${yearGanZhiText(pillars.yearGanZhi)}年 ${pillars.monthGanZhi}月 ${pillars.dayGanZhi}日 ${pillars.hourGanZhi}時）：${upperSum}÷8 餘 ${upperSum % 8} 得上卦${upperTrigram}，${lowerSum}÷8 餘 ${lowerSum % 8} 得下卦${lowerTrigram}，${lowerSum}÷6 餘 ${lowerSum % 6} 得第${movingPosition}爻動。`
    }
  };
}

/**
 * 手動真銅錢起卦
 *
 * 使用者輸入六爻的真實銅錢結果（6/7/8/9）：
 *  - 6 = 老陰 ×（陰爻・動）
 *  - 7 = 少陽 —（陽爻・靜）
 *  - 8 = 少陰 --（陰爻・靜）
 *  - 9 = 老陽 ○（陽爻・動）
 *
 * @param {number[]} values6 六爻的銅錢值（由初爻至上爻）
 * @returns {{ lines: boolean[], movingLines: number[], method: string }|null}
 */
export function castByManualValues(values6) {
  if (!Array.isArray(values6) || values6.length !== 6) return null;

  const lines = [];
  const movingLines = [];
  const coinRecords = [];

  for (let i = 0; i < 6; i += 1) {
    const v = values6[i];
    if (![6, 7, 8, 9].includes(v)) return null;

    const yang = v === 7 || v === 9;
    const isMoving = v === 6 || v === 9;

    lines.push(yang);
    if (isMoving) movingLines.push(i + 1);
    coinRecords.push({
      yang,
      value: v,
      sum: v,
      manual: true,
      label: v === 6 ? '老陰 ×' : (v === 9 ? '老陽 ○' : (v === 7 ? '少陽 —' : '少陰 --'))
    });
  }

  return {
    lines,
    movingLines,
    coinRecords,
    method: '手動真銅錢',
    detail: {
      values: [...values6],
      plainText: `以手動輸入的真銅錢結果起卦（${values6.map(v => (v === 6 ? '老陰×' : (v === 9 ? '老陽○' : (v === 7 ? '少陽—' : '少陰--')))).join('、')}）。`
    }
  };
}

/**
 * 產生三個隨機數（1–999）供「隨機三數起卦」使用
 * @returns {number[]}
 */
export function rollThreeNumbers() {
  return Array.from({ length: 3 }, () => Math.floor(Math.random() * 999) + 1);
}

/**
 * 干支字串轉為可讀文字（取干支兩字）
 * @param {string} ganZhi
 * @returns {string}
 */
function yearGanZhiText(ganZhi) {
  return typeof ganZhi === 'string' ? ganZhi.slice(0, 2) : '';
}

/**
 * 由 6 爻建構卦象
 * @param {boolean[]} lines 索引 0 = 初爻
 * @returns {object|null}
 */
export function buildHexagramFromLines(lines) {
  const TRIGRAM_FROM_LINES = {
    '111': '乾', '110': '兌', '101': '離', '100': '震',
    '011': '巽', '010': '坎', '001': '艮', '000': '坤'
  };
  const innerBits = lines.slice(0, 3).map(l => (l ? '1' : '0')).join('');
  const outerBits = lines.slice(3, 6).map(l => (l ? '1' : '0')).join('');

  const lower = TRIGRAM_FROM_LINES[innerBits];
  const upper = TRIGRAM_FROM_LINES[outerBits];

  for (const [name, info] of PALACE_INDEX) {
    const { upper: u, lower: l } = parseTrigrams(name);
    if (u === upper && l === lower) {
      return { name, ...info, upperTrigram: upper, lowerTrigram: lower };
    }
  }
  return null;
}

/**
 * 取得變卦
 * @param {string} hexagramName
 * @param {number[]} movingLines
 * @returns {object|null}
 */
export function getChangedHexagram(hexagramName, movingLines) {
  if (!Array.isArray(movingLines) || movingLines.length === 0) return null;
  const { upper, lower } = parseTrigrams(hexagramName);
  const TRIGRAM_BINARY = {
    乾: '111', 兌: '110', 離: '101', 震: '100',
    巽: '011', 坎: '010', 艮: '001', 坤: '000'
  };
  const BINARY_TRIGRAM = {
    '111': '乾', '110': '兌', '101': '離', '100': '震',
    '011': '巽', '010': '坎', '001': '艮', '000': '坤'
  };

  const innerBits = TRIGRAM_BINARY[lower].split('');
  const outerBits = TRIGRAM_BINARY[upper].split('');

  for (const ml of movingLines) {
    if (ml >= 1 && ml <= 3) innerBits[ml - 1] = innerBits[ml - 1] === '1' ? '0' : '1';
    else if (ml >= 4 && ml <= 6) outerBits[ml - 4] = outerBits[ml - 4] === '1' ? '0' : '1';
  }

  const newLower = BINARY_TRIGRAM[innerBits.join('')];
  const newUpper = BINARY_TRIGRAM[outerBits.join('')];

  for (const [name, info] of PALACE_INDEX) {
    const t = parseTrigrams(name);
    if (t.upper === newUpper && t.lower === newLower) {
      return { name, ...info, upperTrigram: newUpper, lowerTrigram: newLower };
    }
  }
  return null;
}

/**
 * 依卦名取得六爻納甲（干支）與六親
 * @param {string} hexagramName
 * @param {string} palaceElement 宮卦五行
 * @returns {Array<object>}
 */
export function getNaJiaLines(hexagramName, palaceElement) {
  const { upper, lower } = parseTrigrams(hexagramName);
  const upperNajia = NAJIA_TRIGRAMS[upper];
  const lowerNajia = NAJIA_TRIGRAMS[lower];
  if (!upperNajia || !lowerNajia) return [];

  const result = [];
  for (let i = 0; i < 6; i += 1) {
    const [stem, branch] = i < 3 ? lowerNajia.inner[i] : upperNajia.outer[i - 3];
    result.push({
      position: i + 1,
      stem,
      branch,
      element: BRANCH_ELEMENT[branch],
      relative: getSixRelative(palaceElement, branch)
    });
  }
  return result;
}

/**
 * 取得某卦所屬宮的「本宮首卦（八純卦）」
 * @param {string} hexagramName
 * @returns {object|null}
 */
export function getPalaceBaseHexagram(hexagramName) {
  const info = PALACE_INDEX.get(hexagramName);
  if (!info) return null;
  const palace = EIGHT_PALACES.find(p => p.palace === info.palace);
  if (!palace) return null;
  const base = palace.hexagrams[0]; // 本宮 = 八純卦
  return { ...base, palace: palace.palace, element: palace.element };
}

/**
 * 四柱推算（tyme4ts：節氣定月建、23:00 晚子時換日）
 *
 * v5.0 修正：原本使用 SolarDay（無時辰）取日柱，導致 23:00 之後仍用前日日柱。
 * 現在改以 SolarTime → LunarHour → LunarDay 取日柱，正確處理晚子時換日。
 *
 * @param {number} year
 * @param {number} month
 * @param {number} day
 * @param {number} hour
 * @returns {object}
 */
export function getFourPillars(year, month, day, hour = 0) {
  const solarTime = SolarTime.fromYmdHms(year, month, day, hour, 0, 0);
  const lunarHour = solarTime.getLunarHour();
  // 注意：lunarHour.getLunarDay().getSixtyCycle() 在 23:00 晚子時仍回傳當日干支，
  // 必須以 sixtyCycleHour.getEightChar() 取四柱，才能同時做到：
  //  1) 節氣交節切換年柱與月建（如立春換年換寅月）
  //  2) 23:00 晚子時正式換日（日柱進次日）
  const lunarDay = lunarHour.getLunarDay();
  const sixtyCycleHour = solarTime.getSixtyCycleHour();
  const eightChar = sixtyCycleHour.getEightChar();

  const yearGanZhi = eightChar.getYear().toString();
  const monthGanZhi = eightChar.getMonth().toString();
  const dayGanZhi = eightChar.getDay().toString();
  const hourGanZhi = eightChar.getHour().toString();

  return {
    lunarDay,
    lunarHour,
    dayGanZhi,
    monthGanZhi,
    yearGanZhi,
    hourGanZhi,
    dayStem: dayGanZhi[0],
    dayBranch: dayGanZhi[1],
    monthStem: monthGanZhi[0],
    monthBranch: monthGanZhi[1],
    yearStem: yearGanZhi[0],
    yearBranch: yearGanZhi[1],
    hourStem: hourGanZhi[0],
    hourBranch: hourGanZhi[1],
    // 是否為晚子時（23:00 之後，日柱已換日）
    isLateZiHour: hour >= 23
  };
}

/**
 * 六親語意
 */
export const RELATIVE_MEANING = {
  父母: '文件、證照、權限、長輩、上司的關係',
  兄弟: '同輩、夥伴、競爭者、兄弟朋友',
  子孫: '子女、作品、成果、快樂與解厄之神',
  妻財: '金錢、財物、實質收入與物慾',
  官鬼: '壓力、責任、疾病、官方、規則與制約'
};

/**
 * 場景對應的用神六親
 */
export const SCENARIO_USE_GOD = {
  career: { relative: '官鬼', label: '工作職涯與職位', hint: '問事業成敗、升遷、任職、上司與責任負擔' },
  love: { relative: '妻財', label: '感情與伴侶', hint: '問感情走向、對象品質、桃花與實質關係' },
  love_female: { relative: '官鬼', label: '感情與伴侶（女問）', hint: '女問感情：看官鬼為對象與關係狀況' },
  love_male: { relative: '妻財', label: '感情與伴侶（男問）', hint: '男問感情：看妻財為對象與關係狀況' },
  consumption: { relative: '妻財', label: '消費與財務', hint: '問該不該花錢、財物得失' },
  health: { relative: '子孫', label: '身心與健康', hint: '問身體狀況、壓力來源、解厄之道' },
  study: { relative: '父母', label: '學習與證照', hint: '問考試、進修、文憑與表現' },
  general: { relative: '世爻', label: '整體局勢', hint: '問整體形勢與個人處境' }
};

/**
 * 依場景與求卦者性別決定用神六親
 * @param {string} scenario
 * @param {'female'|'male'|null} querentGender
 * @returns {object} 場景設定
 */
export function resolveScenarioConfig(scenario, querentGender = null) {
  if (scenario === 'love') {
    if (querentGender === 'female') return SCENARIO_USE_GOD.love_female;
    if (querentGender === 'male') return SCENARIO_USE_GOD.love_male;
    return SCENARIO_USE_GOD.love;
  }
  return SCENARIO_USE_GOD[scenario] || SCENARIO_USE_GOD.general;
}
