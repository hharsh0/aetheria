import './style.css';
import { makeIcon } from '../engine/atlas.js';
import { QUALITY } from '../engine/engine.js';
import { PHASES } from '../engine/phases.js';
import { MODES } from '../game/tools.js';
import { SLOTS, Save } from '../game/save.js';
import { BLOCKS, CATEGORIES } from '../shared/blocks.js';
import { drawChart } from './journal.js';

const $ = (s) => document.querySelector(s);
const ICON = [
  '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5"/>', '<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="8" ry="3"/><path d="M12 4v16"/>', '<path d="M12 21v-8M12 13c-5 0-7-3-6-6 3-1 6 1 6 6zM12 11c0-5 3-7 7-7 1 4-2 7-7 7z"/>',
  '<path d="M5 4h14M7 4v11M12 4v9M17 4v11M4 20c2-2 4 2 6 0s4 2 6 0 3 1 4 0"/>', '<path d="M3 7v11M21 7v11M3 8c5 7 13 7 18 0M3 14h18M8 12.500v1.500M12 13.400v.6M16 12.500v1.500"/>', '<path d="M4 20L15 9M17.500 2.500l1 2.500 2.500 1-2.500 1-1 2.500-1-2.500-2.500-1 2.500-1zM6 5l2 2M19 15l2 2"/>',
];
const GLYPH = [
  '<path d="M-6 3h12M-4 3a4 4 0 018 0M0-4v-3M-5-1l-2-2M5-1l2-2" fill="none"/>', '<circle r="3.200"/><path d="M0-5v-2.500M0 5v2.500M-5 0h-2.500M5 0h2.500M-3.500-3.500l-1.700-1.700M3.500-3.500l1.700-1.700M-3.500 3.500l-1.700 1.700M3.500 3.500l1.700 1.700" fill="none"/>', '<path d="M1.500-7l-5 8h3.500l-1.500 6 5.500-8.500H0.500z"/>', '<circle r="5.500" fill="none"/><circle r="3.400"/>', '<path d="M0-7l1.500 5.500L7 0 1.500 1.500 0 7-1.500 1.500-7 0-1.500-1.500z"/>',
];
const COL = ['#ffc98a', '#fff3c4', '#8fd4e8', '#ff8a5c', '#a4b8ff'];

export class UI {
  constructor(G) {
    this.G = G; this.t = {}; this.icons = new Map(); this.open = ''; this.tab = 0;
    const raw = G.engine.tex.raw; for (const b of BLOCKS) if (b.id && !b.hidden) this.icons.set(b.id, makeIcon(b.id, raw));
    this.buildDial(); this.buildModes(); this.buildBar(); this.buildPalette(); this.buildMenu();
  }
  icon(id) { const s = this.icons.get(id), c = document.createElement('canvas'); c.width = s.width; c.height = s.height; c.getContext('2d').drawImage(s, 0, 0); return c; }
  buildDial() {
    let h = '<circle r="55" fill="rgba(15,22,40,.42)" stroke="rgba(242,204,120,.55)"/><circle r="29" fill="none" stroke="rgba(214,228,255,.28)"/>';
    for (let i = 0; i < 60; i++) h += `<path d="M0-54v${i % 12 ? 3 : 6}" transform="rotate(${i * 6})" stroke="rgba(242,204,120,${i % 12 ? .4 : .95})"/>`;
    h += '<path id="arcp" fill="none" stroke="#f2cc78" stroke-width="2.200" stroke-linecap="round"/><g id="needle"><path d="M0 7L-2.600 0 0-26 2.600 0z" fill="#f2cc78"/><circle r="2.500" fill="#fff3d0"/></g>';
    PHASES.forEach((p, i) => { const a = (i * 72 - 90) * Math.PI / 180; h += `<g class="node" tabindex="-1" role="button" aria-label="${p.name}" data-i="${i}" transform="translate(${Math.cos(a) * 41} ${Math.sin(a) * 41})"><circle class="h" r="11"/><g fill="${COL[i]}" stroke="${COL[i]}" stroke-width="1.300" stroke-linecap="round">${GLYPH[i]}</g></g>`; });
    $('#dial').innerHTML = h; this.nodes = [...document.querySelectorAll('.node')]; this.nodes.forEach((n) => n.addEventListener('click', () => this.G.setPhase(+n.dataset.i))); this.needle = $('#needle'); this.arcp = $('#arcp'); this.ang = 0;
    this.phase(0);
  }
  phase(i) { this.nodes.forEach((n, k) => { n.classList.toggle('on', k === i); n.classList.toggle('locked', !!this.G.journey && !this.G.journey.can.phases.has(k)); }); $('#phase b').textContent = PHASES[i].name; $('#phase span').textContent = PHASES[i].sub; }
  stones(set) { const P = [[4, 15], [18, 5], [32, 12], [46, 4], [60, 14], [74, 7], [88, 16]]; let h = `<path d="M${P.map((p) => p.join(' ')).join('L')}" fill="none" stroke="rgba(214,228,255,.35)"/>`; P.forEach((p, i) => { const on = set.has(i); h += `<circle cx="${p[0]}" cy="${p[1]}" r="${on ? 4 : 2.600}" fill="${on ? '#f2cc78' : '#3b4a6c'}" stroke="${on ? '#fff3d0' : 'rgba(214,228,255,.6)'}"/>`; }); $('#stones svg').innerHTML = h; $('#stones span').textContent = set.size + '/7'; }
  buildModes() { $('#modes').innerHTML = MODES.map((m, i) => `<button class="mode" tabindex="-1" data-i="${i}" title="${m.name}"><svg viewBox="0 0 24 24">${ICON[i]}</svg><span>${m.name}</span></button>`).join(''); this.modeEls = [...document.querySelectorAll('.mode')]; this.modeEls.forEach((e) => e.addEventListener('click', () => this.G.tools.setMode(+e.dataset.i))); this.modeEls[0].classList.add('on'); }
  mode(i) { this.modeEls.forEach((e, k) => e.classList.toggle('on', k === i)); document.querySelectorAll('#toolgrid button').forEach((e, k) => e.classList.toggle('on', k === i)); this.note(MODES[i].hint, 3200); }
  buildBar() { const b = $('#bar'); b.textContent = ''; this.slots = this.G.hotbar.map((id) => { const d = document.createElement('div'); d.className = 'slot'; d.append(this.icon(id)); b.append(d); return d; }); this.slot(this.G.slot); }
  slot(i) { this.slots.forEach((e, k) => e.classList.toggle('on', k === i)); const n = $('#blockname'); n.textContent = BLOCKS[this.G.hotbar[i]]?.name || ''; n.style.opacity = 1; clearTimeout(this.t.bn); this.t.bn = setTimeout(() => { n.style.opacity = 0; }, 1800); this.markGrid(); }
  buildPalette() {
    const nav = $('#palette nav'); CATEGORIES.forEach((c, i) => { const b = document.createElement('button'); b.textContent = c; b.setAttribute('role', 'tab'); b.onclick = () => this.showTab(i); nav.append(b); });
    $('#toolgrid').innerHTML = MODES.map((m, i) => `<button data-i="${i}" class="${i ? '' : 'on'}"><svg viewBox="0 0 24 24">${ICON[i]}</svg>${m.name}<small>${m.hint}</small></button>`).join(''); document.querySelectorAll('#toolgrid button').forEach((b) => { b.onclick = () => { this.G.tools.setMode(+b.dataset.i); this.G.resume(); }; }); this.showTab(0);
  }
  showTab(i) { this.tab = i; [...$('#palette nav').children].forEach((b, k) => b.setAttribute('aria-selected', k === i)); const g = $('#grid'); g.textContent = ''; for (const b of BLOCKS) if (b.cat === i && this.icons.has(b.id)) { const e = document.createElement('button'); e.append(this.icon(b.id)); e.dataset.id = b.id; e.title = b.name; e.setAttribute('aria-label', b.name); e.onmouseenter = e.onfocus = () => { $('#palname').textContent = b.name; }; if (!this.G.knows(b.id)) { e.className = 'unknown'; e.setAttribute('aria-label', 'Undiscovered block'); e.title = 'Break one to learn it'; e.onmouseenter = e.onfocus = () => { $('#palname').textContent = 'Undiscovered. Break one to learn it'; }; e.onclick = null; } else e.onclick = () => { this.G.assign(b.id); $('#palname').textContent = b.name; }; g.append(e); } this.markGrid(); }
  markGrid() { const id = String(this.G.hotbar[this.G.slot]); document.querySelectorAll('#grid button').forEach((e) => e.classList.toggle('on', e.dataset.id === id)); }
  buildMenu() {
    const G = this.G, S = G.settings, q = $('#quality'); for (const k of Object.keys(QUALITY)) { const b = document.createElement('button'); b.type = 'button'; b.textContent = k; b.setAttribute('role', 'radio'); b.onclick = () => G.setQuality(k); q.append(b); }
    const R = (id, key, fmt, fn) => { const e = $(id), o = e.parentElement.querySelector('output'), show = () => { o.textContent = fmt(+e.value); }; e.value = S[key]; show(); e.oninput = () => { S[key] = +e.value; show(); fn(+e.value); G.storeSettings(); }; return () => { e.value = S[key]; show(); }; };
    this.syncDist = R('#s-dist', 'dist', (v) => v + ' chunks', (v) => G.setDistance(v)); R('#s-fov', 'fov', (v) => v + '°', () => {});
    for (const k of ['master', 'music', 'sfx']) R('#s-' + k, k, (v) => v + '%', (v) => { G.audio.vol[k] = v / 100; G.audio.applyVolumes(); }); R('#s-sens', 'sens', (v) => v + '%', () => {});
    R('#s-shake', 'shake', (v) => v + '%', () => {});
    const C = (id, key, fn) => { const e = $(id); e.checked = S[key]; e.onchange = () => { S[key] = e.checked; fn(e.checked); G.storeSettings(); }; fn(S[key]); }, body = document.body.classList;
    C('#s-dyn', 'dyn', (v) => { G.engine.dynamic = v; if (!v) { G.engine.scale = G.engine.maxScale; G.engine.resize(); } }); C('#s-tel', 'tel', (v) => { $('#telemetry').hidden = !v; }); C('#s-auto', 'auto', (v) => { G.phase.auto = v; });
    C('#s-calm', 'calm', (v) => { G.player.calm = v; body.toggle('calm', v); }); C('#s-big', 'big', (v) => body.toggle('big', v)); C('#s-contrast', 'contrast', (v) => body.toggle('contrast', v)); C('#s-sprintTog', 'sprintTog', () => {}); C('#s-gentle', 'gentle', () => {});
    document.querySelectorAll('#mouse button').forEach((b) => { b.onclick = () => G.setMouse(b.dataset.v); }); this.comfort();
    $('#resume').onclick = () => G.resume(); $('#grab').onclick = () => G.input.lock(); $('#closechart').onclick = () => G.resume();
    $('#wname').oninput = (e) => { G.save.name = e.target.value.trim(); G.save.dirty = true; };
    $('#save').onclick = () => { const n = G.save.write(); this.menuNote(n ? `Saved, ${(n / 1024).toFixed(1)} KB` : 'Could not save here. Use “Save to a file” to keep this world'); };
    $('#export').onclick = () => { G.save.download(); this.menuNote('Saved to your downloads. Anyone can open it from the title screen'); };
    $('#leave').onclick = () => { if (!G.leave()) this.menuNote('This world could not be saved here, so you are still in it. Use “Save to a file” first'); };
  }
  comfort() { const m = this.G.settings.mouse; document.querySelectorAll('#mouse button').forEach((b) => b.setAttribute('aria-checked', b.dataset.v === m)); document.body.classList.toggle('free', m === 'free'); }
  modeChanged() { document.body.classList.toggle('journey', !!this.G.journey); this.phase(this.G.phase.index); this.tools(); this.showTab(this.tab); }
  tools() { const G = this.G; this.modeEls.forEach((e, k) => { e.hidden = !G.hasTool(k); }); document.querySelectorAll('#toolgrid button').forEach((e, k) => { e.disabled = !G.hasTool(k); }); $('#modes').hidden = !!G.journey && G.journey.can.tools.size < 2; }
  menuNote(s) { $('#menunote').textContent = s; }
  quality(k) { [...$('#quality').children].forEach((b) => b.setAttribute('aria-checked', b.textContent === k)); document.body.classList.toggle('lite', k === 'Performance'); this.syncDist?.(); }
  show(p) { this.open = p; $('#hud').classList.toggle('busy', !!p); $('#menu').hidden = p !== 'menu'; $('#palette').hidden = p !== 'palette'; $('#journal').hidden = p !== 'journal'; if (p === 'menu') { this.menuNote(''); $('#wname').value = this.G.save.name || this.G.seedText; $('#resume').focus(); } if (p === 'journal') { drawChart(this.G); $('#closechart').focus(); } }
  hud(on) { $('#hud').hidden = !on; }
  photo(on) { $('#photo').hidden = !on; this.poke(); }
  poke() { const p = $('#photo'); p.classList.remove('idle'); clearTimeout(this.t.ph); this.t.ph = setTimeout(() => p.classList.add('idle'), 4000); }
  lens(v) { $('#lens').textContent = Math.round(v) + '°'; this.poke(); }
  note(s, ms = 2000) { const n = $('#note'); n.textContent = s; n.classList.add('on'); clearTimeout(this.t.n); this.t.n = setTimeout(() => n.classList.remove('on'), ms); }
  /** Large two-line message for moments that matter. */
  big(a, b = '', ms = 5000) { const e = $('#big'); e.firstElementChild.textContent = a; e.lastElementChild.textContent = b; e.classList.add('on'); clearTimeout(this.t.big); this.t.big = setTimeout(() => e.classList.remove('on'), ms); }
  learned(id) { this.note(`${BLOCKS[id].name} learned`, 1800); }
  /** What to do next. null hides it. */
  guide(g) {
    const e = $('#guide'); e.hidden = !g; if (!g) return; const [t, p, h, o] = e.children; t.textContent = g.title; t.hidden = !g.title; p.firstElementChild.hidden = !g.keys; p.firstElementChild.textContent = g.keys; p.lastElementChild.textContent = g.text; h.textContent = g.hint; h.hidden = !g.hint; o.hidden = !g.offer; o.lastElementChild.textContent = g.offer; e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop');
  }
  place(name, sub = '', ms = 3000) { const p = $('#place'); if (sub) $('#big').classList.remove('on'); p.textContent = name; if (sub) { const s = document.createElement('small'); s.textContent = sub; p.append(s); } p.classList.add('on'); clearTimeout(this.t.p); this.t.p = setTimeout(() => p.classList.remove('on'), ms); }
  awaken(biome, perk, n) { this.place('Waystone awakened', `${perk[0]}: ${perk[1].toLowerCase()}`, 5200); this.stones(this.G.marks.awake); this.tools(); if (n === 7 && !this.G.journey) setTimeout(() => this.place('The sky remembers', 'All seven waystones burn again', 7000), 6200); }
  prompt(s) { if (s === this.lastPrompt) return; this.lastPrompt = s; const p = $('#prompt'); p.hidden = !s; if (s) { p.firstElementChild.hidden = s[0] === '~'; p.lastElementChild.textContent = s.replace(/^~/, ''); } }
  frame(dt) {
    const w = this.G.input.waiting; if (w !== this.lastWait) { this.lastWait = w; $('#grab').hidden = !w; } $('#escape').hidden = this.G.settings.seenEsc && !w;
    const P = this.G.phase, tgt = P.index * 72 + (P.auto ? Math.min(1, P.clock / P.length) * 72 : 0); let d = ((tgt - this.ang + 540) % 360) - 180; this.ang = (this.ang + d * Math.min(1, dt * 5) + 360) % 360; const a = Math.round(this.ang * 2) / 2;
    if (a !== this.lastA) { this.lastA = a; this.needle.setAttribute('transform', `rotate(${a})`); const s = (P.index * 72 - 90) * Math.PI / 180, e = (a - 90) * Math.PI / 180; this.arcp.setAttribute('d', `M${Math.cos(s) * 29} ${Math.sin(s) * 29}A29 29 0 0 1 ${Math.cos(e) * 29} ${Math.sin(e) * 29}`); }
  }
  telemetry(s) { $('#telemetry').textContent = s; }
  loading(k, s) { $('#load i').style.width = k * 100 + '%'; $('#curtain').style.setProperty('--k', k); if (s) $('#loadtext').textContent = s; }
  ready(seed) {
    const G = this.G, note = (m) => { $('#titlenote').textContent = m || ''; }, input = $('#seed0'); $('#load').hidden = $('#loadtext').hidden = true; $('.go').hidden = false; input.value = G.save.constructor.latest() < 0 ? seed : ''; input.placeholder = 'surprise me';
    const last = Save.latest(), w = last >= 0 ? Save.read(last) : null, c = $('#cont'); c.hidden = !w; $('#play').classList.toggle('main', !w);
    if (w) { c.textContent = `Continue ${w.name}`; c.onclick = () => note(G.continueWorld(last)); }
    const start = (mode) => note(G.startNew(mode, input.value.trim() || G.randomSeed())); $('#play').onclick = () => start('journey'); $('#free').onclick = () => start('creative');
    $('#openfile').onclick = () => $('#file').click(); $('#file').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) note(await G.openFile(f)); };
    const list = $('#worldlist'); $('#worlds').onclick = () => { list.hidden = !list.hidden; $('#worlds').setAttribute('aria-expanded', !list.hidden); if (!list.hidden) this.worlds(note); }; $('#worlds').hidden = !Save.list().some((x) => x.world || x.broken); (w ? c : $('#play')).focus();
  }
  worlds(note) {
    const box = $('#worldlist'), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; }; box.textContent = '';
    for (const { i, world: w, broken } of Save.list()) {
      const row = el('div', 'world'); if (!w) { row.append(el('div', 'pic'), el('p', '', broken ? 'This world cannot be read' : 'Empty place')); if (!broken) row.classList.add('empty'); box.append(row); if (!broken) continue; }
      if (w) { const pic = el('div', 'pic'); if (w.thumb) pic.style.backgroundImage = `url("${w.thumb}")`; const m = Math.round(w.played / 60), info = el('p'); info.append(el('b', '', w.name), el('span', '', `${w.mode === 'journey' ? 'Journey' : 'Creative'}, ${m < 1 ? 'just started' : m < 60 ? m + ' min' : (m / 60).toFixed(1) + ' h'}, ${new Date(w.saved).toLocaleDateString()}`)); const go = el('button', '', 'Play'); go.onclick = () => note(this.G.continueWorld(i)); row.append(pic, info, go); }
      const del = el('button', 'del', 'Remove'); del.onclick = () => { if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Remove for good?'; setTimeout(() => { delete del.dataset.sure; del.textContent = 'Remove'; }, 4000); return; } Save.remove(i); this.ready(this.G.seedText); this.worlds(note); }; row.append(del); box.append(row);
    }
    box.append(el('p', 'cap', `${SLOTS} places on this browser. To keep more, open a world and save it to a file.`));
  }
  curtain(on) { $('#curtain').hidden = !on; if (on) { $('#titlenote').textContent = ''; $('#worldlist').hidden = true; } }
  closeTitle() { const t = $('#title'); t.classList.add('gone'); setTimeout(() => { t.hidden = true; }, 950); }
  static fatal(s) { const f = $('#fatal'); f.hidden = false; f.textContent = s; }
}
