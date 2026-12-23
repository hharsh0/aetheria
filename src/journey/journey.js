// Journey mode: a small state machine over STEPS plus the live parts of each puzzle.
import * as THREE from 'three';
import { U } from '../engine/materials.js';
import { B, BIOMES, BLOCKS, BLOCK_COUNT, CAREA, CVOL, KIND, K_PLANT } from '../shared/blocks.js';
import { FEATHERS, SAKURA, SANCTUM, WARDS, blossomVoxels, bridgeVoxels, columnTop } from '../shared/sites.js';
import { inst, voxelGeo } from '../game/fauna.js';
import { ISLE, applyAbilities, flapsFor, nextFlapAt } from './abilities.js';
import { STEPS, THREADS_OF } from './threads.js';

const TUNES = [[0, 2, 1], [1, 0, 2], [2, 0, 1], [1, 2, 0]], NOTES = [0, 2, 4], HIGH = 7, HINT_AFTER = 75, FAR = 1e4;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const list = (v, ok) => new Set(Array.isArray(v) ? v.filter(ok) : []);

export class Journey {
  constructor(G, d) {
    this.G = G; const gen = G.world.gen; this.can = { tools: new Set([0]), phases: new Set([0]) };
    this.solved = list(d.solved, (s) => STEPS.some((k) => k.thread && k.id === s)); this.feathers = list(d.feathers, (i) => Number.isInteger(i) && i >= 0 && i < FEATHERS.length);
    this.known = list(d.known, (i) => Number.isInteger(i) && i > 0 && i < BLOCK_COUNT && !BLOCKS[i].hidden); this.known.add(B.PLANKS);
    this.flag = {}; for (const k of ['look', 'move', 'glide', 'sanctum', 'opened', 'told']) this.flag[k] = !!d.flag?.[k];
    this.log = Array.isArray(d.log) ? d.log.slice(-200).filter((e) => Array.isArray(e) && e.length === 2 && Number.isFinite(e[0]) && typeof e[1] === 'string').map((e) => [e[0], e[1].slice(0, 24)]) : []; // playtest notes, kept only in the save
    this.isles = gen.core.slice(0, 7); this.fronts = this.isles.map((_, i) => (G.marks.awake.has(i) ? FAR : 0)); this.pocket = this.solved.has('melody') ? 17 : 0;
    this.sys = false; this.weaves = []; this.life = 1; this.step = null; this.stepT = 0; this.hints = 0; this.guide = 0; this.walked = 0; this.glided = 0; this.clock = 0;
    this.tune = TUNES[gen.seed % TUNES.length]; this.rung = []; this.play = null; this.near = false; this.replay = 0;
    this.lit = new Set(); this.flights = 0; this.air = false; this.rings = SANCTUM.start.slice(); this.last = new THREE.Vector3().copy(G.player.pos);
    if (this.solved.has('rings')) this.rings.fill(0);
    this.fade = this.flag.opened ? FAR : 0; this.fadeAt = new THREE.Vector2(G.player.pos.x, G.player.pos.z);
    const bl = new Uint8Array(CVOL), bi = new Uint8Array(CAREA); this.spots = FEATHERS.map(([x, z]) => [x + .5, columnTop(gen, x, z, bl, bi) + .9, z + .5]);
    this.build(); this.paint(); G.fauna.astro = this.solved.has('rings') ? null : this.rings;
    if (!d.bar) { /* the hotbar comes from the world record */ }
    G.hotbar = G.hotbar.filter((id) => this.known.has(id)); if (!G.hotbar.length) G.hotbar = [B.PLANKS]; G.slot = Math.min(G.slot, G.hotbar.length - 1); G.ui.buildBar();
  }
  serialize() { return { solved: [...this.solved], feathers: [...this.feathers], known: [...this.known], flag: this.flag, log: this.log }; }
  note(what) { this.log.push([Math.round(this.G.save.played), what]); }

  // ---- things only the journey draws: feathers and hoops, one draw call each ----
  build() {
    const s = this.G.engine.scene, m = this.G.engine.mats, F = [];
    for (let i = 0; i < 7; i++) { const w = [.1, .2, .26, .28, .24, .16, .08][i]; F.push([0, i * .13 - .3, 0, w, .12, .05, i > 4 ? '#fff6dc' : '#ffd987']); } F.push([0, -.46, 0, .035, .3, .035, '#fff1c4']);
    this.fm = inst(s, voxelGeo(F), m.vox(0, 0, true, true), FEATHERS.length, () => [-1, 1, 1.5, 0]);
    this.hm = inst(s, voxelGeo([[0, 0, 0, .55, .55, .3, '#ff9fcb']]), m.vox(0, 0, true, true), SAKURA.hoops.length * 22, () => [-1, 1, 1.3, 0]);
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.a = new THREE.Vector3(); this.sc = new THREE.Vector3(); this.hoopKey = '';
  }
  dispose() { const s = this.G.engine.scene; for (const o of [this.fm, this.hm]) { s.remove(o); o.geometry.dispose(); o.material.dispose(); o.dispose(); } this.G.fauna.astro = null; this.G.fauna.show(true, true, true); this.G.fx.life = 1; U.uFade.value.set(0, 0, 0, 0); this.G.ui.guide(null); }
  drawProps(t) {
    for (let i = 0; i < FEATHERS.length; i++) { const p = this.spots[i], on = !this.feathers.has(i) && p[1] > 1; this.m4.compose(this.a.set(p[0], p[1] + Math.sin(t * 1.7 + i) * .12, p[2]), this.q.setFromEuler(this.e.set(.25, t * 1.3 + i, .2)), this.sc.setScalar(on ? 1.15 : 0)); this.m4.toArray(this.fm.instanceMatrix.array, i * 16); }
    this.fm.instanceMatrix.needsUpdate = true;
    const show = this.solved.has('melody') && !this.solved.has('hoops'); this.hm.visible = show; if (!show) return;
    SAKURA.hoops.forEach((h, k) => { const n = SAKURA.hoops[k + 1] || [36, 0, 143], yaw = Math.atan2(n[0] - h[0], n[2] - h[2]), lit = this.lit.has(k), R = 3.1 * (lit ? .55 : 1 + Math.sin(t * 2 + k) * .03); for (let i = 0; i < 22; i++) { const a = i / 22 * 6.2832 + t * (lit ? 1.6 : .25); this.a.set(Math.cos(a) * R, Math.sin(a) * R, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw); this.a.x += h[0]; this.a.y += h[1]; this.a.z += h[2]; this.m4.compose(this.a, this.q.setFromEuler(this.e.set(a, yaw, a)), this.sc.setScalar(lit ? .5 : .8)); this.m4.toArray(this.hm.instanceMatrix.array, (k * 22 + i) * 16); } });
    this.hm.instanceMatrix.needsUpdate = true;
  }

  // ---- rules ----
  mayFly() { return this.G.marks.awake.has(ISLE.FROST) && this.lifeAt(this.G.player.pos.x, this.G.player.pos.z) > .5; }
  threadsLeft(i) { return THREADS_OF[i] ? THREADS_OF[i].filter((t) => !this.solved.has(t)).length : -1; }
  mayWake(i) { return this.threadsLeft(i) === 0; }
  stone(i) { const s = this.G.marks.stones[i]; return [s.x, s.y, s.z]; }
  /** Story structures cannot be broken or blown up; anything the player added can. */
  allowsEdit(x, y, z, id, old) {
    if (this.sys || !old || KIND[old] === K_PLANT) return true;
    for (const k in WARDS) { const w = WARDS[k]; if (x >= w[0] && x <= w[3] && y >= w[1] && y <= w[4] && z >= w[2] && z <= w[5]) return this.G.world.edited(x, y, z); }
    return true;
  }
  /** Breaking a block teaches it to you. */
  onEdit(id, old) {
    if (this.sys || id || !old || this.known.has(old) || BLOCKS[old].hidden) return; this.known.add(old); const G = this.G;
    if (G.hotbar.length < 9) { G.hotbar.push(old); G.ui.buildBar(); } G.ui.learned(old); G.ui.showTab(G.ui.tab);
  }

  // ---- colour ----
  /** 0 grey .. 1 alive. The same blend runs per pixel in the composite shader. */
  lifeAt(x, z) {
    let w = 0, s = 0; for (let i = 0; i < 7; i++) { const I = this.isles[i], d = Math.hypot(x - I.x, z - I.z), k = Math.exp(-d / I.r * 6); w += k; s += k * (1 - smooth(this.fronts[i] - 10, this.fronts[i], d)); }
    const t = SAKURA.tree; return Math.max(s / Math.max(w, 1e-9), this.pocket ? 1 - smooth(this.pocket - 6, this.pocket, Math.hypot(x - 11, z - 79)) : 0);
  }
  paint() {
    this.isles.forEach((I, i) => U.uIsle.value[i].set(I.x, I.z, I.r, this.fronts[i])); U.uPocket.value.set(11, 79, this.pocket, 0);
    U.uFade.value.set(this.fadeAt.x, this.fadeAt.y, this.fade, this.life);
  }

  begin() { this.G.phase.set(this.can.phases.has(this.G.phase.index) ? this.G.phase.index : 0, .1); this.fadeAt.set(this.G.player.pos.x, this.G.player.pos.z); if (!this.flag.opened) { this.fade = .01; this.life = 1; this.G.audio.fall(); this.note('begin'); } }

  // ---- per frame ----
  update(dt) {
    const G = this.G, P = G.player, p = P.pos, t = U.uTime.value; this.clock += dt;
    if (this.fade > 0 && this.fade < FAR) { this.fade += dt * (18 + this.fade * .55); if (this.fade > 1200) { this.fade = FAR; this.flag.opened = true; G.save.queue(); } }
    for (let i = 0; i < 7; i++) if (G.marks.awake.has(i) && this.fronts[i] < FAR) { this.fronts[i] += dt * (10 + this.fronts[i] * .35); if (this.fronts[i] > 900) this.fronts[i] = FAR; }
    if (this.solved.has('melody') && this.pocket < 17) this.pocket = Math.min(17, this.pocket + dt * 7);
    const here = this.fade < FAR ? (this.fade > 30 ? this.lifeAt(p.x, p.z) : 1) : this.lifeAt(p.x, p.z); this.life += (here - this.life) * Math.min(1, dt * .9); this.paint(); G.fx.life = .12 + .88 * this.life;
    this.layers = G.marks.awake; const a = G.marks.awake; G.fauna.show(this.fade < 60 || a.has(1), this.fade < 60 || a.has(0), this.fade < 60 || a.size > 0);

    // small habits the first steps watch for
    const moved = Math.hypot(p.x - this.last.x, p.z - this.last.z); this.last.copy(p); if (P.ground && moved < 2) this.walked += moved;
    if (!this.flag.look && G.input.turned > .5) this.flag.look = true; if (!this.flag.move && this.walked > 4) this.flag.move = true;
    if (P.glide) this.glided += dt; if (this.glided > 1) this.flag.glide = true;
    if (Math.hypot(p.x, p.z) < 34 && p.y > 60) this.flag.sanctum = true;

    this.feather(p); this.melody(dt, p); this.hoops(dt, P); this.weave(dt); this.drawProps(t);
    const cur = STEPS.find((s) => !s.done(this)) || null;
    if (cur !== this.step) this.enter(cur); this.stepT += dt; if (cur?.hints && this.stepT > HINT_AFTER && !this.offered) { this.offered = true; this.showGuide(); }
    if (this.guide > 0) { this.guide -= dt; this.petals(dt, cur); }
  }
  enter(s) {
    const first = !this.step && this.log.length > 1; this.step = s; this.stepT = 0; this.hints = 0; this.offered = false; if (s) this.note(s.id); this.showGuide(); if (s?.at && s.id !== 'melody') this.guide = first ? 0 : 7;
    if (!s && !this.flag.told) { this.flag.told = true; setTimeout(() => this.G.ui.place('The sky begins to turn', 'This is as far as the journey goes for now. Feathers still wait on both islands', 9000), 6500); this.G.save.queue(); }
  }
  showGuide() { const s = this.step; this.G.ui.guide(s ? { title: s.name ? `${s.name}` : '', keys: s.keys || '', text: s.text(this.G), hint: this.hints ? this.hintText() : '', offer: this.offered || this.hints > 0 ? (this.hints >= (s.hints?.length || 0) ? 'Skip this puzzle' : 'Another hint') : '', first: !this.hints } : null); }
  hintText() { const h = this.step.hints[this.hints - 1]; return typeof h === 'function' ? h(this) : h; }
  /** H: three clearer and clearer hints, then the wind solves it for you. No penalty. */
  hint() {
    const s = this.step; if (!s) return; if (!s.hints) { this.listen(); return; }
    if (this.hints < s.hints.length) { this.hints++; this.note('hint ' + s.id); if (s.id === 'hoops' && this.hints >= 3) this.keep = true; this.showGuide(); return; }
    this.note('skip ' + s.id); if (s.id === 'rings') { this.rings.fill(0); } this.solve(s.id);
  }
  listen() { if (!this.step?.at) { this.G.ui.note(this.step ? 'The wind has nothing to say yet' : 'The wind is content'); return; } this.guide = 6; this.G.audio.whoosh(.35); }
  petals(dt, s) { // a stream of petals drifting toward the goal
    if (!s?.at) return; const G = this.G, g = s.at(this), e = G.player.eye, dx = g[0] - e.x, dy = g[1] - e.y, dz = g[2] - e.z, d = Math.hypot(dx, dy, dz); if (d < 3) { this.guide = 0; return; }
    this.pt = (this.pt || 0) + dt; while (this.pt > .035) { this.pt -= .035; const k = 2.5 + Math.random() * Math.min(12, d * .8), r = () => (Math.random() - .5) * 2.2, sp = 5 + Math.random() * 3; G.fx.spawn(e.x + dx / d * k + r(), e.y + dy / d * k + r() * .6 - .2, e.z + dz / d * k + r(), dx / d * sp, dy / d * sp + Math.random() * .5, dz / d * sp, 1.5, 2.2, 1.0, 1.5, .055 + Math.random() * .04, 0, .15, 1, 1); }
  }

  // ---- feathers ----
  feather(p) {
    for (let i = 0; i < this.spots.length; i++) { const s = this.spots[i]; if (this.feathers.has(i) || Math.hypot(s[0] - p.x, s[1] - p.y - .9, s[2] - p.z) > 2) continue;
      const G = this.G, before = flapsFor(this.feathers.size); this.feathers.add(i); applyAbilities(G); const now = flapsFor(this.feathers.size), left = nextFlapAt(this.feathers.size) - this.feathers.size;
      G.fx.burst(s[0], s[1], s[2], 34, 4, 1.4, 3, 2.3, .9, .06, 1, 1, 1); G.fx.light(s[0], s[1], s[2], 12, 5, 3.6, 1.4, 1.2); G.audio.feather(); this.note('feather ' + i); G.save.queue();
      if (now > before) G.ui.big(now === 1 ? 'A wind feather' : 'Lighter still', now === 1 ? 'Press Space again in the air to flap once' : `You can now flap ${now} times before landing`, 5200); else G.ui.note(`Wind feather. ${left} more for another flap`, 3200); }
  }

  // ---- Sakura 1: repeat the melody ----
  onChime(x, y, z) { // returns the bell to play, or -1 for ordinary chimes
    const k = SAKURA.chimes.findIndex((c) => c[0] === x && c[1] === y && c[2] === z);
    if (k >= 0) { this.shine(k); if (!this.solved.has('melody')) this.ring(k); return NOTES[k]; }
    if (x === SAKURA.pillar.x && y === SAKURA.pillar.chime && z === SAKURA.pillar.z) { this.solve('pillar'); return HIGH; } return -1;
  }
  ring(k) {
    this.play = null; this.replay = 0; this.rung.push(k); const n = this.tune.length, r = this.rung;
    if (r.length >= n && this.tune.every((v, i) => r[r.length - n + i] === v)) { this.solve('melody'); return; }
    if (r.length % n === 0) { this.G.ui.note('Not quite. Listen once more'); this.replay = 1.6; r.length = 0; }
  }
  shine(k) { const c = SAKURA.chimes[k], f = this.G.fx; f.light(c[0] + .5, c[1] + 1, c[2] + .5, 11, 2.5, 5, 9, .9); f.burst(c[0] + .5, c[1] + 1.2, c[2] + .5, 16, 3, 1, 1, 1.9, 3, .06, -1, 1, 1); f.spawn(c[0] + .5, c[1] + .8, c[2] + .5, 0, 1.2, 0, 1.1, 1, 2, 3, 1.4, 0, 0, 2, 1); }
  sing() { this.play = { i: 0, t: .5 }; this.rung.length = 0; }
  melody(dt, p) {
    if (this.solved.has('melody')) return; const h = SAKURA.harp, near = Math.hypot(p.x - h[0], p.z - h[2]) < 11 && Math.abs(p.y - h[1]) < 5;
    if (near && !this.near && !this.rung.length) this.sing(); this.near = near;
    if (this.replay > 0 && (this.replay -= dt) <= 0) this.sing();
    const s = this.play; if (s && (s.t -= dt) <= 0) { const k = this.tune[s.i++]; this.G.audio.bell(NOTES[k]); this.shine(k); s.t = .75; if (s.i >= this.tune.length) this.play = null; }
  }

  // ---- Sakura 3: glide through six hoops ----
  hoops(dt, P) {
    if (this.solved.has('hoops') || !this.solved.has('melody')) return; const p = P.pos, R = this.G.settings.gentle ? 4.6 : 3.5;
    if (P.ground) { if (this.air && this.lit.size) { this.flights++; if (this.flights >= 3) this.keep = true; if (!this.keep && !this.G.settings.gentle) { this.lit.clear(); this.G.ui.note('So close. The geyser will lift you again'); } } this.air = false; return; }
    this.air = true;
    SAKURA.hoops.forEach((h, k) => { if (this.lit.has(k) || Math.hypot(h[0] - p.x, h[1] - p.y - .9, h[2] - p.z) > R) return; this.lit.add(k); const G = this.G; G.audio.bell(k); G.fx.burst(h[0], h[1], h[2], 40, 6, 1.3, 3, 1.1, 1.9, .07, 1, 1, 1); G.fx.light(h[0], h[1], h[2], 14, 6, 2, 4, .8); P.vel.y = Math.max(P.vel.y, .6); });
    if (this.lit.size === SAKURA.hoops.length) this.solve('hoops');
  }

  // ---- Sanctuary: align the Astrolabe ----
  turn(i) { if (this.solved.has('rings')) return; for (const r of SANCTUM.turns[i]) this.rings[r] = (this.rings[r] + 1) % 4; const G = this.G, c = SANCTUM.pedestals[i]; G.audio.gear(); G.fx.light(c[0] + .5, c[1] + 1, c[2] + .5, 9, 5, 4, 1.6, .7); G.player.shake = Math.max(G.player.shake, .12); if (this.rings.every((v) => v === 0)) { this.stepT = 0; setTimeout(() => this.solve('rings'), 900); } }
  ringAnswer() { const [a, b, c] = this.rings, z = (4 - c) % 4, y = (8 - b - z) % 4, x = (8 - a - y) % 4; const w = (n, s) => (n ? `${s} stone ${n === 1 ? 'once' : n === 2 ? 'twice' : 'three times'}` : ''); return 'From here: ' + [w(z, 'right'), w(y, 'middle'), w(x, 'left')].filter(Boolean).join(', ') + '.'; }

  // ---- solving and healing ----
  solve(id) {
    if (this.solved.has(id)) return; this.solved.add(id); this.note('solved ' + id); const G = this.G, P = G.player, st = STEPS.find((s) => s.id === id), at = st.at(this); applyAbilities(G);
    G.audio.chord([0, 7, 12, 16]); G.fx.startRipple(at[0], at[1], at[2], 1.6, 1.1, 1.5, 26); G.fx.burst(at[0], at[1] + 1, at[2], 60, 7, 1.8, 3, 1.6, 2.2, .08, 1, 1, 1); G.save.queue(); if (this.flag.opened) G.wantThumb = 'save';
    if (id === 'melody') { this.weaves.push({ v: blossomVoxels(), i: 0, t: 0, n: 60, pop: true }); G.ui.big('The wind remembers you', 'Hold Space in the air to glide', 6000); }
    else if (id === 'rings') { G.fauna.astro = null; G.fx.shock(...SANCTUM.astrolabe, 40, 1.6, 2.2, 1.7, .7); G.ui.big('The Astrolabe turns again', 'The Sanctuary waystone is ready to wake', 5200); P.shake = .4; }
    else { const left = this.threadsLeft(st.isle); G.ui.big(id === 'hoops' ? 'You ride the wind' : 'The high chime rings', left ? `${left} ${left === 1 ? 'thread' : 'threads'} still silent on this island` : 'The waystone is ready to wake', 4600); }
  }
  onWake(i) {
    this.note('healed ' + i); this.fronts[i] = Math.max(this.fronts[i], 1); const G = this.G; U.uWave.value.set(this.stone(i)[0], this.stone(i)[2], 0, 0);
    if (i === ISLE.SAKURA) { this.weaves.push({ v: bridgeVoxels(), i: 0, t: -3.5, n: 26, pop: false }); for (const b of [B.SAKURA_LEAVES, B.LANTERN, B.RUIN]) if (!this.known.has(b)) { this.known.add(b); if (G.hotbar.length < 9) G.hotbar.push(b); } G.ui.buildBar(); }
    if (i === ISLE.SANCTUARY) setTimeout(() => G.ui.big('The star chart opens', 'Press J to read it. Press B for your new tool, the island sculptor', 7000), 5600);
    G.ui.phase(G.phase.index); G.save.queue();
  }
  weave(dt) { // reveal prepared voxels in small batches so remeshing never stalls a frame
    const w = this.weaves[0]; if (!w) return; w.t += dt; if (w.t < .13) return; w.t = 0; const W = this.G.world, fx = this.G.fx; this.sys = true;
    for (let k = 0; k < w.n && w.i < w.v.length; k++) { const [x, y, z, id, soft] = w.v[w.i]; if (!W.loaded(x, z)) break; w.i++; const b = W.get(x, y, z); if (soft && b && KIND[b] !== K_PLANT) continue; if (id && this.G.player.intersects(x, y, z)) continue; W.set(x, y, z, id); if (id && k % (w.pop ? 5 : 3) === 0) fx.spawn(x + .5, y + .5, z + .5, Math.random() - .5, 1 + Math.random(), Math.random() - .5, 1.1, 2.4, 1.5, 1.2, .1, -.3, .5, 1, 1); }
    this.sys = false; if (w.i < w.v.length) { if (w.i && !w.pop && Math.random() < .5) this.G.audio.tap('wood'); } else { this.weaves.shift(); this.G.save.queue(); }
  }
  /** After loading, finish anything that was still growing when the world was saved. */
  resume() { const W = this.G.world, miss = (v) => { const e = v[v.length >> 1]; return W.loaded(e[0], e[2]) && W.get(e[0], e[1], e[2]) !== e[3]; }; if (this.solved.has('melody')) { const v = blossomVoxels(); if (miss(v)) this.weaves.push({ v, i: 0, t: 0, n: 90, pop: true }); } if (this.G.marks.awake.has(ISLE.SAKURA)) { const v = bridgeVoxels(); if (miss(v)) this.weaves.push({ v, i: 0, t: 0, n: 40, pop: false }); } }

  // ---- interaction ----
  target() { const h = this.G.tools.hit, eq = (c) => h.x === c[0] && h.y === c[1] && h.z === c[2]; if (!h.hit || h.t > 6.5) return null; if (eq(SAKURA.harp)) return ['harp', 0]; const r = SANCTUM.pedestals.findIndex(eq); return r >= 0 ? ['ring', r] : null; }
  interact() { const t = this.target(); if (!t) return false; if (t[0] === 'harp') { if (!this.solved.has('melody')) { this.sing(); this.replay = 0; } else this.G.chime(...SAKURA.chimes[0]); return true; } if (this.solved.has('rings')) return false; this.turn(t[1]); return true; }
  /** '' for none, null to let the ordinary prompts decide. A leading ~ shows text without the E key. */
  prompt(i) {
    if (i >= 0) { const n = this.threadsLeft(i); return n === 0 ? 'Wake the waystone' : n < 0 ? '~This island is not ready to heal yet' : `~${n === 1 ? 'One thread is' : n + ' threads are'} still silent on this island`; }
    const t = this.target(); if (t?.[0] === 'harp' && !this.solved.has('melody')) return 'Hear the melody again'; if (t?.[0] === 'ring' && !this.solved.has('rings')) return 'Turn the ring'; return null;
  }
  reset() { // R: start the current puzzle over
    const s = this.step?.id, G = this.G;
    if (s === 'melody') this.sing(); else if (s === 'pillar') { this.sys = true; G.world.revertBox(...WARDS.pillar); this.sys = false; G.ui.note('Your blocks were cleared'); } else if (s === 'hoops') { this.lit.clear(); const g = SAKURA.geyser; G.player.teleport(g[0] - 3, g[1] + 1.05, g[2] + .5); G.player.yaw = -1.5; G.player.pitch = 0; } else if (s === 'rings') { this.rings.splice(0, 3, ...SANCTUM.start); G.audio.gear(); } else G.ui.note('Nothing to reset here');
  }
  openChart() { if (!this.G.marks.awake.has(ISLE.SANCTUARY)) this.G.ui.note('The star chart waits at the Sanctuary'); else this.G.pause('journal'); }
  isleName(i) { return BIOMES[i]; }
}
