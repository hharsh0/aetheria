// The five Celestial Phases. Every visual/gameplay parameter lives in one flat float vector so a
// crossfade is a single allocation-free lerp from wherever the world currently is.
import * as THREE from 'three';

const F = { sun: 3, zen: 3, hor: 3, abyss: 3, glow: 3, amb: 3, ground: 3, cloudLit: 3, cloudDark: 3, water: 3, tint: 3,
  az: 1, el: 1, fog: 1, cover: 1, stars: 1, aurora: 1, eclipse: 1, disc: 1, wet: 1, rain: 1, wind: 1, gravity: 1, bio: 1, exposure: 1, bloom: 1, rays: 1, sat: 1,
  petals: 1, pollen: 1, thermals: 1, embers: 1, fireflies: 1, glide: 1, seaH: 1 };
const OFF = {}; let LEN = 0;
for (const k in F) { OFF[k] = LEN; LEN += F[k]; }

export const PHASES = [
  { name: 'Golden Dawn', sub: 'Verdant Awakening', p: {
    sun: [5.2, 3.0, 1.42], zen: [.13, .27, .58], hor: [1.12, .67, .38], abyss: [.62, .46, .50], glow: [1.5, .78, .28], amb: [.50, .58, .82], ground: [.36, .28, .26], cloudLit: [1.5, 1.02, .74], cloudDark: [.46, .40, .58], water: [.07, .42, .46], tint: [1.03, 1.0, .96],
    az: 36, el: 21, fog: .0021, cover: .46, stars: .08, aurora: 0, eclipse: 0, disc: 1, wet: 0, rain: 0, wind: .55, gravity: 1, bio: .8, exposure: .86, bloom: .5, rays: .5, sat: 1.08, petals: 1, pollen: 1, thermals: 0, embers: 0, fireflies: 0, glide: 1, seaH: 0 } },
  { name: 'Radiant Zenith', sub: 'Sunlit Archipelago', p: {
    sun: [3.3, 3.0, 2.45], zen: [.055, .22, .66], hor: [.55, .80, 1.05], abyss: [.42, .62, .86], glow: [.55, .50, .36], amb: [.44, .62, .90], ground: [.34, .36, .34], cloudLit: [1.5, 1.5, 1.5], cloudDark: [.52, .66, .88], water: [.03, .50, .56], tint: [1, 1, 1],
    az: 62, el: 58, fog: .0016, cover: .40, stars: 0, aurora: 0, eclipse: 0, disc: 1, wet: 0, rain: 0, wind: .4, gravity: 1, bio: .65, exposure: .72, bloom: .34, rays: .3, sat: 1.12, petals: .5, pollen: .4, thermals: 1, embers: 0, fireflies: 0, glide: 1.25, seaH: 0 } },
  { name: 'Sky Monsoon', sub: 'Electric Tempest', p: {
    sun: [.62, .82, .95], zen: [.035, .072, .105], hor: [.17, .29, .33], abyss: [.07, .125, .155], glow: [.10, .16, .17], amb: [.30, .44, .54], ground: [.11, .15, .17], cloudLit: [.36, .49, .54], cloudDark: [.085, .125, .16], water: [.03, .24, .28], tint: [.94, 1.0, 1.05],
    az: 48, el: 46, fog: .0056, cover: .92, stars: 0, aurora: 0, eclipse: 0, disc: 0, wet: 1, rain: 1, wind: 1.7, gravity: 1, bio: 1.2, exposure: 1.18, bloom: .7, rays: .12, sat: .95, petals: .25, pollen: 0, thermals: 0, embers: 0, fireflies: 0, glide: .85, seaH: 5 } },
  { name: 'Crimson Eclipse', sub: 'Gravity Rift', p: {
    sun: [2.7, .86, .36], zen: [.070, .012, .034], hor: [.60, .145, .060], abyss: [.24, .045, .048], glow: [1.25, .36, .09], amb: [.44, .20, .27], ground: [.24, .075, .06], cloudLit: [.78, .25, .14], cloudDark: [.19, .055, .07], water: [.16, .12, .22], tint: [1.06, .97, .93],
    az: 14, el: 31, fog: .0030, cover: .36, stars: .55, aurora: 0, eclipse: 1, disc: 0, wet: 0, rain: 0, wind: .7, gravity: .55, bio: 1.5, exposure: .96, bloom: .65, rays: .42, sat: 1.08, petals: .1, pollen: 0, thermals: 0, embers: 1, fireflies: 0, glide: 1.3, seaH: 1 } },
  { name: 'Astral Convergence', sub: 'Aurora and bioluminescence', p: {
    sun: [.42, .62, 1.12], zen: [.008, .014, .045], hor: [.055, .115, .21], abyss: [.022, .038, .085], glow: [.05, .09, .16], amb: [.135, .20, .38], ground: [.05, .06, .11], cloudLit: [.19, .29, .46], cloudDark: [.028, .044, .092], water: [.02, .30, .42], tint: [.97, 1.0, 1.05],
    az: -42, el: 48, fog: .0026, cover: .20, stars: 1, aurora: 1, eclipse: 0, disc: .35, wet: 0, rain: 0, wind: .35, gravity: .88, bio: 1.95, exposure: 1.25, bloom: .8, rays: .1, sat: 1.1, petals: .3, pollen: 0, thermals: 0, embers: 0, fireflies: 1, glide: 1.75, seaH: 0 } },
];

function pack(p) {
  const a = new Float32Array(LEN);
  for (const k in F) { if (p[k] === undefined) throw new Error('phase missing ' + k); if (F[k] === 3) a.set(p[k], OFF[k]); else a[OFF[k]] = p[k]; }
  return a;
}

export class PhaseController {
  constructor(U) {
    this.U = U; this.vecs = PHASES.map((p) => pack(p.p));
    this.cur = this.vecs[0].slice(); this.from = this.cur.slice();
    this.index = 0; this.t = 1; this.fade = 1; this.clock = 0; this.length = 150; this.auto = true; this.onChange = null; this.allowed = null; // Set of skies the cycle may visit
    this.sunDir = new THREE.Vector3(); this.v = {};
    this.apply();
  }
  set(i, fade = 4.5) {
    if (i === this.index && this.t >= 1) { this.clock = 0; return; }
    this.index = i; this.from.set(this.cur); this.t = 0; this.fade = fade; this.clock = 0;
    if (this.onChange) this.onChange(i);
  }
  get(k) { return this.cur[OFF[k]]; }
  update(dt) {
    if (this.auto) { this.clock += dt; if (this.clock > this.length) { let n = this.index; for (let k = 0; k < 5; k++) { n = (n + 1) % 5; if (!this.allowed || this.allowed.has(n)) break; } if (n === this.index) this.clock = 0; else this.set(n, 11); } }
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.fade);
      const k = this.t * this.t * (3 - 2 * this.t), a = this.from, b = this.vecs[this.index], c = this.cur;
      for (let i = 0; i < LEN; i++) c[i] = a[i] + (b[i] - a[i]) * k;
    }
    this.apply();
  }
  apply() {
    const U = this.U, c = this.cur;
    const col = (u, k) => u.value.setRGB(c[OFF[k]], c[OFF[k] + 1], c[OFF[k] + 2]);
    col(U.uSunCol, 'sun'); col(U.uZen, 'zen'); col(U.uHor, 'hor'); col(U.uAbyss, 'abyss'); col(U.uGlow, 'glow'); col(U.uAmb, 'amb'); col(U.uGround, 'ground');
    col(U.uCloudLit, 'cloudLit'); col(U.uCloudDark, 'cloudDark'); col(U.uWaterCol, 'water'); col(U.uTint, 'tint');
    // slow drift inside a phase keeps shadows alive
    const az = (c[OFF.az] + Math.sin(this.clock * 0.012) * 9) * Math.PI / 180, el = c[OFF.el] * Math.PI / 180;
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    U.uSunDir.value.copy(this.sunDir);
    U.uFog.value = c[OFF.fog]; U.uCover.value = c[OFF.cover]; U.uStars.value = c[OFF.stars]; U.uAurora.value = c[OFF.aurora]; U.uEclipse.value = c[OFF.eclipse]; U.uDisc.value = c[OFF.disc];
    U.uWet.value = c[OFF.wet]; U.uWind.value = c[OFF.wind]; U.uBio.value = c[OFF.bio]; U.uSeaH.value = c[OFF.seaH];
  }
}
