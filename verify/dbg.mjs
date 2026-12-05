import { launch, open, frames } from './lib.mjs';
const b = await launch(); const { page } = await open(b, { viewport: { width: 480, height: 270 } });
const r = await page.evaluate(async () => {
  const W = window.__world, G = window.__game, f = W.debug.folk; const out = [];
  const p = f.people[0]; const a = 1; G.P.x = p.x + Math.sin(a)*1.5; G.P.z = p.z + Math.cos(a)*1.5; G.P.facing = Math.atan2(p.x-G.P.x, p.z-G.P.z); G.cam.yaw=G.P.facing;
  await new Promise(r=>requestAnimationFrame(r));
  out.push({mode:G.P.mode, P:[G.P.x,G.P.z,G.P.facing], p:[p.x,p.z], fall:G.P.fallT, rigged:f.rigged, vis:p.actor?.group.visible});
  const h = f.hit(G.P.x, G.P.z, G.P.facing); out.push({h:!!h}); return out; });
console.log(JSON.stringify(r)); await b.close();
