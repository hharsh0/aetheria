// Single source of truth for blocks. Shared by workers and the main thread.
export const CW = 16, CH = 128, CAREA = CW * CW, CVOL = CAREA * CH;
export const cidx = (x, y, z) => (y << 8) | (z << 4) | x;
export const ckey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);

// Texture layers in the 32x32 array textures
const LAYERS = [
  'grass_top', 'grass_side', 'sakura_top', 'sakura_side', 'soil', 'skystone', 'sunstone', 'sunstone_side', 'travertine',
  'slate', 'basalt', 'basalt_top', 'snow', 'snow_side', 'ice', 'sand', 'marble', 'pillar', 'ruin', 'mossy_cobble', 'glass',
  'sakura_log', 'sakura_ring', 'sakura_leaves', 'oak_log', 'oak_ring', 'oak_leaves', 'pine_log', 'pine_ring', 'pine_leaves',
  'cap_cyan', 'cap_magenta', 'stem', 'water', 'magma', 'magma_rock', 'lantern', 'brazier', 'cyan_crystal', 'amethyst',
  'rune', 'spore', 'geyser_top', 'geyser_side', 'bounce', 'chime', 'keystone', 'portal', 'charge_side', 'charge_top',
  'waystone', 'gold', 'obsidian', 'planks', 'roof', 'golden_top', 'golden_side',
  // plant billboards
  'p_grass', 'p_flowers', 'p_reeds', 'p_vine', 'p_glowvine', 'p_shroom', 'p_fluff_sakura', 'p_fluff_oak', 'p_fluff_pine',
  'p_flowers2', 'p_fern', 'p_frost', 'p_blossom',
];
export const LAYER = Object.fromEntries(LAYERS.map((n, i) => [n, i]));
export const LAYER_COUNT = LAYERS.length;

// render kinds
export const K_AIR = 0, K_CUBE = 1, K_TRANS = 2, K_PLANT = 3, K_BOX = 4;
// face flag bits (packed above the 3 face bits)
export const FL_LEAF = 8, FL_FLOW = 16, FL_WET = 32, FL_BIO = 64;

const D = [];
let nextId = 0;
export const B = {};
/** t: texture layer or [top, side, bottom]; e: RGB emission 0..15; s: sound; cat: palette tab */
function def(key, name, o) {
  const id = nextId++;
  B[key] = id;
  D[id] = { id, key, name, kind: K_CUBE, hard: 1, s: 'stone', flags: 0, col: 0x888888, ...o };
}
def('AIR', 'Air', { kind: K_AIR });
// Terrain
def('GRASS', 'Mossy grass', { t: ['grass_top', 'grass_side', 'soil'], s: 'grass', cat: 0, col: 0x62b04a });
def('SAKURA_GRASS', 'Sakura grass', { t: ['sakura_top', 'sakura_side', 'soil'], s: 'grass', cat: 0, col: 0x8fc46a });
def('GOLD_GRASS', 'Golden turf', { t: ['golden_top', 'golden_side', 'soil'], s: 'grass', cat: 0, col: 0xc9b04a });
def('SOIL', 'Rich soil', { t: 'soil', s: 'grass', cat: 0, col: 0x7a5238 });
def('SKYSTONE', 'Skystone', { t: 'skystone', cat: 0, hard: 2, col: 0x8b93a0 });
def('SUNSTONE', 'Sunstone', { t: ['sunstone', 'sunstone_side', 'sunstone'], cat: 0, hard: 2, col: 0xe0ac66 });
def('TRAVERTINE', 'Travertine', { t: 'travertine', cat: 0, hard: 2, col: 0xeedfc4 });
def('SLATE', 'Dark slate', { t: 'slate', cat: 0, hard: 2, col: 0x474c60 });
def('BASALT', 'Basalt', { t: ['basalt_top', 'basalt', 'basalt_top'], cat: 0, hard: 2, col: 0x3b3a42 });
def('SNOW', 'Snow', { t: ['snow', 'snow_side', 'soil'], s: 'snow', cat: 0, col: 0xeaf4fc });
def('ICE', 'Glacial ice', { t: 'ice', kind: K_TRANS, s: 'glass', cat: 0, solid: 1, col: 0x9fe0f4 });
def('SAND', 'Sand', { t: 'sand', s: 'grass', cat: 0, col: 0xecd9a2 });
def('MARBLE', 'Ancient marble', { t: 'marble', cat: 0, hard: 2, col: 0xeeeae2 });
def('PILLAR', 'Marble column', { t: ['marble', 'pillar', 'marble'], cat: 0, hard: 2, col: 0xe8e2d8 });
def('RUIN', 'Carved ruin brick', { t: 'ruin', cat: 0, hard: 2, col: 0xa9a48e });
def('MOSSY_COBBLE', 'Mossy cobble', { t: 'mossy_cobble', cat: 0, hard: 2, col: 0x77885f });
def('GLASS', 'Tinted glass', { t: 'glass', kind: K_TRANS, s: 'glass', cat: 0, solid: 1, col: 0x9fc4ee });
def('OBSIDIAN', 'Obsidian', { t: 'obsidian', cat: 0, hard: 4, col: 0x241c38, flags: FL_BIO });
// Nature
def('SAKURA_LOG', 'Sakura log', { t: ['sakura_ring', 'sakura_log', 'sakura_ring'], s: 'wood', cat: 1, col: 0x6b4550 });
def('SAKURA_LEAVES', 'Sakura leaves', { t: 'sakura_leaves', s: 'grass', cat: 1, col: 0xf6a5c6, flags: FL_LEAF, leaf: 'p_fluff_sakura', hard: .4 });
def('OAK_LOG', 'Ancient oak log', { t: ['oak_ring', 'oak_log', 'oak_ring'], s: 'wood', cat: 1, col: 0x75583a });
def('OAK_LEAVES', 'Ancient oak leaves', { t: 'oak_leaves', s: 'grass', cat: 1, col: 0x4e9140, flags: FL_LEAF, leaf: 'p_fluff_oak', hard: .4 });
def('PINE_LOG', 'Frost pine log', { t: ['pine_ring', 'pine_log', 'pine_ring'], s: 'wood', cat: 1, col: 0x584a42 });
def('PINE_LEAVES', 'Frost pine needles', { t: 'pine_leaves', s: 'grass', cat: 1, col: 0x7fb0a6, flags: FL_LEAF, leaf: 'p_fluff_pine', hard: .4 });
def('VINE', 'Hanging vines', { t: 'p_vine', kind: K_PLANT, plant: 2, s: 'grass', cat: 1, hard: .2, col: 0x4b8c3e });
def('GLOW_VINE', 'Glowing vines', { t: 'p_glowvine', kind: K_PLANT, plant: 2, s: 'grass', cat: 1, hard: .2, e: [2, 9, 7], col: 0x59d8b8 });
def('TALL_GRASS', 'Tall grass', { t: 'p_grass', kind: K_PLANT, plant: 1, s: 'grass', cat: 1, hard: .2, col: 0x6cc04e });
def('FLOWERS', 'Wildflowers', { t: 'p_flowers', kind: K_PLANT, plant: 1, s: 'grass', cat: 1, hard: .2, col: 0xf0c05a });
def('BLUEBELLS', 'Sky bluebells', { t: 'p_flowers2', kind: K_PLANT, plant: 1, s: 'grass', cat: 1, hard: .2, col: 0x7fa0f0 });
def('REEDS', 'Golden reeds', { t: 'p_reeds', kind: K_PLANT, plant: 1, s: 'grass', cat: 1, hard: .2, col: 0xe8c05a });
def('FERN', 'Shade fern', { t: 'p_fern', kind: K_PLANT, plant: 1, s: 'grass', cat: 1, hard: .2, col: 0x3f8b58 });
def('FROST_GRASS', 'Frost sedge', { t: 'p_frost', kind: K_PLANT, plant: 1, s: 'grass', cat: 1, hard: .2, col: 0xbfe2ee });
def('CAP_CYAN', 'Cyan mushroom cap', { t: 'cap_cyan', s: 'wood', cat: 1, e: [2, 11, 12], flags: FL_BIO, col: 0x3fd8e0 });
def('CAP_MAGENTA', 'Magenta mushroom cap', { t: 'cap_magenta', s: 'wood', cat: 1, e: [12, 3, 10], flags: FL_BIO, col: 0xe04fc4 });
def('STEM', 'Mushroom stem', { t: 'stem', s: 'wood', cat: 1, col: 0xe2d8c8 });
def('GLOW_SHROOM', 'Glowcaps', { t: 'p_shroom', kind: K_PLANT, plant: 1, s: 'grass', cat: 1, hard: .2, e: [2, 8, 9], col: 0x60e8e0 });
// Fluids
def('WATER', 'Water', { t: 'water', kind: K_TRANS, fluid: 1, s: 'water', cat: 2, col: 0x35c0c8 });
def('WATERFALL', 'Falling water', { t: 'water', kind: K_TRANS, fluid: 1, s: 'water', cat: 2, col: 0x8fe6ea });
def('MAGMA', 'Flowing magma', { t: 'magma', fluid: 2, s: 'water', cat: 2, e: [15, 6, 1], flags: FL_FLOW, col: 0xff7a22 });
def('MAGMA_ROCK', 'Cracked magma rock', { t: 'magma_rock', cat: 2, e: [7, 2, 0], hard: 2, col: 0x5a2f28 });
// Light
def('LANTERN', 'Paper lantern', { t: 'lantern', kind: K_BOX, box: [.2, .1, .2, .8, .95, .8], s: 'wood', cat: 3, e: [15, 10, 4], col: 0xffc46a });
def('BRAZIER', 'Sunstone brazier', { t: 'brazier', cat: 3, e: [15, 9, 3], col: 0xffa040 });
def('CYAN_CRYSTAL', 'Cyan crystal', { t: 'cyan_crystal', s: 'crystal', cat: 3, e: [1, 12, 14], flags: FL_BIO, col: 0x42e6f2 });
def('AMETHYST', 'Amethyst cluster', { t: 'amethyst', s: 'crystal', cat: 3, e: [10, 3, 15], flags: FL_BIO, col: 0xab5cf0 });
def('RUNE', 'Gilded rune-stone', { t: 'rune', cat: 3, e: [10, 8, 3], hard: 2, flags: FL_BIO, col: 0xd8b860 });
def('GLOW_SPORE', 'Glow spore', { t: 'spore', kind: K_BOX, box: [.22, .3, .22, .78, .86, .78], s: 'grass', cat: 3, e: [6, 13, 6], flags: FL_BIO, col: 0xa8f070 });
def('GOLD', 'Gilded block', { t: 'gold', s: 'crystal', cat: 3, hard: 2, col: 0xf0c04c });
// Mechanisms
def('GEYSER', 'Wind geyser', { t: ['geyser_top', 'geyser_side', 'geyser_side'], cat: 4, e: [3, 8, 9], use: 1, col: 0x9fe8e0 });
def('BOUNCE', 'Aether bounce pad', { t: ['bounce', 'geyser_side', 'geyser_side'], cat: 4, e: [9, 4, 11], col: 0xc88cf4 });
def('CHIME', 'Chime stone', { t: 'chime', s: 'crystal', cat: 4, e: [3, 5, 7], use: 1, col: 0x88b8e8 });
def('KEYSTONE', 'Portal keystone', { t: 'keystone', cat: 4, e: [8, 3, 13], use: 1, hard: 3, flags: FL_BIO, col: 0x7a4ed8 });
def('CHARGE', 'Arcane charge', { t: ['charge_top', 'charge_side', 'charge_top'], s: 'wood', cat: 4, e: [8, 3, 2], use: 1, col: 0xd84a3a });
def('PORTAL', 'Portal veil', { t: 'portal', kind: K_TRANS, s: 'crystal', e: [9, 5, 15], hidden: 1, col: 0x9a6cff });
def('WAYSTONE', 'Waystone core', { t: 'waystone', hidden: 1, e: [9, 8, 4], hard: 99, use: 1, flags: FL_BIO, s: 'crystal', col: 0xffe2a0 });
// Architecture
def('PLANKS', 'Bridge planks', { t: 'planks', s: 'wood', cat: 0, col: 0xa47a4e });
def('ROOF', 'Vermilion lacquer', { t: 'roof', s: 'wood', cat: 0, col: 0xc8402e });
def('HELD_BLOSSOM', 'Spore blossom', { t: 'p_blossom', kind: K_PLANT, plant: 1, s: 'grass', cat: 1, hard: .2, e: [9, 4, 9], col: 0xf08fe0 });

export const BLOCKS = D;
export const BLOCK_COUNT = nextId;
export const CATEGORIES = ['Terrain', 'Nature', 'Fluids', 'Light', 'Mechanisms'];

// Flat lookup tables used in hot loops
export const KIND = new Uint8Array(256), OPAQUE = new Uint8Array(256), SOLID = new Uint8Array(256), FLAGS = new Uint8Array(256);
export const PLANT = new Uint8Array(256), FLUID = new Uint8Array(256), ATTEN = new Uint8Array(256), LEAF = new Uint8Array(256);
export const TEX = new Uint8Array(256 * 3), EMIT = new Uint16Array(256);
for (const d of D) {
  const i = d.id;
  KIND[i] = d.kind; FLAGS[i] = d.flags; PLANT[i] = d.plant || 0; FLUID[i] = d.fluid || 0;
  OPAQUE[i] = d.kind === K_CUBE ? 1 : 0;
  SOLID[i] = (d.kind === K_CUBE && !d.fluid) || d.kind === K_BOX || d.solid ? 1 : 0;
  // light attenuation: 15 = blocks completely. Leaves let some sky through so canopies glow.
  ATTEN[i] = d.leaf ? 2 : d.kind === K_CUBE && !d.e ? 15 : d.kind === K_CUBE ? 15 : d.fluid ? 1 : 0;
  LEAF[i] = d.leaf ? LAYER[d.leaf] : 0;
  if (d.t) { const t = Array.isArray(d.t) ? d.t : [d.t, d.t, d.t]; for (let k = 0; k < 3; k++) TEX[i * 3 + k] = LAYER[t[k]]; }
  if (d.e) EMIT[i] = (d.e[0] << 8) | (d.e[1] << 4) | d.e[2];
}

export const BIOMES = ['Aether Sanctuary', 'Sakura Highlands', 'Sunstone Terraces', 'Crystal Spire Peaks', 'Sunken Overgrowth', 'Obsidian Forge', 'Frost Citadel'];
export const LAYER_NAMES = LAYERS;
