/**
 * 周易 / 梅花 卦象與爻象向量渲染模組
 *
 * 1. 標準陽爻（單段實線）、陰爻（雙段斷線，中斷留白 18%）
 * 2. 動爻朱砂紅（#b83b3b）標記：老陽 ○、老陰 ✕
 * 3. roughjs 水墨筆觸渲染，確定性 seed 確保每次渲染穩定
 * 4. 完整 64 卦 Unicode（U+4DC0–U+4DFF）映射
 */

import rough from 'roughjs';

const CINNABAR = '#d44949';
const generator = rough.generator();

/**
 * 64 卦 King Wen 序 6-bit 對照表（索引 0 = 初爻，索引 5 = 上爻）
 * 依序對應 Unicode U+4DC0 (䷀) 至 U+4DFF (䷿)
 */
const KING_WEN_BITS = [
  '111111', '000000', '100010', '010001', '111010', '010111', '010000', '000010', // 1-8
  '111011', '110111', '111000', '000111', '101111', '111101', '001000', '000100', // 9-16
  '100110', '011001', '110000', '000011', '100101', '101001', '000001', '100000', // 17-24
  '100111', '111001', '100001', '011110', '010010', '101101', '001110', '011100', // 25-32
  '001111', '111100', '000101', '101000', '101011', '110101', '001010', '010100', // 33-40
  '110001', '100011', '111110', '011111', '000110', '011000', '010110', '011010', // 41-48
  '101110', '011101', '100100', '001001', '001011', '110100', '101100', '001101', // 49-56
  '011011', '110110', '010011', '110010', '110011', '001100', '101010', '010101'  // 57-64
];

const BITS_TO_UNICODE = new Map(
  KING_WEN_BITS.map((bits, idx) => [bits, String.fromCodePoint(0x4dc0 + idx)])
);

/**
 * 依 6-bit 卦碼產生水墨矩形 <path>（每條 1 個 path）
 */
function inkBarPath(x, y, w, h, color, seed) {
  const drawable = generator.rectangle(x, y, w, h, {
    roughness: 0.35,
    bowing: 0.4,
    stroke: 'none',
    fill: color,
    fillStyle: 'solid',
    seed
  });
  const paths = generator.toPaths(drawable);
  return paths
    .map(p => `<path d="${p.d}" fill="${p.fill || color}" />`)
    .join('');
}

/**
 * 渲染單條爻象 SVG
 * @param {boolean} yang true=陽爻（單段實線），false=陰爻（雙段斷線）
 * @param {boolean} [moving=false] 是否為動爻（朱砂紅 + ○/✕）
 * @param {{ width?: number, height?: number, color?: string, seed?: number }} [options]
 * @returns {string} inline <svg> 字串
 */
export function renderYaoSvg(yang, moving = false, options = {}) {
  const width = options.width ?? 56;
  const height = options.height ?? 12;
  const fill = moving ? CINNABAR : (options.color || 'currentColor');
  const seed = options.seed ?? (yang ? 17 : 31);

  const markWidth = moving ? 14 : 0;
  const barWidth = Math.max(20, width - markWidth);
  const barHeight = Math.max(4, Math.round(height * 0.48));
  const y = Math.round((height - barHeight) / 2);

  let bars = '';
  if (yang) {
    bars = inkBarPath(0, y, barWidth, barHeight, fill, seed);
  } else {
    const gap = Math.max(4, Math.round(barWidth * 0.18));
    const segW = Math.round((barWidth - gap) / 2);
    const rightX = barWidth - segW;
    bars =
      inkBarPath(0, y, segW, barHeight, fill, seed) +
      inkBarPath(rightX, y, segW, barHeight, fill, seed + 7);
  }

  const movingMark = moving
    ? `<text x="${barWidth + 7}" y="${Math.round(height * 0.78)}" text-anchor="middle" font-size="10" font-weight="600" fill="${CINNABAR}">${yang ? '○' : '✕'}</text>`
    : '';

  return `<svg class="yao-svg ${yang ? 'yang' : 'yin'} ${moving ? 'moving' : ''}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${bars}${movingMark}</svg>`;
}

/**
 * 渲染完整六爻卦象 SVG（由上爻排到初爻）
 * @param {boolean[]} lines 長度 6 的布林陣列，索引 0 = 初爻（最底），索引 5 = 上爻（最頂）
 * @param {{ movingLines?: number[], width?: number, height?: number, color?: string }} [options]
 * @returns {string} inline <svg> 字串
 */
export function renderHexagramSvg(lines, options = {}) {
  if (!Array.isArray(lines) || lines.length !== 6) return '';

  const width = options.width ?? 72;
  const height = options.height ?? 84;
  const movingSet = new Set(Array.isArray(options.movingLines) ? options.movingLines : []);
  const hasMoving = movingSet.size > 0;

  const padX = 4;
  const padY = 6;
  const markArea = hasMoving ? 16 : 0;
  const barWidth = Math.max(24, width - padX * 2 - markArea);
  const barHeight = Math.max(5, Math.round((height - padY * 2) / 10));
  const stepY = (height - padY * 2 - barHeight) / 5;
  const baseColor = options.color || '#c9a84c';
  const yinColor = options.yinColor || '#9c968c';

  let content = '';
  // 由上而下繪製：第 6 爻（idx 5）在最頂，第 1 爻（idx 0）在最底
  for (let drawRow = 0; drawRow < 6; drawRow++) {
    const lineIdx = 5 - drawRow;
    const pos = lineIdx + 1;
    const yang = Boolean(lines[lineIdx]);
    const isMoving = movingSet.has(pos);
    const fill = isMoving ? CINNABAR : (yang ? baseColor : yinColor);
    const y = Math.round(padY + drawRow * stepY);
    const seed = 100 + pos * 13;

    if (yang) {
      content += inkBarPath(padX, y, barWidth, barHeight, fill, seed);
    } else {
      const gap = Math.max(5, Math.round(barWidth * 0.18));
      const segW = Math.round((barWidth - gap) / 2);
      const rightX = padX + barWidth - segW;
      content +=
        inkBarPath(padX, y, segW, barHeight, fill, seed) +
        inkBarPath(rightX, y, segW, barHeight, fill, seed + 5);
    }

    if (isMoving) {
      const markX = padX + barWidth + 9;
      const markY = y + barHeight / 2;
      content += `<text x="${markX}" y="${markY}" dominant-baseline="central" text-anchor="middle" font-size="10" font-weight="600" fill="${CINNABAR}">${yang ? '○' : '✕'}</text>`;
    }
  }

  return `<svg class="hexagram-svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${content}</svg>`;
}

/**
 * 依 6-bit 卦碼（索引 0 = 初爻，索引 5 = 上爻）取得 Unicode 卦符（䷀–䷿）
 * @param {string} bits
 * @returns {string}
 */
export function getHexagramUnicode(bits) {
  if (typeof bits !== 'string' || bits.length !== 6) return '';
  return BITS_TO_UNICODE.get(bits) || '';
}

export { KING_WEN_BITS, CINNABAR };
