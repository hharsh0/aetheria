// HDR pipeline: scene -> bloom pyramid + god rays -> ACES composite -> FXAA/sharpen upscale.
import * as THREE from 'three';
import { U } from './materials.js';

const VS = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const P = 'precision highp float; varying vec2 vUv;\n';

export class Post {
  constructor(renderer) {
    this.r = renderer; this.w = 0; this.h = 0; this.samples = 0; this.bloomOn = true; this.raysOn = true;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.tri = new THREE.Mesh(g); this.tri.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.tri); this.scene.matrixWorldAutoUpdate = false;
    const m = (fs, u, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: P + fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, ...o });
    const t = () => ({ value: null }), v2 = () => ({ value: new THREE.Vector2() });
    this.mBright = m(`uniform sampler2D t; uniform vec2 px; uniform float th;
      vec3 s(vec2 o){ vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(24.0)); float l = max(c.r, max(c.g, c.b)); return c * smoothstep(th, th * 2.6, l) / (1.0 + l * 0.12); }
      void main(){ gl_FragColor = vec4((s(vec2(-1.,-1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.)) + s(vec2(1.,1.))) * 0.25, 1.0); }`, { t: t(), px: v2(), th: { value: 1.0 } });
    this.mDown = m(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t, vUv).rgb * 4.0; c += texture2D(t, vUv - px).rgb + texture2D(t, vUv + px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv - vec2(px.x, -px.y)).rgb; gl_FragColor = vec4(c / 8.0, 1.0); }`, { t: t(), px: v2() });
    this.mUp = m(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t, vUv + vec2(-2.0 * px.x, 0.)).rgb + texture2D(t, vUv + vec2(2.0 * px.x, 0.)).rgb + texture2D(t, vUv + vec2(0., 2.0 * px.y)).rgb + texture2D(t, vUv - vec2(0., 2.0 * px.y)).rgb;
      c += 2.0 * (texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv - vec2(px.x, -px.y)).rgb); gl_FragColor = vec4(c / 12.0, 1.0); }`, { t: t(), px: v2() }, { blending: THREE.AdditiveBlending, transparent: true });
    this.mMask = m(`uniform sampler2D t, d; uniform vec2 sun; uniform float asp; void main(){ float z = texture2D(d, vUv).r; vec3 c = min(texture2D(t, vUv).rgb, vec3(6.0)); vec2 q = (vUv - sun) * vec2(asp, 1.0); float g = exp(-dot(q, q) * 5.5); gl_FragColor = vec4(z >= 0.99999 ? c * g : vec3(0.0), 1.0); }`, { t: t(), d: t(), sun: v2(), asp: { value: 1 } });
    this.mRays = m(`uniform sampler2D t; uniform vec2 sun; uniform float len; float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      void main(){ vec2 s = (sun - vUv) * len / 14.0; vec2 p = vUv + s * ign(gl_FragCoord.xy); vec3 c = vec3(0.0); float w = 1.0, sw = 0.0; for (int i = 0; i < 14; i++) { c += texture2D(t, p).rgb * w; sw += w; w *= 0.93; p += s; } gl_FragColor = vec4(c / sw, 1.0); }`, { t: t(), sun: v2(), len: { value: 0.9 } });
    this.mComp = m(`uniform sampler2D t, tB, tR, tNoise; uniform float bloom, rays, expo, sat, vig, warp, under, uTime, flash, dim; uniform vec3 tint, rayCol, warpCol; uniform float asp;
      uniform sampler2D tD; uniform mat4 inv; uniform vec3 uCam; uniform vec4 uIsle[7]; uniform vec4 uPocket, uFade;
      // Colour drained from unhealed islands, resolved per pixel from depth so every material fades together.
      vec3 fade(vec3 c, vec2 uv, float keep) {
        float z = texture2D(tD, uv).r, life, glow = 0.0, inside = 1.0;
        vec4 h = inv * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0); vec3 p = h.xyz / h.w;
        if (z >= 0.99999) { life = uFade.w; inside = smoothstep(0.0, 260.0, uFade.z); }
        else {
          float w = 0.0, s = 0.0;
          for (int i = 0; i < 7; i++) { float d = distance(p.xz, uIsle[i].xy), f = uIsle[i].w, k = exp(-d / uIsle[i].z * 6.0); w += k; s += k * (1.0 - smoothstep(f - 10.0, f, d)); if (f > 0.5 && f < 900.0) { float q = (d - f + 5.0) / 5.0; glow += exp(-q * q) * (1.0 - f / 900.0); } }
          life = s / max(w, 1e-9);
          float dp = distance(p.xz, vec2(11.0, 79.0)); if (uPocket.z > 0.0) life = max(life, 1.0 - smoothstep(uPocket.z - 6.0, uPocket.z, dp));
          float df = distance(p.xz, uFade.xy); inside = 1.0 - smoothstep(uFade.z - 14.0, uFade.z, df);
        }
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), g = (1.0 - life) * inside * (1.0 - keep);
        vec3 ash = mix(vec3(l), c, 0.13) * vec3(0.86, 0.92, 1.05) * 0.86;
        return mix(c, ash, g) + vec3(1.0, 0.72, 0.34) * glow * (0.35 + l * 1.6);
      }
      vec3 aces(vec3 v){ v = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * v; vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; v = a / b; return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * v, 0.0, 1.0); }
      void main(){
        vec2 uv = vUv, q = uv - 0.5; float r2 = dot(q, q);
        if (under > 0.5) uv += (texture2D(tNoise, vUv * 0.5 + uTime * 0.02).ba - 0.5) * 0.022;
        if (warp > 0.001) { float a = warp * (0.6 - sqrt(r2)) * 5.0; mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a)); uv = 0.5 + R * q * (1.0 - warp * 0.55); }
        vec3 c = texture2D(t, uv).rgb;
        if (warp > 0.001) { vec2 d = q * warp * 0.05; c.r = texture2D(t, uv + d).r; c.b = texture2D(t, uv - d).b; }
        c += texture2D(tB, uv).rgb * bloom + texture2D(tR, uv).rgb * rayCol * rays;
        if (uFade.z > 0.0) c = fade(c, uv, 1.0 - clamp(texture2D(t, uv).a, 0.0, 1.0)); // opaque things write alpha below 1 to hold on to their colour
        c += warpCol * smoothstep(0.55, 1.0, warp) * 1.4;
        c = max(c, 0.0) * expo * tint * 1.55;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(l), c, sat), 0.0);
        c = aces(c); c *= 1.0 - vig * smoothstep(0.18, 0.62, r2) ; c *= 1.0 - dim;
        c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
        gl_FragColor = vec4(c, dot(c, vec3(0.299, 0.587, 0.114)));
      }`, { t: t(), tB: t(), tR: t(), tNoise: U.tNoise, bloom: { value: 0.5 }, rays: { value: 0.5 }, expo: { value: 1 }, sat: { value: 1 }, vig: { value: 0.55 }, warp: { value: 0 }, under: U.uUnder, uTime: U.uTime, flash: U.uFlash, dim: { value: 0 }, tint: U.uTint, rayCol: { value: new THREE.Vector3(1, 1, 1) }, warpCol: { value: new THREE.Vector3(0.7, 0.5, 1.2) }, asp: { value: 1 }, tD: t(), inv: { value: new THREE.Matrix4() }, uCam: U.uCam, uIsle: U.uIsle, uPocket: U.uPocket, uFade: U.uFade });
    this.mFxaa = m(`uniform sampler2D t; uniform vec2 px; void main(){
        vec4 M = texture2D(t, vUv); float n = texture2D(t, vUv + vec2(0., px.y)).a, s = texture2D(t, vUv - vec2(0., px.y)).a, e = texture2D(t, vUv + vec2(px.x, 0.)).a, w = texture2D(t, vUv - vec2(px.x, 0.)).a;
        float mn = min(M.a, min(min(n, s), min(e, w))), mx = max(M.a, max(max(n, s), max(e, w))), rg = mx - mn;
        if (rg < max(0.045, mx * 0.11)) { gl_FragColor = vec4(M.rgb, 1.0); return; }
        float nw = texture2D(t, vUv + vec2(-px.x, px.y)).a, ne = texture2D(t, vUv + px).a, sw = texture2D(t, vUv - px).a, se = texture2D(t, vUv + vec2(px.x, -px.y)).a;
        vec2 d = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se)); float rd = max((nw + ne + sw + se) * 0.03125, 0.0078125), k = 1.0 / (min(abs(d.x), abs(d.y)) + rd); d = clamp(d * k, -8.0, 8.0) * px;
        vec3 A = 0.5 * (texture2D(t, vUv + d * (1.0 / 3.0 - 0.5)).rgb + texture2D(t, vUv + d * (2.0 / 3.0 - 0.5)).rgb); vec3 B = A * 0.5 + 0.25 * (texture2D(t, vUv - d * 0.5).rgb + texture2D(t, vUv + d * 0.5).rgb);
        float lb = dot(B, vec3(0.299, 0.587, 0.114)); gl_FragColor = vec4(lb < mn || lb > mx ? A : B, 1.0); }`, { t: t(), px: v2() });
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.v = new THREE.Vector3(); this.sun = new THREE.Vector2();
  }
  rt(w, h, o = {}) { return new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, ...o }); }
  resize(w, h, samples) {
    w |= 0; h |= 0;
    if (w === this.w && h === this.h && samples === this.samples) return;
    this.w = w; this.h = h; this.samples = samples;
    for (const k of ['main', 'ldr', 'mask', 'rays']) if (this[k]) { if (this[k].depthTexture) this[k].depthTexture.dispose(); this[k].dispose(); }
    if (this.mips) this.mips.forEach((m) => m.dispose());
    const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.main = this.rt(w, h, { depthBuffer: true, depthTexture: d, samples });
    this.ldr = this.rt(w, h, { type: THREE.UnsignedByteType });
    this.mips = []; for (let i = 1; i <= 5; i++) this.mips.push(this.rt(w >> i, h >> i, { type: THREE.HalfFloatType }));
    this.mask = this.rt(w >> 2, h >> 2); this.rays = this.rt(w >> 2, h >> 2);
  }
  pass(mat, target, clear = false) { this.tri.material = mat; this.r.setRenderTarget(target); if (clear) this.r.clear(); this.r.render(this.scene, this.cam); }
  render(camera, ph, extra) {
    const c = this.mComp.uniforms, bloom = ph.get('bloom');
    if (this.bloomOn) {
      const b = this.mBright.uniforms; b.t.value = this.main.texture; b.px.value.set(1 / this.w, 1 / this.h); b.th.value = 1.25;
      this.pass(this.mBright, this.mips[0]);
      for (let i = 1; i < 5; i++) { const s = this.mips[i - 1], u = this.mDown.uniforms; u.t.value = s.texture; u.px.value.set(1 / s.width, 1 / s.height); this.pass(this.mDown, this.mips[i]); }
      for (let i = 4; i > 0; i--) { const s = this.mips[i], u = this.mUp.uniforms; u.t.value = s.texture; u.px.value.set(0.5 / s.width, 0.5 / s.height); this.pass(this.mUp, this.mips[i - 1]); }
      c.tB.value = this.mips[0].texture; c.bloom.value = bloom * 0.36;
    } else c.tB.value = this.black;
    // sun shafts only when the sun is near the view
    const v = this.v.copy(ph.sunDir).multiplyScalar(1000).add(camera.position).project(camera);
    let k = 0;
    if (this.raysOn && v.z < 1 && v.z > -1) { const o = Math.max(Math.abs(v.x), Math.abs(v.y)); k = ph.get('rays') * (1 - THREE.MathUtils.smoothstep(o, 0.9, 1.7)); }
    if (k > 0.01) {
      this.sun.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
      const m = this.mMask.uniforms; m.t.value = this.main.texture; m.d.value = this.main.depthTexture; m.sun.value.copy(this.sun); m.asp.value = this.w / this.h; this.pass(this.mMask, this.mask);
      const u = this.mRays.uniforms; u.sun.value.copy(this.sun);
      u.t.value = this.mask.texture; u.len.value = 0.85; this.pass(this.mRays, this.rays);
      u.t.value = this.rays.texture; u.len.value = 0.14; this.pass(this.mRays, this.mask); // second pass removes banding
      c.tR.value = this.mask.texture; c.rays.value = k * 1.1;
    } else { c.tR.value = this.black; c.rays.value = 0; }
    if (U.uFade.value.z > 0) { c.tD.value = this.main.depthTexture; c.inv.value.copy(camera.projectionMatrixInverse).premultiply(camera.matrixWorld); } else c.tD.value = this.black;
    c.t.value = this.main.texture; c.expo.value = ph.get('exposure'); c.sat.value = ph.get('sat'); c.warp.value = extra.warp; c.dim.value = extra.dim;
    this.pass(this.mComp, this.ldr);
    const f = this.mFxaa.uniforms; f.t.value = this.ldr.texture; f.px.value.set(1 / this.w, 1 / this.h);
    this.pass(this.mFxaa, null);
  }
}
