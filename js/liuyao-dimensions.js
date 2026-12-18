/**
 * v5.3 免費六維全解引擎（V53-1）
 *
 * 六爻結果的「零門檻完整解讀」，把專業術語翻成六個可行動的維度：
 *   1. 結果走向（Outcome）    —— 這件事最終會往哪裡走
 *   2. 局勢強弱（Strength）   —— 目前的優勢／劣勢在哪
 *   3. 關鍵卡點（Blocker）   —— 真正擋住你的是什麼
 *   4. 破局轉機（Breakthrough）—— 哪裡有翻盤的縫隙
 *   5. 應期時窗（Timing）     —— 什麼時候會見分曉
 *   6. 具體行動（Action）     —— 具體該做什麼
 *
 * 設計原則：
 *  - 全部由引擎既有資料（用神旺衰、飛伏、變爻作用、格局、應期）推導，**零杜撰**。
 *  - 每一維度皆附「依據」（evidence），讓使用者看得見結論從何而來。
 */

import { BRANCH_CLASH, BRANCH_COMBINE } from './liuyao-core.js';

/**
 * 建立六維全解
 * @param {object} ctx
 * @returns {object}
 */
export function buildSixDimensions(ctx = {}) {
  const {
    yaoList = [], hexagram = null, changed = null, useGod = null,
    shiYao = null, advanced = {}, scenarioCfg = {}, dayGanZhi = '', monthGanZhi = ''
  } = ctx;

  const lines = Array.isArray(yaoList) ? yaoList : [];
  const godLevel = useGod?.strength?.level || '平';
  const godStrong = godLevel === '旺' || godLevel === '相';
  const godWeak = godLevel === '休' || godLevel === '囚' || godLevel === '死';
  const gui = lines.find(l => l.relative === '官鬼') || null;
  const taboo = lines.find(l => l.role === '忌神') || null;
  const origin = lines.find(l => l.role === '原神') || null;
  const hiddenGod = useGod?.hiddenLine || null;
  const isHiddenGod = Boolean(useGod && useGod.isHidden);

  // ===== 1. 結果走向 =====
  const outcome = (() => {
    const negatives = [];
    const positives = [];

    if (godWeak) negatives.push('用神休囚無力');
    if (gui && (gui.strength?.level === '旺' || gui.strength?.level === '相')) negatives.push('官鬼有氣壓身');
    if (taboo && (taboo.strength?.level === '旺' || taboo.strength?.level === '相')) negatives.push('忌神強旺');
    if (isHiddenGod) negatives.push('用神伏藏不出');
    if (advanced?.tomb?.hasTomb) negatives.push('用神入墓受困');
    if (advanced?.void?.type === '假空') negatives.push('用神逢假空無力');

    if (godStrong) positives.push('用神旺相有力');
    if (origin && (origin.strength?.level === '旺' || origin.strength?.level === '相')) positives.push('原神在旁生扶');
    if (advanced?.sixClashCombine?.rootCombine) positives.push('本卦六合和合');
    if (advanced?.tripleHarmony?.complete) positives.push('三合局完整匯聚');
    if (advanced?.changeRelations?.length) {
      const good = advanced.changeRelations.filter(r => r.effect === 'positive');
      if (good.length) positives.push(`變爻回頭生等${good.length}項助力`);
    }

    let headline;
    let tone;
    if (positives.length > negatives.length) {
      headline = '整體走勢偏向成事';
      tone = 'positive';
    } else if (negatives.length > positives.length) {
      headline = '整體走勢偏向受阻';
      tone = 'negative';
    } else {
      headline = '整體走勢吉凶參半';
      tone = 'neutral';
    }

    return {
      headline,
      tone,
      positives,
      negatives,
      summary: positives.length || negatives.length
        ? `${headline}。有利的是${positives.join('、') || '暫無明顯助力'}；需要留意的是${negatives.join('、') || '無明顯逆勢'}。`
        : `${headline}。此卦上下無特別強弱之別，順其自然、按既定節奏走即可。`,
      evidence: [...positives, ...negatives]
    };
  })();

  // ===== 2. 局勢強弱 =====
  const strength = (() => {
    const shiLevel = shiYao?.strength?.level || '平';
    const godText = useGod
      ? `用神${useGod.branch}爻（${useGod.relative}）${godLevel}${useGod.states?.length ? `・${useGod.states.join('/')}` : ''}`
      : '本卦無明確用神';

    let assessment;
    if (!useGod) {
      assessment = (shiLevel === '旺' || shiLevel === '相')
        ? '未指定單一用神，改以世爻觀察：目前世爻有氣，主導權較在你身上'
        : '未指定單一用神，改以世爻觀察：目前世爻偏弱，外部牽制較明顯，宜控管負荷';
    } else if (godStrong && (shiLevel === '旺' || shiLevel === '相')) {
      assessment = '用神與世爻皆旺相，主導權在你手上，可大膽推進';
    } else if (godStrong) {
      assessment = '用神有力但世爻偏弱，外部條件尚可，主導權未完全在你手上，宜借勢而非硬幹';
    } else if (godWeak && (shiLevel === '旺' || shiLevel === '相')) {
      assessment = '世爻有力但用神無力，你很努力但方向不對，宜調整目標與方法';
    } else {
      assessment = '用神與世爻皆弱，此時強推只是耗損，宜先累積資源、等時機';
    }

    return {
      assessment,
      tone: godStrong ? 'positive' : (godWeak ? 'negative' : 'neutral'),
      godLevel,
      shiLevel,
      summary: `${godText}；世爻${shiLevel}。${assessment}。`,
      evidence: [godText, `世爻${shiLevel}`, `日辰${dayGanZhi}`, `月建${monthGanZhi}`]
    };
  })();

  // ===== 3. 關鍵卡點 =====
  const blocker = (() => {
    const points = [];

    if (isHiddenGod) {
      points.push({
        point: `用神${useGod.relative}伏於${useGod.branch}爻之下，飛神壓伏、未能出伏`,
        fix: '需靠外應、他人引薦或時間沖開飛神才會轉動，主動多方求助'
      });
    }
    if (taboo && (taboo.strength?.level === '旺' || taboo.strength?.level === '相')) {
      points.push({
        point: `忌神${taboo.branch}爻強旺，主動找你麻煩的力量最盛`,
        fix: '先處理這件事的源頭（帳務、合約、關係或心結），別讓它持續壯大'
      });
    }
    if (advanced?.tomb?.hasTomb) {
      points.push({
        point: `用神入${advanced.tomb.types.join('、')}，力量被困住使不出`,
        fix: '這階段不宜強求成事，先讓事情「靜下來」，時辰一到自然鬆動'
      });
    }
    if (gui && (gui.strength?.level === '旺' || gui.strength?.level === '相')) {
      points.push({
        point: `官鬼${gui.branch}爻有氣：外部壓力、責任或煩惱直接上門`,
        fix: '正面承接責任、逐項拆解，不逃避也不硬碰'
      });
    }
    if (advanced?.punishment) {
      points.push({
        point: `卦中犯${advanced.punishment.type}：彼此消耗、關係易生磨擦`,
        fix: '先禮後兵、把規則講清楚；留退路、不把話說死'
      });
    }
    if (advanced?.fanyin?.kind) {
      points.push({
        point: `成${advanced.fanyin.kind}：局勢原地打轉或整體逆轉`,
        fix: '不要用同樣招數再試一次，改換作法或換方向'
      });
    }
    if (!points.length) {
      points.push({
        point: '本卦無明顯卡點，主要阻力來自「時機未到」而非人為阻礙',
        fix: '把力氣花在累積條件上，而非催促結果'
      });
    }

    return {
      headline: points[0].point,
      points,
      tone: 'negative',
      summary: points.map(p => `卡點：${p.point}。對策：${p.fix}。`).join(' '),
      evidence: points.map(p => p.point)
    };
  })();

  // ===== 4. 破局轉機 =====
  const breakthrough = (() => {
    const options = [];

    if (useGod?.branch) {
      const clash = BRANCH_CLASH[useGod.branch];
      const comb = BRANCH_COMBINE[useGod.branch];
      if (clash) {
        options.push({
          trigger: `${clash}日／${clash}沖`,
          what: `沖動用神${useGod.branch}爻，鬱結一沖即開`,
          effect: '正面'
        });
      }
      if (comb) {
        options.push({
          trigger: `${comb}日／${comb}合`,
          what: `合住用神${useGod.branch}爻，人事牽絆轉為助力`,
          effect: '正面'
        });
      }
    }
    if (advanced?.yingQi?.targetBranch) {
      options.push({
        trigger: `${advanced.yingQi.targetBranch}值日／值月`,
        what: `應期落在${advanced.yingQi.targetBranch}時段（${advanced.yingQi.pattern}）`,
        effect: advanced.yingQi.effect === 'positive' ? '正面' : '需留意'
      });
    }
    if (origin) {
      options.push({
        trigger: `原神${origin.branch}爻發動`,
        what: '原神為用神之源，主資源、人脈或助力從源頭補進來',
        effect: '正面'
      });
    }
    if (advanced?.changeRelations?.length) {
      const good = advanced.changeRelations.filter(r => r.effect === 'positive');
      good.slice(0, 2).forEach(r => {
        options.push({
          trigger: r.type,
          what: r.plainText,
          effect: '正面'
        });
      });
    }
    if (!options.length) {
      options.push({
        trigger: '順其自然',
        what: '此卦無明顯轉機點，靠時間推進與條件成熟為主',
        effect: '中性'
      });
    }

    return {
      headline: options[0].what,
      options,
      tone: 'positive',
      summary: options.map(o => `轉機點：${o.trigger}——${o.what}。`).join(' '),
      evidence: options.map(o => `${o.trigger}：${o.what}`)
    };
  })();

  // ===== 5. 應期時窗 =====
  const timing = (() => {
    const windows = advanced?.yingQi?.windows || [];
    const list = windows.map(w => ({
      type: w.type,
      branch: w.branch,
      when: w.daysLater ? `約 ${w.daysLater} 日後` : (w.monthsLater ? `約 ${w.monthsLater} 個月後` : '逢此支時'),
      note: w.note
    }));

    if (!list.length) {
      list.push({ type: '待定', branch: null, when: '時機未明', note: '此卦應期不顯，宜以「事情是否實際推進」為判準' });
    }

    return {
      pattern: advanced?.yingQi?.pattern || '應期不明',
      windows: list,
      tone: advanced?.yingQi?.effect || 'neutral',
      summary: `${advanced?.yingQi?.pattern || '應期不明'}：${advanced?.yingQi?.plainText || ''}建議觀察時點：${list.map(l => `${l.when}（${l.branch || '—'}）`).join('、')}。`,
      evidence: list.map(l => l.note)
    };
  })();

  // ===== 6. 具體行動 =====
  const action = (() => {
    const steps = [];

    if (isHiddenGod) {
      steps.push('主動找能推一把的人（引薦、資源方、調解人），伏神靠外力才能出伏');
    }
    if (advanced?.void?.type === '假空') {
      steps.push('把時間表拉長、留一個「沖空」的窗口期，不在真空期強求落實');
    }
    if (advanced?.tomb?.hasTomb) {
      steps.push('這陣子先「靜養」：把該處理的事做完、暫停擴張，等出墓時機再動');
    }
    if (godStrong) {
      steps.push('把握當下主動出擊：提案、談約、投遞、聯絡——用神旺相時推進效率最高');
    } else if (godWeak) {
      steps.push('先補條件而非衝結果：把資源、人脈、證件備齊，等用神轉旺再出手');
    }
    if (advanced?.punishment) {
      steps.push('把話講清楚、規矩講明白，避免因「無禮／無恩」而互相消耗');
    }
    if (gui && (gui.strength?.level === '旺' || gui.strength?.level === '相')) {
      steps.push('主動處理那件最煩的事（責任、難題、爭議），不要等它纏上你');
    }
    if (advanced?.tripleHarmony?.kind === '虛一待用') {
      steps.push(`留意${advanced.tripleHarmony.missing}這個關鍵支出現的時間與場合，補齊三合局即成`);
    }
    steps.push('固定覆盤：事情有進展或到期時回頭看一次，驗證本次判斷、修正下一步');

    return {
      steps,
      tone: 'neutral',
      summary: steps.map((s, i) => `${i + 1}. ${s}`).join('\n'),
      evidence: steps
    };
  })();

  const dimensions = [outcome, strength, blocker, breakthrough, timing, action];

  return {
    outcome,
    strength,
    blocker,
    breakthrough,
    timing,
    action,
    dimensions,
    summary: dimensions.map(d => d.summary).join('\n\n'),
    headline: outcome.headline,
    tone: outcome.tone
  };
}
