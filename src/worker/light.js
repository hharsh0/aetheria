// Flood-fill lighting over a 3x3 chunk region (48 x 128 x 48).
// sky: Uint8 0..15, rgb: Uint16 packed 4:4:4 coloured block light.
import { ATTEN, CAREA, CH, EMIT } from '../shared/blocks.js';

export const RW = 48, RA = RW * RW, RV = RA * CH;
export const ridx = (x, y, z) => y * RA + z * RW + x;

export const region = new Uint8Array(RV), sky = new Uint8Array(RV), rgb = new Uint16Array(RV);
const Q = 1 << 20, QM = Q - 1, queue = new Int32Array(Q);
const DIRS = new Int32Array([1, -1, RW, -RW, RA, -RA]);

/** Unpack 9 consecutive chunk buffers into one contiguous region. Returns highest non-air y. */
export function unpack(src) {
  let top = 0;
  for (let cz = 0; cz < 3; cz++) for (let cx = 0; cx < 3; cx++) {
    const o = (cz * 3 + cx) * CAREA * CH;
    for (let y = 0; y < CH; y++) for (let z = 0; z < 16; z++) {
      let s = o + (y << 8) + (z << 4), d = y * RA + (cz * 16 + z) * RW + cx * 16, any = 0;
      for (let x = 0; x < 16; x++) any |= region[d + x] = src[s + x];
      if (any && y > top) top = y;
    }
  }
  return top;
}

export function flood(top) {
  const yTop = Math.min(CH - 1, top + 1);
  sky.fill(15, yTop * RA); rgb.fill(0);
  let head = 0, tail = 0;
  // direct skylight columns
  for (let z = 0; z < RW; z++) for (let x = 0; x < RW; x++) {
    let l = 15, i = yTop * RA + z * RW + x;
    for (let y = yTop; y >= 0; y--, i -= RA) {
      const a = ATTEN[region[i]];
      l = l > a ? l - a : 0;
      sky[i] = l;
    }
  }
  // seed: lit cells touching darker transparent neighbours
  for (let y = 0; y <= yTop; y++) for (let z = 0; z < RW; z++) for (let x = 0; x < RW; x++) {
    const i = y * RA + z * RW + x, l = sky[i], e = EMIT[region[i]];
    if (e) rgb[i] = e;
    if (l < 2) continue;
    const t = l - 1;
    if ((x < 47 && sky[i + 1] < t && ATTEN[region[i + 1]] < 15) || (x > 0 && sky[i - 1] < t && ATTEN[region[i - 1]] < 15) ||
      (z < 47 && sky[i + RW] < t && ATTEN[region[i + RW]] < 15) || (z > 0 && sky[i - RW] < t && ATTEN[region[i - RW]] < 15)) { queue[tail++ & QM] = i; }
  }
  while (head !== tail) {
    const i = queue[head++ & QM], l = sky[i], x = i % RW, z = ((i / RW) | 0) % RW, y = (i / RA) | 0;
    for (let d = 0; d < 6; d++) {
      if ((d === 0 && x === 47) || (d === 1 && x === 0) || (d === 2 && z === 47) || (d === 3 && z === 0) || (d === 4 && y >= yTop) || (d === 5 && y === 0)) continue;
      const n = i + DIRS[d], a = ATTEN[region[n]];
      if (a >= 15) continue;
      const v = l - 1 - a;
      if (v > sky[n]) { sky[n] = v; if (v > 1) queue[tail++ & QM] = n; }
    }
  }
  // coloured emissive light
  head = tail = 0;
  const lim = (yTop + 1) * RA;
  for (let i = 0; i < lim; i++) if (rgb[i]) queue[tail++ & QM] = i;
  while (head !== tail) {
    const i = queue[head++ & QM], c = rgb[i];
    let r = c >> 8, g = (c >> 4) & 15, b = c & 15;
    r = r ? r - 1 : 0; g = g ? g - 1 : 0; b = b ? b - 1 : 0;
    if (!(r | g | b)) continue;
    const x = i % RW, z = ((i / RW) | 0) % RW, y = (i / RA) | 0;
    for (let d = 0; d < 6; d++) {
      if ((d === 0 && x === 47) || (d === 1 && x === 0) || (d === 2 && z === 47) || (d === 3 && z === 0) || (d === 4 && y >= CH - 1) || (d === 5 && y === 0)) continue;
      const n = i + DIRS[d];
      if (ATTEN[region[n]] >= 15) continue;
      const o = rgb[n], or = o >> 8, og = (o >> 4) & 15, ob = o & 15;
      const nr = r > or ? r : or, ng = g > og ? g : og, nb = b > ob ? b : ob, v = (nr << 8) | (ng << 4) | nb;
      if (v !== o) { rgb[n] = v; queue[tail++ & QM] = n; }
    }
  }
}
