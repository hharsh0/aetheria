// Frame times in Journey, including the heaviest moments. node tests/perf-journey.mjs High,Ultra
import { open, playing, wait } from './lib.mjs';
const { b, g, errs } = await open('', [1920, 1080]), ev = (f, ...a) => g.evaluate(f, ...a);
await ev(() => { const A = AETHERIA; A.noLock = true; document.getElementById('play').click(); let last = 0; window.D = []; const T = A.tick.bind(A); A.tick = (dt, now) => { T(dt, now); if (last) D.push(now - last); last = now; }; window.rep = () => { const s = [...D].sort((x, y) => x - y), o = `${(1000 * s.length / s.reduce((x, y) => x + y, 0)).toFixed(1)} fps, p99 ${s[s.length * .99 | 0].toFixed(1)} ms, long ${s.filter((d) => d > 25).length}/${s.length}, draw calls ${A.engine.callsAll}, scale ${A.engine.scale.toFixed(2)}`; D.length = 0; return o; }; }); await playing(g);
for (const q of (process.argv[2] || 'High,Ultra').split(',')) {
  await ev((q) => { const A = AETHERIA; A.setQuality(q); A.player.teleport(12.5, 75.1, 110.5); A.player.yaw = 0; A.player.pitch = -.03; const J = A.journey; J.solved.clear(); J.weaves.length = 0; A.marks.awake.clear(); J.fronts.fill(0); J.fade = 1e4; J.flag.opened = true; }, q); await wait(3000); await ev(() => rep()); await wait(2500); console.log(q.padEnd(12), 'grey  ', await ev(() => rep()));
  await ev(() => { const J = AETHERIA.journey; for (const k of ['melody', 'pillar', 'hoops']) J.solve(k); AETHERIA.marks.awaken(1); }); await wait(9000); console.log(''.padEnd(12), 'healing', await ev(() => rep()));
}
console.log([...new Set(errs)].join('\n')); await b.close();
