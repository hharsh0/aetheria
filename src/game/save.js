// Worlds: five slots in localStorage, plus export/import as a file. Only player-modified voxels are
// stored (run-length + varint packed), so a heavily built world is still a few kilobytes.
import { BLOCK_COUNT, CVOL } from '../shared/blocks.js';
import { GEN_VERSION } from '../shared/gen.js';

const V1 = 'aetheria.save.v1', SLOT = 'aetheria.world.', LAST = 'aetheria.last', SET = 'aetheria.settings.v1';
export const SLOTS = 5, MAX_FILE = 8e6, SAVE_VERSION = 2;

// ---- voxel edits ----
export function encodeEdits(edits) {
  const out = [], vi = (n) => { while (n > 127) { out.push((n & 127) | 128); n >>>= 7; } out.push(n); };
  let chunks = 0; for (const m of edits.values()) if (m.size) chunks++; vi(chunks);
  for (const [key, m] of edits) {
    if (!m.size) continue;
    const a = [...m.keys()].sort((p, q) => p - q), runs = []; for (let i = 0; i < a.length;) { let j = i + 1; const id = m.get(a[i]); while (j < a.length && a[j] === a[j - 1] + 1 && m.get(a[j]) === id) j++; runs.push(a[i], j - i, id); i = j; }
    vi(Math.floor(key / 65536)); vi(key % 65536); vi(runs.length / 3); let prev = 0; for (let i = 0; i < runs.length; i += 3) { vi(runs[i] - prev); vi(runs[i + 1]); out.push(runs[i + 2]); prev = runs[i] + runs[i + 1]; }
  }
  let s = ''; const u = Uint8Array.from(out); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s);
}
/** Throws on anything malformed: files can come from other people, so every count and id is bounded. */
export function decodeEdits(b64) {
  const s = atob(b64); let p = 0;
  const by = () => { if (p >= s.length) throw new Error('truncated edits'); return s.charCodeAt(p++); };
  const vi = () => { let n = 0, k = 0, b; do { b = by(); n |= (b & 127) << k; k += 7; } while (b & 128 && k < 35); return n >>> 0; };
  const e = new Map();
  for (let c = vi(); c > 0; c--) {
    const hi = vi(), lo = vi(); if (hi > 65535 || lo > 65535) throw new Error('bad chunk');
    const m = new Map(); let pos = 0;
    for (let r = vi(); r > 0; r--) { pos += vi(); const n = vi(), id = by(); if (!n || pos + n > CVOL || id >= BLOCK_COUNT) throw new Error('bad run'); for (let i = 0; i < n; i++) m.set(pos++, id); }
    e.set(hi * 65536 + lo, m);
  }
  return e;
}

// ---- validation ----
const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const int = (v, lo, hi, d) => Math.round(num(v, lo, hi, d));
const text = (v, n, d) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : d);
/** Rebuild a world record field by field; unknown or hostile fields never reach the game. */
export function cleanWorld(d) {
  if (!d || typeof d !== 'object' || typeof d.edits !== 'string') throw new Error('not a world');
  if (num(d.v, 1, 99, 0) > SAVE_VERSION) throw new Error('newer');
  decodeEdits(d.edits);
  const p = Array.isArray(d.pos) ? d.pos : [], l = Array.isArray(d.look) ? d.look : [], seed = text(d.seed, 32, 'aetheria'), now = Date.now();
  return {
    v: SAVE_VERSION, gen: int(d.gen, 1, GEN_VERSION, 1), mode: d.mode === 'journey' ? 'journey' : 'creative', name: text(d.name, 40, seed), seed,
    created: num(d.created, 0, 1e14, now), saved: num(d.saved, 0, 1e14, now), played: num(d.played, 0, 1e9, 0),
    thumb: typeof d.thumb === 'string' && d.thumb.length < 60000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(d.thumb) ? d.thumb : '',
    pos: [num(p[0], -5e5, 5e5, 12.5), num(p[1], 1, 220, 80), num(p[2], -5e5, 5e5, 103.5)], look: [num(l[0], -1e6, 1e6, 0), num(l[1], -1.55, 1.55, 0)],
    phase: int(d.phase, 0, 4, 0), awake: Array.isArray(d.awake) ? [...new Set(d.awake.filter((i) => Number.isInteger(i) && i >= 0 && i < 7))] : [],
    bar: Array.isArray(d.bar) ? d.bar.slice(0, 9).filter((i) => Number.isInteger(i) && i > 0 && i < BLOCK_COUNT) : [], slot: int(d.slot, 0, 8, 0), fly: !!d.fly,
    edits: d.edits, journey: d.mode === 'journey' && d.journey && typeof d.journey === 'object' ? d.journey : null,
  };
}

export class Save {
  constructor(G) { this.G = G; this.timer = 0; this.dirty = false; this.slot = -1; this.created = 0; this.played = 0; this.name = ''; this.thumb = ''; this.failed = false; Save.migrate(); }

  // ---- storage ----
  static migrate() { // bring the old single save in as the first world; the original key is left untouched as a backup
    try { const s = localStorage.getItem(V1); if (!s || localStorage.getItem(V1 + '.moved')) return; for (let i = 0; i < SLOTS; i++) if (!localStorage.getItem(SLOT + i)) { localStorage.setItem(SLOT + i, JSON.stringify(cleanWorld(JSON.parse(s)))); localStorage.setItem(LAST, i); localStorage.setItem(V1 + '.moved', '1'); return; } } catch (e) { console.info('old save not imported:', e.message); }
  }
  static read(i) { try { const s = localStorage.getItem(SLOT + i); return s ? cleanWorld(JSON.parse(s)) : null; } catch { return null; } }
  /** Slot summaries for menus. `broken` marks data that exists but cannot be read, so it is never silently reused. */
  static list() { return Array.from({ length: SLOTS }, (_, i) => { let raw = null; try { raw = localStorage.getItem(SLOT + i); } catch { /* storage blocked */ } return { i, world: raw ? Save.read(i) : null, broken: !!raw && !Save.read(i) }; }); }
  static freeSlot() { const s = Save.list().find((x) => !x.world && !x.broken); return s ? s.i : -1; }
  static latest() { let l = -1; try { l = +(localStorage.getItem(LAST) ?? -1); } catch { /* storage blocked */ } if (l >= 0 && Save.read(l)) return l; const a = Save.list().filter((x) => x.world).sort((p, q) => q.world.saved - p.world.saved); return a.length ? a[0].i : -1; }
  static remove(i) { localStorage.removeItem(SLOT + i); }

  // ---- the open world ----
  start(world = null, slot = -1) { this.slot = slot; this.dirty = false; this.timer = 0; this.created = world?.created || Date.now(); this.played = world?.played || 0; this.name = world?.name || ''; this.thumb = world?.thumb || ''; }
  queue() { this.dirty = true; }
  /** Worlds you only glanced at do not take up a slot. */
  worthKeeping() { return this.slot >= 0 || this.dirty || this.played > 60; }
  update(dt) { this.played += dt; this.timer += dt; if (this.timer > 30 && this.worthKeeping()) this.G.wantThumb = 'save'; }
  snapshot() {
    const G = this.G, P = G.player, r = (a, k) => a.map((n) => +n.toFixed(k));
    return { v: SAVE_VERSION, gen: G.world.genVersion, mode: G.mode, name: this.name || G.seedText, seed: G.seedText, created: this.created, saved: Date.now(), played: Math.round(this.played), thumb: this.thumb, pos: r([P.pos.x, P.pos.y, P.pos.z], 2), look: r([P.yaw, P.pitch], 3), phase: G.phase.index, awake: [...G.marks.awake], bar: G.hotbar, slot: G.slot, fly: P.fly, edits: encodeEdits(G.world.edits), journey: G.journey ? G.journey.serialize() : null };
  }
  /** Returns bytes written, or 0 when nothing could be stored. */
  write() {
    this.timer = 0;
    try {
      if (this.slot < 0) this.slot = Save.freeSlot();
      if (this.slot < 0) throw new Error('all five places are taken');
      const d = JSON.stringify(this.snapshot()); localStorage.setItem(SLOT + this.slot, d); localStorage.setItem(LAST, this.slot); this.dirty = false; this.failed = false; return d.length;
    } catch (e) { console.info('save failed:', e.message); if (!this.failed) this.G.ui.note('This world is not being saved: ' + (/five/.test(e.message) ? 'all five places are taken' : 'browser storage is full or blocked'), 6000); this.failed = true; return 0; }
  }
  download() { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([JSON.stringify(this.snapshot())], { type: 'application/json' })); a.href = u; a.download = `${(this.name || this.G.seedText).replace(/[^\w-]+/g, '-') || 'world'}.aetheria.json`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
  static async fromFile(file) {
    if (file.size > MAX_FILE) throw new Error('That file is too large to be an Aetheria world');
    let d; try { d = JSON.parse(await file.text()); } catch { throw new Error('That file is not an Aetheria world'); }
    try { return cleanWorld(d); } catch (e) { throw new Error(e.message === 'newer' ? 'That world was made with a newer version of Aetheria' : 'That file is damaged or is not an Aetheria world'); }
  }
  static settings(v) { try { if (v) localStorage.setItem(SET, JSON.stringify(v)); return JSON.parse(localStorage.getItem(SET) || '{}'); } catch { return {}; } }
}
