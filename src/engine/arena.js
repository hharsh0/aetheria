// Shared GPU vertex/index arenas. Every chunk mesh is a range inside one set of buffers, and all visible
// ranges are submitted with a single WEBGL_multi_draw call (three.js falls back to a loop without it).
import * as THREE from 'three';

class Ranges { // first-fit free list with coalescing
  constructor(n) { this.free = [{ s: 0, n }]; this.cap = n; this.used = 0; }
  take(n) {
    for (let i = 0; i < this.free.length; i++) {
      const f = this.free[i];
      if (f.n < n) continue;
      const s = f.s; f.s += n; f.n -= n; if (!f.n) this.free.splice(i, 1);
      this.used += n; return s;
    }
    return -1;
  }
  give(s, n) {
    const F = this.free; let lo = 0, hi = F.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (F[m].s < s) lo = m + 1; else hi = m; }
    F.splice(lo, 0, { s, n }); this.used -= n;
    if (lo + 1 < F.length && F[lo].s + F[lo].n === F[lo + 1].s) { F[lo].n += F[lo + 1].n; F.splice(lo + 1, 1); }
    if (lo > 0 && F[lo - 1].s + F[lo - 1].n === F[lo].s) { F[lo - 1].n += F[lo].n; F.splice(lo, 1); }
  }
  grow(cap) { const s = this.cap, n = cap - s; this.cap = cap; this.used += n; this.give(s, n); }
}

export class DrawList extends THREE.Mesh { // quacks like a BatchedMesh for WebGLRenderer
  constructor(geometry, material, max) {
    super(geometry, material);
    this.isBatchedMesh = true; this.frustumCulled = false; this.matrixAutoUpdate = false;
    this._multiDrawStarts = new Int32Array(max); this._multiDrawCounts = new Int32Array(max); this._multiDrawCount = 0;
    this._multiDrawInstances = null; this._matricesTexture = null; this._indirectTexture = null; this._colorsTexture = null;
  }
  begin() { this._multiDrawCount = 0; }
  push(slot) { const n = this._multiDrawCount; if (n >= this._multiDrawStarts.length) return; this._multiDrawStarts[n] = slot.i * 4; this._multiDrawCounts[n] = slot.ni; this._multiDrawCount = n + 1; }
  end() { this.visible = this._multiDrawCount > 0; }
}

export class Arena {
  constructor(renderer, verts, indices) {
    this.gl = renderer.getContext(); this.V = new Ranges(verts); this.I = new Ranges(indices); this.lists = []; this.slots = 0;
    this.b = [this.buf(verts * 12), this.buf(verts * 4), this.buf(verts * 4), this.buf(indices * 4, true)]; this.rebuild();
  }
  buf(bytes, index = false) {
    const gl = this.gl, b = gl.createBuffer();
    if (index) { // WebGL types a buffer on first bind; do it outside any live VAO so three's state stays valid
      const vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); gl.bindVertexArray(vao);
    }
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, b); gl.bufferData(gl.COPY_WRITE_BUFFER, bytes, gl.DYNAMIC_DRAW); return b; }
  rebuild() {
    const gl = this.gl, g = new THREE.BufferGeometry(), A = THREE.GLBufferAttribute, v = this.V.cap;
    g.setAttribute('position', new A(this.b[0], gl.FLOAT, 3, 4, v)); g.setAttribute('aData', new A(this.b[1], gl.UNSIGNED_BYTE, 4, 1, v)); g.setAttribute('aLight', new A(this.b[2], gl.UNSIGNED_BYTE, 4, 1, v, true));
    g.index = new A(this.b[3], gl.UNSIGNED_INT, 1, 4, this.I.cap); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    this.geometry = g; for (const l of this.lists) l.geometry = g;
  }
  list(material, max = 2048) { const l = new DrawList(this.geometry, material, max); this.lists.push(l); return l; }
  expand(which, need) { // GPU-side copy into larger buffers; the old set is deleted with its geometry
    const gl = this.gl, R = which === 'V' ? this.V : this.I, cap = Math.max(R.cap + need, Math.ceil(R.cap * 1.6)), old = this.geometry;
    const copy = (k, from, to) => { const n = this.buf(to, k === 3); gl.bindBuffer(gl.COPY_READ_BUFFER, this.b[k]); gl.bindBuffer(gl.COPY_WRITE_BUFFER, n); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, from); this.b[k] = n; };
    const V = this.V.cap, I = this.I.cap;
    copy(0, V * 12, (which === 'V' ? cap : V) * 12); copy(1, V * 4, (which === 'V' ? cap : V) * 4); copy(2, V * 4, (which === 'V' ? cap : V) * 4); copy(3, I * 4, (which === 'I' ? cap : I) * 4);
    R.grow(cap); this.rebuild(); old.dispose();
  }
  /** Grow once, ahead of time, instead of repeatedly while streaming. */
  reserve(v, i) { if (v > this.V.cap) this.expand('V', v - this.V.cap); if (i > this.I.cap) this.expand('I', i - this.I.cap); }
  /** Upload a worker mesh. Its arrays are garbage afterwards; nothing stays on the CPU. */
  add(d, cx, cy, cz, r) {
    const nv = d.pos.length / 3, ni = d.idx.length, gl = this.gl;
    let v = this.V.take(nv); if (v < 0) { this.expand('V', nv); v = this.V.take(nv); }
    let i = this.I.take(ni); if (i < 0) { this.expand('I', ni); i = this.I.take(ni); }
    const x = d.idx; for (let k = 0; k < ni; k++) x[k] += v;
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, this.b[0]); gl.bufferSubData(gl.COPY_WRITE_BUFFER, v * 12, d.pos);
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, this.b[1]); gl.bufferSubData(gl.COPY_WRITE_BUFFER, v * 4, d.dat);
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, this.b[2]); gl.bufferSubData(gl.COPY_WRITE_BUFFER, v * 4, d.lit);
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, this.b[3]); gl.bufferSubData(gl.COPY_WRITE_BUFFER, i * 4, x);
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); this.slots++;
    return { v, nv, i, ni, s: new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r) };
  }
  remove(slot) { if (slot) { this.V.give(slot.v, slot.nv); this.I.give(slot.i, slot.ni); this.slots--; } return null; }
  get bytes() { return this.V.cap * 20 + this.I.cap * 4; }
}
