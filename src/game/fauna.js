// Living ecosystem and animated landmarks. One instanced draw per species; boids are allocation-free.
import * as THREE from 'three';
import { LAYER } from '../shared/blocks.js';

export function voxelGeo(parts) { // parts: [x,y,z, w,h,d, colour, flapInner, flapOuter]
  const P = [], N = [], C = [], F = [], I = [], uv = [], c = new THREE.Color(), b = new THREE.BoxGeometry(1, 1, 1), bp = b.attributes.position, bn = b.attributes.normal; let o = 0;
  for (const [x, y, z, w, h, d, col, f0 = 0, f1 = f0] of parts) {
    c.set(col);
    for (let i = 0; i < bp.count; i++) { P.push(x + bp.getX(i) * w, y + bp.getY(i) * h, z + bp.getZ(i) * d); N.push(bn.getX(i), bn.getY(i), bn.getZ(i)); C.push(c.r, c.g, c.b); uv.push(0, 0); const out = Math.sign(bp.getX(i)) === Math.sign(x || 1); F.push(out ? f1 : f0); }
    for (let i = 0; i < b.index.count; i++) I.push(b.index.getX(i) + o); o += bp.count;
  }
  const g = new THREE.BufferGeometry(), A = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s));
  A('position', P, 3); A('normal', N, 3); A('color', C, 3); A('uv', uv, 2); A('aFlap', F, 1); g.setIndex(I); return g;
}
export function inst(scene, g, m, n, info) { const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set(info(i), i * 4); g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(a, 4)); const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.matrixAutoUpdate = false; scene.add(o); return o; }

const FL = 3, PER = 14, NB = FL * PER;

export class Fauna {
  constructor(scene, mats, gen) {
    const bird = voxelGeo([[0, 0, 0, .22, .2, .7, '#f4f1ea'], [0, .06, -.44, .18, .18, .22, '#fbfaf6'], [0, .04, -.6, .07, .07, .14, '#f0a24a'], [0, .02, .46, .3, .05, .34, '#e07a68'], [.36, .04, 0, .5, .05, .36, '#f4f1ea', 0, .16], [-.36, .04, 0, .5, .05, .36, '#f4f1ea', 0, .16], [.82, .04, .05, .46, .04, .26, '#e8685e', .16, .42], [-.82, .04, .05, .46, .04, .26, '#e8685e', .16, .42]]);
    this.birds = inst(scene, bird, mats.vox(9, 1.1, true), NB, (i) => [-1, 1, 0.05, (i * 0.37) % 1]);
    const w = []; w.push([0, 0, 0, 2.2, .9, 6, '#35507e'], [0, -.3, 0, 1.8, .5, 5, '#a8d8e8'], [0, .1, -3.6, 1.6, .6, 1.4, '#35507e'], [.7, .1, -4.6, .3, .3, 1, '#7cf4ff'], [-.7, .1, -4.6, .3, .3, 1, '#7cf4ff'], [0, .1, 5, .4, .3, 5, '#5f86bb'], [0, .1, 9, .22, .2, 4, '#7cf4ff']);
    for (let k = 0; k < 6; k++) { const L = 5.4 - k * .75, x = 1.7 + k * 1.15, f0 = k * k * .055, f1 = (k + 1) * (k + 1) * .055; for (const s of [1, -1]) { w.push([s * x, .1, k * .45 - .4, 1.18, .42 - k * .04, L, k % 2 ? '#3f619a' : '#35507e', f0, f1], [s * x, .1, k * .45 - .4 - L / 2, 1.18, .16, .3, '#7cf4ff', f0, f1]); } }
    this.mantas = inst(scene, voxelGeo(w), mats.vox(1.25, .32, true), 5, (i) => [-1, .95, .55, i * .23]);
    const j = [[0, 1.2, 0, 2.2, .7, 2.2, '#d38cf0'], [0, .6, 0, 3, .8, 3, '#b768e6'], [0, 0, 0, 3.4, .5, 3.4, '#8f4fd8'], [0, .9, 0, 1, 1.4, 1, '#ffe2ff']]; for (let a = 0; a < 8; a++) { const x = Math.cos(a * .785) * 1.2, z = Math.sin(a * .785) * 1.2; for (let k = 0; k < 5; k++) j.push([x * (1 - k * .06), -.8 - k * 1.1, z * (1 - k * .06), .26 - k * .03, 1, .26 - k * .03, k % 2 ? '#7ef0ff' : '#c99bff', .05 + k * .1]); }
    this.jelly = inst(scene, voxelGeo(j), mats.vox(1.6, 0, true), 12, (i) => [-1, .9, 1.1, i * .29]);
    this.p = new Float32Array(NB * 3); this.v = new Float32Array(NB * 3); this.homes = []; for (let f = 0; f < FL; f++) this.homes.push(new THREE.Vector3(0, 96, 0));
    for (let i = 0; i < NB; i++) { this.p[i * 3] = Math.random() * 40 - 20; this.p[i * 3 + 1] = 95 + Math.random() * 10; this.p[i * 3 + 2] = Math.random() * 40 + 30; this.v[i * 3] = 6; this.v[i * 3 + 2] = Math.random() * 4 - 2; }
    this.m = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.q = new THREE.Quaternion(); this.a = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1);
    this.scene = scene; this.mats = mats; this.astro = null; this.astrolabe(scene, mats); this.gen = gen; this.alarm = 0;
  }
  astrolabe(scene, mats) { // Central Astrolabe: nested gilded voxel rings around a star core
    this.rings = []; const cube = () => { const g = new THREE.BoxGeometry(1, 1, 1); g.setAttribute('aFlap', new THREE.BufferAttribute(new Float32Array(24), 1)); return g; };
    const L = { gold: LAYER.gold }; const mat = mats.vox(); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), z = new THREE.Vector3();
    for (const [r, n, s, arc] of [[9.5, 76, .62, 1], [7.4, 58, .52, 1], [5.4, 42, .46, 1]]) {
      const g = cube(), extra = 5, o = inst(scene, g, mat, n + extra, (i) => (i < n ? [L.gold, 1, i % 8 === 0 ? 1.2 : .12, 0] : [-1, 1, 2.2, 0])); o.setColorAt(0, new THREE.Color(1, 1, 1));
      for (let i = 0; i < n + extra; i++) { const a = i < n ? i / n * Math.PI * 2 * arc : (i - n) / extra * Math.PI * 2, k = i < n ? (i % 8 === 0 ? 1.6 : 1) : 2.0; e.set(0, 0, a); q.setFromEuler(e); m.compose(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0), q, z.set(s * k, s * k, s * (i < n ? .9 : 1.6))); o.setMatrixAt(i, m); o.setColorAt(i, new THREE.Color(...(i < n ? [1.15, 1.05, .9] : [.35, 1.2, 1.35]))); }
      o.instanceMatrix.setUsage(THREE.StaticDrawUsage); o.position.set(.5, 83, .5); o.frustumCulled = true; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(), r + 2); this.rings.push(o);
    }
  }
  show(birds, mantas, jelly) { this.birds.visible = birds; this.mantas.visible = mantas; this.jelly.visible = jelly; }
  /** Astrolabe at rest: three rings facing south, each with one bright star. astro holds quarter turns from the top. */
  still(dt) {
    if (!this.stars) { const g = new THREE.BoxGeometry(1, 1, 1); g.setAttribute('aFlap', new THREE.BufferAttribute(new Float32Array(24), 1)); this.stars = inst(this.scene, g, this.mats.vox(0, 0, false, true), 3, () => [-1, 1, .9, 0]); for (let i = 0; i < 3; i++) this.stars.setColorAt(i, new THREE.Color(1.5, .8, .12)); this.ang = this.astro.map((v) => v * Math.PI / 2); }
    const R = [9.5, 7.4, 5.4];
    for (let i = 0; i < 3; i++) { const want = this.astro[i] * Math.PI / 2; let d = (want - this.ang[i]) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; this.ang[i] += d * Math.min(1, dt * 5); const a = Math.PI / 2 - this.ang[i], o = this.rings[i]; o.rotation.set(0, 0, a); o.updateMatrix(); o.updateMatrixWorld(true); const ok = this.astro[i] === 0 && Math.abs(d) < .05; this.m.compose(this.a.set(.5 + Math.cos(a) * R[i], 83 + Math.sin(a) * R[i], .9), this.q.setFromEuler(this.e.set(0, 0, a + .785)), this.s.setScalar(ok ? 2.3 : 1.7)); this.m.toArray(this.stars.instanceMatrix.array, i * 16); }
    this.stars.instanceMatrix.needsUpdate = true; this.stars.visible = true;
  }
  update(dt, t, px, py, pz) {
    dt = Math.min(dt, .05); const p = this.p, v = this.v; this.alarm = Math.max(0, this.alarm - dt);
    for (let f = 0; f < FL; f++) { const h = this.homes[f], a = t * .035 + f * 2.1; const hx = f === 0 ? 0 : f === 1 ? 12 : -110, hz = f === 0 ? 10 : f === 1 ? 105 : -55; h.set(hx + Math.cos(a) * 46, 97 + f * 5 + Math.sin(t * .1 + f) * 8, hz + Math.sin(a) * 46); if (Math.hypot(px - hx, pz - hz) > 260) h.set(px + Math.cos(a) * 60, Math.max(py + 18, 90), pz + Math.sin(a) * 60); }
    for (let i = 0; i < NB; i++) { // separation, alignment, cohesion, homing
      const f = (i / PER) | 0, b = f * PER, I = i * 3, h = this.homes[f]; let cx = 0, cy = 0, cz = 0, ax = 0, ay = 0, az = 0, sx = 0, sy = 0, sz = 0;
      for (let j = b; j < b + PER; j++) if (j !== i) { const J = j * 3, dx = p[I] - p[J], dy = p[I + 1] - p[J + 1], dz = p[I + 2] - p[J + 2], d2 = dx * dx + dy * dy + dz * dz + .01; cx += p[J]; cy += p[J + 1]; cz += p[J + 2]; ax += v[J]; ay += v[J + 1]; az += v[J + 2]; if (d2 < 16) { sx += dx / d2; sy += dy / d2; sz += dz / d2; } }
      const n = PER - 1, k = this.alarm > 0 ? 3 : 1;
      v[I] += ((cx / n - p[I]) * .25 + (ax / n - v[I]) * .5 + sx * 7 * k + (h.x - p[I]) * .09) * dt; v[I + 1] += ((cy / n - p[I + 1]) * .25 + (ay / n - v[I + 1]) * .5 + sy * 7 * k + (h.y - p[I + 1]) * .16) * dt; v[I + 2] += ((cz / n - p[I + 2]) * .25 + (az / n - v[I + 2]) * .5 + sz * 7 * k + (h.z - p[I + 2]) * .09) * dt;
      const s = Math.hypot(v[I], v[I + 1], v[I + 2]) || 1, c = Math.min(12, Math.max(6.5, s)) / s; v[I] *= c; v[I + 1] *= c; v[I + 2] *= c; p[I] += v[I] * dt; p[I + 1] += v[I + 1] * dt; p[I + 2] += v[I + 2] * dt;
      const yaw = Math.atan2(-v[I], -v[I + 2]), turn = (h.x - p[I]) * v[I + 2] - (h.z - p[I + 2]) * v[I]; this.e.set(Math.asin(v[I + 1] / (s * c)) * .8, yaw, Math.max(-.7, Math.min(.7, turn * .0016))); this.m.compose(this.a.set(p[I], p[I + 1], p[I + 2]), this.q.setFromEuler(this.e), this.s.setScalar(1.25)); this.m.toArray(this.birds.instanceMatrix.array, i * 16);
    }
    this.birds.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 5; i++) { const w = .02 + i * .003, a = t * w + i * 1.7, R = 95 + i * 26, x = Math.cos(a) * R + 20, z = Math.sin(a * 1.0) * R * .8 + 20, dx = -Math.sin(a) * R, dz = Math.cos(a) * R * .8; const y = 21 + Math.sin(t * .11 + i * 2) * 9; this.e.set(Math.cos(t * .11 + i * 2) * -.12, Math.atan2(-dx, -dz), .16 + Math.sin(t * .2 + i) * .1); this.m.compose(this.a.set(x, y, z), this.q.setFromEuler(this.e), this.s.setScalar(1.1 + i * .22)); this.m.toArray(this.mantas.instanceMatrix.array, i * 16); }
    this.mantas.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 12; i++) { const a = i * 2.4, R = 60 + i * 13, pu = Math.sin(t * 1.6 + i * 1.8); this.e.set(Math.sin(t * .3 + i) * .12, t * .05 + i, Math.cos(t * .27 + i) * .12); this.m.compose(this.a.set(Math.cos(a + t * .004) * R + 8, 27 + (i % 4) * 7 + Math.sin(t * .25 + i * 1.3) * 5, Math.sin(a + t * .004) * R + 30), this.q.setFromEuler(this.e), this.s.set(1 + pu * .09, 1 - pu * .1, 1 + pu * .09).multiplyScalar(.8 + (i % 3) * .3)); this.m.toArray(this.jelly.instanceMatrix.array, i * 16); }
    this.jelly.instanceMatrix.needsUpdate = true;
    if (this.astro) { this.still(dt); return; } if (this.stars) this.stars.visible = false;
    const r = this.rings; r[0].rotation.set(.35, t * .10, .2); r[1].rotation.set(1.2 + t * .07, .3, t * .12); r[2].rotation.set(t * .16, t * .1, .9); for (const o of r) { o.updateMatrix(); o.updateMatrixWorld(true); }
  }
}
