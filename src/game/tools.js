// Six architect modes plus the elemental reactions and explosions they trigger.
import * as THREE from 'three';
import { B, BLOCKS, FLUID, KIND, K_PLANT, LEAF, SOLID } from '../shared/blocks.js';
import * as Bd from '../shared/builders.js';
import { hash3 } from '../shared/noise.js';
import { raycast } from './player.js';

export const MODES = [
  { name: 'Precision craft', hint: 'Left click breaks, right click places' }, { name: 'Island sculptor', hint: 'Left carves, right paints, [ ] resizes' }, { name: 'Flora and ruin stamp', hint: 'Right click plants, [ ] changes the stamp' },
  { name: 'Cascade spawner', hint: 'Right pours water, left pours magma' }, { name: 'Sky-bridge weaver', hint: 'Right click two points to span them' }, { name: 'Meteor wand', hint: 'Left or right click to cast' },
];
export const STAMPS = ['Sakura tree', 'Frost pine', 'Ancient oak', 'Crystal cluster', 'Mossy arch', 'Giant mushroom', 'Torii gate', 'Ruined tower'];

const CRACK = 'precision highp float; uniform float uP; varying vec3 vP; float h(vec3 p){ return fract(sin(dot(p, vec3(12.98, 78.23, 37.71))) * 43758.5); } void main(){ vec3 q = floor(vP * 16.0); vec3 c = vP * 3.2; vec3 i = floor(c); float d1 = 9.0, d2 = 9.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = i + vec3(x, y, z); vec3 o = g + vec3(h(g), h(g + 7.1), h(g + 3.3)); float d = distance(o, (q + 0.5) / 5.0); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; } float e = d2 - d1, r = length(vP - 0.5); float a = step(e, 0.05 + uP * 0.16) * step(r, 0.25 + uP * 0.75); if (a < 0.5) discard; gl_FragColor = vec4(0.02, 0.02, 0.03, 0.78); }';

export class Tools {
  constructor(G) {
    this.G = G; this.mode = 0; this.radius = 4; this.stamp = 0; this.hit = { hit: false }; this.far = { hit: false }; this.prog = 0; this.key = ''; this.cd = 0; this.a = null; this.orbs = []; this.fuse = []; this.react = []; this.bx = 0; this.by = 0; this.bz = 0; this.target = false; this.tap = 0;
    const s = G.engine.scene, line = (g, c) => { const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Vector4(...c) } }, vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z -= 0.0004 * gl_Position.w; }', fragmentShader: 'precision highp float; uniform vec4 c; void main(){ gl_FragColor = c; }' })); m.visible = false; m.frustumCulled = false; m.renderOrder = 10; s.add(m); return m; };
    this.box = line(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), [.02, .03, .05, .75]);
    this.ball = line(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(1, 2)), [1.1, .95, .55, .22]);
    const n = 64; this.arcP = new Float32Array(n * 6); const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(this.arcP, 3)); this.arc = line(ag, [2.2, 1.6, .6, .95]); this.arcN = n;
    this.crack = new THREE.Mesh(new THREE.BoxGeometry(1.003, 1.003, 1.003), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uP: { value: 0 } }, vertexShader: 'varying vec3 vP; void main(){ vP = position + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z -= 0.0002 * gl_Position.w; }', fragmentShader: CRACK })); this.crack.visible = false; this.crack.renderOrder = 4; s.add(this.crack);
    this.stampOut = { set: (x, y, z, id) => { if (!this.hitsPlayer(x, y, z, id)) G.world.set(x, y, z, id); }, soft: (x, y, z, id) => { const b = G.world.get(x, y, z); if ((b === 0 || KIND[b] === K_PLANT) && !this.hitsPlayer(x, y, z, id)) G.world.set(x, y, z, id); } };
  }
  hitsPlayer(x, y, z, id) { return SOLID[id] && this.G.player.intersects(x, y, z); }
  cycle(d) { let m = this.mode; for (let i = 0; i < 6; i++) { m = (m + d + 6) % 6; if (this.G.hasTool(m)) break; } if (m === this.mode) this.G.ui.note('You will find more tools as islands heal'); else this.setMode(m); }
  setMode(m) { if (!this.G.hasTool(m)) { this.G.ui.note('This tool is still asleep'); return; } this.mode = m; this.a = null; this.prog = 0; this.crack.visible = false; this.G.ui.mode(this.mode); }
  bracket(d) { if (this.mode === 2) { this.stamp = (this.stamp + d + STAMPS.length) % STAMPS.length; this.G.ui.note(STAMPS[this.stamp]); } else { this.radius = Math.max(1, Math.min(this.G.brushMax, this.radius + d)); this.G.ui.note('Brush radius ' + this.radius); } }

  breakBlock(x, y, z, force = 3) {
    const { world, fx, audio } = this.G, id = world.get(x, y, z);
    if (!id || !world.set(x, y, z, 0)) return false;
    if (KIND[id] === K_PLANT) fx.dust(id, x, y, z, 7); else { fx.shatter(id, x, y, z, 11, force); fx.dust(id, x, y, z, 6); }
    if (BLOCKS[id].e) { const e = BLOCKS[id].e; fx.light(x + .5, y + .5, z + .5, 9, e[0] * .16, e[1] * .16, e[2] * .16, .5); }
    audio.block(BLOCKS[id].s, false); return true;
  }
  use(h) { // interactive blocks; returns true when handled
    const G = this.G;
    switch (h.id) {
      case B.CHIME: G.chime(h.x, h.y, h.z); return true;
      case B.CHARGE: this.ignite(h.x, h.y, h.z, 1.4); return true;
      case B.KEYSTONE: if (!G.marks.toggleGate(h.x, h.y, h.z)) G.ui.note('Enclose an opening with solid blocks, then use the keystone'); return true;
      case B.WAYSTONE: return true;
      case B.GEYSER: G.audio.whoosh(.5); return true;
    }
    return false;
  }

  update(dt, inp) {
    const G = this.G, P = G.player, W = G.world, m = this.mode; this.cd = Math.max(0, this.cd - dt);
    const reach = m === 0 ? P.perk.reach : 140;
    raycast(W, P.eye, P.aim, reach, this.hit);
    const h = this.hit; this.target = h.hit;
    this.box.visible = h.hit && (m === 0 || m === 2 || m === 3) && !G.photo; if (h.hit) { this.box.position.set(h.x + .5, h.y + .5, h.z + .5); }
    this.ball.visible = m === 1 && h.hit && !G.photo; if (this.ball.visible) { this.ball.position.set(h.x + .5, h.y + .5, h.z + .5); this.ball.scale.set(this.radius + .5, this.radius * .8 + .5, this.radius + .5); }
    this.preview(h);
    const L = inp.lmb, R = inp.rmb, Lp = inp.lp, Rp = inp.rp; inp.lp = inp.rp = false; const id = G.selected();
    if (!L) { this.prog = 0; this.crack.visible = false; }
    switch (m) {
      case 0: this.craft(dt, L, R, Lp, Rp, h, id, inp); break;
      case 1: if (h.hit && (L || R) && this.cd <= 0) { this.brush(h, R && !L ? id : 0); this.cd = .16; } break;
      case 2: if (Rp && h.hit) this.plant(h); break;
      case 3: if (h.hit && (Rp || Lp)) this.pour(h, Lp ? B.MAGMA : B.WATERFALL); break;
      case 4: if (Lp && this.a) { this.a = null; G.ui.note('Bridge cancelled'); } if (Rp && h.hit) this.weave(h); break;
      case 5: if ((L || R) && this.cd <= 0) { this.cast(); this.cd = .42; } break;
    }
    this.step(dt);
  }

  craft(dt, L, R, Lp, Rp, h, id, inp) {
    const G = this.G, W = G.world;
    if (L && h.hit) {
      const k = h.x + ',' + h.y + ',' + h.z;
      if (Lp && h.id === B.CHIME) G.chime(h.x, h.y, h.z);
      if (k !== this.key) { this.key = k; this.prog = 0; }
      if (this.cd <= 0) {
        const hard = BLOCKS[h.id].hard; this.prog += dt / (0.16 + hard * .17); this.tap += dt; if (this.tap > .2) { this.tap = 0; if (KIND[h.id] !== K_PLANT) { G.audio.tap(BLOCKS[h.id].s); G.fx.dust(h.id, h.x + h.nx * .6, h.y + h.ny * .6, h.z + h.nz * .6, 2); } }
        if (hard < 50 && this.prog >= 1) { this.breakBlock(h.x, h.y, h.z); this.prog = 0; this.cd = .08; }
      }
      this.crack.visible = this.prog > .04 && KIND[h.id] !== K_PLANT && hard50(h.id); this.crack.position.set(h.x + .5, h.y + .5, h.z + .5); this.crack.material.uniforms.uP.value = Math.min(1, this.prog);
    } else this.crack.visible = false;
    if ((Rp || (R && this.cd <= 0)) && h.hit) {
      if (Rp && BLOCKS[h.id].use && !inp.sprint && this.use(h)) { this.cd = .3; return; }
      let x = h.x + h.nx, y = h.y + h.ny, z = h.z + h.nz; if (KIND[h.id] === K_PLANT) { x = h.x; y = h.y; z = h.z; }
      const cur = W.get(x, y, z);
      if ((h.nx || h.ny || h.nz || KIND[h.id] === K_PLANT) && (cur === 0 || KIND[cur] === K_PLANT || FLUID[cur]) && !this.hitsPlayer(x, y, z, id) && W.set(x, y, z, id)) { G.audio.block(BLOCKS[id].s, true); G.fx.dust(id, x, y, z, 3); if (BLOCKS[id].e) { const e = BLOCKS[id].e; G.fx.light(x + .5, y + .5, z + .5, 10, e[0] * .12, e[1] * .12, e[2] * .12, .45); } }
      this.cd = .2;
    }
  }
  brush(h, id) {
    const G = this.G, r = this.radius, q = r * .8, C = Math.ceil(r); let n = 0;
    for (let y = -C; y <= C; y++) for (let z = -C; z <= C; z++) for (let x = -C; x <= C; x++) {
      const d = (x * x + z * z) / (r * r) + (y * y) / (q * q); if (d > 1.02 - hash3(h.x + x, h.y + y, h.z + z, 5) * .12) continue;
      const X = h.x + x, Y = h.y + y, Z = h.z + z, b = G.world.get(X, Y, Z);
      if (id) { if (SOLID[b] || this.hitsPlayer(X, Y, Z, id)) continue; } else if (!b) continue; else if (n++ % Math.max(3, (r * r * r / 14) | 0) === 0 && KIND[b] !== K_PLANT) G.fx.shatter(b, X, Y, Z, 3, 6);
      G.world.set(X, Y, Z, id);
    }
    G.audio.block(BLOCKS[id || h.id].s, !!id, .8); G.player.shake = Math.max(G.player.shake, .05);
  }
  plant(h) {
    const G = this.G, s = G.stampScale, seed = (Math.random() * 1e9) | 0, x = h.x + (h.ny ? 0 : h.nx), y = h.y + (h.ny >= 0 && KIND[h.id] !== K_PLANT ? 1 : 0), z = h.z + (h.ny ? 0 : h.nz), o = this.stampOut, ax = Math.abs(G.player.aim.x) > Math.abs(G.player.aim.z) ? 1 : 0;
    [() => Bd.sakuraTree(o, x, y, z, seed, .62 * s), () => Bd.pineTree(o, x, y, z, seed, s), () => Bd.oakTree(o, x, y, z, seed, .8 * s), () => Bd.crystalCluster(o, x, y, z, seed, .75 * s), () => Bd.mossyArch(o, x, y, z, seed, ax, Math.round(5 * s), Math.round(9 * s)), () => Bd.giantMushroom(o, x, y, z, seed, .95 * s), () => Bd.torii(o, x, y, z, ax, Math.round(4 * s), Math.round(8 * s)), () => Bd.ruinedTower(o, x, y, z, seed % 1000, Math.round(5 * s), Math.round(19 * s))][this.stamp]();
    G.fx.startRipple(x, y, z, .9, 1.6, .7, 16); G.fx.burst(x + .5, y + 1, z + .5, 40, 6, 1.2, .8, 1.6, .8, .07, 3, 1, 1); G.audio.grow();
  }
  pour(h, id) {
    const G = this.G, W = G.world; let x = h.x + h.nx, y = h.y + h.ny, z = h.z + h.nz; if (h.ny > 0) { let k = 0; while (k < 11 && !W.get(x, y + 1, z)) { y++; k++; } W.set(x, y + 1, z, id === B.MAGMA ? B.MAGMA_ROCK : B.TRAVERTINE); }
    let n = 0; const y0 = y; while (y > 2) { const b = W.get(x, y, z); if (b && KIND[b] !== K_PLANT) break; if (!W.set(x, y, z, id)) break; y--; n++; }
    if (y > 2 && n) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!W.get(x + a, y + 1, z + b) && SOLID[W.get(x + a, y, z + b)] && !this.hitsPlayer(x + a, y + 1, z + b, 1)) W.set(x + a, y + 1, z + b, id === B.MAGMA ? B.MAGMA : B.WATER);
    if (n) { G.audio.block('water', true); G.fx.burst(x + .5, y0, z + .5, 24, 4, 1, id === B.MAGMA ? 5 : .8, id === B.MAGMA ? 1.6 : .95, id === B.MAGMA ? .3 : 1, .1, 6, 1, id === B.MAGMA ? 1 : 0); }
  }
  weave(h) {
    const G = this.G; if (!this.a) { this.a = { x: h.x, y: h.y, z: h.z }; G.audio.bell(7); G.ui.note('First anchor set. Right click the far side'); return; }
    const a = this.a, L = Math.hypot(h.x - a.x, h.z - a.z); if (L < 5) { G.ui.note('Pick a point at least 5 blocks away'); return; }
    Bd.skyBridge(this.stampOut, a.x, a.y, a.z, h.x, h.y, h.z); this.a = null; G.audio.chord([0, 7, 12, 19]); G.fx.startRipple(h.x, h.y, h.z, 2, 1.4, .5, 40); G.ui.note('Bridge woven, ' + Math.round(L) + ' blocks');
  }
  preview(h) {
    const v = this.mode === 4 && this.a && h.hit; this.arc.visible = !!v; if (!v) { if (this.mode === 4 && h.hit) { this.box.visible = !this.G.photo; } return; }
    const a = this.a, P = this.arcP, n = this.arcN, L = Math.hypot(h.x - a.x, h.z - a.z) || 1, sag = Math.min(14, L * .09 + 1), sw = Math.min(5, L * .05), nx = -(h.z - a.z) / L, nz = (h.x - a.x) / L, ch = Math.cosh(1.4) - 1;
    for (let i = 0; i < n; i++) for (let e = 0; e < 2; e++) { const t = (i + e) / n, u = (t * 2 - 1) * 1.4, s = Math.sin(t * Math.PI) * sw, o = i * 6 + e * 3; P[o] = a.x + .5 + (h.x - a.x) * t + nx * s; P[o + 1] = a.y + 1.3 + (h.y - a.y) * t - sag * (1 - (Math.cosh(u) - 1) / ch); P[o + 2] = a.z + .5 + (h.z - a.z) * t + nz * s; } this.arc.geometry.attributes.position.needsUpdate = true;
  }

  // ---- projectiles, fuses, explosions ----
  cast() { const P = this.G.player, d = P.aim; if (this.orbs.length > 5) this.orbs.shift(); this.orbs.push({ x: P.eye.x + d.x, y: P.eye.y + d.y - .2, z: P.eye.z + d.z, vx: d.x * 44 + P.vel.x * .4, vy: d.y * 44 + 3, vz: d.z * 44 + P.vel.z * .4, t: 0 }); this.G.audio.cast(); P.shake = Math.max(P.shake, .08); }
  ignite(x, y, z, t = .16) { for (const f of this.fuse) if (f.x === x && f.y === y && f.z === z) return; this.fuse.push({ x, y, z, t }); this.G.audio.fizz(); }
  explode(x, y, z, r) {
    const G = this.G, W = G.world, C = Math.ceil(r); let shards = 0;
    for (let a = -C; a <= C; a++) for (let b = -C; b <= C; b++) for (let c = -C; c <= C; c++) {
      const d = Math.sqrt(a * a + b * b * 1.25 + c * c); if (d > r * (.82 + .26 * hash3(x + a, y + b, z + c, 8))) continue;
      const X = Math.floor(x) + a, Y = Math.floor(y) + b, Z = Math.floor(z) + c, id = W.get(X, Y, Z); if (!id || id === B.WAYSTONE) continue;
      if (id === B.CHARGE) { this.ignite(X, Y, Z, .08 + d * .05); continue; }
      if (d > r * .78 && SOLID[id] && !LEAF[id] && hash3(X, Y, Z, 9) < .22) { W.set(X, Y, Z, B.MAGMA_ROCK); continue; }
      if (!W.set(X, Y, Z, 0)) continue;
      if (KIND[id] !== K_PLANT && shards < 190 && Math.random() < .5) { shards++; const k = (9 + Math.random() * 9) / Math.max(1, d); G.fx.shard(id, X + .5, Y + .5, Z + .5, a * k + Math.random() * 3 - 1.5, Math.abs(b) * k * .6 + 5 + Math.random() * 8, c * k + Math.random() * 3 - 1.5, .14 + Math.random() * .3, 3.5 + Math.random() * 3); }
    }
    G.fx.shock(x, y, z, r * 3.4, .75, 2.6, 1.3, .5); G.fx.light(x, y + 1, z, r * 5.5, 11, 4.6, 1.3, .9); G.fx.burst(x, y, z, 70, r * 3.4, 1.1, 5.5, 1.9, .45, .13, 9, 1, 1);
    for (let i = 0; i < 26; i++) G.fx.spawn(x, y, z, (Math.random() - .5) * r * 3, Math.random() * r * 1.6, (Math.random() - .5) * r * 3, 1.6 + Math.random() * 1.6, .32, .28, .3, r * .42, -.6, 1.6, 0, 0);
    const P = G.player, dx = P.pos.x - x, dy = P.pos.y + 1 - y, dz = P.pos.z - z, d = Math.hypot(dx, dy, dz) || 1, f = Math.max(0, 1 - d / (r * 3.2)); if (f > 0) { P.vel.x += dx / d * f * 17; P.vel.y += (dy / d * .6 + .6) * f * 15; P.vel.z += dz / d * f * 17; P.ground = false; } P.shake = Math.min(1, P.shake + 1.1 / (1 + d * .05)); G.audio.boom(d, r); G.fauna.alarm = 3;
  }
  step(dt) {
    const G = this.G, W = G.world, L0 = G.fx.lights[0]; let lit = false;
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i]; o.t += dt; o.vy -= 15 * G.phase.get('gravity') * dt; let boom = o.t > 7 || o.y < -10; const n = Math.ceil(Math.hypot(o.vx, o.vy, o.vz) * dt / .4);
      for (let k = 0; k < n && !boom; k++) { o.x += o.vx * dt / n; o.y += o.vy * dt / n; o.z += o.vz * dt / n; const b = W.get(Math.floor(o.x), Math.floor(o.y), Math.floor(o.z)); if (SOLID[b] || LEAF[b] || FLUID[b]) { boom = true; this.explode(o.x, o.y, o.z, 4.6 * G.blast); } }
      for (let k = 0; k < 3; k++) G.fx.spawn(o.x, o.y, o.z, Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1, .5 + Math.random() * .4, 5, 1.8 + Math.random(), .5, .1 + Math.random() * .16, 0, 1, k ? 1 : 0, 1);
      if (!lit) { lit = true; G.fx.orb.visible = true; G.fx.orb.position.set(o.x, o.y, o.z); L0.x = o.x; L0.y = o.y; L0.z = o.z; L0.r = 17; L0.cr = 6; L0.cg = 2.6; L0.cb = .8; L0.life = L0.max = 1; }
      if (boom) this.orbs.splice(i, 1);
    }
    if (!lit && G.fx.orb.visible) { G.fx.orb.visible = false; L0.life = 0; }
    for (let i = this.fuse.length - 1; i >= 0; i--) { const f = this.fuse[i]; f.t -= dt; if (Math.random() < .6) G.fx.spawn(f.x + .5, f.y + 1.05, f.z + .5, Math.random() * 2 - 1, 2 + Math.random() * 2, Math.random() * 2 - 1, .4, 6, 3, .8, .05, 8, 0, 1, 1); if (f.t <= 0) { this.fuse.splice(i, 1); if (W.get(f.x, f.y, f.z) === B.CHARGE) { W.set(f.x, f.y, f.z, 0); this.explode(f.x + .5, f.y + .5, f.z + .5, 5.4); } } }
    if (this.react.length) this.elements(dt);
  }

  // ---- Noita-flavoured reactions: evaluated around edits with a short fuse ----
  noteEdit(x, y, z, id) { if (id && (FLUID[id] || id === B.ICE || id === B.SNOW || id === B.CHARGE || LEAF[id]) && this.react.length < 4000) this.react.push(x, y, z, .25 + Math.random() * .3); }
  elements(dt) {
    const W = this.G.world, fx = this.G.fx, q = this.react; let done = 0;
    for (let i = 0; i < q.length && done < 40; i += 4) {
      if ((q[i + 3] -= dt) > 0) continue; done++;
      const x = q[i], y = q[i + 1], z = q[i + 2]; q.splice(i, 4); i -= 4; const id = W.get(x, y, z); if (!id) continue;
      for (let d = 0; d < 6; d++) {
        const X = x + (d === 0) - (d === 1), Y = y + (d === 2) - (d === 3), Z = z + (d === 4) - (d === 5), o = W.get(X, Y, Z); if (!o) continue;
        const wet = FLUID[id] === 1, hot = id === B.MAGMA, ow = FLUID[o] === 1, oh = o === B.MAGMA;
        if ((wet && oh) || (hot && ow)) { const [a, b, c] = oh ? [X, Y, Z] : [x, y, z]; W.set(a, b, c, Math.random() < .5 ? B.OBSIDIAN : B.BASALT); for (let k = 0; k < 6; k++) fx.spawn(a + .5, b + 1, c + .5, Math.random() - .5, 1.5 + Math.random() * 2, Math.random() - .5, 2, .9, .95, 1, .7, -.3, .4, 0, 0); this.G.audio.hiss(); if (hot) break; }
        else if (hot && (o === B.ICE || o === B.SNOW)) { W.set(X, Y, Z, B.WATER); this.G.audio.hiss(); }
        else if (oh && (id === B.ICE || id === B.SNOW)) { W.set(x, y, z, B.WATER); this.G.audio.hiss(); break; }
        else if ((hot && o === B.CHARGE)) this.ignite(X, Y, Z, .5); else if (oh && id === B.CHARGE) { this.ignite(x, y, z, .5); break; }
        else if (hot && LEAF[o]) { W.set(X, Y, Z, 0); fx.burst(X + .5, Y + .5, Z + .5, 8, 2, 1.4, 5, 1.6, .3, .08, -1.5, 1, 1); } else if (oh && LEAF[id]) { W.set(x, y, z, 0); fx.burst(x + .5, y + .5, z + .5, 8, 2, 1.4, 5, 1.6, .3, .08, -1.5, 1, 1); break; }
      }
    }
  }
}
const hard50 = (id) => BLOCKS[id].hard < 50;
