/**
 * 紫微斗數命盤 — 三方四正 SVG 連線模組 v2.0
 *
 * 三方四正紫微斗數標準定義（以地支數學索引為準，**不可硬寫宮位名稱**）：
 *   地支索引：子0 丑1 寅2 卯3 辰4 巳5 午6 未7 申8 酉9 戌10 亥11
 *   - 對宮（opposite）  = (idx + 6) % 12
 *   - 三合宮（trine）   = (idx + 4) % 12 與 (idx + 8) % 12
 *
 * 實作方式：
 * 1. 以 DOM 量測各宮位卡片中心點（getBoundingClientRect）
 * 2. 產生 SVG overlay，absolute 定位覆蓋整個 palace-grid
 * 3. 以 requestAnimationFrame 延後繪製，確保版面已就緒
 * 4. 支援視窗 resize 重繪（避免尺寸錯位）
 * 5. 支援點擊任一宮位後重繪該宮之三方四正連線並高亮四宮（預設命宮）
 */

/** 標準 12 地支陣列（供索引反查） */
const INDEX_TO_DI = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];

/** 地支索引表（相容繁體「醜」與標準「丑」） */
const DI_ZHI_INDEX = {
  '子': 0, '丑': 1, '醜': 1, '寅': 2, '卯': 3, '辰': 4, '巳': 5,
  '午': 6, '未': 7, '申': 8, '酉': 9, '戌': 10, '亥': 11
};

/** 比對地支是否等價（相容 '丑' 與 '醜'） */
function isSameDi(a, b) {
  if (a === b) return true;
  return (a === '丑' || a === '醜') && (b === '丑' || b === '醜');
}

/** 在命盤 grid 中查找宮位卡片（相容 '丑' 與 '醜'） */
function findCardByDi(grid, di) {
  if (!di) return null;
  let el = grid.querySelector(`.palace-card[data-di="${di}"]`);
  if (!el && (di === '丑' || di === '醜')) {
    el = grid.querySelector(`.palace-card[data-di="${di === '丑' ? '醜' : '丑'}"]`);
  }
  return el;
}

/**
 * 以「命宮（子位起算之基準）」為例的三方宮位地支
 * 說明：命宮地支依排盤而異，故此處僅為相對說明用的示意常數。
 * 實際計算一律使用 getSanFangIndices() 的地支數學索引。
 */
const SAN_FANG = ['三方四正'];
/** 四正（對宮）示意常數，實際計算使用地支索引 */
const SI_ZHENG = ['四正對宮'];

let resizeHandler = null;
let currentOverlay = null;
/** 目前選取作為三方四正中心的宮位地支（預設命宮） */
let currentAnchorDi = null;
/** 最近一次繪製的上下文，供點擊重繪使用 */
let lastContext = null;

/**
 * 依地支索引計算三方四正的四個地支
 * @param {number} idx 地支索引（0-11）
 * @returns {{opposite:number, trineA:number, trineB:number}}
 */
export function getSanFangIndices(idx) {
  const safe = ((idx % 12) + 12) % 12;
  return {
    opposite: (safe + 6) % 12,
    trineA: (safe + 4) % 12,
    trineB: (safe + 8) % 12
  };
}

/**
 * 依地支字串計算三方四正的四個地支
 * @param {string} di 地支（如「子」）
 * @returns {string[]}
 */
export function getSanFangBranches(di) {
  const idx = DI_ZHI_INDEX[di];
  if (idx === undefined) return [];
  const { opposite, trineA, trineB } = getSanFangIndices(idx);
  return [INDEX_TO_DI[opposite], INDEX_TO_DI[trineA], INDEX_TO_DI[trineB]];
}

/**
 * 繪製三方四正連線
 * @param {HTMLElement} area 命盤結果容器
 * @param {object} result 排盤結果
 * @param {Array} readings 十二宮資料
 * @param {string} [anchorDi] 中心宮位地支（預設命宮）
 */
export function drawSanFangOverlay(area, result, readings, anchorDi = null) {
  if (!area) return;

  currentOverlay?.remove();
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler);
    resizeHandler = null;
  }

  const grid = area.querySelector('#palace-grid');
  if (!grid) return;

  // 決定中心宮位：優先使用傳入值，否則沿用上次選擇，最後預設命宮
  const mingPalace = readings.find(r => r.palace === '命');
  const resolvedAnchorDi = anchorDi || currentAnchorDi || mingPalace?.di;
  if (!resolvedAnchorDi) return;

  currentAnchorDi = resolvedAnchorDi;
  lastContext = { area, result, readings };

  const gridRect = grid.getBoundingClientRect();
  if (!gridRect.width || !gridRect.height) return;

  /**
   * 以宮位地支（di）取得宮位卡片中心點
   * 注意：DOM 上的 data-di 存的是「地支」，不是宮位名稱
   */
  const centerOfDi = (di) => {
    const el = findCardByDi(grid, di);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width) return null;
    return {
      x: rect.left - gridRect.left + rect.width / 2,
      y: rect.top - gridRect.top + rect.height / 2
    };
  };

  // 依地支數學索引找出三方四正的四宮
  const anchorIdx = DI_ZHI_INDEX[resolvedAnchorDi];
  if (anchorIdx === undefined) return;
  const { opposite, trineA, trineB } = getSanFangIndices(anchorIdx);
  const targetBranches = [
    { di: INDEX_TO_DI[opposite], type: 'opposite' },
    { di: INDEX_TO_DI[trineA], type: 'trine' },
    { di: INDEX_TO_DI[trineB], type: 'trine' }
  ];

  const anchorPos = centerOfDi(resolvedAnchorDi);
  if (!anchorPos) return;

  // 高亮三方四正四宮（中心宮 + 三方四正）
  grid.querySelectorAll('.palace-card').forEach(card => {
    card.classList.remove('palace-sf-highlight', 'palace-sf-origin');
  });
  const originCard = findCardByDi(grid, resolvedAnchorDi);
  if (originCard) originCard.classList.add('palace-sf-origin');
  targetBranches.forEach(({ di }) => {
    const card = findCardByDi(grid, di);
    if (card) card.classList.add('palace-sf-highlight');
  });

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'chart-svg-overlay');
  svg.setAttribute('viewBox', `0 0 ${gridRect.width} ${gridRect.height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const addPath = (di, className) => {
    const pos = centerOfDi(di);
    if (!pos) return;
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', `M ${anchorPos.x} ${anchorPos.y} L ${pos.x} ${pos.y}`);
    path.setAttribute('class', className);
    path.setAttribute('data-target', di);
    svg.appendChild(path);
  };

  targetBranches.forEach(({ di, type }) => {
    addPath(di, type === 'opposite' ? 'si-zheng' : 'san-fang');
  });

  const circle = document.createElementNS(svgNS, 'circle');
  circle.setAttribute('cx', String(anchorPos.x));
  circle.setAttribute('cy', String(anchorPos.y));
  circle.setAttribute('r', '26');
  svg.appendChild(circle);

  grid.style.position = grid.style.position || 'relative';
  grid.appendChild(svg);
  currentOverlay = svg;

  // 連線繪製動效（Web Animations API；不支援時靜默降級為直接顯示）
  requestAnimationFrame(() => {
    svg.querySelectorAll('path').forEach((p, i) => {
      const length = 1000;
      try {
        if (typeof p.animate !== 'function') return;
        p.style.strokeDasharray = length;
        p.style.strokeDashoffset = length;
        const anim = p.animate(
          [{ strokeDashoffset: length }, { strokeDashoffset: 0 }],
          { duration: 620, delay: i * 90, fill: 'forwards', easing: 'ease-out' }
        );
        anim.onfinish = () => { p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; };
      } catch (err) {
        // 動畫不可用時直接顯示完整連線，不影響功能
        console.warn('[chart-overlay] 連線動畫不可用，已降級為直接顯示：', err);
        p.style.strokeDasharray = '';
        p.style.strokeDashoffset = '';
      }
    });
  });

  // resize 重繪（節流）
  let rafId = null;
  resizeHandler = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      drawSanFangOverlay(area, result, readings, currentAnchorDi);
    });
  };
  window.addEventListener('resize', resizeHandler);
}

/**
 * 綁定宮位點擊事件：點擊任一宮位時重繪該宮之三方四正
 * @param {HTMLElement} grid palace-grid 容器
 * @param {Array} readings 十二宮資料
 */
export function bindPalaceClickForSanFang(grid, readings) {
  if (!grid) return;
  grid.addEventListener('click', (e) => {
    const card = e.target.closest('.palace-card[data-di]');
    if (!card) return;
    const di = card.getAttribute('data-di');
    if (!di) return;

    if (!lastContext) return;
    const { area, result } = lastContext;

    // 與目前中心宮相同時不做重複重繪
    if (di === currentAnchorDi) return;

    currentAnchorDi = di;
    drawSanFangOverlay(area, result, readings, di);

    // 更新提示文字
    const palace = readings.find(r => r.di === di);
    const hint = document.getElementById('chart-sf-hint');
    if (hint && palace) {
      const relation = getSanFangRelation(readings, di);
      const related = [relation?.opposite, relation?.trineA, relation?.trineB]
        .filter(Boolean)
        .map(r => r.palace)
        .join('、');
      hint.textContent = `已選 ${palace.palace}宮（${di}）為中心　·　三方四正：${related || '—'}　·　金框為中心、金暈為關聯宮位`;
      hint.classList.add('is-active');
    }
  }, true);
}

/**
 * 清除三方四正連線
 */
export function clearSanFangOverlay() {
  currentOverlay?.remove();
  currentOverlay = null;
  lastContext = null;
  currentAnchorDi = null;
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler);
    resizeHandler = null;
  }
}

/**
 * 取得三方四正的宮位關係（供文字輸出）
 * @param {Array} readings
 * @param {string} [anchorDi] 中心宮位地支（預設命宮）
 */
export function getSanFangRelation(readings, anchorDi = null) {
  if (!Array.isArray(readings) || readings.length === 0) return null;

  const targetDi = anchorDi || currentAnchorDi || readings.find(r => r.palace === '命')?.di;
  if (!targetDi) return null;

  const idx = DI_ZHI_INDEX[targetDi];
  if (idx === undefined) return null;

  const { opposite, trineA, trineB } = getSanFangIndices(idx);
  const findByDi = (di) => readings.find(r => isSameDi(r.di, di)) || null;
  const anchor = findByDi(targetDi);

  return {
    anchor: anchor,
    anchorDi: targetDi,
    opposite: findByDi(INDEX_TO_DI[opposite]),
    trineA: findByDi(INDEX_TO_DI[trineA]),
    trineB: findByDi(INDEX_TO_DI[trineB]),
    branches: [INDEX_TO_DI[opposite], INDEX_TO_DI[trineA], INDEX_TO_DI[trineB]]
  };
}

export { SAN_FANG, SI_ZHENG, DI_ZHI_INDEX };
