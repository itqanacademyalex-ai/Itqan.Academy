/* ===== QR encoder (byte mode, error correction L, versions 1-5) =====
   Small on purpose: the only thing this app ever encodes is one short room link,
   about 58 bytes, which fits version 4. No library, no network call, no service.
   Anything longer than version 5 capacity returns null and the lobby shows the
   link without a code. */

const EXP = new Array(512), LOG = new Array(256);
(function () {
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
const mul = (a, b) => (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];

/* per version, error-correction level L: data codewords, ecc codewords per block, alignment centres */
const SPEC = {
  1: { data: 19, ecc: 7, align: [] },
  2: { data: 34, ecc: 10, align: [6, 18] },
  3: { data: 55, ecc: 15, align: [6, 22] },
  4: { data: 80, ecc: 20, align: [6, 26] },
  5: { data: 108, ecc: 26, align: [6, 30] }
};
const FORMAT_L = 1; /* ecc level bits: L = 01 */

function rsEcc(data, n) {
  /* generator polynomial for n ecc codewords */
  let g = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) {
      next[j] ^= g[j];
      next[j + 1] ^= mul(g[j], EXP[i]);
    }
    g = next;
  }
  const rem = new Array(n).fill(0);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.shift(); rem.push(0);
    for (let j = 0; j < n; j++) rem[j] ^= mul(g[j + 1], factor);
  }
  return rem;
}

function encodeData(bytes, spec) {
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(4, 4);                 /* byte mode */
  push(bytes.length, 8);      /* count, 8 bits for versions 1-9 */
  for (const b of bytes) push(b, 8);
  const capBits = spec.data * 8;
  if (bits.length > capBits) return null;
  for (let i = 0; i < 4 && bits.length < capBits; i++) bits.push(0);   /* terminator */
  while (bits.length % 8) bits.push(0);
  const words = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    words.push(v);
  }
  let pad = 0xec;
  while (words.length < spec.data) { words.push(pad); pad = pad === 0xec ? 0x11 : 0xec; }
  return words.concat(rsEcc(words, spec.ecc));
}

function makeMatrix(ver) {
  const size = ver * 4 + 17;
  const m = Array.from({ length: size }, () => new Array(size).fill(null));
  const res = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r, c, v) => { if (r >= 0 && c >= 0 && r < size && c < size) { m[r][c] = v; res[r][c] = true; } };
  /* finder patterns + separators */
  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const rr = r0 + r, cc = c0 + c;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const inRing = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6));
      const inCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      set(rr, cc, (inRing || inCore) ? 1 : 0);
    }
  };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  /* timing patterns */
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0 ? 1 : 0); set(i, 6, i % 2 === 0 ? 1 : 0); }
  /* alignment patterns */
  const al = SPEC[ver].align;
  for (const r of al) for (const c of al) {
    if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      const ring = Math.max(Math.abs(dr), Math.abs(dc));
      set(r + dr, c + dc, ring === 1 ? 0 : 1);
    }
  }
  /* dark module + reserve format areas */
  set(size - 8, 8, 1);
  for (let i = 0; i <= 8; i++) { if (m[8][i] === null) set(8, i, 0); if (m[i][8] === null) set(i, 8, 0); }
  for (let i = 0; i < 8; i++) { if (m[8][size - 1 - i] === null) set(8, size - 1 - i, 0); if (m[size - 1 - i][8] === null) set(size - 1 - i, 8, 0); }
  return { m, res };
}

function placeData(m, codewords) {
  const size = m.length;
  let bit = 0;
  const total = codewords.length * 8;
  const bitAt = i => i < total ? ((codewords[i >> 3] >> (7 - (i & 7))) & 1) : 0;
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let k = 0; k < size; k++) {
      const row = up ? size - 1 - k : k;
      for (let d = 0; d < 2; d++) {
        const c = col - d;
        if (m[row][c] === null) { m[row][c] = bitAt(bit); bit++; }
      }
    }
    up = !up;
  }
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r, c) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
];

function applyMask(m, res, idx) {
  const size = m.length, f = MASKS[idx];
  const out = m.map(r => r.slice());
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    if (res[r][c]) continue;   /* finders, timing, alignment, format, dark module */
    if (f(r, c)) out[r][c] ^= 1;
  }
  return out;
}

function formatBits(mask) {
  const data = (FORMAT_L << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  return ((data << 10) | rem) ^ 0x5412;
}

function writeFormat(m, mask) {
  const size = m.length, bits = formatBits(mask);
  const b = i => (bits >> i) & 1;
  /* copy 1: bits 14..0 down the left of the top-left finder, then across under it */
  for (let i = 0; i < 6; i++) m[8][i] = b(14 - i);
  m[8][7] = b(8); m[8][8] = b(7); m[7][8] = b(6);
  for (let i = 0; i < 6; i++) m[5 - i][8] = b(5 - i);
  /* copy 2: split between the top-right and bottom-left finders */
  for (let i = 0; i < 7; i++) m[size - 1 - i][8] = b(14 - i);
  for (let i = 0; i < 8; i++) m[8][size - 8 + i] = b(7 - i);
  m[size - 8][8] = 1;   /* dark module */
}

function penalty(m) {
  const size = m.length;
  let score = 0;
  const run = (get) => {
    for (let i = 0; i < size; i++) {
      let last = -1, len = 0;
      for (let j = 0; j < size; j++) {
        const v = get(i, j);
        if (v === last) { len++; } else { if (len >= 5) score += 3 + (len - 5); last = v; len = 1; }
      }
      if (len >= 5) score += 3 + (len - 5);
    }
  };
  run((i, j) => m[i][j]);
  run((i, j) => m[j][i]);
  for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) {
    const v = m[r][c];
    if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
  }
  const pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const pat2 = pat.slice().reverse();
  for (let r = 0; r < size; r++) for (let c = 0; c + 11 <= size; c++) {
    let a = true, b = true;
    for (let k = 0; k < 11; k++) { if (m[r][c + k] !== pat[k]) a = false; if (m[r][c + k] !== pat2[k]) b = false; }
    if (a) score += 40;
    if (b) score += 40;
  }
  for (let c = 0; c < size; c++) for (let r = 0; r + 11 <= size; r++) {
    let a = true, b = true;
    for (let k = 0; k < 11; k++) { if (m[r + k][c] !== pat[k]) a = false; if (m[r + k][c] !== pat2[k]) b = false; }
    if (a) score += 40;
    if (b) score += 40;
  }
  let dark = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (m[r][c]) dark++;
  const ratio = dark * 100 / (size * size);
  score += Math.floor(Math.abs(ratio - 50) / 5) * 10;
  return score;
}

/* text -> { size, modules: [[0|1]] } or null when it does not fit version 5 */
export function qrMatrix(text, forceMask) {
  const bytes = Array.from(new TextEncoder().encode(String(text)));
  let ver = 0;
  for (let v = 1; v <= 5; v++) {
    const capBits = SPEC[v].data * 8 - 12;
    if (bytes.length <= Math.floor(capBits / 8)) { ver = v; break; }
  }
  if (!ver) return null;
  const codewords = encodeData(bytes, SPEC[ver]);
  if (!codewords) return null;
  const built = makeMatrix(ver);
  const base = built.m;
  placeData(base, codewords);
  let best = null, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    if (forceMask != null && mask !== forceMask) continue;
    const m = applyMask(base, built.res, mask);
    writeFormat(m, mask);
    const s = penalty(m);
    if (s < bestScore) { bestScore = s; best = m; }
  }
  return { size: best.length, modules: best };
}
