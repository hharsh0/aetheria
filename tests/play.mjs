import {open,playing,reporter,wait} from './lib.mjs';
const {b,g,errs}=await open(); const {T,finish}=reporter(errs);
await g.evaluate(()=>{const A=AETHERIA;A.noLock=true;document.getElementById('free').click();A.phase.auto=false;window.S=(f)=>f(A,A.player,A.world,A.tools)}); await playing(g); await wait(500);
const ev=(f,...a)=>g.evaluate(f,...a);
const st=()=>ev(()=>{const p=AETHERIA.player;return {x:p.pos.x,y:p.pos.y,z:p.pos.z,g:p.ground,fly:p.fly,glide:p.glide}});
const s0=await st(); T('spawn on ground, not in terrain',s0.g&&!(await ev(()=>AETHERIA.player.blocked(AETHERIA.player.pos.x,AETHERIA.player.pos.y,AETHERIA.player.pos.z))),JSON.stringify(s0));
await g.keyboard.down('KeyS');await wait(700);await g.keyboard.up('KeyS'); const s1=await st(); T('walk',Math.hypot(s1.x-s0.x,s1.z-s0.z)>1.5,(s1.z-s0.z).toFixed(2));
await g.keyboard.press('Space'); await wait(160); const s2=await st(); T('jump',s2.y>s1.y+.4,(s2.y-s1.y).toFixed(2)); await wait(900);
await g.keyboard.press('Space');await wait(60);await g.keyboard.press('Space');await wait(100); T('double-tap flight',(await st()).fly); await g.keyboard.down('Space');await wait(900);await g.keyboard.up('Space'); const s3=await st(); T('fly up',s3.y>s2.y+4,s3.y.toFixed(1));
await wait(300);await g.keyboard.press('Space');await wait(60);await g.keyboard.press('Space');await wait(80);T('flight off',!(await st()).fly); await g.keyboard.down('Space');await wait(700);const s4=await st();T('astral glide',s4.glide,JSON.stringify(s4));await g.keyboard.up('Space');await wait(1800);
// break + place with mouse
await ev(()=>{const A=AETHERIA,P=A.player;P.teleport(12.5,75.02,108.5);P.pitch=-1.2;P.yaw=0}); await wait(400); const h=await ev(()=>({...AETHERIA.tools.hit})); T('raycast hits ground',h.hit,JSON.stringify(h));
await g.mouse.move(800,450);await g.mouse.down();await wait(700);await g.mouse.up(); T('hold to break',(await ev((h)=>AETHERIA.world.get(h.x,h.y,h.z),h))!==h.id,'debris '+await ev(()=>AETHERIA.fx.dc));
await ev(()=>AETHERIA.pick(1)); const h2=await ev(()=>({...AETHERIA.tools.hit})); await g.mouse.click(800,450,{button:'right'}); await wait(150); T('place block',(await ev((h)=>AETHERIA.world.get(h.x+h.nx,h.y+h.ny,h.z+h.nz),h2))===await ev(()=>AETHERIA.selected()));
// cannot place inside own body
await ev(()=>{AETHERIA.player.pitch=-1.55}); await wait(100); const c=await ev(()=>{const A=AETHERIA,P=A.player,x=Math.floor(P.pos.x),y=Math.floor(P.pos.y),z=Math.floor(P.pos.z);return [x,y,z,A.world.get(x,y,z)]}); await g.mouse.click(800,450,{button:'right'}); await wait(120); T('no placement inside player',(await ev((c)=>AETHERIA.world.get(c[0],c[1],c[2]),c))===c[3]);
// raycast fuzz against brute-force march
T('DDA matches fine march at 4000 random angles',await ev(()=>{const A=AETHERIA,w=A.world,o={x:12.37,y:77.61,z:104.2};let bad=0;const h=A.tools.hit.constructor===Object?{hit:false}:{};const V=A.player.dir.constructor,keep=A.player.dir.clone();
 const rc=(d)=>{const P=A.player,e=P.eye.clone(),pd=P.dir.clone();P.eye.copy(o);P.dir.copy(d);const m=A.tools.mode;return [P,e,pd]};
 for(let i=0;i<4000;i++){const d=new V(Math.random()*2-1,Math.random()*2-1,Math.random()*2-1).normalize();if(i%50===0)d.set([1,0,0][i%3],[0,-1,0][i%3],[0,0,1][i%3]).normalize();if(!d.lengthSq())continue;A.__rc(w,o,d,40,h);let t=0,f=null;for(;t<40;t+=.004){const x=Math.floor(o.x+d.x*t),y=Math.floor(o.y+d.y*t),z=Math.floor(o.z+d.z*t),id=w.get(x,y,z);if(id&&!A.__fl[id]&&id!==A.__B.PORTAL){f=t;break}}if((f===null)!==!h.hit&&!(h.hit&&h.t>39.9))bad++;else if(f!==null&&h.t>f+.01)bad++;}return bad<=2}).catch(e=>String(e).slice(0,200)));
// stepping up
T('auto step-up',await ev(async()=>{const A=AETHERIA,P=A.player,w=A.world;for(let x=30;x<40;x++)for(let z=-2;z<=2;z++){for(let y=100;y<106;y++)w.set(x-20,y,z+106,0);w.set(x-20,100+Math.max(0,x-34),z+106,A.__B.MARBLE)}P.teleport(11.5,101.05,106.5);P.fly=false;P.yaw=-Math.PI/2;A.keys.KeyW=true;await new Promise(r=>setTimeout(r,1500));A.keys.KeyW=false;return P.pos.y>104||P.pos.x>18}));
// void rescue
await ev(()=>{const P=AETHERIA.player;P.teleport(12.5,75.02,106.5)}); await wait(500); await ev(()=>{const P=AETHERIA.player;P.pos.set(-60,9,190);}); await wait(1000); const r1=await ev(()=>AETHERIA.player.rescue); await wait(2600); const s6=await st(); T('void rescue returns to last ground',r1>0&&Math.hypot(s6.x-12.5,s6.z-106.5)<4,JSON.stringify(s6));
finish(); await b.close();
