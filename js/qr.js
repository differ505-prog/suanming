/**
 * v4.8 極簡離線 QR 碼產生器（純前端・零外部 API）
 *
 * 安全性：
 * **絕不**把任何同步連結送到外部 QR API（如 api.qrserver.com），
 * 確保生辰資料零隱私外洩。全部運算都在使用者瀏覽器內完成。
 *
 * 實作說明（v4.8.1 修正）：
 * 改用超輕量標準函式庫 `uqr`（MIT、零依賴、純 ESM 本地運算，僅 ~4KB，
 * 不增任何外部網路請求），確保 ISO-18004 時序圖案／Format Info 完全標準可掃，
 * 同時維持 `dist/bundle.js` 嚴格低於手機 800KB 紅線。
 *
 * 對外 API 維持 100% 向後相容：
 *   - `generateQrSvg(text, options)` → SVG 字串
 *   - `estimateQrModules(text)` → 模組數
 *   - `buildMatrix(text)` → { modules, size }
 */

import { encode } from 'uqr';

/**
 * 建立 QR 模組矩陣
 * @param {string} text 要編碼的純文字
 * @returns {{ modules: boolean[][], size: number }|null}
 */
export function buildMatrix(text) {
  if (typeof text !== 'string' || !text) return null;

  try {
    const res = encode(text, { ecc: 'M', border: 0 });
    if (!res || !Array.isArray(res.data) || !Number.isFinite(res.size) || res.size <= 0) {
      return null;
    }
    return {
      modules: res.data.map(row => row.map(Boolean)),
      size: res.size
    };
  } catch {
    // 超出容量或字元不合法 → 安全降級
    return null;
  }
}

/**
 * 產生 QR 碼 SVG 字串
 * @param {string} text 要編碼的純文字
 * @param {object} [options]
 * @param {number} [options.size=220] SVG 邊長（px）
 * @param {string} [options.foreground='#0a0908'] 前景色
 * @param {string} [options.background='#f0ede6'] 背景色
 * @returns {string|null} 無法編碼時回傳 null
 */
export function generateQrSvg(text, options = {}) {
  const { size = 220, foreground = '#0a0908', background = '#f0ede6' } = options;

  if (typeof text !== 'string' || !text) return null;

  let result;
  try {
    result = buildMatrix(text);
  } catch {
    return null;
  }
  if (!result) return null;

  const { modules, size: matrixSize } = result;
  const quietZone = 4;
  const total = matrixSize + quietZone * 2;

  const pathParts = [];
  for (let r = 0; r < matrixSize; r += 1) {
    for (let c = 0; c < matrixSize; c += 1) {
      if (modules[r][c]) {
        pathParts.push(`M${c + quietZone} ${r + quietZone}h1v1h-1z`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" role="img" aria-label="命盤同步 QR 碼" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${background}"/><path d="${pathParts.join('')}" fill="${foreground}"/></svg>`;
}

/**
 * 估算 QR 編碼後的模組數（用於容量降級判斷）
 * @param {string} text
 * @returns {number} 模組數（0 = 無法編碼）
 */
export function estimateQrModules(text) {
  if (typeof text !== 'string' || !text) return 0;
  try {
    const result = buildMatrix(text);
    return result ? result.size : 0;
  } catch {
    return 0;
  }
}
