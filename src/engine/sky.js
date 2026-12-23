// Sky dome: scattering gradient, sun/moon/eclipse, stars, aurora, high clouds and a ray-marched cloud sea.
import * as THREE from 'three';
import { HEAD, U } from './materials.js';

const FS = /* glsl */`${HEAD}
uniform float uStars, uAurora, uEclipse, uDisc;
varying vec3 vD;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

vec3 stars(vec3 d) {
  vec3 a = abs(d); vec2 uv; float f;
  if (a.y > a.x && a.y > a.z) { uv = d.xz / a.y; f = 1.0; } else if (a.x > a.z) { uv = d.yz / a.x; f = 2.0; } else { uv = d.xy / a.z; f = 3.0; }
  vec3 c = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec2 g = uv * (i == 0 ? 46.0 : 95.0), id = floor(g), q = fract(g) - 0.5; float r = h21(id + f * 17.0 + float(i) * 51.0);
    if (r > 0.86) { vec2 o = (vec2(fract(r * 91.7), fract(r * 47.3)) - 0.5) * 0.7; float s = length(q - o), tw = 0.6 + 0.4 * sin(uTime * (1.0 + r * 3.0) + r * 60.0);
      c += mix(vec3(0.6, 0.8, 1.2), vec3(1.2, 0.95, 0.75), fract(r * 23.0)) * smoothstep(i == 0 ? 0.09 : 0.11, 0.0, s) * tw * (i == 0 ? 2.4 : 1.0); }
  }
  float mw = texture(tNoise, d.xz * 0.45 + d.y * 0.2).r, band = exp(-pow(dot(d, normalize(vec3(0.6, 0.35, 0.72))) * 3.4, 2.0));
  return c + band * mw * mw * vec3(0.10, 0.10, 0.19) * 1.6;
}

#if SKYQ > 0
vec3 aurora(vec3 d) { // curtain ray-march through a warped noise sheet
  if (d.y < 0.03) return vec3(0.0);
  vec3 acc = vec3(0.0); float dth = ign(gl_FragCoord.xy);
  const int N = AURN;
  for (int i = 0; i < N; i++) {
    float t = (float(i) + dth) / float(N), h = 1.0 + t * 1.15; vec2 p = d.xz * h / (d.y + 0.16);
    float wv = texture(tNoise, p * 0.035 + uTime * 0.0021).r - 0.5;
    p += vec2(wv * 2.6, wv * 1.9);
    float s = p.x * 0.62 + p.y * 0.22 + (texture(tNoise, p * 0.021 + vec2(uTime * 0.0013, 0.0)).r - 0.5) * 6.5;
    float patchy = smoothstep(0.30, 0.62, texture(tNoise, p * 0.017 - uTime * 0.0009 + 0.4).r);
    float ray = texture(tNoise, vec2(p.x * 0.34 + p.y * 0.12, uTime * 0.006)).g;
    float c = pow(1.0 - abs(sin(s)), 3.2) * (0.35 + 1.1 * ray) * patchy;
    vec3 cl = mix(vec3(0.05, 1.0, 0.55), vec3(0.15, 0.55, 1.1), smoothstep(0.0, 0.5, t)); cl = mix(cl, vec3(0.95, 0.18, 0.95), smoothstep(0.4, 1.0, t));
    acc += cl * c * exp(-t * 1.5);
  }
  return acc / float(N) * 5.0 * smoothstep(0.03, 0.30, d.y);
}
#else
vec3 aurora(vec3 d) { return vec3(0.02, 0.35, 0.25) * exp(-pow((d.y - 0.45) * 4.0, 2.0)) * texture(tNoise, d.xz * 0.6 + uTime * 0.004).r; }
#endif

vec4 highClouds(vec3 d) {
  if (d.y < 0.015) return vec4(0.0);
  vec2 p = d.xz / (d.y + 0.11);
  float a = texture(tNoise, p * 0.060 + uTime * 0.0011).r, b = texture(tNoise, p * 0.21 - uTime * 0.0016).r;
  float n = a * 0.72 + b * 0.28, lo = 0.80 - uCover * 0.52, c = smoothstep(lo, lo + 0.24, n);
  float n2 = texture(tNoise, p * 0.060 + uTime * 0.0011 + uSunDir.xz * 0.03).r, lit = clamp(0.62 + (a - n2) * 3.2, 0.0, 1.0);
  float m = max(dot(d, uSunDir), 0.0);
  vec3 col = mix(uCloudDark, uCloudLit, lit * (1.0 - uCover * 0.35)) + uGlow * pow(m, 10.0) * (1.0 - c * 0.6) * 0.9;
  col += uFlash * vec3(1.2, 1.4, 1.9) * (0.4 + b);
  return vec4(col, c * smoothstep(0.015, 0.20, d.y) * 0.94);
}

float seaH(vec2 p) {
  vec2 q = p * 0.0017 + uTime * vec2(0.00055, 0.00032);
  float n = texture(tNoise, q).r * 0.66 + texture(tNoise, q * 3.7 + 0.31).r * 0.27;
#if SKYQ > 0
  n += texture(tNoise, q * 11.3 - uTime * 0.0006).r * 0.10;
#endif
  return n;
}
vec4 cloudSea(vec3 d) { // heightfield volume between y = -34 and y = 8
  float top = 9.0 + uSeaH, bot = -36.0;
  if (d.y > -0.004 || uCam.y < bot) return vec4(0.0);
  float t0 = max((top - uCam.y) / d.y, 0.0), t1 = min((bot - uCam.y) / d.y, t0 + 900.0), dt = (t1 - t0) / float(SEAN);
  float t = t0 + dt * ign(gl_FragCoord.xy + 0.5); float A = 0.0; vec3 C = vec3(0.0); float tm = 0.0;
  for (int i = 0; i < SEAN; i++) {
    vec3 p = uCam + d * t; float n = seaH(p.xz), H = mix(bot + 2.0, top, smoothstep(0.24, 0.80, n)), dn = clamp((H - p.y) * 0.13, 0.0, 1.0);
    if (dn > 0.001) {
      float n2 = seaH(p.xz + uSunDir.xz * 26.0), lit = clamp(0.55 + (n - n2) * 3.0, 0.0, 1.0) * smoothstep(bot, top, p.y + 6.0);
      vec3 c = mix(uCloudDark, uCloudLit, lit); float a = clamp(dn * 0.75, 0.0, 1.0) * (1.0 - A);
      C += c * a; tm += t * a; A += a; if (A > 0.97) break;
    }
    t += dt;
  }
  if (A < 0.004) return vec4(0.0);
  C /= A; tm /= A;
  float m = max(dot(d, uSunDir), 0.0); C += uGlow * pow(m, 5.0) * 0.35 + uFlash * vec3(0.9, 1.1, 1.5);
  float f = 1.0 - exp(-pow(tm * 0.00125, 1.25));
  return vec4(mix(C, skyGradient(d), clamp(f, 0.0, 1.0)), A);
}

void main() {
  vec3 d = normalize(vD); vec3 c = skyGradient(d);
  float up = smoothstep(-0.05, 0.12, d.y), mu = dot(d, uSunDir);
  if (uStars > 0.01) c += stars(d) * uStars * up;
  if (uAurora > 0.01) c += aurora(d) * uAurora;
  // sun / moon disc
  float disc = smoothstep(0.99945, 0.99965, mu);
  c += uDisc * (disc * uSunCol * 6.0 + uSunCol * 0.42 * pow(max(mu, 0.0), 900.0));
  if (uEclipse > 0.01) { // colossal ringed eclipse
    vec3 X = normalize(cross(vec3(0.0, 1.0, 0.0), uSunDir)), Y = cross(uSunDir, X); vec2 q = vec2(dot(d, X), dot(d, Y)) / max(mu, 1e-3); float r = length(q);
    if (mu > 0.0) {
      float R = 0.155, a = atan(q.y, q.x), st = texture(tNoise, vec2(a * 0.32, uTime * 0.004)).r;
      vec3 cor = vec3(1.0, 0.42, 0.12) * (exp(-max(r - R, 0.0) * 13.0) * (0.5 + 1.2 * st) * 1.5 + exp(-abs(r - R) * 160.0) * 9.0);
      vec3 body = mix(vec3(0.012, 0.004, 0.008), vec3(0.10, 0.02, 0.015), smoothstep(0.4, 1.0, r / R));
      vec3 e = c + cor; e = mix(e, body + cor * smoothstep(0.93, 1.0, r / R), smoothstep(R + 0.002, R - 0.002, r));
      mat2 M = mat2(0.94, -0.34, 0.34, 0.94); vec2 w = M * q; w.y *= 4.2; float rr = length(w);
      float ring = smoothstep(0.215, 0.225, rr) * smoothstep(0.375, 0.36, rr) * (0.45 + 0.55 * texture(tNoise, vec2(rr * 3.1, 0.2)).g) * (1.0 - 0.8 * smoothstep(0.012, 0.0, abs(rr - 0.292)));
      if (w.y > 0.0) ring *= smoothstep(R - 0.002, R + 0.002, r);
      e = mix(e, vec3(1.5, 0.72, 0.30) * 1.3, ring * 0.85);
      c = mix(c, e, uEclipse);
    }
  }
  vec4 hc = highClouds(d); c = mix(c, hc.rgb, hc.a * (1.0 - uEclipse * 0.7 * smoothstep(0.90, 0.99, mu)));
  vec4 cs = cloudSea(d); c = mix(c, cs.rgb, cs.a);
  if (uUnder > 0.5) c = uWaterCol * (0.35 + 0.65 * max(uSunDir.y, 0.2)) * (uAmb + 0.2) * (1.0 + max(d.y, 0.0) * 1.5);
  gl_FragColor = vec4(c, 1.0);
}`;

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: U, toneMapped: false, depthWrite: false, depthFunc: THREE.LessEqualDepth, side: THREE.DoubleSide, defines: { SKYQ: 1, AURN: 14, SEAN: 14 },
    vertexShader: /* glsl */`varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: FS,
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
  m.frustumCulled = false; m.renderOrder = 2; m.matrixAutoUpdate = false; // after opaque: only uncovered pixels are shaded
  return m;
}
