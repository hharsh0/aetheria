import {open,wait} from './lib.mjs';
// name,phase,x,y,z,yaw,pitch
const ALL={
 hero:[0,12.5,68.6,101.5,.03,.03], over:[1,60,125,190,.35,-.42], temple:[0,30,92,62,.45,-.3], sun:[1,190,85,40,.75,-.25], crystal:[4,-75,80,-10,.85,-.05],
 forge:[3,-95,85,150,.7,-.3], frost:[4,60,105,-105,.6,-.35], aur:[4,-10,82,40,2.6,.25], under:[1,35,62.2,79,.6,.15], portal:[4,-18,68,116,0.0,.0], storm2:[2,60,80,60,.9,-.12], cave:[4,150,50,140,.2,-.05], ecl:[3,20,90,70,-.25,.12], hollow:[1,150,50,130,.5,.05], monsoon:[2,12.5,74,108,.03,-.05], eclipse:[3,12.5,74,108,.03,.12], astral:[4,12.5,74,108,.03,.12], zen:[1,12.5,74,108,.03,-.02],
};
const names=(process.argv[2]||Object.keys(ALL).join()).split(','), tag=process.argv[3]||'';
const {b,g,errs}=await open(); await g.evaluate(()=>{const A=AETHERIA;A.noLock=true;A.begin();A.phase.auto=false;A.ui.hud(false);A.player.fly=true;A.engine.dynamic=false;A.engine.scale=A.engine.maxScale;A.engine.resize()});
await wait(900);
for(const n of names){const v=ALL[n]; await g.evaluate((v)=>{const A=AETHERIA,P=A.player;A.ui.hud(false);A.phase.set(v[0],.05);P.teleport(v[1],v[2],v[3]);P.yaw=v[4];P.pitch=v[5];P.fly=true},v);
 await g.waitForFunction(()=>AETHERIA.world.pending===0&&AETHERIA.world.results.length===0,{timeout:9000,polling:50}).catch(()=>errs.push('pend '+n)); await wait(500);
 const s=await g.evaluate(()=>{const e=AETHERIA.engine;return [e.calls,e.callsAll,Math.round(e.tris/1000)+'k',e.ms.toFixed(1)].join(' ')}); await g.screenshot({path:`out/${n}${tag}.jpg`,type:'jpeg',quality:82}); console.log(n,s);}
console.log([...new Set(errs)].slice(0,8).join('\n')); await b.close();
