// Fully synthesised soundscape: foley, ambience beds, thunder, and a phase-adaptive generative score.
const SCALES = [ // [root midi, scale degrees, pad brightness, bell density]
  { root: 57, s: [0, 2, 4, 7, 9], pad: [[0, 7, 16], [-3, 4, 12], [-5, 7, 14], [5, 12, 16]], cut: 900, bell: .42, dec: 2.6 },
  { root: 60, s: [0, 2, 4, 7, 9], pad: [[0, 7, 16], [5, 12, 21], [7, 14, 19], [-3, 9, 16]], cut: 1500, bell: .6, dec: 1.7 },
  { root: 50, s: [0, 3, 5, 7, 10], pad: [[0, 7, 15], [-2, 5, 10], [-4, 3, 12], [3, 10, 15]], cut: 480, bell: .16, dec: 3 },
  { root: 49, s: [0, 1, 5, 7, 8], pad: [[0, 7, 13], [1, 8, 12], [-4, 5, 8], [0, 8, 15]], cut: 620, bell: .26, dec: 3.4 },
  { root: 54, s: [0, 2, 4, 6, 9, 11], pad: [[0, 7, 18], [2, 9, 18], [-3, 6, 16], [-5, 11, 14]], cut: 1100, bell: .5, dec: 4.2 },
];
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export class Audio {
  constructor() { this.ctx = null; this.muted = false; this.vol = { master: .8, music: .55, sfx: .9 }; this.phase = 0; this.next = 0; this.chordI = 0; this.nextBell = 0; this.birdT = 3; this.beds = {}; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC({ latencyHint: 'interactive' }), g = (v, to) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; };
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(c.destination);
    this.master = g(0, comp); this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000; this.muffle.connect(this.master);
    this.sfx = g(this.vol.sfx, this.muffle); this.amb = g(.9, this.muffle); this.music = g(this.vol.music, this.muffle);
    const L = c.sampleRate * 3.6 | 0, ir = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / L) ** 2.8; }
    const cv = c.createConvolver(); cv.buffer = ir; const wet = g(.5, this.muffle); cv.connect(wet); this.rev = g(1, cv);
    const N = c.sampleRate * 4 | 0; this.noise = c.createBuffer(1, N, c.sampleRate); const nd = this.noise.getChannelData(0); for (let i = 0; i < N; i++) nd[i] = Math.random() * 2 - 1;
    const bed = (type, f, q) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.loopStart = Math.random(); const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const v = g(0, this.amb); s.connect(b); b.connect(v); s.start(0, Math.random() * 3); return { b, v }; };
    this.beds = { wind: bed('bandpass', 420, .7), rain: bed('highpass', 2300, .3), rainLow: bed('bandpass', 620, .5), fall: bed('lowpass', 950, .4), under: bed('lowpass', 210, 1), rush: bed('bandpass', 900, .5) };
    this.applyVolumes(); this.next = c.currentTime + .4; this.nextBell = c.currentTime + 2.5;
  }
  applyVolumes() { if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master, t, .08); this.music.gain.setTargetAtTime(this.vol.music, t, .1); this.sfx.gain.setTargetAtTime(this.vol.sfx, t, .1); }
  toggle() { this.muted = !this.muted; this.applyVolumes(); return this.muted; }

  // ---- synthesis primitives ----
  tone(f, t, dur, v, type = 'sine', to = this.sfx, f2 = 0, att = .004) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + att); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); g.connect(to); o.start(t); o.stop(t + dur + .05); return g; }
  hit(t, dur, v, type, f, q = 1, f2 = 0, to = this.sfx, att = .002) { const c = this.ctx, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + att); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(b); b.connect(g); g.connect(to); s.start(t, Math.random() * 3); s.stop(t + dur + .05); return g; }
  bellAt(m, t, v, dec) { const f = hz(m), a = this.tone(f, t, dec, v, 'sine', this.music); a.connect(this.rev); this.tone(f * 2.76, t, dec * .35, v * .28, 'sine', this.music).connect(this.rev); this.tone(f * 5.4, t, dec * .12, v * .14, 'sine', this.music); }

  // ---- foley ----
  mat(s, v, p = 1) {
    if (!this.ctx) return; const t = this.ctx.currentTime, r = .9 + Math.random() * .2;
    switch (s) {
      case 'stone': this.hit(t, .09, v * .7, 'bandpass', 1500 * r * p, 1.4); this.tone(190 * r * p, t, .07, v * .4, 'triangle', this.sfx, 90); break;
      case 'grass': this.hit(t, .13, v * .45, 'bandpass', 2700 * r * p, .7, 1300); this.hit(t + .035, .09, v * .25, 'highpass', 4200, .5); break;
      case 'snow': this.hit(t, .15, v * .5, 'bandpass', 1300 * r * p, .9, 700); this.hit(t + .04, .08, v * .2, 'highpass', 5000, .5); break;
      case 'wood': this.tone(230 * r * p, t, .1, v * .6, 'triangle', this.sfx, 130); this.hit(t, .06, v * .4, 'bandpass', 800 * r * p, 2); break;
      case 'glass': for (let i = 0; i < 4; i++) this.tone((2100 + Math.random() * 2600) * p, t + i * .022, .22, v * .13, 'sine'); this.hit(t, .05, v * .3, 'highpass', 5200, .6); break;
      case 'crystal': { const b = [0, 4, 7, 11][Math.random() * 4 | 0] + 84; this.tone(hz(b) * p, t, .7, v * .22).connect(this.rev); this.tone(hz(b + 12) * p, t + .03, .45, v * .1).connect(this.rev); this.hit(t, .03, v * .3, 'highpass', 6000, .7); break; }
      case 'water': this.hit(t, .28, v * .5, 'lowpass', 1500 * r, .8, 350); this.tone(420 * r, t + .02, .13, v * .2, 'sine', this.sfx, 820); break;
    }
  }
  step(s) { this.mat(s, .2); }
  tap(s) { this.mat(s, .2, 1.15); }
  block(s, place, v = .6) { this.mat(s, v, place ? 1.12 : .86); if (!place) this.mat(s, v * .5, .65); }
  land(f) { if (!this.ctx) return; const t = this.ctx.currentTime, v = Math.min(.8, f * .03); this.tone(95, t, .18, v, 'sine', this.sfx, 42); this.hit(t, .14, v * .5, 'lowpass', 500, .7); }
  whoosh(v = .7) { if (!this.ctx) return; const t = this.ctx.currentTime; this.hit(t, 1.1, v * .6, 'bandpass', 380, 1.1, 2400, this.sfx, .22); this.hit(t + .1, .9, v * .3, 'highpass', 2600, .5, 0, this.sfx, .3); }
  bounce(v) { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(180, t, .4, .34, 'triangle', this.sfx, 420 + v * 14); this.tone(360, t, .45, .16, 'sine', this.sfx, 1000 + v * 20).connect(this.rev); }
  bell(d) { if (!this.ctx) return; const S = SCALES[this.phase], n = S.s.length; this.bellAt(S.root + 24 + S.s[((d % n) + n) % n] + 12 * (Math.floor(d / n) % 2), this.ctx.currentTime, .3, 2.2); }
  chord(iv) { if (!this.ctx) return; const t = this.ctx.currentTime, r = SCALES[this.phase].root; iv.forEach((k, i) => { this.bellAt(r + 12 + k, t + i * .13, .26, 5); this.tone(hz(r + k), t + i * .1, 5.5, .07, 'triangle', this.music, 0, .9).connect(this.rev); }); this.tone(hz(r - 12), t, 5, .22, 'sine', this.music, 0, .3); }
  feather() { if (!this.ctx) return; const t = this.ctx.currentTime, r = SCALES[this.phase].root + 24; [0, 4, 7, 12, 16].forEach((k, i) => this.bellAt(r + k, t + i * .07, .16, 2.2)); this.hit(t, .5, .12, 'highpass', 3500, .5, 7000, this.sfx, .1); }
  flap() { if (!this.ctx) return; const t = this.ctx.currentTime; this.hit(t, .26, .3, 'bandpass', 700, .9, 1700, this.sfx, .03); this.bellAt(SCALES[this.phase].root + 31, t, .07, 1); }
  gear() { if (!this.ctx) return; const t = this.ctx.currentTime; for (let i = 0; i < 5; i++) this.hit(t + i * .09, .05, .22, 'bandpass', 520 + i * 60, 3); this.tone(72, t, .7, .3, 'triangle', this.sfx, 96, .05); this.bellAt(SCALES[this.phase].root + 12, t + .5, .14, 3); }
  fall() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(420, t, 5.5, .16, 'sine', this.rev, 58, .4); this.hit(t, 5, .3, 'lowpass', 1800, .7, 90, this.sfx, .6); this.tone(55, t + .4, 6, .3, 'sine', this.sfx, 41, 1.2); }
  /** Each healed island adds one instrument for good. Keys are island indices. */
  layer(i, t, len, S, p, v) {
    const n = S.s.length;
    if (i === 1) for (let k = 0; k < 16; k++) { if (Math.random() < .22) continue; const d = [0, 2, 4, 1, 3, 5, 4, 2][k % 8] + (k > 7 ? 1 : 0), m = S.root + 12 + S.s[d % n] + 12 * (d / n | 0), q = t + k * len / 16 + Math.random() * .02; this.tone(hz(m), q, 1.5, .085 * v, 'triangle', this.music, 0, .003).connect(this.rev); this.tone(hz(m) * 2, q, .35, .03 * v, 'sine', this.music, 0, .002); } // koto
    if (i === 0) for (let k = 0; k < 2; k++) { const m = S.root - 12 + p[0] + (k ? 7 : 0), q = t + k * len / 2, c = this.ctx, f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; f.connect(this.music); f.connect(this.rev); for (const e of [.997, 1.003]) this.tone(hz(m) * e, q, len / 2 + .6, .07 * v, 'sawtooth', f, 0, .9); } // low strings
  }
  warp(v = 1) { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(120, t, 1.5, .26 * v, 'sawtooth', this.rev, 1400, .5); this.tone(180, t, 1.5, .2 * v, 'sine', this.sfx, 2100, .6); this.hit(t, 1.6, .35 * v, 'bandpass', 300, 2.4, 4200, this.sfx, .8); for (let i = 0; i < 5; i++) this.bellAt(SCALES[this.phase].root + 24 + [0, 4, 7, 12, 16][i], t + .9 + i * .07, .14 * v, 2.5); }
  grow() { if (!this.ctx) return; const t = this.ctx.currentTime; for (let i = 0; i < 6; i++) { this.tone(260 + i * 80, t + i * .045, .16, .12, 'triangle'); this.hit(t + i * .045, .14, .16, 'bandpass', 1500 + i * 420, .8); } this.bell(3); }
  cast() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(720, t, .4, .22, 'sawtooth', this.rev, 130); this.tone(980, t, .3, .2, 'sine', this.sfx, 220); this.hit(t, .35, .3, 'bandpass', 2400, 1, 420); }
  fizz() { if (this.ctx) this.hit(this.ctx.currentTime, .9, .16, 'highpass', 4200, .7); }
  hiss() { if (this.ctx && this.ctx.currentTime > (this.lastHiss || 0) + .12) { this.lastHiss = this.ctx.currentTime; this.hit(this.lastHiss, 1.1, .28, 'highpass', 3000, .6, 6500); } }
  boom(d, r) { if (!this.ctx) return; const t = this.ctx.currentTime + d / 340, v = Math.min(1, 1.5 / (1 + d * .045)); this.tone(105, t, 1.1, v * .95, 'sine', this.sfx, 26); this.hit(t, .5, v * .9, 'lowpass', 2600, .7, 160); this.hit(t + .05, 1.9, v * .5, 'lowpass', 420, .6, 60).connect(this.rev); for (let i = 0; i < 7; i++) this.hit(t + .25 + Math.random() * .9, .06, v * .14, 'bandpass', 900 + Math.random() * 1800, 2); }
  thunder(dist) { // crack, then overlapping rolls
    if (!this.ctx) return; const t = this.ctx.currentTime + dist / 340, v = Math.min(1, 90 / (dist + 50)); if (dist < 160) { this.hit(t, .3, v * .85, 'highpass', 1500, .5, 500); this.hit(t + .06, .5, v * .8, 'bandpass', 900, .5, 200); }
    for (let i = 0; i < 6; i++) this.hit(t + .1 + i * (.28 + Math.random() * .35), 1.5 + Math.random() * 1.6, v * (.75 - i * .09), 'lowpass', 230 - i * 20, .8, 48, this.amb, .12).connect(this.rev); this.tone(52, t + .05, 2.8, v * .5, 'sine', this.amb, 26, .1);
  }
  bird(t) { const b = 2300 + Math.random() * 1700, n = 2 + Math.random() * 5 | 0, v = .022 + Math.random() * .025, k = Math.random(); for (let i = 0; i < n; i++) { const f = b * (1 + (k < .5 ? i * .05 : -i * .04)), q = t + i * (.09 + k * .07); this.tone(f, q, .08 + k * .05, v, 'sine', this.rev, f * (Math.random() < .5 ? 1.28 : .8), .012); } }

  // ---- per-frame mixing + look-ahead scheduler ----
  /** s.life 0..1: how healed the player's surroundings are. s.layers: healed islands, or null in Creative. */
  update(dt, s) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime, B = this.beds, set = (p, v, k = .35) => p.setTargetAtTime(v, t, k);
    const L = s.life, soft = .25 + .75 * L;
    set(B.wind.v.gain, (.35 + .65 * L) * (.03 + .11 * s.wind + Math.max(0, s.alt - 70) * .0016) * (s.under ? .1 : 1) * (.35 + .65 * s.sky)); set(B.wind.b.frequency, 300 + 240 * s.wind + 130 * Math.sin(t * .31) + s.alt * 1.6);
    set(B.rush.v.gain, Math.min(.42, Math.max(0, s.speed - 11) * .016), .15); set(B.rush.b.frequency, 500 + s.speed * 28, .15);
    set(B.rain.v.gain, s.rain * .13 * (.25 + .75 * s.sky)); set(B.rainLow.v.gain, s.rain * .16); set(B.fall.v.gain, s.under ? 0 : .5 / (1 + (s.fall / 9) ** 1.7)); set(B.fall.b.frequency, 1500 - Math.min(900, s.fall * 14)); set(B.under.v.gain, s.under ? .5 : 0, .1); set(this.muffle.frequency, s.under ? 420 : 20000, .09);
    this.phase = s.phase; const S = SCALES[s.phase];
    if (t > this.next - .3) { const p = S.pad[this.chordI++ % S.pad.length], len = 9.5; const grey = s.layers && L < .4; for (const k of grey ? [p[0]] : p) this.pad(S.root + k, this.next, len + 3.5, S.cut * (grey ? .55 : 1)); if (s.layers) for (const i of s.layers) this.layer(i, this.next, len, S, p, soft); this.tone(hz(S.root - 12 + (p[0] % 12)), this.next, len + 2, .1, 'sine', this.music, 0, 2.5); this.next += len; }
    if (t > this.nextBell) { if (Math.random() < S.bell * (s.layers ? L * L : 1)) { const n = S.s.length, d = Math.random() * n * 2 | 0; this.bellAt(S.root + 12 + S.s[d % n] + 12 * (d / n | 0), t + .05, .075 + Math.random() * .05, S.dec); if (Math.random() < .35) this.bellAt(S.root + 12 + S.s[(d + 2) % n] + 12, t + .05 + .28, .05, S.dec); } this.nextBell = t + .55 + Math.random() * 1.5; }
    this.birdT -= dt; if (this.birdT < 0) { this.birdT = 1.6 + Math.random() * 5; if ((s.phase === 0 || (s.phase === 1 && Math.random() < .5)) && !s.under && Math.random() < L) this.bird(t + .02); }
  }
  pad(m, t, len, cut) { const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(cut * .5, t); f.frequency.linearRampToValueAtTime(cut, t + len * .45); f.frequency.linearRampToValueAtTime(cut * .4, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + 3.2); g.gain.setValueAtTime(.05, t + len - 4); g.gain.linearRampToValueAtTime(0, t + len); f.connect(g); g.connect(this.music); g.connect(this.rev); for (const [ty, d] of [['sawtooth', -6], ['sawtooth', 7], ['triangle', 0]]) { const o = c.createOscillator(); o.type = ty; o.frequency.value = hz(m); o.detune.value = d; o.connect(f); o.start(t); o.stop(t + len + .1); } }
}
