import { CAREA, CVOL } from '../shared/blocks.js';
import { LOD_H, LOD_N, LOD_STEP, WorldGen } from '../shared/gen.js';
import { flood, unpack } from './light.js';
import { meshChunk, meshLod } from './mesher.js';

let gen = null, cells = null;

self.onmessage = (e) => {
  const m = e.data, t = [];
  switch (m.type) {
    case 'init': gen = new WorldGen(m.seed, m.opts); return;
    case 'gen': {
      const blocks = new Uint8Array(CVOL), biomes = new Uint8Array(CAREA);
      gen.genChunk(m.cx, m.cz, blocks, biomes);
      self.postMessage({ type: 'gen', cx: m.cx, cz: m.cz, epoch: m.epoch, blocks, biomes }, [blocks.buffer, biomes.buffer]);
      return;
    }
    case 'mesh': {
      const top = unpack(m.buf);
      flood(top);
      const r = meshChunk(m.cx, m.cz, top, t);
      r.type = 'mesh'; r.cx = m.cx; r.cz = m.cz; r.ver = m.ver; r.epoch = m.epoch; r.urgent = m.urgent; r.buf = m.buf; // hand the region buffer back for reuse
      t.push(m.buf.buffer);
      self.postMessage(r, t);
      return;
    }
    case 'lod': {
      if (!cells) cells = new Uint8Array(LOD_N * LOD_N * LOD_H);
      const mesh = gen.genLod(m.tx, m.tz, cells) ? meshLod(cells, LOD_N, LOD_H, LOD_STEP, t, m.tx * 64, m.tz * 64) : null;
      self.postMessage({ type: 'lod', tx: m.tx, tz: m.tz, epoch: m.epoch, mesh }, t);
    }
  }
};
