/**
 * 八字四柱計算層（tyme4ts 驅動，零新增依賴）
 * - 四柱：與六爻共用 SolarTime → SixtyCycleHour → EightChar 口徑，全站只有一套 23:00 晚子時換日標準
 * - 十神、藏干、十二長生、納音、胎元／命宮／身宮、大運、流年：tyme4ts 原生能力
 * - 本檔只輸出「計算＋事實」；旺衰、喜用神等流派判斷一律留在 bazi-rules.js
 */
import { SolarTime, SolarDay, ChildLimit, Gender } from 'tyme4ts';

export const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
export const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

export const STEM_ELEMENT = {
  甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土',
  己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水'
};
export const STEM_YIN_YANG = {
  甲: '陽', 乙: '陰', 丙: '陽', 丁: '陰', 戊: '陽',
  己: '陰', 庚: '陽', 辛: '陰', 壬: '陽', 癸: '陰'
};
export const BRANCH_ELEMENT = {
  子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火',
  午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水'
};

const GENERATES = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
const OVERCOMES = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

/** 十神：以日主天干為我，對照另一天干 */
export function getTenGod(dayStem, targetStem) {
  const me = STEM_ELEMENT[dayStem];
  const other = STEM_ELEMENT[targetStem];
  if (!me || !other) return '';
  const samePolarity = STEM_YIN_YANG[dayStem] === STEM_YIN_YANG[targetStem];
  if (me === other) return samePolarity ? '比肩' : '劫財';
  if (GENERATES[me] === other) return samePolarity ? '食神' : '傷官';
  if (OVERCOMES[me] === other) return samePolarity ? '偏財' : '正財';
  if (OVERCOMES[other] === me) return samePolarity ? '七殺' : '正官';
  if (GENERATES[other] === me) return samePolarity ? '偏印' : '正印';
  return '';
}

/** 十神 → 五行角色（同我／我生／我剋／剋我／生我） */
export function tenGodRelation(tenGod) {
  if (['比肩', '劫財'].includes(tenGod)) return '同我';
  if (['食神', '傷官'].includes(tenGod)) return '我生';
  if (['偏財', '正財'].includes(tenGod)) return '我剋';
  if (['七殺', '正官'].includes(tenGod)) return '剋我';
  if (['偏印', '正印'].includes(tenGod)) return '生我';
  return '';
}

/** 十二長生：以天干對地支 */
export function getTwelveStage(stem, branch) {
  const CHANG_SHENG = { 甲: '亥', 乙: '午', 丙: '寅', 丁: '酉', 戊: '寅', 己: '酉', 庚: '巳', 辛: '子', 壬: '申', 癸: '卯' };
  const STAGES = ['長生', '沐浴', '冠帶', '臨官', '帝旺', '衰', '病', '死', '墓', '絕', '胎', '養'];
  const si = BRANCHES.indexOf(CHANG_SHENG[stem]);
  const bi = BRANCHES.indexOf(branch);
  if (si < 0 || bi < 0) return '';
  const yang = STEM_YIN_YANG[stem] === '陽';
  return STAGES[yang ? (bi - si + 12) % 12 : (si - bi + 12) % 12];
}

/**
 * 國曆 → 農曆對照（tyme4ts 原生，只換算日期不重排全盤）
 * @returns {{year:number, month:number, day:number, isLeap:boolean, text:string}|null}
 */
export function getLunarDate(year, month, day) {
  if (![year, month, day].every(Number.isFinite)) return null;
  try {
    const solarDay = SolarDay.fromYmd(year, month, day);
    const lunar = solarDay.getLunarDay();
    const lunarMonth = lunar.getLunarMonth();
    const m = lunarMonth.getMonth(); // 閏月為負數
    const isLeap = m < 0;
    const monthAbs = Math.abs(m);
    // LunarDay 未直接給數字日：從該月初一逐日數到目標日
    let cursor = lunarMonth.getFirstDay();
    let d = 1;
    while (cursor.toString() !== lunar.toString() && d < 31) {
      cursor = cursor.next(1);
      d += 1;
    }
    const y = lunarMonth.getLunarYear().getYear();
    return {
      year: y,
      month: monthAbs,
      day: d,
      isLeap,
      text: `農曆 ${y} 年${isLeap ? '閏' : ''}${monthAbs} 月 ${d} 日`
    };
  } catch (e) {
    return null;
  }
}

/** 依出生時辰取得節氣摘要（說明換年／換月邊界） */
function buildSolarTermNote(solarTime) {
  try {
    const term = solarTime.getTerm();
    const termDay = solarTime.getSolarDay().getTermDay();
    const passed = termDay?.getDayIndex?.();
    if (!term || passed === null || passed === undefined) return null;
    return {
      term: term.toString(),
      daysAfter: passed,
      text: `已過${term} ${passed} 天（年柱以立春分界、月柱以十二節分界）`
    };
  } catch (e) {
    return null;
  }
}

/**
 * 排八字盤
 * @param {object} input
 * @param {number} input.year
 * @param {number} input.month
 * @param {number} input.day
 * @param {number|null} [input.hour] 0-23；null／undefined = 時辰不確定
 * @param {number} [input.minute=0]
 * @param {'m'|'f'} [input.gender='m']
 */
export function castBazi({ year, month, day, hour, minute = 0, gender = 'm' }) {
  if (![year, month, day].every(Number.isFinite)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const hasHour = hour !== undefined && hour !== null && Number.isFinite(hour);
  if (hasHour && (hour < 0 || hour > 23)) return null;
  // 先做真實日期驗證（2/30、閏年等），避免 tyme4ts 直接拋錯中斷 UI
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;

  let solarTime;
  try {
    solarTime = SolarTime.fromYmdHms(year, month, day, hasHour ? hour : 0, minute, 0);
  } catch (e) {
    return null;
  }
  const eightChar = solarTime.getSixtyCycleHour().getEightChar();
  const dayStem = eightChar.getDay().getHeavenStem().toString();
  // 真太陽時可能跨日：以實際排出的四柱回填，避免「輸入日」與「排盤日」不一致
  const actualDay = eightChar.getDay();
  const actualDayGanZhi = actualDay.toString();
  const actualBranch = actualDay.getEarthBranch().toString();

  const pillarDefs = [
    { key: 'year', label: '年柱', cycle: eightChar.getYear() },
    { key: 'month', label: '月柱', cycle: eightChar.getMonth() },
    { key: 'day', label: '日柱', cycle: eightChar.getDay() },
    { key: 'hour', label: '時柱', cycle: hasHour ? eightChar.getHour() : null }
  ];

  const pillars = pillarDefs.map(({ key, label, cycle }) => {
    if (!cycle) {
      return {
        key, label, ganZhi: '—', stem: null, branch: null,
        stemElement: null, branchElement: null, tenGod: '時辰未定',
        hiddenStems: [], stage: null, sound: null, xunKong: [], isDayMaster: false
      };
    }
    const stem = cycle.getHeavenStem().toString();
    const branch = cycle.getEarthBranch().toString();
    const isDay = key === 'day';
    return {
      key,
      label,
      ganZhi: cycle.toString(),
      // 旬空：各柱六十甲子所屬旬的空亡兩支（tyme4ts 原生）
      xunKong: cycle.getExtraEarthBranches().map(b => b.toString()),
      stem,
      branch,
      stemElement: STEM_ELEMENT[stem],
      branchElement: BRANCH_ELEMENT[branch],
      tenGod: isDay ? '日主' : getTenGod(dayStem, stem),
      isDayMaster: isDay,
      hiddenStems: (cycle.getEarthBranch().getHideHeavenStems() || []).map(h => {
        const hs = h.getHeavenStem().toString();
        return { stem: hs, element: STEM_ELEMENT[hs], tenGod: getTenGod(dayStem, hs) };
      }),
      stage: getTwelveStage(dayStem, branch),
      sound: cycle.getSound()?.toString?.() || null
    };
  });

  // 起運與十年大運（僅在時辰確定時計算，避免假精確）
  let childLimit = null;
  // 時辰未定時不計算起運與大運：以 0 時硬算會給出假精確的結果
  if (hasHour) {
    try {
      childLimit = ChildLimit.fromSolarTime(solarTime, gender === 'f' ? Gender.WOMAN : Gender.MAN);
    } catch (e) {
      childLimit = null;
    }
  }

  const decades = [];
  if (childLimit) {
    let df = childLimit.getStartDecadeFortune();
    for (let i = 0; i < 9 && df; i += 1) {
      const fortunes = [];
      let f = df.getStartFortune();
      for (let j = 0; j < 10 && f; j += 1) {
        const fCycle = f.getSixtyCycle();
        fortunes.push({
          age: f.getAge(),
          ganZhi: fCycle.toString(),
          // 當年十神：以流年天干對日主
          tenGod: getTenGod(dayStem, fCycle.getHeavenStem().toString()),
          year: f.getSixtyCycleYear()?.getYear?.() ?? null
        });
        f = f.next(1);
      }
      const dfCycle = df.getSixtyCycle();
      decades.push({
        index: i,
        ganZhi: dfCycle.toString(),
        // 大運十神：以本運天干對日主
        tenGod: getTenGod(dayStem, dfCycle.getHeavenStem().toString()),
        startAge: df.getStartAge(),
        endAge: df.getEndAge(),
        startYear: df.getStartSixtyCycleYear()?.getYear?.() ?? null,
        endYear: df.getEndSixtyCycleYear()?.getYear?.() ?? null,
        fortunes
      });
      df = df.next(1);
    }
  }

  const thisYear = new Date().getFullYear();
  for (const d of decades) {
    if (d.startYear !== null && thisYear >= d.startYear && thisYear <= d.endYear) d.isCurrent = true;
  }
  // 流年 / 大運十神：需日主天干，放在 decades 建好後統一補（避免 loop 內互相依賴）
  for (const d of decades) {
    for (const f of d.fortunes) {
      if (!f.tenGod) f.tenGod = getTenGod(dayStem, f.ganZhi[0]);
    }
    if (!d.tenGod) d.tenGod = getTenGod(dayStem, d.ganZhi[0]);
  }

  return {
    engine: 'bazi',
    hasHour,
    gender: gender === 'f' ? '女' : '男',
    solarDate: { year, month, day, hour: hasHour ? hour : null, minute },
    // 實際排盤日（23:00 晚子時或真太陽時跨日時可能與輸入日不同）
    dayGanZhi: actualDayGanZhi,
    dayBranch: actualBranch,
    lunarDate: getLunarDate(year, month, day),
    pillars,
    dayMaster: {
      stem: dayStem,
      element: STEM_ELEMENT[dayStem],
      yinYang: STEM_YIN_YANG[dayStem]
    },
    fourPillarsText: pillars.filter(p => p.branch).map(p => p.ganZhi).join(' '),
    fetalOrigin: eightChar.getFetalOrigin().toString(),
    // 命宮／身宮依時辰而定：時辰未定時不得以 0 時偷算，回傳 null 由 UI 明示「不推算」
    ownSign: hasHour ? eightChar.getOwnSign().toString() : null,
    bodySign: hasHour ? eightChar.getBodySign().toString() : null,
    // 以日柱為主的旬空（四柱各自的 xunKong 另見 pillars）
    dayXunKong: eightChar.getDay().getExtraEarthBranches().map(b => b.toString()),
    startAge: childLimit ? {
      years: childLimit.getYearCount(),
      months: childLimit.getMonthCount(),
      days: childLimit.getDayCount(),
      startTime: childLimit.getStartTime()?.toString?.() || null,
      forward: childLimit.isForward()
    } : null,
    decades,
    solarTermNote: buildSolarTermNote(solarTime)
  };
}
