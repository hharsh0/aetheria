// Renderer façade: quality presets, cached shadow map, flora batching, dynamic resolution, frame submission.
import * as THREE from 'three';
import { Arena } from './arena.js';
import { buildNoise, buildTextures } from './atlas.js';
import { U, crossGeometry, makeMaterials } from './materials.js';
import { Post } from './post.js';
import { makeSky } from './sky.js';

export const QUALITY = {
  Performance: { radius: 5, lod: 4, shadow: 1024, shadowR: 44, scale: 0.72, bloom: true, rays: false, flora: 44, floraCap: 14000, density: 0.35, qual: 0, sky: 0, aur: 1, sea: 7, msaa: 0, uploads: 2 },
  Balanced: { radius: 7, lod: 5, shadow: 1536, shadowR: 60, scale: 0.9, bloom: true, rays: true, flora: 72, floraCap: 30000, density: 0.65, qual: 1, sky: 1, aur: 9, sea: 9, msaa: 0, uploads: 3 },
  High: { radius: 9, lod: 6, shadow: 2048, shadowR: 76, scale: 1, bloom: true, rays: true, flora: 100, floraCap: 52000, density: 1, qual: 1, sky: 1, aur: 14, sea: 12, msaa: 0, uploads: 3 },
  Ultra: { radius: 12, lod: 7, shadow: 3072, shadowR: 104, scale: 1, bloom: true, rays: true, flora: 140, floraCap: 90000, density: 1.5, qual: 2, sky: 1, aur: 20, sea: 18, msaa: 4, uploads: 3 },
};

export class Engine {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NoToneMapping; // ACES filmic is applied in the composite pass
    r.info.autoReset = false; r.autoClear = false;
    r.debug.onShaderError = (gl, p, v, f) => { const e = [gl.getProgramInfoLog(p), gl.getShaderInfoLog(v), gl.getShaderInfoLog(f)].join('\n'); (window.__shaderErrors ||= []).push(e); console.error('SHADER', e); };
    const gl = r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'); this.gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
    this.software = /swiftshader|llvmpipe|software/i.test(this.gpu); this.integrated = this.software || /intel(?!.*arc)|mali|adreno|uhd|iris/i.test(this.gpu);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.08, 1400);
    this.camera.rotation.order = 'YXZ';
    this.tex = buildTextures(); U.tAlb.value = this.tex.albedo; U.tMat.value = this.tex.material; U.tNoise.value = buildNoise();
    this.mats = makeMaterials(); this.post = new Post(r);
    this.sky = makeSky(); this.scene.add(this.sky);
    this.shadowCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400); this.shadowScene = new THREE.Scene(); this.shadowScene.matrixWorldAutoUpdate = false;
    this.arenas = { opaque: new Arena(r, 1200000, 1800000), water: new Arena(r, 120000, 180000), lod: new Arena(r, 900000, 1350000) };
    this.dOpaque = this.arenas.opaque.list(this.mats.opaque); this.dLod = this.arenas.lod.list(this.mats.lod); this.dWater = this.arenas.water.list(this.mats.water); this.dShadow = this.arenas.opaque.list(this.mats.depth);
    this.dWater.renderOrder = 5; this.dLod.renderOrder = .5; this.scene.add(this.dOpaque, this.dLod, this.dWater); this.shadowScene.add(this.dShadow); this.shadowF = new THREE.Frustum();
    this.shC = new THREE.Vector3(1e9, 0, 0); this.shD = new THREE.Vector3(); this.shV = -1; this.shWait = 0;
    this.frustum = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.sph = new THREE.Sphere(); this.tmp = new THREE.Vector3();
    this.initFlora(90000); this.calls = 0; this.tris = 0;
    this.scale = 1; this.maxScale = 1; this.dynamic = true; this.acc = 0; this.frames = 0; this.slow = 0; this.ms = 16.7; this.coolUp = 4; this.backoff = 6; this.lastRaise = -99; this.now = 0;
    this.setQuality('High');
    addEventListener('resize', () => this.resize());
  }

  setQuality(name) {
    const q = this.q = { ...QUALITY[name] };
    if (this.integrated) q.msaa = 0; // shared-memory GPUs rely on FXAA; MSAA resolves cost them ~15 FPS
    if (name === 'Ultra') { this.arenas.opaque.reserve(2300000, 3450000); this.arenas.lod.reserve(1500000, 2250000); } this.quality = name;
    U.uShadowTexel.value = 1 / q.shadow; U.uShadowR.value = q.shadowR; U.uFloraFar.value = q.flora; U.uShadowBias.value = 0.05 + q.shadowR / q.shadow * 0.9;
    if (this.shadowRT) { this.shadowRT.depthTexture.dispose(); this.shadowRT.dispose(); }
    const d = new THREE.DepthTexture(q.shadow, q.shadow, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.magFilter = d.minFilter = THREE.LinearFilter;
    this.shadowRT = new THREE.WebGLRenderTarget(q.shadow, q.shadow, { format: THREE.RedFormat, depthTexture: d, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    U.tShadow.value = d; this.shC.x = 1e9;
    const def = (m, o) => { let ch = false; for (const k in o) if (m.defines[k] !== o[k]) { m.defines[k] = o[k]; ch = true; } if (ch) m.needsUpdate = true; };
    def(this.mats.opaque, { QUAL: q.qual }); def(this.sky.material, { SKYQ: q.sky, AURN: q.aur, SEAN: q.sea });
    this.post.bloomOn = q.bloom; this.post.raysOn = q.rays;
    this.maxScale = this.scale = q.scale; this.floraSig = -1;
    if (this.world) this.bindWorld(this.world);
    this.resize();
  }
  bindWorld(w) { this.world = w; w.radius = this.q.radius; w.lodRadius = this.q.lod; w.uploads = this.q.uploads; w.pcx = 1e9; w.settled = false; this.shC.x = 1e9; }

  resize() {
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio, 2);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.post.resize(w * pr * this.scale, h * pr * this.scale, this.q.msaa);
  }

  /** Dynamic resolution: drop quickly when frames run long, probe upwards with growing back-off. */
  adapt(dt) {
    this.now += dt; this.acc += dt; this.frames++;
    if (this.acc < 0.75) return;
    const ms = this.ms = this.acc / this.frames * 1000; this.acc = 0; this.frames = 0;
    if (!this.dynamic || ms > 200) return;
    if (ms > 18.4) {
      if (++this.slow < 2) return;
      this.slow = 0;
      if (this.now - this.lastRaise < 6) this.backoff = Math.min(60, this.backoff * 2);
      this.coolUp = this.backoff;
      const s = Math.max(this.maxScale * 0.5, this.scale * (ms > 24 ? 0.84 : 0.93));
      if (s < this.scale - 0.01) { this.scale = s; this.resize(); }
    } else { this.slow = 0; this.coolUp -= 0.75; if (this.coolUp <= 0 && this.scale < this.maxScale) { this.scale = Math.min(this.maxScale, this.scale * 1.08); this.lastRaise = this.now; this.coolUp = this.backoff; this.resize(); } }
  }

  // ---- shadows: re-rendered only when the sun, the snapped centre or geometry changed ----
  updateShadow(sun, focus) {
    const S = 12, cx = Math.round(focus.x / S) * S, cy = Math.round(focus.y / S) * S, cz = Math.round(focus.z / S) * S, w = this.world;
    this.shWait--;
    const moved = cx !== this.shC.x || cy !== this.shC.y || cz !== this.shC.z, sunMoved = this.shD.dot(sun) < 0.999985, geo = this.shV !== w.shadowVersion;
    if (!moved && !((sunMoved || geo) && this.shWait <= 0)) return;
    this.shC.set(cx, cy, cz); this.shD.copy(sun); this.shV = w.shadowVersion; this.shWait = w.pending ? 14 : 5;
    const R = this.q.shadowR, c = this.shadowCam;
    c.left = c.bottom = -R * 1.12; c.right = c.top = R * 1.12; c.near = 1; c.far = 420; c.updateProjectionMatrix();
    c.position.copy(this.shC).addScaledVector(sun, 210); c.up.set(0, 1, 0); c.lookAt(this.shC); c.updateMatrixWorld(true);
    U.uShadowMat.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); U.uShadowC.value.copy(this.shC);
    const F = this.shadowF; F.setFromProjectionMatrix(U.uShadowMat.value); this.dShadow.begin(); for (const k of w.ordered()) if (k.opaque && F.intersectsSphere(k.opaque.s)) this.dShadow.push(k.opaque); this.dShadow.end();
    const r = this.renderer; r.setRenderTarget(this.shadowRT); r.clear(true, true, false); r.render(this.shadowScene, c);
  }

  // ---- flora: visible chunks' instances are packed into one buffer and drawn with a single call ----
  initFlora(cap) {
    const g = this.fg = crossGeometry(); this.fcap = cap;
    const mk = (T, n, name, norm) => { const a = new THREE.InstancedBufferAttribute(new T(cap * n), n, norm); a.setUsage(THREE.DynamicDrawUsage); a.updateRanges.push({ start: 0, count: 0 }); a.clearUpdateRanges = () => {}; g.setAttribute(name, a); return a; };
    this.fPos = mk(Float32Array, 4, 'iPos', false); this.fDat = mk(Uint8Array, 4, 'iDat', false); this.fLit = mk(Uint8Array, 4, 'iLit', true);
    g.instanceCount = 0;
    this.flora = new THREE.Mesh(g, this.mats.flora); this.flora.frustumCulled = false; this.flora.renderOrder = 1; this.flora.matrixAutoUpdate = false; this.scene.add(this.flora);
    this.floraSig = -1;
  }
  packFlora() {
    const w = this.world, F = this.frustum, R = Math.ceil(this.q.flora * 1.25 / 16), cap = this.q.floraCap, L = w.ordered();
    let sig = w.floraVersion * 31;
    for (let pass = 0; pass < 2; pass++) {
      let n = 0;
      for (let i = 0; i < L.length; i++) {
        const c = L[i], f = c.flora;
        if (c.dist > R) break;
        if (!f || n + f.n > cap) continue;
        this.sph.center.set(c.cx * 16 + 8, (c.yMin + c.yMax) / 2, c.cz * 16 + 8); this.sph.radius = 12.5 + (c.yMax - c.yMin) / 2;
        if (!F.intersectsSphere(this.sph)) continue;
        if (pass === 0) sig = (Math.imul(sig, 33) ^ (i * 7 + f.n)) | 0;
        else { this.fPos.array.set(f.pos, n * 4); this.fDat.array.set(f.dat, n * 4); this.fLit.array.set(f.lit, n * 4); }
        n += f.n;
      }
      if (pass === 0) { if (sig === this.floraSig) return; this.floraSig = sig; } else {
        this.fg.instanceCount = n; this.flora.visible = n > 0;
        for (const a of [this.fPos, this.fDat, this.fLit]) { a.updateRanges[0].count = n * 4; a.needsUpdate = n > 0; }
      }
    }
  }

  /** Frustum-cull chunk ranges into the multi-draw lists: opaque near-to-far, water far-to-near. */
  collect() {
    const w = this.world, F = this.frustum, L = w.ordered(), O = this.dOpaque, W = this.dWater, D = this.dLod, cut = U.uLodCut.value, c = U.uLodC.value;
    O.begin(); W.begin(); D.begin();
    for (let i = 0; i < L.length; i++) if (L[i].opaque && F.intersectsSphere(L[i].opaque.s)) O.push(L[i].opaque);
    for (let i = L.length - 1; i >= 0; i--) if (L[i].water && F.intersectsSphere(L[i].water.s)) W.push(L[i].water);
    for (let i = 0; i < w.lodList.length; i++) { // skip far tiles entirely covered by detailed chunks
      const t = w.lodList[i], x = t.tx * 64 - c.x, z = t.tz * 64 - c.y, fx = Math.max(Math.abs(x), Math.abs(x + 64)), fz = Math.max(Math.abs(z), Math.abs(z + 64));
      if (fx * fx + fz * fz > cut * cut && F.intersectsSphere(t.mesh.s)) D.push(t.mesh);
    }
    O.end(); W.end(); D.end(); this.ranges = O._multiDrawCount + W._multiDrawCount + D._multiDrawCount;
  }

  render(ph, focus, extra) {
    const r = this.renderer, cam = this.camera, w = this.world;
    r.info.reset();
    cam.updateMatrixWorld(); this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pm);
    U.uCam.value.copy(cam.position);
    // hide coarse tiles wherever detailed chunks are ready
    const near = w.pending && w.nearReady < w.radius ? w.nearReady : w.radius;
    U.uLodCut.value = Math.max(0, (near - 1.2) * 16); U.uLodC.value.set(w.pcx * 16 + 8, w.pcz * 16 + 8);
    this.collect();
    this.updateShadow(ph.sunDir, focus); this.packFlora();
    r.setRenderTarget(this.post.main); r.clear(true, true, false); r.render(this.scene, cam);
    this.calls = r.info.render.calls; this.tris = r.info.render.triangles;
    this.post.render(cam, ph, extra);
    this.callsAll = r.info.render.calls;
  }
}
