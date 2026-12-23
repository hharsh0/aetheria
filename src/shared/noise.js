// Seeded simplex noise + integer hashing. No allocations after construction.
const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
const G3 = 1 / 6;
const GX = new Float64Array([1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0]);
const GY = new Float64Array([1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1]);
const GZ = new Float64Array([0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1]);

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer hash of (x, y, z, seed) -> [0, 1) */
export function hash3(x, y, z, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647 - 58) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export class Noise {
  constructor(seed) {
    const r = mulberry(seed), p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = p[i]; p[i] = p[j]; p[j] = t; }
    this.p = new Uint8Array(512); this.m = new Uint8Array(512);
    for (let i = 0; i < 512; i++) { this.p[i] = p[i & 255]; this.m[i] = this.p[i] % 12; }
  }
  n2(x, y) {
    const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s), t = (i + j) * G2;
    const x0 = x - i + t, y0 = y - j + t, i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255, p = this.p, m = this.m;
    let n = 0, a = 0.5 - x0 * x0 - y0 * y0, g;
    if (a > 0) { g = m[ii + p[jj]]; a *= a; n += a * a * (GX[g] * x0 + GY[g] * y0); }
    a = 0.5 - x1 * x1 - y1 * y1;
    if (a > 0) { g = m[ii + i1 + p[jj + j1]]; a *= a; n += a * a * (GX[g] * x1 + GY[g] * y1); }
    a = 0.5 - x2 * x2 - y2 * y2;
    if (a > 0) { g = m[ii + 1 + p[jj + 1]]; a *= a; n += a * a * (GX[g] * x2 + GY[g] * y2); }
    return 70 * n;
  }
  n3(x, y, z) {
    const s = (x + y + z) / 3, i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s), t = (i + j + k) * G3;
    const x0 = x - i + t, y0 = y - j + t, z0 = z - k + t;
    let i1 = 0, j1 = 0, k1 = 0, i2 = 0, j2 = 0, k2 = 0;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; i2 = 1; j2 = 1; } else if (x0 >= z0) { i1 = 1; i2 = 1; k2 = 1; } else { k1 = 1; i2 = 1; k2 = 1; }
    } else if (y0 < z0) { k1 = 1; j2 = 1; k2 = 1; } else if (x0 < z0) { j1 = 1; j2 = 1; k2 = 1; } else { j1 = 1; i2 = 1; j2 = 1; }
    const ii = i & 255, jj = j & 255, kk = k & 255, p = this.p, m = this.m;
    let n = 0, a = 0.6 - x0 * x0 - y0 * y0 - z0 * z0, g;
    if (a > 0) { g = m[ii + p[jj + p[kk]]]; a *= a; n += a * a * (GX[g] * x0 + GY[g] * y0 + GZ[g] * z0); }
    let x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
    a = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (a > 0) { g = m[ii + i1 + p[jj + j1 + p[kk + k1]]]; a *= a; n += a * a * (GX[g] * x1 + GY[g] * y1 + GZ[g] * z1); }
    x1 = x0 - i2 + 2 * G3; y1 = y0 - j2 + 2 * G3; z1 = z0 - k2 + 2 * G3;
    a = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (a > 0) { g = m[ii + i2 + p[jj + j2 + p[kk + k2]]]; a *= a; n += a * a * (GX[g] * x1 + GY[g] * y1 + GZ[g] * z1); }
    x1 = x0 - 0.5; y1 = y0 - 0.5; z1 = z0 - 0.5;
    a = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (a > 0) { g = m[ii + 1 + p[jj + 1 + p[kk + 1]]]; a *= a; n += a * a * (GX[g] * x1 + GY[g] * y1 + GZ[g] * z1); }
    return 32 * n;
  }
  fbm2(x, y, o) {
    let s = 0, a = 0.5, n = 0;
    for (let i = 0; i < o; i++) { s += a * this.n2(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= 0.5; }
    return s / n;
  }
}
