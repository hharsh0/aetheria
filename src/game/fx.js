// GPU particles (ambient volume, rain, event bursts), cloud puffs, tumbling debris, shockwaves, beams, lightning, dynamic lights.
import * as THREE from 'three';
import { B, BLOCKS, SOLID, TEX } from '../shared/blocks.js';
import { HEAD, U } from '../engine/materials.js';

const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, toneMapped: false };
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const mesh = (g, m, order) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; o.matrixAutoUpdate = false; return o; };

export class FX {
  constructor(scene, mats, world) {
    this.scene = scene; this.world = world; this.time = 0;
    this.initAmbient(); this.initRain(); this.initPuffs(); this.initBurst(4096); this.initDebris(mats, 520); this.initShock(); this.initLightning(); this.initTrail();
    this.lights = [0, 1, 2, 3].map(() => ({ life: 0, max: 1, r: 1, cr: 0, cg: 0, cb: 0, x: 0, y: 0, z: 0 })); this.ripple = { t: 9, max: 1 };
    this.emitTimer = 0; this.fallNear = 0; this.density = 1; this.life = 1;
  }

  // ---- ambient volume: every particle is a pure function of time, wrapped around the camera ----
  initAmbient() {
    const N = 3200, g = quad(), s = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) s[i] = Math.random(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = N; this.ambN = N;
    this.ambW = { value: new THREE.Vector4() }; this.ambW2 = { value: 0 }; this.ambSky = { value: 1 };
    const m = new THREE.ShaderMaterial({ ...PREMUL, uniforms: { ...U, uW: this.ambW, uW2: this.ambW2, uSk: this.ambSky }, vertexShader: /* glsl */`${HEAD}
      attribute vec4 aS; uniform vec4 uW; uniform float uW2, uSk; varying vec2 vQ; varying vec4 vC; varying float vK;
      void main() {
        float w = aS.w, t = uTime, k = -1.0; float a0 = uW.x * 0.30, a1 = a0 + uW.y * 0.24, a2 = a1 + uW.z * 0.24, a3 = a2 + uW2 * 0.42, a4 = a3 + uW.w * 0.40;
        k = w < a0 ? 0.0 : w < a1 ? 1.0 : w < a2 ? 2.0 : w < a3 ? 3.0 : w < a4 ? 4.0 : -1.0;
        if (k < 0.0) { gl_Position = vec4(2.0); vQ = vec2(0.0); vC = vec4(0.0); vK = 0.0; return; }
        vec3 box = k == 4.0 ? vec3(56.0, 22.0, 56.0) : vec3(64.0, 40.0, 64.0), v = vec3(0.0); float sz = 0.05; vec3 col = vec3(1.0); float al = 1.0, add = 0.0;
        vec3 wob = vec3(sin(t * 0.9 + aS.x * 40.0), sin(t * 0.7 + aS.y * 40.0), cos(t * 0.8 + aS.z * 40.0));
        if (k == 0.0) { v = vec3(1.2 + uWind, -0.75 - aS.y * 0.5, 0.7); sz = 0.085; col = mix(vec3(1.0, 0.52, 0.70), vec3(1.0, 0.82, 0.90), aS.x) * (uAmb * 0.8 + uSunCol * 0.32); }
        else if (k == 1.0) { v = vec3(0.25, 0.06, 0.2); sz = 0.028; col = vec3(1.0, 0.85, 0.45) * (uSunCol * 0.45 + 0.15); al = 0.75; add = 1.0; }
        else if (k == 2.0) { v = vec3(0.1, 1.7 + aS.y, 0.1); sz = 0.035; col = vec3(0.9, 0.97, 1.0) * uSunCol * 0.3; al = 0.55; add = 1.0; }
        else if (k == 3.0) { v = vec3(0.3, 1.5 + aS.y * 2.2, 0.2); sz = 0.04 + aS.x * 0.03; col = vec3(5.0, 1.35, 0.28) * (0.55 + 0.45 * sin(t * 6.0 + aS.x * 80.0)); add = 1.0; }
        else { v = vec3(0.0); sz = 0.06; float bl = pow(0.5 + 0.5 * sin(t * (1.0 + aS.x * 1.6) + aS.y * 50.0), 3.0); col = mix(vec3(0.7, 3.6, 1.0), vec3(0.4, 2.8, 3.8), step(0.55, aS.z)) * bl; add = 1.0; wob *= 2.6; }
        vec3 p = aS.xyz * box + v * t + wob * 0.5; p = mod(p - uCam, box) - box * 0.5; if (k == 4.0) p.y -= 3.0;
        float d = length(p), f = smoothstep(box.x * 0.5, box.x * 0.32, max(length(p.xz), abs(p.y) * 1.3)) * smoothstep(1.4, 3.6, d);
        vec3 X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec2 q = position.xy; float an = k == 0.0 ? t * (1.0 + aS.x * 2.0) + aS.z * 6.28 : 0.0; q = mat2(cos(an), sin(an), -sin(an), cos(an)) * q; if (k == 0.0) q.y *= 0.35 + 0.65 * abs(sin(t * 1.7 + aS.y * 20.0));
        vQ = position.xy; vK = k; vC = vec4(col, al * f * (k == 0.0 || k == 2.0 ? uSk : 1.0)); vC.a = min(vC.a, 1.0); vK = k + add * 10.0;
        gl_Position = projectionMatrix * viewMatrix * vec4(uCam + p + (X * q.x + Y * q.y) * sz * (add > 0.5 ? 2.2 : 1.0), 1.0);
      }`, fragmentShader: /* glsl */`precision highp float; varying vec2 vQ; varying vec4 vC; varying float vK;
      void main() { float r = length(vQ), a; bool add = vK > 9.0; if (add) a = exp(-r * r * 5.0) - 0.007; else a = step(length(vQ * vec2(1.0, 0.8 + 0.4 * step(0.0, vQ.x))), 0.95); a *= vC.a; if (a < 0.01) discard; gl_FragColor = vec4(vC.rgb * a, add ? 0.0 : a); }` });
    this.amb = mesh(g, m, 8); this.scene.add(this.amb);
  }
  initRain() {
    const N = 2600, g = quad(), s = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) s[i] = Math.random(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = N; this.rainN = N; this.uRain = { value: 0 };
    const m = new THREE.ShaderMaterial({ ...PREMUL, side: THREE.DoubleSide, uniforms: { ...U, uR: this.uRain }, vertexShader: /* glsl */`${HEAD}
      attribute vec4 aS; uniform float uR; varying float vA; varying vec2 vQ;
      void main() { if (aS.w > uR) { gl_Position = vec4(2.0); vA = 0.0; vQ = vec2(0.0); return; }
        vec3 box = vec3(38.0, 30.0, 38.0), v = vec3(7.5, -34.0 - aS.w * 8.0, 4.0); vec3 p = mod(aS.xyz * box + v * uTime - uCam, box) - box * 0.5; vec3 dir = normalize(v);
        vec3 s = normalize(cross(dir, normalize(p + 1e-3))); float d = length(p); p += dir * position.y * 0.75 + s * position.x * (0.007 + d * 0.0007);
        vQ = position.xy; vA = uR * smoothstep(19.0, 9.0, length(p.xz)) * 0.34; gl_Position = projectionMatrix * viewMatrix * vec4(uCam + p, 1.0); }`,
      fragmentShader: `precision highp float; varying float vA; varying vec2 vQ; uniform vec3 uAmb; uniform float uFlash; void main(){ float a = vA * (1.0 - vQ.y * vQ.y); gl_FragColor = vec4((uAmb * 1.5 + 0.18 + uFlash) * a, a * 0.4); }` });
    this.rain = mesh(g, m, 9); this.rain.visible = false; this.scene.add(this.rain);
  }
  // ---- soft cloud banks drifting between the islands ----
  initPuffs() {
    const N = 46, g = quad(), s = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) s[i] = Math.random(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = N;
    const m = new THREE.ShaderMaterial({ ...PREMUL, uniforms: U, vertexShader: /* glsl */`${HEAD}
      attribute vec4 aS; varying vec2 vQ; varying float vA; varying float vS; varying vec3 vW2;
      void main() { vec2 box = vec2(640.0); vec3 p; p.xz = mod(aS.xz * box + vec2(1.6, 0.9) * uTime - uCam.xz, box) - box * 0.5; p.y = 13.0 + aS.y * aS.y * 34.0 - uCam.y; float d = length(p);
        float sz = 26.0 + aS.w * 34.0; vec3 X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vA = smoothstep(34.0, 90.0, d) * smoothstep(320.0, 230.0, length(p.xz)) * (0.42 + uCover * 0.4); vQ = position.xy; vS = aS.w * 17.0 + aS.x * 9.0; vec3 w = uCam + p + X * position.x * sz + vec3(0.0, 1.0, 0.0) * position.y * sz * 0.36; vW2 = w;
        gl_Position = vA < 0.01 ? vec4(2.0) : projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      fragmentShader: /* glsl */`${HEAD} varying vec2 vQ; varying float vA; varying float vS; varying vec3 vW2;
      void main() { float n = texture2D(tNoise, vQ * vec2(0.21, 0.11) + vS + uTime * 0.0016).r * 0.65 + texture2D(tNoise, vQ * vec2(0.62, 0.34) + vS * 1.7).r * 0.35; float r = length(vQ * vec2(1.0, vQ.y < 0.0 ? 1.35 : 1.0));
        float a = smoothstep(0.30, 0.78, n + (1.0 - r) * 0.62 - 0.30) * smoothstep(1.0, 0.55, r) * vA; if (a < 0.004) discard;
        vec3 c = mix(uCloudDark, uCloudLit, clamp(0.45 + vQ.y * 0.55 + (n - 0.5) * 1.3, 0.0, 1.0)); vec4 f = fogAt(vW2); c = mix(c, f.rgb, f.a); gl_FragColor = vec4(c * a, a); }` });
    this.scene.add(mesh(g, m, 6));
  }

  // ---- event particles: CPU writes a slot once, the GPU integrates it ----
  initBurst(N) {
    const g = quad(); this.bN = N; this.bi = 0; this.bLo = N; this.bHi = -1;
    const mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); a.setUsage(THREE.DynamicDrawUsage); a.updateRanges.push({ start: 0, count: 0 }); a.clearUpdateRanges = () => {}; g.setAttribute(n, a); return a; };
    this.bP = mk('aP'); this.bV = mk('aV'); this.bC = mk('aC'); this.bK = mk('aK'); g.instanceCount = N; this.bP.array.fill(-999);
    const m = new THREE.ShaderMaterial({ ...PREMUL, uniforms: U, vertexShader: /* glsl */`${HEAD}
      attribute vec4 aP, aV, aC, aK; varying vec2 vQ; varying vec4 vC; varying vec2 vK;
      void main() { float t = uTime - aP.w, u = t / aV.w; if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0); vQ = vec2(0.0); vC = vec4(0.0); vK = vec2(0.0); return; }
        float dr = aK.y, s = dr > 0.0 ? (1.0 - exp(-dr * t)) / dr : t; vec3 p = aP.xyz + aV.xyz * s + vec3(0.0, -0.5 * aK.x * t * t, 0.0);
        float sz = aC.w * (aK.z == 2.0 ? 0.3 + u * 1.7 : aK.z == 1.0 ? 1.0 - u * 0.7 : 0.55 + u * 1.3);
        vec3 X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); if (aK.z == 2.0) { X = vec3(1, 0, 0); Y = vec3(0, 0, 1); }
        vec3 L = aK.w > 0.5 ? vec3(1.0) : uAmb * 0.9 + uSunCol * 0.24 + uFlash; vC = vec4(aC.rgb * L, (aK.z == 0.0 ? 0.5 * smoothstep(0.0, 0.12, u) : 1.0) * (1.0 - u)); vQ = position.xy; vK = aK.zw;
        gl_Position = projectionMatrix * viewMatrix * vec4(p + (X * position.x + Y * position.y) * sz, 1.0); }`,
      fragmentShader: /* glsl */`precision highp float; varying vec2 vQ; varying vec4 vC; varying vec2 vK;
      void main() { float r = length(vQ), a; if (vK.x == 1.0) a = step(max(abs(vQ.x), abs(vQ.y)), 0.8); else if (vK.x == 2.0) a = smoothstep(0.62, 0.86, r) * smoothstep(1.0, 0.92, r); else { a = max(0.0, 1.0 - r); a *= a; } a *= vC.a; if (a < 0.004) discard; gl_FragColor = vec4(vC.rgb * a, vK.y > 0.5 ? 0.0 : a); }` });
    this.scene.add(mesh(g, m, 8));
  }
  /** shape: 0 soft mist, 1 square spark, 2 flat ring */
  spawn(x, y, z, vx, vy, vz, life, r, g, b, size, grav = 0, drag = 0, shape = 0, glow = 0) {
    const i = this.bi, o = i * 4; this.bi = (i + 1) % this.bN;
    const P = this.bP.array, V = this.bV.array, C = this.bC.array, K = this.bK.array;
    P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = this.time; V[o] = vx; V[o + 1] = vy; V[o + 2] = vz; V[o + 3] = life; C[o] = r; C[o + 1] = g; C[o + 2] = b; C[o + 3] = size; K[o] = grav; K[o + 1] = drag; K[o + 2] = shape; K[o + 3] = glow;
    if (i < this.bLo) this.bLo = i; if (i > this.bHi) this.bHi = i;
  }
  burst(x, y, z, n, sp, life, r, g, b, size, grav = 6, shape = 1, glow = 0) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, c = Math.random() * 2 - 1, q = Math.sqrt(1 - c * c), s = sp * (0.4 + Math.random() * 0.6); this.spawn(x, y, z, Math.cos(a) * q * s, c * s + sp * 0.3, Math.sin(a) * q * s, life * (0.5 + Math.random() * 0.5), r, g, b, size * (0.6 + Math.random() * 0.8), grav, 0.8, shape, glow); } }
  dust(id, x, y, z, n = 8) { const c = BLOCKS[id].col; for (let i = 0; i < n; i++) this.spawn(x + Math.random(), y + Math.random(), z + Math.random(), Math.random() * 2 - 1, Math.random() * 1.6, Math.random() * 2 - 1, 0.5 + Math.random() * 0.4, (c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, 0.05 + Math.random() * 0.05, 7, 0.6, 1, BLOCKS[id].e ? 1 : 0); }

  // ---- Teardown-style debris: instanced shards with voxel collision and settling ----
  initDebris(mats, N) {
    const g = new THREE.BoxGeometry(1, 1, 1), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.3 + 0.35, uv.getY(i) * 0.3 + 0.35);
    g.setAttribute('aFlap', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
    this.dInfo = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.dInfo.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aInfo', this.dInfo);
    const m = this.deb = new THREE.InstancedMesh(g, mats.vox(), N); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.matrixAutoUpdate = false; m.count = 0; this.scene.add(m);
    this.dN = N; this.dc = 0; // live shards occupy [0, dc)
    this.dp = new Float32Array(N * 3); this.dv = new Float32Array(N * 3); this.dw = new Float32Array(N * 3); this.dq = new Float32Array(N * 4); this.dl = new Float32Array(N); this.ds = new Float32Array(N);
    this.mt = new THREE.Matrix4(); this.qt = new THREE.Quaternion(); this.qd = new THREE.Quaternion(); this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3();
  }
  shard(id, x, y, z, vx, vy, vz, size, life) {
    let i = this.dc; if (i >= this.dN) i = (Math.random() * this.dN) | 0; else this.dc++;
    const a = i * 3; this.dp[a] = x; this.dp[a + 1] = y; this.dp[a + 2] = z; this.dv[a] = vx; this.dv[a + 1] = vy; this.dv[a + 2] = vz;
    this.dw[a] = Math.random() * 16 - 8; this.dw[a + 1] = Math.random() * 16 - 8; this.dw[a + 2] = Math.random() * 16 - 8; this.dq[i * 4] = this.dq[i * 4 + 1] = this.dq[i * 4 + 2] = 0; this.dq[i * 4 + 3] = 1; this.dl[i] = life; this.ds[i] = size;
    const L = this.world.lightAt(Math.floor(x), Math.floor(y), Math.floor(z)), I = this.dInfo.array; I[i * 4] = TEX[id * 3 + 1]; I[i * 4 + 1] = Math.max(0.35, (L >> 4) / 15); I[i * 4 + 2] = BLOCKS[id].e ? 1.1 : 0; I[i * 4 + 3] = 0; this.dInfo.needsUpdate = true;
  }
  shatter(id, x, y, z, n = 10, force = 3) { for (let i = 0; i < n; i++) this.shard(id, x + 0.15 + Math.random() * 0.7, y + 0.15 + Math.random() * 0.7, z + 0.15 + Math.random() * 0.7, (Math.random() - 0.5) * force, Math.random() * force, (Math.random() - 0.5) * force, 0.09 + Math.random() * 0.15, 2.5 + Math.random() * 2.5); }
  copyShard(d, s) { for (let k = 0; k < 3; k++) { this.dp[d * 3 + k] = this.dp[s * 3 + k]; this.dv[d * 3 + k] = this.dv[s * 3 + k]; this.dw[d * 3 + k] = this.dw[s * 3 + k]; } for (let k = 0; k < 4; k++) { this.dq[d * 4 + k] = this.dq[s * 4 + k]; this.dInfo.array[d * 4 + k] = this.dInfo.array[s * 4 + k]; } this.dl[d] = this.dl[s]; this.ds[d] = this.ds[s]; this.dInfo.needsUpdate = true; }
  stepDebris(dt, grav) {
    const p = this.dp, v = this.dv, w = this.dw, W = this.world, hit = (x, y, z) => SOLID[W.get(Math.floor(x), Math.floor(y), Math.floor(z))];
    for (let i = 0; i < this.dc; i++) {
      this.dl[i] -= dt;
      if (this.dl[i] <= 0 || p[i * 3 + 1] < -20) { this.dc--; if (i < this.dc) this.copyShard(i, this.dc); i--; continue; }
      const a = i * 3, h = this.ds[i] * 0.5; v[a + 1] -= 24 * grav * dt;
      let nx = p[a] + v[a] * dt, ny = p[a + 1] + v[a + 1] * dt, nz = p[a + 2] + v[a + 2] * dt, touch = false;
      if (hit(nx + Math.sign(v[a]) * h, p[a + 1], p[a + 2])) { v[a] *= -0.42; nx = p[a]; touch = true; }
      if (hit(p[a], p[a + 1], nz + Math.sign(v[a + 2]) * h)) { v[a + 2] *= -0.42; nz = p[a + 2]; touch = true; }
      if (hit(nx, ny + Math.sign(v[a + 1]) * h, nz)) { if (v[a + 1] < 0) { ny = Math.floor(ny - h) + 1 + h + 0.001; if (Math.abs(ny - p[a + 1]) > 0.8) ny = p[a + 1]; } else ny = p[a + 1]; v[a + 1] *= Math.abs(v[a + 1]) > 1.6 ? -0.38 : 0; v[a] *= 0.7; v[a + 2] *= 0.7; touch = true; }
      p[a] = nx; p[a + 1] = ny; p[a + 2] = nz;
      if (touch) { w[a] *= 0.6; w[a + 1] *= 0.6; w[a + 2] *= 0.6; }
      this.v1.set(w[a], w[a + 1], w[a + 2]); const s = this.v1.length(); this.qt.set(this.dq[i * 4], this.dq[i * 4 + 1], this.dq[i * 4 + 2], this.dq[i * 4 + 3]);
      if (s > 0.05) { this.qd.setFromAxisAngle(this.v1.multiplyScalar(1 / s), s * dt); this.qt.premultiply(this.qd).normalize(); this.dq[i * 4] = this.qt.x; this.dq[i * 4 + 1] = this.qt.y; this.dq[i * 4 + 2] = this.qt.z; this.dq[i * 4 + 3] = this.qt.w; }
      const z = this.ds[i] * Math.min(1, this.dl[i] * 1.6); this.mt.compose(this.v1.set(p[a], p[a + 1], p[a + 2]), this.qt, this.v2.set(z, z, z)); this.mt.toArray(this.deb.instanceMatrix.array, i * 16);
    }
    this.deb.count = this.dc; this.deb.visible = this.dc > 0; if (this.dc) this.deb.instanceMatrix.needsUpdate = true;
  }

  // ---- shockwave spheres, lightning, projectile glow ----
  initShock() {
    const g = new THREE.SphereGeometry(1, 40, 24); this.shocks = [];
    for (let i = 0; i < 3; i++) {
      const u = { ...U, uA: { value: 0 }, uC: { value: new THREE.Vector3(1, 1, 1) } };
      const m = new THREE.ShaderMaterial({ ...PREMUL, side: THREE.DoubleSide, uniforms: u, vertexShader: 'varying vec3 vN, vP; void main(){ vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'precision highp float; uniform float uA; uniform vec3 uC, uCam; varying vec3 vN, vP; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(uCam - vP))), 3.0); gl_FragColor = vec4(uC * (f * 2.2 + 0.05) * uA, 0.0); }' });
      const s = new THREE.Mesh(g, m); s.visible = false; s.frustumCulled = false; s.renderOrder = 7; this.scene.add(s); this.shocks.push({ m: s, u, t: 1, d: 1, r: 1 });
    }
    this.shi = 0;
  }
  shock(x, y, z, r, d, cr, cg, cb) { const s = this.shocks[this.shi++ % 3]; s.m.position.set(x, y, z); s.t = 0; s.d = d; s.r = r; s.u.uC.value.set(cr, cg, cb); s.m.visible = true; }
  light(x, y, z, r, cr, cg, cb, life) { let b = this.lights[1]; for (let i = 1; i < 4; i++) if (this.lights[i].life < b.life) b = this.lights[i]; b.x = x; b.y = y; b.z = z; b.r = r; b.cr = cr; b.cg = cg; b.cb = cb; b.life = b.max = life; }
  startRipple(x, y, z, r, g, b, max = 14) { U.uRipple.value.set(x, y, z, 0); U.uRippleCol.value.set(r, g, b); this.ripple.t = 0; this.ripple.max = max; this.ripple.r = r; this.ripple.g = g; this.ripple.b = b; }
  initLightning() {
    const N = 160, g = new THREE.BufferGeometry(); this.lp = new Float32Array(N * 6); this.lat = new THREE.BufferAttribute(this.lp, 3); g.setAttribute('position', this.lat); const ix = []; for (let i = 0; i < N - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix); this.lN = N; this.uBolt = { value: 0 };
    this.bolt = mesh(g, new THREE.ShaderMaterial({ ...PREMUL, side: THREE.DoubleSide, uniforms: { uB: this.uBolt }, vertexShader: 'void main(){ gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: 'precision highp float; uniform float uB; void main(){ gl_FragColor = vec4(vec3(9.0, 11.0, 16.0) * uB, 0.0); }' }), 7); this.bolt.visible = false; this.scene.add(this.bolt); this.flash = 0;
  }
  strike(cx, cy, cz, tx, ty, tz) { // jagged ribbon with branches (degenerate joins between strands)
    const P = this.lp; let n = 0; const dx = tx - cx, dz = tz - cz, L = Math.hypot(dx, dz) || 1, px = -dz / L, pz = dx / L;
    const add = (x, y, z, w) => { if (n >= this.lN) return; const o = n * 6; P[o] = x + px * w; P[o + 1] = y; P[o + 2] = z + pz * w; P[o + 3] = x - px * w; P[o + 4] = y; P[o + 5] = z - pz * w; n++; };
    const strand = (x, y, z, ey, w, k) => { add(x, y, z, 0); while (y > ey && n < this.lN - 2) { add(x, y, z, w); const s = 4 + Math.random() * 9; y -= s; const j = (Math.random() - 0.5) * 13; x += px * j; z += pz * j + (Math.random() - 0.5) * 5; w *= 0.965; if (k && Math.random() < 0.28 && n < this.lN - 26) { add(x, y, z, 0); let bx = x, by = y, bz = z, bw = w * 0.45; const dr = Math.random() < 0.5 ? -1 : 1; add(bx, by, bz, 0); for (let q = 0; q < 5; q++) { add(bx, by, bz, bw); by -= 3 + Math.random() * 6; const e = dr * (3 + Math.random() * 7); bx += px * e; bz += pz * e; bw *= 0.75; } add(bx, by, bz, 0); add(x, y, z, 0); } } add(x, y, z, 0); };
    strand(tx, 190, tz, ty, 0.55, true); while (n < this.lN) { const o = n * 6; for (let k = 0; k < 6; k++) P[o + k] = P[o - 6 + (k % 3)]; n++; }
    this.lat.needsUpdate = true; this.flash = 1.0; this.bolt.visible = true;
  }
  initTrail() { const m = new THREE.ShaderMaterial({ ...PREMUL, uniforms: { ...U, uC: { value: new THREE.Vector3(6, 2.4, 0.8) } }, vertexShader: 'varying vec2 vQ; void main(){ vQ = position.xy; vec4 p = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0); p.xy += position.xy * 1.5; gl_Position = projectionMatrix * p; }', fragmentShader: 'precision highp float; uniform vec3 uC; varying vec2 vQ; void main(){ float r = length(vQ); float a = exp(-r * r * 7.0) + smoothstep(0.34, 0.2, r) * 1.4 - 0.001; if (r > 1.0) discard; gl_FragColor = vec4(uC * a, 0.0); }' }); this.orb = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); this.orb.visible = false; this.orb.frustumCulled = false; this.orb.renderOrder = 7; this.scene.add(this.orb); }

  /** Continuous emitters: walks the emitter lists of nearby chunks. */
  emitters(dt, px, py, pz, ph) {
    this.emitTimer += dt; if (this.emitTimer < 0.07) return; this.emitTimer = 0;
    const W = this.world, cx = Math.floor(px / 16), cz = Math.floor(pz / 16), R = Math.random, night = ph.get('stars') > .7 ? 1 : 0, D = this.density; let near = 1e9;
    for (let i = 0; i < 61; i++) {
      const c = W.chunkAt((cx + W.spiral[i * 2]) * 16, (cz + W.spiral[i * 2 + 1]) * 16); if (!c || !c.emitters) continue;
      const E = c.emitters;
      for (let k = 0; k < E.length; k += 4) {
        const t = E[k], x = E[k + 1], y = E[k + 2], z = E[k + 3], d = Math.hypot(x - px, y - py, z - pz);
        if (t === 1 || t === 7) { const dv = Math.hypot(x - px, z - pz) + Math.max(0, y - py) * 0.6; if (dv < near) near = dv; }
        if (d > 78 || R() > 0.75 * D) continue;
        switch (t) {
          case 1: if (R() < 0.6) this.spawn(x + R() * 2 - 1, y + 0.3, z + R() * 2 - 1, R() * 3 - 1.5, 1 + R() * 2.2, R() * 3 - 1.5, 1.6 + R() * 1.4, 0.82, 0.93, 1, 0.9 + R() * 1.1, 0.4, 0.9, 0, 0); if (d < 34) this.spawn(x, y + 0.2, z, R() * 4 - 2, 2 + R() * 3, R() * 4 - 2, 0.6, 0.9, 1, 1, 0.05, 11, 0, 1, night); break;
          case 7: if (R() < 0.2) this.spawn(x, y - 0.4, z, R() * 2 - 1, 0.4, R() * 2 - 1, 1.3, 0.85, 0.95, 1, 0.55, 1.2, 0.5, 0, 0); break;
          case 2: if (R() < 0.12) this.spawn(x, y, z, 0.8 + R(), -0.9 - R() * 0.5, 0.5 + R() * 0.8, 5 + R() * 3, 1, 0.66 + R() * 0.2, 0.8, 0.07, 0, 0, 1, night); break;
          case 3: this.spawn(x + R() * 0.5 - 0.25, y, z + R() * 0.5 - 0.25, 0, 1.4 + R(), 0, 0.7, 4, 1.5, 0.35, 0.2, 0, 0, 0, 1); if (R() < 0.3) this.spawn(x, y + 0.3, z, R() - 0.5, 2 + R(), R() - 0.5, 1.2, 4, 1.6, 0.3, 0.03, -0.5, 0, 1, 1); break;
          case 4: if (R() < 0.5) this.spawn(x, y + 0.1, z, 0, 6.5, 0, 1.3, 0.5, 1, 0.95, 1.0, 0, 0.3, 2, 1); this.spawn(x + R() - 0.5, y, z + R() - 0.5, 0, 7 + R() * 4, 0, 0.9, 0.6, 1, 1, 0.05, 0, 0, 1, 1); break;
          case 5: if (R() < 0.3) this.spawn(x, y, z, R() - 0.5, 0.35, R() - 0.5, 3, 0.7, 1.6, 0.5, 0.05, -0.05, 0, 0, 1); break;
          case 6: if (R() < 0.4) this.spawn(x, y, z, R() - 0.5, 2.5 + R() * 3, R() - 0.5, 2.2, 5, 1.4, 0.25, 0.06, -0.2, 0.2, 1, 1); else if (R() < 0.12) this.spawn(x, y, z, 0, 1.6, 0, 3.5, 0.18, 0.13, 0.14, 1.4, -0.2, 0, 0, 0); break;
        }
      }
    }
    this.fallNear = near;
  }

  update(dt, ph, player, sky) {
    this.time = U.uTime.value;
    const l = this.life; this.ambW.value.set(ph.get('petals') * l, ph.get('pollen') * l, ph.get('thermals') * l, ph.get('fireflies') * l); this.ambW2.value = ph.get('embers') * l; this.ambSky.value += (Math.min(1, sky * 1.4) - this.ambSky.value) * Math.min(1, dt * 2);
    this.amb.geometry.instanceCount = this.ambN * Math.min(1, this.density * 0.8); this.uRain.value = ph.get('rain') * (0.1 + 0.9 * sky) * (player.under ? 0 : 1); this.rain.visible = this.uRain.value > 0.02; this.rain.geometry.instanceCount = this.rainN * Math.min(1, this.density);
    this.emitters(dt, player.pos.x, player.pos.y, player.pos.z, ph); this.stepDebris(dt, ph.get('gravity'));
    if (this.bHi >= 0) { for (const a of [this.bP, this.bV, this.bC, this.bK]) { const r = a.updateRanges[0]; r.start = this.bLo * 4; r.count = (this.bHi - this.bLo + 1) * 4; a.needsUpdate = true; } this.bLo = this.bN; this.bHi = -1; }
    for (const s of this.shocks) if (s.t < 1) { s.t += dt / s.d; const k = 1 - (1 - Math.min(1, s.t)) ** 3; s.m.scale.setScalar(0.1 + s.r * k); s.u.uA.value = (1 - Math.min(1, s.t)) ** 1.5; if (s.t >= 1) s.m.visible = false; }
    for (let i = 0; i < 4; i++) { const l = this.lights[i]; l.life = Math.max(0, l.life - dt); const k = l.max > 0 ? l.life / l.max : 0; U.uPL.value[i].set(l.x, l.y, l.z, l.r); U.uPC.value[i].set(l.cr * k, l.cg * k, l.cb * k); }
    const r = this.ripple; if (r.t < 1) { r.t += dt / 1.3; U.uRipple.value.w = r.t * r.max; const k = Math.max(0, 1 - r.t); U.uRippleCol.value.set(r.r * k, r.g * k, r.b * k); } else U.uRipple.value.w = 999;
    this.flash *= Math.exp(-dt * 6.5); if (this.flash > 0.25 && Math.random() < dt * 9) this.flash = Math.min(1, this.flash + 0.5); U.uFlash.value = this.flash < 0.01 ? 0 : this.flash; this.uBolt.value = Math.min(1, this.flash * 1.4); if (this.flash < 0.06) this.bolt.visible = false;
  }
}
export { B };
