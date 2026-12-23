// Delta-compressed saves: only player-modified voxels, run-length + varint packed, in localStorage.
const KEY = 'aetheria.save.v1', SET = 'aetheria.settings.v1';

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
export function decodeEdits(b64) {
  const s = atob(b64); let p = 0; const by = () => { if (p >= s.length) throw new Error('truncated save'); return s.charCodeAt(p++); }, vi = () => { let n = 0, k = 0, b; do { b = by(); n |= (b & 127) << k; k += 7; } while (b & 128); return n >>> 0; };
  const e = new Map(); for (let c = vi(); c > 0; c--) { const key = vi() * 65536 + vi(), m = new Map(); let pos = 0; for (let r = vi(); r > 0; r--) { pos += vi(); const n = vi(), id = by(); for (let i = 0; i < n; i++) m.set(pos++, id); } e.set(key, m); } return e;
}

export class Save {
  constructor(G) { this.G = G; this.timer = 0; this.dirty = false; }
  queue() { this.dirty = true; }
  update(dt) { if (!this.dirty) return; this.timer += dt; if (this.timer > 20) this.write(); }
  write() {
    const G = this.G, P = G.player; this.timer = 0; this.dirty = false;
    try { const d = JSON.stringify({ v: 1, seed: G.seedText, pos: [P.pos.x, P.pos.y, P.pos.z].map((n) => +n.toFixed(2)), look: [P.yaw, P.pitch].map((n) => +n.toFixed(3)), phase: G.phase.index, awake: [...G.marks.awake], bar: G.hotbar, slot: G.slot, fly: P.fly, edits: encodeEdits(G.world.edits) }); localStorage.setItem(KEY, d); return d.length; } catch (e) { console.warn('save failed', e); return 0; }
  }
  read() { try { const s = localStorage.getItem(KEY); return s ? JSON.parse(s) : null; } catch { return null; } }
  static settings(v) { try { if (v) localStorage.setItem(SET, JSON.stringify(v)); return JSON.parse(localStorage.getItem(SET) || '{}'); } catch { return {}; } }
}
