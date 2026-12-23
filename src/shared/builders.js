// Procedural builders shared by world generation (workers) and the architect tools (main thread).
// `st` is any object with set(x,y,z,id) [overwrite] and soft(x,y,z,id) [only into air/plants].
import { B } from './blocks.js';
import { hash3, mulberry } from './noise.js';

const TAU = Math.PI * 2;
const R = Math.round;

export function blob(st, x, y, z, rx, ry, rz, id, seed, rough = 0.28) {
  for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++)
    for (let dz = -Math.ceil(rz); dz <= Math.ceil(rz); dz++)
      for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
        const d = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) + (dz * dz) / (rz * rz);
        if (d < 1 - hash3(x + dx, y + dy, z + dz, seed) * rough) st.soft(x + dx, y + dy, z + dz, id);
      }
}

function limb(st, x0, y0, z0, x1, y1, z1, r0, r1, id) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0, z1 - z0) * 1.6) + 1;
  for (let i = 0; i <= n; i++) {
    const t = i / n, r = r0 + (r1 - r0) * t, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t;
    const c = Math.max(0, Math.ceil(r - 0.5));
    for (let a = -c; a <= c; a++) for (let b = -c; b <= c; b++) for (let e = -c; e <= c; e++)
      if (a * a + b * b + e * e <= r * r + 0.1) st.set(R(x + a), R(y + b), R(z + e), id);
  }
}

/** Curved cherry tree. s = 1 is the giant; 0.45 a garden tree. */
export function sakuraTree(st, x, y, z, seed, s = 0.5) {
  const r = mulberry(seed), lean = r() * TAU, H = (17 + r() * 4) * s, bend = (5 + r() * 3) * s;
  let px = x, py = y - 1, pz = z;
  const N = 7;
  for (let i = 1; i <= N; i++) {
    const t = i / N, off = Math.sin(t * Math.PI * 1.15) * bend;
    const nx = x + Math.cos(lean) * off, nz = z + Math.sin(lean) * off, ny = y + H * t;
    limb(st, px, py, pz, nx, ny, nz, (2.7 - 1.5 * (i - 1) / N) * s, (2.7 - 1.5 * t) * s, B.SAKURA_LOG);
    px = nx; py = ny; pz = nz;
  }
  if (s > 0.7) for (let i = 0; i < 6; i++) { // buttress roots
    const a = i / 6 * TAU + r();
    limb(st, x, y + 2, z, x + Math.cos(a) * 5, y - 1, z + Math.sin(a) * 5, 1.4, 0.6, B.SAKURA_LOG);
  }
  const n = s > 0.7 ? 8 : 4, L = B.SAKURA_LEAVES;
  blob(st, R(px), R(py + 2 * s), R(pz), 7.5 * s, 3.6 * s, 7.5 * s, L, seed);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r() * 0.7, len = (8 + r() * 5) * s, up = (r() * 5 - 1.5) * s;
    const bx = px + Math.cos(a) * len, bz = pz + Math.sin(a) * len, by = py + up;
    limb(st, px, py - 2 * s, pz, bx, by, bz, Math.max(0.5, 1.1 * s), 0.5, B.SAKURA_LOG);
    const br = (4.8 + r() * 1.8) * s, bh = Math.max(1.6, (2.5 + r()) * s);
    blob(st, R(bx), R(by + 1), R(bz), br, bh, br, L, seed + i);
    const d = Math.ceil(br * 5); // weeping strands
    for (let k = 0; k < d; k++) {
      const q = r() * TAU, rr = br * (0.55 + r() * 0.4), len2 = 1 + r() * 4 * s;
      for (let h = 0; h < len2; h++) st.soft(R(bx + Math.cos(q) * rr), R(by - h), R(bz + Math.sin(q) * rr), L);
    }
  }
}

export function oakTree(st, x, y, z, seed, s = 0.6) {
  const r = mulberry(seed), H = R((9 + r() * 5) * s) + 3, rad = 1.6 * s;
  limb(st, x, y - 1, z, x + r() * 2 - 1, y + H, z + r() * 2 - 1, rad, rad * 0.7, B.OAK_LOG);
  blob(st, x, y + H + 1, z, 6 * s, 4 * s, 6 * s, B.OAK_LEAVES, seed);
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4 + r(), l = 5 * s, bx = R(x + Math.cos(a) * l), bz = R(z + Math.sin(a) * l), by = R(y + H - 1 + r() * 2);
    limb(st, x, y + H - 2, z, bx, by, bz, 0.6, 0.5, B.OAK_LOG);
    blob(st, bx, by + 1, bz, 3.8 * s, 2.7 * s, 3.8 * s, B.OAK_LEAVES, seed + i);
    if (r() < 0.6) for (let h = 0; h < 3; h++) st.soft(bx, R(by - 1 - h), bz, B.VINE);
  }
}

export function pineTree(st, x, y, z, seed, s = 1) {
  const r = mulberry(seed), H = R((11 + r() * 7) * s);
  for (let h = -1; h < H; h++) st.set(x, y + h, z, B.PINE_LOG);
  for (let h = 2; h <= H + 1; h++) {
    const t = (h - 2) / (H - 1), rad = (1 - t) * 4.2 * s * (0.55 + 0.45 * ((H - h) % 3) / 2) + 0.5;
    for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) {
      const d = Math.hypot(a, b);
      if (d > rad) continue;
      st.soft(x + a, y + h, z + b, B.PINE_LEAVES);
      if (d > rad - 1.1 && (H - h) % 3 === 2 && hash3(x + a, h, z + b, seed) < 0.65) st.soft(x + a, y + h + 1, z + b, B.SNOW);
    }
  }
  st.soft(x, y + H + 2, z, B.SNOW);
}

export function giantMushroom(st, x, y, z, seed, s = 1) {
  const r = mulberry(seed), H = R((6 + r() * 6) * s), cap = r() < 0.5 ? B.CAP_CYAN : B.CAP_MAGENTA, rad = (3 + r() * 2.4) * s;
  const lx = r() * 3 - 1.5, lz = r() * 3 - 1.5;
  for (let h = -1; h <= H; h++) {
    const t = h / H, sx = R(x + lx * t * t), sz = R(z + lz * t * t);
    st.set(sx, y + h, sz, B.STEM);
    if (s > 0.9 && h < 2) { st.set(sx + 1, y + h, sz, B.STEM); st.set(sx, y + h, sz + 1, B.STEM); }
  }
  const cx = R(x + lx), cz = R(z + lz), C = Math.ceil(rad);
  for (let a = -C; a <= C; a++) for (let b = -C; b <= C; b++) {
    const d = Math.hypot(a, b) / rad;
    if (d > 1.05) continue;
    const h = R(Math.sqrt(Math.max(0, 1.05 - d * d)) * rad * 0.62);
    st.set(cx + a, y + H + h, cz + b, cap);
    if (h > 0) st.set(cx + a, y + H + h - 1, cz + b, cap);
    if (d > 0.55 && d < 0.95 && hash3(cx + a, 0, cz + b, seed) < 0.18) for (let k = 1; k < 3; k++) st.soft(cx + a, y + H + h - 1 - k, cz + b, B.GLOW_VINE);
  }
}

/** Radiating hexagonal-ish crystal shards. */
export function crystalCluster(st, x, y, z, seed, s = 1, forced = 0) {
  const r = mulberry(seed), n = 4 + (r() * 4 | 0), id = forced || (r() < 0.55 ? B.CYAN_CRYSTAL : B.AMETHYST);
  const alt = id === B.CYAN_CRYSTAL ? B.AMETHYST : B.CYAN_CRYSTAL;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r(), tilt = i === 0 ? 0.08 : 0.3 + r() * 0.5, len = (i === 0 ? 14 : 5 + r() * 6) * s, w = (i === 0 ? 2.1 : 1.2) * Math.min(1.5, s);
    const dx = Math.cos(a) * tilt, dz = Math.sin(a) * tilt, c = Math.ceil(w), col = i % 4 === 3 ? alt : id;
    for (let h = -2; h < len; h++) {
      const t = h / len, ww = w * (t > 0.7 ? (1 - t) / 0.3 : 1);
      for (let p = -c; p <= c; p++) for (let q = -c; q <= c; q++)
        if (Math.abs(p) + Math.abs(q) * 0.8 <= ww + 0.15) st.set(R(x + dx * h + p), R(y + h), R(z + dz * h + q), col);
    }
  }
}

const RUBBLE = [B.RUIN, B.MOSSY_COBBLE, B.RUIN, B.MOSSY_COBBLE, B.SKYSTONE];
const ruin = (x, y, z, s) => RUBBLE[(hash3(x, y, z, s) * 5) | 0];

export function mossyArch(st, x, y, z, seed, axis = 0, w = 5, h = 9) {
  for (let a = -w - 1; a <= w + 1; a++) for (let b = -2; b <= h + 1; b++) for (let t = -1; t <= 1; t++) {
    const e = b <= h - w ? Math.abs(a) / w : Math.hypot(a, b - (h - w)) / w;
    if (e < 0.78 || e > 1.22) continue;
    if (b > 3 && hash3(a, b, t, seed) < 0.1) continue;
    const px = axis ? x + t : x + a, pz = axis ? z + a : z + t;
    st.set(px, y + b, pz, ruin(px, y + b, pz, seed));
    if (e < 0.95 && b > 2 && hash3(a, b, t, seed + 5) < 0.3) for (let k = 1; k < 4; k++) st.soft(px, y + b - k, pz, B.VINE);
  }
  st.soft(x, y + h - 2, z, B.LANTERN);
}

export function portalArch(st, x, y, z, seed, axis = 0) {
  for (let a = -5; a <= 5; a++) for (let t = -4; t <= 4; t++) { // dais, with clear ground on both sides so arrivals are never blocked
    const px = axis ? x + t : x + a, pz = axis ? z + a : z + t;
    for (let b = -4; b < 0; b++) st.set(px, y + b, pz, b === -1 ? B.RUIN : B.SLATE);
    for (let b = 0; b < 10; b++) st.set(px, y + b, pz, 0);
  }
  for (let a = -4; a <= 4; a++) for (let b = 0; b <= 8; b++) {
    const e = Math.hypot(a / 3.9, (b - 3.6) / 4.6), px = axis ? x : x + a, pz = axis ? z + a : z;
    if (e < 0.8) st.set(px, y + b, pz, B.PORTAL);
    else if (e <= 1.12 || (b < 2 && Math.abs(a) >= 3)) {
      const k = (b === 8 || (b === 4 && Math.abs(a) >= 3)) ? B.KEYSTONE : hash3(a, b, 0, seed) < 0.3 ? B.RUNE : B.OBSIDIAN;
      st.set(px, y + b, pz, k);
      if (b < 2) { st.set(axis ? px + 1 : px, y + b, axis ? pz : pz + 1, B.SLATE); st.set(axis ? px - 1 : px, y + b, axis ? pz : pz - 1, B.SLATE); }
    }
  }
}

export function torii(st, x, y, z, axis = 0, w = 4, h = 8) {
  const at = (a, b, t, id) => st.set(axis ? x + t : x + a, y + b, axis ? z + a : z + t, id);
  for (const s of [-w, w]) {
    for (let b = -3; b < h; b++) at(s, b, 0, b < 1 ? B.SLATE : B.ROOF);
    for (let t = -1; t <= 1; t++) for (let q = -1; q <= 1; q++) if (t || q) at(s + q, 0, t, B.MOSSY_COBBLE);
  }
  for (let a = -w - 1; a <= w + 1; a++) at(a, h - 3, 0, B.ROOF);
  for (let a = -w - 2; a <= w + 2; a++) for (let t = -1; t <= 1; t++) {
    const lift = Math.abs(a) > w ? 1 : 0;
    if (t === 0) at(a, h + lift, t, B.ROOF);
    at(a, h + 1 + lift, t, B.SLATE);
  }
  at(0, h - 1, 0, B.GOLD); at(0, h - 2, 0, B.GOLD);
  at(-w + 1, h - 4, 0, B.LANTERN); at(w - 1, h - 4, 0, B.LANTERN);
}

export function stoneLantern(st, x, y, z) {
  st.set(x, y - 1, z, B.MOSSY_COBBLE); st.set(x, y, z, B.RUIN); st.set(x, y + 1, z, B.PILLAR); st.set(x, y + 2, z, B.LANTERN); st.set(x, y + 3, z, B.RUIN);
}

export function runeRing(st, x, y, z, rad, axis = 0) {
  const n = Math.ceil(rad * 9);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, p = R(Math.cos(a) * rad), q = R(Math.sin(a) * rad), k = i % Math.ceil(n / 8) < n / 26 ? B.GOLD : B.RUNE;
    for (let t = 0; t < 2; t++) st.set(axis ? x + t : x + p, y + q, axis ? z + p : z + t, k);
  }
}

export function ruinedTower(st, x, y, z, seed, rad = 5, h = 20) {
  const C = rad + 1;
  for (let a = -C; a <= C; a++) for (let b = -C; b <= C; b++) {
    const d = Math.hypot(a, b);
    if (d > rad + 0.5) continue;
    const wall = d > rad - 1.1, ang = Math.atan2(b, a);
    const cut = h * (0.62 + 0.38 * Math.sin(ang + seed)) - hash3(a, 0, b, seed) * 3;
    for (let k = -5; k < h; k++) {
      if (k < 0) { st.set(x + a, y + k, z + b, B.MOSSY_COBBLE); continue; }
      if (wall) {
        if (k > cut) continue;
        const door = Math.abs(a) <= 1 && b > 0 && k < 4, win = k % 7 > 3 && k % 7 < 6 && (Math.abs(a) < 1 || Math.abs(b) < 1);
        if (!door && !win) st.set(x + a, y + k, z + b, k % 7 === 0 ? B.PILLAR : ruin(x + a, y + k, z + b, seed));
        else st.set(x + a, y + k, z + b, 0);
      } else if (k % 7 === 0 && k > 0 && k < cut - 1 && hash3(a, k, b, seed) < 0.72) st.set(x + a, y + k, z + b, B.PLANKS);
      else st.set(x + a, y + k, z + b, 0);
    }
  }
  // spiral stair
  for (let k = 0; k < h * 0.8; k++) {
    const an = k * 0.42; const sx = R(Math.cos(an) * (rad - 2)), sz = R(Math.sin(an) * (rad - 2));
    st.set(x + sx, y + k, z + sz, B.RUIN); st.set(x + sx, y + k + 1, z + sz, 0); st.set(x + sx, y + k + 2, z + sz, 0); st.set(x + sx, y + k + 3, z + sz, 0);
  }
  st.set(x, y, z, B.BRAZIER);
}

export function waystone(st, x, y, z) {
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
    const d = Math.hypot(a, b);
    if (d > 3.4) continue;
    for (let k = -4; k < 0; k++) st.set(x + a, y + k, z + b, k === -1 ? (d > 2.4 ? B.GOLD : B.RUIN) : B.SKYSTONE);
    for (let k = 0; k < 7; k++) st.set(x + a, y + k, z + b, 0);
  }
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { st.set(x + a * 2, y, z + b * 2, B.PILLAR); st.set(x + a * 2, y + 1, z + b * 2, B.RUNE); }
  st.set(x, y, z, B.RUNE); st.set(x, y + 1, z, B.GOLD); st.set(x, y + 2, z, B.WAYSTONE); st.set(x, y + 3, z, B.WAYSTONE); st.set(x, y + 4, z, B.GOLD);
}

export function statue(st, x, y, z, seed, dir = 1) { // sleeping guardian
  const m = (a, b, c) => (hash3(a, b, c, seed) < 0.24 ? B.MOSSY_COBBLE : B.MARBLE);
  const bx = (x0, y0, z0, x1, y1, z1, id) => { for (let a = x0; a <= x1; a++) for (let b = y0; b <= y1; b++) for (let c = z0; c <= z1; c++) st.set(x + a, y + b, z + c * dir, id || m(a, b, c)); };
  bx(-3, -3, -3, 3, -1, 3, B.RUIN);
  bx(-2, 0, 0, -1, 4, 1); bx(1, 0, 0, 2, 4, 1);
  bx(-2, 5, -1, 2, 10, 1); bx(-1, 6, 2, 1, 8, 2, B.RUIN);
  bx(-4, 4, 0, -3, 10, 1); bx(3, 7, 0, 4, 10, 1);
  bx(-1, 11, -1, 1, 13, 1);
  st.set(x - 1, y + 12, z + 1 * dir, B.CYAN_CRYSTAL); st.set(x + 1, y + 12, z + 1 * dir, B.CYAN_CRYSTAL);
  st.set(x, y + 14, z, B.TALL_GRASS); st.set(x, y + 7, z + 2 * dir, B.CYAN_CRYSTAL);
}

export function iceArch(st, x, y, z, seed, rad = 11) {
  const r = mulberry(seed), ang = r() * Math.PI, n = R(rad * 7);
  for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI, w = 1.4 + Math.sin(a * 3 + seed) * 0.5 + Math.abs(Math.cos(a)) * 1.2;
    const p = Math.cos(a) * rad, h = Math.sin(a) * rad * 0.95 - 2;
    const cx = x + Math.cos(ang) * p, cz = z + Math.sin(ang) * p, c = Math.ceil(w);
    for (let q = -c; q <= c; q++) for (let s = -c; s <= c; s++) for (let t = -c; t <= c; t++) if (q * q + s * s + t * t <= w * w) {
      const X = R(cx + q), Y = R(y + h + s), Z = R(cz + t);
      st.set(X, Y, Z, hash3(X, Y, Z, seed) < 0.08 ? B.CYAN_CRYSTAL : B.ICE);
    }
    if (Math.sin(a) > 0.75) st.soft(R(cx), R(y + h + w + 1), R(cz), B.SNOW);
  }
}

/** Curved catenary suspension bridge. Returns the number of deck steps. */
export function skyBridge(st, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
  if (L < 3) return 0;
  const ux = dx / L, uz = dz / L, nx = -uz, nz = ux, sag = Math.min(14, L * 0.09 + 1), ch = Math.cosh(1.4) - 1;
  const swing = Math.min(5, L * 0.05), N = Math.ceil(L * 2);
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = (t * 2 - 1) * 1.4, drop = sag * (1 - (Math.cosh(u) - 1) / ch), side = Math.sin(t * Math.PI) * swing;
    const cx = ax + dx * t + nx * side, cz = az + dz * t + nz * side, y = R(ay + (by - ay) * t - drop), s = R(t * L);
    for (let w = -2; w <= 2; w += 0.5) {
      const X = R(cx + nx * w), Z = R(cz + nz * w), edge = Math.abs(w) >= 1.75;
      for (let h = 1; h < 4; h++) if (!edge) st.set(X, y + h, Z, 0);
      st.set(X, y, Z, edge ? B.RUIN : hash3(X, y, Z, 3) < 0.12 ? B.MOSSY_COBBLE : B.PLANKS);
      if (edge && i % 2 === 0) {
        const post = s % 8 === 0;
        st.soft(X, y + 1, Z, post ? B.PILLAR : B.MOSSY_COBBLE);
        if (post) { st.set(X, y + 1, Z, B.PILLAR); st.set(X, y + 2, Z, B.LANTERN); st.soft(X, y - 1, Z, B.RUIN); st.soft(X, y - 2, Z, B.VINE); }
      }
    }
  }
  for (const [px, py, pz] of [[ax, ay, az], [bx, by, bz]]) for (const w of [-3, 3]) { // anchor pylons
    const X = R(px + nx * w), Z = R(pz + nz * w);
    for (let h = -3; h <= 5; h++) st.set(X, R(py) + h, Z, h === 5 ? B.GOLD : h === 4 ? B.BRAZIER : B.PILLAR);
  }
  return N;
}

/** Straight suspended aqueduct along +/-x (axis 0) or +/-z (axis 1), spilling off its broken end. */
export function aqueduct(st, x, y, z, axis, dir, len, seed, fallTo = 4) {
  for (let s = 0; s <= len; s++) {
    const p = Math.abs((s % 10) - 5) / 5, thick = R((1 - Math.sqrt(1 - Math.min(1, p) ** 2)) * 5) + 1;
    for (let w = -2; w <= 2; w++) {
      const X = axis ? x + w : x + s * dir, Z = axis ? z + s * dir : z + w;
      if (s > len - 4 && hash3(X, 1, Z, seed) < 0.25 && Math.abs(w) === 2) continue;
      const pier = p > 0.79 ? 13 + ((hash3(s / 10 | 0, 0, 0, seed) * 8) | 0) - Math.abs(w) * 2 : thick;
      for (let k = 0; k < pier; k++) (k > 6 ? st.soft : st.set).call(st, X, y - k, Z, k === 0 ? B.RUIN : ruin(X, y - k, Z, seed));
      if (Math.abs(w) === 2) { st.set(X, y + 1, Z, B.MARBLE); if (s % 5 === 0) st.set(X, y + 2, Z, B.PILLAR); } else st.set(X, y + 1, Z, B.WATER);
      if (Math.abs(w) === 2 && hash3(X, 7, Z, seed) < 0.35) for (let k = 1; k < 5; k++) st.soft(axis ? X + Math.sign(w) : X, y + 1 - k, axis ? Z : Z + Math.sign(w), B.VINE);
    }
  }
  const e = len + 1;
  for (let w = -1; w <= 1; w++) {
    const X = axis ? x + w : x + e * dir, Z = axis ? z + e * dir : z + w;
    for (let Y = y + 1; Y >= fallTo; Y--) st.soft(X, Y, Z, B.WATERFALL);
  }
}

export function temple(st, x, y, z, seed) {
  const M = B.MARBLE;
  for (let a = -31; a <= 31; a++) for (let b = -31; b <= 31; b++) { // three-step dais
    const d = Math.hypot(a, b);
    if (d > 30.5) continue;
    const h = d < 13 ? 3 : d < 24 ? 2 : d < 27.5 ? 1 : 0, ring = Math.abs(d - 18.5) < 0.6 || Math.abs(d - 11) < 0.5 || Math.abs(d - 6) < 0.5;
    for (let k = -3; k <= h; k++) st.set(x + a, y + k, z + b, k < h ? M : ring ? B.GOLD : ((a + 64 >> 2) + (b + 64 >> 2)) & 1 ? M : B.TRAVERTINE);
    if (d > 28 && hash3(a, 0, b, seed) < 0.3) st.set(x + a, y, z + b, B.MOSSY_COBBLE);
  }
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a = (i + 0.5) / N * TAU, cx = R(x + Math.cos(a) * 22), cz = R(z + Math.sin(a) * 22), broken = i === 3 || i === 10 || i === 11, H = broken ? 6 + i % 4 : 17;
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) {
      for (let k = 2; k < H; k++) if (Math.abs(p) + Math.abs(q) < 2) st.set(cx + p, y + k, cz + q, B.PILLAR);
      st.set(cx + p, y + 3, cz + q, M);
      if (!broken) { st.set(cx + p, y + H, cz + q, B.GOLD); st.set(cx + p, y + H - 1, cz + q, Math.abs(p) + Math.abs(q) < 2 ? B.GOLD : 0); }
    }
    if (i % 2 === 0) { const lx = R(x + Math.cos(a) * 26), lz = R(z + Math.sin(a) * 26); for (let k = 1; k < 4; k++) st.set(lx, y + k, lz, B.PILLAR); st.set(lx, y + 4, lz, B.BRAZIER); }
  }
  for (let a = -26; a <= 26; a++) for (let b = -26; b <= 26; b++) { // entablature ring, partly collapsed
    const d = Math.hypot(a, b);
    if (d < 20.2 || d > 24) continue;
    const an = ((Math.atan2(b, a) / TAU + 1) % 1) * N;
    if ((an > 3 && an < 4.3) || (an > 9.8 && an < 12.3)) continue;
    st.set(x + a, y + 18, z + b, M); st.set(x + a, y + 19, z + b, d > 23 || d < 21 ? B.GOLD : B.TRAVERTINE);
    if (d > 21 && d < 23.2) st.set(x + a, y + 20, z + b, hash3(a, 1, b, seed) < 0.25 ? B.MOSSY_COBBLE : M);
    if (hash3(a, 3, b, seed) < 0.13) for (let k = 0; k < 2 + hash3(a, 4, b, seed) * 6; k++) st.soft(x + a, y + 17 - k, z + b, B.VINE);
  }
  for (let p = -2; p <= 2; p++) for (let q = -2; q <= 2; q++) for (let k = 4; k < 6; k++) if (Math.hypot(p, q) < 2.6 - (k - 4)) st.set(x + p, y + k, z + q, k === 4 ? B.GOLD : B.RUNE);
  st.set(x, y + 6, z, B.CYAN_CRYSTAL);
}
