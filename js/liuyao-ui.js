/**
 * 周易六爻 UI 模組 v1.0
 *
 * 負責：銅錢互動起卦、進度指示、六爻列表、排盤結果渲染
 */

import { castLiuYao, castCoin, rollCoins } from './liuyao.js';
import { buildLiuYaoPrompt } from './prompt.js';
import { toast } from './ui.js';
import * as Sound from './sound.js';
import { animateCoinToss, animateYaoSequence, animateResultCard } from './animations.js';

// ===== 狀態 =====
const state = {
  lines: [],        // 6 爻（索引 0 = 初爻），true = 陽
  coinRecords: [],  // 每爻三枚銅錢紀錄
  tossing: false,
  autoRunning: false  // 一鍵連搖六次進行中
};

const POSITION_NAMES = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];

/**
 * 初始化六爻面板
 */
export function initLiuYaoMode() {
  const tossBtn = document.getElementById('ly-toss-btn');
  const resetBtn = document.getElementById('ly-reset-btn');
  const useNowBtn = document.getElementById('ly-use-now');
  const autoBtn = document.getElementById('ly-auto-btn');

  if (tossBtn) tossBtn.addEventListener('click', handleToss);
  if (resetBtn) resetBtn.addEventListener('click', handleReset);
  // 關鍵修復：按鈕點擊時必須「強制覆寫」為最新時間，否則按鈕形同死點
  if (useNowBtn) {
    useNowBtn.addEventListener('click', () => {
      fillCurrentTime(true);
      toast('已帶入現在時間', 'info');
    });
  }
  if (autoBtn) autoBtn.addEventListener('click', handleAutoToss);

  // 預填現在時間
  fillCurrentTime();

  // 鍵盤：Toss = Space（僅在六爻面板且非輸入框時）
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return;
    const panel = document.querySelector('[data-panel="liuyao"]');
    if (!panel || panel.classList.contains('hidden')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      handleToss();
    }
  });

  renderProgress();
  renderLines();
}

/**
 * 填入目前時間
 * @param {boolean} [force=false] true=強制覆寫既有值；false=僅在欄位為空時填入
 */
function fillCurrentTime(force = false) {
  const now = new Date();
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el && (force || !el.value)) el.value = val;
  };
  set('ly-year', now.getFullYear());
  set('ly-month', now.getMonth() + 1);
  set('ly-day', now.getDate());
  set('ly-hour', now.getHours());
}

/**
 * 讀取起卦時間
 */
function getCastTime() {
  const year = parseInt(document.getElementById('ly-year')?.value);
  const month = parseInt(document.getElementById('ly-month')?.value);
  const day = parseInt(document.getElementById('ly-day')?.value);
  const hour = parseInt(document.getElementById('ly-hour')?.value) || 0;

  if (!year || !month || !day) {
    toast('請先填寫起卦日期', 'error');
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23) {
    toast('日期或時間格式不正確', 'error');
    return null;
  }
  return { year, month, day, hour };
}

/**
 * 搖一爻
 * @param {number} [delay=620] 產出結果前的動畫延遲（毫秒）
 */
function handleToss(delay = 620) {
  if (state.tossing) return;
  if (state.lines.length >= 6) {
    toast('六爻已滿，請按「重新起卦」', 'info');
    return;
  }

  const tossBtn = document.getElementById('ly-toss-btn');
  if (tossBtn) tossBtn.disabled = true;
  state.tossing = true;

  // 動畫：銅錢翻轉
  const coinEls = document.querySelectorAll('#ly-coins .ly-coin');
  coinEls.forEach(c => animateCoinToss(c));
  Sound.play('coin');

  // 延遲後產出結果，讓動畫有時間播放
  setTimeout(() => {
    try {
      const coins = rollCoins();
      const cast = castCoin(coins);

      state.lines.push(cast.yang);
      state.coinRecords.push({ coins, sum: cast.sum, value: cast.value });

      const pos = state.lines.length; // 1-6
      Sound.play('yao', pos - 1);

      renderProgress();
      renderLines();

      if (state.lines.length === 6) {
        Sound.play('complete');
        renderResult();
        toast('六爻已成，卦象已排出', 'success');
      }
    } catch (e) {
      console.error('搖卦失敗:', e);
      toast('搖卦失敗，請再試一次', 'error');
    } finally {
      state.tossing = false;
      if (tossBtn) {
        tossBtn.disabled = false;
        tossBtn.textContent = state.lines.length >= 6 ? '已完成六爻' : '搖一爻';
      }
    }
  }, delay);
}

/**
 * 一鍵連搖六次
 * 以 180ms 間隔依序執動畫成卦，完成後自動捲動至結果區
 */
async function handleAutoToss() {
  if (state.tossing || state.autoRunning) return;

  if (state.lines.length >= 6) {
    toast('六爻已成，請按「重新起卦」後再連搖', 'info');
    return;
  }

  // 若已有部分爻，先清空以確保六爻連貫
  if (state.lines.length > 0) {
    state.lines = [];
    state.coinRecords = [];
    renderProgress();
    renderLines();
  }

  state.autoRunning = true;
  setAutoBtnState(true);

  const INTERVAL = 180;

  try {
    for (let i = 0; i < 6; i++) {
      if (!state.autoRunning) break;

      // 等待上一爻完成（handleToss 會在動畫結束後釋放 tossing 旗標）
      await waitForTossIdle();
      if (!state.autoRunning) break;

      handleToss(0);
      await sleep(INTERVAL);
    }

    // 等待最後一爻完成並排盤
    await waitForTossIdle();
    await sleep(120);

    const resultArea = document.getElementById('ly-result-area');
    if (resultArea) {
      resultArea.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (state.lines.length === 6) {
      toast('六爻已自動成卦，卦象已排出', 'success');
    }
  } catch (e) {
    console.error('一鍵連搖失敗:', e);
    toast('連搖中斷，請手動補完剩餘爻位', 'error');
  } finally {
    state.autoRunning = false;
    setAutoBtnState(false);
  }
}

/**
 * 等待 sleep 毫秒
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 等待搖卦動畫完成（state.tossing 釋放）
 * @returns {Promise<void>}
 */
function waitForTossIdle() {
  return new Promise(resolve => {
    const check = () => {
      if (!state.tossing) {
        resolve();
        return;
      }
      setTimeout(check, 30);
    };
    check();
  });
}

/**
 * 更新「一鍵連搖六次」按鈕狀態
 * @param {boolean} running
 */
function setAutoBtnState(running) {
  const autoBtn = document.getElementById('ly-auto-btn');
  if (!autoBtn) return;
  autoBtn.disabled = running;
  autoBtn.textContent = running ? '連搖中…' : '一鍵連搖六次';
  autoBtn.setAttribute('aria-busy', running ? 'true' : 'false');
}

/**
 * 重新起卦
 */
function handleReset() {
  state.lines = [];
  state.coinRecords = [];
  state.autoRunning = false;
  setAutoBtnState(false);
  renderProgress();
  renderLines();

  const resultArea = document.getElementById('ly-result-area');
  if (resultArea) {
    resultArea.innerHTML = '<div class="placeholder">搖滿六爻後，納甲、六親、世應、旬空與用神會顯示在此</div>';
  }

  const tossBtn = document.getElementById('ly-toss-btn');
  if (tossBtn) tossBtn.textContent = '搖一爻';

  toast('已重置，請重新起卦', 'info');
}

/**
 * 渲染進度指示
 */
function renderProgress() {
  const dots = document.querySelectorAll('#ly-progress-dots .ly-dot');
  const label = document.getElementById('ly-progress-label');

  dots.forEach((dot, i) => {
    const pos = i + 1;
    dot.classList.toggle('done', state.lines.length >= pos);
    dot.classList.toggle('current', state.lines.length + 1 === pos);
  });

  if (label) {
    if (state.lines.length === 0) {
      label.textContent = '尚未起卦 · 請搖第一爻（初爻）';
    } else if (state.lines.length < 6) {
      label.textContent = `已搖 ${state.lines.length} 爻 · 接下來是${POSITION_NAMES[state.lines.length]}`;
    } else {
      label.textContent = '六爻已成 · 卦象已定';
    }
  }
}

/**
 * 渲染已搖出的爻（由下而上）
 */
function renderLines() {
  const container = document.getElementById('ly-lines');
  if (!container) return;

  if (state.lines.length === 0) {
    container.innerHTML = '<div class="ly-empty">六爻搖滿後，卦象會在此逐爻顯示</div>';
    return;
  }

  // 由上爻往下顯示（對齊傳統排盤閱讀方向）
  const items = [];
  for (let i = state.lines.length - 1; i >= 0; i--) {
    const rec = state.coinRecords[i];
    const yang = state.lines[i];
    const value = rec?.value ?? (yang ? 7 : 6);
    const isMoving = value === 9 || value === 6;
    const coinDesc = value === 9 ? '老陽 ●' : value === 6 ? '老陰 ○' : value === 7 ? '少陽' : '少陰';

    items.push(`
      <div class="ly-line ${isMoving ? 'moving' : ''}">
        <span class="ly-line-pos">${POSITION_NAMES[i]}</span>
        <span class="ly-line-yao ${yang ? 'yang' : 'yin'}">${yang ? '▅▅▅' : '▅▅'}</span>
        <span class="ly-line-val">${coinDesc}${isMoving ? ' · 動' : ''}</span>
      </div>
    `);
  }

  container.innerHTML = items.join('');

  const yaoEls = container.querySelectorAll('.ly-line');
  animateYaoSequence(Array.from(yaoEls));
}

/**
 * 渲染排盤結果
 */
function renderResult() {
  const resultArea = document.getElementById('ly-result-area');
  if (!resultArea) return;

  const time = getCastTime();
  if (!time) return;

  const scenario = document.getElementById('ly-scenario')?.value || 'general';
  const question = document.getElementById('ly-question')?.value?.trim() || '';

  let result;
  try {
    result = castLiuYao({
      year: time.year,
      month: time.month,
      day: time.day,
      hour: time.hour,
      scenario,
      lines: state.lines,
      coinsPerLine: state.coinRecords
    });
  } catch (e) {
    console.error('六爻排盤失敗:', e);
    resultArea.innerHTML = '<div class="placeholder">排盤失敗，請確認起卦時間後重試</div>';
    toast('排盤失敗，請確認起卦時間', 'error');
    return;
  }

  if (!result) {
    resultArea.innerHTML = '<div class="placeholder">排盤失敗，請確認起卦時間後重試</div>';
    return;
  }

  const h = result.hexagram;
  const yi = result.yaoList;

  // 六爻列表（由上而下）
  const yaoRows = yi.slice().reverse().map(l => {
    const marks = [];
    if (l.isShi) marks.push('<span class="ly-mark shi">世</span>');
    if (l.isYing) marks.push('<span class="ly-mark ying">應</span>');
    if (l.moving) marks.push('<span class="ly-mark moving">動</span>');
    if (l.kong) marks.push('<span class="ly-mark kong">空</span>');

    return `
      <div class="ly-row ${l.moving ? 'moving' : ''}">
        <span class="ly-row-yao ${l.yang ? 'yang' : 'yin'}">${l.yang ? '▅▅▅' : '▅▅'}</span>
        <span class="ly-row-pos">${l.position}爻</span>
        <span class="ly-row-gz">${l.stem}${l.branch}</span>
        <span class="ly-row-rel">${l.relative}</span>
        <span class="ly-row-beast">${l.beast}</span>
        <span class="ly-row-marks">${marks.join('')}</span>
      </div>
    `;
  }).join('');

  // 變卦資訊
  const changedBlock = result.changedHexagram ? `
    <div class="detail-row highlight">
      <span class="label">變卦</span>
      <span class="value">${result.changedHexagram.name}（${result.changedHexagram.palace}宮${result.changedHexagram.element}·${result.changedHexagram.type}）</span>
    </div>
    <div class="detail-row">
      <span class="label">動爻</span>
      <span class="value">${result.movingLines.join('、')} 爻動</span>
    </div>
  ` : `
    <div class="detail-row">
      <span class="label">動爻</span>
      <span class="value">六爻皆靜 · 局勢未動</span>
    </div>
  `;

  // 白話摘要
  const summaryHTML = result.summary.map(s => `
    <div class="ly-summary-block">
      <div class="ly-summary-title">${s.title}</div>
      <div class="ly-summary-text">${s.text}</div>
    </div>
  `).join('');

  // 用神卡
  const useGodHTML = result.useGod ? `
    <div class="ly-usegod">
      <div class="ly-usegod-label">用神 · ${result.scenarioConfig.relative}</div>
      <div class="ly-usegod-main">${result.useGod.stem}${result.useGod.branch}
        <span class="ly-usegod-strength strength-${result.useGod.strength.level}">${result.useGod.strength.level}</span>
      </div>
      <div class="ly-usegod-meta">${result.useGod.position}爻 · ${result.useGod.element} · ${result.useGod.beast}${result.useGod.states.length ? ' · ' + result.useGod.states.join('、') : ''}</div>
    </div>
  ` : '';

  resultArea.innerHTML = `
    <div class="result-card ly-card">
      <div class="hexagram-symbol">${h.upperTrigram}／${h.lowerTrigram}</div>
      <div class="hexagram-name">${h.name}</div>
      <div class="hexagram-meta">${h.palace}宮${h.element} · ${h.type}卦 · 世${h.shi}應${h.ying}</div>

      ${useGodHTML}

      <div class="ly-summary">
        ${summaryHTML}
      </div>

      <details class="ly-pro-details">
        <summary>展開專業納甲卦盤（六親・六獸・世應・旬空）</summary>
        <div class="ly-pro-details-content">
          <div class="ly-table">
            ${yaoRows}
          </div>

          <div class="hexagram-detail" style="margin-top:16px">
            <div class="detail-row">
              <span class="label">起卦</span>
              <span class="value">${result.yearGanZhi}年 ${result.monthGanZhi}月 ${result.dayGanZhi}日 ${result.hourGanZhi}時</span>
            </div>
            <div class="detail-row">
              <span class="label">旬空</span>
              <span class="value">${result.kong.join('、')}爻</span>
            </div>
            ${changedBlock}
          </div>
        </div>
      </details>

      <div class="ly-lunar">
        <div class="ly-lunar-title">老黃曆 · ${result.lunar.lunarFullText} · ${result.lunar.term}</div>
        <div class="ly-lunar-row"><span class="ly-lunar-key">宜</span><span>${result.lunar.yi.join('、') || '—'}</span></div>
        <div class="ly-lunar-row"><span class="ly-lunar-key">忌</span><span>${result.lunar.ji.join('、') || '—'}</span></div>
      </div>

      <div class="ly-actions-row">
        <button type="button" class="btn-secondary" id="ly-share-btn">產生圖卡</button>
        <button type="button" class="btn-secondary" id="ly-again-btn">重新起卦</button>
      </div>

      <div class="ai-prompt-section">
        <div class="ai-prompt-label">想要更深的解讀？</div>
        <div class="ai-prompt-hint">
          複製這段「六爻排盤事實 + 防幻覺規則」到任何 AI 助手，
          用神、旺衰、旬空全部鎖定，不會亂掰。
        </div>
        <button type="button" class="btn-secondary" id="ly-ai-prompt-btn">📋 複製 AI 解讀 Prompt</button>
        <details class="ai-prompt-preview" id="ly-prompt-preview">
          <summary>預覽 Prompt 內容</summary>
          <div class="ai-prompt-preview-body">
            <div class="ai-prompt-preview-meta">預覽無法直接編輯；按下「複製 AI 解讀 Prompt」可取得完整可貼上版本。</div>
            <textarea class="ai-prompt-preview-text" id="ly-prompt-preview-text" readonly rows="12"></textarea>
          </div>
        </details>
      </div>
    </div>
  `;

  animateResultCard(resultArea.querySelector('.result-card'));

  const againBtn = document.getElementById('ly-again-btn');
  if (againBtn) againBtn.addEventListener('click', handleReset);

  const shareBtn = document.getElementById('ly-share-btn');
  if (shareBtn) shareBtn.addEventListener('click', () => handleLiuYaoShare(result));

  const aiPromptBtn = document.getElementById('ly-ai-prompt-btn');
  if (aiPromptBtn) aiPromptBtn.addEventListener('click', () => handleLiuYaoAiPrompt(result, question));

  // 填入 Prompt 預覽內容（T6）
  fillLiuYaoPromptPreview(result, question);

  // 埋點
  trackLiuYao(result, scenario);
}

/**
 * 填入六爻 Prompt 預覽文字
 * @param {object} result 六爻排盤結果
 * @param {string} question 使用者提問
 */
function fillLiuYaoPromptPreview(result, question) {
  const ta = document.getElementById('ly-prompt-preview-text');
  if (!ta) return;
  try {
    const prompt = buildLiuYaoPrompt({
      result,
      scenario: result.scenario,
      question: question || ''
    });
    ta.value = prompt || '（Prompt 產生失敗，請按複製按鈕重試）';
  } catch (e) {
    console.warn('[liuyao-ui] Prompt 預覽產生失敗：', e);
    ta.value = '（Prompt 產生失敗，請按複製按鈕重試）';
  }
}

/**
 * 六爻 AI 解讀 Prompt 複製
 */
async function handleLiuYaoAiPrompt(result, question) {
  const prompt = buildLiuYaoPrompt({
    result,
    scenario: result.scenario,
    question: question || ''
  });

  if (!prompt) {
    toast('Prompt 產生失敗，請稍後再試', 'error');
    return;
  }

  try {
    await navigator.clipboard.writeText(prompt);
    toast('已複製 AI 解讀 Prompt，貼到 AI 助手即可', 'success');
  } catch (e) {
    console.warn('Clipboard API 複製失敗，改用備援方案：', e);
    showPromptFallback(prompt);
  }
}

/**
 * 備援方案：無法使用剪貼簿時，顯示可選取的 Prompt 文字
 */
function showPromptFallback(prompt) {
  const existing = document.getElementById('ai-prompt-fallback');
  existing?.remove();

  const box = document.createElement('div');
  box.id = 'ai-prompt-fallback';
  box.className = 'ai-prompt-fallback';
  box.innerHTML = `
    <div class="ai-prompt-fallback-label">
      無法自動複製，請手動選取下方文字（Ctrl/⌘ + C）
    </div>
    <textarea class="ai-prompt-fallback-text" readonly rows="10"></textarea>
    <button class="btn-secondary ai-prompt-fallback-close" type="button">收起</button>
  `;
  const ta = box.querySelector('textarea');
  ta.value = prompt;

  document.getElementById('ly-result-area')?.appendChild(box);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, prompt.length);

  box.querySelector('.ai-prompt-fallback-close')?.addEventListener('click', () => box.remove());
  toast('已顯示 Prompt 文字，請手動複製', 'info');
}

/**
 * 六爻圖卡產生
 */
async function handleLiuYaoShare(result) {
  const h = result.hexagram;
  const useGod = result.useGod;

  const card = document.createElement('div');
  card.style.cssText = `
    width: 1080px; height: 1350px;
    background: #0a0908;
    display: flex; flex-direction: column;
    align-items: center; justify-content: center;
    padding: 80px;
    font-family: 'Noto Serif TC', 'Songti SC', serif;
    position: fixed; left: 0; top: 0; z-index: -1;
    box-sizing: border-box; pointer-events: none;
  `;
  card.innerHTML = `
    <div style="font-size:36px;color:#c9a84c80;letter-spacing:8px;margin-bottom:24px">周易六爻</div>
    <div style="font-size:110px;font-weight:bold;color:#c9a84c;margin-bottom:12px">${h.name}</div>
    <div style="font-size:34px;color:#7a756d;margin-bottom:36px">${h.palace}宮${h.element} · ${h.type}卦 · 世${h.shi}應${h.ying}</div>
    <div style="width:600px;height:2px;background:#2a2825;margin-bottom:36px"></div>
    <div style="font-size:40px;color:#f0ede6;line-height:1.9;text-align:center;max-width:900px;margin-bottom:32px">
      ${useGod ? `用神 ${useGod.relative}（${useGod.stem}${useGod.branch}）${useGod.strength.level}` : '六爻皆靜'}
    </div>
    <div style="font-size:30px;color:#4a453f;line-height:1.9;text-align:center;max-width:900px;margin-bottom:48px">
      ${result.summary[result.summary.length - 1]?.text || ''}
    </div>
    <div style="font-size:28px;color:#c9a84c80;letter-spacing:4px">梅花易數 · 紫微斗數</div>
    <div style="font-size:22px;color:#2a2825;margin-top:12px">suanming.vercel.app</div>
  `;
  document.body.appendChild(card);

  try {
    const { domToPng } = await import('modern-screenshot');
    const dataUrl = await domToPng(card, {
      backgroundColor: '#0a0908',
      scale: 2,
      width: 1080,
      height: 1350
    });
    const link = document.createElement('a');
    link.download = `${h.name}六爻_${Date.now()}.png`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast('圖卡已產生，正在下載', 'success');
  } catch (err) {
    console.error('六爻圖卡生成失敗:', err);
    toast('圖卡生成失敗，請稍後再試', 'error');
  } finally {
    card.remove();
  }
}

/**
 * 埋點（與 app.js 的 track 共用 localStorage key）
 */
function trackLiuYao(result, scenario) {
  try {
    const data = JSON.parse(localStorage.getItem('suanming_events') || '[]');
    data.push({
      event: 'divination',
      properties: {
        engine: 'liuyao',
        method: result.method,
        hexagram: result.hexagram.name,
        scenario
      },
      ts: Date.now(),
      date: new Date().toISOString().slice(0, 10)
    });
    if (data.length > 1000) data.splice(0, data.length - 1000);
    localStorage.setItem('suanming_events', JSON.stringify(data));
  } catch {
    // 埋點失敗不影響主流程
  }
}

export { state as liuyaoState };
