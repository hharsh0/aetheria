// Worlds must never be lost: slots, import of the old single save, files, hostile input, both mouse styles.
import { writeFileSync } from 'node:fs';
import { open, ready, reporter, wait } from './lib.mjs';
import { cleanWorld, decodeEdits, encodeEdits } from '../src/game/save.js';
const edits = new Map([[32768 * 65536 + 32774, new Map([[75 * 256 + 5, 7], [75 * 256 + 6, 7], [76 * 256 + 5, 3]])]]), old = { v: 1, seed: 'old-world', pos: [12.5, 76, 104], look: [0, 0], phase: 2, awake: [1, 3], bar: [1, 2, 3, 4, 5, 6, 7, 8, 9], slot: 2, fly: false, edits: encodeEdits(edits) };
const pre = (o) => { if (!localStorage.getItem('seeded')) { localStorage.setItem('seeded', '1'); localStorage.setItem('aetheria.save.v1', JSON.stringify(o)); } };
const { b, g, errs } = await open('', [1280, 720], { pre, preArg: old }), { T, finish } = reporter(errs), ev = (f, ...a) => g.evaluate(f, ...a), until = (f, ms = 15000) => g.waitForFunction(f, { timeout: ms, polling: 50 }).then(() => true, () => false);

const bad = (d) => { try { cleanWorld(d); return false; } catch { return true; } };
T('rejects damaged files', [null, {}, { edits: 5 }, { ...old, edits: '%%%' }, { ...old, edits: btoa('\x05\x01') }, { ...old, edits: btoa('\x01\x01\x01\x01\x00\xff\xff\xff\xff\x0f\x01') }, { ...old, edits: btoa('\x01\x01\x01\x01\x00\x01\xfe') }].every(bad)); T('rejects files from a newer version', bad({ ...old, v: 99 }));
{ const c = cleanWorld({ ...old, name: '<img src=x onerror=alert(1)>', thumb: 'javascript:1', pos: ['a', NaN, 1e99], bar: [999, -1, 4], awake: [1, 1, 99], evil: 1 }); T('cleans hostile fields', c.thumb === '' && c.pos.every(Number.isFinite) && c.bar.join() === '4' && c.awake.join() === '1' && !('evil' in c)); }
T('edits survive encoding', JSON.stringify([...decodeEdits(encodeEdits(edits))].map(([k, m]) => [k, [...m]])) === JSON.stringify([...edits].map(([k, m]) => [k, [...m].sort((p, q) => p[0] - q[0])])));

const slots = () => ev(() => [0, 1, 2, 3, 4].map((i) => { const s = localStorage.getItem('aetheria.world.' + i); return s ? JSON.parse(s).seed : null; }));
T('old save becomes the first world, original kept', (await slots())[0] === 'old-world' && await ev(() => !!localStorage.getItem('aetheria.save.v1'))); T('title offers to continue it', await ev(() => /old-world/.test(document.getElementById('cont').textContent)));
await ev(() => { AETHERIA.noLock = true; document.getElementById('cont').click(); }); await until(() => AETHERIA.playing); T('old world opens with its edits, sky and layout', await ev(() => { const A = AETHERIA, m = [...A.world.edits.values()][0]; return m?.size === 3 && A.phase.index === 2 && A.marks.awake.size === 2 && A.world.genVersion === 1 && A.mode === 'creative'; }));
const first = await ev(() => localStorage.getItem('aetheria.world.0'));

const home = async () => { await g.goto(g.url()); await ready(g); await ev(() => { AETHERIA.noLock = true; }); };
for (let i = 1; i <= 4; i++) { await home(); await ev((i) => { document.getElementById('seed0').value = 'new-' + i; document.getElementById(i % 2 ? 'free' : 'play').click(); }, i); await until(() => AETHERIA.playing); await ev(() => { AETHERIA.save.dirty = true; AETHERIA.save.write(); }); }
const s = await slots(); T('new worlds fill free places and overwrite nothing', s.join() === 'old-world,new-1,new-2,new-3,new-4', s.join());
await home(); await ev(() => { document.getElementById('seed0').value = 'sixth'; document.getElementById('free').click(); }); await wait(200); T('a sixth world is refused with an explanation', await ev(() => !AETHERIA.playing && /places are taken/.test(document.getElementById('titlenote').textContent)) && (await slots()).join() === s.join());
await ev(() => document.getElementById('worlds').click()); await wait(250); T('world list shows all five', await ev(() => document.querySelectorAll('.world:not(.empty)').length) === 5); await g.screenshot({ path: 'out/worlds.jpg', type: 'jpeg', quality: 88 });
await ev(() => document.querySelectorAll('.world .del')[4].click()); await wait(50); T('removing asks first', (await slots())[4] === 'new-4'); await ev(() => document.querySelectorAll('.world .del')[4].click()); await wait(100); T('second click removes only that world', (await slots()).join() === 'old-world,new-1,new-2,new-3,');
T('the first world was changed only by playing it', JSON.parse(first).edits === JSON.parse(await ev(() => localStorage.getItem('aetheria.world.0'))).edits);
writeFileSync('out/friend.json', JSON.stringify({ ...old, v: 2, gen: 2, mode: 'creative', name: 'From a friend' })); writeFileSync('out/junk.json', 'hello'); const file = await g.$('#file');
await file.uploadFile('out/junk.json'); await wait(400); T('a wrong file is refused politely', await ev(() => /not an Aetheria world/.test(document.getElementById('titlenote').textContent))); await file.uploadFile('out/friend.json'); T('a shared world opens', await until(() => AETHERIA.playing && AETHERIA.save.name === 'From a friend' && AETHERIA.world.edits.size === 1)); await wait(300); T('and takes the free place', (await slots())[4] === 'old-world');

// position is saved without editing anything
await ev(() => { AETHERIA.player.teleport(20.5, 90, 110.5); AETHERIA.player.fly = true; AETHERIA.save.timer = 31; }); await wait(500); T('autosave keeps position and a picture', await ev(() => { const d = JSON.parse(localStorage.getItem('aetheria.world.4')); return Math.abs(d.pos[0] - 20.5) < .5 && d.thumb.startsWith('data:image/jpeg'); }));

// visible-cursor mouse style
await ev(() => { AETHERIA.setMouse('free'); AETHERIA.player.fly = false; AETHERIA.player.teleport(12.5, 75.1, 110.5); AETHERIA.player.pitch = -.5; AETHERIA.player.yaw = 0; }); await wait(700); await g.mouse.move(400, 500); await wait(120); const a = await ev(() => ({ ...AETHERIA.tools.hit })); await g.mouse.move(900, 500); await wait(120); const c = await ev(() => ({ ...AETHERIA.tools.hit, yaw: AETHERIA.player.yaw }));
T('free cursor points without turning', a.hit && c.hit && a.x < c.x && c.yaw === 0, `${a.x} ${c.x}`); await g.mouse.down({ button: 'right' }); await g.mouse.move(1000, 520, { steps: 6 }); await g.mouse.up({ button: 'right' }); await wait(80); T('hold right and drag looks', await ev(() => AETHERIA.player.yaw) < -.05);
await g.mouse.move(640, 420); await wait(150); const h = await ev(() => ({ ...AETHERIA.tools.hit })); await g.mouse.click(640, 420, { button: 'right' }); await wait(150); T('short right click places', await ev((h) => AETHERIA.selected() !== h.id && [[h.x + h.nx, h.y + h.ny, h.z + h.nz], [h.x, h.y, h.z]].some((c) => AETHERIA.world.get(...c) === AETHERIA.selected()), h)); // plants are replaced where they stand
await g.keyboard.press('Escape'); await wait(150); T('Esc opens the menu', await ev(() => AETHERIA.ui.open === 'menu')); await g.screenshot({ path: 'out/menu.jpg', type: 'jpeg', quality: 88 }); await g.keyboard.press('Escape'); await wait(100); T('Esc closes it', await ev(() => AETHERIA.ui.open === ''));
// captured mouse: waiting for the browser must never look like a frozen camera
await ev(() => { AETHERIA.noLock = false; AETHERIA.setMouse('lock'); document.exitPointerLock(); }); await wait(250); await ev(() => { if (AETHERIA.ui.open) { AETHERIA.ui.show(''); AETHERIA.paused = false; } }); await wait(150); T('says "Click to continue" while the mouse is not captured', await ev(() => !document.getElementById('grab').hidden || document.pointerLockElement === AETHERIA.canvas));
finish(); await b.close();
