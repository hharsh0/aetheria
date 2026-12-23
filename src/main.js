// Bootstrap, input, and the frame loop.
import * as THREE from 'three';
import { Audio } from './audio/audio.js';
import { Engine, QUALITY } from './engine/engine.js';
import { U } from './engine/materials.js';
import { PHASES, PhaseController } from './engine/phases.js';
import { World } from './engine/world.js';
import { Fauna } from './game/fauna.js';
import { FX } from './game/fx.js';
import { Landmarks } from './game/landmarks.js';
import { Player, raycast } from './game/player.js';
import { Save, decodeEdits } from './game/save.js';
import { STAMPS, Tools } from './game/tools.js';
import { B, BIOMES, BLOCKS, FLUID } from './shared/blocks.js';
import { hashString } from './shared/noise.js';
import { UI } from './ui/ui.js';

const WORDS = [['amber', 'silver', 'drifting', 'hollow', 'gilded', 'violet', 'quiet', 'ember', 'frosted', 'singing'], ['heron', 'lantern', 'spire', 'orchard', 'comet', 'harbor', 'willow', 'anvil', 'meadow', 'tide']];
const DEFAULT_BAR = [B.GRASS, B.MARBLE, B.RUIN, B.PLANKS, B.SAKURA_LEAVES, B.LANTERN, B.CYAN_CRYSTAL, B.BOUNCE, B.CHARGE];

class Game {
  constructor() {
    const canvas = document.getElementById('view'); this.canvas = canvas;
    this.settings = { quality: '', dist: 0, fov: 74, master: 80, music: 55, sfx: 90, sens: 100, dyn: true, tel: false, auto: true, ...Save.settings() };
    this.engine = new Engine(canvas);
    if (!QUALITY[this.settings.quality]) this.settings.quality = this.engine.software ? 'Performance' : this.engine.integrated ? 'Balanced' : 'High';
    this.phase = new PhaseController(U); this.audio = new Audio(); for (const k of ['master', 'music', 'sfx']) this.audio.vol[k] = this.settings[k] / 100;
    this.seedText = new URLSearchParams(location.search).get('seed') || 'aetheria';
    this.world = new World(hashString(this.seedText), this.engine.arenas); this.engine.bindWorld(this.world);
    this.player = new Player(this.world); this.fx = new FX(this.engine.scene, this.engine.mats, this.world); this.fauna = new Fauna(this.engine.scene, this.engine.mats, this.world.gen);
    this.hotbar = DEFAULT_BAR.slice(); this.slot = 0; this.brushMax = 8; this.stampScale = 1; this.blast = 1; this.photo = false; this.playing = false; this.paused = false; this.state = 'load';
    this.marks = new Landmarks(this.engine.scene, this); this.tools = new Tools(this); this.save = new Save(this); this.ui = new UI(this);
    this.marks.bind(this.world.gen); this.ui.stones(this.marks.awake); this.ui.phase(0); this.phase.onChange = (i) => { this.ui.phase(i); if (this.playing) this.ui.note(PHASES[i].name); };
    this.world.onEdit = (x, y, z, id, old) => { this.tools.noteEdit(x, y, z, id, old); this.save.queue(); };
    this.setQuality(this.settings.quality, this.settings.dist); this.bindPlayer(); this.spawn();
    this.inp = { f: 0, r: 0, jump: false, sprint: false, down: false, lmb: false, rmb: false, lp: false, rp: false, buf: 0 }; this.keys = Object.create(null); this.bindInput();
    this.fov = this.settings.fov; this.pcam = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, tyaw: 0, tpitch: 0, fov: 60, tfov: 60 }; this.extra = { warp: 0, dim: 0 }; this.last = 0; this.tel = 0; this.bolt = 6; this.sky = 1; this.biome = -1; this.focus = new THREE.Vector3(); this.mix = { wind: 0, rain: 0, alt: 0, under: false, sky: 1, speed: 0, fall: 99, phase: 0 };
    this.t0 = performance.now(); this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
  }

  // ---- world lifecycle ----
  spawn() { // hand-composed terrace; verified against the generator so the player always stands on open ground
    const g = this.world.gen; let x = 12, z = 103; const y = g.surface(x, z); this.player.teleport(x + .5, (y > 0 ? y : 70) + 1.02, z + .5); this.player.yaw = -.02; this.player.pitch = -.035; this.checkSpawn = true;
  }
  ensureSpawn() { // once blocks exist: lift out of anything solid and never start over the void
    const p = this.player.pos, w = this.world; if (!w.loaded(Math.floor(p.x), Math.floor(p.z))) return; this.checkSpawn = false;
    let n = 0; while (this.player.blocked(p.x, p.y, p.z) && n++ < 60) p.y += 1; n = 0; while (!this.player.blocked(p.x, p.y - .1, p.z) && n++ < 40 && p.y > 8) p.y -= 1; this.player.safe.copy(p);
  }
  newWorld(seed) { this.seedText = seed || WORDS[0][Math.random() * 10 | 0] + '-' + WORDS[1][Math.random() * 10 | 0] + '-' + (Math.random() * 900 + 100 | 0); this.world.reset(hashString(this.seedText)); this.marks.bind(this.world.gen); this.ui.stones(this.marks.awake); this.player.fly = false; this.player.rescue = 0; this.tools.react.length = this.tools.fuse.length = 0; this.spawn(); this.biome = -1; }
  load() {
    const d = this.save.read(); if (!d) return false;
    let e; try { e = decodeEdits(d.edits); } catch (x) { console.warn(x); return false; }
    this.newWorld(d.seed); this.world.edits = e; this.player.teleport(...d.pos); this.checkSpawn = false; [this.player.yaw, this.player.pitch] = d.look; this.player.fly = !!d.fly; this.phase.set(d.phase, .5);
    for (const i of d.awake) this.marks.awake.add(i); this.marks.refresh(); this.ui.stones(this.marks.awake); this.hotbar = d.bar.filter((id) => BLOCKS[id]); this.slot = d.slot; this.ui.buildBar(); return true;
  }
  setQuality(k, dist) { this.settings.quality = k; this.engine.setQuality(k); this.settings.dist = dist || QUALITY[k].radius; this.fx.density = QUALITY[k].density; this.world.radius = this.settings.dist; this.world.settled = false; this.ui.quality(k); this.storeSettings(); }
  setDistance(v) { this.world.radius = v; this.world.settled = false; this.world.pcx = 1e9; }
  storeSettings() { Save.settings(this.settings); }

  bindPlayer() {
    const P = this.player, on = P.on, A = this.audio, foot = () => { const w = this.world, p = P.pos, id = w.get(Math.floor(p.x), Math.floor(p.y - .1), Math.floor(p.z)); return BLOCKS[id].s || 'stone'; };
    on.step = () => A.step(P.swim ? 'water' : foot()); on.land = (f) => { A.land(f); A.step(foot()); if (f > 14) { P.shake = Math.min(.4, f * .012); this.fx.startRipple(P.pos.x, P.pos.y, P.pos.z, .5, .7, .8, 7); } };
    on.geyser = (p) => { A.whoosh(1); for (let i = 0; i < 5; i++) this.fx.spawn(p.x, p.y + .1 + i * .2, p.z, 0, 4 + i * 3.4, 0, 1.3, .6, 1.3, 1.2, 1.9, 0, .2, 2, 1); this.fx.burst(p.x, p.y, p.z, 30, 8, 1, .7, 1.4, 1.3, .06, -3, 1, 1); };
    on.bounce = (v) => { A.bounce(v); this.fx.spawn(P.pos.x, P.pos.y + .1, P.pos.z, 0, .4, 0, .6, 1.6, .8, 2.4, 2.4, 0, 0, 2, 1); }; on.chime = (p) => this.chime(Math.floor(p.x), Math.floor(p.y - .1), Math.floor(p.z)); on.portal = () => this.marks.enter();
    on.splash = (f) => { A.mat('water', .7); this.fx.burst(P.pos.x, P.pos.y + .6, P.pos.z, 30, 5, .9, f === 2 ? 5 : .9, f === 2 ? 1.6 : 1, f === 2 ? .3 : 1, .07, 11, 1, f === 2 ? 1 : 0); }; on.scorch = () => { A.hiss(); P.shake = .35; this.fx.burst(P.pos.x, P.pos.y, P.pos.z, 24, 5, .9, 5, 1.6, .3, .08, 5, 1, 1); }; on.rescue = () => { A.whoosh(1); this.ui.note('An updraft carries you home'); };
  }
  chime(x, y, z) { this.audio.bell(((x * 3 + z * 5) % 10 + 10) % 10); this.fx.startRipple(x + .5, y + .5, z + .5, .7, 1.3, 2.2, 11); this.fx.burst(x + .5, y + 1, z + .5, 8, 2.4, .9, 1, 1.7, 2.6, .05, -1, 1, 1); }
  selected() { return this.hotbar[this.slot]; }
  assign(id) { this.hotbar[this.slot] = id; this.ui.buildBar(); }
  pick(i) { this.slot = (i + this.hotbar.length) % this.hotbar.length; this.ui.slot(this.slot); }

  // ---- input ----
  lock() { const p = this.canvas.requestPointerLock?.(); if (p && p.catch) p.catch(() => {}); }
  begin() { if (this.playing) return; document.activeElement?.blur(); this.audio.start(); this.playing = true; this.state = 'play'; this.ui.closeTitle(); this.ui.hud(true); this.lock(); this.introT = 0; }
  resume() { this.paused = false; this.ui.show(''); this.lock(); }
  pause(p = 'menu') { this.paused = p === 'menu'; this.ui.show(p); this.clearInput(); document.exitPointerLock?.(); }
  clearInput() { for (const k in this.keys) this.keys[k] = false; this.inp.lmb = this.inp.rmb = this.inp.lp = this.inp.rp = false; }
  bindInput() {
    const K = this.keys, inp = this.inp, c = this.canvas; let lastSpace = 0;
    addEventListener('keydown', (e) => {
      if (!this.playing || e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') return; const k = e.code;
      if (['Tab', 'Space', 'F3', 'KeyF', 'Slash'].includes(k) && !(this.ui.open && k === 'Space')) e.preventDefault();
      if (k === 'Tab') { if (!e.repeat) { if (this.ui.open === 'palette') this.resume(); else if (!this.ui.open && !this.photo) this.pause('palette'); } return; }
      if (k === 'Escape' && this.ui.open) { this.resume(); return; }
      if (/^Digit[1-5]$/.test(k)) { this.phase.set(+k[5] - 1); return; }
      if (k === 'KeyM' && !e.repeat) { this.ui.note(this.audio.toggle() ? 'Sound off' : 'Sound on'); return; }
      if (this.ui.open) return; if (e.repeat) return; K[k] = true;
      switch (k) {
        case 'Space': { if (!this.photo) inp.buf = .12; const n = performance.now(); if (n - lastSpace < 280 && !this.photo) { this.player.fly = !this.player.fly; this.ui.note(this.player.fly ? 'Flight on' : 'Flight off'); lastSpace = 0; } else lastSpace = n; break; }
        case 'KeyB': this.tools.setMode(this.tools.mode + (e.shiftKey ? -1 : 1)); break;
        case 'BracketLeft': this.tools.bracket(-1); break; case 'BracketRight': this.tools.bracket(1); break;
        case 'KeyQ': this.pick(this.slot - 1); break; case 'KeyE': this.interact(); break; case 'KeyF': this.togglePhoto(); break; case 'Escape': this.pause(); break;
        case 'F3': this.settings.tel = !this.settings.tel; document.getElementById('telemetry').hidden = !this.settings.tel; document.getElementById('s-tel').checked = this.settings.tel; this.storeSettings(); break;
      }
    });
    addEventListener('keyup', (e) => { K[e.code] = false; }); addEventListener('blur', () => this.clearInput());
    c.addEventListener('mousedown', (e) => { if (!this.playing || this.ui.open) return; if (document.pointerLockElement !== c) { this.lock(); if (!this.noLock) return; } if (this.photo) { if (e.button === 0) this.shoot = true; return; } if (e.button === 0) { inp.lmb = inp.lp = true; } if (e.button === 2) { inp.rmb = inp.rp = true; } if (e.button === 1) { e.preventDefault(); const h = this.tools.hit; if (h.hit && !BLOCKS[h.id].hidden) this.assign(h.id); } });
    addEventListener('mouseup', (e) => { if (e.button === 0) inp.lmb = false; if (e.button === 2) inp.rmb = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { if (document.pointerLockElement !== c && !this.noLock) return; const mx = Math.max(-300, Math.min(300, e.movementX)), my = Math.max(-300, Math.min(300, e.movementY)), s = .0022 * this.settings.sens / 100 * (this.photo ? this.pcam.fov / 74 : 1); const t = this.photo ? this.pcam : null; if (t) { t.tyaw -= mx * s; t.tpitch = THREE.MathUtils.clamp(t.tpitch - my * s, -1.55, 1.55); } else { this.player.yaw -= mx * s; this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - my * s, -1.55, 1.55); } });
    addEventListener('wheel', (e) => { if (!this.playing || this.ui.open) return; if (this.photo) { this.pcam.tfov = THREE.MathUtils.clamp(this.pcam.tfov + Math.sign(e.deltaY) * 4, 14, 110); this.ui.lens(this.pcam.tfov); } else this.pick(this.slot + Math.sign(e.deltaY)); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== c && this.playing && !this.ui.open && !this.noLock) this.pause(); });
    addEventListener('beforeunload', () => { if (this.playing && this.save.dirty) this.save.write(); });
  }
  interact() {
    const i = this.marks.nearest(this.player.pos); if (i >= 0) { this.marks.awaken(i); return; }
    const h = this.tools.hit; if (h.hit && h.t < 6.5 && BLOCKS[h.id].use && h.id !== B.WAYSTONE && this.tools.use(h)) return; this.pick(this.slot + 1);
  }
  togglePhoto() { this.photo = !this.photo; const c = this.pcam; if (this.photo) { c.pos.copy(this.engine.camera.position); c.vel.set(0, 0, 0); c.yaw = c.tyaw = this.player.yaw; c.pitch = c.tpitch = this.player.pitch; c.fov = c.tfov = this.fov; this.ui.lens(c.fov); } this.ui.hud(!this.photo); this.ui.photo(this.photo); this.clearInput(); }

  // ---- frame ----
  loop(now) {
    requestAnimationFrame(this.loop); const raw = Math.min(.25, (now - (this.last || now)) / 1000); this.last = now; const dt = Math.min(.05, raw);
    if (raw > 0) this.engine.adapt(raw);
    this.tick(dt, now);
  }
  tick(dt, now) {
    const P = this.player, W = this.world, cam = this.engine.camera, K = this.keys, inp = this.inp, ph = this.phase, live = this.playing && !this.paused;
    U.uTime.value += this.paused ? 0 : dt; ph.update(live ? dt : 0); U.uWindT.value += this.paused ? 0 : dt * (.6 + ph.get('wind') * .75);
    if (this.checkSpawn) this.ensureSpawn();
    if (live) {
      const ph0 = this.photo; inp.f = ph0 ? 0 : (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0); inp.r = ph0 ? 0 : (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0); inp.jump = !ph0 && !!K.Space; inp.sprint = !!(K.ShiftLeft || K.ShiftRight); inp.down = !!K.KeyC;
      P.gravity = ph.get('gravity'); P.glidePower = ph.get('glide'); P.update(dt, inp);
      if (!ph0) { P.gliding = P.glide; this.tools.update(dt, inp); } else { this.tools.box.visible = this.tools.ball.visible = this.tools.arc.visible = this.tools.crack.visible = false; this.tools.step(dt); }
      this.marks.update(dt); this.weather(dt, ph); this.save.update(dt); this.look(dt);
    }
    // camera
    const L = W.lightAt(Math.floor(P.pos.x), Math.floor(P.pos.y + 1.6), Math.floor(P.pos.z)); this.sky += ((L >> 4) / 15 - this.sky) * Math.min(1, dt * 3);
    if (this.photo) this.photoCam(dt, cam); else {
      const s = P.shake * P.shake * .09, t = U.uTime.value; cam.position.copy(P.eye); if (!live && !this.playing) { P.eye.set(P.pos.x, P.pos.y + 1.62, P.pos.z); cam.position.copy(P.eye); }
      const idle = this.playing ? 0 : 1; cam.rotation.set(P.pitch + Math.sin(t * 47) * s + idle * Math.sin(t * .13) * .015, P.yaw + Math.cos(t * 41) * s + idle * Math.sin(t * .1) * .07, P.roll + Math.sin(t * 37) * s * .7);
      const sp = Math.hypot(P.vel.x, P.vel.z), want = this.settings.fov + (P.sprint ? 5 : 0) + (P.glide || P.fly ? Math.min(14, sp * .42) : 0); this.fov += (want - this.fov) * Math.min(1, dt * 6); const f = this.fov + this.marks.warp * this.marks.warp * 62; if (Math.abs(cam.fov - f) > .01) { cam.fov = f; cam.updateProjectionMatrix(); }
    }
    const c = cam.position, wet = FLUID[W.get(Math.floor(c.x), Math.floor(c.y), Math.floor(c.z))] === 1; U.uUnder.value = wet ? 1 : 0; U.uPlayer.value.copy(P.pos);
    this.focus.copy(this.photo ? c : P.pos); W.update(this.focus.x, this.focus.z); this.fx.update(this.paused ? 0 : dt, ph, P, this.sky); this.fauna.update(this.paused ? 0 : dt, U.uTime.value, P.pos.x, P.pos.y, P.pos.z);
    this.extra.warp = this.marks.warp; this.extra.dim = this.state === 'load' ? 1 : 0; if (P.rescue > 0) this.extra.warp = Math.sin(Math.min(1, P.rescue) * Math.PI) * .22;
    this.engine.render(ph, this.focus, this.extra); if (this.shoot) { this.shoot = false; this.snapshot(); }
    const m = this.mix; m.wind = ph.get('wind'); m.rain = ph.get('rain'); m.alt = P.pos.y; m.under = P.under; m.sky = this.sky; m.speed = P.vel.length(); m.fall = this.fx.fallNear; m.phase = ph.index; this.audio.update(dt, m);
    if (this.state === 'load') this.loading(now); else this.ui.frame(dt);
    if ((this.tel += dt) > .4) { this.tel = 0; if (this.settings.tel) { const e = this.engine; this.ui.telemetry(`${Math.round(1000 / e.ms)} fps  ${e.ms.toFixed(1)} ms\n${e.callsAll} draw calls for ${e.ranges} chunk meshes  ${(e.tris / 1000).toFixed(0)}k triangles\n${W.chunks.size} chunks  ${W.pending} pending  ${W.lods.size} far tiles\n${e.post.w}×${e.post.h}  ${e.quality}\n${P.pos.x.toFixed(1)}  ${P.pos.y.toFixed(1)}  ${P.pos.z.toFixed(1)}`); } }
  }
  loading(now) { // reveal only when the opening vista is meshed, shaders are warm, and distant tiles exist
    const W = this.world, need = Math.min(6, W.radius); let done = 0; for (const t of W.lods.values()) if (t.done) done++; const k = Math.min(1, W.nearReady / need) * .8 + Math.min(1, done / 40) * .2; this.ui.loading(k, k > .8 ? 'Lighting the lanterns' : ''); if ((k >= .999 && !W.results.length) || now - this.t0 > 25000) { this.state = 'title'; this.ui.ready(!!this.save.read(), this.seedText); }
  }
  look(dt) { // contextual prompts and biome titles
    if ((this.lk = (this.lk || 0) - dt) > 0) return; this.lk = .15; const P = this.player, i = this.marks.nearest(P.pos), h = this.tools.hit; this.ui.prompt(this.photo ? '' : i >= 0 ? 'Awaken the waystone' : h.hit && h.t < 6.5 && this.tools.mode === 0 ? { [B.CHIME]: 'Ring the chime', [B.CHARGE]: 'Light the charge', [B.KEYSTONE]: 'Open or close the gate' }[h.id] || '' : '');
    if (P.ground) { const b = this.world.biomeAt(Math.floor(P.pos.x), Math.floor(P.pos.z)); if (b !== this.biome) { this.biome = b; this.ui.place(BIOMES[b]); } }
  }
  weather(dt, ph) { if (ph.get('rain') < .6) return; this.bolt -= dt; if (this.bolt > 0) return; this.bolt = 3.5 + Math.random() * 9; const a = this.player.yaw + (Math.random() - .5) * 2.6, d = 70 + Math.random() * 210, x = this.player.pos.x - Math.sin(a) * d, z = this.player.pos.z - Math.cos(a) * d, y = this.world.gen.surface(Math.round(x), Math.round(z)), c = this.engine.camera.position; this.fx.strike(c.x, c.y, c.z, x, y > 0 ? y : 4, z); if (y > 0) this.fx.light(x, y + 3, z, 45, 5, 7, 11, .5); this.audio.thunder(d); }
  photoCam(dt, cam) {
    const c = this.pcam, K = this.keys, s = (K.ShiftLeft ? 34 : 11), k = 1 - Math.exp(-dt * 2.6), q = 1 - Math.exp(-dt * 7); c.yaw += (c.tyaw - c.yaw) * q; c.pitch += (c.tpitch - c.pitch) * q; c.fov += (c.tfov - c.fov) * q;
    const f = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0), r = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0), u = (K.Space ? 1 : 0) - (K.KeyC ? 1 : 0), sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), cp = Math.cos(c.pitch);
    c.vel.x += ((-sy * cp * f + cy * r) * s - c.vel.x) * k; c.vel.y += ((Math.sin(c.pitch) * f + u) * s - c.vel.y) * k; c.vel.z += ((-cy * cp * f - sy * r) * s - c.vel.z) * k; c.pos.addScaledVector(c.vel, dt); cam.position.copy(c.pos); cam.rotation.set(c.pitch, c.yaw, 0); if (Math.abs(cam.fov - c.fov) > .01) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
  }
  snapshot() { this.canvas.toBlob((b) => { if (!b) return; const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = `aetheria-${this.seedText}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); }); this.audio.tap('wood'); this.ui.poke(); }
}

try {
  const t = document.createElement('canvas').getContext('webgl2'); if (!t) throw new Error('no-webgl2'); t.getExtension('WEBGL_lose_context')?.loseContext();
  window.AETHERIA = new Game();
  Object.assign(window.AETHERIA, { __rc: raycast, __fl: FLUID, __B: B }); // console/debug access
} catch (e) { console.error(e); UI.fatal(e.message === 'no-webgl2' ? 'Aetheria needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.' : 'Aetheria could not start: ' + e.message); }
export { STAMPS };
