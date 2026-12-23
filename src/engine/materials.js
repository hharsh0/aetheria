// World shaders. All materials share one uniform table (U) so per-frame updates touch each value once.
import * as THREE from 'three';

const c3 = () => ({ value: new THREE.Color() });
export const U = {
  // Journey colour: islands (x, z, radius, healed front), a small healed pocket, and the fade (origin x, z, front, life at the camera)
  uIsle: { value: Array.from({ length: 7 }, () => new THREE.Vector4(0, 0, 1, 0)) }, uPocket: { value: new THREE.Vector4() }, uFade: { value: new THREE.Vector4() }, uWave: { value: new THREE.Vector4() },
  tAlb: { value: null }, tMat: { value: null }, tNoise: { value: null }, tShadow: { value: null },
  uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: c3(), uZen: c3(), uHor: c3(), uAbyss: c3(), uGlow: c3(), uAmb: c3(), uGround: c3(), uCloudLit: c3(), uCloudDark: c3(), uWaterCol: c3(), uTint: c3(),
  uFog: { value: 0.003 }, uCover: { value: 0.4 }, uStars: { value: 0 }, uAurora: { value: 0 }, uEclipse: { value: 0 }, uDisc: { value: 1 }, uSeaH: { value: 0 },
  uWet: { value: 0 }, uWind: { value: 0.5 }, uBio: { value: 1 }, uFlash: { value: 0 }, uUnder: { value: 0 }, uWindT: { value: 0 },
  uShadowMat: { value: new THREE.Matrix4() }, uShadowTexel: { value: 1 / 2048 }, uShadowR: { value: 70 }, uShadowOn: { value: 1 }, uShadowBias: { value: 0.07 },
  uShadowC: { value: new THREE.Vector3() },
  uPL: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -999, 0, 1)) }, uPC: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
  uPlayer: { value: new THREE.Vector3() }, uLodCut: { value: 0 }, uLodC: { value: new THREE.Vector2() }, uFloraFar: { value: 90 },
  uRipple: { value: new THREE.Vector4(0, -999, 0, 99) }, // chime / waystone light ripple: centre + radius
  uRippleCol: { value: new THREE.Vector3() },
};

export const HEAD = /* glsl */`
precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2DShadow;
uniform sampler2D tNoise;
uniform float uTime, uFog, uCover, uWet, uWind, uWindT, uBio, uFlash, uUnder, uSeaH;
uniform vec3 uCam, uSunDir, uSunCol, uZen, uHor, uAbyss, uGlow, uAmb, uGround, uCloudLit, uCloudDark, uWaterCol;

// One gradient drives both the dome and aerial perspective, so distant islands dissolve seamlessly.
vec3 skyGradient(vec3 d) {
  float h = d.y;
  vec3 c = mix(uHor, uZen, 1.0 - exp(-max(h, 0.0) * 3.4));
  c = mix(c, uAbyss, smoothstep(0.02, -0.42, h));
  float m = max(dot(d, uSunDir), 0.0), m2 = m * m, m4 = m2 * m2;
  c += uGlow * (m4 * m2 * 0.26 + pow(m, 48.0) * 0.5) * (0.35 + 0.65 * exp(-abs(h) * 2.2));
  return c + uFlash * vec3(0.30, 0.36, 0.48);
}
vec4 fogAt(vec3 wp) { // rgb colour, a amount
  vec3 v = wp - uCam; float d = length(v);
  float f = 1.0 - exp(-pow(d * uFog, 1.35));
  float low = smoothstep(20.0 + uSeaH, 2.0, wp.y); // sink into the cloud sea
  f = max(f, low * 0.85 * smoothstep(4.0, 60.0, d));
  vec3 c = skyGradient(v / max(d, 1e-3));
  c = mix(c, uCloudLit * 0.62, low * 0.45 * (1.0 - f * 0.5));
  if (uUnder > 0.5) { f = 1.0 - exp(-d * 0.055); c = uWaterCol * (0.35 + 0.65 * max(uSunDir.y, 0.2)) * (uAmb + 0.2); }
  return vec4(c, clamp(f, 0.0, 1.0));
}
`;

const SHADOW = /* glsl */`
uniform sampler2DShadow tShadow; uniform mat4 uShadowMat; uniform float uShadowTexel, uShadowR, uShadowOn, uShadowBias; uniform vec3 uShadowC;
float cloudShade(vec3 p) { // drifting cloud shadows
  vec2 q = p.xz + uSunDir.xz / max(uSunDir.y, 0.25) * (120.0 - p.y);
  float n = texture(tNoise, q * 0.0016 + vec2(uTime * 0.0016, uTime * 0.0007)).r;
  return mix(1.0, 0.42, smoothstep(0.62 - uCover * 0.28, 0.86 - uCover * 0.2, n));
}
float shadowTap(vec3 s) { return texture(tShadow, s); }
float shadowAt(vec3 p, vec3 n, float sky, int q) {
  float far = smoothstep(0.62, 0.95, sky);
  vec2 dc = p.xz - uShadowC.xz; float e = smoothstep(uShadowR * 0.78, uShadowR * 0.96, max(length(dc), abs(p.y - uShadowC.y)));
  if (uShadowOn < 0.5 || e >= 1.0) return far;
  vec4 sp = uShadowMat * vec4(p + n * uShadowBias, 1.0); vec3 s = sp.xyz * 0.5 + 0.5;
  float r;
  if (q == 0) r = shadowTap(s);
  else {
    float t = uShadowTexel;
    r = shadowTap(s + vec3(-0.9 * t, -0.35 * t, 0.0)) + shadowTap(s + vec3(0.35 * t, -0.9 * t, 0.0)) + shadowTap(s + vec3(0.9 * t, 0.35 * t, 0.0)) + shadowTap(s + vec3(-0.35 * t, 0.9 * t, 0.0));
    if (q > 1) r = (r + shadowTap(s + vec3(-2.0 * t, 1.1 * t, 0.0)) + shadowTap(s + vec3(1.1 * t, 2.0 * t, 0.0)) + shadowTap(s + vec3(2.0 * t, -1.1 * t, 0.0)) + shadowTap(s + vec3(-1.1 * t, -2.0 * t, 0.0))) * 0.125;
    else r *= 0.25;
  }
  return mix(r, far, e);
}
`;
const POINTS = /* glsl */`
uniform vec4 uPL[4]; uniform vec3 uPC[4]; uniform vec4 uRipple; uniform vec3 uRippleCol;
vec3 pointLights(vec3 p, vec3 n) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) { vec3 d = uPL[i].xyz - p; float r2 = dot(d, d), a = max(0.0, 1.0 - r2 / (uPL[i].w * uPL[i].w)); if (a > 0.0) c += uPC[i] * a * a * (0.35 + 0.65 * max(dot(n, d) * inversesqrt(r2 + 1e-4), 0.0)); }
  float w = abs(distance(p, uRipple.xyz) - uRipple.w); c += uRippleCol * exp(-w * w * 0.35);
  return c;
}
`;
const CAUSTIC = /* glsl */`
float caustics(vec3 p) {
  vec2 q = p.xz * 0.055 + p.y * 0.02;
  float a = texture(tNoise, q + uTime * vec2(0.011, 0.007)).g, b = texture(tNoise, q * 1.27 - uTime * vec2(0.008, 0.012)).g;
  float c = 1.0 - abs(a - b) * 5.0; return pow(max(c, 0.0), 5.0);
}
`;

const NORMALS = /* glsl */`
vec3 faceN(int f) { return f == 0 ? vec3(1,0,0) : f == 1 ? vec3(-1,0,0) : f == 2 ? vec3(0,1,0) : f == 3 ? vec3(0,-1,0) : f == 4 ? vec3(0,0,1) : vec3(0,0,-1); }
`;

const terrainVS = /* glsl */`${HEAD}${NORMALS}
attribute vec4 aData; attribute vec4 aLight;
varying vec3 vW; varying vec2 vUv2; varying vec4 vL; varying float vAO;
flat varying vec3 vN; flat varying vec2 vLF;
void main() {
  int d = int(aData.x + 0.5), f = d & 7;
  vN = faceN(f); vLF = vec2(aData.y, float(d >> 3)); vL = aLight; vAO = aData.z / 255.0;
  vec3 p = position; vec4 w = modelMatrix * vec4(p, 1.0);
  vUv2 = f < 2 ? vec2(p.z, -p.y) : f < 4 ? p.xz : vec2(p.x, -p.y);
#ifdef LOD
  w.y -= 0.9;
#endif
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const terrainFS = /* glsl */`${HEAD}${SHADOW}${POINTS}${CAUSTIC}
uniform sampler2DArray tAlb, tMat;
uniform float uLodCut; uniform vec2 uLodC;
varying vec3 vW; varying vec2 vUv2; varying vec4 vL; varying float vAO;
flat varying vec3 vN; flat varying vec2 vLF;
void main() {
#ifdef LOD
  if (distance(vW.xz, uLodC) < uLodCut) discard;
#endif
  int fl = int(vLF.y + 0.5);
  vec2 uv = vUv2;
  if ((fl & 2) != 0) uv += vN.y > 0.5 ? vec2(uTime * 0.06, sin(uTime * 0.3) * 0.1) : vec2(0.0, -uTime * 0.45);
  vec3 tc = vec3(uv, vLF.x);
  vec3 alb = texture(tAlb, tc).rgb; vec4 mt = texture(tMat, tc);
  vec3 N = vN, T = abs(N.x) > 0.5 ? vec3(0,0,1) : vec3(1,0,0), Bt = abs(N.y) > 0.5 ? vec3(0,0,1) : vec3(0,1,0);
  vec3 V = uCam - vW; float dist = length(V); V /= dist;
  float det = clamp(1.6 - dist * 0.018, 0.0, 1.0);
  vec2 nm = (mt.xy * 2.0 - 1.0) * det;
  vec3 n = normalize(N + T * nm.x + Bt * (abs(N.y) > 0.5 ? -nm.y : nm.y));
  float macro = texture(tNoise, vW.xz * 0.0065 + vW.y * 0.004).r; // painterly large-scale variation
  alb *= mix(vec3(0.86, 0.90, 1.0), vec3(1.12, 1.07, 0.95), macro);
  float sky = vL.a, ao = vAO;
  bool leaf = (fl & 1) != 0;
  float wet = uWet * smoothstep(0.55, 0.9, sky) * (0.35 + 0.65 * max(N.y, 0.0));
  alb *= 1.0 - wet * 0.42;
  float ndl = dot(n, uSunDir), sh = 0.0;
  if (leaf) ndl = ndl * 0.6 + 0.4;
  if (ndl > 0.0) sh = shadowAt(vW, N, sky, QUAL) * cloudShade(vW);
  vec3 sun = uSunCol * max(ndl, 0.0) * sh;
  if (leaf) sun += uSunCol * sh * pow(max(dot(-V, uSunDir), 0.0), 4.0) * 0.6;
  float s2 = sky * sky;
  vec3 amb = mix(uGround, uAmb, n.y * 0.5 + 0.5) * (0.035 + 0.965 * s2);
  amb += uSunCol * 0.045 * s2 * (0.6 - 0.4 * n.y); // sun bounce
  vec3 blk = vL.rgb * vL.rgb * 2.2 * (0.32 + 0.4 * uBio); if (leaf) alb *= 0.84;
  vec3 lit = sun * mix(0.72, 1.0, ao) + (amb + blk) * ao * ao + pointLights(vW, n) * ao;
  lit += uFlash * vec3(1.3, 1.6, 2.1) * s2 * (0.35 + 0.65 * max(dot(n, vec3(0.3, 0.8, 0.2)), 0.0));
  if ((fl & 4) != 0) { lit += caustics(vW) * (uSunCol * 0.35 + uAmb * 0.4) * s2; alb *= mix(vec3(1.0), vec3(0.55, 0.95, 1.0), 0.7); }
  vec3 col = alb * lit;
  // specular: polished stone, crystals, wet surfaces
  float gl = max(mt.z, wet * 0.95), fr = pow(1.0 - max(dot(n, V), 0.0), 5.0);
  if (gl > 0.2) {
    vec3 Nw = normalize(mix(n, N, wet * 0.7));
    vec2 rp = wet > 0.01 ? (texture(tNoise, vW.xz * 0.35 + uTime * 0.05).ba - 0.5) * wet * 0.35 : vec2(0.0);
    Nw = normalize(Nw + vec3(rp.x, 0.0, rp.y));
    vec3 H = normalize(V + uSunDir); float sp = pow(max(dot(Nw, H), 0.0), mix(12.0, 180.0, gl));
    vec3 R = reflect(-V, Nw);
    col += uSunCol * sp * sh * gl * mix(0.35, 1.6, gl) + skyGradient(vec3(R.x, abs(R.y), R.z)) * s2 * ao * gl * gl * (0.05 + 0.75 * fr + wet * 0.16);
  }
  float pulse = (fl & 8) != 0 ? uBio * (0.86 + 0.14 * sin(uTime * 1.7 + dot(vW, vec3(0.21, 0.13, 0.17)))) : 1.0;
  col += alb * mt.a * 1.45 * pulse;
  vec4 fg = fogAt(vW);
  gl_FragColor = vec4(mix(col, fg.rgb, fg.a), 1.0 - 0.6 * mt.a * (1.0 - fg.a));
}`;

const waterVS = /* glsl */`${HEAD}${NORMALS}
attribute vec4 aData; attribute vec4 aLight;
varying vec3 vW; varying vec2 vUv2; varying vec4 vL; varying vec2 vFD;
flat varying vec3 vN; flat varying vec2 vLK;
void main() {
  int d = int(aData.x + 0.5), f = d & 7;
  vN = faceN(f); vLK = vec2(aData.y, float(d >> 3)); vL = aLight; vFD = aData.zw / 255.0;
  vec3 p = position; vec4 w = modelMatrix * vec4(p, 1.0);
  vUv2 = f < 2 ? vec2(p.z, -p.y) : f < 4 ? p.xz : vec2(p.x, -p.y);
  if ((d >> 3) == 0 && f == 2) w.y += sin(w.x * 0.9 + uTime * 1.3) * cos(w.z * 0.8 + uTime * 1.1) * 0.035;
  vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;
const waterFS = /* glsl */`${HEAD}${SHADOW}${POINTS}
uniform sampler2DArray tAlb;
varying vec3 vW; varying vec2 vUv2; varying vec4 vL; varying vec2 vFD;
flat varying vec3 vN; flat varying vec2 vLK;
void main() {
  int k = int(vLK.y + 0.5);
  vec3 V = normalize(uCam - vW), N = gl_FrontFacing ? vN : -vN;
  float sky = vL.a, s2 = sky * sky, sh = shadowAt(vW, vN, sky, 0) * cloudShade(vW);
  vec3 light = uSunCol * sh * (0.25 + 0.75 * max(dot(vN, uSunDir), 0.0)) + mix(uGround, uAmb, 0.75) * (0.05 + 0.95 * s2) + vL.rgb * vL.rgb * 2.0 * (0.32 + 0.4 * uBio) + pointLights(vW, N) + uFlash * vec3(1.0, 1.2, 1.6) * s2;
  vec3 col; float a;
  if (k == 1 || (k == 0 && abs(vN.y) < 0.5)) { // falling water: stretched streaks and white crests
    vec2 q = vec2(vUv2.x * 0.11, vUv2.y * 0.028 - uTime * 0.21);
    float n = texture(tNoise, q).g * 0.6 + texture(tNoise, q * vec2(2.3, 1.7) - vec2(0.0, uTime * 0.13)).g * 0.4;
    float fo = smoothstep(0.42, 0.66, n);
    col = mix(uWaterCol * 1.25 + 0.02, vec3(0.92, 0.98, 1.0), 0.18 + fo * 0.8) * light;
    col += uWaterCol * uBio * uBio * 0.06 * (1.0 + 4.0 * fo);
    a = mix(0.62, 0.96, fo) * smoothstep(3.0, 20.0, vW.y);
    if (vN.y > 0.5) a = 0.9;
  } else if (k == 0) {
    vec2 q = vW.xz * 0.045;
    vec2 r = texture(tNoise, q + uTime * vec2(0.012, 0.018)).ba + texture(tNoise, q * 2.6 - uTime * vec2(0.021, 0.009)).ba - 1.0;
    vec3 n = normalize(vec3(r.x * (0.55 + uWet), 1.0, r.y * (0.55 + uWet))) * (gl_FrontFacing ? 1.0 : -1.0);
    float fr = 0.03 + 0.97 * pow(1.0 - max(dot(n, V), 0.0), 5.0), depth = vFD.y * 12.0;
    vec3 R = reflect(-V, n); R.y = abs(R.y);
    float ab = 1.0 - exp(-depth * 0.55);
    vec3 body = mix(uWaterCol * 1.9 + vec3(0.02, 0.05, 0.05), uWaterCol * 0.75, ab) * light;
    col = mix(body, skyGradient(R) * (0.15 + 0.85 * s2), clamp(fr, 0.0, 1.0));
    vec3 H = normalize(V + uSunDir);
    col += uSunCol * pow(max(dot(n, H), 0.0), 420.0) * sh * 5.0;
    float edge = vFD.x, fn = texture(tNoise, vW.xz * 0.16 + uTime * 0.02).g;
    float fo = smoothstep(0.5, 0.75, edge * 0.75 + fn * 0.55 + sin(uTime * 1.4 + edge * 9.0) * 0.05) * step(0.02, edge);
    col = mix(col, vec3(0.95, 1.0, 1.0) * light, fo * 0.8);
    col += (vec3(0.05, 0.9, 1.0) * fo + uWaterCol * 0.25) * max(uBio - 1.2, 0.0) * 0.7; // astral tide glow
    a = clamp(mix(0.5, 0.93, ab) + fr * 0.4 + fo * 0.4, 0.0, 1.0);
    if (!gl_FrontFacing) a = 0.55;
  } else if (k == 4) { // portal veil
    vec2 q = vUv2 * 0.09; float n = texture(tNoise, q + vec2(uTime * 0.03, uTime * 0.05)).r, m = texture(tNoise, q * 1.9 + n * 0.35 - uTime * 0.04).g;
    col = mix(vec3(0.16, 0.05, 0.75), vec3(1.0, 0.55, 1.3), smoothstep(0.35, 0.7, n * 0.5 + m * 0.5)) * 1.6 + pow(m, 6.0) * 6.0; a = 0.78;
  } else { // ice and glass
    vec4 t = texture(tAlb, vec3(vUv2, vLK.x)); float fr = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    vec3 R = reflect(-V, N);
    col = t.rgb * light * (k == 2 ? 0.95 : 0.8) + skyGradient(vec3(R.x, abs(R.y), R.z)) * (0.06 + 0.7 * fr) * (0.2 + 0.8 * s2);
    if (k == 2) col += vec3(0.05, 0.35, 0.45) * (0.10 + max(uBio - 1.2, 0.0) * 0.25) + uSunCol * sh * pow(max(dot(-V, uSunDir), 0.0), 6.0) * 0.18;
    col += uSunCol * sh * pow(max(dot(N, normalize(V + uSunDir)), 0.0), 220.0) * 1.6;
    a = clamp(t.a + fr * 0.35, 0.0, 1.0);
  }
  vec4 fg = fogAt(vW);
  gl_FragColor = vec4(mix(col, fg.rgb, fg.a), a);
}`;

// Flora: one instanced draw. Lighting, shadow and fog are evaluated per vertex; fragments only sample + discard.
const floraVS = /* glsl */`${HEAD}${SHADOW}${POINTS}
attribute vec4 iPos; attribute vec4 iDat; attribute vec4 iLit;
uniform vec3 uPlayer; uniform float uFloraFar;
varying vec3 vUvl; varying vec3 vC; varying vec4 vF; varying float vE;
void main() {
  float type = iDat.y, rnd = iPos.w, an = rnd * 6.283; vec3 base = iPos.xyz;
  float d = distance(base, uCam), fade = smoothstep(uFloraFar, uFloraFar * 0.82, d);
  if (type > 2.5) fade = mix(0.0, 1.0, smoothstep(uFloraFar * 1.25, uFloraFar, d));
  if (fade <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vUvl = vec3(0.0); vC = vec3(0.0); vF = vec4(0.0); vE = 0.0; return; }
  float ca = cos(an), sa = sin(an); vec3 p = position; float h = p.y;
  vec3 N = vec3(0.0, 1.0, 0.0);
  float gust = texture(tNoise, base.xz * 0.008 - uWindT * vec2(0.06, 0.04)).r;
  float w = sin(uWindT * 2.1 + base.x * 0.7 + base.z * 0.5 + rnd * 3.0) * 0.5 + gust * 1.6 - 0.4;
  vec3 sway = vec3(w * 0.16, 0.0, w * 0.10) * uWind;
  if (type > 2.5) { // leaf fluff
    p = vec3((p.x * ca - p.z * sa), p.y - 0.5, (p.x * sa + p.z * ca)) * (1.95 + rnd * 0.5) * fade;
    p.y += p.x * (rnd - 0.5) * 0.9; N = normalize(vec3(p.x, 0.75 + p.y * 0.4, p.z));
    p += base + sway * 0.9 + vec3(0.0, sin(uWindT * 3.0 + rnd * 20.0) * 0.03 * uWind, 0.0);
  } else {
    float s = type < 1.5 ? (0.66 + rnd * 0.4) * fade : 1.02;
    p = vec3((p.x * ca - p.z * sa) * s, p.y * s, (p.x * sa + p.z * ca) * s);
    float k = type < 1.5 ? h * h : 1.0 - h * 0.35;
    p += base + sway * k * 1.5;
    if (type < 1.5) { p.xz += (vec2(fract(rnd * 71.0), fract(rnd * 37.0)) - 0.5) * 0.35; vec2 q = base.xz - uPlayer.xz; float r = length(q); if (abs(base.y - uPlayer.y) < 1.6 && r < 1.4) p.xz += q / (r + 0.1) * (1.4 - r) * 0.55 * h; }
  }
  float sky = iLit.a, s2 = sky * sky, sh = shadowAt(p, N, sky, 0) * cloudShade(p), dif = type > 2.5 ? max(dot(N, uSunDir), 0.0) * 0.65 + 0.35 : 0.62;
  vec3 V = normalize(uCam - p);
  vec3 L = uSunCol * dif * sh * (1.0 + 0.9 * pow(max(dot(-V, uSunDir), 0.0), 3.0));
  L += mix(uGround, uAmb, 0.62 + 0.2 * N.y) * (0.04 + 0.96 * s2) + iLit.rgb * iLit.rgb * 2.0 * (0.32 + 0.4 * uBio) + pointLights(p, N) + uFlash * vec3(1.2, 1.5, 2.0) * s2;
  if (type < 1.5) L *= 0.5 + 0.55 * h; else if (type > 2.5) L *= 0.82 + 0.3 * h;
  vC = L; vE = uBio; vF = fogAt(p); vUvl = vec3(uv.x, 1.0 - uv.y, iDat.x);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const floraFS = /* glsl */`
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray tAlb, tMat; varying vec3 vUvl; varying vec3 vC; varying vec4 vF; varying float vE;
void main() {
  vec4 t = texture(tAlb, vUvl); if (t.a < 0.42) discard;
  float e = texture(tMat, vUvl).a;
  gl_FragColor = vec4(mix(t.rgb * vC + t.rgb * e * 1.15 * vE, vF.rgb, vF.a), 1.0);
}`;

// Instanced voxels: debris, birds, mantas, jellyfish, astrolabe, projectiles.
const voxVS = /* glsl */`${HEAD}
attribute vec4 aInfo; // layer (<0: flat colour), light, emissive, phase
attribute float aFlap;
varying vec3 vN; varying vec3 vW; varying vec2 vUv2; varying vec3 vCol; flat varying vec4 vI;
void main() {
  vec3 p = position;
  float ph = aInfo.w * 6.283;
  p.y += sin(uTime * FLAPSPD + ph - abs(position.x) * FLAPLAG) * aFlap;
  mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(p, 1.0);
  vN = normalize(mat3(m) * normal); vW = w.xyz; vUv2 = uv; vI = aInfo;
#ifdef USE_INSTANCING_COLOR
  vCol = instanceColor;
#else
  vCol = vec3(1.0);
#endif
#ifdef VCOL
  vCol *= color;
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const voxFS = /* glsl */`${HEAD}${POINTS}
uniform sampler2DArray tAlb;
varying vec3 vN; varying vec3 vW; varying vec2 vUv2; varying vec3 vCol; flat varying vec4 vI;
void main() {
  vec3 n = normalize(vN), alb = vCol;
  if (vI.x >= 0.0) alb *= texture(tAlb, vec3(vUv2, vI.x)).rgb;
  float s2 = vI.y * vI.y;
  vec3 L = uSunCol * max(dot(n, uSunDir), 0.0) * smoothstep(0.5, 0.95, vI.y) + mix(uGround, uAmb, n.y * 0.5 + 0.5) * (0.06 + 0.94 * s2) + pointLights(vW, n) + uFlash * s2;
  vec3 V = normalize(uCam - vW);
  vec3 col = alb * L + alb * vI.z * (0.4 + 0.6 * uBio);
  col += uGlow * pow(1.0 - max(dot(n, V), 0.0), 3.0) * 0.12;
  vec4 fg = fogAt(vW);
#ifdef KEEP
  float al = fg.a;
#else
  float al = 1.0;
#endif
  gl_FragColor = vec4(mix(col, fg.rgb, fg.a), al);
}`;

export function makeMaterials() {
  const sm = (o) => new THREE.ShaderMaterial({ uniforms: U, toneMapped: false, ...o });
  const opaque = sm({ vertexShader: terrainVS, fragmentShader: terrainFS, defines: { QUAL: 2 } });
  const lod = sm({ vertexShader: terrainVS, fragmentShader: terrainFS, defines: { QUAL: 0, LOD: 1 } });
  const water = sm({ vertexShader: waterVS, fragmentShader: waterFS, transparent: true, side: THREE.DoubleSide, forceSinglePass: true });
  const flora = sm({ vertexShader: floraVS, fragmentShader: floraFS, side: THREE.DoubleSide });
  const depth = new THREE.ShaderMaterial({
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }', side: THREE.DoubleSide,
  });
  const vox = (flap = 0, lag = 0, vcol = false, keep = false) => sm({ vertexShader: voxVS, fragmentShader: voxFS, defines: { FLAPSPD: flap.toFixed(3), FLAPLAG: lag.toFixed(3), ...(vcol ? { VCOL: 1 } : {}), ...(keep ? { KEEP: 1 } : {}) }, vertexColors: vcol, side: vcol ? THREE.DoubleSide : THREE.FrontSide });
  return { opaque, lod, water, flora, depth, vox };
}

/** Crossed quads used by every plant instance (unit size, base at y = 0). */
export function crossGeometry() {
  const g = new THREE.InstancedBufferGeometry(), a = 0.5;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-a, 0, 0, a, 0, 0, a, 1, 0, -a, 1, 0, 0, 0, -a, 0, 0, a, 0, 1, a, 0, 1, -a]), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}
