// Celestial Waystones, their light beams, and portal warps.
import * as THREE from 'three';
import { U } from '../engine/materials.js';
import { B, BIOMES } from '../shared/blocks.js';

export const PERKS = [
  ['Swift soles', 'Sprint 30% faster'], ['Petal wings', 'Glide 35% further'], ['Broad brush', 'Sculptor brush grows to radius 13'], ['Long reach', 'Build from 12 blocks away'],
  ['Elder growth', 'Stamped trees and ruins grow larger'], ['Star furnace', 'Meteors blast a wider crater'], ['Free sky', 'Fly 70% faster'],
];
const CHORDS = [[0, 7, 12, 16, 19, 24], [0, 5, 9, 12, 17, 21], [0, 4, 7, 11, 14, 19], [0, 7, 10, 14, 17, 22], [0, 3, 7, 10, 14, 19], [0, 5, 7, 12, 15, 19], [0, 4, 9, 14, 16, 21]];

export class Landmarks {
  constructor(scene, G) {
    this.G = G; this.awake = new Set(); this.warp = 0; this.warpDir = 0; this.dest = null; this.cool = 0;
    const g = new THREE.InstancedBufferGeometry(), c = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); g.index = c.index; g.setAttribute('position', c.attributes.position); g.setAttribute('uv', c.attributes.uv);
    this.bp = new THREE.InstancedBufferAttribute(new Float32Array(28), 4); this.bc = new THREE.InstancedBufferAttribute(new Float32Array(21), 3); g.setAttribute('iP', this.bp); g.setAttribute('iC', this.bc); g.instanceCount = 7;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false, uniforms: { uTime: U.uTime, uCam: U.uCam, tNoise: U.tNoise, uFog: U.uFog },
      vertexShader: 'attribute vec4 iP; attribute vec3 iC; uniform vec3 uCam; varying vec2 vU; varying vec3 vC; varying float vA; varying vec3 vP; varying float vK; void main(){ float H = mix(46.0, 320.0, iP.w), d = distance(uCam.xz, iP.xz); float r = mix(0.9, 0.75 + d * 0.004, iP.w); vec3 p = iP.xyz + vec3(position.x * r, (position.y + 0.5) * H, position.z * r); vU = vec2(uv.x, (position.y + 0.5)); vC = iC; vA = iP.w; vP = p; vK = abs(dot(normalize(vec3(position.x, 0.0, position.z)), normalize(vec3(uCam.x - p.x, 0.0, uCam.z - p.z)))); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'precision highp float; uniform sampler2D tNoise; uniform float uTime; varying vec2 vU; varying vec3 vC; varying float vA; varying vec3 vP; varying float vK; void main(){ float e = pow(vK, 2.4), y = vU.y; vec3 beam = vC * e * (0.55 + 0.45 * texture2D(tNoise, vec2(vU.x * 0.5, vP.y * 0.012 - uTime * 0.12)).r) * pow(1.0 - y, 0.7) * 1.5; float m = smoothstep(0.80, 0.86, texture2D(tNoise, vec2(vU.x * 1.1, vP.y * 0.05 - uTime * 0.07)).g) * (1.0 - y); vec3 motes = vC * (m * 2.4 + e * 0.05 * (1.0 - y)); gl_FragColor = vec4(mix(motes, beam, vA), 0.0); }' });
    this.beams = new THREE.Mesh(g, m); this.beams.frustumCulled = false; this.beams.renderOrder = 7; this.beams.matrixAutoUpdate = false; scene.add(this.beams); this.grow = new Float32Array(7);
  }
  bind(gen) { this.stones = gen.waystones; this.portals = gen.portals; this.awake.clear(); this.grow.fill(0); this.refresh(); }
  refresh() { this.stones.forEach((s, i) => { this.bp.setXYZW(i, s.x, s.y + 2, s.z, this.awake.has(i) ? 1 : 0); const a = this.awake.has(i); this.bc.setXYZ(i, a ? 1.6 : 1.1, a ? 1.15 : .95, a ? .5 : .55); }); this.bp.needsUpdate = this.bc.needsUpdate = true; this.applyPerks(); }
  applyPerks() { const p = this.G.player.perk, a = this.awake; p.sprint = a.has(0) ? 1.3 : 1; p.glide = a.has(1) ? 1.35 : 1; this.G.brushMax = a.has(2) ? 13 : 8; p.reach = a.has(3) ? 12 : 6.5; this.G.stampScale = a.has(4) ? 1.35 : 1; this.G.blast = a.has(5) ? 1.5 : 1; p.fly = a.has(6) ? 1.7 : 1; }
  nearest(p, max = 6.5) { for (let i = 0; i < 7; i++) { const s = this.stones[i]; if (!this.awake.has(i) && Math.hypot(s.x - p.x, s.y - p.y - 1, s.z - p.z) < max) return i; } return -1; }
  awaken(i) {
    const s = this.stones[i], G = this.G; this.awake.add(i); this.refresh();
    G.fx.shock(s.x, s.y, s.z, 46, 1.9, 2.4, 1.6, .55); G.fx.light(s.x, s.y + 1, s.z, 34, 9, 6, 2, 2.6); G.fx.startRipple(s.x, s.y, s.z, 3, 2, .6, 44); G.fx.burst(s.x, s.y + 1, s.z, 90, 11, 2.2, 4, 2.6, .8, .09, 2, 1, 1);
    G.player.shake = .5; G.audio.chord(CHORDS[s.biome]); G.ui.awaken(BIOMES[s.biome], PERKS[s.biome], this.awake.size); G.save.queue();
  }
  /** Enter a portal veil: pick the linked arch (or, for player-built gates, the farthest one). */
  enter() {
    if (this.warpDir || this.cool > 0) return;
    const p = this.G.player.pos; let best = null, bd = 1e9, far = null, fd = -1;
    for (const q of this.portals) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } if (d > fd) { fd = d; far = q; } }
    this.dest = bd < 12 && Math.abs(best.y - p.y) < 14 ? this.portals[best.to] : far; this.warpDir = 1; this.G.player.frozen = true; this.G.audio.warp(); this.moved = false;
  }
  update(dt) {
    this.cool = Math.max(0, this.cool - dt); const G = this.G;
    if (this.warpDir === 1) {
      this.warp = Math.min(1, this.warp + dt / .85);
      if (this.warp >= 1) {
        const d = this.dest, P = G.player;
        if (!this.moved) { const o = 2.8; P.teleport(d.x + .5 + (d.axis ? o : 0), d.y + .02, d.z + .5 + (d.axis ? 0 : o)); P.yaw = d.axis ? -Math.PI / 2 : Math.PI; P.pitch = 0; this.moved = true; this.hold = 0; }
        this.hold += dt; if ((G.world.nearReady >= 2 && G.world.meshedAt(Math.floor(P.pos.x), Math.floor(P.pos.z))) || this.hold > 9) { this.warpDir = -1; while (P.blocked(P.pos.x, P.pos.y, P.pos.z) && P.pos.y < 126) P.pos.y += 1; P.frozen = false; this.cool = 2.5; G.fx.startRipple(d.x, d.y + 3, d.z, 1.2, .7, 2.6, 26); }
      }
    } else if (this.warpDir === -1) { this.warp = Math.max(0, this.warp - dt / 1.0); if (this.warp <= 0) this.warpDir = 0; }
  }
  /** Fill or clear the opening around a keystone. */
  toggleGate(x, y, z) {
    const W = this.G.world;
    for (const ax of [0, 1]) for (const [a, b] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
      const sx = ax ? x : x + a, sy = y + b, sz = ax ? z + a : z, start = W.get(sx, sy, sz); if (start !== 0 && start !== B.PORTAL) continue;
      const seen = new Set(), st = [[sx, sy, sz]]; let ok = true;
      while (st.length) { const [i, j, k] = st.pop(), key = i + ',' + j + ',' + k; if (seen.has(key)) continue; const id = W.get(i, j, k); if (id !== start) { if (id === 0 || id === B.PORTAL) ok = false; continue; } seen.add(key); if (seen.size > 90) { ok = false; break; } st.push([i, j + 1, k], [i, j - 1, k]); if (ax) st.push([i, j, k + 1], [i, j, k - 1]); else st.push([i + 1, j, k], [i - 1, j, k]); }
      if (!ok || seen.size < 2) continue;
      for (const s of seen) { const [i, j, k] = s.split(',').map(Number); W.set(i, j, k, start ? 0 : B.PORTAL); }
      this.G.audio.warp(.5); this.G.fx.startRipple(x, y, z, 1, .5, 2.4, 14); return true;
    }
    return false;
  }
}
