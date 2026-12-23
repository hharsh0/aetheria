// Deterministic floating-archipelago generator. Pure functions of (seed, x, z): any chunk can be
// built in isolation on any worker, and the main thread can query surfaces and landmarks.
import { B, CH, CW, KIND, K_AIR, K_PLANT, cidx } from './blocks.js';
import { Noise, hash3, mulberry } from './noise.js';
import * as Bd from './builders.js';
import * as Sites from './sites.js';

const TAU = Math.PI * 2;
export const SANCTUARY = 0, SAKURA = 1, SUNSTONE = 2, CRYSTAL = 3, OVERGROWTH = 4, FORGE = 5, FROST = 6;
const CELL = 124, ISLET = 46, CORE = 262;
export const LOD_SIZE = 64, LOD_STEP = 2;
const LN = LOD_SIZE / LOD_STEP + 2, LH = CH / LOD_STEP;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const terr = (h, s) => { const q = h / s, f = Math.floor(q); return (f + smooth(0.62, 1, q - f)) * s; };

const isAir = (id) => KIND[id] === K_AIR || KIND[id] === K_PLANT;

class ChunkStamp { // clipped voxel writer for one chunk
  bind(blocks, x0, z0) { this.b = blocks; this.x0 = x0; this.z0 = z0; this.w = CW; }
  set(x, y, z, id) {
    x -= this.x0; z -= this.z0;
    if (x < 0 || z < 0 || x > 15 || z > 15 || y < 1 || y >= CH - 1) return;
    this.b[cidx(x, y, z)] = id;
  }
  soft(x, y, z, id) {
    x -= this.x0; z -= this.z0;
    if (x < 0 || z < 0 || x > 15 || z > 15 || y < 1 || y >= CH - 1) return;
    const i = cidx(x, y, z);
    if (isAir(this.b[i])) this.b[i] = id;
  }
}
class LodStamp { // counts voxels per coarse cell so thin features do not bloat
  constructor() { this.n = new Uint8Array(LN * LN * LH); this.w = LOD_SIZE + 4; }
  bind(cells, x0, z0) { this.b = cells; this.x0 = x0 - LOD_STEP; this.z0 = z0 - LOD_STEP; this.n.fill(0); }
  set(x, y, z, id) {
    x = (x - this.x0) >> 1; z = (z - this.z0) >> 1; y >>= 1;
    if (x < 0 || z < 0 || x >= LN || z >= LN || y < 1 || y >= LH) return;
    const i = (y * LN + z) * LN + x;
    if (id === 0) return;
    if (KIND[id] === K_PLANT) return;
    if (++this.n[i] >= 3) this.b[i] = id;
  }
  soft(x, y, z, id) { this.set(x, y, z, id); }
}

export const GEN_VERSION = 2; // 1: first release. 2: the entrance gate frames the view instead of blocking it

export class WorldGen {
  static VERSION = GEN_VERSION;
  constructor(seed, { v = GEN_VERSION, journey = false } = {}) {
    this.seed = seed >>> 0; this.v = v; this.journey = journey;
    this.N = new Noise(this.seed); this.M = new Noise(this.seed ^ 0x5bd1e995);
    this.cells = new Map(); this.islets = new Map();
    this.top = 0; this.bot = 0; this.wat = 0; this.d = 0; this.rim = 0; this.lava = 0;
    this.st = new ChunkStamp(); this.lst = null;
    this.tmp = []; this.tmpS = [];
    this.waystones = []; this.portals = [];
    this.core = this.makeCore();
    for (const i of this.core) this.furnish(i);
    this.linkCore();
  }

  island(x, z, r, y, biome, id, o = {}) {
    return { x, z, r, y, biome, id, s: hash3(id, biome, 7, this.seed) * 900, depth: Math.min(y - 14, r * 0.92), pads: [], pond: null, streams: [], hollow: null, structs: null, ...o };
  }

  makeCore() {
    const j = (k, a) => (hash3(k, 1, 2, this.seed) - 0.5) * a; // landmarks shift a little per seed
    const I = (...a) => this.island(...a);
    return [
      I(0, 0, 48, 65, SANCTUARY, 1),
      I(12, 122, 60, 62, SAKURA, 2),
      I(134 + j(1, 14), -18 + j(2, 14), 54, 58, SUNSTONE, 3),
      I(-128 + j(3, 14), -62 + j(4, 14), 50, 60, CRYSTAL, 4),
      I(150 + j(5, 14), 130 + j(6, 14), 56, 60, OVERGROWTH, 5),
      I(-146 + j(7, 14), 96 + j(8, 14), 50, 54, FORGE, 6),
      I(26 + j(9, 14), -168 + j(10, 10), 56, 70, FROST, 7),
      I(45, 65, 15, 90, SAKURA, 8, { depth: 15, tier: 1 }),     // spill islet that feeds the spawn vista
      I(-84, 26, 11, 82, SAKURA, 9, { depth: 13, tier: 1 }),
      I(-58, -108, 14, 92, CRYSTAL, 10, { depth: 18, tier: 1 }),
      I(74, -92, 16, 90, SUNSTONE, 11, { depth: 18, tier: 1 }),
    ];
  }

  /** Ponds, streams, pads and structures. Called once per island, on demand. */
  furnish(I) {
    if (I.structs) return;
    I.structs = [];
    const r = mulberry((this.seed ^ Math.imul(I.id + 11, 2654435761)) >>> 0), S = I.structs, main = I.id < 100, T = (x, z) => this.surf(I, x, z);
    const put = (x, z, rad, fn) => S.push({ x: Math.round(x), z: Math.round(z), rad, fn });
    const pad = (x, z, rad, y) => { I.pads.push(x, z, rad, y); return y; };
    const polar = (a, d) => [Math.round(I.x + Math.cos(a) * d * I.r), Math.round(I.z + Math.sin(a) * d * I.r)];
    const seedOf = () => (r() * 1e9) | 0;
    const base = I.y;

    if (I.id === 1) {
      pad(0, 0, 33, base);
      put(0, 0, 34, (st) => Bd.temple(st, 0, base, 0, 5));
      put(-31 - 22, 0, 26, (st) => Bd.aqueduct(st, -32, base + 9, 0, 0, -1, 38, 11));
      put(31 + 22, 0, 26, (st) => Bd.aqueduct(st, 32, base + 9, 0, 0, 1, 38, 12));
      put(0, -31 - 18, 24, (st) => Bd.aqueduct(st, 0, base + 9, -32, 1, -1, 34, 13));
      for (const [x, z, d] of [[-13, 33, 1], [13, 33, 1]]) { pad(x, z, 4, base); put(x, z, 7, (st) => Bd.statue(st, x, base + 1, z, 3 + x, d)); }
      this.addWaystone(I, 25, -25, put, pad); this.addPortal(I, -26, 25, put, pad, 0);
      put(6, 58, 26, this.journey ? Sites.brokenBridge : (st) => Bd.skyBridge(st, 2, base, 37, 10, 63, 78));
      if (this.journey) Sites.furnishSanctuary(put);
      return;
    }
    if (I.id === 2) {
      // Hand-composed vista: terrace, giant sakura left, falls and pond right, torii path to the bridge
      pad(8, 84, 13, 64); pad(-17, 91, 9, 65); pad(12, 108, 8, 74); if (this.v > 1) pad(12, 105, 11, 74);
      I.pond = { x: 34, z: 80, r: 9, y: 63 };
      I.streams.push({ x: 34, z: 80, ux: 0.34, uz: -0.94, w: 2.2, y: 63 });
      put(-17, 91, 26, (st) => Bd.sakuraTree(st, -17, 66, 91, 4242, 1.05));
      if (this.v < 2) { put(9, 87, 9, (st) => Bd.torii(st, 9, 65, 86, 0, 4, 7)); put(9, 74, 9, (st) => Bd.torii(st, 9, 65, 74, 0, 3, 7)); } else put(12, 100, 9, (st) => Bd.torii(st, 12, 75, 100, 0, 9, 13));
      for (const [x, z] of this.v < 2 ? [[4, 93], [14, 93], [4, 80], [14, 80]] : [[4, 88], [20, 88]]) put(x, z, 2, (st) => Bd.stoneLantern(st, x, T(x, z) + 1, z));
      pad(-22, 134, 7, 66); put(-22, 134, 9, (st) => Bd.ruinedTower(st, -22, 67, 134, 3, 5, 19));
      this.addWaystone(I, 36, 142, put, pad); this.addPortal(I, -18, 108, put, pad, 1);
      if (this.v > 1) put(12, 93, 9, (st) => Sites.stairs(st));
      if (this.journey) Sites.furnishSakura(put, pad);
      for (const [x, z, k] of [[36, 124, 1], [2, 146, 2], [-28, 114, 3]]) if (!(this.journey && k === 2)) put(x, z, 14, (st) => Bd.sakuraTree(st, x, T(x, z) + 1, z, 77 + k, 0.62));
      put(44, 122, 9, (st) => Bd.mossyArch(st, 44, T(44, 122) + 1, 122, 9, 1));
      return;
    }
    if (I.id === 8) { I.pond = { x: 45, z: 66, r: 5.5, y: 91 }; I.streams.push({ x: 45, z: 66, ux: -0.7, uz: 0.714, w: 2.3, y: 91 }); put(51, 59, 12, (st) => Bd.sakuraTree(st, 51, T(51, 59) + 1, 59, 21, 0.5)); return; }

    const big = I.r > 34;
    const a0 = r() * TAU;
    switch (I.biome) {
      case SAKURA: {
        if (big) {
          const [px, pz] = polar(a0, 0.3); I.pond = { x: px, z: pz, r: 8 + r() * 4, y: base + 1 };
          I.streams.push({ x: px, z: pz, ux: Math.cos(a0), uz: Math.sin(a0), w: 2, y: base + 1 });
          const [gx, gz] = polar(a0 + 2.4, 0.4), gy = pad(gx, gz, 9, base + 3), sd = seedOf(); put(gx, gz, 24, (st) => Bd.sakuraTree(st, gx, gy + 1, gz, sd, 0.95));
          const [tx, tz] = polar(a0 + 4, 0.45), ty = pad(tx, tz, 6, base + 2), ax = r() < 0.5 ? 1 : 0; put(tx, tz, 9, (st) => Bd.torii(st, tx, ty + 1, tz, ax));
        } else { const sd = seedOf(); put(I.x | 0, I.z | 0, 13, (st) => Bd.sakuraTree(st, I.x | 0, T(I.x | 0, I.z | 0) + 1, I.z | 0, sd, 0.55)); }
        break;
      }
      case SUNSTONE: {
        const n = big ? 3 : 1;
        for (let k = 0; k < n; k++) { const a = a0 + k * 2.1, [px, pz] = polar(a, 0.45), y = base + [1, 5, 3][k]; if (!k) I.pond = { x: px, z: pz, r: big ? 9 : 5, y }; I.streams.push({ x: px, z: pz, ux: Math.cos(a), uz: Math.sin(a), w: big ? 2.6 : 1.6, y }); }
        if (big) { const [tx, tz] = polar(a0 + 1.1, 0.4), ty = pad(tx, tz, 7, base + 12), sd = seedOf(); put(tx, tz, 9, (st) => Bd.ruinedTower(st, tx, ty + 1, tz, sd % 7, 5, 22)); const [mx, mz] = polar(a0 + 3.2, 0.55); put(mx, mz, 9, (st) => Bd.mossyArch(st, mx, T(mx, mz) + 1, mz, sd)); }
        break;
      }
      case CRYSTAL: {
        const n = big ? 7 : 2;
        for (let k = 0; k < n; k++) { const [x, z] = polar(a0 + k * 2.4, big ? 0.15 + 0.6 * (k / n) : 0.3 * k), sd = seedOf(), s = big ? (k < 2 ? 2.1 : 1 + r() * 0.5) : 0.9; put(x, z, Math.ceil(17 * s), (st) => Bd.crystalCluster(st, x, T(x, z) + 1, z, sd, s, k % 2 ? B.AMETHYST : B.CYAN_CRYSTAL)); }
        if (big) { const [x, z] = polar(a0 + 1, 0.2), ax = r() < 0.5 ? 1 : 0; put(x, z, 13, (st) => Bd.runeRing(st, x, Math.min(108, base + 38), z, 10, ax)); }
        break;
      }
      case OVERGROWTH: {
        if (big) {
          I.hollow = { y: base - 13, r: I.r * 0.66, a: a0, sx: I.x + Math.cos(a0 + 2) * 12, sz: I.z + Math.sin(a0 + 2) * 12 };
          for (let k = 0; k < 9; k++) { const [x, z] = polar(a0 + k * 2.4, 0.1 + 0.42 * (k / 9)), sd = seedOf(); put(x, z, 9, (st) => { const f = this.cavity(I, x, z) ? this.cf : 0; if (f) Bd.giantMushroom(st, x, f + 1, z, sd, 0.95); }); }
          const [mx, mz] = polar(a0 + 3, 0.5), sd = seedOf(); put(mx, mz, 9, (st) => Bd.mossyArch(st, mx, T(mx, mz) + 1, mz, sd, 1));
        }
        for (let k = 0; k < (big ? 4 : 1); k++) { const [x, z] = polar(a0 + 1 + k * 1.7, big ? 0.62 : 0.1), sd = seedOf(); put(x, z, 12, (st) => Bd.oakTree(st, x, T(x, z) + 1, z, sd, big ? 1.1 : 0.7)); }
        break;
      }
      case FORGE: {
        for (let k = 0; k < (big ? 3 : 1); k++) { const a = a0 + k * 2.2; I.streams.push({ x: I.x, z: I.z, ux: Math.cos(a), uz: Math.sin(a), w: big ? 1.9 : 1.1, y: 0, magma: 1 }); }
        if (big) { const [x, z] = polar(a0 + 1.1, 0.62), y = pad(x, z, 6, base + 5), sd = seedOf(); put(x, z, 8, (st) => Bd.portalArch(st, x, y + 1, z, sd, 0)); }
        break;
      }
      case FROST: {
        if (big) {
          const [px, pz] = polar(a0, 0.4); I.pond = { x: px, z: pz, r: 13, y: base + 2, ice: 1 };
          for (let k = 0; k < 3; k++) { const [x, z] = polar(a0 + 1.4 + k * 1.6, 0.55), sd = seedOf(); put(x, z, 16, (st) => Bd.iceArch(st, x, T(x, z) + 1, z, sd, 8 + (k * 3) % 7)); }
        }
        const sd = seedOf(), [x, z] = polar(a0 + 3, 0.2); put(x, z, 16, (st) => Bd.crystalCluster(st, x, T(x, z) + 1, z, sd, big ? 1.1 : 0.6, B.CYAN_CRYSTAL));
        break;
      }
    }
    if (main && big && I.id <= 7) {
      if (I.biome === OVERGROWTH) { const h = I.hollow, x = Math.round(I.x), z = Math.round(I.z); h.pad = 1; const y = Math.round(h.y - 6); this.addWaystone(I, x, z, put, null, y); }
      else { const [x, z] = polar(a0 + (I.biome === FORGE ? 4.3 : 5), 0.62); this.addWaystone(I, x, z, put, pad); }
      if (I.biome === FORGE) { const [x, z] = polar(a0 + 1.1, 0.62); this.portals.push({ x, y: base + 6, z, axis: 0, island: I }); } else { const [x, z] = polar(a0 + 5.8, 0.55); this.addPortal(I, x, z, put, pad, 1); }
    }
  }

  addWaystone(I, x, z, put, pad, fy) {
    const y = fy ?? pad(x, z, 5, I.y + (I.biome === FORGE ? 5 : 3));
    put(x, z, 5, (st) => Bd.waystone(st, x, y + 1, z));
    this.waystones.push({ x: x + 0.5, y: y + 3, z: z + 0.5, biome: I.biome });
  }
  addPortal(I, x, z, put, pad, axis) {
    const y = pad(x, z, 6, I.y + 2);
    put(x, z, 7, (st) => Bd.portalArch(st, x, y + 1, z, x * 7 + z, axis));
    this.portals.push({ x, y: y + 1, z, axis, island: I });
  }
  linkCore() { this.portals.sort((a, b) => a.island.id - b.island.id); this.portals.forEach((p, i) => { p.to = (i * 3 + 2) % this.portals.length; if (p.to === i) p.to = (i + 1) % this.portals.length; }); }

  cellIsland(i, j) {
    const k = i * 100003 + j;
    let I = this.cells.get(k);
    if (I === undefined) {
      const h = (n) => hash3(i, j, n, this.seed), r = 26 + h(1) ** 1.4 * 34;
      const x = Math.round((i + 0.5 + (h(2) - 0.5) * 0.5) * CELL), z = Math.round((j + 0.5 + (h(3) - 0.5) * 0.5) * CELL);
      if (Math.hypot(x, z) < CORE || h(4) < 0.16) I = null;
      else { const b = 1 + Math.floor(clamp(this.N.n2(i * 0.37, j * 0.37) * 0.62 + 0.5 + (h(5) - 0.5) * 0.5, 0, 0.999) * 6); I = this.island(x, z, r, Math.round((b === FROST ? 66 : b === FORGE ? 48 : 46) + h(6) * 18), b, 1000 + (Math.abs(k) % 1e6)); }
      this.cells.set(k, I);
    }
    return I;
  }
  isletAt(i, j) {
    const k = i * 100003 + j;
    let I = this.islets.get(k);
    if (I === undefined) {
      const h = (n) => hash3(i, j, n + 40, this.seed), r = 5 + h(1) * 7, x = Math.round((i + 0.2 + h(2) * 0.6) * ISLET), z = Math.round((j + 0.2 + h(3) * 0.6) * ISLET);
      I = null;
      if (h(4) < 0.4) {
        let ok = true, near = SAKURA, nd = 1e9;
        for (const c of this.core) { const d = Math.hypot(c.x - x, c.z - z) - c.r; if (d < r + 7) ok = false; if (d < nd) { nd = d; near = c.biome; } }
        if (x > -30 && x < 60 && z > 44 && z < 110) ok = false; // keep the opening vista clear
        if (ok) I = this.island(x, z, r, Math.round(44 + h(5) * 46), near === SANCTUARY ? SAKURA : near, 5e6 + (Math.abs(k) % 1e6), { depth: r * 1.5, small: 1, structs: [] });
      }
      this.islets.set(k, I);
    }
    return I;
  }

  /** Collect islands whose bounds touch the rectangle. Returns a reused array. */
  near(x0, z0, x1, z1, out = this.tmp) {
    out.length = 0;
    const hit = (I, m) => { const R = I.r * 1.3 + m; return I.x + R > x0 && I.x - R < x1 && I.z + R > z0 && I.z - R < z1; };
    for (const I of this.core) if (hit(I, 26)) out.push(I);
    for (let i = Math.floor((x0 - 110) / CELL); i <= Math.floor((x1 + 110) / CELL); i++) for (let j = Math.floor((z0 - 110) / CELL); j <= Math.floor((z1 + 110) / CELL); j++) { const I = this.cellIsland(i, j); if (I && hit(I, 20)) { this.furnish(I); out.push(I); } }
    for (let i = Math.floor((x0 - 20) / ISLET); i <= Math.floor((x1 + 20) / ISLET); i++) for (let j = Math.floor((z0 - 20) / ISLET); j <= Math.floor((z1 + 20) / ISLET); j++) { const I = this.isletAt(i, j); if (I && hit(I, 2)) out.push(I); }
    return out;
  }

  height(I, x, z, m, d) {
    const N = this.N, e = Math.min(1, m * 4);
    if (I.small) return N.n2(x * 0.1, z * 0.1) * 1.2 * e;
    switch (I.biome) {
      case SANCTUARY: return e * (1.5 + N.fbm2(x * 0.03, z * 0.03, 2) * 2);
      case SAKURA: return terr(e * (3.2 + N.fbm2(x * 0.02 + I.s, z * 0.02, 3) * 9) * (I.tier ? 0.4 : 1), 3);
      case SUNSTONE: return terr(smooth(0, 0.75, m) * (13 + N.fbm2(x * 0.018 + I.s, z * 0.018, 2) * 13) * (I.tier ? 0.4 : 1), 4);
      case CRYSTAL: { const q = 1 - Math.abs(N.n2(x * 0.026 + I.s, z * 0.026)); return (q * q * q * 21 + N.fbm2(x * 0.08, z * 0.08, 2) * 3) * smooth(0, 0.45, m) * (I.tier ? 0.3 : 1); }
      case OVERGROWTH: return e * (4 + N.fbm2(x * 0.03 + I.s, z * 0.03, 3) * 6);
      case FORGE: { // basalt cone built from hexagonal columns
        const row = Math.floor(z / 2.6), ox = (row & 1) * 1.5, hx = (Math.floor((x + ox) / 3) + 0.5) * 3 - ox, hz = (row + 0.5) * 2.6;
        const q = clamp(Math.hypot(hx - I.x, hz - I.z) / I.r, 0, 1), c = q < 0.17 ? 0.17 : q;
        return Math.max(0, 27 * (1 - c) ** 2.3 + hash3(Math.round(hx * 2), row, 3, this.seed) * 4 * e - (q < 0.17 ? 5 : 0));
      }
      case FROST: { const q = 1 - Math.abs(N.n2(x * 0.02 + I.s, z * 0.02)); return (q * q * 20 + N.fbm2(x * 0.05, z * 0.05, 2) * 5) * smooth(0.02, 0.6, m) * (I.tier ? 0.35 : 1); }
    }
    return 0;
  }

  /** Column profile of island I at (x, z). Fills this.top/bot/wat/d; returns false when outside. */
  col(I, x, z) {
    const N = this.N, R = I.r, ox = x - I.x, oz = z - I.z;
    if (ox * ox + oz * oz > R * R * 1.7) return false;
    const f = I.small ? 0.09 : 0.02, wx = ox + N.n2(x * f + I.s, z * f) * R * 0.15, wz = oz + N.n2(x * f, z * f + I.s) * R * 0.15;
    const d = Math.sqrt(wx * wx + wz * wz) / R + N.n2(x * 0.055, z * 0.055 + I.s) * 0.07;
    if (d >= 1) return false;
    const m = 1 - d;
    let top = I.y + this.height(I, x, z, m, d) - (m < 0.07 ? (1 - m / 0.07) * 2.2 : 0);
    let wat = 0, lava = 0, rim = 0;
    const P = I.pads;
    for (let i = 0; i < P.length; i += 4) { const q = Math.hypot(x - P[i], z - P[i + 1]); if (q < P[i + 2] + 5) top += (P[i + 3] - top) * smooth(P[i + 2] + 5, P[i + 2], q); }
    const p = I.pond;
    if (p) {
      const q = Math.hypot(x - p.x, z - p.z) + N.n2(x * 0.12, z * 0.12) * 1.6;
      if (q < p.r) { top = p.y - 1 - Math.min(3, (p.r - q) * 0.7); wat = p.y; } else if (q < p.r + 4) { top = p.y + (top - p.y) * smooth(p.r + 1.5, p.r + 4, q); rim = q < p.r + 1.5 ? 1 : 0; }
    }
    for (const s of I.streams) {
      const t = (x - s.x) * s.ux + (z - s.z) * s.uz;
      if (t < 0) continue;
      const w = Math.abs((x - s.x) * -s.uz + (z - s.z) * s.ux + (s.magma ? Math.sin(t * 0.18) * 2 : 0));
      if (w > s.w + 3) continue;
      if (s.magma) { if (w < s.w && t > R * 0.05) lava = 1; continue; }
      if (s.end && t > s.end && w <= s.w + 0.5) return false;
      if (w <= s.w) { top = Math.min(p && Math.hypot(x - p.x, z - p.z) < p.r ? top : 1e3, s.y - 2); wat = s.y; } else if (!wat) { top = s.y + (top - s.y) * smooth(s.w + 0.8, s.w + 3, w); rim = w < s.w + 1.2 ? 1 : 0; }
    }
    const ridge = 1 - Math.abs(this.M.n2(x * 0.06, z * 0.06));
    let bot = I.y - 3 - I.depth * Math.pow(m, 0.8) * (0.5 + 0.5 * ridge * ridge);
    if (hash3(x, 0, z, 9) < 0.07) bot -= hash3(x, 1, z, 9) * 5 * m;
    if (bot > top - 2) bot = top - 2;
    this.top = Math.round(top); this.bot = Math.max(3, Math.round(bot)); this.wat = wat; this.d = d; this.rim = rim; this.lava = lava;
    return true;
  }

  surf(I, x, z) { return this.col(I, x, z) ? (this.wat && this.wat > this.top ? this.wat : this.top) : I.y; }

  /** Highest island surface at a column (terrain only), or -1. */
  surface(x, z) {
    let best = -1;
    for (const I of this.near(x, z, x + 1, z + 1, this.tmpS)) { this.prep(I); if (this.col(I, x, z) && this.top > best) { best = this.top; this.hitIsland = I; } }
    return best;
  }

  prep(I) { // resolve where each stream leaves the island so its fall can be placed
    if (I.ready) return;
    I.ready = 1;
    for (const s of I.streams) {
      let t = I.r * 0.2;
      while (t < I.r * 1.35 && this.col(I, Math.round(s.x + s.ux * t), Math.round(s.z + s.uz * t))) t += 0.5;
      s.end = t - 1;
      s.top = s.y;
      if (s.magma) { this.col(I, Math.round(s.x + s.ux * (t - 2)), Math.round(s.z + s.uz * (t - 2))); s.top = this.top; }
    }
  }

  cavity(I, x, z) {
    const h = I.hollow;
    if (!h) return false;
    const dx = x - I.x, dz = z - I.z, a = Math.atan2(dz, dx) - h.a, open = Math.max(0, Math.cos(a)) ** 10;
    const c = 1 - (dx * dx + dz * dz) / (h.r * h.r * (1 + open * 2.4)) + this.N.n2(x * 0.06, z * 0.06) * 0.16;
    if (c <= 0) return false;
    const q = Math.sqrt(c), lump = this.M.n2(x * 0.09, z * 0.09);
    this.cf = Math.round(h.y - 6 * Math.min(1, q * 1.6) + (dx * dx + dz * dz > 60 ? lump * 1.4 : 0)); this.cc = Math.round(h.y + 9 * q + lump * 2);
    return true;
  }

  terrain(I, x, y, z, top, bot) {
    // body material with strata, ores and biome accents
    const n = this.M.n2(x * 0.03, z * 0.03) * 3, band = ((y + n) | 0) % 9;
    const ore = I.small ? 0 : this.M.n3(x * 0.11, y * 0.11, z * 0.11);
    switch (I.biome) {
      case SUNSTONE: return band === 0 ? B.TRAVERTINE : ore > 0.78 ? B.GOLD : B.SUNSTONE;
      case CRYSTAL: return ore > 0.74 ? B.CYAN_CRYSTAL : ore < -0.76 ? B.AMETHYST : B.SLATE;
      case FORGE: return ore > 0.66 ? B.MAGMA_ROCK : ore < -0.8 ? B.OBSIDIAN : B.BASALT;
      case FROST: return ore > 0.72 ? B.CYAN_CRYSTAL : band === 1 ? B.ICE : band > 6 ? B.SLATE : B.SKYSTONE;
      case SANCTUARY: return band === 0 ? B.MARBLE : ore > 0.8 ? B.GOLD : B.SKYSTONE;
      case OVERGROWTH: return hash3(x, y, z, 2) < 0.2 ? B.MOSSY_COBBLE : ore > 0.8 ? B.AMETHYST : B.SKYSTONE;
      default: return band === 0 ? B.SLATE : ore > 0.8 ? B.AMETHYST : B.SKYSTONE;
    }
  }
  skin(I, x, z, k, top) { // k = depth below surface
    switch (I.biome) {
      case SANCTUARY: return k === 0 ? B.GRASS : k < 3 ? B.SOIL : 0;
      case SAKURA: return k === 0 ? (this.N.n2(x * 0.05, z * 0.05) > 0.1 ? B.SAKURA_GRASS : B.GRASS) : k < 4 ? B.SOIL : 0;
      case SUNSTONE: return this.M.n2(x * 0.04, z * 0.04) > -0.05 ? (k === 0 ? B.GOLD_GRASS : k < 3 ? B.SOIL : 0) : k === 0 ? B.TRAVERTINE : 0;
      case CRYSTAL: return k === 0 && this.M.n2(x * 0.07, z * 0.07) > 0.25 ? B.GRASS : 0;
      case OVERGROWTH: return k === 0 ? B.GRASS : k < 3 ? B.SOIL : 0;
      case FORGE: return k === 0 && this.M.n2(x * 0.09, z * 0.09) > 0.62 ? B.MAGMA_ROCK : 0;
      case FROST: return k < 2 ? B.SNOW : 0;
    }
    return 0;
  }
  flora(I, x, z) {
    const h = hash3(x, 5, z, this.seed), patch = this.N.n2(x * 0.07 + 40, z * 0.07);
    switch (I.biome) {
      case SAKURA: case SANCTUARY: return h < 0.26 + patch * 0.2 ? B.TALL_GRASS : h > 0.965 - Math.max(0, patch) * 0.16 ? (patch > 0.3 ? B.BLUEBELLS : B.FLOWERS) : 0;
      case SUNSTONE: return h < 0.3 + patch * 0.35 ? B.REEDS : h > 0.985 ? B.FLOWERS : 0;
      case OVERGROWTH: return h < 0.3 ? B.TALL_GRASS : h < 0.45 ? B.FERN : h > 0.975 ? B.GLOW_SHROOM : h > 0.965 ? B.HELD_BLOSSOM : 0;
      case CRYSTAL: return h < 0.1 ? B.BLUEBELLS : 0;
      case FROST: return h < 0.07 ? B.FROST_GRASS : 0;
    }
    return 0;
  }

  /** Trees on a jittered grid; deterministic so neighbouring chunks agree. */
  trees(st, x0, z0, w) {
    const G = 11, M = 13;
    for (let i = Math.floor((x0 - M) / G); i <= Math.floor((x0 + w + M) / G); i++) for (let j = Math.floor((z0 - M) / G); j <= Math.floor((z0 + w + M) / G); j++) {
      const x = Math.floor((i + hash3(i, 1, j, this.seed)) * G), z = Math.floor((j + hash3(i, 2, j, this.seed)) * G), p = hash3(i, 3, j, this.seed), sd = (hash3(i, 4, j, this.seed) * 1e9) | 0;
      const y = this.surface(x, z);
      if (y < 0) continue;
      const I = this.hitIsland;
      if (!this.col(I, x, z) || this.wat || this.lava || this.rim || this.d > 0.86) continue;
      let blocked = false;
      for (let q = 0; q < I.pads.length; q += 4) if (Math.hypot(x - I.pads[q], z - I.pads[q + 1]) < I.pads[q + 2] + 3) blocked = true;
      if (blocked || (I.id === 2 && ((x > -8 && x < 40 && z < 118) || (this.journey && Sites.treeFree(x, z))))) continue; // vista sightline
      const s = 0.42 + p * 0.5;
      switch (I.biome) {
        case SAKURA: if (p < 0.34) Bd.sakuraTree(st, x, y + 1, z, sd, 0.42 + p * 0.35); else if (p < 0.42) Bd.oakTree(st, x, y + 1, z, sd, 0.6); break;
        case SANCTUARY: if (p < 0.3 && Math.hypot(x, z) > 35) Bd.oakTree(st, x, y + 1, z, sd, 0.6); break;
        case SUNSTONE: if (p < 0.14) Bd.oakTree(st, x, y + 1, z, sd, 0.55); break;
        case OVERGROWTH: if (p < 0.4) Bd.oakTree(st, x, y + 1, z, sd, s + 0.25); else if (p < 0.5) Bd.giantMushroom(st, x, y + 1, z, sd, 0.7); break;
        case FROST: if (p < 0.42) Bd.pineTree(st, x, y + 1, z, sd, 0.6 + p); break;
        case CRYSTAL: if (p < 0.22) Bd.crystalCluster(st, x, y + 1, z, sd, 0.45); break;
      }
    }
  }

  structures(st, x0, z0, w, list) {
    for (const I of list) for (const s of I.structs) if (s.x + s.rad > x0 && s.x - s.rad < x0 + w && s.z + s.rad > z0 && s.z - s.rad < z0 + w) s.fn(st);
  }

  genChunk(cx, cz, blocks, biomes) {
    const x0 = cx * CW, z0 = cz * CW, list = this.near(x0, z0, x0 + 16, z0 + 16), seed = this.seed;
    blocks.fill(0); biomes.fill(SAKURA);
    if (!list.length) return false;
    for (const I of list) this.prep(I);
    let any = false;
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const X = x0 + x, Z = z0 + z, c = (z << 4) | x;
      for (const I of list) {
        if (!this.col(I, X, Z)) continue;
        any = true;
        biomes[c] = I.biome;
        const { top, bot, wat, lava, rim, d } = this, thick = top - bot, cav = this.cavity(I, X, Z);
        const cf = cav ? Math.max(bot + 2, this.cf) : 0, cc = cav ? Math.min(top - 4, this.cc) : 0;
        for (let y = bot; y <= top; y++) {
          let id = this.skin(I, X, Z, top - y, top) || this.terrain(I, X, y, Z, top, bot);
          if (cav && y >= cf && y < cc) id = y === cf ? B.GRASS : 0;
          else if (!cav && thick > 15 && y > bot + 3 && y < top - 5 && !wat && this.N.n3(X * 0.045, y * 0.075, Z * 0.045) > 0.52) id = 0;
          blocks[(y << 8) | c] = id;
        }
        if (cav && cc - cf > 3) {
          const h = hash3(X, 6, Z, seed);
          if (h < 0.2) blocks[((cf + 1) << 8) | c] = h < 0.05 ? B.GLOW_SHROOM : h < 0.07 ? B.HELD_BLOSSOM : B.FERN;
          if (h > 0.91) { const L = 2 + (h - 0.91) * 75, g = h > 0.975; for (let k = 0; k < L && cc - 1 - k > cf + 3; k++) blocks[((cc - 1 - k) << 8) | c] = g ? B.GLOW_VINE : B.VINE; if (h > 0.992) blocks[(Math.max(cf + 4, (cc - 2 - L) | 0) << 8) | c] = B.GLOW_SPORE; }
          const sk = Math.hypot(X - I.hollow.sx, Z - I.hollow.sz);
          if (sk < 5) for (let y = cc; y <= top; y++) blocks[(y << 8) | c] = 0; // skylight
        }
        if (lava) { blocks[(top << 8) | c] = B.MAGMA; if (top > 1) blocks[((top - 1) << 8) | c] = B.MAGMA_ROCK; }
        else if (I.biome === FORGE && !I.small && Math.hypot(X - I.x, Z - I.z) < I.r * 0.165) for (let y = top; y < top + 3; y++) blocks[(y << 8) | c] = B.MAGMA;
        if (wat && wat > top) {
          const bed = I.biome === SUNSTONE ? B.TRAVERTINE : I.biome === FROST ? B.SLATE : B.SAND;
          blocks[(top << 8) | c] = bed;
          for (let y = top + 1; y <= wat; y++) blocks[(y << 8) | c] = I.pond && I.pond.ice && y === wat ? B.ICE : B.WATER;
        } else if (rim) { const h = hash3(X, 3, Z, seed); blocks[(top << 8) | c] = I.biome === SUNSTONE ? B.TRAVERTINE : h < 0.35 ? B.MOSSY_COBBLE : h < 0.6 ? B.SAND : I.biome === FROST ? B.SNOW : B.GRASS; if (h > 0.8 && I.biome !== FROST) blocks[((top + 1) << 8) | c] = B.REEDS; }
        else if (!lava) {
          const surf = blocks[(top << 8) | c];
          if (I.biome === SUNSTONE && !I.small && d < 0.8 && this.M.n2(X * 0.05 + 9, Z * 0.05) > 0.42 && surf) { // stepped travertine pools
            const e = this.top; let flat = true;
            for (let q = 0; q < 4 && flat; q++) flat = this.col(I, X + (q === 0) - (q === 1), Z + (q === 2) - (q === 3)) && this.top >= e && !this.wat;
            blocks[(e << 8) | c] = flat ? B.WATER : B.TRAVERTINE; blocks[((e - 1) << 8) | c] = B.TRAVERTINE;
          } else if (surf === B.GRASS || surf === B.SAKURA_GRASS || surf === B.GOLD_GRASS || surf === B.SNOW) { const f = this.flora(I, X, Z); if (f) blocks[((top + 1) << 8) | c] = f; }
        }
        // dressing on the underside
        const h = hash3(X, 8, Z, seed);
        if (bot > 8 && blocks[((bot - 1) << 8) | c] === 0) {
          if (I.biome === CRYSTAL && h < 0.03) for (let k = 1; k < 3 + h * 130; k++) blocks[((bot - k) << 8) | c] = h < 0.015 ? B.AMETHYST : B.CYAN_CRYSTAL;
          else if (I.biome === FROST && h < 0.09) for (let k = 1; k < 2 + h * 50; k++) blocks[((bot - k) << 8) | c] = B.ICE;
          else if (I.biome !== FORGE && I.biome !== SUNSTONE && I.biome !== CRYSTAL && I.biome !== FROST && h < 0.13) { const g = I.biome === OVERGROWTH ? h < 0.03 : h < 0.006; for (let k = 1; k < 2 + ((h * 997) % 1) * 8 && bot - k > 4; k++) blocks[((bot - k) << 8) | c] = g ? B.GLOW_VINE : B.VINE; }
        }
      }
    }
    const st = this.st; st.bind(blocks, x0, z0);
    this.trees(st, x0, z0, 16);
    this.structures(st, x0, z0, 16, this.near(x0, z0, x0 + 16, z0 + 16));
    this.falls(blocks, x0, z0);
    return true;
  }

  falls(blocks, x0, z0) {
    for (const I of this.near(x0, z0, x0 + 16, z0 + 16)) for (const s of I.streams) {
      const ex = s.x + s.ux * s.end, ez = s.z + s.uz * s.end;
      if (ex < x0 - 9 || ex > x0 + 25 || ez < z0 - 9 || ez > z0 + 25) continue;
      for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
        const X = x0 + x, Z = z0 + z, t = (X - s.x) * s.ux + (Z - s.z) * s.uz, w = Math.abs((X - s.x) * -s.uz + (Z - s.z) * s.ux + (s.magma ? Math.sin(t * 0.18) * 2 : 0));
        if (w > s.w || t < s.end - 9 || t > s.end + 1.6) continue;
        const c = (z << 4) | x;
        if (this.col(I, X, Z)) continue;
        for (let y = s.top; y > 3; y--) { const i = (y << 8) | c, b = blocks[i]; if (b && KIND[b] !== K_PLANT) break; blocks[i] = s.magma ? B.MAGMA : B.WATERFALL; }
      }
    }
  }

  /** Coarse 2-block voxel tile for distant islands (64x64 footprint + 1 cell border). */
  genLod(tx, tz, cells) {
    const x0 = tx * LOD_SIZE, z0 = tz * LOD_SIZE, list = this.near(x0 - 2, z0 - 2, x0 + 66, z0 + 66).slice();
    cells.fill(0);
    if (!list.length) return false;
    let any = false;
    for (const I of list) this.prep(I);
    for (let k = 0; k < LN; k++) for (let i = 0; i < LN; i++) {
      const X = x0 + (i - 1) * 2 + 1, Z = z0 + (k - 1) * 2 + 1, c = k * LN + i;
      for (const I of list) {
        if (!this.col(I, X, Z)) continue;
        any = true;
        const { top, bot, wat, lava } = this, cav = this.cavity(I, X, Z), cf = this.cf, cc = Math.min(top - 4, this.cc);
        for (let y = bot >> 1; y <= top >> 1; y++) {
          const Y = Math.min(top, y * 2 + 1);
          if (cav && Y > cf && Y < cc) continue;
          cells[y * LN * LN + c] = y === top >> 1 ? (lava ? B.MAGMA : wat ? (I.pond && I.pond.ice ? B.ICE : B.WATER) : this.skin(I, X, Z, 0, top) || this.terrain(I, X, Y, Z, top, bot)) : this.skin(I, X, Z, Math.max(1, top - Y), top) || this.terrain(I, X, Y, Z, top, bot);
        }
        if (I.biome === FORGE && !I.small && Math.hypot(X - I.x, Z - I.z) < I.r * 0.165) cells[((top >> 1) + 1) * LN * LN + c] = B.MAGMA;
      }
      for (const I of list) for (const s of I.streams) {
        const t = (X - s.x) * s.ux + (Z - s.z) * s.uz, w = Math.abs((X - s.x) * -s.uz + (Z - s.z) * s.ux);
        if (w > s.w || t < s.end - 1 || t > s.end + 1.6) continue;
        for (let y = s.top >> 1; y > 2; y--) { const q = y * LN * LN + c; if (cells[q]) break; cells[q] = s.magma ? B.MAGMA : B.WATERFALL; }
      }
    }
    if (!this.lst) this.lst = new LodStamp();
    this.lst.bind(cells, x0, z0);
    this.trees(this.lst, x0, z0, LOD_SIZE);
    this.structures(this.lst, x0, z0, LOD_SIZE, list);
    return any;
  }
}
export const LOD_N = LN, LOD_H = LH;
