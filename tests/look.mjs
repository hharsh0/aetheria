// Screenshots for reviewing by eye: node tests/look.mjs title,open,melody,...
import { open, wait } from './lib.mjs';
const { b, g, errs } = await open(), ev = (f, ...a) => g.evaluate(f, ...a), shot = (n) => g.screenshot({ path: `out/j-${n}.jpg`, type: 'jpeg', quality: 86 });
const go = async (x, y, z, yaw, pitch, ms = 700) => { await ev((x, y, z, yaw, pitch) => { const P = AETHERIA.player; P.teleport(x, y, z); P.yaw = yaw; P.pitch = pitch; P.fly = false; }, x, y, z, yaw, pitch); await wait(ms); };
await wait(600); await shot('title');
await ev(() => { AETHERIA.noLock = true; document.getElementById('play').click(); }); await wait(2600); await shot('wave'); await wait(5500); await shot('grey');
await go(12.5, 65.1, 89.5, .15, .05, 1800); await shot('melody');
await ev(() => AETHERIA.journey.solve('melody')); await wait(4500); await shot('bloom');
await go(-6, 67.1, 134, .05, .25); await shot('pillar'); await go(-13, 64.1, 153, -1.5, .2); await shot('hoops');
await go(5, 71, 21, 0, .2); await shot('rings');
await ev(() => { const J = AETHERIA.journey; J.solve('pillar'); J.solve('hoops'); }); const s = await ev(() => AETHERIA.marks.stones[1]); await go(s.x - 3.2, s.y - 1.9, s.z + 3.6, -.7, .1); await ev(() => AETHERIA.interact()); await wait(3000); await shot('heal'); await go(12.5, 76, 112, .02, -.05, 6000); await shot('healed');
console.log([...new Set(errs)].join('\n'), await ev(() => JSON.stringify({ step: AETHERIA.journey.step?.id, calls: AETHERIA.engine.callsAll, sh: window.__shaderErrors }))); await b.close();
