/**
 * 六爻與 64 卦 SVG 渲染測試（A2）
 */

import { describe, it, expect } from 'vitest';
import {
  renderYaoSvg,
  renderHexagramSvg,
  getHexagramUnicode,
  KING_WEN_BITS,
  CINNABAR
} from '../js/hexagram-svg.js';
import { HEXAGRAMS } from '../js/meihua.js';

describe('A2｜64 卦 Unicode 映射', () => {
  it('64 卦 bits 應全部對應不重複的 Unicode 卦符（U+4DC0–U+4DFF）', () => {
    const symbols = KING_WEN_BITS.map(b => getHexagramUnicode(b));
    const unique = new Set(symbols);
    expect(unique.size).toBe(64);
    for (const ch of symbols) {
      const cp = ch.codePointAt(0);
      expect(cp).toBeGreaterThanOrEqual(0x4dc0);
      expect(cp).toBeLessThanOrEqual(0x4dff);
    }
  });

  it('乾為天 111111 應為 ䷀、坤為地 000000 應為 ䷁、未濟 010101 應為 ䷿', () => {
    expect(getHexagramUnicode('111111')).toBe('䷀');
    expect(getHexagramUnicode('000000')).toBe('䷁');
    expect(getHexagramUnicode('010101')).toBe('䷿');
  });

  it('應與 meihua.js 全部 64 卦 bits 完全對齊', () => {
    for (const h of HEXAGRAMS) {
      const ch = getHexagramUnicode(h.bits);
      expect(ch.codePointAt(0)).toBe(0x4dc0 + h.id - 1);
    }
  });

  it('無效輸入應安全回傳空字串', () => {
    expect(getHexagramUnicode('')).toBe('');
    expect(getHexagramUnicode('101')).toBe('');
    expect(getHexagramUnicode(null)).toBe('');
  });
});

describe('A2｜renderYaoSvg 單爻渲染', () => {
  it('陽爻 SVG 應含 1 段圖形路徑', () => {
    const svg = renderYaoSvg(true, false);
    const count = (svg.match(/<(?:path|rect)\b/g) || []).length;
    expect(svg).toContain('<svg');
    expect(count).toBe(1);
  });

  it('陰爻 SVG 必含 2 段中斷圖形路徑（不可為單段）', () => {
    const svg = renderYaoSvg(false, false);
    const count = (svg.match(/<(?:path|rect)\b/g) || []).length;
    expect(count).toBe(2);
  });

  it('動爻應使用朱砂紅 #b83b3b 並標示 ○（老陽）或 ✕（老陰）', () => {
    const oldYang = renderYaoSvg(true, true);
    const oldYin = renderYaoSvg(false, true);
    expect(oldYang).toContain(CINNABAR);
    expect(oldYang).toContain('○');
    expect(oldYin).toContain(CINNABAR);
    expect(oldYin).toContain('✕');
  });
});

describe('A2｜renderHexagramSvg 六爻整卦渲染', () => {
  it('乾卦六陽應繪出 6 段圖形、坤卦六陰應繪出 12 段圖形', () => {
    const qian = renderHexagramSvg([true, true, true, true, true, true]);
    const kun = renderHexagramSvg([false, false, false, false, false, false]);
    expect((qian.match(/<(?:path|rect)\b/g) || []).length).toBe(6);
    expect((kun.match(/<(?:path|rect)\b/g) || []).length).toBe(12);
  });

  it('指定動爻時應包含朱砂色標記', () => {
    const svg = renderHexagramSvg([true, false, true, false, true, false], {
      movingLines: [2, 5]
    });
    expect(svg).toContain(CINNABAR);
    expect(svg).toContain('✕');
    expect(svg).toContain('○');
  });

  it('非 6 爻陣列應回傳空字串', () => {
    expect(renderHexagramSvg([])).toBe('');
    expect(renderHexagramSvg(null)).toBe('');
  });
});
