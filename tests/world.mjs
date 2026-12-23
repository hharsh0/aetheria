// Generator checks that need no browser: order independence, safe spawns, reachable landmarks.
import { B, CVOL, SOLID } from '../src/shared/blocks.js';
import { WorldGen } from '../src/shared/gen.js';
import { FEATHERS, SAKURA, SANCTUM, bridgeVoxels, columnTop } from '../src/shared/sites.js';
import { reporter } from './lib.mjs';

const { T, finish } = reporter(), bl = new Uint8Array(CVOL), bi = new Uint8Array(256), SEEDS = 25;
const hash = () => { let h = 0; for (let i = 0; i < CVOL; i++) h = (Math.imul(h, 31) + bl[i]) | 0; return h; };

{ // the same chunk must come out identical whatever order the world is explored in
  let bad = 0, n = 0;
  for (let s = 1; s <= 4; s++) {
    const list = []; for (let x = -26; x < 26; x++) for (let z = -26; z < 26; z++) if (Math.hypot(x, z) > 16 || Math.hypot(x, z - 5) < 9) list.push([x, z]);
    const o = { journey: s % 2 === 0 }, a = new WorldGen(s * 991, o), c = new WorldGen(s * 991, o), m = new Map();
    for (const [x, z] of list) { a.genChunk(x, z, bl, bi); m.set(x + ',' + z, hash()); }
    for (const [x, z] of list.reverse()) { c.genChunk(x, z, bl, bi); n++; if (hash() !== m.get(x + ',' + z)) bad++; }
  }
  T('chunks do not depend on generation order', bad === 0, `${bad} of ${n}`);
}
const at = (g, x, y, z) => { const k = (x >> 4) + ',' + (z >> 4); if (at.k !== k || at.g !== g) { g.genChunk(x >> 4, z >> 4, bl, bi); at.k = k; at.g = g; } return bl[(y << 8) | ((z & 15) << 4) | (x & 15)]; };
const fails = { spawn: [], stones: [], portals: [] };
for (const journey of [false, true]) for (let s = 0; s < SEEDS; s++) {
  const g = new WorldGen(s * 7919 + 13, { journey }), y = g.surface(12, 110);
  if (!(y > 60 && SOLID[at(g, 12, y, 110)] && !SOLID[at(g, 12, y + 1, 110)] && !SOLID[at(g, 12, y + 2, 110)])) fails.spawn.push(s);
  if (new Set(g.waystones.map((w) => w.biome)).size !== 7) fails.stones.push(s);
  for (const w of g.waystones) {
    const x = Math.floor(w.x), z = Math.floor(w.z); let stand = 0;
    if (at(g, x, w.y, z) !== B.WAYSTONE) fails.stones.push(s + ':core' + w.biome);
    for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) if (!SOLID[at(g, x + a, w.y - 2, z + b)] && !SOLID[at(g, x + a, w.y - 1, z + b)] && SOLID[at(g, x + a, w.y - 3, z + b)]) stand++;
    if (!stand) fails.stones.push(s + ':reach' + w.biome);
  }
  for (const p of g.portals) { const x = p.x + (p.axis ? 3 : 0), z = p.z + (p.axis ? 0 : 3); if (at(g, p.x, p.y + 3, p.z) !== B.PORTAL || (SOLID[at(g, x, p.y, z)] && SOLID[at(g, x, p.y + 1, z)])) fails.portals.push(s + ':' + p.island.biome); }
}
// Journey sites: every piece present, reachable and unobstructed
const j = { chimes: [], pillar: [], geyser: [], hoops: [], rings: [], stairs: [], feathers: [], bridge: [] }, fl = new Uint8Array(CVOL), fb = new Uint8Array(256);
for (let s = 0; s < SEEDS; s++) {
  const g = new WorldGen(s * 7919 + 13, { journey: true }), is = (c, id) => at(g, ...c) === id, open = (x, y, z) => !SOLID[at(g, x, y, z)], P = SAKURA.pillar;
  for (const c of SAKURA.chimes) if (!is(c, B.CHIME) || !open(c[0], 65, c[2] + 2) || !open(c[0], 66, c[2] + 2) || open(c[0], 64, c[2] + 2)) j.chimes.push(s); if (!is(SAKURA.harp, B.RUNE)) j.chimes.push(s + ':harp');
  if (!is([P.x, P.chime, P.z], B.CHIME)) j.pillar.push(s); for (let y = P.base + 1; y < P.chime + 3; y++) if (!open(P.x + 1, y, P.z)) j.pillar.push(s + ':y' + y);
  if (!is(SAKURA.geyser, B.GEYSER)) j.geyser.push(s); for (let y = 1; y < 15; y++) if (!open(SAKURA.geyser[0], SAKURA.geyser[1] + y, SAKURA.geyser[2])) j.geyser.push(s + ':y' + y);
  SAKURA.hoops.forEach((h, k) => { for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if (a * a + b * b < 10 && !open(Math.floor(h[0]), Math.floor(h[1]) + a, Math.floor(h[2]) + b)) { j.hoops.push(s + ':' + k); return; } });
  for (const c of SANCTUM.pedestals) if (!is(c, B.RUNE) || !open(c[0], c[1] - 1, c[2] + 2) || !open(c[0], c[1], c[2] + 2)) j.rings.push(s);
  { let y = 74; for (let z = 104; z > 86; z--) { let t = y + 2; while (t > 50 && open(12, t, z)) t--; if (t > y + 1 || t < y - 1 || !open(12, t + 1, z) || !open(12, t + 2, z)) { j.stairs.push(s + ':z' + z); break; } y = t; } }
  FEATHERS.forEach(([x, z], i) => { const y = columnTop(g, x, z, fl, fb); if (y < 40 || !open(x, y + 1, z)) j.feathers.push(s + ':' + i); });
  if (bridgeVoxels().some(([x, y, z, id]) => z > 46 && z < 62 && id === B.PLANKS && at(g, x, y, z) === B.PLANKS)) j.bridge.push(s);
}
for (const k in j) T(`journey ${k} valid on ${SEEDS} seeds`, !j[k].length, [...new Set(j[k])].slice(0, 12).join(' '));
for (const k in fails) T(`${k} valid on ${SEEDS} seeds`, !fails[k].length, fails[k].join(' '));
finish();
