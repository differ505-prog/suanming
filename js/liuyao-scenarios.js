/**
 * v5.2 六爻實戰主題矩陣（V52-2）
 *
 * 目的：免除手機端「40 選單焦慮」，把散亂的問事場景收斂成
 *  「10 大主題 → 36 細項」的兩層選擇，並提供：
 *  - 代占對象切換（自占／父母／子女／兄弟／朋友）
 *  - 問句關鍵字「智慧推薦」（一鍵套用最合適的場景）
 *  - 六獸 × 六親 30 組白話垂象庫（垂象 = 事象的具體徵兆）
 *
 * 相容性保證：`#ly-scenario` 的既有 6 個舊值
 * （career / love / consumption / health / study / general）
 * 全部映射到本模組的對應場景，既有流程零退化。
 */

import { toTraditionalList } from './zh-hant.js';
import { shiftGanZhi } from './liuyao-core.js';

// ==========================================================================
// 1. 10 大主題 × 36 細項
// ==========================================================================

/**
 * 10 大實戰主題矩陣
 * 每個主題含：id（舊值相容）、group、label、icon、relative（用神六親）、
 *            items（細項）、disclaimer（合規免責，僅健康／官司需要）
 */
export const SCENARIO_MATRIX = [
  {
    id: 'career',
    group: '事業職場',
    label: '事業職場',
    icon: 'briefcase',
    relative: '官鬼',
    hint: '工作職涯、升遷任職、轉職創業、老闆同事、考取證照',
    items: [
      { id: 'career_promotion', label: '升遷／調職', keywords: ['升遷', '升官', '調職', '轉職', '升'] },
      { id: 'career_interview', label: '面試／求職', keywords: ['面試', '求職', '應徵', '找工作', '履歷'] },
      { id: 'career_boss', label: '與上司相處', keywords: ['老闆', '主管', '上司', '領導', '頂頭'] },
      { id: 'career_startup', label: '創業／經營', keywords: ['創業', '開店', '經營', '自己當'] },
      { id: 'career_contract', label: '合約／Offer', keywords: ['合約', '契約', 'offer', '錄取', '聘書'] }
    ]  },
  {
    id: 'love',
    group: '感情婚姻',
    label: '感情婚姻',
    icon: 'heart',
    relative: '妻財',
    hint: '戀愛交往、求婚結婚、對方心意、第三者、復合',
    items: [
      { id: 'love_new', label: '新戀／曖昧', keywords: ['暗戀', '單戀', '曖昧', '喜歡', '追求'] },
      { id: 'love_existing', label: '交往中', keywords: ['交往', '男朋友', '女朋友', '另一半', '男友', '女友'] },
      { id: 'love_marry', label: '求婚／結婚', keywords: ['求婚', '結婚', '嫁', '娶', '婚禮', '訂婚'] },
      { id: 'love_reconcile', label: '復合／挽回', keywords: ['復合', '挽回', '複合', '前任', '回頭'] },
      { id: 'love_meet', label: '何時遇正緣', keywords: ['何時', '遇到', '正緣', '桃花', '對象'] }
    ]
  },
  {
    id: 'consumption',
    group: '財運投資',
    label: '財運投資',
    icon: 'coins',
    relative: '妻財',
    hint: '買賣股票、房貸租屋、收入支出、遺失物、借貸',
    items: [
      { id: 'money_stock', label: '股票／投資', keywords: ['股票', '投資', '基金', '標的', '獲利'] },
      { id: 'money_property', label: '房貸／租屋', keywords: ['房貸', '租屋', '買房', '租房', '房東', '押金'] },
      { id: 'money_income', label: '收入／支出', keywords: ['收入', '支出', '花錢', '省錢', '發薪', '理財'] },
      { id: 'money_lost', label: '遺失／失物', keywords: ['遺失', '掉了', '不見', '失物', '找回', '被偷'] },
    ]
  },
  {
    id: 'study',
    group: '學業考試',
    label: '學業考試',
    icon: 'book',
    relative: '父母',
    hint: '升學、考試、證照、獎學金、留學、報告論文',
    items: [
      { id: 'study_exam', label: '考試／升學', keywords: ['考試', '升學', '上榜', '落榜', '成績', '排名'] },
      { id: 'study_license', label: '證照／專業資格', keywords: ['證照', '資格', '考照', '執照', '技檢'] },
      { id: 'study_scholarship', label: '獎學金／成績', keywords: ['獎學金', '成績', '排名', '保送', '第一名'] },
      { id: 'study_abroad', label: '留學／出國', keywords: ['留學', '出國', '交換', '申請', '簽證'] }
    ]
  },
  {
    id: 'fengshui',
    group: '居家風水',
    label: '居家風水',
    icon: 'home',
    relative: '世爻',
    hint: '搬遷、裝修、租房選擇、方位動線、家中平安',
    items: [
      { id: 'home_move', label: '搬家／遷移', keywords: ['搬家', '遷移', '搬', '入住', '換屋'] },
      { id: 'home_reno', label: '裝修／修繕', keywords: ['裝修', '修繕', '設計', '改屋', '工程'] },
      { id: 'home_buy', label: '買房／選屋', keywords: ['買房', '選屋', '看房', '房屋', '中古'] },
    ]
  },
  {
    id: 'health',
    group: '健康醫療',
    label: '健康醫療',
    icon: 'heart-pulse',
    relative: '子孫',
    hint: '身體狀況、壓力來源、術後恢復、就醫時機',
    disclaimer: '本卦僅供理解自身狀態與心態趨勢，不能取代醫療專業診斷。若有持續不適，請立即諮詢合格醫療院所；急症請撥打 119。',
    items: [
      { id: 'health_body', label: '身體狀況', keywords: ['身體', '健康', '生病', '不舒服', '體質'] },
      { id: 'health_stress', label: '壓力／焦慮', keywords: ['壓力', '焦慮', '失眠', '情緒', '憂鬱', '煩'] },
      { id: 'health_treatment', label: '就醫／治療', keywords: ['就醫', '看醫生', '手術', '治療', '住院', '吃藥'] },
    ]
  },
  {
    id: 'fertility',
    group: '求子寵物',
    label: '求子寵物',
    icon: 'baby',
    relative: '子孫',
    hint: '求子、懷孕、寵物飼養、魚花植物、育兒',
    items: [
      { id: 'fert_baby', label: '求子／懷孕', keywords: ['求子', '懷孕', '生小孩', '備孕'] },
      { id: 'fert_pet', label: '寵物／養殖', keywords: ['寵物', '貓', '狗', '魚', '養殖', '植物'] },
      { id: 'fert_breed', label: '育兒／教養', keywords: ['育兒', '教養', '帶小孩', '幼兒'] }
    ]
  },
  {
    id: 'lawsuit',
    group: '官司訴訟',
    label: '官司訴訟',
    icon: 'scale',
    relative: '官鬼',
    hint: '打官司、糾紛仲裁、索賠、簽約糾紛、應訴',
    disclaimer: '本卦僅供理解事情發展傾向與自身處境，不構成任何法律意見。涉及訴訟請務必諮詢合格律師或所屬機關法制單位。',
    items: [
      { id: 'law_sue', label: '打官司／訴訟', keywords: ['官司', '訴訟', '打官司', '起訴', '法院', '開庭'] },
      { id: 'law_dispute', label: '糾紛／仲裁', keywords: ['糾紛', '仲裁', '調解', '公證', '和解'] },
      { id: 'law_claim', label: '索賠／求償', keywords: ['索賠', '求償', '賠償', '欠款'] },
    ]
  },
  {
    id: 'dream',
    group: '夢境憂疑',
    label: '夢境憂疑',
    icon: 'moon',
    relative: '世爻',
    hint: '夢境吉凶、疑神疑鬼、心結、尋人尋物、迷路',
    items: [
      { id: 'dream_omen', label: '夢境吉凶', keywords: ['夢', '夢境', '夢見', '噩夢', '托夢'] },
      { id: 'dream_doubt', label: '疑神疑鬼', keywords: ['疑神疑鬼', '心結', '不安心', '奇怪', '不安'] },
      { id: 'dream_person', label: '尋人／找人', keywords: ['找人', '尋人', '失散', '下落', '聯絡不上'] },
    ]
  },
  {
    id: 'general',
    group: '失物出行雜占',
    label: '失物出行雜占',
    icon: 'compass',
    relative: '世爻',
    hint: '出行方位、物品尋找、行程順利、綜合雜問',
    items: [
      { id: 'gen_travel', label: '出行／方位', keywords: ['出行', '方位', '旅行', '去哪', '方向', '開車'] },
      { id: 'gen_item', label: '尋物／下落', keywords: ['尋物', '在哪', '下落', '東西', '物品'] },
      { id: 'gen_journey', label: '行程／順利', keywords: ['行程', '順利', '平安', '出差'] },
    ]
  }
];

// ==========================================================================
// 2. 舊值相容映射（#ly-scenario 既有 6 個值 + 感情性別衍生值）
// ==========================================================================

/** 舊場景值 → 新主題 id */
export const LEGACY_SCENARIO_MAP = {
  career: 'career',
  love: 'love',
  love_female: 'love',
  love_male: 'love',
  consumption: 'consumption',
  health: 'health',
  study: 'study',
  general: 'general'
};

/** 全部合法的主題 id 集合 */
/** 全部合法的細項 id 集合 */
export const SCENARIO_ITEM_IDS = SCENARIO_MATRIX.flatMap(s => s.items.map(i => i.id));

// ==========================================================================
// 3. 代占對象切換
// ==========================================================================

/** 代占對象：relative = 對象的六親；perspective = 敘述視角 */
export const CAST_TARGETS = [
  {
    id: 'self',
    label: '自占',
    icon: 'user',
    relative: null,
    perspective: '為自己占：直接看用神與世爻代表你本人的處境。',
    hint: '事情與你直接相關，用神即你所關心之事。'
  },
  {
    id: 'parent',
    label: '代占父母',
    icon: 'users',
    relative: '父母',
    perspective: '為父母占：看父母爻的旺衰與好壞。',
    hint: '占父母親近、長輩之事。'
  },
  {
    id: 'child',
    label: '代占子女',
    icon: 'baby',
    relative: '子孫',
    perspective: '為子女占：看子孫爻的旺衰與好壞。',
    hint: '占子女、晚輩之事。'
  },
  {
    id: 'sibling',
    label: '代占兄弟',
    icon: 'users',
    relative: '兄弟',
    perspective: '為兄弟占：看兄弟爻的旺衰與好壞。',
    hint: '占手足、同輩之事。'
  },
  {
    id: 'friend',
    label: '代占朋友',
    icon: 'user-check',
    relative: '兄弟',
    perspective: '為朋友占：看兄弟爻（平輩）之旺衰與好壞。',
    hint: '占朋友、同輩之事。'
  }
];

// ==========================================================================
// 4. 問句關鍵字智慧推薦
// ==========================================================================

/**
 * 依問句關鍵字推薦最適合的場景（細項優先，其次主題）
 * @param {string} question 使用者的問句
 * @returns {{ scenarioId: string, itemId: string|null, score: number, reason: string }|null}
 */
export function recommendScenario(question) {
  if (typeof question !== 'string' || !question.trim()) return null;

  // 注意：toTraditionalList 接受「字串陣列」，故以 [text] 形式呼叫
  const text = toTraditionalList([question.trim().toLowerCase()])[0] || question.trim().toLowerCase();

  const hits = [];

  for (const group of SCENARIO_MATRIX) {
    for (const item of group.items) {
      const keywords = (item.keywords || []).map(k => toTraditionalList([String(k).toLowerCase()])[0] || String(k).toLowerCase());
      let score = 0;
      const matched = [];
      for (const kw of keywords) {
        if (!kw) continue;
        if (text.includes(kw)) {
          // 關鍵字越長越具指標性
          score += kw.length >= 3 ? 3 : 2;
          matched.push(kw);
        }
      }
      if (score > 0) {
        hits.push({
          scenarioId: group.id,
          itemId: item.id,
          score,
          label: item.label,
          groupLabel: group.label,
          matched
        });
      }
    }
  }

  if (!hits.length) return null;

  hits.sort((a, b) => b.score - a.score);
  const best = hits[0];

  return {
    scenarioId: best.scenarioId,
    itemId: best.itemId,
    score: best.score,
    label: best.label,
    groupLabel: best.groupLabel,
    matched: best.matched,
    reason: `問句中的「${best.matched.join('、')}」對應「${best.groupLabel}・${best.label}」，已為你套用最合適的用神。`
  };
}

/**
 * 六親關鍵字映射表（用於「提問 → 主用神／副用神」自動映射）
 */
const USE_GOD_KEYWORDS = {
  父母: {
    scenarioId: 'study',
    hint: '文件、證照、課程結業、報告、長輩與審核憑證',
    keywords: [
      '課程', '課', '上課', '畢業', '結業', '證照', '執照', '考試', '考照',
      '報告', '論文', '作業', '文書', '文件', '合約', '契約', '簽證', '申請',
      '資格', '成績', '上榜', '學業', '學習', '進修', '師長', '老師', '長輩', '父母'
    ]
  },
  子孫: {
    scenarioId: 'general',
    hint: '作品、成品完成度、修復製作、創作與放鬆享樂體驗',
    keywords: [
      '完成度', '板子', '作品', '修復', '製作', '創作',
      '產出', '成品', '設計', '手作', '施工', '修', '放鬆',
      '快樂', '解壓', '享樂', '娛樂', '玩樂', '好玩', '開心', '聚會', '夜店', '酒吧', '按摩', '喝酒',
      '健康', '身體', '小孩', '子女', '寵物'
    ]
  },
  兄弟: {
    scenarioId: 'general',
    hint: '同儕、夥伴、競爭者、同事與資源分攤',
    keywords: ['同儕', '競爭', '同事', '同學', '合夥', '夥伴', '朋友', '同輩', '分攤', '手足', '兄弟']
  },
  妻財: {
    scenarioId: 'consumption',
    hint: '金錢、報價、預算、消費回報與異性對象／伴侶關係',
    keywords: [
      '報價', '金錢', '薪資', '薪水', '收入', '預算', '成本', '價格', '費用',
      '花錢', '花費', '消費', '划算', '值得', '買賣', '投資', '獲利', '賠償', '房租', '貸款', '錢', '財',
      '太太', '老婆', '妻子', '伴侶', '女朋友', '女友',
      '聯繫方式', '聯絡方式', '加微信', '微信', 'line', 'ig', '電話', '號碼',
      '女同學', '女生', '女孩', '美女', '搭話', '搭訕', '告白', '約出來', '要電話', '要聯絡', '要聯繫'
    ]
  },
  官鬼: {
    scenarioId: 'career',
    hint: '壓力、負荷趕工、加班、審核考核、主管責任、查緝約束與風險',
    keywords: [
      '加班趕工', '趕工', '加班',
      '審核', '審查', '考核', '壓力', '主管', '上司', '老闆', '升遷', '官司',
      '訴訟', '處分', '責任', '風險', '故障', '延誤', '規定', '面試', '求職', '職位',
      '查緝', '臨檢', '掃黃', '警察', '違法', '灰色產業', '灰色', '灰產', '特種場所', '罰款', '出事', '踩雷', '被抓', '被發現', '麻煩', '安全',
      '男同學', '男生', '男朋友', '男友'
    ]
  }
};

/**
 * 將提問拆分為「背景場景」與「核心決策子句」（防止背景詞劫持主用神與方案文案）
 * @param {string} question
 * @returns {{ contextScene: string, decisionClause: string, decisionVerb: string, targetEntity: string, decisionDomain: string, optionALabel: string, optionBLabel: string }}
 */
export function extractDecisionIntent(question) {
  const raw = typeof question === 'string' ? question.trim() : '';
  const text = raw ? (toTraditionalList([raw])[0] || raw) : '';
  if (!text) {
    return {
      contextScene: '', decisionClause: '', decisionVerb: '', targetEntity: '',
      decisionDomain: 'general', optionALabel: '積極／照做', optionBLabel: '保守／暫緩'
    };
  }

  let decisionClause = '';
  let contextScene = '';
  const decisionMatch = text.match(/(?:在考慮|猶豫|想問|請問)?((?:要不要|該不該|應不應該|值不值得|適不適合|能不能|是否[要該]|[^\s，。！？；（）()]{1,20}還是)[^，。！？；（）()]{1,36}|要[^，。！？；（）()]{1,10}嗎)/);
  if (decisionMatch) {
    decisionClause = decisionMatch[1].replace(/[呢嗎啊嘛呀啦？?\s]+$/g, '').trim();
    contextScene = text.replace(decisionMatch[0], ' ').replace(/\s*[，。、；]\s*/g, '、').replace(/（\s*）/g, '').replace(/^[，。、；\s]+|[，。、；呢嗎？?\s]+$/g, '').trim();
  } else {
    decisionClause = text;
  }

  const dcLower = (decisionClause.length <= 4 ? text : decisionClause).toLowerCase();
  const isSocial = /(聯繫方式|聯絡方式|微信|line|ig|電話|號碼|搭話|搭訕|告白|女同學|男同學|女生|男生|約會|約出來|認識|曖昧|復合|對象|女友|男友)/.test(dcLower);
  const isDeadline = /(加班|趕工|板子|修完|期限|交件|如期|通宵|熬夜)/.test(dcLower);
  const isFinance = /(買|賣|投資|花錢|報價|漲跌|借錢|簽約|預算|股票|基金)/.test(dcLower);
  const isCareer = /(離職|轉職|升遷|面試|offer|主管|老闆|工作|換工作)/i.test(dcLower);
  const isStudy = /(考試|證照|畢業|報告|論文|進修|報名)/.test(dcLower);

  let decisionDomain = 'general';
  let optionALabel = '積極／照做';
  let optionBLabel = '保守／暫緩';
  if (isSocial) {
    decisionDomain = 'social';
    optionALabel = '主動出擊／開口試探';
    optionBLabel = '暫緩／順其自然維持互動';
  } else if (isDeadline) {
    decisionDomain = 'deadline';
    optionALabel = '積極／趕工／照做';
    optionBLabel = '保守／常規／緩衝';
  } else if (isFinance) {
    decisionDomain = 'finance';
    optionALabel = '投入／出手';
    optionBLabel = '觀望／保留現金';
  } else if (isCareer) {
    decisionDomain = 'career';
    optionALabel = '推進／異動';
    optionBLabel = '留守／先觀望';
  } else if (isStudy) {
    decisionDomain = 'study';
    optionALabel = '全力衝刺／報名';
    optionBLabel = '調整節奏／延後';
  }

  const verbMatch = decisionClause.match(/(要聯繫方式|要聯絡方式|加微信|加line|要電話|搭訕|告白|約出來|加班[^\s，。]*|離職|轉職|告白|買|賣|簽|報名)/i);
  const targetMatch = decisionClause.match(/(?:跟|向|找|給)([^，。！？]{1,18}?)(?:要|加|問|談|告白|約|$)/);

  return {
    contextScene,
    decisionClause,
    decisionVerb: verbMatch ? verbMatch[1] : '',
    targetEntity: targetMatch ? targetMatch[1].trim() : '',
    decisionDomain,
    optionALabel,
    optionBLabel
  };
}

/**
 * 依使用者提問自動推導主用神與副用神（避免明確提問仍落回「整體形勢」）
 * @param {string} question
 * @returns {{ primary: object|null, secondary: object|null, candidates: object[] }|null}
 */
export function inferUseGodFromQuestion(question) {
  if (typeof question !== 'string' || !question.trim()) return null;
  const intent = extractDecisionIntent(question);
  const coreText = toTraditionalList([intent.decisionClause.toLowerCase()])[0] || intent.decisionClause.toLowerCase();
  const bgText = toTraditionalList([(intent.contextScene || '').toLowerCase()])[0] || (intent.contextScene || '').toLowerCase();
  const fullText = toTraditionalList([question.trim().toLowerCase()])[0] || question.trim().toLowerCase();

  const scoreAgainst = (srcText, weight) => {
    const map = {};
    if (!srcText) return map;
    // 跨六親統一由長至短消耗多字詞（例如「女同學」先歸妻財，不再讓「同學」重複誤計為兄弟）
    const allEntries = [];
    for (const [relative, cfg] of Object.entries(USE_GOD_KEYWORDS)) {
      for (const kw of cfg.keywords) {
        const normKw = toTraditionalList([kw.toLowerCase()])[0] || kw.toLowerCase();
        if (normKw) allEntries.push({ relative, kw, normKw });
      }
    }
    allEntries.sort((a, b) => b.normKw.length - a.normKw.length);

    let residual = srcText;
    for (const { relative, kw, normKw } of allEntries) {
      if (normKw.length === 1) {
        if (map[relative]?.matched?.some(m => m.length >= 2 && m.includes(normKw))) continue;
      }
      if (residual.includes(normKw)) {
        if (!map[relative]) map[relative] = { score: 0, matched: [] };
        map[relative].score += (normKw.length >= 3 ? 4 : (normKw.length === 2 ? 3 : 1)) * weight;
        map[relative].matched.push(kw);
        if (normKw.length >= 2) residual = residual.split(normKw).join(' ');
      }
    }
    return map;
  };

  // 核心決策子句權重 2x，背景場景權重 1x（防止背景詞劫持核心問題，亦保留「修3張板子」等實質工作量）
  const hasSplit = Boolean(intent.contextScene && intent.decisionClause && intent.contextScene !== intent.decisionClause);
  const coreMap = hasSplit ? scoreAgainst(coreText, 2) : scoreAgainst(fullText, 1);
  const bgMap = hasSplit ? scoreAgainst(bgText, 1) : {};

  const hits = [];
  for (const [relative, cfg] of Object.entries(USE_GOD_KEYWORDS)) {
    const c = coreMap[relative];
    const b = bgMap[relative];
    const score = (c?.score || 0) + (b?.score || 0);
    if (score <= 0) continue;
    const matched = [...new Set([...(c?.matched || []), ...(b?.matched || [])])];
    hits.push({
      relative,
      scenarioId: cfg.scenarioId,
      hint: cfg.hint,
      score,
      inDecision: Boolean(c),
      matched
    });
  }

  if (!hits.length) return null;

  // 若決策領域為社交試探（如「要不要跟女同學要聯繫方式」），且已命中妻財／官鬼，優先排除純背景子孫詞
  if (intent.decisionDomain === 'social' && hits.some(h => h.relative === '妻財' || h.relative === '官鬼')) {
    hits.sort((a, b) => {
      if (a.inDecision !== b.inDecision) return (b.inDecision ? 1 : 0) - (a.inDecision ? 1 : 0);
      if (b.score !== a.score) return b.score - a.score;
      const priority = { 妻財: 5, 官鬼: 4, 父母: 3, 兄弟: 2, 子孫: 1 };
      return (priority[b.relative] || 0) - (priority[a.relative] || 0);
    });
  } else {
    hits.sort((a, b) => {
      if (a.inDecision !== b.inDecision) return (b.inDecision ? 1 : 0) - (a.inDecision ? 1 : 0);
      if (b.score !== a.score) return b.score - a.score;
      const priority = { 父母: 5, 官鬼: 4, 妻財: 3, 子孫: 2, 兄弟: 1 };
      return (priority[b.relative] || 0) - (priority[a.relative] || 0);
    });
  }

  // 若非社交題且同時含「畢業＋課程」，結果標的為父母（能否如期結業）
  const parentHit = hits.find(h => h.relative === '父母');
  if (intent.decisionDomain !== 'social' && parentHit && parentHit.matched.includes('畢業') && parentHit.matched.some(k => k.includes('課'))) {
    const idx = hits.indexOf(parentHit);
    if (idx > 0) {
      hits.splice(idx, 1);
      hits.unshift(parentHit);
    }
  }

  // 若僅剩背景詞命中的副用神且與核心領域無關（如社交題的背景「修復／板子」），不硬列副用神
  let secondary = hits[1] || null;
  if (
    secondary &&
    intent.decisionDomain === 'social' &&
    secondary.relative === '子孫' &&
    (!secondary.inDecision || secondary.matched.every(k => ['修復', '板子', '修', '課程', '課'].includes(k)))
  ) {
    secondary = null;
  }

  return {
    primary: hits[0] || null,
    secondary,
    intent,
    candidates: hits
  };
}

/**
 * 偵測提問是否為二選一／要不要的決策型問題
 * @param {string} question
 * @returns {{ isDecision: boolean, type: 'yes_no'|'choice'|null, trigger: string|null, optionA: string|null, optionB: string|null, domain: string, optionALabel: string, optionBLabel: string }}
 */
export function detectDecisionQuestion(question) {
  if (typeof question !== 'string' || !question.trim()) {
    return {
      isDecision: false, type: null, trigger: null, optionA: null, optionB: null,
      domain: 'general', optionALabel: '積極／照做', optionBLabel: '保守／暫緩'
    };
  }
  const text = toTraditionalList([question.trim()])[0] || question.trim();
  const intent = extractDecisionIntent(question);

  // 允許「，還是」這種逗號分隔的選擇句（如「要聯絡方式，還是等她畢業」）
  const choiceMatch = text.match(/([^。！？（）()]{1,30}?)[，,、\s]*還是\s*([^。！？（）()]{1,40})/);
  if (choiceMatch) {
    // 不在詞中間截斷：A 取「還是」前最後一個子句、B 取整段剩餘子句（僅去除語氣詞）
    const cleanClause = (s, max) => {
      const seg = s.split(/[。；]/).filter(Boolean).pop() || s;
      // 僅去除無語意的發語詞「說」與空白，保留「等／先」等有義動詞
      const trimmed = seg.replace(/^[的說\s]+/, '').replace(/[呢嗎啊嘛呀啦？?\s]+$/g, '').trim();
      return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
    };
    const a = cleanClause(choiceMatch[1], 26) || choiceMatch[1].trim();
    const b = cleanClause(choiceMatch[2], 30) || choiceMatch[2].trim();
    return {
      isDecision: true,
      type: 'choice',
      trigger: '還是',
      optionA: `方案 A：${a}`,
      optionB: `方案 B：${b}`,
      domain: intent.decisionDomain,
      optionALabel: intent.optionALabel,
      optionBLabel: intent.optionBLabel
    };
  }

  const yesNoPatterns = [
    { re: /要不要([^，。！？（）()]{1,36})/, label: '要不要' },
    { re: /該不該([^，。！？（）()]{1,36})/, label: '該不該' },
    { re: /應不應該([^，。！？（）()]{1,36})/, label: '應不應該' },
    { re: /值不值得([^，。！？（）()]{1,36})/, label: '值不值得' },
    { re: /適不適合([^，。！？（）()]{1,36})/, label: '適不適合' },
    { re: /是否[要該]([^，。！？（）()]{1,36})/, label: '是否要／該' },
    { re: /能不能([^，。！？（）()]{1,36})/, label: '能不能' },
    { re: /要([^，。！？（）()]{1,10})嗎/, label: '要…嗎' }
  ];

  for (const p of yesNoPatterns) {
    const m = text.match(p.re);
    if (m) {
      const action = (m[1] || '').replace(/[呢嗎啊嘛呀啦？?\s]+$/g, '').trim();
      const shortAction = action.length > 26 ? `${action.slice(0, 26)}…` : action;
      return {
        isDecision: true,
        type: 'yes_no',
        trigger: p.label,
        optionA: shortAction ? `方案 A：執行「${shortAction}」` : '方案 A：採取行動',
        optionB: shortAction ? `方案 B：暫不「${shortAction}」` : '方案 B：維持現狀／暫不執行',
        domain: intent.decisionDomain,
        optionALabel: intent.optionALabel,
        optionBLabel: intent.optionBLabel
      };
    }
  }

  return {
    isDecision: false, type: null, trigger: null, optionA: null, optionB: null,
    domain: intent.decisionDomain, optionALabel: intent.optionALabel, optionBLabel: intent.optionBLabel
  };
}

/**
 * 偵測當日指定鐘點並以五鼠遁推算流時干支（供「今天6點後」類題型對齊時間尺度）
 */
/**
 * 判斷用神極性：beneficial（正向求成：強＝有利） vs risk（避險忌旺：官鬼強＝風險升溫）
 * 僅在「官鬼」作為主用神且提問指向風險／查緝／違法／麻煩等避險情境時反轉（排除升遷／面試／求職／審核等正向職涯）
 */
export function inferUseGodPolarity(question, useGod) {
  if (!useGod || useGod.relative !== '官鬼') return 'beneficial';
  const raw = typeof question === 'string' ? question.trim() : '';
  const text = raw ? (toTraditionalList([raw])[0] || raw) : '';
  if (!text) return 'beneficial';
  const isCareerGoal = /(升遷|求職|面試|錄取|職位|轉職|加薪|升職|上榜)/.test(text);
  const isRiskAvoidance = /(查緝|臨檢|掃黃|警察|違法|灰色產業|灰色|灰產|特種場所|罰款|出事|踩雷|被抓|被發現|麻煩|風險|安全嗎|安全不安全|官司|處分|延誤|故障)/.test(text);
  if (isRiskAvoidance && !isCareerGoal) return 'risk';
  return 'beneficial';
}

export function detectIntradayHour(question, dayStem, dayBranch, yaoList = [], monthBranch = null, dayGanZhi = null, castHourBranch = null, tripleHarmonies = [], kongBranches = []) {
  if (typeof question !== 'string' || !dayStem) return null;
  // 所有 +N 日一律由起柱干支統一換算（60 甲子循環），避免干、支各自 +N 造成錯日。
  const shiftDay = (n) => (dayGanZhi
    ? shiftGanZhi(dayGanZhi, n)
    : shiftGanZhi(`${dayStem}${dayBranch}`, n));
  const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  const ZI_START = { 甲: 0, 己: 0, 乙: 2, 庚: 2, 丙: 4, 辛: 4, 丁: 6, 壬: 6, 戊: 8, 癸: 8 };
  const CLASH = { 子: '午', 午: '子', 丑: '未', 未: '丑', 寅: '申', 申: '寅', 卯: '酉', 酉: '卯', 辰: '戌', 戌: '辰', 巳: '亥', 亥: '巳' };
  const COMBINE = { 子: '丑', 丑: '子', 寅: '亥', 亥: '寅', 卯: '戌', 戌: '卯', 辰: '酉', 酉: '辰', 巳: '申', 申: '巳', 午: '未', 未: '午' };
  const HOUR_MID = { 子: 0, 丑: 2, 寅: 4, 卯: 6, 辰: 8, 巳: 10, 午: 12, 未: 14, 申: 16, 酉: 18, 戌: 20, 亥: 22 };

  const buildUpcomingHours = (baseStem, baseBranch, startBranch, targetDayOffset = 0, maxSteps = 5) => {
    const startIdx = BRANCHES.indexOf(startBranch);
    if (startIdx < 0) return [];
    const list = [];
    for (let step = 0; step < maxSteps; step += 1) {
      const rawIdx = startIdx + step;
      const dayOffset = targetDayOffset + Math.floor(rawIdx / 12);
      const bIdx = rawIdx % 12;
      const hBranch = BRANCHES[bIdx];
      const dayInfo = dayOffset === 0
        ? { stem: baseStem, branch: baseBranch }
        : (shiftDay(dayOffset) || { stem: baseStem, branch: baseBranch });
      const ziStart = ZI_START[dayInfo.stem];
      if (ziStart === undefined) continue;
      const hStem = STEMS[(ziStart + bIdx) % 10];
      const notes = [];
      const riskTags = [];
      const isCrossDay = dayOffset > 0;
      const dayLabel = isCrossDay ? `${dayInfo.stem}${dayInfo.branch}日` : `${baseBranch}日`;
      if (dayInfo.branch && CLASH[hBranch] === dayInfo.branch) {
        notes.push(isCrossDay ? `沖跨日流日${dayInfo.branch}` : `沖起卦日辰${dayInfo.branch}`);
      }
      if (isCrossDay && baseBranch && CLASH[hBranch] === baseBranch) {
        notes.push(`沖起卦日辰${baseBranch}`);
        riskTags.push('沖起卦日');
      }
      for (const l of (yaoList || [])) {
        if (l.branch === hBranch) {
          const role = l.isShi ? '世' : (l.isYing ? '應' : (l.relative || ''));
          notes.push(`值${l.position}爻${role}${l.branch}${(l.states || []).includes('空') ? '（填實）' : ''}`);
          if (l.isShi) riskTags.push((l.states || []).includes('空') ? '世填實' : '值世');
          if (l.relative === '妻財') riskTags.push((l.states || []).includes('空') ? '財填實' : '值財');
          if (l.relative === '官鬼') riskTags.push('值官');
          if (l.role === '忌神') riskTags.push('值忌神');
          if (l.role === '仇神') riskTags.push('值仇神');
          if (l.isYing && l.moving) riskTags.push('值動應');
        }
        if (CLASH[l.branch] === hBranch) {
          const role = l.isShi ? '世' : (l.isYing ? '應' : (l.relative || ''));
          notes.push(`沖${l.position}爻${role}${l.branch}`);
          if (l.isShi) riskTags.push('沖世');
          if (l.role === '用神') riskTags.push('沖用神');
          if (l.role === '原神') riskTags.push('沖原神');
        }
        if (COMBINE[l.branch] === hBranch && l.isShi) {
          notes.push(`合${l.position}爻世${l.branch}`);
          riskTags.push('合世牽絆');
        }
        // 嚴格拆分「相生／六合／半合／相破」，禁止把 卯午（相生兼相破）或 寅午（相生兼半合）混標「生合」
        const EL = { 子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火', 午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水' };
        const GEN = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
        const OVER = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };
        const BREAK = { 子: '酉', 酉: '子', 卯: '午', 午: '卯', 寅: '亥', 亥: '寅', 辰: '丑', 丑: '辰', 巳: '申', 申: '巳', 未: '戌', 戌: '未' };
        const TRIADS = [['申', '子', '辰'], ['亥', '卯', '未'], ['寅', '午', '戌'], ['巳', '酉', '丑']];
        const isHalfSanhe = (b1, b2) => b1 !== b2 && TRIADS.some(t => t.includes(b1) && t.includes(b2) && (b1 === t[1] || b2 === t[1]));
        const isGen = GEN[EL[hBranch]] === EL[l.branch];
        const isSixComb = COMBINE[l.branch] === hBranch && l.branch !== hBranch;
        const isHalf = isHalfSanhe(hBranch, l.branch);
        const isBreak = BREAK[hBranch] === l.branch;
        if (l.role === '用神' && (isGen || isSixComb || isHalf)) {
          const relParts = [isGen ? '相生' : '', isSixComb ? '六合' : '', isHalf ? '半合' : '', isBreak ? '相破' : ''].filter(Boolean).join('兼');
          notes.push(`${hBranch}${l.branch}${relParts}扶助${l.position}爻用神${l.relative}${l.branch}`);
          riskTags.push(l.relative === '官鬼' ? `扶助官鬼(${relParts})` : `扶助用神(${relParts})`);
        }
        // 同五行官鬼比和（例：壬寅時助長3爻官鬼卯）
        if (l.role === '用神' && l.relative === '官鬼' && EL[hBranch] === EL[l.branch] && hBranch !== l.branch) {
          notes.push(`${hBranch}${l.branch}比和助長${l.position}爻官鬼${l.branch}`);
          riskTags.push('助長官鬼(比和)');
        }
        // 子卯無禮之刑
        if ((hBranch === '子' && l.branch === '卯') || (hBranch === '卯' && l.branch === '子')) {
          notes.push(`與${l.position}爻${l.branch}犯無禮之刑（子卯刑）`);
          riskTags.push('子卯刑');
        }
        // 生合原神（例：己亥時生合2爻妻財寅）
        if (l.role === '原神' && (isGen || isSixComb)) {
          const relParts = [isGen ? '相生' : '', isSixComb ? '六合' : ''].filter(Boolean).join('兼');
          notes.push(`${hBranch}${l.branch}${relParts}扶助${l.position}爻原神${l.relative}${l.branch}`);
          riskTags.push(`扶助原神(${relParts})`);
        }
        // 合絆剋制忌神（例：辛丑時合剋1爻子孫子）
        if (l.role === '忌神' && isSixComb && OVER[EL[hBranch]] === EL[l.branch]) {
          notes.push(`${hBranch}${l.branch}合絆剋制${l.position}爻忌神${l.relative}${l.branch}`);
          riskTags.push('合剋解厄忌神・緩衝減弱');
        }
        if (l.changedLine?.branch === hBranch) {
          const clRel = l.changedLine.relative ? `・${l.changedLine.relative}` : '';
          const clVoid = Boolean(l.changedLine.kong || (l.states || []).includes('化空') || (Array.isArray(kongBranches) && kongBranches.includes(l.changedLine.branch)));
          notes.push(`值${l.position}爻變${hBranch}${clRel}${clVoid ? '（化空・填實）' : ''}`);
          if (l.changedLine.relative === '官鬼') riskTags.push('值變官・風險升溫');
          else if (clVoid) riskTags.push('變爻填實');
        }
        if (l.changedLine?.branch && CLASH[l.changedLine.branch] === hBranch) {
          const clRel = l.changedLine.relative ? `・${l.changedLine.relative}` : '';
          notes.push(`沖${l.position}爻變${l.changedLine.branch}${clRel}`);
          riskTags.push(l.role === '忌神' ? '沖變爻忌神・緩衝減弱' : '沖變爻');
        }
        if (l.hiddenLine?.branch === hBranch) {
          notes.push(`值${l.position}爻伏神${l.hiddenLine.relative}${hBranch}（出伏）`);
          if (l.hiddenLine.relative === '官鬼') riskTags.push('官伏出');
          else riskTags.push(`值伏神${l.hiddenLine.relative}`);
        }
      }
      // 補三合缺支檢核
      for (const th of (Array.isArray(tripleHarmonies) ? tripleHarmonies : [])) {
        if (th.missing === hBranch || (Array.isArray(th.missing) && th.missing.includes(hBranch))) {
          notes.push(`補${th.name}缺支${hBranch}`);
          riskTags.push('補三合缺支');
        }
      }
      const uniqueRisks = [...new Set(riskTags)];
      const direction = uniqueRisks.some(t => /風險升溫|官伏出|值官|沖世|值變官|扶助官鬼/.test(t))
        ? '風險升溫'
        : (uniqueRisks.some(t => /緩衝減弱/.test(t))
          ? '緩衝偏弱'
          : (uniqueRisks.some(t => /沖原神|合世|補三合缺支|沖起卦日|扶助原神/.test(t)) ? '雙向波動' : (uniqueRisks.length ? '留意引動' : '平緩')));
      const cleanTags = uniqueRisks.map(t => t.replace(/・風險升溫/g, '').trim()).filter(Boolean);
      list.push({
        step,
        dayOffset,
        dayGanZhi: dayLabel,
        tag: step === 0 ? '當下' : (isCrossDay ? `跨日・${dayLabel}` : '後續'),
        ganZhi: `${hStem}${hBranch}時`,
        branch: hBranch,
        approxHour: HOUR_MID[hBranch],
        note: notes.join('、') || '無明顯值沖引動',
        riskTag: cleanTags.length ? `${direction}（${cleanTags.join('・')}）` : '平緩'
      });
    }
    return list;
  };

  let hour = null;
  let periodNote = '';
  const isThreeDays = /(後三天|未來三天|這三天|三天內|三日內)/.test(question);
  const isTomorrow = isThreeDays || /(明天|明日|隔天|明早)/.test(question);
  const isDayAfterTomorrow = isThreeDays || /(後天|後日)/.test(question);
  const isDay3 = isThreeDays || /(大後天)/.test(question);
  const asksAllSlots = isThreeDays || /(哪個時段|什麼時段|哪一時段|哪段時間|幾點去|幾點|時段)/.test(question);
  const asksWhichHour = isThreeDays || /(幾點去|幾點|什麼時候去|何時去|晚點去|哪個時段|什麼時段|時段)/.test(question);
  const m = question.match(/(?:今天|今日|今晚|晚上|下午|傍晚|明天|明日|後天|後日)?\s*(\d{1,2})\s*點(?:後|以後|多|鐘)?/);
  if (m) {
    hour = Number(m[1]);
    if (!Number.isFinite(hour) || hour < 0 || hour > 24) return null;
    if (hour >= 1 && hour <= 11 && /(今晚|晚上|下午|傍晚|點後|下課|下班|加班|拼)/.test(question)) hour += 12;
  } else if (/(今天|今日|今晚)/.test(question) || asksWhichHour) {
    if (/下午/.test(question)) { hour = 15; periodNote = '下午約'; }
    else if (/傍晚/.test(question)) { hour = 17; periodNote = '傍晚約'; }
    else if (/(晚上|今晚)/.test(question) || asksWhichHour) { hour = 20; periodNote = '晚上約'; }
  }

  // 防呆：若未指定明確鐘點且預設時辰早於起卦時辰（例：己亥時問「今晚幾點去」），禁止回推已過去的戊戌時
  const castIdx = castHourBranch ? BRANCHES.indexOf(castHourBranch) : -1;
  const targetIdx = hour !== null ? Math.floor(((hour + 1) % 24) / 2) : -1;
  if (!m && !isTomorrow && castIdx >= 0 && targetIdx >= 0 && targetIdx < castIdx) {
    hour = HOUR_MID[castHourBranch];
    periodNote = '當下起算';
  }

  const buildHour = (h, label, overrideStem = dayStem, overrideBranch = dayBranch) => {
    const start = ZI_START[overrideStem];
    if (start === undefined) return null;
    const bIdx = Math.floor(((h + 1) % 24) / 2);
    const hBranch = BRANCHES[bIdx];
    const hStem = STEMS[(start + bIdx) % 10];
    const notes = [];
    if (overrideBranch && CLASH[hBranch] === overrideBranch) {
      notes.push(overrideBranch === dayBranch ? `沖日辰${overrideBranch}` : `沖流日${overrideBranch}`);
    }
    const hitChanged = (yaoList || []).filter(l => l.changedLine?.branch === hBranch);
    if (hitChanged.length) notes.push(`值變爻${hitChanged.map(l => `${l.position}爻變${hBranch}${l.changedLine.relative ? `・${l.changedLine.relative}` : ''}`).join('、')}`);
    const hitUseGod = (yaoList || []).filter(l => l.branch === hBranch);
    if (hitUseGod.length) notes.push(`值${hitUseGod.map(l => `${l.position}爻${l.isShi ? '世' : (l.isYing ? '應' : l.relative || '')}${l.branch}`).join('、')}`);
    return { hour: h, ganZhi: `${hStem}${hBranch}時`, branch: hBranch, label, note: notes.join('、') || '無明顯日變沖合' };
  };

  // 指定日期單日檢核：明爻 6 爻 + 伏神 + 月建 + 動變爻 + 三合缺支/引動 + 半刑 + 日墓，全部由同一份事件陣列產生。
  // 六沖一律以 CLASH 對照（午火對申金只有五行相剋，無六沖；寅申才相沖）。
  const PUN_TRIOS = [
    { name: '無恩之刑', branches: ['寅', '巳', '申'] },
    { name: '恃勢之刑', branches: ['丑', '戌', '未'] }
  ];
  const TOMB_OF = { 木: '未', 火: '戌', 土: '戌', 金: '丑', 水: '辰' };
  const buildDayEvents = (offset = 1, label = '明日（+1日）') => {
    const shifted = shiftDay(offset) || { stem: STEMS[(STEMS.indexOf(dayStem) + offset) % 10], branch: BRANCHES[(BRANCHES.indexOf(dayBranch) + offset + 12) % 12] };
    const targetBranch = shifted.branch;
    const targetStem = shifted.stem;
    const events = [];
    const seen = new Set();
    const pushEvent = (key, type, text) => {
      if (seen.has(key)) return;
      seen.add(key);
      events.push({ type, text });
    };
    const scan = (l, tag) => {
      const name = `${l.position}爻${tag}${l.stem || ''}${l.branch}`;
      if (l.branch === targetBranch) pushEvent(`val-${name}`, '值日', `${name}值日`);
      if (CLASH[l.branch] === targetBranch) {
        pushEvent(`clash-${name}`, '六沖',
          `${name}逢沖${tag ? '' : (l.moving ? '（動）' : ((l.states || []).includes('暗動') ? '（暗動）' : ''))}`);
      }
      if (l.changedLine?.branch === targetBranch) pushEvent(`chg-${l.position}`, '值日', `${l.position}爻變${targetBranch}值日`);
      if (l.element && TOMB_OF[l.element] === targetBranch && (l.isShi || l.role === '用神' || l.role === '忌神')) {
        pushEvent(`tomb-${l.position}`, '日墓', `${name}入${l.element}墓（${targetBranch}）`);
      }
    };
    for (const l of (yaoList || [])) {
      scan(l, l.isShi ? '世' : (l.isYing ? '應' : (l.relative || '')));
      if (l.hiddenLine?.branch) {
        scan({ ...l.hiddenLine, position: l.position, states: [] }, `伏神${l.hiddenLine.relative || ''}`);
      }
    }
    if (monthBranch) {
      if (CLASH[monthBranch] === targetBranch) pushEvent('month-clash', '六沖', `日沖月建${monthBranch}`);
      else if (monthBranch === targetBranch) pushEvent('month-val', '值日', `值月建${monthBranch}`);
    }
    // 同步補齊三合缺支／成形局引動事件，確保事件陣列與應期時窗完全同源
    for (const th of (Array.isArray(tripleHarmonies) ? tripleHarmonies : [])) {
      if (th.missing === targetBranch || (Array.isArray(th.missing) && th.missing.includes(targetBranch))) {
        pushEvent(`sanhe-${th.name}`, '三合', `補${th.name}缺支${targetBranch}`);
      } else if (th.complete && Array.isArray(th.present) && th.present.includes(targetBranch)) {
        pushEvent(`sanhe-act-${th.name}`, '三合', `引動${th.name}（${th.displayKind || '待合局'}・${targetBranch}支值日）`);
      }
    }
    // 半刑檢核（流日與卦爻構成寅申／丑戌未半刑）
    for (const pt of PUN_TRIOS) {
      if (!pt.branches.includes(targetBranch)) continue;
      const partnerLines = (yaoList || []).filter(l => l.branch !== targetBranch && pt.branches.includes(l.branch));
      if (partnerLines.length) {
        const present = [...new Set([targetBranch, ...partnerLines.map(l => l.branch)])];
        const missing = pt.branches.filter(b => !present.includes(b));
        if (missing.length <= 1) {
          const pDesc = partnerLines.map(l => `${l.position}爻${l.stem || ''}${l.branch}`).join('、');
          pushEvent(`pun-${pt.name}`, '三刑', `與${pDesc}構成${pt.name}${missing.length ? `（半刑・缺${missing.join('、')}）` : ''}`);
        }
      }
    }
    return {
      offset,
      label,
      stem: targetStem,
      branch: targetBranch,
      ganZhi: `${targetStem}${targetBranch}日`,
      events,
      note: events.length ? events.map(e => e.text).join('、') : '無爻位／伏神／月建值日或逢沖，屬平順過渡日'
    };
  };
  const buildTomorrowEvents = () => buildDayEvents(1, '明日（+1日）');
  const buildMultiDayBundle = () => {
    const days = [];
    if (isTomorrow || isDayAfterTomorrow || isDay3) days.push(buildDayEvents(1, '明日（+1日）'));
    if (isDayAfterTomorrow || isDay3) days.push(buildDayEvents(2, '後天（+2日）'));
    if (isDay3) days.push(buildDayEvents(3, '大後天（+3日）'));
    const multiDayHours = [];
    if (asksAllSlots || isDayAfterTomorrow || isDay3) {
      if (castHourBranch) {
        const rem = Math.max(1, 12 - BRANCHES.indexOf(castHourBranch));
        multiDayHours.push({ dayLabel: `今日剩餘（${dayStem}${dayBranch}日）`, ganZhi: `${dayStem}${dayBranch}日`, hours: buildUpcomingHours(dayStem, dayBranch, castHourBranch, 0, rem) });
      }
      for (const d of days) {
        multiDayHours.push({ dayLabel: `${d.label} ${d.ganZhi}`, ganZhi: d.ganZhi, hours: buildUpcomingHours(dayStem, dayBranch, '子', d.offset, 12) });
      }
    }
    return { days, multiDayHours };
  };

  if (isTomorrow || isDayAfterTomorrow) {
    const { days, multiDayHours } = buildMultiDayBundle();
    const tomorrow = days[0];
    if (hour === null) {
      return {
        hour: null,
        ganZhi: tomorrow.ganZhi,
        branch: tomorrow.branch,
        label: tomorrow.label,
        events: tomorrow.events,
        eventsDayGanZhi: tomorrow.ganZhi,
        multiDayEvents: days,
        multiDayHours,
        note: tomorrow.note
      };
    }
    periodNote = `${periodNote}${isTomorrow ? '明日' : '後天'}`;
  }

  if (hour === null) return null;
  const { days: multiDayEvents, multiDayHours } = (isTomorrow || isDayAfterTomorrow) ? buildMultiDayBundle() : { days: [], multiDayHours: [] };
  const tomorrow = isTomorrow ? buildTomorrowEvents() : (isDayAfterTomorrow ? multiDayEvents[1] : null);
  // 明日／後天流時必須改用「目標日天干」（例：壬申日 20:00 = 庚戌時，而非辛未日之戊戌時）
  const built = tomorrow
    ? buildHour(hour, `${periodNote}${hour}:00`, tomorrow.stem, tomorrow.branch)
    : buildHour(hour, `${periodNote}${hour}:00`);
  if (!built) return null;
  if (tomorrow) {
    built.events = tomorrow.events;
    built.eventsDayGanZhi = tomorrow.ganZhi;
    built.note = [built.note, `${tomorrow.label.replace(/（.*）/, '')}${tomorrow.ganZhi}：${tomorrow.events.length ? tomorrow.events.map(e => e.text).join('、') : '無爻位／伏神／月建值日或逢沖'}`].filter(Boolean).join('；');
  }
  if (multiDayEvents.length) built.multiDayEvents = multiDayEvents;
  if (multiDayHours.length) built.multiDayHours = multiDayHours;
  if (castHourBranch) {
    built.upcomingHours = buildUpcomingHours(dayStem, dayBranch, castHourBranch);
  }
  return built;
}

/**
 * 取得某個場景（主題）的完整設定
 * @param {string} scenarioId
 * @returns {object|null}
 */
export function getScenario(scenarioId) {
  if (typeof scenarioId !== 'string') return null;
  const id = LEGACY_SCENARIO_MAP[scenarioId] || scenarioId;
  return SCENARIO_MATRIX.find(g => g.id === id) || null;
}

/**
 * 取得某個細項
 * @param {string} itemId
 * @returns {object|null}
 */
export function getScenarioItem(itemId) {
  if (typeof itemId !== 'string') return null;
  for (const group of SCENARIO_MATRIX) {
    const found = group.items.find(i => i.id === itemId);
    if (found) return { ...found, groupId: group.id, groupLabel: group.label };
  }
  return null;
}

/**
 * 取得代占對象設定
 * @param {string} targetId
 * @returns {object|null}
 */
export function getCastTarget(targetId) {
  if (typeof targetId !== 'string') return null;
  return CAST_TARGETS.find(t => t.id === targetId) || null;
}

/**
 * 依主題與代占對象，決定最終使用的用神六親
 *
 * 規則：
 *  - 代占「自占」→ 沿用主題本身的用神
 *  - 代占他人 → 依代占對象的六親為準（父母／子孫／兄弟）
 *
 * @param {string} scenarioId
 * @param {string} [castTargetId='self']
 * @returns {object}
 */
export function resolveUseGod(scenarioId, castTargetId = 'self') {
  const group = getScenario(scenarioId) || getScenario('general');
  const target = getCastTarget(castTargetId) || getCastTarget('self');

  const isSelf = target.id === 'self';
  const relative = isSelf ? group.relative : (target.relative || group.relative);

  return {
    relative,
    label: isSelf ? group.label : `${group.label}・${target.label}`,
    hint: isSelf ? group.hint : target.hint,
    perspective: target.perspective,
    disclaimer: group.disclaimer || null,
    scenarioId: group.id,
    castTargetId: target.id
  };
}

/**
 * 依主題列出所有細項（供 UI 產生選單）
 * @param {string} scenarioId
 * @returns {object[]}
 */
export function listItems(scenarioId) {
  const group = getScenario(scenarioId);
  return group ? group.items : [];
}

// ==========================================================================
// 5. 六獸 × 六親 30 組白話垂象庫
// ==========================================================================

/**
 * 30 組六獸 × 六親 白話垂象
 *
 * 六獸：青龍、朱雀、勾陳、螣蛇、白虎、玄武
 * 六親：父母、兄弟、子孫、妻財、官鬼
 * 組合計 6 × 5 = 30 組，每組給出「象」與「白話解讀」。
 */
export const BEAST_RELATIVE_TABLES = [
  {
    beast: '青龍',
    symbol: '龍',
    nature: '喜慶、權柄、財祿、正面力量',
    relatives: {
      父母: { plain: '貴人、長輩、文書與庇蔭；主喜事與好名聲，文書合宜。' },
      兄弟: { plain: '同輩、夥伴與競爭者；主助力也主分薄，兄弟助我但亦爭利。' },
      子孫: { plain: '後輩、快樂與解憂；主福慶與解脫，能消官鬼之擾。' },
      妻財: { plain: '正財、物質與慾望；主進益與喜慶，但帶桃花與誘惑。' },
      官鬼: { plain: '官職、權威與煩惱；得地則主名位升遷、失位則成壓力。' }
    }
  },
  {
    beast: '朱雀',
    symbol: '雀',
    nature: '口舌、文書、消息與爭辯',
    relatives: {
      父母: { plain: '文書、契約與言論長輩；主文件考試之消息，亦易生口角。' },
      兄弟: { plain: '同輩言語摩擦；主爭吵、訛言與背後議論。' },
      子孫: { plain: '文書、歡樂言語；主囉嗦、歡喜但事多口舌。' },
      妻財: { plain: '因口舌生財、紅塵誘因；主因說話或交際而得利，也主風流。' },
      官鬼: { plain: '口舌官非、文書糾紛；主官府之事，也主被議論。' }
    }
  },
  {
    beast: '勾陳',
    symbol: '陳',
    nature: '田土、房產、固執與遲滯',
    relatives: {
      父母: { plain: '田土房產、長輩操心；主進度緩慢難辦、耗費心力。' },
      兄弟: { plain: '同輩爭產、劃地界；主分田產、朋友拖累。' },
      子孫: { plain: '田土之事與後輩牽掛；主子孫、田產方面的煩惱。' },
      妻財: { plain: '不動產、穩定之財；主置產有成，但進度緩慢。' },
      官鬼: { plain: '田土是非、產權糾紛；主官職牽絆、事情卡住不動。' }
    }
  },
  {
    beast: '螣蛇',
    symbol: '蛇',
    nature: '虛驚、怪異、糾纏與隱祕',
    relatives: {
      父母: { plain: '長輩隱疾、長輩文書；主隱祕之事與莫名擔心。' },
      兄弟: { plain: '同輩糾纏、暗中使壞；主小人暗算、朋友不可信。' },
      子孫: { plain: '子孫虛驚、怪異之事；主不安、耗神與不踏實。' },
      妻財: { plain: '虛財、意外之財；主錢財糾纏、非預期之得失。' },
      官鬼: { plain: '虛驚、怪病與不安；主官非糾纏、心神不寧。' }
    }
  },
  {
    beast: '白虎',
    symbol: '虎',
    nature: '剛猛、喪事、車馬與血光',
    relatives: {
      父母: { plain: '嚴厲長輩、喪事文書；主重壓、喪服與白事。' },
      兄弟: { plain: '同輩剛強競爭；主口角衝突、分手與折損。' },
      子孫: { plain: '晚輩血光、凶險之事；主晚輩不安或需防範。' },
      妻財: { plain: '大破大立之財；主大起大落、車馬奔波。' },
      官鬼: { plain: '嚴厲官府、凶險疾病；主重壓、喪事與官方糾紛。' }
    }
  },
  {
    beast: '玄武',
    symbol: '武',
    nature: '暗昧、盜失、陰私與欺騙',
    relatives: {
      父母: { plain: '隱祕文書、暗疾；主暗中不便、隱私之事。' },
      兄弟: { plain: '暗中背叛、同輩欺瞞；主失信、被騙與暗鬥。' },
      子孫: { plain: '暗中消耗、精神不濟；主耗神、夜夢不寧與莫名虛耗。' },
      妻財: { plain: '暗財、盜損與流動；主財來財去、不易守住。' },
      官鬼: { plain: '暗疾、盜劫與暗中糾葛；主無明煩惱、小人暗害。' }
    }
  }
];

/**
 * 取得指定六獸 × 六親的垂象
 * @param {string} beast 六獸名
 * @param {string} relative 六親名
 * @returns {object|null}
 */
export function getBeastRelative(beast, relative) {
  const entry = BEAST_RELATIVE_TABLES.find(t => t.beast === beast);
  if (!entry) return null;
  const cell = entry.relatives[relative];
  if (!cell) return null;
  return { beast, relative, ...cell, nature: entry.nature };
}

/**
 * 列出全部 30 組垂象（扁平）
 * @returns {object[]}
 */
export function listAllBeastRelatives() {
  const out = [];
  for (const table of BEAST_RELATIVE_TABLES) {
    for (const [relative, cell] of Object.entries(table.relatives)) {
      out.push({ beast: table.beast, nature: table.nature, relative, ...cell });
    }
  }
  return out;
}

/**
 * 依爻位列表產生垂象摘要（供結果卡顯示）
 * @param {object[]} yaoList
 * @param {object} [useGod]
 * @returns {object[]}
 */
export function buildBeastReadings(yaoList = [], useGod = null) {
  return (Array.isArray(yaoList) ? yaoList : [])
    .filter(l => l.beast && l.relative)
    .map(l => {
      const cell = getBeastRelative(l.beast, l.relative);
      if (!cell) return null;
      return {
        position: l.position,
        beast: l.beast,
        relative: l.relative,
        plain: cell.plain,
        isUseGod: Boolean(useGod && useGod.position === l.position),
        isMoving: Boolean(l.moving)
      };
    })
    .filter(Boolean);
}

// ==========================================================================
// 6. 免責與合規
// ==========================================================================

/**
 * 依場景取得免責文案
 * @param {string} scenarioId
 * @returns {string|null}
 */
export function getDisclaimer(scenarioId) {
  const group = getScenario(scenarioId);
  return group?.disclaimer || null;
}

/** 全部需要免責的場景 id */
export const DISCLAIMER_SCENARIOS = SCENARIO_MATRIX
  .filter(g => g.disclaimer)
  .map(g => g.id);
