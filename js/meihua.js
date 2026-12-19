/**
 * 梅花易數 — 正統邵雍易數引擎 v4.0
 *
 * 核心修正（對齊傳統算法）：
 * 1. 64 卦以標準 6-bit 卦碼（爻畫由下而上）完整重建，無重複、無漏卦
 * 2. 八卦陰陽畫法正確（乾 111 全陽 / 坤 000 全陰）
 * 3. 真互卦：取 234 爻為下互、345 爻為上互
 * 4. 真變卦：動爻 XOR 反轉，其餘爻不變
 * 5. 體用判定：動爻所在之卦為「用」，另一卦為「體」
 * 6. 五行生剋 5 級：體用比和／體剋用／用生體／用剋體／體生用
 * 7. 時間起卦改用正統「農曆年支數＋農曆月＋農曆日＋時支數」（tyme4ts 驅動）
 */

// ===== 導入 tyme4ts（農曆 / 干支 / 節氣 / 宜忌）=====
import { SolarDay, SolarTime, LunarYear } from 'tyme4ts';
import { getLineText } from './line-texts.js';
import { toTraditionalList, toTraditionalTerm } from './zh-hant.js';

// ===== 八卦（先天八卦數：乾1 兌2 離3 震4 巽5 坎6 艮7 坤8）=====
// binary：爻畫由下而上，1=陽爻 0=陰爻
export const TRIGRAMS = [
  { id: 0, name: '乾', symbol: '☰', binary: '111', nature: '陽', element: '金', desc: '天', number: 1 },
  { id: 1, name: '兌', symbol: '☱', binary: '110', nature: '陰', element: '金', desc: '澤', number: 2 },
  { id: 2, name: '離', symbol: '☲', binary: '101', nature: '陰', element: '火', desc: '火', number: 3 },
  { id: 3, name: '震', symbol: '☳', binary: '100', nature: '陽', element: '木', desc: '雷', number: 4 },
  { id: 4, name: '巽', symbol: '☴', binary: '011', nature: '陰', element: '木', desc: '風', number: 5 },
  { id: 5, name: '坎', symbol: '☵', binary: '010', nature: '陽', element: '水', desc: '水', number: 6 },
  { id: 6, name: '艮', symbol: '☶', binary: '001', nature: '陽', element: '土', desc: '山', number: 7 },
  { id: 7, name: '坤', symbol: '☷', binary: '000', nature: '陰', element: '土', desc: '地', number: 8 }
];

// 先天數 → 八卦 index（梅花起卦用）
const NUMBER_TO_TRIGRAM = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 7 };

// 地支序（用於年支數 / 時支數）
const EARTH_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

// ===== 64 卦表（King Wen 序，標準 6-bit 卦碼）=====
// bits 索引 0 = 初爻，索引 5 = 上爻
export const HEXAGRAMS = [
  { id: 1, name: '乾', bits: '111111', upper: 0, lower: 0 },
  { id: 2, name: '坤', bits: '000000', upper: 7, lower: 7 },
  { id: 3, name: '屯', bits: '100010', upper: 5, lower: 3 },
  { id: 4, name: '蒙', bits: '010001', upper: 6, lower: 5 },
  { id: 5, name: '需', bits: '111010', upper: 5, lower: 0 },
  { id: 6, name: '訟', bits: '010111', upper: 0, lower: 5 },
  { id: 7, name: '師', bits: '010000', upper: 7, lower: 5 },
  { id: 8, name: '比', bits: '000010', upper: 5, lower: 7 },
  { id: 9, name: '小畜', bits: '111011', upper: 4, lower: 0 },
  { id: 10, name: '履', bits: '110111', upper: 0, lower: 1 },
  { id: 11, name: '泰', bits: '111000', upper: 7, lower: 0 },
  { id: 12, name: '否', bits: '000111', upper: 0, lower: 7 },
  { id: 13, name: '同人', bits: '101111', upper: 0, lower: 2 },
  { id: 14, name: '大有', bits: '111101', upper: 2, lower: 0 },
  { id: 15, name: '謙', bits: '001000', upper: 7, lower: 6 },
  { id: 16, name: '豫', bits: '000100', upper: 3, lower: 7 },
  { id: 17, name: '隨', bits: '100110', upper: 1, lower: 3 },
  { id: 18, name: '蠱', bits: '011001', upper: 6, lower: 4 },
  { id: 19, name: '臨', bits: '110000', upper: 7, lower: 1 },
  { id: 20, name: '觀', bits: '000011', upper: 4, lower: 7 },
  { id: 21, name: '噬嗑', bits: '100101', upper: 2, lower: 3 },
  { id: 22, name: '賁', bits: '101001', upper: 6, lower: 2 },
  { id: 23, name: '剝', bits: '000001', upper: 6, lower: 7 },
  { id: 24, name: '復', bits: '100000', upper: 7, lower: 3 },
  { id: 25, name: '無妄', bits: '100111', upper: 0, lower: 3 },
  { id: 26, name: '大畜', bits: '111001', upper: 6, lower: 0 },
  { id: 27, name: '頤', bits: '100001', upper: 6, lower: 3 },
  { id: 28, name: '大過', bits: '011110', upper: 1, lower: 4 },
  { id: 29, name: '坎', bits: '010010', upper: 5, lower: 5 },
  { id: 30, name: '離', bits: '101101', upper: 2, lower: 2 },
  { id: 31, name: '咸', bits: '001110', upper: 1, lower: 6 },
  { id: 32, name: '恆', bits: '011100', upper: 3, lower: 4 },
  { id: 33, name: '遯', bits: '001111', upper: 0, lower: 6 },
  { id: 34, name: '大壯', bits: '111100', upper: 3, lower: 0 },
  { id: 35, name: '晉', bits: '000101', upper: 2, lower: 7 },
  { id: 36, name: '明夷', bits: '101000', upper: 7, lower: 2 },
  { id: 37, name: '家人', bits: '101011', upper: 4, lower: 2 },
  { id: 38, name: '睽', bits: '110101', upper: 2, lower: 1 },
  { id: 39, name: '蹇', bits: '001010', upper: 5, lower: 6 },
  { id: 40, name: '解', bits: '010100', upper: 3, lower: 5 },
  { id: 41, name: '損', bits: '110001', upper: 6, lower: 1 },
  { id: 42, name: '益', bits: '100011', upper: 4, lower: 3 },
  { id: 43, name: '夬', bits: '111110', upper: 1, lower: 0 },
  { id: 44, name: '姤', bits: '011111', upper: 0, lower: 4 },
  { id: 45, name: '萃', bits: '000110', upper: 1, lower: 7 },
  { id: 46, name: '升', bits: '011000', upper: 7, lower: 4 },
  { id: 47, name: '困', bits: '010110', upper: 1, lower: 5 },
  { id: 48, name: '井', bits: '011010', upper: 5, lower: 4 },
  { id: 49, name: '革', bits: '101110', upper: 1, lower: 2 },
  { id: 50, name: '鼎', bits: '011101', upper: 2, lower: 4 },
  { id: 51, name: '震', bits: '100100', upper: 3, lower: 3 },
  { id: 52, name: '艮', bits: '001001', upper: 6, lower: 6 },
  { id: 53, name: '漸', bits: '001011', upper: 4, lower: 6 },
  { id: 54, name: '歸妹', bits: '110100', upper: 3, lower: 1 },
  { id: 55, name: '豐', bits: '101100', upper: 3, lower: 2 },
  { id: 56, name: '旅', bits: '001101', upper: 2, lower: 6 },
  { id: 57, name: '巽', bits: '011011', upper: 4, lower: 4 },
  { id: 58, name: '兌', bits: '110110', upper: 1, lower: 1 },
  { id: 59, name: '渙', bits: '010011', upper: 4, lower: 5 },
  { id: 60, name: '節', bits: '110010', upper: 5, lower: 1 },
  { id: 61, name: '中孚', bits: '110011', upper: 4, lower: 1 },
  { id: 62, name: '小過', bits: '001100', upper: 3, lower: 6 },
  { id: 63, name: '既濟', bits: '101010', upper: 5, lower: 2 },
  { id: 64, name: '未濟', bits: '010101', upper: 2, lower: 5 }
];

// ===== 卦象附加資料（卦辭摘要 / 卦性）=====
const HEXAGRAM_META = {
  乾: { guaci: '元亨利貞', nature: '大吉' },
  坤: { guaci: '元亨，利牝馬之貞', nature: '大吉' },
  屯: { guaci: '元亨利貞，勿用有攸往', nature: '初生' },
  蒙: { guaci: '亨，匪我求童蒙', nature: '蒙昧' },
  需: { guaci: '有孚，光亨，貞吉', nature: '等待' },
  訟: { guaci: '有孚窒惕，中吉，終凶', nature: '爭訟' },
  師: { guaci: '貞，丈人吉，無咎', nature: '統帥' },
  比: { guaci: '吉，原筮元永貞', nature: '親比' },
  小畜: { guaci: '亨，密雲不雨，自我西郊', nature: '蓄勢' },
  履: { guaci: '履虎尾，不咥人，亨', nature: '謹慎' },
  泰: { guaci: '小往大來，吉亨', nature: '通達' },
  否: { guaci: '否之匪人，不利君子貞', nature: '閉塞' },
  同人: { guaci: '同人于野，亨', nature: '和同' },
  大有: { guaci: '元亨', nature: '豐盛' },
  謙: { guaci: '亨，君子有終', nature: '謙遜' },
  豫: { guaci: '利建侯行師', nature: '安逸' },
  隨: { guaci: '元亨利貞，無咎', nature: '隨從' },
  蠱: { guaci: '元亨，利涉大川', nature: '除弊' },
  臨: { guaci: '元亨利貞', nature: '監臨' },
  觀: { guaci: '盥而不薦，有孚顒若', nature: '觀仰' },
  噬嗑: { guaci: '亨，利用獄', nature: '刑罰' },
  賁: { guaci: '亨，小利有攸往', nature: '文飾' },
  剝: { guaci: '不利有攸往', nature: '剝落' },
  復: { guaci: '亨，出入無疾', nature: '復歸' },
  無妄: { guaci: '元亨利貞', nature: '無妄' },
  大畜: { guaci: '利貞，不家食吉', nature: '蓄積' },
  頤: { guaci: '貞吉，觀頤', nature: '養生' },
  大過: { guaci: '棟橈，利有攸往', nature: '過越' },
  坎: { guaci: '習坎，有孚維心亨', nature: '險陷' },
  離: { guaci: '離，利貞，亨', nature: '光明' },
  咸: { guaci: '亨，利貞，取女吉', nature: '交感' },
  恆: { guaci: '亨，利貞，無咎', nature: '恆久' },
  遯: { guaci: '亨，小利貞', nature: '退避' },
  大壯: { guaci: '利貞', nature: '強盛' },
  晉: { guaci: '康侯用錫馬蕃庶', nature: '進長' },
  明夷: { guaci: '利艱貞', nature: '晦暗' },
  家人: { guaci: '利女貞', nature: '家庭' },
  睽: { guaci: '小事吉', nature: '乖離' },
  蹇: { guaci: '利西南，不利東北', nature: '阻礙' },
  解: { guaci: '利西南，有攸往夙吉', nature: '解除' },
  損: { guaci: '有孚，元吉', nature: '減損' },
  益: { guaci: '利有攸往，利涉大川', nature: '增益' },
  夬: { guaci: '揚于王庭，貞吉', nature: '果決' },
  姤: { guaci: '女壮，勿用取女', nature: '邂逅' },
  萃: { guaci: '亨，利貞', nature: '聚集' },
  升: { guaci: '南征吉', nature: '上升' },
  困: { guaci: '亨，貞，大人吉', nature: '困頓' },
  井: { guaci: '改邑不改井，無喪無得', nature: '養人' },
  革: { guaci: '己日乃孚，元亨利貞', nature: '改革' },
  鼎: { guaci: '元吉，亨', nature: '鼎新' },
  震: { guaci: '亨，震來虩虩', nature: '震動' },
  艮: { guaci: '艮其背，不獲其身', nature: '靜止' },
  漸: { guaci: '女歸吉，利貞', nature: '漸進' },
  歸妹: { guaci: '征凶，無攸利', nature: '不正' },
  豐: { guaci: '亨，王假之', nature: '豐盛' },
  旅: { guaci: '小亨，旅貞吉', nature: '旅遷' },
  巽: { guaci: '小亨，利有攸往', nature: '滲入' },
  兌: { guaci: '亨，利貞', nature: '喜悅' },
  渙: { guaci: '亨，王假有廟', nature: '渙散' },
  節: { guaci: '亨，苦節不可貞', nature: '節制' },
  中孚: { guaci: '豚魚吉，利涉大川', nature: '誠信' },
  小過: { guaci: '亨，利貞，可小事', nature: '小過' },
  既濟: { guaci: '亨，小利貞', nature: '已成' },
  未濟: { guaci: '亨，小狐汔濟，濡其尾', nature: '未成' }
};

// 卦碼 → 卦物件索引
const HEXAGRAM_BY_BITS = new Map();
for (const h of HEXAGRAMS) {
  h.guaci = HEXAGRAM_META[h.name]?.guaci || '';
  h.nature = HEXAGRAM_META[h.name]?.nature || '';
  HEXAGRAM_BY_BITS.set(h.bits, h);
}

// ===== 五行生剋 =====
/** 五行順序（木火土金水） */
export const ELEMENTS = ['木', '火', '土', '金', '水'];
/** 五行相生：木生火、火生土、土生金、金生水、水生木 */
export const ELEMENT_GENERATES = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
/** 五行相剋：木剋土、土剋水、水剋火、火剋金、金剋木 */
export const ELEMENT_OVERCOMES = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

/**
 * 判斷 elementA 對 elementB 的作用關係
 * @returns {'same'|'generates'|'overcomes'|'other'|'unknown'}
 */
function relationOf(elementA, elementB) {
  if (!elementA || !elementB) return 'unknown';
  if (elementA === elementB) return 'same';
  if (ELEMENT_GENERATES[elementA] === elementB) return 'generates';
  if (ELEMENT_OVERCOMES[elementA] === elementB) return 'overcomes';
  return 'other';
}

// ===== 卦象查詢 =====
/** 以 6-bit 卦碼（字串）取得卦象 */
function getHexagramByBits(bits) {
  return HEXAGRAM_BY_BITS.get(bits) || null;
}

/** 以上卦 / 下卦 index 取得卦象 */
function getHexagram(upper, lower) {
  const upperTri = TRIGRAMS[upper];
  const lowerTri = TRIGRAMS[lower];
  if (!upperTri || !lowerTri) return null;
  // 上卦 = 爻 456，下卦 = 爻 123 → bits = lower + upper
  return getHexagramByBits(lowerTri.binary + upperTri.binary);
}

/** 以卦名取得卦象 */
function getHexagramByName(name) {
  return HEXAGRAMS.find(h => h.name === name) || null;
}

// ===== 體用判定（梅花易數）=====
/**
 * 體用：動爻所在之卦為「用卦」，另一卦為「體卦」。
 *
 * 五行生剋 5 級判定：
 *  - 用生體 → 大吉
 *  - 比和（體用同五行）→ 吉
 *  - 體剋用 → 小吉
 *  - 體生用 → 小凶
 *  - 用剋體 → 大凶
 *
 * @param {object} hexagram
 * @param {number} movingLine 動爻（1=初爻 … 6=上爻）
 */
function getTiYong(hexagram, movingLine) {
  const upperTrigram = TRIGRAMS[hexagram.upper];
  const lowerTrigram = TRIGRAMS[hexagram.lower];

  // 動爻 1-3 屬下卦（用），4-6 屬上卦（用）
  const movingInLower = movingLine >= 1 && movingLine <= 3;
  const ti = movingInLower ? upperTrigram : lowerTrigram;
  const yong = movingInLower ? lowerTrigram : upperTrigram;

  const tiElement = ti.element;
  const yongElement = yong.element;
  const rel = relationOf(tiElement, yongElement);   // 體對用的作用
  const yongRel = relationOf(yongElement, tiElement); // 用對體的作用

  let result;
  if (rel === 'same') {
    result = {
      relation: '比和',
      level: 3,
      judgment: '吉',
      tone: '平和',
      desc: `體卦${ti.name}（${tiElement}）與用卦${yong.name}（${yongElement}）比和，雙方力量相近，事情平穩可控，沒有大波瀾也沒有大驚喜。`,
      advice: '照原計畫推進即可，不需要特別調整；穩住節奏就是最好的選擇。'
    };
  } else if (yongRel === 'generates') {
    result = {
      relation: '用生體',
      level: 5,
      judgment: '大吉',
      tone: '順遂',
      desc: `用卦${yong.name}（${yongElement}）生體卦${ti.name}（${tiElement}），外部條件主動支援你，推動力來自你自己之外。`,
      advice: '這是六爻中最有利的組合之一。適合大膽提出要求、爭取資源，把事情往前推一步。'
    };
  } else if (rel === 'overcomes') {
    result = {
      relation: '體剋用',
      level: 4,
      judgment: '小吉',
      tone: '可為',
      desc: `體卦${ti.name}（${tiElement}）剋用卦${yong.name}（${yongElement}），你握有主導權，但需要主動出手才能制住局面。`,
      advice: '局勢對你有利，但要自己先動。可主動出擊、明確表態，把主導權握在手裡。'
    };
  } else if (rel === 'generates') {
    result = {
      relation: '體生用',
      level: 2,
      judgment: '小凶',
      tone: '耗損',
      desc: `體卦${ti.name}（${tiElement}）生用卦${yong.name}（${yongElement}），你在持續輸出、對方在持續消耗，付出多於回收。`,
      advice: '收斂投入。可以做，但要把成本壓到最低，或先談好回報再開始。'
    };
  } else if (yongRel === 'overcomes') {
    result = {
      relation: '用剋體',
      level: 1,
      judgment: '大凶',
      tone: '受阻',
      desc: `用卦${yong.name}（${yongElement}）剋體卦${ti.name}（${tiElement}），外部壓力明顯大於你的支撐，強行推進只會受損。`,
      advice: '此刻不宜硬碰。延後決策、降低目標、保留退路，把守住資源的優先級放最高。'
    };
  } else {
    result = {
      relation: '無關',
      level: 3,
      judgment: '平',
      tone: '平常',
      desc: `體卦${ti.name}與用卦${yong.name}的五行關係不明顯，沒有明確助力也沒有明顯阻力。`,
      advice: '順其自然即可，把注意力放在流程與細節上。'
    };
  }

  return { ti, yong, tiElement, yongElement, ...result };
}

// ===== 真互卦 =====
/**
 * 真互卦：
 *  - 下互 = 原卦第 2、3、4 爻
 *  - 上互 = 原卦第 3、4、5 爻
 */
function getHuGua(hexagram) {
  const bits = hexagram.bits; // index 0 = 初爻
  const lowerBits = bits.slice(1, 4); // 爻 2,3,4
  const upperBits = bits.slice(2, 5); // 爻 3,4,5

  const lowerTri = TRIGRAMS.find(t => t.binary === lowerBits);
  const upperTri = TRIGRAMS.find(t => t.binary === upperBits);
  const hex = getHexagramByBits(lowerBits + upperBits);

  return {
    upper: upperTri,
    lower: lowerTri,
    name: hex ? hex.name : '—',
    hexagram: hex,
    bits: lowerBits + upperBits
  };
}

// ===== 真變卦 =====
/**
 * 真變卦：動爻陰陽反轉（XOR），其餘爻不變。
 */
function getBianGua(hexagram, movingLine) {
  if (!movingLine || movingLine < 1 || movingLine > 6) return null;

  const chars = hexagram.bits.split('');
  const idx = movingLine - 1;
  chars[idx] = chars[idx] === '1' ? '0' : '1';
  const newBits = chars.join('');

  const hex = getHexagramByBits(newBits);
  if (!hex) return null;

  return {
    ...hex,
    changedBitIndex: idx,
    originalBits: hexagram.bits
  };
}

// ===== 6 爻序列（顯示用，自上而下）=====
/**
 * 建立 6 爻序列（顯示順序：六 → 五 → 四 → 三 → 二 → 初）
 */
function buildSequence(hexagram, movingLine) {
  const bits = hexagram.bits;
  const lines = [];
  for (let num = 6; num >= 1; num--) {
    const idx = num - 1;
    lines.push({
      num,
      yang: bits[idx] === '1',
      moving: movingLine === num
    });
  }
  return lines;
}

// ===== 農曆 / 干支 工具（tyme4ts 驅動）=====
/**
 * 取得指定西曆日期時間的農曆與干支資訊
 */
function getLunarInfo(year, month, day, hour = 0) {
  try {
    const solarDay = SolarDay.fromYmd(year, month, day);
    const solarTime = SolarTime.fromYmdHms(year, month, day, hour, 0, 0);
    const lunarDay = solarDay.getLunarDay();
    const lunarHour = solarTime.getLunarHour();
    const lunarYear = LunarYear.fromYear(lunarDay.getYear());

    const yi = lunarDay.getRecommends().map(t => t.getName());
    const ji = lunarDay.getAvoids().map(t => t.getName());

    const yearSC = lunarYear.getSixtyCycle();
    const monthSC = lunarDay.getMonthSixtyCycle();
    const daySC = lunarDay.getSixtyCycle();
    const hourSC = lunarHour.getSixtyCycle();

    return {
      solarDate: `${year}/${month}/${day}`,
      lunarYear: lunarDay.getYear(),
      lunarMonth: lunarDay.getMonth(),
      lunarDay: lunarDay.getDay(),
      lunarMonthName: lunarDay.getLunarMonth().getName(),
      lunarDayName: lunarDay.getName(),
      lunarFullText: `${lunarYear.getName().replace('农历', '').replace('年', '')}年${lunarDay.getLunarMonth().getName()}${lunarDay.getName()}`,
      yearGanZhi: yearSC.toString(),
      monthGanZhi: monthSC.toString(),
      dayGanZhi: daySC.toString(),
      hourGanZhi: hourSC.toString(),
      hourName: lunarHour.getName(),
      zodiac: yearSC.getEarthBranch().getZodiac().getName(),
      term: toTraditionalTerm(solarDay.getTerm().getName()),
      termDayIndex: solarDay.getTermDay().getDayIndex(),
      yi: toTraditionalList(yi),
      ji: toTraditionalList(ji),
      festival: solarDay.getFestival()?.getName() || lunarDay.getFestival()?.getName() || null,
      week: solarDay.getWeek().getName()
    };
  } catch (e) {
    console.error('農曆轉換失敗:', e);
    return null;
  }
}

/** 取得「此刻」的農曆資訊 */
function getTodayLunarInfo() {
  const now = new Date();
  return getLunarInfo(now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours());
}

// ===== 正統時間起卦 =====
/**
 * 正統時間起卦：
 *   上卦 = (農曆年支數 + 農曆月 + 農曆日) ÷ 8 取餘（餘 0 取 8）
 *   下卦 = (農曆年支數 + 農曆月 + 農曆日 + 時支數) ÷ 8 取餘（餘 0 取 8）
 *   動爻 = (農曆年支數 + 農曆月 + 農曆日 + 時支數) ÷ 6 取餘（餘 0 取 6）
 */
function castByTime(year, month, day, hour) {
  const info = getLunarInfo(year, month, day, hour);
  if (!info) return null;

  const yearNum = EARTH_BRANCHES.indexOf(info.yearGanZhi[1]) + 1;
  const hourNum = EARTH_BRANCHES.indexOf(info.hourGanZhi[1]) + 1;
  const safeYearNum = yearNum > 0 ? yearNum : 1;
  const safeHourNum = hourNum > 0 ? hourNum : 1;

  const sum = safeYearNum + info.lunarMonth + info.lunarDay;
  const sumWithHour = sum + safeHourNum;

  const upperNum = ((sum % 8) + 8) % 8 || 8;
  const lowerNum = ((sumWithHour % 8) + 8) % 8 || 8;
  const movingLine = ((sumWithHour % 6) + 6) % 6 || 6;

  const upperTri = TRIGRAMS[NUMBER_TO_TRIGRAM[upperNum]];
  const lowerTri = TRIGRAMS[NUMBER_TO_TRIGRAM[lowerNum]];

  return {
    upper: NUMBER_TO_TRIGRAM[upperNum],
    lower: NUMBER_TO_TRIGRAM[lowerNum],
    movingLine,
    method: '時間起卦',
    detail: {
      yearNum: safeYearNum,
      lunarMonth: info.lunarMonth,
      lunarDay: info.lunarDay,
      hourNum: safeHourNum,
      upperNum,
      lowerNum,
      movingLine,
      formula: `(${safeYearNum} 支 + ${info.lunarMonth} 月 + ${info.lunarDay} 日) ÷ 8 = ${upperNum} → ${upperTri.name}卦`,
      formula2: `(${safeYearNum} + ${info.lunarMonth} + ${info.lunarDay} + ${safeHourNum} 支) ÷ 8 = ${lowerNum} → ${lowerTri.name}卦`,
      formula3: `(${safeYearNum} + ${info.lunarMonth} + ${info.lunarDay} + ${safeHourNum}) ÷ 6 = ${movingLine} → 第${movingLine}爻動`,
      lunar: info
    }
  };
}

// ===== 完整解卦 =====
/**
 * 起卦主函式
 * @param {{type:'time'|'number'|'text', year?:number, month?:number, day?:number, hour?:number, a?:number, b?:number, text?:string}} input
 */
function divinate(input) {
  if (!input || !input.type) return null;

  let upper, lower, movingLine, method, detail = null;

  if (input.type === 'time') {
    const { year, month, day, hour } = input;
    const cast = castByTime(year, month, day, hour || 0);
    if (!cast) return null;
    ({ upper, lower, movingLine, method, detail } = cast);
  } else if (input.type === 'number') {
    const { a, b } = input;
    const upperNum = (((a - 1) % 8) + 8) % 8 || 8;
    const lowerNum = (((b - 1) % 8) + 8) % 8 || 8;
    const movingSum = Math.abs(a) + Math.abs(b);
    upper = NUMBER_TO_TRIGRAM[upperNum];
    lower = NUMBER_TO_TRIGRAM[lowerNum];
    movingLine = ((movingSum % 6) + 6) % 6 || 6;
    method = '數字起卦';
    detail = {
      upperNum,
      lowerNum,
      movingLine,
      formula: `(${a} − 1) ÷ 8 = ${upperNum} → ${TRIGRAMS[upper].name}卦`,
      formula2: `(${b} − 1) ÷ 8 = ${lowerNum} → ${TRIGRAMS[lower].name}卦`,
      formula3: `(${a} + ${b}) ÷ 6 = ${movingLine} → 第${movingLine}爻動`
    };
  } else if (input.type === 'text') {
    const text = (input.text || '').trim();
    if (!text) return null;
    const count = text.length || 1;
    const upperNum = (count % 8) || 8;
    const lowerNum = ((count + (text.charCodeAt(0) || 0)) % 8) || 8;
    const movingLine = ((count % 6) + 6) % 6 || 6;
    upper = NUMBER_TO_TRIGRAM[upperNum];
    lower = NUMBER_TO_TRIGRAM[lowerNum];
    method = '字數起卦';
    detail = {
      upperNum,
      lowerNum,
      movingLine,
      formula: `字數 ${count} ÷ 8 = ${upperNum} → ${TRIGRAMS[upper].name}卦`,
      formula2: `(${count} + 首字碼 ${text.charCodeAt(0)}) ÷ 8 = ${lowerNum} → ${TRIGRAMS[lower].name}卦`,
      formula3: `${count} ÷ 6 = ${movingLine} → 第${movingLine}爻動`
    };
  } else {
    return null;
  }

  const hexagram = getHexagram(upper, lower);
  if (!hexagram) return null;

  const tiyong = getTiYong(hexagram, movingLine);
  const hugua = getHuGua(hexagram);
  const biangua = getBianGua(hexagram, movingLine);

  const upperTrigram = TRIGRAMS[upper];
  const lowerTrigram = TRIGRAMS[lower];

  const movingLineText = getLineText(hexagram.name, movingLine);

  return {
    engine: 'meihua',
    method,
    input,
    detail,
    hexagram,
    upperTrigram,
    lowerTrigram,
    movingLine,
    movingLineText,
    tiyong,
    hugua,
    biangua,
    guaci: hexagram.guaci,
    sequence: buildSequence(hexagram, movingLine),
    lunar: detail?.lunar || null
  };
}

// ===== 卦象吉凶判定（用於配對金句）=====
/**
 * 依體用 5 級 + 場景判斷吉凶傾向
 * @returns {'good'|'neutral'|'bad'}
 */
function getAuspicious(hexagram, tiyong, scenario) {
  if (!tiyong) return 'neutral';
  const { relation } = tiyong;

  if (relation === '用生體') return 'good';
  if (relation === '比和') return 'neutral';
  if (relation === '體剋用') return scenario === 'consumption' ? 'neutral' : 'good';
  if (relation === '體生用') return 'bad';
  if (relation === '用剋體') return 'bad';
  return 'neutral';
}

/** 取得全部 64 卦 */
function getAllHexagrams() {
  return HEXAGRAMS;
}

export {
  divinate,
  getHexagram,
  getHexagramByBits,
  getHexagramByName,
  getTiYong,
  getHuGua,
  getBianGua,
  getAuspicious,
  getAllHexagrams,
  getLunarInfo,
  getTodayLunarInfo,
  castByTime,
  buildSequence,
  relationOf
};
