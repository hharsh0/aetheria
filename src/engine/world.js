// Chunk store, streaming scheduler, worker pool, edits, and GPU upload budgeting.
import EngineWorker from '../worker/worker.js?worker&inline';
import { ATTEN, B, CAREA, CH, CVOL, EMIT, KIND, K_PLANT, SOLID, ckey } from '../shared/blocks.js';
import { LOD_SIZE, WorldGen } from '../shared/gen.js';

const S_GEN = 1, S_READY = 2;

class Chunk {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz; this.key = ckey(cx, cz); this.state = S_GEN;
    this.blocks = null; this.light = null; this.biomes = null;
    this.ver = 0; this.sent = -1; this.meshed = false; this.dirty = true; this.urgent = false;
    this.opaque = null; this.water = null; this.flora = null; this.emitters = null; this.yMin = 0; this.yMax = 0;
  }
}

export class World {
  constructor(seed, arenas, opts) {
    this.arenas = arenas; this.sorted = []; // chunks near -> far
    this.lodList = [];
    this.chunks = new Map(); this.lods = new Map(); this.edits = new Map();
    this.radius = 8; this.lodRadius = 6; this.uploads = 3;
    this.epoch = 0; this.floraVersion = 0; this.shadowVersion = 0;
    this.results = []; this.freeBufs = []; this.inflight = 0; this.pending = 0;
    this.pcx = 1e9; this.pcz = 1e9; this.ring = 0; this.nearReady = 0;
    this.onEdit = null;
    const n = Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 2));
    this.pool = [];
    for (let i = 0; i < n; i++) {
      const w = new EngineWorker(); w.load = 0;
      w.onmessage = (e) => { w.load--; this.inflight--; this.receive(e.data); };
      w.onerror = (e) => { console.error('worker error', e.message); w.load = Math.max(0, w.load - 1); this.inflight = Math.max(0, this.inflight - 1); };
      this.pool.push(w);
    }
    this.buildSpiral(24);
    this.reset(seed, opts);
  }

  /** opts: { v: generator version, journey: include story sites } */
  reset(seed, opts = {}) {
    this.epoch++; this.seed = seed; this.guard = null;
    for (const c of this.chunks.values()) this.drop(c);
    for (const t of this.lods.values()) this.dropLod(t);
    this.chunks.clear(); this.lods.clear(); this.edits.clear(); this.results.length = 0;
    this.gen = new WorldGen(seed, opts); this.genVersion = this.gen.v; this.nearReady = 0;
    for (const w of this.pool) w.postMessage({ type: 'init', seed, opts });
    this.pcx = 1e9; this.floraVersion++; this.shadowVersion++;
  }

  buildSpiral(R) {
    const a = [];
    for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) if (x * x + z * z <= R * R) a.push([x, z, x * x + z * z]);
    a.sort((p, q) => p[2] - q[2]);
    this.spiral = new Int16Array(a.length * 2); this.spiralD = new Float32Array(a.length);
    a.forEach((p, i) => { this.spiral[i * 2] = p[0]; this.spiral[i * 2 + 1] = p[1]; this.spiralD[i] = Math.sqrt(p[2]); });
  }

  // ---- queries ------------------------------------------------------------
  chunkAt(x, z) { return this.chunks.get(ckey(x >> 4, z >> 4)); }
  get(x, y, z) {
    if (y < 0 || y >= CH) return 0;
    const c = this.chunks.get(ckey(x >> 4, z >> 4));
    return c && c.blocks ? c.blocks[(y << 8) | ((z & 15) << 4) | (x & 15)] : 0;
  }
  solid(x, y, z) { return SOLID[this.get(x, y, z)] === 1; }
  loaded(x, z) { const c = this.chunkAt(x, z); return !!(c && c.blocks); }
  meshedAt(x, z) { const c = this.chunkAt(x, z); return !!(c && c.meshed); }
  /** packed sky<<4 | block light at a cell; full sky when unknown */
  lightAt(x, y, z) {
    if (y >= CH || y < 0) return 0xf0;
    const c = this.chunks.get(ckey(x >> 4, z >> 4));
    return c && c.light ? c.light[(y << 8) | ((z & 15) << 4) | (x & 15)] : 0xf0;
  }
  biomeAt(x, z) { const c = this.chunkAt(x, z); return c && c.biomes ? c.biomes[((z & 15) << 4) | (x & 15)] : 1; }

  // ---- edits --------------------------------------------------------------
  set(x, y, z, id) {
    if (y < 1 || y >= CH - 1) return false;
    const c = this.chunkAt(x, z);
    if (!c || !c.blocks) return false;
    const i = (y << 8) | ((z & 15) << 4) | (x & 15), old = c.blocks[i];
    if (old === id || old === B.WAYSTONE) return false;
    if (this.guard && !this.guard(x, y, z, id, old)) return false;
    c.blocks[i] = id;
    let e = this.edits.get(c.key);
    if (!e) this.edits.set(c.key, e = new Map());
    e.set(i, id);
    // plants standing on a removed block go with it
    if (!SOLID[id] && KIND[id] !== K_PLANT) { const up = this.get(x, y + 1, z); if (KIND[up] === K_PLANT && up !== B.VINE && up !== B.GLOW_VINE) this.set(x, y + 1, z, 0); }
    const lightChange = ATTEN[old] !== ATTEN[id] || EMIT[old] !== EMIT[id], lx = x & 15, lz = z & 15;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const near = (dx === 0 || (dx < 0 ? lx === 0 : lx === 15)) && (dz === 0 || (dz < 0 ? lz === 0 : lz === 15));
      if (near || lightChange) this.touch(c.cx + dx, c.cz + dz, near);
    }
    if (this.onEdit) this.onEdit(x, y, z, id, old);
    return true;
  }
  /** Was this cell changed by the player (or the story)? */
  edited(x, y, z) { const m = this.edits.get(ckey(x >> 4, z >> 4)); return !!m && m.has((y << 8) | ((z & 15) << 4) | (x & 15)); }
  /** Put the generated blocks back inside a box and forget the edits there. */
  revertBox(x0, y0, z0, x1, y1, z1) {
    const bl = new Uint8Array(CVOL), bi = new Uint8Array(CAREA);
    for (let cx = x0 >> 4; cx <= x1 >> 4; cx++) for (let cz = z0 >> 4; cz <= z1 >> 4; cz++) {
      const m = this.edits.get(ckey(cx, cz)); if (!m) continue; this.gen.genChunk(cx, cz, bl, bi);
      for (const i of [...m.keys()]) { const x = cx * 16 + (i & 15), z = cz * 16 + ((i >> 4) & 15), y = i >> 8; if (x < x0 || x > x1 || y < y0 || y > y1 || z < z0 || z > z1) continue; this.set(x, y, z, bl[i]); m.delete(i); }
    }
  }
  touch(cx, cz, urgent) {
    const c = this.chunks.get(ckey(cx, cz));
    if (!c || !c.blocks) return;
    c.ver++; c.dirty = true; if (urgent) c.urgent = true; else c.lazyAt = performance.now() + 140;
    this.anyDirty = true;
  }

  // ---- streaming ----------------------------------------------------------
  post(msg, transfer) {
    let w = this.pool[0];
    for (let i = 1; i < this.pool.length; i++) if (this.pool[i].load < w.load) w = this.pool[i];
    w.load++; this.inflight++;
    w.postMessage(msg, transfer || []);
  }

  neighboursReady(cx, cz) {
    for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) { const c = this.chunks.get(ckey(cx + x, cz + z)); if (!c || !c.blocks) return false; }
    return true;
  }

  sendMesh(c) {
    const buf = this.freeBufs.pop() || new Uint8Array(CVOL * 9);
    for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) buf.set(this.chunks.get(ckey(c.cx + x - 1, c.cz + z - 1)).blocks, (z * 3 + x) * CVOL);
    c.sent = c.ver; c.dirty = false; const u = c.urgent; c.urgent = false;
    this.post({ type: 'mesh', cx: c.cx, cz: c.cz, ver: c.ver, epoch: this.epoch, urgent: u, buf }, [buf.buffer]);
  }

  update(px, pz) {
    const cx = Math.floor(px / 16), cz = Math.floor(pz / 16), R = this.radius, budget = this.pool.length * 3;
    if (cx !== this.pcx || cz !== this.pcz) { this.pcx = cx; this.pcz = cz; this.unload(); this.settled = false; }
    this.applyResults();
    const now = performance.now();
    if (this.settled && !this.anyDirty) { this.updateLod(budget); return; }
    // concentric spiral: request generation, then meshing once neighbours exist
    let wait = 0, stillDirty = false, near = true, nearR = 0;
    for (let i = 0; i < this.spiralD.length; i++) {
      const d = this.spiralD[i];
      if (d > R + 1.5) break;
      const x = cx + this.spiral[i * 2], z = cz + this.spiral[i * 2 + 1];
      let c = this.chunks.get(ckey(x, z));
      if (!c) {
        wait++; near = false;
        if (this.inflight < budget) { c = new Chunk(x, z); this.chunks.set(c.key, c); this.post({ type: 'gen', cx: x, cz: z, epoch: this.epoch }); }
        continue;
      }
      if (!c.blocks) { wait++; near = false; continue; }
      if (d > R) continue;
      if (c.dirty) {
        if (c.meshed) stillDirty = true; else wait++;
        const ok = c.urgent || (this.inflight < budget && (!c.meshed || now >= (c.lazyAt || 0)));
        if (ok && this.neighboursReady(x, z)) this.sendMesh(c);
      }
      if (!c.meshed) { near = false; wait++; }
      if (near) nearR = d;
    }
    this.nearReady = nearR; this.pending = wait; this.anyDirty = stillDirty;
    this.settled = wait === 0;
    if (wait === 0) this.nearReady = R;
    this.updateLod(budget);
  }

  updateLod(budget) {
    const L = this.lodRadius, tx = Math.floor((this.pcx * 16 + 8) / LOD_SIZE), tz = Math.floor((this.pcz * 16 + 8) / LOD_SIZE);
    if (this.inflight >= budget || (this.nearReady < Math.min(4, this.radius) && this.pending)) return;
    for (let i = 0; i < this.spiralD.length; i++) {
      if (this.spiralD[i] > L) break;
      const x = tx + this.spiral[i * 2], z = tz + this.spiral[i * 2 + 1], k = ckey(x, z);
      if (this.lods.has(k)) continue;
      this.lods.set(k, { tx: x, tz: z, mesh: null, done: false });
      this.post({ type: 'lod', tx: x, tz: z, epoch: this.epoch });
      if (this.inflight >= budget) break;
    }
  }

  unload() {
    const lim = this.radius + 3;
    for (const c of this.chunks.values()) if (Math.hypot(c.cx - this.pcx, c.cz - this.pcz) > lim) { this.drop(c); this.chunks.delete(c.key); }
    const tx = Math.floor((this.pcx * 16 + 8) / LOD_SIZE), tz = Math.floor((this.pcz * 16 + 8) / LOD_SIZE);
    for (const [k, t] of this.lods) if (Math.hypot(t.tx - tx, t.tz - tz) > this.lodRadius + 1.5) { this.dropLod(t); this.lods.delete(k); }
  }
  drop(c) { c.opaque = this.arenas.opaque.remove(c.opaque); c.water = this.arenas.water.remove(c.water); this.listDirty = true; if (c.flora) this.floraVersion++; c.flora = null; c.emitters = null; c.meshed = false; }
  dropLod(t) { t.mesh = this.arenas.lod.remove(t.mesh); this.listDirty = true; }

  receive(m) {
    if (m.type === 'mesh') this.freeBufs.length < 16 && this.freeBufs.push(m.buf);
    if (m.epoch !== this.epoch) return;
    if (m.type === 'gen') {
      const c = this.chunks.get(ckey(m.cx, m.cz));
      if (!c) return;
      c.blocks = m.blocks; c.biomes = m.biomes; c.state = S_READY;
      const e = this.edits.get(c.key);
      if (e) for (const [i, id] of e) c.blocks[i] = id;
      return;
    }
    if (m.type === 'mesh' && m.urgent) this.results.unshift(m); else this.results.push(m);
  }

  applyResults() {
    let n = this.uploads;
    while (this.results.length && (n > 0 || this.results[0].urgent)) {
      const m = this.results.shift();
      if (m.type === 'lod') {
        const t = this.lods.get(ckey(m.tx, m.tz));
        if (!t) continue;
        t.done = true;
        if (m.mesh) { t.mesh = this.build(this.arenas.lod, m.mesh, m.tx * LOD_SIZE, m.tz * LOD_SIZE, LOD_SIZE, 0, CH); n--; }
        continue;
      }
      const c = this.chunks.get(ckey(m.cx, m.cz));
      if (!c || !c.blocks) continue;
      const first = !c.meshed;
      c.opaque = this.arenas.opaque.remove(c.opaque); c.water = this.arenas.water.remove(c.water);
      c.light = m.light; c.yMin = m.yMin; c.yMax = m.yMax;
      if (m.opaque) c.opaque = this.build(this.arenas.opaque, m.opaque, c.cx * 16, c.cz * 16, 16, m.yMin, m.yMax + 1);
      if (m.water) c.water = this.build(this.arenas.water, m.water, c.cx * 16, c.cz * 16, 16, m.yMin, m.yMax + 1);
      if (m.flora || c.flora) this.floraVersion++;
      c.flora = m.flora; c.emitters = m.emitters; c.meshed = true;
      if (m.opaque || !first) this.shadowVersion++;
      if (m.opaque || m.water) n--;
    }
  }

  build(arena, d, x, z, size, y0, y1) {
    const h = size / 2; this.listDirty = true;
    return arena.add(d, x + h, (y0 + y1) / 2, z + h, Math.hypot(h, h, (y1 - y0) / 2) + 1);
  }

  /** Near-to-far chunk list, rebuilt only when chunks or the player's cell change. */
  ordered() {
    if (!this.listDirty && this.sx === this.pcx && this.sz === this.pcz) return this.sorted;
    this.listDirty = false; this.sx = this.pcx; this.sz = this.pcz; this.sorted.length = 0; this.lodList.length = 0;
    for (const c of this.chunks.values()) if (c.opaque || c.water || c.flora) { c.dist = Math.hypot(c.cx - this.pcx, c.cz - this.pcz); this.sorted.push(c); }
    this.sorted.sort((a, b) => a.dist - b.dist);
    for (const t of this.lods.values()) if (t.mesh) { t.dist = Math.hypot(t.tx * 4 + 1.5 - this.pcx, t.tz * 4 + 1.5 - this.pcz); this.lodList.push(t); }
    this.lodList.sort((a, b) => a.dist - b.dist);
    return this.sorted;
  }
}
export { CAREA };
