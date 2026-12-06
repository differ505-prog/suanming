/**
 * 每日能量卡系統 v2.0
 * 28張：7天 × 4時段（晨/午/暮/夜）
 * 全程無 Math.random，用日期+時辰seed驅動同一日同一卡
 */

// ===== 每日幸運色 + 能量關鍵字（確定性 seed）=====
const LUCKY_COLORS = [
  { name: '金色', hex: '#c9a84c', desc: '今天的行動色，金色代表貴人運' },
  { name: '黑色', hex: '#2a2825', desc: '今天的沉澱色，適合內觀與整理' },
  { name: '紅色', hex: '#8b3a3a', desc: '今天的突破色，紅色點燃行動力' },
  { name: '綠色', hex: '#3a6b4a', desc: '今天的生長色，適合播種與開始' },
  { name: '紫色', hex: '#6b5b8a', desc: '今天的直覺色，適合相信第一感覺' },
  { name: '白色', hex: '#f0ede6', desc: '今天的純白色，適合清零與重新開始' }
];

const ENERGY_WORDS = [
  '蓄力', '突破', '觀望', '行動', '整理', '連結',
  '沉澱', '釋放', '播種', '收割', '聚焦', '放鬆'
];

// 標準紫微十四主星順序（移除輔星文昌／文曲，補齊天相／天梁）
const STAR_ORDER = [
  '紫微', '天機', '太陽', '武曲', '天同', '廉貞', '天府',
  '太陰', '貪狼', '巨門', '天相', '天梁', '七殺', '破軍'
];

// 十四主星本命底色
const STAR_COLOR_MAP = {
  '紫微': { name: '鎏金', hex: '#c9a84c', desc: '本命氣場同頻，適合掌舵定調、做關鍵決定' },
  '天機': { name: '霽藍', hex: '#5b8dd9', desc: '思考與策略敏銳，適合拆解複雜難題' },
  '太陽': { name: '琥珀', hex: '#e8b84a', desc: '光熱外放，主動伸手與表達會帶來好回應' },
  '武曲': { name: '玄銀', hex: '#a0a0a0', desc: '紀律與執行力強，適合清理待辦與財務決策' },
  '天同': { name: '翠綠', hex: '#4a9465', desc: '節奏舒緩平和，順著心意推進反而更順' },
  '廉貞': { name: '朱砂', hex: '#b83b3b', desc: '突破動能強，今天適合把卡關的事推過門檻' },
  '天府': { name: '暖金', hex: '#c9a84c', desc: '穩健守成為上，把資源收攏在可控範圍' },
  '太陰': { name: '暮紫', hex: '#8471ad', desc: '直覺與感受力深，先聽自己第一念的聲音' },
  '貪狼': { name: '絳紫', hex: '#9333ea', desc: '探索慾望旺盛，跨出舒適圈會有意外收穫' },
  '巨門': { name: '墨灰', hex: '#8c857b', desc: '沉靜觀察為佳，少說多聽更能看穿關鍵' },
  '天相': { name: '靛青', hex: '#4b87a8', desc: '協調與溝通順暢，適合折衝、簽約與合作' },
  '天梁': { name: '古銅金', hex: '#b89352', desc: '判斷沉穩老練，適合定紛止爭與照顧身邊人' },
  '七殺': { name: '赤紅', hex: '#c95454', desc: '決斷力果敢，看準方向就乾淨俐落推進' },
  '破軍': { name: '赭棕', hex: '#b5763a', desc: '破舊立新之象，適合果斷割捨過時的負擔' }
};

// 十四主星五行歸屬
const STAR_ELEMENT = {
  '天機': '木', '貪狼': '木',
  '太陽': '火', '廉貞': '火',
  '紫微': '土', '天府': '土', '天梁': '土',
  '武曲': '金', '七殺': '金',
  '天同': '水', '太陰': '水', '巨門': '水', '天相': '水', '破軍': '水'
};

const FIVE_ELEMENTS = ['木', '火', '土', '金', '水'];

// 主星五行 × 流日五行調和色（非比和時動態切換，避免 365 天鎖死同色）
const RELATION_COLORS = {
  '相生': { name: '松煙綠', hex: '#4a9465', desc: '流日生助本命，貴人與外緣推動力偏強' },
  '洩秀': { name: '天青藍', hex: '#5b8dd9', desc: '才思與行動輸出日，適合主動表達與產出' },
  '受壓': { name: '靜夜紫', hex: '#8471ad', desc: '外在考驗較多，以紫韻收斂情緒、穩住步調' },
  '求財': { name: '赤金紅', hex: '#c95454', desc: '掌握主動權的一天，宜聚焦實質回報與突破' }
};

const RELATION_TIPS = {
  '比和': '氣場與今日節奏同頻，按既有規劃推進最省力',
  '相生': '貴人助力偏強，適合溝通協調與推進關鍵決策',
  '洩秀': '靈感與輸出活躍，適合寫作、提案或把想法落地',
  '受壓': '容易遇到額外阻力，先守住底線、放慢半拍反而穩',
  '求財': '行動回報比高，適合談條件、處理財務或果斷收尾'
};

/**
 * 統一解析當前生效命宮主星（profiles 優先，userBirthData 兜底）
 * @returns {string|null}
 */
function getActiveMingStar() {
  try {
    const data = loadData();
    const profile = data.profiles?.find(p => p.id === data.currentPersonaId);
    return profile?.mingStar || data.userBirthData?.mingStar || null;
  } catch {
    return null;
  }
}

/**
 * 計算指定日期的流日五行
 * @param {Date} date
 * @returns {'木'|'火'|'土'|'金'|'水'}
 */
function getDayElement(date) {
  const dayIdx = ((Math.floor(date.getTime() / 86400000) % 5) + 5) % 5;
  return FIVE_ELEMENTS[dayIdx];
}

/**
 * 計算主星五行與流日五行的生剋關係標籤
 * @param {string} myElement
 * @param {string} dayElement
 * @returns {'比和'|'相生'|'洩秀'|'受壓'|'求財'}
 */
function getElementRelation(myElement, dayElement) {
  const myIdx = FIVE_ELEMENTS.indexOf(myElement);
  const dayIdx = FIVE_ELEMENTS.indexOf(dayElement);
  if (myIdx < 0 || dayIdx < 0) return '比和';
  const diff = (dayIdx - myIdx + 5) % 5;
  if (diff === 0) return '比和';
  if (diff === 4) return '相生';   // 流日生我
  if (diff === 1) return '洩秀';   // 我生流日
  if (diff === 3) return '受壓';   // 流日剋我
  return '求財';                   // 我剋流日 (diff === 2)
}

/**
 * 取得今日幸運色 + 能量關鍵字（確定性 seed，支援傳入日期方便測試）
 * @param {Date} [date] 基準日期（預設今天）
 * @returns {{color: object, energy: string, dayOfYear: number, personalized: boolean, mingStar: string|null, dailyTip: string}}
 */
function getDailyVibe(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const dayOfYear = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
  const mingStar = getActiveMingStar();

  if (mingStar && STAR_COLOR_MAP[mingStar]) {
    const myElement = STAR_ELEMENT[mingStar];
    const dayElement = getDayElement(d);
    const relation = getElementRelation(myElement, dayElement);
    const baseColor = STAR_COLOR_MAP[mingStar];
    const relationColor = RELATION_COLORS[relation];

    // 比和用本命底色，其餘四象使用流日調和色，確保跨日不鎖死同色
    const color = relation === '比和'
      ? { ...baseColor, starName: mingStar }
      : {
          name: relationColor.name !== baseColor.name ? relationColor.name : `${relation}${relationColor.name}`,
          hex: relationColor.hex !== baseColor.hex ? relationColor.hex : baseColor.hex,
          desc: relationColor.desc,
          starName: mingStar
        };

    const energyIdx = (dayOfYear * 7 + d.getMonth() + getPersonaSeed()) % ENERGY_WORDS.length;
    const tipBody = RELATION_TIPS[relation] || RELATION_TIPS['比和'];
    const dailyTip = `【${mingStar}坐命 · 今日${relation}】${tipBody}`;

    return {
      color,
      energy: ENERGY_WORDS[energyIdx],
      dayOfYear,
      personalized: true,
      mingStar,
      dailyTip
    };
  }

  // Fallback: 通用幸運色（未認領主星）
  const colorIdx = dayOfYear % LUCKY_COLORS.length;
  const energyIdx = (dayOfYear * 7 + d.getMonth()) % ENERGY_WORDS.length;
  return {
    color: LUCKY_COLORS[colorIdx],
    energy: ENERGY_WORDS[energyIdx],
    dayOfYear,
    personalized: false,
    mingStar: null,
    dailyTip: ''
  };
}

// 簽到記錄
function checkIn() {
  const d = new Date();
  const dateKey = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const data = (() => {
    try { return JSON.parse(localStorage.getItem('suanming_checkin') || '{}'); } catch { return {}; }
  })();
  if (data[dateKey]) return false; // 今日已簽到
  data[dateKey] = { ts: Date.now(), vibe: getDailyVibe() };

  // 清理超過 90 天的舊記錄
  // 修正：先前寫成 keys.forEach(k => { if (!keys.includes(k)) delete data[k]; })，
  // 因為 keys 本身就是「要保留的 key 集合」，該條件恆為 false，導致舊資料永遠不會被刪除。
  const allKeys = Object.keys(data).sort();
  if (allKeys.length > 90) {
    const staleKeys = allKeys.slice(0, allKeys.length - 90);
    staleKeys.forEach(k => { delete data[k]; });
  }
  try { localStorage.setItem('suanming_checkin', JSON.stringify(data)); } catch {}
  return true;
}

function hasCheckedIn() {
  const d = new Date();
  const dateKey = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  try {
    const data = JSON.parse(localStorage.getItem('suanming_checkin') || '{}');
    return !!data[dateKey];
  } catch { return false; }
}

function getCheckInStreak() {
  try {
    const data = JSON.parse(localStorage.getItem('suanming_checkin') || '{}');
    const keys = Object.keys(data).sort().reverse();
    if (keys.length === 0) return 0;
    let streak = 0;
    const today = new Date();
    for (let i = 0; i < 90; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const k = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      if (data[k]) streak++;
      else if (i > 0) break;
    }
    return streak;
  } catch { return 0; }
}

const ENERGY_CARDS = [
  // 晨（06:00-12:00）
  { id: 'm1', period: '晨', title: '起始的安靜', text: '今天適合讓自己落後於這個世界五分鐘。不是焦慮，是校準。', action: '出門前在原地坐三十秒' },
  { id: 'm2', period: '晨', title: '先問代價', text: '一件事能不能做，不看它有多正確，而看它有多少代價你還沒算進去。', action: '今天要做的第一件事，先想最壞的結果' },
  { id: 'm3', period: '晨', title: '不追的藝術', text: '有些人不是追來的，是你自己走到了他們會路過的地方。早上先想清楚你今天要走哪條路。', action: '今天選擇走一條稍微不同的路' },
  { id: 'm4', period: '晨', title: '能量守恆', text: '你浪費在別人身上的時間，其實都是在浪費自己。因為時間不疊加，精力是限量供應。', action: '今天刪除三件事再開始' },
  { id: 'm5', period: '晨', title: '慢啟動', text: '早上的前十分鐘決定了這一天的心理水位。不是要快，是要準。', action: '今天第一件事，不要看手機，直接做' },
  { id: 'm6', period: '晨', title: '破除預設', text: '你以為今天的你會跟昨天一樣，這個預設本身就是最大的陷阱。早上先否定昨天的自己。', action: '早上先問：今天有什麼事是我不會做的？' },
  { id: 'm7', period: '晨', title: '留白效應', text: '日曆上空白的那幾格，是你今天最大的資產。不要急著填滿它們。', action: '今天留一個時段不安排任何事' },

  // 午（12:00-17:00）
  { id: 'a1', period: '午', title: '午後的地雷', text: '下午兩點到三點是情緒最低點。這個時候做的決定，質量大概只有早上的六成。盡量不要在這個時間段做不可逆的決定。', action: '下午情緒波動的時候，先喝水再說話' },
  { id: 'a2', period: '午', title: '半場效應', text: '事情做到一半的時候，困難感是最強的。但實際上它只是在中間，往前走的路和走過的路一樣長。', action: '下午遇到卡點，給自己十分鐘再堅持' },
  { id: 'a3', period: '午', title: '飯後決策力', text: '吃飽了容易犯困，但吃飽了也容易衝動。下午的社交決策，吃飯前做比吃飯後做靠譜三倍。', action: '下午有約，先想好再吃飯' },
  { id: 'a4', period: '午', title: '阻力最小', text: '下午適合處理那些你一直在拖延的小事。因為阻力最小的時刻，就是現在。', action: '今天下午做一件你推遲了三天以上的事' },
  { id: 'a5', period: '午', title: '讓他過去', text: '中午之前沒有處理完的問題，下午就不要再去碰那個情緒了。情緒有半衰期，過了就是過了。', action: '下午三點後，別回覆讓你早上不舒服的那條訊息' },
  { id: 'a6', period: '午', title: '午後心流', text: '如果下午有兩個小時可以完全不被打斷，你能完成的事大概是平時的兩倍。保護那兩個小時。', action: '今天下午爭取一個不打斷的窗口' },
  { id: 'a7', period: '午', title: '提問的重量', text: '下午問對一個問題，比早上做對十個決定更有價值。問自己：這件事，一個月後我還會記得嗎？', action: '下午問自己：今天最重要的是什麼？' },

  // 暮（17:00-21:00）
  { id: 'e1', period: '暮', title: '收工的藝術', text: '沒有明確收工時間的人，工作會佔用他整個人生。晚上九點前強迫自己離開工作狀態，是一種生產力策略。', action: '今天晚上八點半開始收工' },
  { id: 'e2', period: '暮', title: '晚餐桌', text: '晚飯吃什麼不重要，和誰吃也不重要。重要的是有沒有在吃飯的時候，完全不在想白天的事。', action: '今天晚飯不看手機，專心吃完' },
  { id: 'e3', period: '暮', title: '暮光陷阱', text: '一天當中最後兩個小時，是認知能力開始快速下降的時段。這時候做的判斷，失誤率是白天的兩倍。', action: '晚上重要的話，明天早上再說' },
  { id: 'e4', period: '暮', title: '拋錨', text: '一天的船要靠岸前，得先把錨放下來。今天遇到的那些爛事，讓它們在晚上留在船上，不要帶回家。', action: '回家前在門口站三十秒，把白天的事留在外面' },
  { id: 'e5', period: '暮', title: '回家的路', text: '通勤的那段時間，是你一天當中唯一可以「不作為」的窗口。用來焦慮是浪費，用來放空是奢侈。', action: '今天通勤時不戴耳機，只走路' },
  { id: 'e6', period: '暮', title: '晚間人際', text: '晚上約人出來見面，其實是一種信任的表達。願意把一天的尾巴分給你的人，不多，珍惜。', action: '今天主動約一個你很久沒見的人' },
  { id: 'e7', period: '暮', title: '光的時段', text: '傍晚是創造力最高的時候。不是早上那種分析的創造力，而是那種「突然想到」的靈感。這個時候想到的事，往往是對的。', action: '今天傍晚記錄一個突然想到的想法' },

  // 夜（21:00-06:00）
  { id: 'n1', period: '夜', title: '睡眠是最好的算命', text: '你前一天晚上想不通的事，早上起來常常發現不是問題。睡眠是大自然的調和劑。晚上不要試圖解決太複雜的事。', action: '今晚睡前把最困擾的事寫下來，然後不再想它' },
  { id: 'n2', period: '夜', title: '手機的罪', text: '睡前的最後一小時看手機，相當於讓大腦在興奮狀態下強迫入睡。這個一小時，是一天當中質量最低的一小時。', action: '今晚提前半小時放下手機' },
  { id: 'n3', period: '夜', title: '複盤時刻', text: '睡前十分鐘是唯一一個你會對自己完全誠實的時間。用這十分鐘問自己：今天做的哪個決定，明天我還會這樣選？', action: '今晚睡前做一分鐘的今日複盤' },
  { id: 'n4', period: '夜', title: '預支的焦慮', text: '明天的事今晚想，屬於情緒預支。利息很高，你還不起。明天的事，明天再面對。', action: '今晚把明天要做的第一件事想好，然後睡覺' },
  { id: 'n5', period: '夜', title: '身體的帳本', text: '身體比你自己更清楚你這幾天的狀態。晚上十一點之前開始犯困，說明你這幾天節奏是對的。如果沒有，身體遲早會找你算帳。', action: '今晚注意自己幾點開始犯困' },
  { id: 'n6', period: '夜', title: '夢的解析', text: '有時候夢不是隨機的，它是你大腦在整理這一天時，發現某件事你白天處理得不太好。留意那些讓你醒來還記得的夢。', action: '今晚做一個夢的記錄（如果記得的話）' },
  { id: 'n7', period: '夜', title: '睡前清單', text: '大腦喜歡把事情放在心裡而不是清單上。清空的方法：把今天讓你情緒波動最大的那件事，轉化成一個具體的明天行動。', action: '今晚把今天最大的情緒翻譯成明天的一個行動' },
  { id: 'n8', period: '夜', title: '最後的思想', text: '睡前的最後一個念頭，會在睡眠中繼續生長。不是吸引力法則，是大腦神經元的夜間重組。選擇一個讓你安心的想法入睡。', action: '今晚選擇一個讓自己安心的想法帶入睡' }
];

// ===== 命盤驅動的 seed 生成 =====

// 取得當前人物的命宮主星 hash（支援 profiles 與 userBirthData 兜底）
function getPersonaSeed() {
  const mingStar = getActiveMingStar();
  if (!mingStar) return 0;
  const idx = STAR_ORDER.indexOf(mingStar);
  return idx >= 0 ? idx : 0;
}

// 根據時段取得當日卡片（確定性 seed，含人物因素）
function getCardByPeriod(period) {
  const filtered = ENERGY_CARDS.filter(c => c.period === period);
  if (filtered.length === 0) return ENERGY_CARDS[0];

  const today = new Date();
  const dayOfYear = Math.floor((today - new Date(today.getFullYear(), 0, 0)) / 86400000);
  const shichenIdx = Math.floor((today.getHours() + 1) / 2) % 12;

  // 確定性 seed：年內日序 × 31 + 時辰index + 人物主星 hash
  const personaSeed = getPersonaSeed();
  const seed = ((dayOfYear * 31 + shichenIdx + personaSeed * 7) % filtered.length + filtered.length) % filtered.length;
  return filtered[Math.abs(seed)];
}

// 自動根據當前時間判斷時段並抽取卡片
function getCurrentCard() {
  const hour = new Date().getHours();
  let period;
  if (hour >= 6 && hour < 12) period = '晨';
  else if (hour >= 12 && hour < 17) period = '午';
  else if (hour >= 17 && hour < 21) period = '暮';
  else period = '夜';

  return getCardByPeriod(period);
}

// 手動刷新：取得另一張卡（確定性輪換，非random）
function drawRandomCard(excludeId = null) {
  const pool = ENERGY_CARDS.filter(c => c.id !== excludeId);
  if (pool.length === 0) return ENERGY_CARDS[0];

  const today = new Date();
  const dayOfYear = Math.floor((today - new Date(today.getFullYear(), 0, 0)) / 86400000);
  const minuteOfDay = today.getHours() * 60 + today.getMinutes();
  // 隨時間微調seed，實現「刷新獲得不同卡」的效果
  const seed = ((dayOfYear * 1440 + minuteOfDay) % pool.length + pool.length) % pool.length;
  return pool[Math.abs(seed)];
}

// 從 storage 讀取當日已保存的卡片
function getTodayCard() {
  const data = loadData();
  if (data.cardDate === today() && data.currentCard) {
    return data.currentCard;
  }
  return null;
}

// 保存當日卡片到 storage
function saveTodayCard(card) {
  const data = loadData();
  data.currentCard = card;
  data.cardDate = today();
  saveData(data);
}

// 工具函式（供內部調用）
function loadData() {
  try {
    const raw = localStorage.getItem('suanming_v1');
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function saveData(data) {
  try {
    localStorage.setItem('suanming_v1', JSON.stringify(data));
  } catch {}
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export {
  ENERGY_CARDS,
  getCardByPeriod,
  getCurrentCard,
  drawRandomCard,
  getTodayCard,
  saveTodayCard,
  getDailyVibe,
  checkIn,
  hasCheckedIn,
  getCheckInStreak,
  getPersonaSeed,
  getActiveMingStar
};
