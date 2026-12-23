// Plays the story for real: every puzzle must be unsolved before we act and solved by ordinary play.
import { open, ready, reporter, wait } from './lib.mjs';
// node tests/journey.mjs [1|2|3] [seed]: 1 first three puzzles, 2 healing and the Sanctuary, 3 feathers and saving
const part = +(process.argv[2] || 1), seed = process.argv[3] || 'aetheria', { b, g, errs } = await open('?seed=' + seed), { T, finish } = reporter(errs), ev = (f, ...a) => g.evaluate(f, ...a);
const J = (k) => ev((k) => AETHERIA.journey.solved.has(k), k), step = () => ev(() => AETHERIA.journey.step?.id), until = (f, ms = 8000, ...a) => g.waitForFunction(f, { timeout: ms, polling: 40 }, ...a).then(() => true, () => false);
const go = (x, y, z, yaw = 0, pitch = 0) => ev((x, y, z, yaw, pitch) => { const P = AETHERIA.player; P.teleport(x, y, z); P.yaw = yaw; P.pitch = pitch; }, x, y, z, yaw, pitch);
const face = (x, y, z) => ev((x, y, z) => { const P = AETHERIA.player, dx = x - P.eye.x, dy = y - P.eye.y, dz = z - P.eye.z; P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(dy, Math.hypot(dx, dz)); }, x, y, z);

await ev(() => { AETHERIA.noLock = true; document.getElementById('play').click(); }); await wait(500);
if (part === 1) {
T('starts in journey mode', await ev(() => AETHERIA.mode === 'journey' && !!AETHERIA.journey)); T('nothing solved yet', await ev(() => !AETHERIA.journey.solved.size && !AETHERIA.marks.awake.size));
T('locked: tools, skies, flight', await ev(() => { const A = AETHERIA; A.tools.setMode(5); A.setPhase(3); A.toggleFlight(); return A.tools.mode === 0 && A.phase.index === 0 && !A.player.fly; }));
await g.mouse.move(700, 450); await g.mouse.move(1000, 430, { steps: 8 }); await wait(200); T('step: look', await step() === 'move', await step());
await ev(() => { AETHERIA.player.yaw = 0; }); await g.keyboard.down('KeyW'); await until(() => AETHERIA.player.pos.z < 101); T('step: move', await step() === 'path', await step());
await until(() => AETHERIA.player.pos.z < 90.5, 6000); await g.keyboard.up('KeyW'); T('walked down the steps to the first feather', await ev(() => AETHERIA.journey.feathers.has(0)), await ev(() => JSON.stringify(AETHERIA.player.pos)));

// melody: a wrong order first, then the right one, ringing chimes by looking at them and pressing E
const ring = async (k) => { const c = [[3, 66, 79], [8, 66, 77], [13, 66, 79]][k]; await go(c[0] + .5, 65.02, c[2] + 3.5); await wait(60); await face(c[0] + .5, c[1] + .5, c[2] + .5); await wait(80); await g.keyboard.press('KeyE'); await wait(120); };
await go(8.5, 65.02, 86); await wait(500); T('the melody plays by itself', await ev(() => !!AETHERIA.journey.play)); const tune = await ev(() => AETHERIA.journey.tune);
for (const k of [...tune].reverse()) await ring(k); T('wrong order does not solve it', !(await J('melody'))); for (const k of tune) await ring(k); T('right order solves it', await J('melody'));
await until(() => !AETHERIA.journey.weaves.length, 15000); T('the bare tree blossoms', await ev(() => { let n = 0; for (const m of AETHERIA.world.edits.values()) for (const v of m.values()) if (v === AETHERIA.__B.SAKURA_LEAVES) n++; return n > 200; }));

// glide from the terrace
await go(12.5, 75.1, 114.5, Math.PI, 0); await wait(200); await g.keyboard.down('KeyW'); await g.keyboard.press('Space'); await g.keyboard.down('Space'); const gl = await until(() => AETHERIA.player.glide, 3500); await until(() => AETHERIA.journey.flag.glide, 3000); await g.keyboard.up('Space'); await g.keyboard.up('KeyW'); T('gliding is unlocked and learned', gl);

// pillar: protected, then climbed by placing blocks under your feet
await go(-3.5, 67.02, 126.5); await wait(400); T('story structures cannot be broken', await ev(() => !AETHERIA.world.set(-6, 70, 126, 0) && AETHERIA.world.get(-6, 70, 126) !== 0));
await face(-5.01, 78.6, 126.5); await wait(100); await g.keyboard.press('KeyE'); await wait(100); T('the high chime is out of reach from the ground', !(await J('pillar')));
await ev(() => { AETHERIA.player.pitch = -1.55; }); for (let i = 0; i < 8 && !(await J('pillar')); i++) { await ev(() => { AETHERIA.player.pitch = -1.55; }); await g.keyboard.press('Space'); await wait(250); await g.mouse.click(1000, 430, { button: 'right' }); await wait(450); if (i > 2) { await face(-5.01, 78.6, 126.5); await wait(90); await g.keyboard.press('KeyE'); await wait(90); } }
T('building up to it works', await J('pillar'), 'height ' + await ev(() => AETHERIA.player.pos.y.toFixed(1)));

// hoops: a simple pilot that only steers and holds Space
await go(-8.5, 64.05, 155.5, 0, 0); await wait(400); let best = 0;
for (let t = 0; t < 2 && !(await J('hoops')); t++) { await g.keyboard.press('KeyR'); await wait(250); /* R lines you up with the geyser */ await g.keyboard.down('KeyW'); await until(() => AETHERIA.player.vel.y > 10, 3000); await g.keyboard.down('Space'); const t0 = Date.now();
  while (Date.now() - t0 < 9000 && !(await J('hoops'))) { const n = await ev(() => { const A = AETHERIA, P = A.player, H = [[0.5, 76.6, 153], [7, 75.6, 154], [13.5, 74.6, 153.3], [19.5, 73.5, 151.6], [25.5, 72.4, 149], [31, 71.3, 146]], h = H.find((q, k) => !A.journey.lit.has(k) && q[0] > P.pos.x - 1) || H[5]; P.yaw = Math.atan2(-(h[0] - P.pos.x), -(h[2] - P.pos.z)); P.pitch = Math.max(-.6, Math.min(.2, (h[1] - P.pos.y - 1.2) * .12)); return [A.journey.lit.size, P.ground, P.pos.x > 33.5]; }); best = Math.max(best, n[0]); if ((n[1] && Date.now() - t0 > 2500) || n[2]) break; await wait(16); }
  await g.keyboard.up('Space'); await g.keyboard.up('KeyW'); }
T('six hoops can be flown', await J('hoops'), best + ' lit');

}
const wake = async (i) => { const s = await ev((i) => ({ ...AETHERIA.marks.stones[i] }), i); await go(s.x + 2.8, s.y - 1.9, s.z + 2.8); await wait(500); await g.keyboard.press('KeyE'); await wait(200); return ev((i) => AETHERIA.marks.awake.has(i), i); };
if (part === 2) {
await ev(() => { for (const k of ['melody', 'pillar', 'hoops']) AETHERIA.journey.solve(k); }); await wait(1500);
T('an unfinished island cannot be woken', !(await wake(0))); T('Sakura wakes', await wake(1));
T('colour spreads', await until(() => AETHERIA.journey.lifeAt(12, 122) > .9 && AETHERIA.journey.lifeAt(0, 0) < .4, 9000)); T('the bridge mends itself', await until(() => !AETHERIA.journey.weaves.length && AETHERIA.world.get(6, 60, 58) + AETHERIA.world.get(6, 59, 58) + AETHERIA.world.get(6, 58, 58) + AETHERIA.world.get(7, 58, 58) > 0, 25000), await step());
await go(10.5, 67, 66.5, 0, 0); await wait(400); T('step: cross', await step() === 'cross', await step());
{ await g.keyboard.down('KeyW'); await g.keyboard.down('ShiftLeft'); const P = [.7, .6, .5, .4, .3, .2, .1, 0].map((t) => { const s = Math.sin(t * Math.PI) * 2.09; return [2 + 8 * t - .982 * s, 37 + 41 * t + .192 * s]; }).concat([[2, 28]]); /* the deck's own curve, builders.js skyBridge */ const ok = await ev(async (P) => { const A = AETHERIA, p = A.player; let i = 0; const t0 = performance.now(); while (performance.now() - t0 < 14000 && i < P.length) { const [x, z] = P[i], dx = x + .5 - p.pos.x, dz = z + .5 - p.pos.z; if (Math.hypot(dx, dz) < 1.6) i++; p.yaw = Math.atan2(-dx, -dz); if (p.rescue > 0) return 'fell'; await new Promise((r) => setTimeout(r, 16)); } return i === P.length ? 'crossed' : 'stuck at ' + JSON.stringify(p.pos); }, P); await g.keyboard.up('KeyW'); await g.keyboard.up('ShiftLeft'); T('the bridge can be walked', ok === 'crossed', ok); }
T('step: rings', await step() === 'rings', await step());
const turn = async (i) => { const c = [[-7, 70, 9], [0, 70, 11], [7, 70, 9]][i]; await go(c[0] + .5, 68.02, c[2] + 3.5); await wait(150); await face(c[0] + .5, c[1] + .5, c[2] + .5); await wait(90); await g.keyboard.press('KeyE'); await wait(120); };
for (const i of [2, 1, 0]) await turn(i); T('rings are not solved too early', !(await J('rings')), await ev(() => AETHERIA.journey.rings + '')); await turn(0); T('rings solved in four turns', await until(() => AETHERIA.journey.solved.has('rings'), 3000));
T('Sanctuary wakes', await wake(0)); T('sculptor unlocked, meteor still locked', await ev(() => AETHERIA.hasTool(1) && !AETHERIA.hasTool(5))); T('story complete for now', await until(() => AETHERIA.journey.step === null && AETHERIA.journey.flag.told, 3000));
await wait(300); await g.keyboard.press('KeyJ'); await wait(400); T('star chart opens', await ev(() => !document.getElementById('journal').hidden && document.querySelectorAll('.isle').length === 7)); await g.screenshot({ path: 'out/chart.jpg', type: 'jpeg', quality: 88 }); await g.keyboard.press('KeyJ');

}
if (part === 3) {
await ev(() => { const J = AETHERIA.journey; for (const k of ['melody', 'pillar', 'hoops', 'rings']) J.solve(k); AETHERIA.marks.awaken(1); AETHERIA.marks.awaken(0); });
// every feather is really there and collectable
T('all ten feathers can be collected', await ev(async () => { const A = AETHERIA, J = A.journey, miss = []; for (let i = 0; i < J.spots.length; i++) { if (J.feathers.has(i)) continue; const s = J.spots[i]; A.player.teleport(s[0], s[1] - .8, s[2]); const t = performance.now(); while (!J.feathers.has(i) && performance.now() - t < 4000) await new Promise((r) => setTimeout(r, 30)); if (!J.feathers.has(i)) miss.push(i); } return miss.join() || 'ok'; }) === 'ok'); T('four flaps from ten feathers', await ev(() => AETHERIA.player.maxFlaps) === 4);
// save, reload the page, continue
const before = await ev(() => { AETHERIA.save.write(); return JSON.stringify([[...AETHERIA.journey.solved], [...AETHERIA.journey.feathers], [...AETHERIA.journey.known], [...AETHERIA.marks.awake]]); });
await g.goto(g.url().replace(/\?.*/, '')); await ready(g); await ev(() => { AETHERIA.noLock = true; document.getElementById('cont').click(); }); await until(() => AETHERIA.playing && AETHERIA.journey, 12000);
T('progress survives closing the page', before === await ev(() => JSON.stringify([[...AETHERIA.journey.solved], [...AETHERIA.journey.feathers], [...AETHERIA.journey.known], [...AETHERIA.marks.awake]])));
}
console.log('playtest notes', await ev(() => AETHERIA.journey.log.length), 'entries'); finish(); await b.close();
