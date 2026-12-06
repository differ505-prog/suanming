/**
 * QR 自檢：驗證產生的矩陣能正確還原原始字串
 * 使用與 buildMatrix 相同的功能圖案規則反向讀取，確認資料位元串流正確。
 */
import { buildMatrix } from '../js/qr.js';

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
})();
const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

const ALIGNMENT_PATTERNS = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
  6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50]
};

const TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const EC_BLOCKS_M = [
  null,
  [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0],
  [24, 2, 43, 0, 0], [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39],
  [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]
];
const VERSION_CAPACITY_M = [0, 16, 28, 44, 64, 86, 108, 124, 154, 182, 216];

function gfInv(a) {
  if (a === 0) return 0;
  return EXP[255 - LOG[a]];
}

function rsDecode(block, ecLen) {
  //  syndrome
  const synd = new Uint8Array(ecLen);
  let nonZero = false;
  for (let i = 0; i < ecLen; i += 1) {
    let s = 0;
    for (let j = 0; j < block.length; j += 1) {
      s ^= gfMul(block[j], EXP[(i * (block.length - 1 - j)) % 255]);
    }
    synd[i] = s;
    if (s !== 0) nonZero = true;
  }
  if (!nonZero) return block.slice(0, block.length - ecLen);

  // Berlekamp-Massey
  let errLoc = [1];
  let oldLoc = [1];
  for (let i = 0; i < ecLen; i += 1) {
    let delta = synd[i];
    for (let j = 1; j < errLoc.length; j += 1) {
      delta ^= gfMul(errLoc[errLoc.length - 1 - j], synd[i - j]);
    }
    oldLoc = [oldLoc[0] || 0, ...oldLoc];
    if (delta !== 0) {
      if (oldLoc.length > errLoc.length) {
        const newLoc = oldLoc.map(c => gfMul(c, delta));
        oldLoc = errLoc.map(c => gfMul(c, gfInv(delta)));
        errLoc = newLoc;
      }
      const scaled = oldLoc.map(c => gfMul(c, delta));
      const merged = [];
      const len = Math.max(scaled.length, errLoc.length);
      for (let k = 0; k < len; k += 1) {
        merged[k] = (scaled[scaled.length - 1 - k] || 0) ^ (errLoc[errLoc.length - 1 - k] || 0);
      }
      errLoc = merged;
    }
  }
  // Forney
  const errPos = [];
  const errLocRev = errLoc.slice().reverse();
  let errCount = 0;
  for (let i = 0; i < block.length; i += 1) {
    let sum = 0;
    for (let j = 0; j < errLocRev.length; j += 1) {
      sum ^= gfMul(errLocRev[j], EXP[(i * (errLocRev.length - 1 - j)) % 255]);
    }
    if (sum !== 0) { errPos.push(block.length - 1 - i); errCount += 1; }
  }
  const out = block.slice();
  // errLoc polynomial evaluation for each position
  const lambda = errLocRev;
  for (const pos of errPos) {
    let xi = EXP[(255 - ((block.length - 1 - pos) % 255)) % 255];
    let denom = 0;
    for (let j = 1; j < lambda.length; j += 2) {
      denom ^= gfMul(lambda[j], EXP[((j - 1) * ((block.length - 1 - pos) % 255)) % 255]);
    }
    if (denom === 0) continue;
    let num = 0;
    for (let j = 1; j < synd.length; j += 1) {
      num ^= gfMul(synd[j], EXP[(j * ((block.length - 1 - pos) % 255)) % 255]);
    }
    const magnitude = gfMul(gfMul(xi, num), gfInv(denom));
    out[pos] ^= magnitude;
  }
  return out.slice(0, block.length - ecLen);
}

function buildReserved(size, version) {
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));
  const mark = (r, c) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    reserved[r][c] = true;
  };
  const finder = (row, col) => {
    for (let r = -1; r <= 7; r += 1) for (let c = -1; c <= 7; c += 1) mark(row + r, col + c);
  };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  const centers = ALIGNMENT_PATTERNS[version];
  for (const r of centers) for (const c of centers) {
    if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 9) || (r >= size - 9 && c <= 8)) continue;
    for (let dr = -2; dr <= 2; dr += 1) for (let dc = -2; dc <= 2; dc += 1) mark(r + dr, c + dc);
  }
  for (let i = 0; i <= 8; i += 1) { if (i !== 6) { mark(8, i); mark(i, 8); } }
  for (let i = 0; i < 8; i += 1) { mark(8, size - 1 - i); mark(size - 1 - i, 8); }
  mark(8, 6); mark(6, 8); mark(size - 8, 8);
  // timing patterns
  for (let i = 8; i < size - 8; i += 1) { mark(6, i); mark(i, 6); }
  if (version >= 7) {
    for (let i = 0; i < 18; i += 1) {
      const r = Math.floor(i / 3); const c = i % 3;
      mark(size - 11 + c, r); mark(r, size - 11 + c);
    }
  }
  return reserved;
}

function unmask(modules, reserved, mask, size) {
  const result = modules.map(row => row.slice());
  for (let r = 0; r < size; r += 1) for (let c = 0; c < size; c += 1) {
    if (reserved[r][c]) continue;
    let invert = false;
    switch (mask) {
      case 0: invert = (r + c) % 2 === 0; break;
      case 1: invert = r % 2 === 0; break;
      case 2: invert = c % 3 === 0; break;
      case 3: invert = (r + c) % 3 === 0; break;
      case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
      case 5: invert = ((r * c) % 2) + ((r * c) % 3) === 0; break;
      case 6: invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0; break;
      case 7: invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0; break;
    }
    if (invert) result[r][c] = !result[r][c];
  }
  return result;
}

function readFormatInfo(modules, size) {
  let bits = 0;
  const get = (r, c) => (modules[r][c] ? 1 : 0);
  for (let i = 0; i <= 5; i += 1) bits |= get(8, i) << i;
  bits |= get(8, 7) << 6;
  bits |= get(8, 8) << 7;
  bits |= get(7, 8) << 8;
  for (let i = 9; i < 15; i += 1) bits |= get(14 - i, 8) << i;
  // 矩陣中存放的已是 XOR 遮罩後的 15 位元，直接解 BCH 錯誤更正即可
  const unmasked = bits;
  // BCH error correction (up to 3 errors)
  let best = -1; let bestDist = 99;
  for (let d = 0; d < 32; d += 1) {
    let rem = d;
    for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const candidate = ((d << 10) | rem) ^ 0x5412;
    let dist = 0;
    let x = candidate ^ unmasked;
    while (x) { dist += x & 1; x >>= 1; }
    if (dist < bestDist) { bestDist = dist; best = d; if (dist === 0) break; }
  }
  return { raw: best, mask: best & 0x07, ecc: (best >> 3) & 0x03 };
}
function extractData(modules, reserved, size) {
  const bits = [];
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const col = right - j;
        const row = upward ? size - 1 - vert : vert;
        if (reserved[row][col]) continue;
        bits.push(modules[row][col] ? 1 : 0);
      }
    }
    upward = !upward;
  }
  return bits;
}

function bytesFromBits(bits) {
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j];
    out.push(b);
  }
  return out;
}

function decode(text) {
  const m = buildMatrix(text);
  const size = m.size;
  const reserved = buildReserved(size, m.version);
  const fmt = readFormatInfo(m.modules, size);
  const data = unmask(m.modules, reserved, fmt.mask, size);
  const bits = extractData(data, reserved, size);
  const raw = bytesFromBits(bits);

  // de-interleave
  const [ecPerBlock, g1c, g1d, g2c, g2d] = EC_BLOCKS_M[m.version];
  const numBlocks = g1c + g2c;
  const ecLen = ecPerBlock;

  const blocks = [];
  for (let b = 0; b < g1c; b += 1) blocks.push({ data: [], ec: [], dataLen: g1d });
  for (let b = 0; b < g2c; b += 1) blocks.push({ data: [], ec: [], dataLen: g2d });
  let idx = 0;
  // 先交錯資料碼字（區塊長度不同，短區塊先結束）
  const maxDataLen = Math.max(...blocks.map(b => b.dataLen));
  for (let i = 0; i < maxDataLen; i += 1) {
    for (let b = 0; b < numBlocks; b += 1) {
      if (i < blocks[b].dataLen) {
        blocks[b].data.push(raw[idx]);
        idx += 1;
      }
    }
  }
  // 再交錯 EC 碼字
  for (let i = 0; i < ecLen; i += 1) {
    for (let b = 0; b < numBlocks; b += 1) {
      blocks[b].ec.push(raw[idx]);
      idx += 1;
    }
  }
  const decoded = blocks.map(b => rsDecode([...b.data, ...b.ec], ecLen));
  const allData = decoded.flat();

  // parse byte mode
  const dbits = [];
  for (const b of allData) for (let i = 7; i >= 0; i -= 1) dbits.push((b >> i) & 1);
  const mode = dbits.slice(0, 4).join('');
  const countBits = m.version < 10 ? 8 : 16;
  let len = 0;
  for (let i = 0; i < countBits; i += 1) len = (len << 1) | dbits[4 + i];
  const bytes = [];
  for (let i = 0; i < len; i += 1) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | dbits[4 + countBits + i * 8 + j];
    bytes.push(b);
  }
  return { mode, len, text: new TextDecoder().decode(Uint8Array.from(bytes)), fmt };
}

const samples = [
  'HELLO WORLD',
  'https://example.com/#sync=abcDEF-_123',
  'A'.repeat(200),
  '中文測試：武曲坐命',
  'x'.repeat(213)   // v10 容量上限
];

let allOk = true;
for (const s of samples) {
  try {
    const d = decode(s);
    const ok = d.text === s;
    if (!ok) allOk = false;
    console.log(`${ok ? 'PASS' : 'FAIL'} v=${buildMatrix(s).version} mode=${d.mode} len=${d.len} -> ${JSON.stringify(d.text.slice(0, 40))}`);
  } catch (e) {
    allOk = false;
    console.log('ERROR', e.message);
  }
}
console.log(allOk ? '\n✅ ALL ROUND-TRIP TESTS PASSED' : '\n❌ FAILURES DETECTED');
