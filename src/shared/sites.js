// Story sites. Positions and stamps are shared by the workers (which build them) and the main thread
// (which runs the puzzles). Only Journey worlds include them, so Creative terrain never changes.
import { B, CH, KIND, K_PLANT, SOLID } from './blocks.js';
import * as Bd from './builders.js';

/** Sakura Highlands: the wind is silent. */
export const SAKURA = {
  stairs: { x: 12, z: 98, top: 74, steps: 10, half: 3 },
  harp: [8, 65, 83],
  chimes: [[3, 66, 79], [8, 66, 77], [13, 66, 79]],
  tree: { x: 19, y: 65, z: 75, seed: 5151, s: 0.52 },
  pillar: { x: -6, z: 126, base: 66, chime: 78 },
  meadow: [[-9, 151], [0, 153], [9, 153], [18, 151], [26, 147]], meadowY: 63,
  geyser: [-9, 63, 151],
  hoops: [[0.5, 76.6, 153], [7, 75.6, 154], [13.5, 74.6, 153.3], [19.5, 73.5, 151.6], [25.5, 72.4, 149], [31, 71.3, 146]],
  stone: [36, 142], // the waystone; the flight path must leave it alone
  bridge: [2, 65, 37, 10, 63, 78], gap: [43, 71], // z range missing until the island heals
};
/** Aether Sanctuary: the Astrolabe has stopped. */
export const SANCTUM = { pedestals: [[-7, 70, 9], [0, 70, 11], [7, 70, 9]], astrolabe: [0.5, 83, 0.5], start: [1, 2, 3], turns: [[0], [0, 1], [1, 2]] };

/** Feathers sit on top of whatever stands at these columns. */
export const FEATHERS = [
  [12, 91], [-22, 129], [44, 122], [-17, 91], [47, 60], // Sakura: path, tower, arch, great tree, spill islet
  [-22, 0], [13, 33], [-64, 0], [64, 0], [0, -60], // Sanctuary: temple ring, guardian, three aqueducts
];

/** Player edits may add to these boxes but never remove what the world put there. [x0,y0,z0,x1,y1,z1] */
export const WARDS = {
  melody: [-1, 60, 73, 17, 72, 87], pillar: [-9, 60, 123, -3, 90, 129], hoops: [-13, 58, 147, -5, 66, 155], rings: [-13, 60, -13, 13, 80, 14],
};

/** Wild trees may not grow where their crowns would block a puzzle. */
export const treeFree = (x, z) => Math.hypot(x - SAKURA.pillar.x, z - SAKURA.pillar.z) < 14 || (x > -18 && x < 40 && z > 138);

const only = (st, keep) => ({ set: (x, y, z, id) => { if (keep(x, y, z, id)) st.set(x, y, z, id); }, soft: (x, y, z, id) => { if (keep(x, y, z, id)) st.soft(x, y, z, id); } });
const isLeaf = (id) => id === B.SAKURA_LEAVES;

export function stairs(st) { // grand steps from the terrace down through the gate
  const { x, z, top, steps, half } = SAKURA.stairs;
  for (let i = 0; i <= steps; i++) for (let a = -half - 1; a <= half + 1; a++) {
    const y = top - i, Z = z - i, rail = Math.abs(a) > half;
    for (let k = -5; k <= 0; k++) st.set(x + a, y + k, Z, k < 0 ? B.SKYSTONE : rail ? B.MOSSY_COBBLE : i % 3 === 2 ? B.MARBLE : B.RUIN);
    for (let k = 1; k < 7; k++) st.set(x + a, y + k, Z, 0);
    if (rail && i % 4 === 1) { st.set(x + a, y + 1, Z, B.PILLAR); st.set(x + a, y + 2, Z, B.LANTERN); }
  }
}

export function furnishSakura(put, pad) {
  const S = SAKURA, t = S.tree, p = S.pillar;
  pad(p.x, p.z, 5, p.base); for (const [x, z] of S.meadow) pad(x, z, 6, S.meadowY);
  put(8, 80, 11, (st) => {
    for (const [x, y, z] of S.chimes) { st.set(x, y - 1, z, B.PILLAR); st.set(x, y, z, B.CHIME); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) st.set(x + a, y - 2, z + b, B.RUIN); }
    const [x, y, z] = S.harp; st.set(x, y - 1, z, B.GOLD); st.set(x, y, z, B.RUNE);
  });
  put(t.x, t.z, 14, (st) => Bd.sakuraTree(only(st, (x, y, z, id) => !isLeaf(id)), t.x, t.y, t.z, t.seed, t.s)); // bare until its thread is solved
  put(p.x, p.z, 4, (st) => { for (let y = p.base - 1; y < p.chime; y++) st.set(p.x, y, p.z, y === p.base ? B.GOLD : B.PILLAR); st.set(p.x, p.chime, p.z, B.CHIME); });
  put(8, 151, 30, (st) => { // clear air around the hoops
    const H = [[-6, 75, 151.5], ...S.hoops], [wx, wz] = S.stone;
    for (let i = 0; i + 1 < H.length; i++) for (let k = 0; k < 7; k++) { const q = k / 7, cx = H[i][0] + (H[i + 1][0] - H[i][0]) * q, cy = H[i][1] + (H[i + 1][1] - H[i][1]) * q, cz = H[i][2] + (H[i + 1][2] - H[i][2]) * q; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let c = -4; c <= 4; c++) if (a * a + b * b + c * c < 18 && cy + b > 68 && Math.hypot(cx + a - wx, cz + c - wz) > 6) st.set(Math.round(cx + a), Math.round(cy + b), Math.round(cz + c), 0); }
  });
  put(-9, 151, 5, (st) => { const [x, y, z] = S.geyser; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.hypot(a, b) < 2.5) { st.set(x + a, y, z + b, Math.abs(a) > 1 || Math.abs(b) > 1 ? B.RUIN : B.GEYSER); for (let k = 1; k < 16; k++) st.set(x + a, y + k, z + b, 0); } });
}
export const brokenBridge = (st) => Bd.skyBridge(only(st, (x, y, z) => z < SAKURA.gap[0] || z > SAKURA.gap[1]), ...SAKURA.bridge);
export function furnishSanctuary(put) { put(0, 10, 10, (st) => { for (const [x, y, z] of SANCTUM.pedestals) { st.set(x, y - 1, z, B.PILLAR); st.set(x, y, z, B.RUNE); } }); }

// ---- voxel lists revealed by the story, in the order they should appear ----
function record(fn, keep) { const m = new Map(), put = (soft) => (x, y, z, id) => { if (keep(x, y, z, id)) { const k = x + ',' + y + ',' + z; if (!soft || !m.has(k)) m.set(k, [x, y, z, id, soft]); } }; fn({ set: put(false), soft: put(true) }); return [...m.values()]; }
export const bridgeVoxels = () => record((st) => Bd.skyBridge(st, ...SAKURA.bridge), (x, y, z) => z >= SAKURA.gap[0] && z <= SAKURA.gap[1]).sort((a, b) => b[2] - a[2] || a[1] - b[1]);
export const blossomVoxels = () => { const t = SAKURA.tree, d = (v) => Math.hypot(v[0] - t.x, v[1] - t.y - 8, v[2] - t.z); return record((st) => Bd.sakuraTree(st, t.x, t.y, t.z, t.seed, t.s), (x, y, z, id) => isLeaf(id)).sort((a, b) => d(a) - d(b)); };

/** Resting height for something placed on a column, read from generated voxels. */
export function columnTop(gen, x, z, blocks, biomes) {
  gen.genChunk(x >> 4, z >> 4, blocks, biomes); const c = ((z & 15) << 4) | (x & 15);
  for (let y = CH - 2; y > 0; y--) { const id = blocks[(y << 8) | c]; if (id && KIND[id] !== K_PLANT && SOLID[id]) return y + 1; } return -1;
}
