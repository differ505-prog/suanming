/**
 * IG 限動專用 9:16 圖卡共用產生器（1080 × 1920）
 *
 * 設計規範：
 *  - 原生 9:16 解析度（1080 × 1920，scale: 1），對齊 Instagram 限動規格且避免手機高倍畫布爆記憶體。
 *  - 安全區留白（Safe Zones）：上留 250px 避開 IG 頭像／名稱列、下留 300px 預留回覆框／連結貼紙空間，
 *    朱砂方印「玄機」亦置於安全區內（top: 250px），轉發不遮字。
 *  - 共用產生、Loading 鎖與錯誤降級，消除梅花／六爻／今日能量卡三處重複程式碼。
 */

import { showShareCardModal, toast } from './ui.js';

export const STORY_CARD_WIDTH = 1080;
export const STORY_CARD_HEIGHT = 1920;

/**
 * 取得分享圖卡底部顯示的主機名稱（避免寫死測試網址）
 * @returns {string}
 */
export function getStoryDisplayHost() {
  try {
    if (typeof window !== 'undefined' && window.location?.host && !/localhost|127\.0\.0\.1/i.test(window.location.host)) {
      return window.location.host;
    }
  } catch {
    /* 忽略環境差異 */
  }
  return '玄機決策所';
}

/**
 * 跳脫 HTML（防 XSS）
 * @param {any} str
 * @returns {string}
 */
export function escapeCardHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 建立 IG 限動 9:16 圖卡臨時 DOM 元素
 * @param {object} options
 * @param {string} [options.eyebrow] 頂部類別眉標（如「梅花快占」）
 * @param {string} options.bodyHtml 中央主視覺與內文 HTML
 * @param {string} options.footerLabel 底部品牌副標（如「玄機決策所 · 文王六爻卦」）
 * @param {string} [options.host] 底部顯示網域
 * @returns {HTMLDivElement}
 */
/**
 * v5.4｜十四主星五行微光邊框樣式表
 *
 * 設計原則（依 docs/DESIGN_SYSTEM.md）：
 *  - 克制、低飽和，與東方黑金基底共存，不可喧賓奪主
 *  - 五行（木／火／土／金／水）各一組微光邊框色
 *  - 未認領主星時退回標準品牌金 `#c9a84c`
 */
export const STAR_GLOW_STYLES = {
  木: {
    name: '青木微光',
    border: 'rgba(90, 140, 106, 0.42)',
    outline: 'rgba(90, 140, 106, 0.26)',
    corner: 'rgba(120, 172, 136, 0.50)',
    accent: '#5a8c6a'
  },
  火: {
    name: '朱火微光',
    border: 'rgba(178, 92, 74, 0.42)',
    outline: 'rgba(178, 92, 74, 0.26)',
    corner: 'rgba(206, 116, 96, 0.50)',
    accent: '#b25c4a'
  },
  土: {
    name: '厚土微光',
    border: 'rgba(201, 168, 76, 0.42)',
    outline: 'rgba(201, 168, 76, 0.26)',
    corner: 'rgba(214, 182, 104, 0.52)',
    accent: '#c9a84c'
  },
  金: {
    name: '素金微光',
    border: 'rgba(176, 176, 186, 0.38)',
    outline: 'rgba(176, 176, 186, 0.24)',
    corner: 'rgba(198, 198, 208, 0.48)',
    accent: '#b0b0ba'
  },
  水: {
    name: '玄水微光',
    border: 'rgba(112, 132, 168, 0.42)',
    outline: 'rgba(112, 132, 168, 0.26)',
    corner: 'rgba(136, 158, 196, 0.50)',
    accent: '#7084a8'
  }
};

/** 未認領主星時的品牌金預設樣式 */
export const DEFAULT_GLOW_STYLE = {
  name: '品牌鎏金',
  border: 'rgba(201, 168, 76, 0.28)',
  outline: 'rgba(201, 168, 76, 0.28)',
  corner: 'rgba(201, 168, 76, 0.50)',
  accent: '#c9a84c'
};

/** 十四主星 → 五行 */
export const STAR_FIVE_ELEMENTS = {
  紫微: '土', 天機: '木', 太陽: '火', 武曲: '金', 天同: '水', 廉貞: '火', 天府: '土',
  太陰: '水', 貪狼: '木', 巨門: '水', 天相: '水', 天梁: '土', 七殺: '金', 破軍: '水'
};

/**
 * v5.4｜依主星取得微光邊框樣式
 * @param {string|null|undefined} mingStar 十四主星名（如「武曲」）
 * @returns {{ name: string, border: string, outline: string, corner: string, accent: string, element: string }}
 */
export function getStarGlowStyle(mingStar) {
  const element = (mingStar && STAR_FIVE_ELEMENTS[mingStar]) || null;
  const style = element ? STAR_GLOW_STYLES[element] : null;
  return {
    ...(style || DEFAULT_GLOW_STYLE),
    element: element || '品牌'
  };
}

/**
 * v5.4｜繪製極簡東方金線回紋角飾（SVG，純路徑，零依賴）
 *
 * 四角各一組「回紋」折線：外框 L 形 + 內側回勾，克制不搶主視覺。
 * @param {string} color 角飾顏色
 * @returns {string} SVG 字串
 */
function renderCornerOrnaments(color) {
  const size = 118;
  const stroke = 2.4;
  const inset = 54;

  // 單一角飾路徑（左上角為基準，右上/左下/右下以 transform 鏡像）
  const path = [
    `M0 ${size} L0 ${stroke * 4} L${stroke * 4} 0 L${size} 0`,
    `M${stroke * 9} ${size * 0.62} L${stroke * 9} ${stroke * 9} L${size * 0.62} ${stroke * 9}`
  ].join(' ');

  const corner = () => `
    <g fill="none" stroke="${color}" stroke-width="${stroke}"
       stroke-linecap="square" stroke-linejoin="miter">
      <path d="${path}" />
    </g>
  `;

  return `
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"
         style="position:absolute;left:${inset}px;top:${inset}px;overflow:visible;" aria-hidden="true">
      ${corner()}
    </svg>
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"
         style="position:absolute;right:${inset}px;top:${inset}px;overflow:visible;transform:scaleX(-1);" aria-hidden="true">
      ${corner()}
    </svg>
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"
         style="position:absolute;left:${inset}px;bottom:${inset}px;overflow:visible;transform:scaleY(-1);" aria-hidden="true">
      ${corner()}
    </svg>
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"
         style="position:absolute;right:${inset}px;bottom:${inset}px;overflow:visible;transform:scale(-1,-1);" aria-hidden="true">
      ${corner()}
    </svg>
  `;
}

export function buildStoryCardElement({ eyebrow = '', bodyHtml = '', footerLabel = '玄機決策所', host = getStoryDisplayHost(), mingStar = null } = {}) {
  // v5.4：依主星五行決定微光邊框樣式（未認領主星 → 品牌金）
  const glow = getStarGlowStyle(mingStar);

  const card = document.createElement('div');
  card.className = 'story-card-canvas';
  card.style.cssText = `
    width: ${STORY_CARD_WIDTH}px; height: ${STORY_CARD_HEIGHT}px;
    background: #0a0908;
    border: 2px solid ${glow.border};
    outline: 2px solid ${glow.outline};
    outline-offset: -36px;
    display: flex; flex-direction: column;
    align-items: center; justify-content: space-between;
    padding: 250px 88px 300px;
    font-family: 'LXGW WenKai TC', 'Noto Serif TC', 'Songti SC', serif;
    position: fixed; left: 0; top: 0;
    z-index: -1;
    box-sizing: border-box;
    pointer-events: none;
  `;

  card.dataset.mingStar = mingStar || '';
  card.dataset.glowElement = glow.element;

  card.innerHTML = `
    ${renderCornerOrnaments(glow.corner)}
    <div style="position:absolute;top:248px;right:78px;width:58px;height:58px;border:2.5px solid #b83b3b;color:#b83b3b;display:flex;align-items:center;justify-content:center;font-size:22px;font-family:'Noto Serif TC',serif;border-radius:4px;letter-spacing:2px;">玄機</div>
    <div style="width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;flex:1;min-height:0;text-align:center;">
      ${eyebrow ? `<div style="font-size:32px;color:#c9a84c99;letter-spacing:8px;margin-bottom:34px">${escapeCardHtml(eyebrow)}</div>` : ''}
      ${bodyHtml}
    </div>
    <div style="display:flex;flex-direction:column;align-items:center;padding-top:28px;">
      <div style="font-size:28px;color:#c9a84c85;letter-spacing:6px">${escapeCardHtml(footerLabel)}</div>
      ${host && host !== footerLabel ? `<div style="font-size:22px;color:#736d64;margin-top:10px;letter-spacing:2px">${escapeCardHtml(host)}</div>` : ''}
    </div>
  `;

  return card;
}

/**
 * 統一執行 Loading 鎖、9:16 PNG 輸出、預覽視窗與還原按鈕狀態
 * @param {object} options
 * @param {HTMLElement|null} [options.shareBtn] 觸發按鈕（用於防連點鎖與保留原 SVG 圖示）
 * @param {string} [options.loadingText='圖卡繪製中…']
 * @param {string} options.eyebrow
 * @param {string} options.bodyHtml
 * @param {string} options.footerLabel
 * @param {string} options.filename
 * @param {string} [options.mingStar] 十四主星名（決定五行微光邊框與角飾配色）
 * @param {Function} [options.onSuccess] 成功後回呼
 * @returns {Promise<boolean>}
 */
export async function renderAndShowStoryCard({
  shareBtn = null,
  loadingText = '圖卡繪製中…',
  eyebrow = '',
  bodyHtml = '',
  footerLabel = '玄機決策所',
  filename = `suanming-story-${Date.now()}.png`,
  mingStar = null,
  onSuccess = null
} = {}) {
  const prevHtml = shareBtn ? shareBtn.innerHTML : '';
  if (shareBtn) {
    shareBtn.disabled = true;
    shareBtn.setAttribute('aria-busy', 'true');
    shareBtn.textContent = loadingText;
  }

  const card = buildStoryCardElement({ eyebrow, bodyHtml, footerLabel, mingStar });
  document.body.appendChild(card);

  try {
    const { domToPng } = await import('modern-screenshot');
    const dataUrl = await domToPng(card, {
      backgroundColor: '#0a0908',
      scale: 1,
      width: STORY_CARD_WIDTH,
      height: STORY_CARD_HEIGHT
    });

    showShareCardModal(dataUrl, filename);
    if (typeof onSuccess === 'function') onSuccess(dataUrl);
    toast('9:16 限動圖卡已生成，可存相簿或轉發 IG', 'success');
    return true;
  } catch (err) {
    console.error('圖卡生成失敗:', err);
    toast('圖卡生成失敗，請稍後再試或改用截圖功能', 'error');
    return false;
  } finally {
    card.remove();
    if (shareBtn) {
      shareBtn.disabled = false;
      shareBtn.setAttribute('aria-busy', 'false');
      if (prevHtml) shareBtn.innerHTML = prevHtml;
    }
  }
}
