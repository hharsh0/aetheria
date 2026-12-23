// The star chart: one constellation per island. Bright stars are threads, small ones are feathers.
import { BIOMES } from '../shared/blocks.js';
import { SKY_OF, TOOL_OF, nextFlapAt, flapsFor } from '../journey/abilities.js';
import { FEATHER_CLUES, ISLE_CLUES, STEPS, THREADS_OF } from '../journey/threads.js';
import { PHASES } from '../engine/phases.js';

const AT = [[360, 226], [372, 366], [560, 214], [176, 150], [590, 348], [150, 330], [392, 70]]; // roughly where each island lies
const SHAPE = [ // star offsets; the first one is the waystone
  [[0, 0], [-40, 14], [0, -40], [40, 14], [0, 40]], [[0, 0], [-46, -10], [-20, 24], [28, 22], [48, -14]], [[0, 0], [-34, 20], [-14, -26], [22, -20], [44, 12]], [[0, 0], [-30, 32], [-20, -30], [14, -44], [34, 6]],
  [[0, 0], [-42, 4], [-14, 32], [26, 30], [34, -18]], [[0, 0], [-34, 26], [0, -40], [34, 26], [0, 34]], [[0, 0], [-38, -8], [-14, -34], [20, -30], [42, 6]],
];
const TOOLS = ['', 'Island sculptor', 'Flora and ruin stamps', 'Cascade spawner', 'Sky-bridge weaver', 'Meteor wand'];
const NS = 'http://www.w3.org/2000/svg';
let picked = 1;

export function drawChart(G) {
  const J = G.journey, svg = document.getElementById('chart'); if (!J) return; svg.textContent = '';
  const add = (tag, at, to = svg) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); to.append(e); return e; };
  let r = 7; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; }; for (let i = 0; i < 130; i++) add('circle', { cx: rnd() * 720, cy: rnd() * 440, r: rnd() * 1.1 + .3, fill: '#cfdcff', opacity: rnd() * .5 + .1 });
  for (let i = 0; i < 7; i++) {
    const [x, y] = AT[i], S = SHAPE[i], th = THREADS_OF[i] || [], awake = G.marks.awake.has(i), known = th.length > 0;
    const g = add('g', { class: 'isle' + (awake ? ' awake' : '') + (known ? '' : ' far') + (picked === i ? ' on' : ''), tabindex: 0, role: 'button', 'aria-label': BIOMES[i], transform: `translate(${x} ${y})` });
    add('circle', { r: 62, class: 'hit' }, g); const n = known ? th.length : 3;
    add('path', { d: 'M' + [S[1], S[2], S[0], S[3], ...(n > 3 ? [S[4]] : [])].slice(0, Math.max(3, n + 1)).map((p) => p.join(' ')).join('L'), class: 'line' }, g);
    for (let k = 0; k < n; k++) { const p = S[k + 1], done = J.solved.has(th[k]); add('circle', { cx: p[0], cy: p[1], r: done ? 5 : 3.4, class: done ? 'star lit' : 'star' }, g); }
    add('path', { d: 'M0-11L2.600-2.600 11 0 2.600 2.600 0 11-2.600 2.600-11 0-2.600-2.600z', class: 'way' }, g); const t = add('text', { y: 62, 'text-anchor': 'middle' }, g); t.textContent = BIOMES[i];
    const pick = () => { picked = i; svg.querySelectorAll('.isle').forEach((e) => e.classList.remove('on')); g.classList.add('on'); describe(G, i); }; g.addEventListener('click', pick); g.addEventListener('focus', pick);
  }
  describe(G, picked);
}
function describe(G, i) {
  const J = G.journey, box = document.getElementById('isle'), el = (t, x, c) => { const e = document.createElement(t); e.textContent = x; if (c) e.className = c; box.append(e); return e; }; box.textContent = '';
  const th = THREADS_OF[i], awake = G.marks.awake.has(i); el('h3', BIOMES[i]); el('p', awake ? 'Healed. Its music travels with you now.' : ISLE_CLUES[i]);
  if (th) { const ul = el('ul', ''); for (const id of th) { const li = document.createElement('li'), s = STEPS.find((q) => q.id === id), d = J.solved.has(id); li.textContent = s.name; li.className = d ? 'done' : ''; ul.append(li); } } else el('p', 'This island cannot be healed yet. More of the journey is still being made.', 'dim');
  if (i < 2) { const from = i === 1 ? 0 : 5; el('h4', `Feathers, ${[0, 1, 2, 3, 4].filter((k) => J.feathers.has(from + k)).length} of 5`); const ul = el('ul', ''); for (let k = from; k < from + 5; k++) { const li = document.createElement('li'); li.textContent = FEATHER_CLUES[k]; li.className = J.feathers.has(k) ? 'done' : ''; ul.append(li); } }
  const gifts = [TOOLS[TOOL_OF[i]], SKY_OF[i] !== undefined ? PHASES[SKY_OF[i]].name + ' sky' : '', i === 1 ? 'Gliding' : i === 6 ? 'Flight' : ''].filter(Boolean); if (gifts.length) el('p', (awake ? 'It gave you: ' : 'It once held: ') + gifts.join(', '), 'dim');
  const n = J.feathers.size, f = flapsFor(n), nx = nextFlapAt(n); el('p', `${n} feathers, ${f} ${f === 1 ? 'flap' : 'flaps'}${nx ? `. ${nx - n} more for the next` : ''}`, 'dim foot');
}
