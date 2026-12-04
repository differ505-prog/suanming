/**
 * 動效模組 v1.0（基於 Motion / Framer Motion 的輕量 API）
 *
 * 設計原則：
 * 1. 尊重 prefers-reduced-motion（無障礙）
 * 2. 動效只做「狀態轉換」不做「裝飾」，避免干擾閱讀
 * 3. 使用 Motion 的 animate / stagger / spring，符合設計系統節奏
 * 4. 提供 reduced-motion 降級為立即完成
 */

import { stagger } from 'motion';

/**
 * 安全動畫執行器
 *
 * 動效是「裝飾性」的，絕對不能因為動畫函式拋錯（例如目標元素已被移除、
 * 瀏覽器不支援某個 API）而中斷主要功能。所有動畫一律經由此函式呼叫，
 * 失敗時靜默降級，不影響互動流程。
 *
 * @param {Function} fn 動畫呼叫
 * @param {*} [fallback] 失敗時要執行的替代邏輯
 */
function safeAnimate(fn, fallback) {
  try {
    fn();
  } catch (err) {
    console.warn('[animations] 動效執行失敗，已降級：', err);
    if (typeof fallback === 'function') {
      try { fallback(); } catch { /* 忽略 */ }
    }
  }
}

/** 使用者是否偏好減少動態效果 */
function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
}

/**
 * 面板切換動效
 * @param {HTMLElement} element
 */
export function animatePanelEnter(element) {
  if (!element) return;
  if (prefersReducedMotion()) return;
  safeAnimate(() => {
        element,
        { opacity: [0, 1], transform: ['translateY(8px)', 'translateY(0)'] },
        { duration: 0.3, easing: 'ease-out' }
  });
}

/**
 * 結果卡進場動效（依序淡入各區塊）
 * @param {HTMLElement} container
 */
export function animateResultCard(container) {
  if (!container) return;
  if (prefersReducedMotion()) return;
  const sections = container.querySelectorAll('.result-card > *');
  if (!sections.length) return;

  safeAnimate(() => {
        sections,
        { opacity: [0, 1], transform: ['translateY(10px)', 'translateY(0)'] },
        { duration: 0.36, delay: stagger(0.05), easing: 'ease-out' }
  });
}

/**
 * 爻線依序落定動效
 * @param {HTMLElement[]} yaoElements
 */
export function animateYaoSequence(yaoElements) {
  if (!yaoElements?.length) return;
  if (prefersReducedMotion()) return;
  safeAnimate(() => {
        yaoElements,
        { opacity: [0, 1], transform: ['scaleX(0.3)', 'scaleX(1)'] },
        { duration: 0.4, delay: stagger(0.09), easing: [0.22, 1, 0.36, 1] }
  });
}

/**
 * 銅錢搖動動效
 * @param {HTMLElement} coinEl
 */
export function animateCoinToss(coinEl) {
  if (!coinEl) return;
  if (prefersReducedMotion()) return;
  safeAnimate(() => {
        coinEl,
        { transform: ['rotateY(0deg)', 'rotateY(1080deg)'], opacity: [1, 0.85, 1] },
        { duration: 0.75, easing: [0.34, 1.56, 0.64, 1] }
  });
}

/**
 * Toast 進場動效（若使用者已注入 ui.js 的 CSS transition 則此為加強）
 * @param {HTMLElement} toastEl
 */
export function animateToastIn(toastEl) {
  if (!toastEl) return;
  if (prefersReducedMotion()) return;
  safeAnimate(() => {
        toastEl,
        { opacity: [0, 1], transform: ['translateY(-12px)', 'translateY(0)'] },
        { duration: 0.25, easing: 'ease-out' }
  });
}

/**
 * 數字滾動動效（統計數值）
 * @param {HTMLElement} element
 * @param {number} to 目標數值
 * @param {number} duration 毫秒
 */
export function animateNumber(element, to, duration = 700) {
  if (!element) return;
  const final = Number(to) || 0;

  if (prefersReducedMotion()) {
    element.textContent = String(final);
    return;
  }

  const from = 0;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min((now - start) / duration, 1);
    // easeOutExpo
    const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
    element.textContent = String(Math.round(from + (final - from) * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * Modal 進場動效（配合 ui.js 的 CSS transition）
 * @param {HTMLElement} backdrop
 */
export function animateModalIn(backdrop) {
  if (!backdrop) return;
  if (prefersReducedMotion()) return;
  const modal = backdrop.querySelector('.ui-modal');
  if (!modal) return;
  safeAnimate(() => {
        modal,
        { opacity: [0, 1], transform: ['translateY(16px) scale(0.98)', 'translateY(0) scale(1)'] },
        { duration: 0.22, easing: 'ease-out' }
  });
}

/**
 * 三方四正連線 SVG 描繪動效
 * @param {SVGPathElement} pathEl
 */
export function animateSanFangLine(pathEl) {
  if (!pathEl) return;
  if (prefersReducedMotion()) {
    pathEl.style.strokeDashoffset = '0';
    return;
  }
  const length = pathEl.getTotalLength?.() || 1000;
  pathEl.style.strokeDasharray = String(length);
  pathEl.style.strokeDashoffset = String(length);
  safeAnimate(() => {
        pathEl,
        { strokeDashoffset: [length, 0] },
        { duration: 0.7, easing: 'ease-out' }
  });
}

/**
 * 卡片翻面動效
 * @param {HTMLElement} cardEl
 */
export function animateCardFlip(cardEl) {
  if (!cardEl) return;
  if (prefersReducedMotion()) return;
  safeAnimate(() => {
        cardEl,
        { transform: ['rotateY(0deg)', 'rotateY(180deg)'] },
        { duration: 0.6, easing: 'ease-in-out' }
  });
}

/**
 * 能量卡換卡時的淡出淡入
 * @param {HTMLElement} cardEl
 */
export function animateCardSwap(cardEl) {
  if (!cardEl) return;
  if (prefersReducedMotion()) return;
  safeAnimate(() => {
        cardEl,
        { opacity: [1, 0, 1], transform: ['scale(1)', 'scale(0.96)', 'scale(1)'] },
        { duration: 0.42, easing: 'ease-in-out' }
  });
}

/**
 * 通用進場（元素由下方淡入）
 * @param {HTMLElement|HTMLElement[]} elements
 * @param {number} delay 額外延遲（毫秒）
 */
export function animateEnter(elements, delay = 0) {
  if (!elements) return;
  const list = Array.isArray(elements) ? elements : [elements];
  if (!list.length) return;
  if (prefersReducedMotion()) {
    list.forEach(el => { el.style.opacity = '1'; });
    return;
  }
  safeAnimate(() => {
        list,
        { opacity: [0, 1], transform: ['translateY(12px)', 'translateY(0)'] },
        { duration: 0.32, delay: stagger(0.04, { startDelay: delay / 1000 }), easing: 'ease-out' }
  });
}

export { prefersReducedMotion };
