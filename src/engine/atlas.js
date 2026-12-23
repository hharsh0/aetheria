// Procedural 32x32 pixel-art PBR array textures: albedo (sRGB + alpha) and material (normal.xy, gloss, emissive).
import * as THREE from 'three';
import { BLOCKS, K_PLANT, LAYER_NAMES, TEX } from '../shared/blocks.js';
import { hash3 } from '../shared/noise.js';

export const TS = 32;
const h2 = (x, y, s) => hash3(x & 31, y & 31, s, 77);
const lerp = (a, b, t) => a + (b - a) * t;
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function vn(x, y, f, s) { // tileable value noise, f cells per tile
  const u = x * f / TS, v = y * f / TS, i = Math.floor(u), j = Math.floor(v);
  let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
  const g = (p, q) => hash3(((p % f) + f) % f, ((q % f) + f) % f, s, 31);
  return lerp(lerp(g(i, j), g(i + 1, j), a), lerp(g(i, j + 1), g(i + 1, j + 1), a), b);
}
const fb = (x, y, f, s) => vn(x, y, f, s) * 0.55 + vn(x, y, f * 2, s + 1) * 0.3 + vn(x, y, f * 4, s + 2) * 0.15;
const V = { d1: 0, d2: 0, id: 0 };
function vor(x, y, n, s) { // tileable voronoi
  const c = TS / n, gx = Math.floor(x / c), gy = Math.floor(y / c); V.d1 = V.d2 = 99;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const a = gx + i, b = gy + j, wa = ((a % n) + n) % n, wb = ((b % n) + n) % n;
    const d = Math.hypot((a + 0.15 + 0.7 * hash3(wa, wb, s, 1)) * c - x, (b + 0.15 + 0.7 * hash3(wa, wb, s, 2)) * c - y);
    if (d < V.d1) { V.d2 = V.d1; V.d1 = d; V.id = hash3(wa, wb, s, 3); } else if (d < V.d2) V.d2 = d;
  }
  return V;
}

// pixel output registers
let C = 0, A = 1, H = 0.5, S = 0.1, G = 0;
const hex = (s) => s.split(' ').map((c) => parseInt(c, 16));
const PAL = {
  grass: hex('315c30 3f7236 53883d 6a9e47 86b457 a9cc72'), sakura: hex('4d7540 648c48 7da153 98b562 b5c97b f2b6cf'), gold: hex('8a6f28 a58731 c09e3c d8b94e ecd26a f7e695'),
  soil: hex('4a3026 5b3b2c 6c4835 7d563f 91684c a87d5c'), stone: hex('5d6474 6c7484 7c8595 8d96a5 9fa8b5 b4bcc6'), sun: hex('b07a42 c48d4d d6a05c e4b26d efc483 f8d9a2'),
  trav: hex('c9b594 d8c6a6 e4d5b8 eee2c9 f5ecd8 fcf6e8'), slate: hex('262a3b 30354a 3b4158 485068 59627c 6f7a94'), basalt: hex('1e1d24 28272f 33323b 3f3e48 4d4c57 605f6b'),
  snow: hex('c4d8ec d3e3f3 e0ecf8 ebf4fc f5fafe ffffff'), ice: hex('5fbfe0 78cfe9 92ddf0 aee8f6 caf2fb e8fcff'), sand: hex('cdb47c d9c28a e4d09a edddac f4e8c0 faf2d6'),
  marble: hex('b9b4b0 cdc8c3 dcd8d3 e8e5e0 f1efeb fbfaf8'), ruin: hex('6f6c5c 827e6b 95907b a8a28b bab49d cdc8b2'), moss: hex('35522c 456a34 56823c 6b9a47 84b257 a3c96c'),
  slog: hex('38222c 4a2d38 5c3a45 704a54 866066 a17c7e'), olog: hex('3a2718 4d3520 62452b 785737 8f6b46 a98459'), plog: hex('2c2422 3b302c 4b3e38 5c4d45 705f55 897669'),
  sleaf: hex('c0587f d9719a ea8fb2 f6a9c6 fcc4d9 ffe3ee'), oleaf: hex('1f4d28 2c6630 3d8039 519a43 6bb350 8dcb66'), pleaf: hex('1f4a4a 2c6060 3b7774 50908a 72aca4 a6d2cb'),
  wood: hex('6d4a2c 805a37 946b43 a87d51 bb9062 cfa677'), red: hex('6b2420 822f27 9a3b2f b14a39 c65e49 d97a62'), gilt: hex('8a5a17 ae7a22 cf9b30 e6b945 f6d568 fff0a8'), obs: hex('0e0a18 171126 221a37 30264d 463a6b 6a5a98'),
};
const pick = (p, t) => PAL[p][Math.min(5, Math.max(0, (t * 6) | 0))];
function mixc(a, b, t) { const f = (s) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, t)) << s; return f(16) | f(8) | f(0); }

const turf = (p, s) => (x, y) => { const n = fb(x, y, 5, s) * 0.62 + h2(x, y, s) * 0.42; C = pick(p, n); H = n; if (p === 'sakura' && h2(x, y, s + 9) > 0.965) { C = 0xf7b4cf; H = 0.8; } };
const side = (p, s) => (x, y) => { // turf spilling over soil
  const d = 5 + vn(x, 0, 8, s) * 7 + (h2(x, 0, s) > 0.72 ? 4 : 0);
  if (y < d) { const n = 0.75 - y / d * 0.5 + h2(x, y, s) * 0.35; C = pick(p, n); H = 0.95 - y * 0.02; }
  else { soil(x, y); if (y < d + 2) { C = mixc(C, 0x1c120e, 0.5); H = 0.1; } }
};
function soil(x, y) { const n = fb(x, y, 6, 21) * 0.7 + h2(x, y, 22) * 0.3; C = pick('soil', n); H = n * 0.6; vor(x, y, 5, 23); if (V.d1 < 1.7 && V.id > 0.62) { C = mixc(0x9a8f84, 0x6d635c, V.d1 / 2); H = 0.8; } if (h2(x >> 1, y, 24) > 0.985) C = 0xc3a27c; }
const rock = (p, s, n = 4, gloss = 0.16) => (x, y) => { // fractured boulders
  vor(x, y, n, s); const e = V.d2 - V.d1, t = V.id * 0.45 + fb(x, y, 6, s + 4) * 0.5 + h2(x, y, s + 5) * 0.14 - V.d1 * 0.012;
  C = pick(p, t + 0.06); H = 0.4 + t * 0.5; S = gloss; if (e < 0.95) { C = mixc(C, mixc(PAL[p][0], 0x101018, 0.3), V.id > 0.35 ? 0.72 : 0.3); H = 0.1; }
};
const strata = (p, s) => (x, y) => { const w = y + vn(x, y, 3, s) * 5, b = Math.floor(w / 4.6), n = hash3(b % 7, 0, s, 5) * 0.55 + fb(x, y, 6, s) * 0.42 + h2(x, y, s) * 0.12; C = pick(p, n); H = n; if (w % 4.6 < 0.9) { C = mixc(C, PAL[p][0], 0.6); H = 0.15; } };
const bark = (p, s) => (x, y) => { const w = x + vn(x, y, 3, s) * 5, r = Math.abs(((w % 5) + 5) % 5 - 2.5) / 2.5, n = (1 - r) * 0.7 + h2(x, y >> 1, s) * 0.35; C = pick(p, n); H = 1 - r; if (h2(x >> 2, y >> 2, s + 4) > 0.96) { C = PAL[p][0]; H = 0; } };
const rings = (p, s) => (x, y) => { const d = Math.hypot(x - 15.5 + vn(x, y, 3, s) * 3, y - 15.5 + vn(x, y, 3, s + 1) * 3); if (d > 14.6) { bark(p, s)(x, y); return; } const r = (d % 3.2) / 3.2; C = mixc(0xd2a679, PAL[p][3], r * 0.75); H = 1 - r * 0.6; };
const leaves = (p, s) => (x, y) => { vor(x, y, 9, s); const t = V.id * 0.42 + (1 - V.d1 / 3) * 0.2 + fb(x, y, 4, s + 3) * 0.42 - 0.06; C = pick(p, t); H = 0.4 + V.id * 0.5; if (V.d2 - V.d1 < 0.4 && V.id < 0.6) { C = mixc(C, PAL[p][0], 0.6); H = 0; } };
const crystal = (a, b, c, s) => (x, y) => { // faceted glow with hot veins
  vor(x + y * 0.3, y, 4, s); const e = V.d2 - V.d1, f = V.id * 0.7 + (1 - V.d1 / 7) * 0.45; C = f < 0.5 ? mixc(a, b, f * 2) : mixc(b, c, sat(f * 2 - 1)); H = V.id; S = 0.95; G = 0.32 + f * 0.36; if (e < 0.8) { C = c; G = 1; H = 0.9; } if (h2(x, y, s) > 0.985) { C = 0xffffff; G = 1; }
};
const GLYPH = ['01110100011000101110', '11111000100010011111', '10001010100010000100', '01110100001000001110', '00100011101010100100'];
const glyph = (x, y, k) => (x >= 0 && x < 5 && y >= 0 && y < 4 && GLYPH[k % 5][y * 5 + x] === '1');
function bricks(x, y) { const row = y >> 3, bx = (x + (row & 1) * 8) & 31, i = bx >> 4, u = bx & 15, v = y & 7; const edge = u === 0 || v === 0; const n = hash3(i, row, 41, 1) * 0.4 + fb(x, y, 6, 42) * 0.45 + h2(x, y, 43) * 0.15; C = pick('ruin', n); H = 0.6 + n * 0.3; if (u === 1 || v === 1) C = mixc(C, 0xffffff, 0.14); if (u === 15 || v === 7) C = mixc(C, 0, 0.18); if (edge) { C = 0x4b4a40; H = 0; } else if (hash3(i, row, 44, 1) > 0.6 && glyph((u >> 1) - 1, (v >> 1), i + row)) { C = mixc(C, 0x3a382e, 0.55); H = 0.25; } if (fb(x, y, 4, 45) > 0.61) { C = pick('moss', fb(x, y, 8, 46) + h2(x, y, 47) * 0.2); H = 0.9; } }
function frame(x, y, w) { return x < w || y < w || x >= TS - w || y >= TS - w; }

const blade = (p, s, n, hmin, hmax, tip) => (x, y) => { // clump of tapering blades
  A = 0; const Y = 31 - y;
  for (let k = 0; k < n; k++) { const bx = 3 + 26 * hash3(k, s, 1, 1), ht = hmin + (hmax - hmin) * hash3(k, s, 2, 1), ln = (hash3(k, s, 3, 1) - 0.5) * 12, t = Y / ht; if (t > 1) continue; const cx = bx + ln * t * t, w = 1.5 * (1 - t * 0.7); if (Math.abs(x - cx) < w) { A = 1; C = pick(p, 0.12 + t * 0.75 + hash3(k, s, 4, 1) * 0.2); if (tip && t > 0.72) { C = tip; } } }
};
const bloom = (cols, s) => (x, y) => { blade('grass', s, 9, 8, 17)(x, y); for (let k = 0; k < 5; k++) { const cx = 5 + 22 * hash3(k, s, 6, 1), cy = 5 + 13 * hash3(k, s, 7, 1), d = Math.hypot(x - cx, y - cy); if (Math.abs(x - cx) < 0.7 && y > cy) { A = 1; C = 0x4f8c3a; } if (d < 3.3 && (Math.abs(x - cx) < 1.4 || Math.abs(y - cy) < 1.4 || d < 2.2)) { A = 1; C = d < 1.2 ? 0xffe98a : cols[k % cols.length]; } } };
const vine = (p, s, glow) => (x, y) => { A = 0; for (let k = 0; k < 4; k++) { const cx = 5 + k * 7 + Math.sin(y * Math.PI / 16 + k * 2) * 2; if (Math.abs(x - cx) < 0.8) { A = 1; C = PAL[p][1]; } const v = (y + k * 5) % 8, sd = ((y + k * 5) >> 3) & 1 ? 1 : -1; if (Math.hypot(x - cx - sd * 2.2, (v - 3) * 1.1) < 2.2) { A = 1; C = pick(p, 0.3 + v / 9 + h2(x, y, s) * 0.2); if (glow && v > 2 && v < 5) { C = 0x4fe3b6; G = 0.8; } } } };
const fluff = (p, s, n, r) => (x, y) => { // leafy cluster card for bushy canopies
  A = 0; for (let k = 0; k < n; k++) { const a = hash3(k, s, 1, 2) * 6.283, d = Math.sqrt(hash3(k, s, 2, 2)) * 12.6, cx = 15.5 + Math.cos(a) * d, cy = 15.5 + Math.sin(a) * d, q = a * 3.1, u = (x - cx) * Math.cos(q) + (y - cy) * Math.sin(q), v = -(x - cx) * Math.sin(q) + (y - cy) * Math.cos(q); if ((u * u) / (r * r) + (v * v) / (r * r * 0.4) < 1) { A = 1; C = pick(p, 0.18 + hash3(k, s, 3, 2) * 0.62 + (15 - cy) * 0.014 + (u > 0 ? 0.08 : 0)); } }
};

const PAINT = {
  grass_top: turf('grass', 1), grass_side: side('grass', 3), sakura_top: turf('sakura', 5), sakura_side: side('sakura', 7), golden_top: turf('gold', 9), golden_side: side('gold', 11), soil,
  skystone: rock('stone', 13), sunstone: rock('sun', 15, 3), sunstone_side: strata('sun', 17), travertine: strata('trav', 19), slate: rock('slate', 25, 4, 0.4),
  basalt: (x, y) => { const c = Math.abs((x % 8) - 3.5) / 4, n = (1 - c) * 0.55 + h2(x >> 1, y >> 2, 27) * 0.2 + fb(x, y, 4, 28) * 0.3; C = pick('basalt', n); H = 1 - c; S = 0.3; if (x % 8 === 7) { C = 0x121117; H = 0; } if ((y + ((x >> 3) * 11)) % 32 === 0) { C = 0x17161c; H = 0.1; } },
  basalt_top: (x, y) => { vor(x, y, 3, 29); const e = V.d2 - V.d1; C = pick('basalt', 0.3 + V.id * 0.35 + h2(x, y, 30) * 0.2); H = 0.8; S = 0.3; if (e < 1.3) { C = 0x141319; H = 0; } },
  snow: (x, y) => { const n = 0.35 + fb(x, y, 3, 31) * 0.5 + h2(x, y, 32) * 0.16; C = pick('snow', n); H = n; S = h2(x, y, 33) > 0.9 ? 0.9 : 0.3; },
  snow_side: (x, y) => { const d = 9 + vn(x, 0, 6, 34) * 8; if (y < d) { C = pick('snow', 0.95 - y / d * 0.5); H = 0.95; S = 0.3; } else { rock('stone', 13)(x, y); if (y < d + 2) C = mixc(C, 0x20242e, 0.5); } },
  ice: (x, y) => { vor(x, y, 3, 35); const e = V.d2 - V.d1; C = pick('ice', 0.2 + V.id * 0.3 + fb(x, y, 4, 36) * 0.4); H = 0.6; S = 0.95; A = 0.72; G = 0.05; if (e < 0.7) { C = 0xf2feff; A = 0.9; } if (((x + y * 2) % 29) < 1) { C = 0xdcf7ff; A = 0.85; } },
  sand: (x, y) => { const w = Math.sin((y + vn(x, y, 3, 37) * 9) * Math.PI / 4) * 0.5 + 0.5, n = w * 0.45 + h2(x, y, 38) * 0.35 + 0.15; C = pick('sand', n); H = w; },
  marble: (x, y) => { const v = Math.abs(Math.sin((x + y) * Math.PI / 16 + fb(x, y, 3, 39) * 9)), n = 0.55 + v * 0.35 + h2(x, y, 40) * 0.08; C = pick('marble', n); H = 0.7; S = 0.6; if (v < 0.09) C = 0xb3a79a; if (x === 0 || y === 0) { C = 0x9d968e; H = 0.1; } else if (x === 1 || y === 1) C = 0xffffff; },
  pillar: (x, y) => { const q = x % 8, t = Math.sin((q + 0.5) / 8 * Math.PI); C = pick('marble', 0.12 + t * 0.8 + h2(x, y, 48) * 0.08); H = t; S = 0.5; if (q === 0) C = 0x8c857e; if (fb(x, y, 4, 49) > 0.7) C = mixc(C, 0x7f8c5e, 0.5); },
  ruin: bricks,
  mossy_cobble: (x, y) => { rock('stone', 50, 5)(x, y); if (fb(x, y, 4, 51) + (H < 0.1 ? 0.12 : 0) > 0.5) { C = pick('moss', fb(x, y, 8, 52) * 0.7 + h2(x, y, 53) * 0.35); H = 0.85; S = 0.05; } },
  glass: (x, y) => { C = 0xa6cdf2; A = 0.24; S = 1; H = 0.5; if (frame(x, y, 2)) { C = 0xe9f4ff; A = 0.85; H = 1; } else if ((x + y) % 32 > 19 && (x + y) % 32 < 23) { C = 0xffffff; A = 0.5; } },
  sakura_log: bark('slog', 54), sakura_ring: rings('slog', 54), sakura_leaves: leaves('sleaf', 55), oak_log: bark('olog', 56), oak_ring: rings('olog', 56), oak_leaves: leaves('oleaf', 57), pine_log: bark('plog', 58), pine_ring: rings('plog', 58), pine_leaves: leaves('pleaf', 59),
  cap_cyan: (x, y) => { vor(x, y, 4, 60); const t = V.d1 / 6; C = mixc(0x1f8fb0, 0x35d6dc, 1 - t); H = 1 - t; S = 0.5; G = 0.28; if (V.d1 < 2.2) { C = 0x6feee8; G = 0.8; } },
  cap_magenta: (x, y) => { vor(x, y, 4, 61); const t = V.d1 / 6; C = mixc(0x86208c, 0xe24cc0, 1 - t); H = 1 - t; S = 0.5; G = 0.28; if (V.d1 < 2.2) { C = 0xff8fe2; G = 0.8; } },
  stem: (x, y) => { const n = vn(x, 0, 16, 62) * 0.6 + h2(x, y, 63) * 0.2 + 0.2; C = pick('trav', n); H = n; },
  water: (x, y) => { C = pick('ice', 0.2 + fb(x, y, 4, 64) * 0.5); A = 0.75; S = 1; },
  magma: (x, y) => { vor(x, y, 4, 65); const e = V.d2 - V.d1; G = 1; C = mixc(0xfff0a0, 0xff7a1a, sat(e / 2.4)); H = 0.3; if (e > 2.6) { C = mixc(0xd8390c, 0x5a1408, sat((e - 2.6) / 3)); G = sat(0.75 - (e - 2.6) * 0.16); H = 0.9; } },
  magma_rock: (x, y) => { vor(x, y, 4, 66); const e = V.d2 - V.d1; C = pick('basalt', 0.2 + V.id * 0.4 + h2(x, y, 67) * 0.2); H = 0.8; if (e < 1.25) { C = mixc(0xffc04a, 0xff4a10, e); G = 1; H = 0; } else if (e < 2.2) { C = mixc(C, 0x8a2a10, 0.6); G = 0.18; } },
  lantern: (x, y) => { const rib = y % 5 === 0; C = mixc(0xfff0b8, 0xff9a3a, sat(Math.abs(x - 15.5) / 13)); G = 0.9; H = rib ? 0.2 : 0.8; if (rib) { C = 0xc9692a; G = 0.55; } if (y < 6 || y > 26 || x < 7 && x > 5) { C = 0x5a2a1a; G = 0; } },
  brazier: (x, y) => { const d = Math.hypot(x - 15.5, y - 15.5); if (d < 9.5) { const f = fb(x, y, 5, 68); C = mixc(0xfff2b0, 0xff6a10, sat(d / 9 + f - 0.5)); G = 1; H = 0.2; } else { strata('sun', 69)(x, y); if (frame(x, y, 2) || d < 11.5) { C = pick('gilt', 0.4 + h2(x, y, 70) * 0.4); S = 0.8; H = 1; } } },
  cyan_crystal: crystal(0x0a5f92, 0x1fb6da, 0x86f4ff, 71), amethyst: crystal(0x431a8c, 0x8d3fe6, 0xcf98ff, 72),
  rune: (x, y) => { rock('slate', 73, 3, 0.4)(x, y); const u = ((x - 6) / 4) | 0, v = ((y - 8) / 4) | 0, on = x >= 6 && y >= 8 && glyph(u, v, 4); const ring = Math.abs(Math.hypot(x - 15.5, y - 15.5) - 13) < 1; if (on || ring) { C = 0xffd873; G = on ? 1 : 0.5; H = 0.1; S = 0.9; } else if (frame(x, y, 1)) { C = 0xb98a35; S = 0.8; H = 1; } },
  spore: (x, y) => { vor(x, y, 5, 74); const t = 1 - V.d1 / 5; C = mixc(0x4c9a34, 0xe8ffa8, t); G = 0.35 + t * 0.6; H = t; },
  geyser_top: (x, y) => { const dx = x - 15.5, dy = y - 15.5, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx) + d * 0.32, k = Math.sin(a * 4) > 0.1; C = 0xcfe6e2; S = 0.6; H = 0.7; if (d < 13.5) { C = k ? 0x7ff0e6 : 0x2c7f8a; G = k ? 0.9 : 0.15; H = k ? 0.3 : 0.6; } if (d < 3.5) { C = 0xeafffc; G = 1; } },
  geyser_side: (x, y) => { rock('trav', 75, 3, 0.4)(x, y); if (y > 12 && y < 19) { const k = ((x + (y - 12)) >> 2) & 1; C = k ? 0x66e0d8 : 0x2a6f7c; G = k ? 0.8 : 0.1; H = 0.3; } if (y < 2 || y > 29) { C = pick('gilt', 0.55 + h2(x, y, 7) * 0.3); S = 0.9; } },
  bounce: (x, y) => { const d = Math.max(Math.abs(x - 15.5), Math.abs(y - 15.5)), k = (d | 0) % 5 < 2; C = k ? 0xe6b8ff : 0x5b3a92; G = k ? 0.95 : 0.12; H = k ? 0.8 : 0.4; S = 0.8; if (frame(x, y, 1)) C = 0xf6d568; },
  chime: (x, y) => { const d = Math.hypot(x - 15.5, y - 15.5), k = Math.abs(Math.sin(d * 0.85)) > 0.8; rock('slate', 76, 3, 0.6)(x, y); C = mixc(C, 0x5a86b8, 0.45); S = 0.8; if (k && d < 14) { C = 0xbfe4ff; G = 0.8; H = 0.2; } },
  keystone: (x, y) => { rock('obs', 77, 3, 0.9)(x, y); const dx = Math.abs(x - 15.5), dy = Math.abs(y - 15.5), d = dx + dy; if (d < 11 && d > 8) { C = 0xc79cff; G = 1; } if (d < 4) { C = 0xf4e8ff; G = 1; } if (frame(x, y, 2)) { C = pick('gilt', 0.5 + h2(x, y, 78) * 0.4); S = 0.9; H = 1; } },
  portal: (x, y) => { const n = fb(x, y, 4, 79); C = mixc(0x5a2ae0, 0xe6b0ff, n); A = 0.72; G = 0.6 + n * 0.5; },
  charge_side: (x, y) => { const q = x % 8; C = pick('red', 0.35 + Math.sin(q / 8 * 3.14) * 0.5); H = Math.sin(q / 8 * 3.14); if (y > 10 && y < 21) { C = 0x2b2035; H = 0.9; if (glyph(((x - 6) / 4) | 0, ((y - 11) / 2.5) | 0, 1) && x >= 6) { C = 0xffb45a; G = 1; } } },
  charge_top: (x, y) => { const d = Math.hypot(x - 15.5, y - 15.5); C = pick('red', 0.3 + h2(x >> 2, y >> 2, 80) * 0.4); if (d < 7) { C = 0x2b2035; } if (d < 3.5) { C = 0xffd27a; G = 1; } },
  waystone: (x, y) => { const dx = Math.abs(x - 15.5), dy = Math.abs(y - 15.5), d = Math.hypot(dx, dy); rock('marble', 81, 3, 0.8)(x, y); if (Math.abs(d - 11) < 1.2 || (d < 9 && (dx < 1.2 || dy < 1.2 || Math.abs(dx - dy) < 1))) { C = 0xffe08a; G = 1; } },
  gold: (x, y) => { const n = 0.35 + fb(x, y, 4, 82) * 0.4 + h2(x, y, 83) * 0.12; C = pick('gilt', n); S = 1; H = 0.6; G = 0.04; if (frame(x, y, 1)) { C = 0xfff0a8; H = 1; } else if (frame(x, y, 2)) { C = 0x8a5a17; H = 0.2; } if (Math.abs(x - 15.5) + Math.abs(y - 15.5) < 6) { C = pick('gilt', n + 0.25); H = 0.9; } },
  obsidian: rock('obs', 84, 3, 1),
  planks: (x, y) => { const r = y >> 3, n = hash3(r, 0, 85, 1) * 0.35 + vn(x, y * 4, 8, 86) * 0.3 + h2(x >> 2, y, 87) * 0.3; C = pick('wood', n); H = 0.7; if ((y & 7) === 0) { C = 0x3f2a18; H = 0; } if (((x + r * 13) & 31) < 1) { C = 0x4a3220; H = 0.1; } if ((y & 7) === 4 && ((x + r * 13) & 31) === 3) C = 0x2d2d33; },
  roof: (x, y) => { const n = 0.4 + fb(x, y, 4, 88) * 0.35 + h2(x, y, 89) * 0.12; C = pick('red', n); S = 0.7; H = 0.6; if (y % 16 === 0) { C = 0x6a1a15; H = 0.1; } },
  p_grass: blade('grass', 90, 20, 12, 30), p_reeds: blade('gold', 91, 12, 18, 31, 0xfff0a8), p_fern: blade('oleaf', 92, 22, 10, 24), p_frost: blade('snow', 93, 14, 8, 22),
  p_flowers: bloom([0xff8fb8, 0xffc94d, 0xffffff, 0xff6f5e], 94), p_flowers2: bloom([0x8fa8ff, 0xb58cff, 0x7fd0ff], 95),
  p_vine: vine('oleaf', 96, 0), p_glowvine: vine('pleaf', 97, 1),
  p_shroom: (x, y) => { A = 0; for (const [cx, cy, r] of [[9, 14, 6], [22, 19, 5], [16, 24, 3.6]]) { if (Math.abs(x - cx) < 1.3 && y > cy) { A = 1; C = 0xe8dcc8; } const d = Math.hypot(x - cx, (y - cy) * 1.5); if (y <= cy && d < r) { A = 1; C = d > r - 1.6 ? 0x2bb8c4 : 0x8ffff0; G = d > r - 1.6 ? 0.6 : 1; } } },
  p_blossom: (x, y) => { A = 0; if (Math.abs(x - 15.5) < 1.2 && y > 16) { A = 1; C = 0x4b8c3e; } const dx = x - 15.5, dy = y - 13, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx), r = 7 + 4.5 * Math.abs(Math.cos(a * 2.5)); if (d < r) { A = 1; C = mixc(0xffe6fb, 0xe352c8, sat(d / 9)); G = 0.45; if (d < 3) { C = 0xfff2a0; G = 1; } } },
  p_fluff_sakura: fluff('sleaf', 98, 96, 2.3), p_fluff_oak: fluff('oleaf', 99, 92, 2.4), p_fluff_pine: fluff('pleaf', 100, 84, 2.6),
};

export function buildTextures() {
  const n = LAYER_NAMES.length, alb = new Uint8Array(TS * TS * 4 * n), mat = new Uint8Array(TS * TS * 4 * n), hgt = new Float32Array(TS * TS);
  LAYER_NAMES.forEach((name, l) => {
    const o = l * TS * TS * 4, fn = PAINT[name];
    let ar = 0, ag = 0, ab = 0, an = 0;
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      C = 0xff00ff; A = 1; H = 0.5; S = 0.08; G = 0; fn(x, y);
      const p = o + (y * TS + x) * 4;
      alb[p] = C >> 16; alb[p + 1] = (C >> 8) & 255; alb[p + 2] = C & 255; alb[p + 3] = A * 255;
      mat[p + 2] = sat(S) * 255; mat[p + 3] = sat(G) * 255; hgt[y * TS + x] = H;
      if (A > 0) { ar += alb[p]; ag += alb[p + 1]; ab += alb[p + 2]; an++; }
    }
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      const p = o + (y * TS + x) * 4, k = (a, b) => hgt[((b + TS) % TS) * TS + ((a + TS) % TS)];
      mat[p] = sat(0.5 + (k(x - 1, y) - k(x + 1, y)) * 0.42) * 255; mat[p + 1] = sat(0.5 + (k(x, y + 1) - k(x, y - 1)) * 0.42) * 255;
      if (alb[p + 3] === 0 && an) { alb[p] = ar / an; alb[p + 1] = ag / an; alb[p + 2] = ab / an; } // no dark fringes in mips
    }
  });
  const mk = (d, srgb) => {
    const t = new THREE.DataArrayTexture(d, TS, TS, n);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  };
  return { albedo: mk(alb, true), material: mk(mat, false), raw: alb };
}

/** 256^2 tileable noise: R fbm, G detail, BA wave normal. */
export function buildNoise() {
  const N = 256, d = new Uint8Array(N * N * 4), r = new Float32Array(N * N), g = new Float32Array(N * N);
  const val = (x, y, f, s) => { const u = x * f / N, v = y * f / N, i = Math.floor(u), j = Math.floor(v); let a = u - i, b = v - j; a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10); const h = (p, q) => hash3(p % f, q % f, s, 5); return lerp(lerp(h(i, j), h(i + 1, j), a), lerp(h(i, j + 1), h(i + 1, j + 1), a), b); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let a = 0, b = 0, w = 0.5;
    for (let o = 0; o < 6; o++) { a += w * val(x, y, 4 << o, o); w *= 0.52; }
    b = val(x, y, 16, 20) * 0.5 + val(x, y, 32, 21) * 0.3 + val(x, y, 64, 22) * 0.2;
    r[y * N + x] = a; g[y * N + x] = b;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const p = (y * N + x) * 4, k = (a, b) => g[((b + N) % N) * N + ((a + N) % N)];
    d[p] = sat((r[y * N + x] - 0.18) / 0.64) * 255; d[p + 1] = g[y * N + x] * 255;
    d[p + 2] = sat(0.5 + (k(x - 1, y) - k(x + 1, y)) * 3.2) * 255; d[p + 3] = sat(0.5 + (k(x, y - 1) - k(x, y + 1)) * 3.2) * 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Isometric block icons for the hotbar and palette. */
export function makeIcon(id, raw, size = 56) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), b = BLOCKS[id];
  g.imageSmoothingEnabled = false;
  const tile = (layer, shade) => {
    const t = document.createElement('canvas'); t.width = t.height = TS;
    const q = t.getContext('2d'), im = q.createImageData(TS, TS), o = layer * TS * TS * 4;
    for (let i = 0; i < TS * TS * 4; i += 4) { im.data[i] = raw[o + i] * shade; im.data[i + 1] = raw[o + i + 1] * shade; im.data[i + 2] = raw[o + i + 2] * shade; im.data[i + 3] = Math.max(raw[o + i + 3], b.kind === 2 && raw[o + i + 3] ? 190 : 0); }
    q.putImageData(im, 0, 0);
    return t;
  };
  if (b.kind === K_PLANT) { g.drawImage(tile(TEX[id * 3], 1), size * 0.1, size * 0.08, size * 0.8, size * 0.84); return c; }
  const s = size / TS * (b.box ? 0.36 : 0.46), cx = size / 2, cy = size * 0.05 + (b.box ? size * 0.12 : 0), k = 0.5;
  g.setTransform(s, s * k, -s, s * k, cx, cy); g.drawImage(tile(TEX[id * 3], 1.06), 0, 0);
  const w = TS * s, h = TS * s * k, tall = s * 1.12;
  g.setTransform(s, s * k, 0, tall, cx - w, cy + h); g.drawImage(tile(TEX[id * 3 + 1], 0.82), 0, 0);
  g.setTransform(s, -s * k, 0, tall, cx, cy + 2 * h); g.drawImage(tile(TEX[id * 3 + 1], 0.6), 0, 0);
  return c;
}
