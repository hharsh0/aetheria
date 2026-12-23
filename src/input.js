// Keyboard and mouse. Two mouse styles:
//   lock  the mouse turns the camera; Esc hands it back and opens the menu
//   free  the cursor stays visible: point at blocks, hold right and drag to look, short right click to place
import * as THREE from 'three';
import { BLOCKS } from './shared/blocks.js';

const clamp = THREE.MathUtils.clamp, DRAG = 5; // pixels of travel before a right press counts as looking

export class Input {
  constructor(G) {
    this.G = G; this.canvas = G.canvas; this.keys = Object.create(null); this.sprintOn = false;
    this.state = { f: 0, r: 0, jump: false, sprint: false, down: false, lmb: false, rmb: false, lp: false, rp: false, buf: 0, flap: false };
    this.mx = 0; this.my = 0; this.drag = null; this.refused = 0; this.lastSpace = 0; this.v = new THREE.Vector3(); this.prompt = '';
    this.bind();
  }
  get free() { return this.G.settings.mouse === 'free'; }
  get locked() { return document.pointerLockElement === this.canvas; }

  lock() {
    if (this.free || this.G.noLock) return;
    const p = this.canvas.requestPointerLock?.();
    if (p && p.then) p.then(() => { this.refused = 0; }, () => {}); else if (!this.canvas.requestPointerLock) this.refuse();
  }
  refuse() { // Chrome refuses for about a second after Esc, which is normal; a browser that always refuses gets the visible cursor
    if (++this.refused < 6) return; this.refused = 0; this.G.setMouse('free'); this.G.ui.note('Your browser keeps the cursor visible. Hold the right button and drag to look', 6000);
  }
  release() { this.clear(); document.exitPointerLock?.(); }
  clear() { for (const k in this.keys) this.keys[k] = false; const s = this.state; s.lmb = s.rmb = s.lp = s.rp = s.flap = false; this.drag = null; this.sprintOn = false; }

  bind() {
    const G = this.G, c = this.canvas, s = this.state;
    addEventListener('keydown', (e) => this.key(e));
    addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    addEventListener('blur', () => this.clear());
    addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('mousedown', (e) => {
      if (!G.playing || G.ui.open) return;
      this.move(e);
      if (!this.free && !this.locked) { this.lock(); if (!G.noLock) return; }
      if (G.photo) { if (e.button === 0) G.shoot = true; if (e.button === 2 && this.free) this.drag = { x: e.clientX, y: e.clientY, on: true }; return; }
      if (e.button === 0) s.lmb = s.lp = true;
      if (e.button === 2) { if (this.free) this.drag = { x: e.clientX, y: e.clientY, on: false }; else s.rmb = s.rp = true; }
      if (e.button === 1) { e.preventDefault(); const h = G.tools.hit; if (h.hit && !BLOCKS[h.id].hidden && G.knows(h.id)) G.assign(h.id); }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) s.lmb = false;
      if (e.button === 2) { if (this.drag && !this.drag.on && !G.photo) s.rp = true; this.drag = null; s.rmb = false; }
    });
    addEventListener('mousemove', (e) => {
      this.move(e); if (!G.playing || G.ui.open) return;
      if (this.free) { const d = this.drag; if (!d) return; if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) > DRAG) d.on = true; if (d.on) this.turn(e.movementX * 1.6, e.movementY * 1.6); } else if (this.locked || G.noLock) this.turn(e.movementX, e.movementY);
    });
    addEventListener('wheel', (e) => {
      if (!G.playing || G.ui.open) return; const d = Math.sign(e.deltaY); if (!d) return;
      if (G.photo) { G.pcam.tfov = clamp(G.pcam.tfov + d * 4, 14, 110); G.ui.lens(G.pcam.tfov); } else G.pick(G.slot + d);
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => { if (!this.locked && !this.free && G.playing && !G.ui.open && !G.noLock && !G.photo) G.pause(); else if (!this.locked && G.photo) G.togglePhoto(); });
    document.addEventListener('pointerlockerror', () => this.refuse());
  }
  move(e) { this.mx = e.clientX / innerWidth * 2 - 1; this.my = 1 - e.clientY / innerHeight * 2; }
  turn(dx, dy) {
    const G = this.G, k = .0022 * G.settings.sens / 100 * (G.photo ? G.pcam.fov / 74 : 1), x = clamp(dx, -300, 300) * k, y = clamp(dy, -300, 300) * k;
    if (G.photo) { G.pcam.tyaw -= x; G.pcam.tpitch = clamp(G.pcam.tpitch - y, -1.55, 1.55); } else { G.player.yaw -= x; G.player.pitch = clamp(G.player.pitch - y, -1.55, 1.55); this.turned = (this.turned || 0) + Math.abs(x) + Math.abs(y); }
  }

  key(e) {
    const G = this.G, k = e.code, ui = G.ui, typing = e.target.tagName === 'INPUT' && !['range', 'checkbox'].includes(e.target.type);
    if (!G.playing || typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (['Tab', 'Space', 'F3', 'KeyF', 'Slash'].includes(k) && !(ui.open && k === 'Space')) e.preventDefault();
    if (e.repeat) return;
    if (k === 'Escape' && ui.open) { G.resume(); return; }
    if (k === 'Tab') { if (ui.open === 'palette') G.resume(); else if (!ui.open && !G.photo) G.pause('palette'); return; }
    if (k === 'KeyJ' && G.journey) { if (ui.open === 'journal') G.resume(); else if (!ui.open && !G.photo) G.journey.openChart(); return; }
    if (/^Digit[1-5]$/.test(k)) { G.setPhase(+k[5] - 1); return; }
    if (k === 'KeyM') { ui.note(G.audio.toggle() ? 'Sound off' : 'Sound on'); return; }
    if (ui.open) return;
    this.keys[k] = true;
    switch (k) {
      case 'Space': this.space(); break;
      case 'ShiftLeft': case 'ShiftRight': if (G.settings.sprintTog) this.sprintOn = !this.sprintOn; break;
      case 'KeyB': G.tools.cycle(e.shiftKey ? -1 : 1); break;
      case 'BracketLeft': G.tools.bracket(-1); break;
      case 'BracketRight': G.tools.bracket(1); break;
      case 'KeyQ': G.pick(G.slot - 1); break;
      case 'KeyE': G.interact(); break;
      case 'KeyF': G.togglePhoto(); break;
      case 'KeyH': G.journey?.hint(); break;
      case 'KeyV': G.journey?.listen(); break;
      case 'KeyR': G.journey?.reset(); break;
      case 'Escape': if (G.photo) G.togglePhoto(); else G.pause(); break;
      case 'F3': G.toggleTelemetry(); break;
    }
  }
  space() {
    const G = this.G, now = performance.now(); if (G.photo) return;
    this.state.buf = .12; this.state.flap = true;
    if (now - this.lastSpace < 280) { this.lastSpace = 0; G.toggleFlight(); } else this.lastSpace = now;
  }

  /** Once per frame: keys to movement, and where the tools are pointing. */
  update(photo) {
    const K = this.keys, s = this.state, P = this.G.player;
    s.f = photo ? 0 : (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0); s.r = photo ? 0 : (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0);
    s.jump = !photo && !!K.Space; s.down = !!K.KeyC; if (this.sprintOn && s.f <= 0 && s.r === 0) this.sprintOn = false;
    s.sprint = this.G.settings.sprintTog ? this.sprintOn : !!(K.ShiftLeft || K.ShiftRight);
    if (this.free) { const c = this.G.engine.camera; this.v.set(this.mx, this.my, .5).unproject(c).sub(c.position).normalize(); P.aim.copy(this.v); } else P.aim.copy(P.dir);
  }
  /** True when the player expects the mouse to steer but the browser has not handed it over yet. */
  get waiting() { const G = this.G; return G.playing && !G.ui.open && !this.free && !this.locked && !G.noLock; }
}
