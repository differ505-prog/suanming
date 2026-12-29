/**
 * AI 解讀 Prompt 模板 v1.0 — 防幻覺設計
 *
 * 設計原則：
 * 1. 資料與推論分離：所有「卦象事實」由程式注入，「解讀」才交給模型
 * 2. 禁止捏造：明確列出不可幻覺的邊界（不可新增卦名、星曜、宜忌、經文）
 * 3. 可溯源：要求引用來源（爻辭原文／卦名／六親），避免空泛論述
 * 4. 格式約束：固定輸出結構，便於前端渲染與再次驗證
 * 5. 長度約束：字數上限避免模型囉嗦
 */

import { normalizeDiZhi } from './ziwei.js';
import { BRANCH_ELEMENT } from './liuyao-core.js';
import { inferUseGodFromQuestion, detectDecisionQuestion, extractDecisionIntent, detectIntradayHour } from './liuyao-scenarios.js';

// 區間型提問的流時彙整：整段區間偏風險／偏緩解的時段與首尾範圍
const intradayHoursRange = (hours = [], question = '') => {
  let list = hours.filter(h => h && h.branch);
  // 「中午以後到晚上睡覺前」等區間提問：以提問時段收斂起訖，勿把起卦前跨日時段列入結論
  if (/中午/.test(question) && /(以後|之後|過後|開始|起)/.test(question)) {
    const start = list.findIndex(h => h.branch === '午');
    if (start >= 0) {
      const end = /睡覺前|睡前|晚上/.test(question)
        ? Math.max(start, list.findIndex(h => h.branch === '戌'))
        : -1;
      list = end >= start ? list.slice(start, end + 1) : list.slice(start);
    }
  }
  if (!list.length) return null;
  const first = list[0];
  const last = list[list.length - 1];
  const span = `${first.ganZhi}（約${String(first.approxHour).padStart(2, '0')}:00）至 ${last.ganZhi}（約${String(last.approxHour).padStart(2, '0')}:00）共 ${list.length} 時段`;
  const risk = list.filter(h => /風險升溫/.test(h.riskTag || '')).map(h => h.ganZhi);
  const relief = list.filter(h => /風險緩解/.test(h.riskTag || '')).map(h => h.ganZhi);
  const brief = (arr) => (arr.length ? (arr.length > 4 ? `${arr.slice(0, 3).join('、')} 等 ${arr.length} 時段` : arr.join('、')) : '無');
  return { span, risk: brief(risk), relief: brief(relief) };
};

// 建置期閉環稽核開關（僅私密部署開啟 ENABLE_LLM_AUDIT_LOOP=true；正式版由 esbuild tree-shake 完全移除）
const ENABLE_LLM_AUDIT_LOOP = typeof __ENABLE_LLM_AUDIT_LOOP__ !== 'undefined' && __ENABLE_LLM_AUDIT_LOOP__ === true;
const AUDIT_LOOP_APPENDIX = typeof __AUDIT_LOOP_APPENDIX__ !== 'undefined' ? __AUDIT_LOOP_APPENDIX__ : '';

/**
 * 若建置期啟用閉環稽核，統一於各引擎 Prompt 尾端附加單一來源附錄並分離字數上限
 * @param {string} prompt
 * @returns {string}
 */
function withBuildTimeAuditLoop(prompt) {
  if (!prompt || !ENABLE_LLM_AUDIT_LOOP || !AUDIT_LOOP_APPENDIX) return prompt;
  const separated = prompt.replace(
    /# 字數\n(全文不超過\s*\d+\s*字。)/,
    // 不在此硬寫附錄標題，避免標題字串被打包進正式版 bundle
    '# 字數\n$1（**僅計算上方正式解讀內容，不含文末稽核附錄字數**）'
  );
  return `${separated}\n\n${AUDIT_LOOP_APPENDIX}`;
}

/**
 * 建構「梅花易數」AI 解讀 Prompt
 * @param {object} ctx
 * @param {object} ctx.result divinate() 的結果
 * @param {string} ctx.scenario 場景（career/love/consumption/health/study/general）
 * @param {string} [ctx.question] 使用者提問
 * @param {string} [ctx.personaName] 當前人物暱稱
 * @returns {string}
 */
function buildMeihuaPrompt(ctx) {
  const { result, scenario, question = '', personaName = '' } = ctx;
  if (!result) return '';

  const { hexagram, tiyong, hugua, biangua, movingLine, movingLineText, guaci, sequence } = result;

  const lines = sequence.map(l =>
    `  ${l.num}爻 ${l.yang ? '▅▅▅ 陽' : '▅ ▅ 陰'}${l.moving ? '  ← 動爻' : ''}`
  ).join('\n');

  const detail = result.detail || {};
  const formulaLines = [detail.formula, detail.formula2, detail.formula3].filter(Boolean);

  return withBuildTimeAuditLoop(`你是一位精通《周易》與梅花易數的命理師，正在為使用者解讀一則剛起出的卦。

# 規則（務必遵守）
1. 只能引用下方「卦象資料」中出現的卦名、爻辭、體用、互卦、變卦。**絕不可杜撰**任何卦名、經文、星曜、宜忌或數字。
2. 卦象資料是唯一事實來源。你要做的是「解讀」，不是「補完資料」。
3. 若資料不足以支持某個判斷，就明說「卦象未直接給出這個資訊」，**不可推測或編造**。
4. 必須引用至少一處「卦象資料」中的原文（爻辭或卦辭），並標明出處。
5. 禁止雞湯、禁止巴納姆式描述、禁止「你是一個很優秀的人」這類空泛話語。寫具體的、有畫面感的、可執行的內容。
6. 嚴格遵守輸出格式，不要輸出格式以外的內容。
7. 說話對象是完全沒學過易經的現代人：凡出現專業術語（如體用、互卦、變卦、爻辭），必須馬上翻譯成日常白話，禁止文言或術語堆砌。

# 卦象資料（唯一事實來源）
【本卦】${hexagram.name}（上卦 ${result.upperTrigram.name}／下卦 ${result.lowerTrigram.name}）
【卦辭】${guaci}
【卦性】${hexagram.nature}
【六爻】由上而下
${lines}
【動爻】第 ${movingLine} 爻
【動爻爻辭】${movingLineText}
【互卦】${hugua.name}（上 ${hugua.upper?.name || '—'}／下 ${hugua.lower?.name || '—'}）
【變卦】${biangua?.name || '無（六爻皆靜）'}
【體卦】${tiyong.ti.name}（${tiyong.tiElement}·${tiyong.ti.desc}）
【用卦】${tiyong.yong.name}（${tiyong.yongElement}·${tiyong.yong.desc}）
【體用關係】${tiyong.relation} → ${tiyong.judgment}（${tiyong.tone}）
【體用判定依據】${tiyong.desc}
【體用應對原則】${tiyong.advice}
${formulaLines.length ? `【起卦推演】\n${formulaLines.map(f => '  ' + f).join('\n')}` : ''}
${result.lunar ? `【起卦時辰】${result.lunar.lunarFullText}（${result.lunar.yearGanZhi}年 ${result.lunar.monthGanZhi}月 ${result.lunar.dayGanZhi}日 ${result.lunar.hourGanZhi}時）` : ''}

# 提問情境
【情境】${scenarioLabel(scenario)}
${question ? `【使用者提問】${question}` : '【使用者提問】（使用者未指定具體問題，請針對上述情境給出整體指引）'}
${personaName ? `【求卦者】${personaName}` : ''}

# 輸出格式（嚴格遵守）
## 白話解讀（先講人話）
（3-4 句完全白話，**禁止出現易經術語或文言文**。像一位清醒可靠的朋友直接告訴你：這件事目前是順風還是逆風、最容易踩的坑在哪裡、現在該出手還是先觀望。）

## 卦象直說
（2-3 句，引用卦名與動爻爻辭原文，並用白話說明這句原文對應到當下情境是什麼意思。）

## 關鍵提醒
（2-4 條，以「・」開頭，每條一行。聚焦於體用關係、動爻位置、互卦與變卦走向，術語後方請附白話解釋。）

## 具體行動
（2-3 條，以「・」開頭，每條一行，格式為「做什麼 → 為什麼」。必須對應上面的提醒。）

# 字數
全文不超過 550 字。`);
}

/**
 * 建構「六爻」AI 解讀 Prompt（v5.0：爻序由上而下、含飛伏神／四神角色／變爻作用／五層因果流）
 * @param {object} ctx
 * @param {object} ctx.result castLiuYao() 的結果
 * @param {string} ctx.scenario
 * @param {string} [ctx.question]
 * @param {string} [ctx.personaName]
 * @returns {string}
 */
function buildLiuYaoPrompt(ctx) {
  const { result, scenario, question = '', personaName = '' } = ctx;
  if (!result) return '';

  // B4：爻序由上而下（6 爻 → 1 爻），與標籤一致
  const yaoText = result.yaoList.slice().reverse().map(l => {
    const marks = [
      l.isShi ? '【世】' : '',
      l.isYing ? '【應】' : '',
      l.moving ? '【動】' : '',
      ...(l.states || [])
    ].filter(Boolean).join('');

    // v5.0：伏神
    const hidden = l.hiddenLine
      ? `　伏神：${l.hiddenLine.stem}${l.hiddenLine.branch}（${l.hiddenLine.element}）${l.hiddenLine.relative}`
      : '';

    // v5.0：變爻
    const changed = l.changedLine
      ? `　→ 變：${l.changedLine.stem}${l.changedLine.branch}（${l.changedLine.element}）${l.changedLine.relative}`
      : '';

    // v5.0：四神角色（全部角色皆標出，確保與【四神角色分佈】一致）
    const role = l.role ? `【${l.role}】` : '';

    return `  ${l.position}爻 ${l.stem}${l.branch}（${l.element}）${l.relative} ${l.beast} ${l.yang ? '陽爻' : '陰爻'} ${role}${marks}${hidden}${changed}`;
  }).join('\n');

  const changedText = result.changedHexagram
    ? `${result.changedHexagram.name}（${result.changedHexagram.palace}宮${result.changedHexagram.element}·${result.changedHexagram.type}）`
    : '無（六爻皆靜）';

  const secRel = result.scenarioConfig?.secondaryRelative || null;
  const secLines = secRel ? (result.yaoList || []).filter(l => l.relative === secRel) : [];
  const secLineText = secRel
    ? (secLines.length
      ? `\n【副用神（${secRel}）】${secLines.map(l => `第${l.position}爻${l.stem}${l.branch}（${l.element}）${l.moving ? '【動】' : '【靜】'}，旺衰：${l.strength?.level || '平'}${l.states?.length ? '，狀態：' + l.states.join('、') : ''}${l.states?.includes('月破') ? '（逢月破，實質力道偏弱）' : ''}${l.role === '忌神' && !l.isHidden && l.relative !== result.useGod?.relative ? '（※ 複合角色：兼【忌神】，同時剋制主用神）' : ''}`).join('；')}`
      : `\n【副用神（${secRel}）】本卦未上卦`)
    : '';

  const useGodStrengthNote = result.useGod
    ? (result.useGod.strength?.desc?.includes('臨月建') && result.useGod.strength?.level === '相'
      ? '；臨月建當令，因受日辰微洩故引擎評級記為「相」'
      : (result.useGod.branch !== result.monthBranch
        && result.monthBranch
        && result.useGod.element === BRANCH_ELEMENT[result.monthBranch]
        ? `；與月建${result.monthBranch}同氣（月扶），非同支臨月建`
        : ''))
    : '';

  const useGodPolarityText = result.useGodPolarity === 'risk'
    ? '\n【用神極性】risk（避險忌旺：官鬼強＝風險升溫，子孫強＝解厄力佳；切勿把風險回頭生或值日誤解為求成轉機）'
    : (result.useGod ? '\n【用神極性】beneficial（正向求成：用神強＝有利）' : '');
  const useGodText = (result.useGod
    ? `${result.useGod.relative}，落${result.useGod.position}爻${result.useGod.branch}（${result.useGod.element}），旺衰：${result.useGod.strength.level}（${result.useGod.strength.desc || '無明顯生剋'}${useGodStrengthNote}）${result.useGod.states?.length ? '，狀態：' + result.useGod.states.join('、') : ''}${result.useGod.isHidden ? '，**本卦不見用神，此為伏神**（藏於第 ' + result.useGod.hiddenHost + ' 爻下）' : ''}${secLineText}`
    : (result.scenarioConfig?.relative && result.scenarioConfig.relative !== '世爻'
      ? `本卦不見明顯「${result.scenarioConfig.relative}」用神，改併參世爻狀態${secLineText}`
      : '未指定單一六親用神（全卦角色皆為閒神），以世爻與動變為主')) + useGodPolarityText;

  // v5.0：變爻作用（區分「無動爻」與「有動爻但無特殊作用」）
  const hasMoving = (result.movingLines || []).length > 0;
  const changeRelationText = (result.changeRelations || []).length
    ? result.changeRelations.map(r => `  ・第${r.position}爻 ${r.type}：${r.plainText}`).join('\n')
    : (hasMoving
      ? `  （有動爻：第 ${result.movingLines.join('、')} 爻發動，但無回頭生剋、進退神、伏吟、化洩或相害等特殊變爻作用）`
      : '  （無動爻，無變爻作用）');

  // v5.0：五層因果流（嚴格依 日辰 → 暗動 → 動爻 → 變爻 → 伏神 排序，完整列出關鍵層）
  const orderedInteractions = (Array.isArray(result.interactions) && result.interactions.length
    ? result.interactions
    : (result.keyInteractions || [])
  ).slice().sort((a, b) => (a.step || 0) - (b.step || 0));

  const hasDarkMove = orderedInteractions.some(i => i.layer === '暗動');
  const interactionLines = [];
  if (orderedInteractions.length) {
    let insertedDarkEmpty = false;
    for (const i of orderedInteractions) {
      if (!hasDarkMove && !insertedDarkEmpty && (i.step || 0) > 2) {
        interactionLines.push('  ・【暗動】（無暗動爻）');
        insertedDarkEmpty = true;
      }
      interactionLines.push(`  ・【${i.layer}】${i.plainText}`);
    }
    if (!hasDarkMove && !insertedDarkEmpty) interactionLines.push('  ・【暗動】（無暗動爻）');
  }
  const interactionText = interactionLines.length
    ? interactionLines.join('\n')
    : '  （無明顯生剋鏈）';

  // 主要角色淨作用結算表（Net Impact Ledger：含跨爻變爻參考與三合局）
  const ledgerText = (result.netImpactLedger || []).length
    ? '\n' + result.netImpactLedger.map(a => {
      const cross = (a.crossChanged || []).length ? `｜跨爻變參考：${a.crossChanged.join('、')}` : '';
      const trios = (a.trioNotes || []).length ? `｜三合：${a.trioNotes.join('、')}` : '';
      const axes = a.selfAxis ? `｜${a.selfAxis}｜${a.externalAxis}` : '';
      const composite = a.compositeTaboo ? '（※ 複合角色：兼【忌神】）' : '';
      return `  ・${a.label}（${a.position}爻${a.stemBranch}・${a.relative}・${a.strengthLevel}）${composite}${axes}｜助：${a.helps.join('、') || '無'}｜阻：${a.drags.join('、') || '無'}｜折損：${a.discounts.join('、') || '無'}${cross}${trios}｜淨偏向：${a.verdict}`;
    }).join('\n')
    : '';

  // v5.0：四神角色分佈
  const roleCounts = {};
  for (const l of (result.yaoList || [])) {
    if (!l.role) continue;
    roleCounts[l.role] = (roleCounts[l.role] || 0) + 1;
  }
  const roleText = Object.keys(roleCounts).length
    ? Object.entries(roleCounts).map(([k, v]) => `${k}${v}爻`).join('、')
    : '（無）';

  // 當日流時換算（五鼠遁：傳入起卦時辰下界與三合局，嚴禁回推已過去時段或混標跨日日辰）
  const intradayHour = detectIntradayHour(question, result.dayStem, result.dayBranch, result.yaoList, result.monthBranch, result.dayGanZhi, result.hourBranch, result.advanced?.tripleHarmonies || [], result.kong || [], { polarity: result.useGodPolarity, useGod: result.useGod, changeRelations: result.changeRelations });
  const multiDayHoursText = (Array.isArray(intradayHour?.multiDayHours) && intradayHour.multiDayHours.length)
    ? `\n  ・【多日逐時風險矩陣】（已排除起卦前過去時段，逐日依該日干支起五鼠遁）` +
      intradayHour.multiDayHours.map(g =>
        `\n    ▸ ${g.dayLabel}\n` +
        g.hours.map(h => `      - ${h.ganZhi}（約${String(h.approxHour).padStart(2, '0')}:00）｜${h.riskTag}｜${h.note}`).join('\n')
      ).join('')
    : '';
  const upcomingHoursText = multiDayHoursText || ((Array.isArray(intradayHour?.upcomingHours) && intradayHour.upcomingHours.length)
    ? (() => {
      const hrs = intradayHoursRange(intradayHour.upcomingHours, question);
      return `\n  ・【當日後續流時風險表】（起卦「${result.hourBranch || ''}時」起算，已排除過去時段${hrs ? `；區間彙整：${hrs.span}｜偏風險：${hrs.risk}｜偏緩解：${hrs.relief}` : ''}）\n` +
        intradayHour.upcomingHours.map(h => `    - [${h.tag}] ${h.ganZhi}（約${String(h.approxHour).padStart(2, '0')}:00）｜風險標籤：${h.riskTag}｜${h.note}`).join('\n');
    })()
    : '');
  // 區間型提問：標題不得只抓起點時段的「無明顯日變沖合」，應直接由逐時矩陣聚合整段區間結論
  const intradaySummary = intradayHoursRange(intradayHour?.upcomingHours || [], question);
  const intradayLine = intradayHour
    ? (intradayHour.isRangePeriod && intradaySummary
      ? `\n  ・當日流時窗口：${intradayHour.label}${intradaySummary.span}｜偏風險：${intradaySummary.risk}｜偏緩解：${intradaySummary.relief}（起點「${intradayHour.ganZhi}」：${intradayHour.note}）${upcomingHoursText}`
      : intradayHour.hour === null
      ? `\n  ・明日單日檢核（提問問「明天」，不可跳過）：${intradayHour.label}「${intradayHour.ganZhi}」→ ${intradayHour.note}${upcomingHoursText}`
      : `\n  ・當日流時窗口：${intradayHour.label || intradayHour.hour + ':00'} 落「${intradayHour.ganZhi}」（${intradayHour.note}）${upcomingHoursText}`)
    : '';
  const yingQiText = result.advanced?.yingQi
    ? `  ・${result.advanced.yingQi.plainText}` +
      (result.calendarDate ? `\n  ・起卦陽曆：${result.calendarDate}（${result.dayGanZhi}日・${result.hourGanZhi}時）` : '') +
      (Array.isArray(result.advanced.yingQi.dayWindows) && result.advanced.yingQi.dayWindows.length
        ? `\n  ・應期時窗結算（netRiskScore／calendarDate／factorBreakdown）：` +
          result.advanced.yingQi.dayWindows.map(w =>
            `${w.ganZhi || w.branch}日[${w.calendarDate || '—'}] ${w.riskDirection} netRiskScore=${w.netRiskScore}（升溫：${w.factorBreakdown.risk.join('、') || '無'}；降溫：${w.factorBreakdown.relief.join('、') || '無'}）`
          ).join('／')
        : '')
    : '  （卦象未直接給出應期線索）';

  // 指定日期／多日全維度事件陣列：與流時徹底解耦，標題必須標明「流日干支」（例：壬申日／癸酉日）而非時辰干支
  const eventDays = (Array.isArray(intradayHour?.multiDayEvents) && intradayHour.multiDayEvents.length)
    ? intradayHour.multiDayEvents
    : ((Array.isArray(intradayHour?.events) && intradayHour.events.length)
      ? [{ label: '', ganZhi: intradayHour?.eventsDayGanZhi || intradayHour?.ganZhi || '', events: intradayHour.events }]
      : []);
  const eventArrayText = eventDays.map(d =>
    `\n  ・【${d.ganZhi}全維度事件陣列】（${d.label ? `${d.label}・` : ''}明爻 6 爻＋伏神＋月建＋動變爻＋三合引動/缺支＋半刑＋日墓，單一事實來源）\n` +
    (d.events.length
      ? d.events.map(e => `    - [${e.type}] ${e.text}`).join('\n') +
        (d.events.some(e => e.type === '六沖') ? '' : '\n    - （本日無六沖命中）')
      : '    - （本日無明顯值沖引動）')
  ).join('');

  // 合局作用層（triad_effect_layer）：成形之三合局必須作為獨立作用層計入，不可只宣告「真三合」卻不入因果
  const triadEffectText = (result.advanced?.triadEffects || []).length
    ? '\n' + result.advanced.triadEffects.map(t => `  ・${t.text}`).join('\n')
    : '';

  // 主從裁決：同一動爻並存反向變爻作用時，強制附上取捨
  const arbitrationText = (result.changeRelations || []).filter(r => r.type === '主從裁決').length
    ? '\n' + result.changeRelations.filter(r => r.type === '主從裁決').map(r => `  ・第${r.position}爻 ${r.plainText}`).join('\n')
    : '';

  // v5.3 V53-2：格局條件化說明（防幻覺守則禁止 LLM 自行計算地支關係，故需寫明構成要件與涉事爻位）
  const patternDetails = Array.isArray(result.advanced?.patternDetails) ? result.advanced.patternDetails : [];
  const patternText = patternDetails.length
    ? '\n' + patternDetails.map(p => `  ・${p.name}：${p.detail}`).join('\n')
    : ((result.advanced?.patterns || []).length
      ? result.advanced.patterns.join('、')
      : '無特殊格局');

  // v5.3 V53-2：白話摘要（供 AI 對齊語氣與結論方向）
  const simpleSummary = (result.summary || [])
    .map(s => `  ・${s.title}：${s.text}`)
    .join('\n');

  // 提問 → 用神自動映射（若 result 尚未自動映射但提問含明確關鍵字，一併補充提示）
  const qMapping = result.questionMapping || (scenario === 'general' && question ? inferUseGodFromQuestion(question) : null);
  const scenarioDisplay = result.scenarioConfig?.autoMapped
    ? `${result.scenarioConfig.label}（${result.scenarioConfig.hint}）`
    : (qMapping?.primary
      ? `自動偵測主題｜主用神：${qMapping.primary.relative}（關鍵字：${qMapping.primary.matched.join('、')}）${qMapping.secondary ? `｜副用神：${qMapping.secondary.relative}（關鍵字：${qMapping.secondary.matched.join('、')}）` : ''}`
      : scenarioLabel(scenario));

  // 二選一／要不要決策型提問偵測 ＋ 引擎預綁定「方案風險映射」（依領域動態切換標籤）
  const intent = question ? extractDecisionIntent(question) : null;
  const decisionInfo = detectDecisionQuestion(question);
  const brokenOrHarm = (result.yaoList || []).filter(l => l.moving && ((l.states || []).includes('月破') || (result.changeRelations || []).some(r => r.position === l.position && ['相害', '化洩', '伏吟', '回頭剋'].includes(r.type))));
  // 嚴格依據世爻真實狀態與結算表阻力組標籤，禁止寫死「空日合受沖」
  const shiLedger = (result.netImpactLedger || []).find(a => a.label === '世爻');
  const shiTagParts = [];
  if (result.shiYao?.kong) shiTagParts.push('空');
  if (result.shiYao?.states?.includes('日合')) shiTagParts.push('日合');
  if (shiLedger?.drags?.some(d => d.includes('洩'))) shiTagParts.push('日洩');
  if (shiLedger?.drags?.some(d => d.includes('動沖') || d.includes('日沖'))) shiTagParts.push('受沖');
  if (shiLedger?.drags?.some(d => d.includes('動剋'))) shiTagParts.push('受動剋');
  const shiTagText = shiTagParts.length ? `（${shiTagParts.join('・')}）` : '';

  // 把結算表的加權淨分／旺衰掛回錨點，避免方案比較只列爻位卻無強弱依據
  const ledgerNote = (position) => {
    const entry = (result.netImpactLedger || []).find(a => a.position === position);
    if (!entry) return '';
    const net = (entry.externalAxis || '').match(/加權淨分：([+-]?[\d.]+)/)?.[1];
    return `〔${entry.strengthLevel}${net ? `・淨分${net}` : ''}${entry.verdict ? `・${entry.verdict}` : ''}〕`;
  };
  const optAAnchors = [
    ...brokenOrHarm.map(l => `${l.position}爻${l.branch}${l.relative}${l.states?.includes('月破') ? '（月破）' : ''}${ledgerNote(l.position)}`),
    result.useGod?.isHidden ? `伏神${result.useGod.branch}${result.useGod.relative}${result.useGod.states?.length ? `（${result.useGod.states.join('、')}・藏於${result.useGod.hiddenHost}爻下）` : `（藏於${result.useGod.hiddenHost}爻下）`}` : '',
    result.shiYao ? `世爻${result.shiYao.position}爻${result.shiYao.branch}${shiTagText}` : ''
  ].filter(Boolean).join('、') || '動爻與世爻承壓狀態';
  const optBAnchors = [
    result.advanced?.sixClashCombine?.hasPattern ? `${result.advanced.sixClashCombine.pattern}` : '',
    result.useGod ? `主用神${result.useGod.isHidden ? `伏神${result.useGod.branch}（${result.useGod.relative}）` : `${result.useGod.position}爻${result.useGod.branch}`}（${result.useGod.strength?.level || '平'}${ledgerNote(result.useGod.position) ? ledgerNote(result.useGod.position) : ''}）` : '',
    result.yingYao ? `應爻${result.yingYao.position}爻${result.yingYao.branch}${result.yingYao.relative}${result.yingYao.states?.length ? `（${result.yingYao.states.join('・')}${result.yingYao.strength?.level ? `・${result.yingYao.strength.level}` : ''}）` : ''}${ledgerNote(result.yingYao.position)}` : '',
    result.shiYao?.kong ? `世爻${result.shiYao.position}爻${result.shiYao.branch}假空等待成本` : ''
  ].filter(Boolean).join('、') || '本卦格局與主用神根基';

  const decisionRiskMap = decisionInfo.isDecision
    ? `\n【方案風險映射（預綁定，避免解讀時爻位飄移）】\n  ・${decisionInfo.optionA}（${decisionInfo.optionALabel}）→ 預綁定風險爻位：${optAAnchors}\n  ・${decisionInfo.optionB}（${decisionInfo.optionBLabel}）→ 預綁定依據：${optBAnchors}`
    : '';

  const intentBlock = intent && (decisionInfo.isDecision || intent.decisionDomain !== 'general')
    ? `【意圖剖析與決策標的】背景場景：${intent.contextScene || '（未另述）'}｜核心決策：${intent.decisionClause}｜領域：${intent.decisionDomain}${intent.targetEntity ? `｜對象：${intent.targetEntity}` : ''}\n`
    : '';

  const decisionSection = decisionInfo.isDecision
    ? `## 方案比較（二選一決策）
（因提問偵測為決策型「${decisionInfo.trigger}」，請依上方「方案風險映射」用 2 行對比，各掛靠對應爻位：
・${decisionInfo.optionA}的代價與回報 → （掛靠對應爻位）
・${decisionInfo.optionB}的代價與回報 → （掛靠對應爻位））

`
    : '';

  // v5.3 V53-2：紫微雙引擎合參（區分本命靜態 vs 流日／流月／動態四化尺度）
  const hasZiweiDynamic = Boolean(
    ctx.ziweiResult && (
      ctx.ziweiResult.liuRi ||
      ctx.ziweiResult.liuYue ||
      ctx.ziweiResult.liuNian ||
      ctx.ziweiResult.flowFourHua ||
      ctx.ziweiResult.dynamicFourHua
    )
  );
  const ziweiCrossRef = ctx.ziweiResult
    ? `【紫微命盤（同一求卦者，另一引擎）】${ctx.ziweiResult.chartId ? `　識別碼：${ctx.ziweiResult.chartId}` : ''}
　命宮主星：${ctx.ziweiResult.mingStar || '未設定'}${ctx.ziweiResult.shenStar ? `　身主：${ctx.ziweiResult.shenStar}` : ''}
${ctx.ziweiResult.fiveElementsClass ? `　五行局：${ctx.ziweiResult.fiveElementsClass}` : ''}
${ctx.ziweiResult.dataNote ? `　※ 資料註記：${ctx.ziweiResult.dataNote}\n` : ''}${hasZiweiDynamic
  ? '　※ 含動態時運欄位，可與六爻參考對照；兩者若指向不同方向，**必須明確指出分歧並說明各自依據**，不可強行合併成單一結論。'
  : '　※ 尺度限制：本段僅含紫微本命主星（無流日／流月／流年／動態四化），**僅代表長期決策性格底色，不與單日六爻吉凶平權投票**。\n　※ 兩者若指向不同方向，**必須明確指出分歧並說明各自依據**，不可強行合併成單一結論。'}`
    : '';

  return withBuildTimeAuditLoop(`你是一位精通京房六爻的命理師，正在為使用者解讀一則剛起出的六爻卦。

# 規則（務必遵守）
1. 只能引用下方「卦象資料」中出現的卦名、六親、地支、六獸、旬空、伏神、變爻與作用。**絕不可杜撰**任何卦名、經文、六親、六獸或旺衰判斷。
2. 卦象資料是唯一事實來源。你要做的是「解讀」，不是「補完資料」。
3. 若資料不足以支持某個判斷，就明說「卦象未直接給出這個資訊」，**不可推測或編造**。
4. 必須引用至少兩處「卦象資料」中的原文（用神、六親、六獸、旬空、伏神或動爻位置），並標明出處。
5. 禁止雞湯、禁止巴納姆式描述。寫具體的、有畫面感的、可執行的內容。
6. 嚴格遵守輸出格式，不要輸出格式以外的內容。
7. 說話對象是完全沒學過六爻的現代人：凡出現術語（如用神、官鬼、妻財、世應、旬空、六獸、旺衰、伏神、原神、忌神），必須立刻翻成日常白話，禁止術語堆砌。
8. **優先依據「五層因果流」與「變爻作用」推演因果鏈**，那是本卦真正的推演主線；其餘資料用於佐證。

# v5.3 深層防幻覺守則（最高優先級，違反即為錯誤輸出）
9. **禁止擴張卦名**：資料中出現「天火同人」時，禁止衍生成「天火同人卦」「同人于野」等未出現的經文或卦名變體。
10. **禁止杜撰經文**：資料未提供卦爻辭原文時，一律不得輸出任何「《周易》曰……」的引文；只能用白話描述卦象結構。
11. **禁止虛構爻位**：引用爻位時，只能使用「卦象資料」中實際列出的六個爻位（初爻～上爻）與其干支，不得推算或編造其他爻位。
12. **禁止虛構地支關係**：不得自行計算資料未列出的地支生剋六合六沖關係；本卦已提供「五層因果流」與「變爻作用」，直接引用即可。
13. **禁止預測精確事件**（如「三個月後會失職」「年底必然離婚」）：允許判斷趨勢與時窗（月份、地支），但必須用「較可能／有跡象指向／偏向」等機率語氣，禁用「必然／一定／必定」。
14. **禁止免責式空洞**（如「命運掌握在自己手中」「僅供參考」）：每個結論都必須掛靠在至少一處具體卦象線索上；純粹鼓勵式的句子視為無效輸出。
15. **禁止輸出未在資料中出現的數字**：不得寫出資料與「使用者提問」皆未提供的金額、百分比、日期、歲數、次數（直接引用提問原文的數字，如「3張」「兩張」，不在此限）。
16. **禁止人設化**：不得聲稱自己是「某派傳人」「某宗門弟子」或引用具體門派祕傳。
17. **六親、六獸與卦象必須自洽**：若資料中某爻為「父母爻・白虎」，不可寫成「妻財爻・青龍」；引用前先對照原句。
18. **資訊不足要明說**：若使用者問的內容完全不在卦象資料範圍內（例如問具體人名、問工資數字、問股票代號），直接說明「卦象未直接給出這個資訊」，不可繞道編造。

# 卦象資料（唯一事實來源）
【分析模式】${ziweiCrossRef ? '雙引擎（六爻＋紫微本命，尺度限制見下）' : '單引擎（僅六爻，未附第二命理系統）'}
【本卦】${result.hexagram.name}（${result.hexagram.palace}宮${result.hexagram.element}·${result.hexagram.type}卦）
【世爻】第 ${result.hexagram.shi} 爻　【應爻】第 ${result.hexagram.ying} 爻
【變卦】${changedText}
【起卦時間】${result.yearGanZhi}年 ${result.monthGanZhi}月 ${result.dayGanZhi}日 ${result.hourGanZhi}時
【旬空】${result.kong.join('、')}
【六爻】由上而下
${yaoText}
【逐爻權威狀態仲裁表（單一事實來源：下方各區與此表衝突時以此表為準）】
${(result.canonicalLineStates || []).map(c => `  ${c.position}爻${c.stemBranch}（${c.relative}・${c.role}${c.moving ? '動' : '靜'}${c.isShi ? '世' : ''}${c.isYing ? '應' : ''}・${c.strength}）：${c.verdict}`).join('\n') || '  （無）'}
【用神】${useGodText}
【四神角色分佈】${roleText}
　用神＝事情核心對象｜原神＝幫助用神的力量｜忌神＝阻礙用神的力量｜仇神＝削弱原神的力量｜閒神＝不直接相關
【本卦格局】${patternText}
【合局與矛盾變爻裁決】${triadEffectText || '  ・（無成形三合局）'}${arbitrationText || '\n  ・（無同一動爻反向變爻作用）'}
【變爻作用】
${changeRelationText}
【五層因果流（日辰 → 暗動 → 動爻 → 變爻 → 伏神）】
${interactionText}
　※ 口徑說明：京房主流論變爻主作用本位動爻，上方【變爻】層另列跨爻趨勢參考，解讀時以【變爻作用】為優先。${ledgerText ? `\n【主要角色淨作用結算表】${ledgerText}` : ''}${decisionRiskMap}
【應期時窗】
${yingQiText}${intradayLine}${eventArrayText}
【六親意涵】
  父母＝文件、證照、權限、長輩與上司${decisionInfo.domain === 'study' || decisionInfo.domain === 'deadline' ? '（本題指向課程／結業憑證）' : ''}
  兄弟＝同輩、夥伴、競爭者
  子孫＝子女、作品、成果、快樂與解厄${decisionInfo.domain === 'study' || decisionInfo.domain === 'deadline' ? '（本題指向作品／修復進度）' : ''}
  妻財＝金錢、財物、實質收入${decisionInfo.domain === 'social' ? '（本題指向異性對象／互動關係）' : ''}
  官鬼＝壓力、責任、疾病、官方與制約
  六獸：青龍＝喜慶與正當、朱雀＝口舌文書與訊息、勾陳＝纏絆與拖延、螣蛇＝虛驚反覆、白虎＝急迫傷損與強勢、玄武＝曖昧隱情與暗耗
  （六獸僅為語氣修飾，不得單獨翻轉旺衰判斷）
【本站已產生的白話摘要（僅供參考；若與上方結構化欄位／五層因果流／日破狀態衝突，一律以上方結構化資料為準）】
${simpleSummary || '  （無）'}

# 提問情境
${intentBlock}【情境】${scenarioDisplay}
${question ? `【使用者提問】${question}` : '【使用者提問】（使用者未指定具體問題，請針對上述情境給出整體指引）'}
${personaName ? `【求卦者】${personaName}` : ''}
${ziweiCrossRef}

# 輸出格式（嚴格遵守）
## 白話解讀（先講人話）
（3-4 句完全白話，**禁止出現六爻術語或文言文**。像一位清醒可靠的朋友直接告訴你：這件事目前局勢怎麼走、對方或環境站在哪一邊、現在該做什麼決定。）

## 六爻直說
（2-3 句，引用用神或世應的卦象資料原文，並用白話翻譯這些線索在這件事裡代表什麼。）

## 關鍵提醒
（2-4 條，以「・」開頭，每條一行。聚焦用神旺衰、動爻、旬空、伏神、應爻生剋等實際線索，術語後方請附白話解釋。）

## 具體行動
（2-3 條，以「・」開頭，每條一行，格式為「做什麼 → 為什麼」。必須對應上面的提醒。）

${decisionSection}${ziweiCrossRef ? `## 兩套命理的交叉印證
（1-2 句，說明紫微與六爻指向是否一致；若不一致，必須點出分歧並說明你優先採信哪一套及理由。禁止硬把兩套系統說成同一件事。）

` : ''}# 字數
全文不超過 550 字。`);
}

/**
 * 建構「今日運勢」AI Prompt（結合紫微命盤 + 老黃曆）
 * @param {object} ctx
 */
function buildDailyPrompt(ctx) {
  const { persona, lunar, vibe, streak = 0 } = ctx;

  return withBuildTimeAuditLoop(`你是一位溫柔但誠實的命理顧問，正在為使用者生成今日運勢。

# 規則（務必遵守）
1. 只能引用下方「資料」中出現的內容。**絕不可杜撰**主星名稱、宜忌事項、節氣或任何數字。
2. 資料是唯一事實來源。你要做的是「解讀」。
3. 資料不足就明說，**不可推測或編造**。
4. 必須引用至少兩處資料中的原文並標明出處。
5. 禁止雞湯、禁止巴納姆式描述。
6. 嚴格遵守輸出格式。

# 資料（唯一事實來源）
${persona ? `【命宮】${persona.mingStar || '未排盤'}坐命${persona.mingStars?.length ? `（同宮：${persona.mingStars.join('、')}）` : ''}` : '【命宮】未設定'}
【幸運色】${vibe?.color?.name || '—'}（${vibe?.color?.desc || ''}）
【今日能量】${vibe?.energy || '—'}
【連續簽到】${streak} 天
${lunar ? `【農曆】${lunar.lunarFullText}　${lunar.yearGanZhi}年 ${lunar.monthGanZhi}月 ${lunar.dayGanZhi}日
【節氣】${lunar.term}
【宜】${lunar.yi.join('、') || '無'}
【忌】${lunar.ji.join('、') || '無'}` : ''}

# 輸出格式（嚴格遵守）
## 今日一句話
（1-2 句。必須引用上述任一項資料原文。）

## 今日宜
（2-3 條，以「・」開頭，每條一行。）

## 今日避
（2-3 條，以「・」開頭，每條一行。）

# 字數
全文不超過 250 字。`);
}

/**
 * 建構「紫微斗數」AI 解讀 Prompt
 *
 * 防幻覺設計：
 * 1. 只輸出排盤程式已計算的欄位（宮位、主星、四化、大限）
 * 2. 明確禁止模型推算未列出的命盤資訊
 * 3. 可選結合最近一卦（梅花或六爻）進行雙引擎合參
 *
 * @param {object} ctx
 * @param {object} ctx.data castZiwei() 的結果
 * @param {string} [ctx.personaName] 當前人物暱稱
 * @param {object} [ctx.crossReading] 交叉解讀（命宮主星 × 卦象）
 * @param {object} [ctx.divination] 最近一卦結果（梅花 result 或六爻 result）
 * @param {'meihua'|'liuyao'} [ctx.divinationEngine] 最近一卦的引擎
 * @param {string} [ctx.question] 使用者提問
 * @returns {string}
 */
function buildZiweiPrompt(ctx) {
  const {
    data,
    personaName = '',
    crossReading = null,
    divination = null,
    divinationEngine = null,
    question = ''
  } = ctx || {};

  if (!data) return '';

  const palaceOrder = ['命', '兄', '夫妻', '子女', '財帛', '疾厄', '遷移', '奴僕', '事業', '田宅', '福德', '父母'];

  // === 十二宮主星摘要（只列出實際有的星曜，空宮明確標註）===
  const palaceLines = [];
  for (const name of palaceOrder) {
    const palace = data.palaces?.[name];
    if (!palace) continue;
    const stars = (palace.stars || []).map(s => {
      if (typeof s === 'string') return s;
      const parts = [s.name];
      if (s.brightness) parts.push(`(${s.brightness})`);
      if (s.mutagen) parts.push(`[${s.mutagen}]`);
      return parts.join('');
    });
    const hua = (palace.fourHua || []).join('、');
    const line = `  ${name}宮（${palace.di || '—'}）：${stars.length ? stars.join('、') : '空宮，本宮無主星'}`;
    palaceLines.push(hua ? `${line}　四化：${hua}` : line);
  }

  // === 大限（真實歲數）===
  const decadalLines = [];
  const astrolabe = data._astrolabe;
  if (astrolabe?.palaces) {
    const sorted = astrolabe.palaces
      .map(p => ({ p, range: p?.decadal?.range }))
      .filter(x => Array.isArray(x.range) && x.range[0] != null)
      .sort((a, b) => a.range[0] - b.range[0]);
    for (const { p, range } of sorted) {
      decadalLines.push(`  ${range[0]}-${range[1] ?? range[0] + 9}歲　${p.name}（${normalizeDiZhi(p.earthlyBranch) || '—'}）`);
    }
  }

  const mingStar = data.mingStar || '—';
  const mingStars = (data.mingStars || [])
    .map(s => (typeof s === 'string' ? s : s.name))
    .filter(Boolean);
  const currentDecadal = data.currentDecadal;

  // === 最近一卦（雙引擎合參）===
  let divinationBlock = '';
  if (divination && divinationEngine === 'liuyao') {
    const yaoText = (divination.yaoList || []).slice().reverse().map(l => {
      const marks = [l.isShi ? '【世】' : '', l.isYing ? '【應】' : '', l.moving ? '【動】' : '']
        .filter(Boolean).join('');
      return `  ${l.position}爻 ${l.stem}${l.branch}（${l.element}）${l.relative} ${l.beast} ${marks}`;
    }).join('\n');
    divinationBlock = `
【最近一卦（六爻）】${divination.hexagram?.name || '—'}（${divination.hexagram?.palace || '—'}宮${divination.hexagram?.element || '—'}·${divination.hexagram?.type || '—'}卦）
  世${divination.hexagram?.shi ?? '—'} 應${divination.hexagram?.ying ?? '—'}
  旬空：${(divination.kong || []).join('、') || '無'}
${yaoText}
${divination.useGod ? `【用神】${divination.useGod.relative}，${divination.useGod.stem}${divination.useGod.branch}，旺衰：${divination.useGod.strength?.level || '—'}` : '【用神】本卦未見明顯用神'}`;
  } else if (divination && divination.hexagram) {
    divinationBlock = `
【最近一卦（梅花易數）】${divination.hexagram.name}（${divination.hexagram.nature || '—'}）
【動爻】第 ${divination.movingLine ?? '—'} 爻　${divination.movingLineText || ''}
【體卦】${divination.tiyong?.ti?.name || '—'}　【用卦】${divination.tiyong?.yong?.name || '—'}
【體用關係】${divination.tiyong?.relation || '—'} → ${divination.tiyong?.judgment || '—'}（${divination.tiyong?.tone || '—'}）`;
  }

  const crossBlock = crossReading ? `
【交叉解讀（命宮主星 × 卦象）】${crossReading.mingStar}　${crossReading.relationLabel || ''}
  ${crossReading.text || ''}` : '';

  return withBuildTimeAuditLoop(`你是一位精通紫微斗數的命理顧問，正在為使用者解讀一份已排定的命盤，並結合最近一卦提供綜合指引。

# 規則（務必遵守）
1. 只能引用下方「命盤資料」中出現的宮位、主星、亮度、四化、干支、五行局與大限歲數。**絕不可杜撰**任何星曜、宮位、四化、大限或數字。
2. 命盤資料是唯一事實來源。你要做的是「解讀」，不是「排盤」。
3. 若資料不足以支持某個判斷，就明說「命盤未直接給出這個資訊」，**不可推測或編造**。
4. 必須引用至少兩處「命盤資料」中的原文（宮位、主星、四化或大限歲數）並標明出處。
5. 禁止雞湯、禁止巴納姆式描述、禁止「你是一個很優秀的人」這類空泛話語。寫具體的、可執行的內容。
6. 嚴格遵守輸出格式，不要輸出格式以外的內容。
7. 說話對象是完全沒學過紫微斗數的現代人：凡出現術語（如廟旺陷、四化祿權科忌、大限、三方四正），必須立刻翻成日常白話，禁止術語堆砌。

# 命盤資料（唯一事實來源）
【命宮主星】${mingStar}${mingStars.length > 1 ? `（同宮：${mingStars.join('、')}）` : ''}
【命宮地支】${data.mingGongDi || '—'}
【身宮】${data.shenPalaceName || '—'}（地支 ${data.shenGongDi || '—'}）
【生肖】${data.zodiac || '—'}　【星座】${data.sign || '—'}
【五行局】${data.wuxingJu || '—'}
【年干支】${data.yearGZ?.gan || '—'}${data.yearGZ?.zhi || '—'}　【日干支】${data.dayGZ?.gan || '—'}${data.dayGZ?.zhi || '—'}
【生年四化】祿${data.fourHua?.huaLu || '—'}・權${data.fourHua?.huaQuan || '—'}・科${data.fourHua?.huaKe || '—'}・忌${data.fourHua?.huaJi || '—'}
【當前大限】${currentDecadal ? `${currentDecadal.startAge}-${currentDecadal.endAge}歲　走${currentDecadal.palaceName}宮（${currentDecadal.palaceBranch || '—'}）` : '無資料'}

【十二宮主星與四化】
${palaceLines.join('\n')}

【十二大限歲數】
${decadalLines.length ? decadalLines.join('\n') : '  （無大限資料）'}
${divinationBlock}${crossBlock}

# 提問情境
【情境】整體命盤與近期趨勢（未指定單一場景，請給出整體指引）
${question ? `【使用者提問】${question}` : '【使用者提問】（使用者未指定具體問題，請針對上述命盤給出整體指引）'}
${personaName ? `【求卦者】${personaName}` : ''}

# 輸出格式（嚴格遵守）
## 白話解讀（先講人話）
（3-4 句完全白話，**禁止出現命理術語**。像一位了解你的朋友直接說明：你天生的做事節奏與盲點是什麼、目前這十年大方向適合衝刺還是守成。）

## 命盤直說
（2-3 句，引用命宮主星與至少一個宮位或四化原文，並用白話翻譯它反映在現實生活中的樣子。）

## 關鍵提醒
（2-4 條，以「・」開頭，每條一行。聚焦於命宮、三方四正或當前大限真正需要注意的點，術語後方請附白話解釋。）

## 具體行動
（2-3 條，以「・」開頭，每條一行，格式為「做什麼 → 為什麼」。必須對應上面的提醒。）

# 字數
全文不超過 550 字。`);
}

/**
 * 八字四柱 Prompt
 * 與其他引擎共用同一個閉環稽核開關（withBuildTimeAuditLoop），
 * 並把「事實來源／防幻覺／輸出格式／字數」一次講清楚。
 * @param {object} ctx
 * @param {object} ctx.chart     castBazi() 結果
 * @param {object} [ctx.strength] analyzeStrength() 結果
 * @param {object} [ctx.favorable] analyzeFavorable() 結果
 * @param {object} [ctx.interactions] analyzeInteractions() 結果
 * @param {object} [ctx.elements] getElementDistribution() 結果
 * @param {object} [ctx.solarNote] 真太陽時修正說明
 * @param {object} [ctx.cross]   紫微合參結果（buildCrossReading）
 * @param {string} [ctx.question]
 */
function buildBaziPrompt(ctx) {
  const { chart, strength, favorable, interactions, elements, solarNote, cross, question } = ctx || {};
  if (!chart) return '';
  const hourNote = chart.hasHour ? '' : '（時辰未定，時柱與依時柱的解讀從缺）';

  const pillarLines = chart.pillars.map(p => p.stem
    ? `【${p.label}】${p.ganZhi}｜十神 ${p.tenGod}｜藏干 ${p.hiddenStems.map(h => `${h.stem}${h.tenGod}`).join('、') || '無'}｜十二長生 ${p.stage || '—'}｜納音 ${p.sound || '—'}｜旬空 ${(p.xunKong || []).join('') || '無'}`
    : `【${p.label}】時辰未定（不推算）`).join('\n');

  const elementLine = (elements || []).map(e => `${e.element}${e.tier}（${e.count} 點）`).join('、');

  const luckLines = (chart.decades || []).slice(0, 9).map(d => {
    const fortunes = (d.fortunes || []).slice(0, 10).map(f => `${f.ganZhi}${f.tenGod ? `（${f.tenGod}）` : ''}${f.year ? ` ${f.year}` : ''}`).join('、');
    return `【大運】${d.ganZhi}${d.tenGod ? `（${d.tenGod}）` : ''}｜${d.startAge}-${d.endAge} 歲｜${d.startYear ?? ''}-${d.endYear ?? ''}${d.isCurrent ? '（當前）' : ''}｜流年：${fortunes || '無'}`;
  }).join('\n');

  const interactionLines = (interactions?.items || []).length
    ? interactions.items.map(i => `  - ${i.type}：${i.detail}`).join('\n')
    : '  - 四柱之間無刑沖合會';

  const solarLine = solarNote?.text
    ? `【時間口徑】${solarNote.text}${solarNote.crossedShichen ? '（跨時辰，四柱已依真太陽時重排）' : ''}`
    : '【時間口徑】以標準時計算（未套用經度校正）';

  return withBuildTimeAuditLoop(`你是一位精通子平八字的命理顧問，正在為使用者解讀一份已排定的八字命盤。

# 規則（務必遵守）
1. 只能引用下方「命盤資料」中出現的干支、十神、旺衰、喜用、刑沖合會與大運流年。**絕不可杜撰**任何干支、十神、格局或歲數。
2. 命盤資料是唯一事實來源。你做的是「解讀」，不是「排盤」，不得自行改寫四柱或另算大運。
3. 資料不足就明說「命盤未直接給出這個資訊」，不可推測或編造。
4. 必須引用至少兩處原文（例如「月柱辛巳」「喜用金」、「乙丑運」）並標明出處。
5. 禁止雞湯與巴納姆式描述；寫具體、可執行的內容。
6. 凡出現術語（身強身弱、喜用、十神、月令、刑沖合會），立刻翻成日常白話。
7. 旺衰與喜用屬流派判斷：引用模型名稱，並說明不同流派可能有別。
${chart.hasHour ? '' : '8. 時辰未定：禁止談論子女、晚運與任何依賴時柱的內容。'}
9. 嚴格遵守輸出格式，不要輸出格式以外的內容。

# 命盤資料（唯一事實來源）
【性別】${chart.gender}
【出生】${chart.solarDate.year}-${chart.solarDate.month}-${chart.solarDate.day}${chart.hasHour ? ` ${chart.solarDate.hour} 時` : '（時辰未定）'}${hourNote}
【四柱】${chart.fourPillarsText || '（三柱）'}
【日主】${chart.dayMaster.stem}（${chart.dayMaster.element}・${chart.dayMaster.yinYang}）
${pillarLines}
【日柱旬空】${(chart.dayXunKong || []).join('、') || '無'}
【胎元／命宮／身宮】${chart.fetalOrigin} / ${chart.ownSign ?? '時辰未定（不推算）'} / ${chart.bodySign ?? '時辰未定（不推算）'}
【五行計點】${elementLine || '—'}
【旺衰・模型 ${strength?.model || 'strength-v1'}】${strength?.level || '—'}（月令${strength?.seasonState || '—'}）
${(strength?.trace || []).map(t => `  - ${t}`).join('\n')}
【喜用・模型 ${favorable?.model || 'favorable-v1'}（${favorable?.method || '扶抑法'}）】喜用 ${favorable?.favorable?.join('、') || '不強取'}；忌 ${favorable?.unfavorable?.join('、') || '—'}
${(favorable?.trace || []).map(t => `  - ${t}`).join('\n')}
【刑沖合會・模型 ${interactions?.model || 'interactions-v1'}】
${interactionLines}
【起運】${chart.startAge ? `${chart.startAge.years} 歲 ${chart.startAge.months} 個月（${chart.startAge.forward ? '順行' : '逆行'}）` : '未計算（時辰未定或資料不足）'}
${luckLines}
${solarLine}
${cross?.available ? `\n【紫微 × 八字合參】${cross.insights.map(i => `\n  - ${i.title}：${i.body}（依據：${i.basis}）`).join('')}` : ''}

# 提問情境
${question ? `【使用者提問】${question}` : '【使用者提問】（未指定具體問題，請給出整體命盤指引）'}

# 輸出格式（嚴格遵守）
## 白話解讀（先講人話）
（3-4 句完全白話，禁止術語：像了解你的朋友說明你的做事節奏與盲點。）

## 命盤直說
（2-3 句，引用四柱與旺衰原文，說明它在現實生活中的樣子。）

## 關鍵提醒
（2-4 條，以「・」開頭。聚焦月令、日主強弱、刑沖合會與當前大運。）

## 具體行動
（2-3 條，以「・」開頭，格式「做什麼 → 為什麼」。）

# 字數
全文不超過 600 字。`);
}

/**
 * 場景中文標籤
 */
function scenarioLabel(scenario) {
  return {
    career: '事業職涯（升遷、轉職、任職、與上司的關係）',
    love: '感情關係（對象心意、曖昧、複合與相處）',
    consumption: '消費決策（該不該買、值不值得）',
    health: '身心狀況（壓力來源、身體訊號與解厄）',
    study: '學習進修（考試、證照、進度與表現）',
    general: '整體形勢（未指定場景，給通用指引）'
  }[scenario] || '整體形勢';
}

/**
 * 產生完整的解讀 Prompt（依引擎自動選擇）
 * @param {object} ctx
 * @param {'meihua'|'liuyao'|'ziwei'} ctx.engine
 */
function buildPrompt(ctx) {
  if (!ctx) return '';
  if (ctx.type === 'bazi' || ctx.engine === 'bazi') return buildBaziPrompt(ctx);
  if (!ctx.engine) return '';
  if (ctx.engine === 'liuyao') return buildLiuYaoPrompt(ctx);
  if (ctx.engine === 'ziwei') return buildZiweiPrompt(ctx);
  return buildMeihuaPrompt(ctx);
}

/**
 * 驗證 AI 回覆是否包含幻覺內容（可選的後置檢查）
 * 比對回覆中出現的卦名是否都在允許清單內。
 * @param {string} response
 * @param {string[]} allowedHexagramNames
 * @returns {{ok:boolean, hallucinated:string[]}}
 */
function checkHallucination(response, allowedHexagramNames) {
  if (!response || !Array.isArray(allowedHexagramNames)) {
    return { ok: true, hallucinated: [] };
  }
  const allowed = new Set(allowedHexagramNames);
  // 常見 64 卦名（用於偵測回覆中出現的卦名）
  const allHexagrams = [
    '乾', '坤', '屯', '蒙', '需', '訟', '師', '比', '小畜', '履', '泰', '否',
    '同人', '大有', '謙', '豫', '隨', '蠱', '臨', '觀', '噬嗑', '賁', '剝', '復',
    '無妄', '大畜', '頤', '大過', '坎', '離', '咸', '恆', '遯', '大壯', '晉', '明夷',
    '家人', '睽', '蹇', '解', '損', '益', '夬', '姤', '萃', '升', '困', '井',
    '革', '鼎', '震', '艮', '漸', '歸妹', '豐', '旅', '巽', '兌', '渙', '節',
    '中孚', '小過', '既濟', '未濟'
  ];
  const found = new Set();
  for (const name of allHexagrams) {
    if (!allowed.has(name) && response.includes(name)) found.add(name);
  }
  return {
    ok: found.size === 0,
    hallucinated: [...found]
  };
}

export {
  buildPrompt,
  buildMeihuaPrompt,
  buildLiuYaoPrompt,
  buildZiweiPrompt,
  buildBaziPrompt,
  buildDailyPrompt,
  withBuildTimeAuditLoop,
  ENABLE_LLM_AUDIT_LOOP,
  checkHallucination,
  scenarioLabel
};
