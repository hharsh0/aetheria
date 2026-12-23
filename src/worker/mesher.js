// Face-culled greedy mesher with AO-aware quad flipping, coloured smooth light, foam/depth baking.
import { B, CH, CVOL, FLAGS, FLUID, FL_WET, KIND, K_BOX, K_CUBE, K_PLANT, K_TRANS, LEAF, OPAQUE, PLANT, TEX, BLOCKS } from '../shared/blocks.js';
import { hash3 } from '../shared/noise.js';
import { RA, RW, region, rgb, sky } from './light.js';

class Buf { // growable vertex scratch, reused for every job
  constructor(v) { this.alloc(v); this.n = 0; this.q = 0; }
  alloc(v) { this.cap = v; this.pos = new Float32Array(v * 3); this.dat = new Uint8Array(v * 4); this.lit = new Uint8Array(v * 4); this.idx = new Uint32Array(v * 1.5); }
  grow() { const { pos, dat, lit, idx } = this; this.alloc(this.cap * 2); this.pos.set(pos); this.dat.set(dat); this.lit.set(lit); this.idx.set(idx); }
  reset() { this.n = 0; this.q = 0; }
  vert(x, y, z, a, b, c, d, l) {
    const n = this.n++, p = n * 3, q = n * 4;
    this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
    this.dat[q] = a; this.dat[q + 1] = b; this.dat[q + 2] = c; this.dat[q + 3] = d;
    this.lit[q] = l & 255; this.lit[q + 1] = (l >> 8) & 255; this.lit[q + 2] = (l >> 16) & 255; this.lit[q + 3] = l >>> 24;
  }
  quad(flip) { // two triangles over the last four vertices
    const v = this.n - 4, q = this.q; this.q += 6;
    const I = this.idx;
    if (flip) { I[q] = v + 1; I[q + 1] = v + 2; I[q + 2] = v + 3; I[q + 3] = v + 1; I[q + 4] = v + 3; I[q + 5] = v; }
    else { I[q] = v; I[q + 1] = v + 1; I[q + 2] = v + 2; I[q + 3] = v; I[q + 4] = v + 2; I[q + 5] = v + 3; }
  }
  out(transfer, ox, oz) {
    if (!this.q) return null;
    const w = this.pos; for (let i = 0, n = this.n * 3; i < n; i += 3) { w[i] += ox; w[i + 2] += oz; } // world space
    const o = { pos: this.pos.slice(0, this.n * 3), dat: this.dat.slice(0, this.n * 4), lit: this.lit.slice(0, this.n * 4), idx: this.idx.slice(0, this.q) };
    transfer.push(o.pos.buffer, o.dat.buffer, o.lit.buffer, o.idx.buffer);
    return o;
  }
}
const O = new Buf(65536), W = new Buf(16384);
let fPos = new Float32Array(16384 * 4), fDat = new Uint8Array(16384 * 4), fLit = new Uint8Array(16384 * 4), fN = 0;

// Faces: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z. n: normal step, u/v: tangent steps. Corner order is CCW from outside.
const N = new Int32Array([1, -1, RA, -RA, RW, -RW]);
const AX = [0, 0, 1, 1, 2, 2]; // normal axis
const UA = [2, 2, 0, 0, 0, 0], VA = [1, 1, 2, 2, 1, 1]; // tangent axes
const STEP = [1, RA, RW];
const CCW = [0, 1, 0, 1, 1, 0]; // whether (0,0)(1,0)(1,1)(0,1) in (u,v) is CCW for the face
const CU = [0, 1, 1, 0], CV = [0, 0, 1, 1];

const ao = new Uint8Array(4), li = new Int32Array(4);
const AOV = new Uint8Array([88, 150, 206, 255]);

function corner(f, i, k) { // AO + averaged light of the 4 cells touching this corner in front of the face
  const su = STEP[UA[f]] * (CU[k] ? 1 : -1), sv = STEP[VA[f]] * (CV[k] ? 1 : -1);
  const a = i + su, b = i + sv, c = i + su + sv, oa = OPAQUE[region[a]], ob = OPAQUE[region[b]], oc = OPAQUE[region[c]];
  ao[k] = oa && ob ? 0 : 3 - oa - ob - oc;
  let r = 0, g = 0, bl = 0, s = 0, n = 0, v;
  v = rgb[i]; r += v >> 8; g += (v >> 4) & 15; bl += v & 15; s += sky[i]; n++;
  if (!oa) { v = rgb[a]; r += v >> 8; g += (v >> 4) & 15; bl += v & 15; s += sky[a]; n++; }
  if (!ob) { v = rgb[b]; r += v >> 8; g += (v >> 4) & 15; bl += v & 15; s += sky[b]; n++; }
  if (!oc && !(oa && ob)) { v = rgb[c]; r += v >> 8; g += (v >> 4) & 15; bl += v & 15; s += sky[c]; n++; }
  const q = 17 / n;
  li[k] = (r * q) | ((g * q) << 8) | ((bl * q) << 16) | ((s * q) << 24);
}

const E = 0.0012; // quads overlap by a hair so greedy T-junctions never sparkle
const P = new Float32Array(3);
function emit(f, x, y, z, w, h, layer, flags) { // merged or single opaque face
  if (O.n + 4 > O.cap) O.grow();
  const ax = AX[f], u = UA[f], v = VA[f], flip = CCW[f];
  for (let q = 0; q < 4; q++) {
    const k = flip ? q : 3 - q;
    P[0] = x; P[1] = y; P[2] = z;
    P[ax] += f & 1 ? 0 : 1;
    P[u] += CU[k] ? w + E : -E; P[v] += CV[k] ? h + E : -E;
    O.vert(P[0], P[1], P[2], f | flags, layer, AOV[ao[k]], ao[k] * 85, li[k]);
  }
  const a = flip ? 0 : 3, b = flip ? 1 : 2, c = flip ? 2 : 1, d = flip ? 3 : 0;
  O.quad(ao[a] + ao[c] < ao[b] + ao[d]);
}

const mLay = new Int32Array(256 * 8), mLit = new Int32Array(256 * 8), mAo = new Uint8Array(256 * 8);

function opaque(yMin, yMax) {
  const lo = [0, yMin, 0], hi = [16, yMax + 1, 16], p = [0, 0, 0];
  for (let f = 0; f < 6; f++) {
    const ax = AX[f], u = UA[f], v = VA[f], U = hi[u] - lo[u], V = hi[v] - lo[v], tex = f === 2 ? 0 : f === 3 ? 2 : 1;
    for (let s = lo[ax]; s < hi[ax]; s++) {
      let cnt = 0;
      p[ax] = s;
      for (let b = 0; b < V; b++) for (let a = 0; a < U; a++) {
        p[u] = a + lo[u]; p[v] = b + lo[v];
        const m = b * U + a, i = p[1] * RA + (p[2] + 16) * RW + p[0] + 16, id = region[i];
        mLay[m] = -1;
        if (KIND[id] !== K_CUBE) continue;
        const j = i + N[f];
        if (p[1] + (f === 2 ? 1 : f === 3 ? -1 : 0) < 0) continue;
        const nb = region[j];
        if (OPAQUE[nb]) continue;
        corner(f, j, 0); corner(f, j, 1); corner(f, j, 2); corner(f, j, 3);
        const layer = TEX[id * 3 + tex], flags = FLAGS[id] | (FLUID[nb] === 1 ? FL_WET : 0);
        if (ao[0] === ao[1] && ao[1] === ao[2] && ao[2] === ao[3] && li[0] === li[1] && li[1] === li[2] && li[2] === li[3]) {
          mLay[m] = layer | (flags << 8); mLit[m] = li[0]; mAo[m] = ao[0]; cnt++;
        } else emit(f, p[0], p[1], p[2], 1, 1, layer, flags);
      }
      if (!cnt) continue;
      for (let b = 0; b < V; b++) for (let a = 0; a < U;) { // greedy merge of uniform faces
        const m = b * U + a, k = mLay[m];
        if (k < 0) { a++; continue; }
        const l = mLit[m], o = mAo[m];
        let w = 1, h = 1;
        while (a + w < U && mLay[m + w] === k && mLit[m + w] === l && mAo[m + w] === o) w++;
        grow: for (; b + h < V; h++) for (let q = 0; q < w; q++) { const t = m + h * U + q; if (mLay[t] !== k || mLit[t] !== l || mAo[t] !== o) break grow; }
        for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) mLay[m + y * U + q] = -1;
        p[u] = a + lo[u]; p[v] = b + lo[v]; p[ax] = s;
        ao.fill(o); li.fill(l);
        emit(f, p[0], p[1], p[2], w, h, k & 255, k >> 8);
        a += w;
      }
    }
  }
}

function box(id, x, y, z, i) { // small inset models (lanterns, spores)
  const b = BLOCKS[id].box, s = sky[i] * 17, c = rgb[i], l = ((c >> 8) * 17) | ((((c >> 4) & 15) * 17) << 8) | (((c & 15) * 17) << 16) | (s << 24), layer = TEX[id * 3];
  if (O.n + 24 > O.cap) O.grow();
  for (let f = 0; f < 6; f++) {
    const ax = AX[f], u = UA[f], v = VA[f];
    for (let q = 0; q < 4; q++) {
      const k = CCW[f] ? q : 3 - q;
      P[ax] = b[ax + (f & 1 ? 0 : 3)]; P[u] = b[u + (CU[k] ? 3 : 0)]; P[v] = b[v + (CV[k] ? 3 : 0)];
      O.vert(x + P[0], y + P[1], z + P[2], f | FLAGS[id], layer, 255, 255, l);
    }
    O.quad(false);
  }
}

function plant(type, layer, x, y, z, i, variant) {
  if ((fN + 1) * 4 > fPos.length) {
    const a = new Float32Array(fPos.length * 2), b = new Uint8Array(fPos.length * 2), c = new Uint8Array(fPos.length * 2);
    a.set(fPos); b.set(fDat); c.set(fLit); fPos = a; fDat = b; fLit = c;
  }
  const q = fN++ * 4, c = rgb[i];
  fPos[q] = x; fPos[q + 1] = y; fPos[q + 2] = z; fPos[q + 3] = variant;
  fDat[q] = layer; fDat[q + 1] = type; fDat[q + 2] = (variant * 255) | 0; fDat[q + 3] = 0;
  fLit[q] = (c >> 8) * 17; fLit[q + 1] = ((c >> 4) & 15) * 17; fLit[q + 2] = (c & 15) * 17; fLit[q + 3] = sky[i] * 17;
}

const solidAt = (i) => { const k = region[i]; return k !== 0 && (OPAQUE[k] || k === B.ICE) ? 1 : 0; };
// translucent kinds packed in dat.x above the face bits
const TK = (id) => (id === B.WATER ? 0 : id === B.WATERFALL ? 8 : id === B.ICE ? 16 : id === B.GLASS ? 24 : 32);

function translucent(id, x, y, z, i) {
  const water = id === B.WATER || id === B.WATERFALL, tk = TK(id), layer = TEX[id * 3];
  const above = region[i + RA], open = id === B.WATER && FLUID[above] !== 1, drop = open ? 0.14 : 0;
  for (let f = 0; f < 6; f++) {
    if (y === 0 && f === 3) continue;
    const j = i + N[f], nb = region[j];
    if (OPAQUE[nb] || nb === id || (water && FLUID[nb] === 1)) { if (!(f === 2 && open && nb === id)) continue; }
    if (W.n + 4 > W.cap) W.grow();
    const ax = AX[f], u = UA[f], v = VA[f];
    let depth = 0;
    if (water) { while (depth < 12 && y - depth > 0 && FLUID[region[i - depth * RA]] === 1) depth++; }
    for (let q = 0; q < 4; q++) {
      const k = CCW[f] ? q : 3 - q;
      P[0] = x; P[1] = y; P[2] = z; P[ax] += f & 1 ? 0 : 1; P[u] += CU[k]; P[v] += CV[k];
      let foam = 0;
      if (water && f === 2) { // shoreline foam where the surface vertex touches something solid
        const dx = CU[k] ? 1 : -1, dz = CV[k] ? RW : -RW;
        foam = solidAt(i + dx) || solidAt(i + dz) || solidAt(i + dx + dz) || region[i + dx] === B.WATERFALL || region[i + dz] === B.WATERFALL ? 255 : 0;
      } else if (water) foam = 60;
      corner(f, j, k);
      if (P[1] === y + 1) P[1] -= drop;
      if (!water) { P[ax] += f & 1 ? 0.001 : -0.001; }
      W.vert(P[0], P[1], P[2], f | tk, layer, foam, Math.min(255, depth * 21), li[k]);
    }
    W.quad(false);
  }
}

/** Particle / audio emitters derived from blocks so player edits get them for free. */
export const EMIT_FALL = 1, EMIT_PETAL = 2, EMIT_FIRE = 3, EMIT_GEYSER = 4, EMIT_SPORE = 5, EMIT_MAGMA = 6, EMIT_LIP = 7, EMIT_WAY = 8;

export function meshChunk(cx, cz, top, transfer) {
  O.reset(); W.reset(); fN = 0;
  const em = [];
  let yMin = CH, yMax = -1;
  const yTop = Math.min(CH - 2, top);
  for (let y = 0; y <= yTop; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const i = y * RA + (z + 16) * RW + x + 16, id = region[i];
    if (!id) continue;
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
    const k = KIND[id], X = cx * 16 + x, Z = cz * 16 + z;
    if (k === K_CUBE) {
      if (LEAF[id]) {
        const e = !OPAQUE[region[i + 1]] + !OPAQUE[region[i - 1]] + !OPAQUE[region[i + RA]] + !OPAQUE[region[i - RA]] + !OPAQUE[region[i + RW]] + !OPAQUE[region[i - RW]];
        if (e) {
          let b = i; // light from the brightest open neighbour
          for (let f = 0; f < 6; f++) if (sky[i + N[f]] > sky[b]) b = i + N[f];
          plant(3, LEAF[id], X + 0.5, y + 0.5, Z + 0.5, b, hash3(X, y, Z, 3));
          if (id === B.SAKURA_LEAVES && !region[i - RA] && hash3(X, y, Z, 5) < 0.035) em.push(EMIT_PETAL, X + 0.5, y, Z + 0.5);
        }
      } else if (id === B.MAGMA) { if (!region[i + RA] && hash3(X, y, Z, 5) < 0.07) em.push(EMIT_MAGMA, X + 0.5, y + 1, Z + 0.5); }
      else if (id === B.BRAZIER) { if (!OPAQUE[region[i + RA]]) em.push(EMIT_FIRE, X + 0.5, y + 1, Z + 0.5); }
      else if (id === B.GEYSER) { // a wide vent puffs once from its middle, not once per block
        const g = (o) => region[i + o] === B.GEYSER, nx = g(1) || g(-1), nz = g(RW) || g(-RW);
        if (!nx || !nz || (g(1) && g(-1) && g(RW) && g(-RW)) || (g(1) && g(RW) && !g(-1) && !g(-RW) && !g(2 + RW))) em.push(EMIT_GEYSER, X + 0.5, y + 1, Z + 0.5);
      }
    } else if (k === K_PLANT) {
      const v = hash3(X, y, Z, 3);
      plant(PLANT[id], TEX[id * 3], X + 0.5, y, Z + 0.5, i, v);
      if (id === B.HELD_BLOSSOM) em.push(EMIT_SPORE, X + 0.5, y + 0.6, Z + 0.5);
    } else if (k === K_BOX) { box(id, x, y, z, i); if (id === B.GLOW_SPORE) em.push(EMIT_SPORE, X + 0.5, y, Z + 0.5); }
    else if (k === K_TRANS) {
      translucent(id, x, y, z, i);
      if (id === B.WATERFALL) {
        const b = region[i - RA];
        if (b !== B.WATERFALL) em.push(EMIT_FALL, X + 0.5, y, Z + 0.5);
        else if (y === 5) em.push(EMIT_FALL, X + 0.5, y, Z + 0.5);
        if (region[i + RA] !== B.WATERFALL) em.push(EMIT_LIP, X + 0.5, y + 1, Z + 0.5);
      }
    }
  }
  if (yMax >= 0) opaque(yMin, yMax);
  // packed companion light for the main thread: sky << 4 | brightest block channel
  const light = new Uint8Array(CVOL);
  for (let y = 0; y < CH; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const i = y * RA + (z + 16) * RW + x + 16, c = rgb[i];
    light[(y << 8) | (z << 4) | x] = (sky[i] << 4) | Math.max(c >> 8, (c >> 4) & 15, c & 15);
  }
  transfer.push(light.buffer);
  const flora = fN ? { n: fN, pos: fPos.slice(0, fN * 4), dat: fDat.slice(0, fN * 4), lit: fLit.slice(0, fN * 4) } : null;
  if (flora) transfer.push(flora.pos.buffer, flora.dat.buffer, flora.lit.buffer);
  const emitters = em.length ? new Float32Array(em) : null;
  if (emitters) transfer.push(emitters.buffer);
  return { opaque: O.out(transfer, cx * 16, cz * 16), water: W.out(transfer, cx * 16, cz * 16), flora, emitters, light, yMin, yMax };
}

/** Distant tile: coarse cells, same vertex format, flat light, cheap AO from sky exposure. */
export function meshLod(cells, LN, LH, STEP_, transfer, ox, oz) {
  O.reset();
  const A = LN * LN, st = [1, A, LN], nn = [1, -1, A, -A, LN, -LN], full = LN - 2;
  const lo = [1, 1, 1], hi = [LN - 1, LH - 1, LN - 1], p = [0, 0, 0];
  const mask = new Int32Array(full * LH);
  for (let f = 0; f < 6; f++) {
    const ax = AX[f], u = UA[f], v = VA[f], U = hi[u] - lo[u], V = hi[v] - lo[v], tex = f === 2 ? 0 : f === 3 ? 2 : 1;
    for (let s = lo[ax]; s < hi[ax]; s++) {
      p[ax] = s; let cnt = 0;
      for (let b = 0; b < V; b++) for (let a = 0; a < U; a++) {
        p[u] = a + lo[u]; p[v] = b + lo[v];
        const i = p[1] * A + p[2] * LN + p[0], id = cells[i], m = b * U + a;
        if (!id || cells[i + nn[f]]) { mask[m] = -1; continue; }
        let shade = 3; // two coarse occlusion taps
        if (f !== 3) { if (p[1] + 2 < LH && cells[i + nn[f] + A]) shade--; if (p[1] + 4 < LH && cells[i + nn[f] + A * 3]) shade--; } else shade = 1;
        mask[m] = TEX[id * 3 + tex] | ((FLAGS[id] & ~FL_WET) << 8) | (shade << 16); cnt++;
      }
      if (!cnt) continue;
      for (let b = 0; b < V; b++) for (let a = 0; a < U;) {
        const m = b * U + a, k = mask[m];
        if (k < 0) { a++; continue; }
        let w = 1, h = 1;
        while (a + w < U && mask[m + w] === k) w++;
        grow: for (; b + h < V; h++) for (let q = 0; q < w; q++) if (mask[m + h * U + q] !== k) break grow;
        for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) mask[m + y * U + q] = -1;
        p[u] = a + lo[u]; p[v] = b + lo[v]; p[ax] = s;
        const sh = k >> 16; ao.fill(3); li.fill(([90, 130, 190, 255][sh] << 24) | 0);
        if (O.n + 4 > O.cap) O.grow();
        for (let q = 0; q < 4; q++) {
          const c = CCW[f] ? q : 3 - q;
          P[0] = p[0]; P[1] = p[1]; P[2] = p[2]; P[ax] += f & 1 ? 0 : 1; P[u] += CU[c] * w; P[v] += CV[c] * h;
          O.vert((P[0] - 1) * STEP_, P[1] * STEP_, (P[2] - 1) * STEP_, f | ((k >> 8) & 255), k & 255, 255, 255, li[c]);
        }
        O.quad(false);
        a += w;
      }
    }
  }
  return O.out(transfer, ox, oz);
}
