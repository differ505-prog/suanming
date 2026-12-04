/**
 * 周易六爻（文王卦）— 京房納甲起卦引擎 v1.0
 *
 * 實作內容：
 * 1. 三枚銅錢搖卦（背為陽 / 正面為陰），6 次成卦
 * 2. 京房八宮卦序（乾坎艮震巽離坤兌），世應定位
 * 3. 京房納甲：八卦各納天干地支，內卦取初～三爻、外卦取四～上爻
 *    （陽卦順行、陰卦逆行；此處以「八純卦」為查表依據）
 * 4. 六親（父母／兄弟／子孫／妻財／官鬼）依宮卦五行的生剋判定
 * 5. 六獸（青龍／朱雀／勾陳／螣蛇／白虎／玄武）依日干起
 * 6. 旬空（空亡）依日干支推算
 * 7. 動爻與變卦（六爻沖動成變卦）
 * 8. 依場景自動取用神並輸出白話決策摘要
 */

import { SolarDay, SolarTime } from 'tyme4ts';
import { toTraditionalList } from './zh-hant.js';

// ===== 基礎常數 =====
const EARTH_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const HEAVEN_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];

/** 五行相生 */
const GENERATES = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
/** 五行相剋 */
const OVERCOMES = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

/** 地支五行 */
const BRANCH_ELEMENT = {
  子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火',
  午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水'
};

/** 天干五行 */
const STEM_ELEMENT = {
  甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土',
  己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水'
};

/**
 * 京房八純卦納甲表（內卦由初爻起、外卦由四爻起）
 * 來源：京氏易傳・納甲歌訣
 *   乾金甲子外壬午、坎水戊寅外戊申、艮土丙辰外丙戌、
 *   震木庚子外庚午、巽木辛丑外辛未、離火己卯外己酉、
 *   坤土乙未外癸丑、兌金丁巳外丁亥
 *
 * inner：內卦（下卦）三爻的 [天干, 地支]，由初爻 → 三爻
 * outer：外卦（上卦）三爻的 [天干, 地支]，由四爻 → 上爻
 */
const NAJIA_TRIGRAMS = {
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

/**
 * 京房八宮卦序（乾坎艮震巽離坤兌）
 * 每宮八卦：本宮 → 一世 → 二世 → 三世 → 四世 → 五世 → 游魂 → 歸魂
 * shi：世爻位置（1=初爻 … 6=上爻）
 * type：卦型
 */
const EIGHT_PALACES = [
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

/**
 * 64 卦結構索引：卦名 → { 上卦, 下卦, 宮, 五行, 世爻, 卦型 }
 * 卦的上下卦由卦名推導（如「天風姤」= 乾上風下）。
 */
const PALACE_INDEX = new Map();
for (const p of EIGHT_PALACES) {
  for (const h of p.hexagrams) {
    PALACE_INDEX.set(h.name, { palace: p.palace, element: p.element, ...h });
  }
}

/** 卦名 → 上下卦（由京房八宮卦序的爻變規則推導） */
// 上表卦名的命名規則：第 1-2 字為上卦、第 3-4 字為下卦（如「天風姤」）
// 「為」字者為純卦，上下同。
const TRIGRAM_NAMES = {
  乾: '乾', 兌: '兌', 離: '離', 震: '震', 巽: '巽', 坎: '坎', 艮: '艮', 坤: '坤'
};

/** 卦名的兩字簡稱 → 八卦 */
const NAME_TO_TRIGRAM = {
  天: '乾', 澤: '兌', 火: '離', 雷: '震', 風: '巽', 水: '坎', 山: '艮', 地: '坤'
};

/**
 * 解析卦名的上下卦
 *
 * 卦名格式（京房八宮卦序）：
 *  - 純卦三字：「乾為天」→ 上卦 = 下卦 = 「乾」
 *  - 四字卦：「天火同人」→ 前二字為上卦（天），第三字為下卦（火）
 *  - 三字卦：「天風姤」→ 前一字為上卦（天），第二字為下卦（風）
 *
 * 判別依據：純卦為「X為Y」，其餘依「上卦名 + 下卦名 + 卦別字」組成。
 * 卦別字集合為：風 火 雷 山 澤 天 水 地 為 （用於辨識上下卦切點）
 *
 * @param {string} name 例：「天風姤」「乾為天」「澤雷隨」「天火同人」
 */
function parseTrigrams(name) {
  // 純卦：「乾為天」→ 上卦 = 下卦 = 乾（取首字）
  if (name.includes('為')) {
    const t = TRIGRAM_NAMES[name[0]] || NAME_TO_TRIGRAM[name[0]];
    return { upper: t, lower: t };
  }

  // 找出上下卦切點：從左往右，第一個能作為「下卦名」且剩餘字數 ≥ 1 的位置
  // 先嘗試 3 字卦（上 1 + 下 1 + 別 1）
  const c1 = name[0];
  const c2 = name[1];
  if (NAME_TO_TRIGRAM[c1] && NAME_TO_TRIGRAM[c2]) {
    return { upper: NAME_TO_TRIGRAM[c1], lower: NAME_TO_TRIGRAM[c2] };
  }

  // 4 字卦（上 2 + 下 2）
  const c4 = name[3];
  if (NAME_TO_TRIGRAM[c2] && NAME_TO_TRIGRAM[c4]) {
    return { upper: NAME_TO_TRIGRAM[c2], lower: NAME_TO_TRIGRAM[c4] };
  }

  return { upper: undefined, lower: undefined };
}

/**
 * 六親判定：以宮卦五行為「我」，依生剋定六親
 *  - 同我者 → 兄弟
 *  - 生我者 → 父母
 *  - 我生者 → 子孫
 *  - 剋我者 → 官鬼
 *  - 我剋者 → 妻財
 */
function getSixRelative(palaceElement, branch) {
  const el = BRANCH_ELEMENT[branch];
  const me = palaceElement;
  if (!el || !me) return '兄弟';
  if (el === me) return '兄弟';
  if (GENERATES[el] === me) return '父母';  // 生我
  if (GENERATES[me] === el) return '子孫';  // 我生
  if (OVERCOMES[el] === me) return '官鬼';  // 剋我
  if (OVERCOMES[me] === el) return '妻財';  // 我剋
  return '兄弟';
}

/**
 * 六獸（青龍／朱雀／勾陳／螣蛇／白虎／玄武）依日干起
 * 甲乙起青龍，丙丁起朱雀，戊起勾陳，己起螣蛇，庚辛起白虎，壬癸起玄武
 */
const SIX_BEAST_STARTS = {
  甲: '青龍', 乙: '青龍', 丙: '朱雀', 丁: '朱雀', 戊: '勾陳',
  己: '螣蛇', 庚: '白虎', 辛: '白虎', 壬: '玄武', 癸: '玄武'
};
const SIX_BEAST_ORDER = ['青龍', '朱雀', '勾陳', '螣蛇', '白虎', '玄武'];

/**
 * 依日干取得六獸（由初爻往上排）
 * @param {string} dayStem 日干
 * @returns {string[]} 索引 0 = 初爻
 */
function getSixBeasts(dayStem) {
  const start = SIX_BEAST_STARTS[dayStem] || '青龍';
  const startIdx = SIX_BEAST_ORDER.indexOf(start);
  const result = [];
  for (let i = 0; i < 6; i++) {
    result.push(SIX_BEAST_ORDER[(startIdx + i) % 6]);
  }
  return result;
}

/**
 * 旬空（空亡）推算：依日干支所在旬
 * 甲子旬（甲子～癸酉）空戌亥；甲戌旬空申酉；甲申旬空午未；
 * 甲午旬空辰巳；甲辰旬空寅卯；甲寅旬空子丑
 * @param {string} dayGanZhi 日干支兩字
 * @returns {string[]} 空亡地支（兩個）
 */
function getXunKong(dayGanZhi) {
  const gan = HEAVEN_STEMS.indexOf(dayGanZhi[0]);
  const zhi = EARTH_BRANCHES.indexOf(dayGanZhi[1]);
  if (gan < 0 || zhi < 0) return [];

  // 旬首：地支 index 與 天干 index 同餘數者為旬首（甲）
  // 甲子旬：gan=0, zhi=0；甲戌旬：gan=0, zhi=10；甲申旬：gan=0, zhi=8 ...
  const xunStartZhi = (zhi - gan + 12) % 12;
  const voidStart = (xunStartZhi + 10) % 12;
  return [EARTH_BRANCHES[voidStart], EARTH_BRANCHES[(voidStart + 1) % 12]];
}

/**
 * 銅錢搖卦（三枚）
 * @param {number[]} coins 三枚銅錢，1=正面（陰）／2=背面（陽），或 0/1
 * @returns {{yang:boolean, value:number, sum:number}}
 */
function castCoin(coins) {
  // 標準：以背面（字）為陽、字面為陰
  // 3 枚同背 = 老陽（重）→ 陽且動
  // 2 背 1 字 = 少陽 → 陽
  // 1 背 2 字 = 少陰 → 陰
  // 3 字 = 老陰（交）→ 陰且動
  const sum = coins.reduce((a, b) => a + b, 0);
  let yang;
  let value;
  if (sum === 6) { yang = true; value = 9; }   // 老陽（重，動）
  else if (sum === 5) { yang = true; value = 7; }  // 少陽（靜）
  else if (sum === 4) { yang = false; value = 8; } // 少陰（靜）
  else { yang = false; value = 6; }           // 老陰（交，動）

  return { yang, value, sum };
}

/**
 * 隨機產生三枚銅錢（1=字/陰，2=背/陽）
 * @returns {number[]}
 */
function rollCoins() {
  return [1, 2, 3].map(() => (Math.random() < 0.5 ? 1 : 2));
}

/**
 * 由 6 爻（初→上）建構卦象
 * @param {boolean[]} lines 索引 0 = 初爻，true = 陽
 */
function buildHexagramFromLines(lines) {
  // 卦名索引：以內卦（爻 1-3）+ 外卦（爻 4-6）比對八宮卦序
  const TRIGRAM_FROM_LINES = {
    '111': '乾', '110': '兌', '101': '離', '100': '震',
    '011': '巽', '010': '坎', '001': '艮', '000': '坤'
  };
  const innerBits = lines.slice(0, 3).map(l => (l ? '1' : '0')).join('');
  const outerBits = lines.slice(3, 6).map(l => (l ? '1' : '0')).join('');

  const lower = TRIGRAM_FROM_LINES[innerBits];
  const upper = TRIGRAM_FROM_LINES[outerBits];

  // 尋找對應卦名
  for (const [name, info] of PALACE_INDEX) {
    const { upper: u, lower: l } = parseTrigrams(name);
    if (u === upper && l === lower) {
      return { name, ...info, upperTrigram: upper, lowerTrigram: lower };
    }
  }
  return null;
}

/**
 * 取得某卦的變卦（指定爻位反轉）
 * @param {string} hexagramName
 * @param {number[]} movingLines 要變動的爻位（1=初爻）
 */
function getChangedHexagram(hexagramName, movingLines) {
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
 */
function getNaJiaLines(hexagramName, palaceElement) {
  const { upper, lower } = parseTrigrams(hexagramName);
  const upperNajia = NAJIA_TRIGRAMS[upper];
  const lowerNajia = NAJIA_TRIGRAMS[lower];

  const result = [];
  for (let i = 0; i < 6; i++) {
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

/** 應爻位置：世爻相隔三位 */
function getYingPosition(shi) {
  const map = { 1: 4, 2: 5, 3: 6, 4: 1, 5: 2, 6: 3 };
  return map[shi] || ((shi + 3 - 1) % 6) + 1;
}

// ===== 六親語意（用於白話解讀）=====
const RELATIVE_MEANING = {
  父母: '文件、證照、權限、長輩、上司的關係',
  兄弟: '同輩、夥伴、競爭者、兄弟朋友',
  子孫: '子女、作品、成果、快樂與解厄之神',
  妻財: '金錢、財物、實質收入與物慾',
  官鬼: '壓力、責任、疾病、官方、規則與制約'
};

/** 場景對應的用神六親 */
const SCENARIO_USE_GOD = {
  career: { relative: '官鬼', label: '工作職涯與職位', hint: '問事業成敗、升遷、任職、上司與責任負擔' },
  love: { relative: '妻財', label: '感情與伴侶', hint: '問感情走向、對象品質、桃花與實質關係' },
  consumption: { relative: '妻財', label: '消費與財務', hint: '問該不該花錢、財物得失' },
  health: { relative: '子孫', label: '身心與健康', hint: '問身體狀況、壓力來源、解厄之道' },
  study: { relative: '父母', label: '學習與證照', hint: '問考試、進修、文憑與表現' },
  general: { relative: '世爻', label: '整體局勢', hint: '問整體形勢與個人處境' }
};

/**
 * 判斷用神爻是否存在於卦中
 */
function findUseGod(lines, relative) {
  if (relative === '世爻') return null;
  const idx = lines.findIndex(l => l.relative === relative);
  return idx >= 0 ? lines[idx] : null;
}

/**
 * 旺衰判斷（簡易）：以日干、月支對用神爻的生剋
 */
function judgeStrength(dayStem, monthBranch, line) {
  if (!line) return { level: '平', desc: '' };
  const dayEl = STEM_ELEMENT[dayStem];
  const monthEl = BRANCH_ELEMENT[monthBranch];
  const lineEl = line.element;

  let score = 0;
  const notes = [];

  if (lineEl === dayEl) { score += 1; notes.push('與日干同氣'); }
  if (GENERATES[monthEl] === lineEl) { score += 2; notes.push('得月令之生'); }
  else if (lineEl === monthEl) { score += 1; notes.push('臨月建'); }
  if (GENERATES[dayEl] === lineEl) { score += 1; notes.push('受日干生'); }
  if (OVERCOMES[monthEl] === lineEl) { score -= 2; notes.push('月令剋之'); }
  if (OVERCOMES[dayEl] === lineEl) { score -= 2; notes.push('日干剋之'); }
  if (GENERATES[lineEl] === dayEl) { score += 1; notes.push('生日主'); }

  let level;
  if (score >= 3) level = '旺';
  else if (score >= 1) level = '相';
  else if (score >= -1) level = '平';
  else level = '衰';

  return { level, score, desc: notes.length ? notes.join('、') : '無明顯生剋' };
}

/**
 * 判斷某爻是否空亡 / 逢沖 / 逢合
 */
function getLineStates(line, kongBranches, dayBranch) {
  const states = [];
  if (kongBranches.includes(line.branch)) states.push('空亡');
  const clashIdx = (EARTH_BRANCHES.indexOf(line.branch) + 6) % 12;
  if (EARTH_BRANCHES[clashIdx] === dayBranch) states.push('日沖');
  // 六冲（地支相沖）
  if (['子', '午'].includes(line.branch)) {
    const clash = line.branch === '子' ? '午' : '子';
    if (clash === dayBranch) states.push('逢沖');
  }
  return states;
}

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
 */
function castLiuYao(options = {}) {
  const {
    year, month, day, hour = 0,
    scenario = 'general'
  } = options;

  // ===== 1. 起卦 =====
  let lines = options.lines;
  let coinRecords = options.coinsPerLine || null;

  if (!lines) {
    lines = [];
    coinRecords = [];
    for (let i = 0; i < 6; i++) {
      const coins = rollCoins();
      const cast = castCoin(coins);
      lines.push(cast.yang);
      coinRecords.push({ coins, sum: cast.sum, value: cast.value });
    }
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
  } else {
    lines.forEach((l, i) => {
      lineValues.push(l ? 7 : 8);
      if (movingLines.length === 0) movingLines.push(i + 1);
    });
  }

  const changed = movingLines.length > 0 ? getChangedHexagram(hexagram.name, movingLines) : null;

  // ===== 4. 納甲、六親、六獸、世應、空亡 =====
  const solarDay = SolarDay.fromYmd(year, month, day);
  const lunarDay = solarDay.getLunarDay();
  const solarTime = SolarTime.fromYmdHms(year, month, day, hour, 0, 0);
  const lunarHour = solarTime.getLunarHour();

  const daySC = lunarDay.getSixtyCycle();
  const monthSC = lunarDay.getMonthSixtyCycle();
  const yearSC = lunarDay.getYearSixtyCycle();

  const dayGanZhi = daySC.toString();
  const monthGanZhi = monthSC.toString();
  const yearGanZhi = yearSC.toString();
  const dayStem = dayGanZhi[0];
  const dayBranch = dayGanZhi[1];
  const monthBranch = monthGanZhi[1];

  const naJiaLines = getNaJiaLines(hexagram.name, hexagram.element);
  const beasts = getSixBeasts(dayStem);
  const kong = getXunKong(dayGanZhi);
  const yingPos = getYingPosition(hexagram.shi);

  // 組裝每一爻
  const yaoList = naJiaLines.map((line, i) => {
    const pos = i + 1;
    const isMoving = movingLines.includes(pos);
    const states = getLineStates(line, kong, dayBranch);
    return {
      ...line,
      position: pos,
      yang: lines[i],
      value: lineValues[i] ?? (lines[i] ? 7 : 8),
      moving: isMoving,
      beast: beasts[i],
      isShi: pos === hexagram.shi,
      isYing: pos === yingPos,
      states,
      kong: states.includes('空亡')
    };
  });

  // 變卦的爻位資訊
  let changedLines = null;
  if (changed) {
    const cNaJia = getNaJiaLines(changed.name, changed.element);
    changedLines = cNaJia.map((line, i) => ({
      ...line,
      position: i + 1,
      relative: changed.element ? getSixRelative(changed.element, line.branch) : '',
      yang: !lines[i]
    }));
  }

  // ===== 5. 用神與旺衰 =====
  const scenarioCfg = SCENARIO_USE_GOD[scenario] || SCENARIO_USE_GOD.general;
  const useGod = findUseGod(yaoList, scenarioCfg.relative);
  const strength = useGod ? judgeStrength(dayStem, monthBranch, useGod) : { level: '平', desc: '' };

  const shiYao = yaoList.find(l => l.isShi) || yaoList[yaoList.length - 1];
  const yingYao = yaoList.find(l => l.isYing) || yaoList[0];

  // ===== 6. 白話決策摘要 =====
  const summary = buildSummary({
    hexagram, yaoList, changed, movingLines, useGod, strength,
    scenarioCfg, scenario, dayGanZhi, monthGanZhi, hourGanZhi: lunarHour.getSixtyCycle().toString(),
    kong, shiYao, yingYao
  });

  return {
    engine: 'liuyao',
    method: '銅錢六爻',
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
    hourGanZhi: lunarHour.getSixtyCycle().toString(),
    kong,
    useGod: useGod ? { ...useGod, strength } : null,
    scenario,
    scenarioConfig: scenarioCfg,
    shiYao,
    yingYao,
    summary,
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
    scenarioCfg, scenario, dayGanZhi, kong, shiYao, yingYao
  } = ctx;

  const paras = [];

  // 1. 卦象定位
  paras.push({
    title: '卦象定位',
    text: `本卦為「${hexagram.name}」，屬${hexagram.palace}宮${hexagram.element}，${hexagram.type}卦。世爻在${hexagram.shi}爻（代表你），應爻在${hexagram.ying}爻（代表對方或環境）。` +
      (changed ? `動爻${movingLines.join('、')}爻，變為「${changed.name}」，代表事情下一步會往這個方向走。` : '六爻皆靜，代表局勢穩定但尚未明朗，主看世應與用神。')
  });

  // 2. 用神狀態
  if (useGod) {
    const stateText = useGod.states.length ? `，目前${useGod.states.join('、')}` : '';
    const strengthDesc = {
      旺: '力量充沛，事在人為',
      相: '中上之勢，可放心推進',
      平: '力量中性，進退皆可但無優勢',
      衰: '力量偏弱，需要外部協助'
    }[strength.level] || '';

    paras.push({
      title: `用神狀態（${scenarioCfg.label}）`,
      text: `以${scenarioCfg.relative}為用神（${scenarioCfg.hint}）。用神落${useGod.position}爻${useGod.branch}（${useGod.element}），${useGod.beast}臨${stateText}。` +
        `以${dayGanZhi}日推之，${strengthDesc}（${strength.desc || '無明顯生剋'}）。` +
        (useGod.kong ? '需注意：用神逢空亡，此事可能落空或延後，別把希望全押在這一項。' : '') +
        (useGod.states.includes('日沖') ? '用神受日沖，容易生變或被迫調整，時程上要留彈性。' : '')
    });
  } else {
    paras.push({
      title: '局勢總覽',
      text: `此卦不見明顯的${scenarioCfg.relative}用神，代表這件事的答案不在單一對象上，應以世爻自身的狀態判斷：世爻在${shiYao.position}爻${shiYao.branch}（${shiYao.element}），${shiYao.beast}臨${shiYao.states.length ? shiYao.states.join('、') : '無特殊狀態'}。`
    });
  }

  // 3. 世應關係
  const relationText = getShiYingRelation(shiYao, yingYao);
  paras.push({
    title: '世應關係',
    text: relationText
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

  // 5. 行動建議
  paras.push({
    title: '行動建議',
    text: buildAdvice({ scenario, hexagram, useGod, strength, movingLines, changed })
  });

  return paras;
}

/**
 * 判斷旬名
 */
function getXunName(dayGanZhi) {
  const gan = HEAVEN_STEMS.indexOf(dayGanZhi[0]);
  const zhi = EARTH_BRANCHES.indexOf(dayGanZhi[1]);
  const xunStart = (zhi - gan + 12) % 12;
  return `${HEAVEN_STEMS[0]}${EARTH_BRANCHES[xunStart]}旬`;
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
  getYingPosition,
  parseTrigrams,
  NAJIA_TRIGRAMS,
  EIGHT_PALACES,
  RELATIVE_MEANING,
  SCENARIO_USE_GOD,
  BRANCH_ELEMENT,
  STEM_ELEMENT
};
