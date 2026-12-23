// First-person controller: AABB voxel physics, step-up, swimming, astral glide, flight, void updraft, warps.
import * as THREE from 'three';
import { B, CH, FLUID, SOLID } from '../shared/blocks.js';

const HW = 0.3, HT = 1.8, EYE = 1.62, EPS = 1e-4;
const clamp = THREE.MathUtils.clamp;

export class Player {
  constructor(world) {
    this.world = world; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.eye = new THREE.Vector3(); this.dir = new THREE.Vector3(0, 0, -1); this.aim = new THREE.Vector3(0, 0, -1); // aim: where tools point (differs from dir with a visible cursor)
    this.yaw = 0; this.pitch = 0; this.ground = false; this.fly = false; this.glide = false; this.swim = false; this.under = false; this.sprint = false;
    this.stepOff = 0; this.bob = 0; this.bobAmt = 0; this.dist = 0; this.shake = 0; this.air = 0; this.roll = 0;
    this.safe = new THREE.Vector3(); this.rescue = 0; this.from = new THREE.Vector3(); this.frozen = false;
    this.gravity = 1; this.glidePower = 1; this.perk = { sprint: 1, glide: 1, fly: 1, reach: 6 };
    this.canGlide = true; this.flaps = 0; this.maxFlaps = 0; // wind feathers
    this.calm = false; // reduced motion: no head bob or roll
    this.lastCell = 0; this.on = {}; // events: step, land, jump, geyser, bounce, chime, portal, splash, rescue
  }
  emit(n, a) { const f = this.on[n]; if (f) f(a); }

  blocked(x, y, z) { // does the AABB at feet (x,y,z) overlap anything solid?
    const w = this.world, x0 = Math.floor(x - HW), x1 = Math.floor(x + HW), y0 = Math.floor(y), y1 = Math.floor(y + HT), z0 = Math.floor(z - HW), z1 = Math.floor(z + HW);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) if (j >= 0 && SOLID[w.get(i, j, k)]) return true;
    return false;
  }
  intersects(x, y, z) { const p = this.pos; return x < p.x + HW && x + 1 > p.x - HW && z < p.z + HW && z + 1 > p.z - HW && y < p.y + HT && y + 1 > p.y; }

  moveAxis(ax, d) {
    if (!d) return false;
    const p = this.pos; let left = Math.abs(d); const s = Math.sign(d);
    while (left > 0) { // sub-steps below half a voxel cannot tunnel
      const q = Math.min(left, 0.45); left -= q; const old = p[ax]; p[ax] += q * s;
      if (!this.blocked(p.x, p.y, p.z)) continue;
      if (ax !== 'y' && this.ground && !this.fly) { // auto step-up one block
        const y = Math.floor(p.y + EPS) + 1 + EPS;
        if (y - p.y <= 1.05 && !this.blocked(p.x, y, p.z)) { this.stepOff += y - p.y; p.y = y; continue; }
      }
      p[ax] = old;
      // snap flush against the obstacle
      if (ax === 'y') { const t = s > 0 ? Math.floor(old + HT + q) - HT - EPS : Math.floor(old - q) + 1 + EPS; if (Math.abs(t - old) < 0.6) { p.y = t; if (this.blocked(p.x, p.y, p.z)) p.y = old; } }
      else { const t = s > 0 ? Math.floor(old + HW + q) - HW - EPS : Math.floor(old - HW - q) + 1 + HW + EPS; if (Math.abs(t - old) < 0.6) { p[ax] = t; if (this.blocked(p.x, p.y, p.z)) p[ax] = old; } }
      return true;
    }
    return false;
  }

  teleport(x, y, z) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.safe.set(x, y, z); this.stepOff = 0; this.ground = this.glide = false; this.air = 0; }

  update(dt, inp) {
    const p = this.pos, v = this.vel, w = this.world;
    const cp = Math.cos(this.pitch); this.dir.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    if (this.rescue > 0) { this.updraft(dt); this.finish(dt); return; }
    if (this.frozen || !w.loaded(Math.floor(p.x), Math.floor(p.z))) { v.set(0, 0, 0); this.finish(dt); return; }

    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = -fz, rz = fx;
    let mx = fx * inp.f + rx * inp.r, mz = fz * inp.f + rz * inp.r; const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    this.sprint = inp.sprint && inp.f > 0;
    const fluid = FLUID[w.get(Math.floor(p.x), Math.floor(p.y + 0.5), Math.floor(p.z))], head = FLUID[w.get(Math.floor(p.x), Math.floor(p.y + EYE), Math.floor(p.z))];
    if (fluid && !this.swim && v.y < -4) this.emit('splash', fluid);
    this.swim = fluid === 1; this.under = head === 1;

    if (this.fly) {
      const s = (this.sprint ? 30 : 14) * this.perk.fly, k = 1 - Math.exp(-dt * 7);
      v.x += (mx * s - v.x) * k; v.z += (mz * s - v.z) * k; v.y += (((inp.jump ? 1 : 0) - (inp.down ? 1 : 0)) * s * 0.75 - v.y) * k; this.glide = false;
    } else if (this.swim) {
      const k = 1 - Math.exp(-dt * 4); v.x += (mx * 4.2 - v.x) * k; v.z += (mz * 4.2 - v.z) * k;
      v.y += ((inp.jump ? 4.6 : this.under ? -1.0 : -0.4) + this.dir.y * inp.f * 2.5 * (this.under ? 1 : 0) - v.y) * k; this.glide = false;
      if (inp.jump && !this.under && this.touchingWall()) v.y = 7.6; // climb out at the bank
    } else {
      const base = (this.sprint ? 8.6 * this.perk.sprint : 5.1), acc = this.ground ? 14 : 3.4, k = 1 - Math.exp(-dt * acc);
      this.glide = !this.ground && this.canGlide && inp.jump && v.y < 1.5 && this.air > 0.22;
      if (this.glide) { // astral glide: pitch trades height for speed
        const e = this.glidePower * this.perk.glide, dive = clamp(-this.dir.y, -0.5, 0.9), sp = (11 + dive * 17) * (0.8 + 0.2 * e), kg = 1 - Math.exp(-dt * 1.6);
        v.x += ((fx * 0.75 + mx * 0.45) * sp - v.x) * kg; v.z += ((fz * 0.75 + mz * 0.45) * sp - v.z) * kg;
        const sink = -(2.0 / e) - Math.max(0, dive) * 13 + Math.max(0, -dive) * 1.2; v.y += (sink - v.y) * (1 - Math.exp(-dt * 3.4));
      } else {
        if (ml > 0.01 || this.ground) { const hs = Math.hypot(v.x, v.z), s = this.ground ? base : Math.max(base, Math.min(hs, 22) * 0.985); v.x += (mx * s - v.x) * k; v.z += (mz * s - v.z) * k; }
        v.y = Math.max(-58, v.y - 27 * this.gravity * dt);
        if ((inp.jump || inp.buf > 0) && this.ground) { inp.buf = 0; v.y = 8.7 * (this.gravity < 0.8 ? 1.22 : 1); this.ground = false; this.emit('jump'); }
      }
      if (fluid === 2) { v.y = 13; this.emit('scorch'); } // magma tosses you clear
    }

    if (inp.flap && !this.ground && !this.fly && !this.swim && this.air > .16 && v.y < 5 && this.flaps < this.maxFlaps) { this.flaps++; v.y = 9.2; this.emit('flap'); } // never stacks on a launch
    inp.flap = false; inp.buf = Math.max(0, inp.buf - dt); // short taps still count if they land within 120 ms of the ground
    const vy = v.y, wasGround = this.ground;
    if (this.moveAxis('x', v.x * dt)) v.x = 0;
    if (this.moveAxis('z', v.z * dt)) v.z = 0;
    this.ground = false;
    if (this.moveAxis('y', v.y * dt)) { if (vy <= 0) { this.ground = true; if (this.fly && inp.down) this.fly = false; } v.y = 0; }
    else if (wasGround && vy <= 0 && !this.fly && !this.swim && !this.blocked(p.x, p.y - 1.02, p.z) === false && this.blocked(p.x, p.y - 1.02, p.z)) { // hug stairs going down
      const y = Math.floor(p.y - 1.02) + 1 + EPS; if (p.y - y < 1.05 && !this.blocked(p.x, y, p.z)) { this.stepOff -= p.y - y; p.y = y; this.ground = true; v.y = 0; }
    }
    this.air = this.ground ? 0 : this.air + dt; if (this.ground || this.swim) this.flaps = 0;
    if (this.ground && !wasGround && vy < -6) this.emit('land', -vy);
    if (this.ground) this.contact(vy);

    // portal volume
    if (w.get(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z)) === B.PORTAL) this.emit('portal');
    if (p.y < 5 && !this.fly) this.startRescue(); else if (p.y < -20) this.startRescue();
    if (p.y > CH + 80) { p.y = CH + 80; v.y = Math.min(0, v.y); }
    this.finish(dt, ml);
  }

  touchingWall() { const p = this.pos; return this.blocked(p.x - this.dir.x * -0.4, p.y, p.z - this.dir.z * -0.4); }

  contact(vy) { // blocks underfoot
    const p = this.pos, x = Math.floor(p.x), y = Math.floor(p.y - 0.1), z = Math.floor(p.z), id = this.world.get(x, y, z), cell = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
    if (id === B.GEYSER) { this.vel.y = 27; this.ground = false; this.air = 0.3; this.emit('geyser', p); return; }
    if (id === B.BOUNCE) { this.vel.y = clamp(-vy * 1.12, 14, 42); this.vel.x *= 1.25; this.vel.z *= 1.25; this.ground = false; this.emit('bounce', this.vel.y); return; }
    if (cell !== this.lastCell) { this.lastCell = cell; if (id === B.CHIME) this.emit('chime', p); }
    if (SOLID[id] && !this.blocked(p.x, p.y, p.z)) this.safe.set(x + 0.5, y + 1.02, z + 0.5);
  }

  startRescue() { this.rescue = 1e-4; this.from.copy(this.pos); this.fly = false; this.glide = false; this.vel.set(0, 0, 0); this.emit('rescue'); }
  updraft(dt) { // a rising aether current carries you back to the last solid ground
    this.rescue += dt / 2.6; const t = Math.min(1, this.rescue), k = t * t * (3 - 2 * t), s = this.safe, f = this.from;
    this.pos.set(f.x + (s.x - f.x) * k, f.y + (s.y - f.y) * k + Math.sin(k * Math.PI) * 26, f.z + (s.z - f.z) * k);
    if (t >= 1) { this.rescue = 0; this.pos.copy(s); while (this.blocked(this.pos.x, this.pos.y, this.pos.z) && this.pos.y < CH) this.pos.y += 1; this.vel.set(0, 0, 0); }
  }

  finish(dt, ml = 0) {
    const v = this.vel, hs = Math.hypot(v.x, v.z);
    this.stepOff *= Math.exp(-dt * 13); if (Math.abs(this.stepOff) < 0.002) this.stepOff = 0;
    const walk = this.ground && ml > 0.1 && hs > 1 ? 1 : 0; this.bobAmt += ((this.calm ? 0 : walk) - this.bobAmt) * (1 - Math.exp(-dt * 9));
    if (walk) { this.bob += hs * dt * 1.35; this.dist += hs * dt; const st = this.sprint ? 2.9 : 2.2; if (this.dist > st) { this.dist -= st; this.emit('step'); } }
    this.shake *= Math.exp(-dt * 5);
    const side = v.x * Math.cos(this.yaw) - v.z * Math.sin(this.yaw), tr = !this.calm && (this.glide || this.fly) ? clamp(-side * 0.012, -0.2, 0.2) : 0; this.roll += (tr - this.roll) * (1 - Math.exp(-dt * 4));
    this.eye.set(this.pos.x, this.pos.y + EYE - this.stepOff + Math.abs(Math.sin(this.bob)) * 0.055 * this.bobAmt, this.pos.z);
  }
}

/** Amanatides-Woo voxel traversal. Writes into `out`, never allocates. */
export function raycast(world, o, d, max, out, fluids = false) {
  let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
  const sx = d.x > 0 ? 1 : -1, sy = d.y > 0 ? 1 : -1, sz = d.z > 0 ? 1 : -1;
  const ix = Math.abs(d.x) < 1e-9 ? 1e30 : Math.abs(1 / d.x), iy = Math.abs(d.y) < 1e-9 ? 1e30 : Math.abs(1 / d.y), iz = Math.abs(d.z) < 1e-9 ? 1e30 : Math.abs(1 / d.z);
  let tx = ix > 1e29 ? 1e30 : (sx > 0 ? x + 1 - o.x : o.x - x) * ix, ty = iy > 1e29 ? 1e30 : (sy > 0 ? y + 1 - o.y : o.y - y) * iy, tz = iz > 1e29 ? 1e30 : (sz > 0 ? z + 1 - o.z : o.z - z) * iz;
  let nx = 0, ny = 0, nz = 0, t = 0;
  out.hit = false;
  for (let i = 0; i < 700 && t <= max; i++) {
    const id = world.get(x, y, z);
    if (id && (fluids || !FLUID[id]) && id !== B.PORTAL) { out.hit = true; out.id = id; out.x = x; out.y = y; out.z = z; out.nx = nx; out.ny = ny; out.nz = nz; out.t = t; return true; }
    if (tx < ty && tx < tz) { t = tx; tx += ix; x += sx; nx = -sx; ny = nz = 0; } else if (ty < tz) { t = ty; ty += iy; y += sy; ny = -sy; nx = nz = 0; } else { t = tz; tz += iz; z += sz; nz = -sz; nx = ny = 0; }
  }
  return false;
}
