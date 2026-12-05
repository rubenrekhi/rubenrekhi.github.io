import fs from 'node:fs';
import { launch, open, rec, snap, URL0 } from './lib-final.mjs';
const b = await launch();
const which = process.argv[2] || 'all';
if (which === 'all' || which === 'x2') {
  const { page, errors } = await open(b, { w: 400, h: 225, play: true });
  const t0 = Date.now(); const steps = [];
  const mark = (s) => steps.push(`${Math.round((Date.now() - t0) / 1000)}s ${s}`);
  await page.evaluate(() => { const G = window.__game; window.T = { place(x, z, yaw) { G.P.x = x; G.P.z = z; G.P.vx = G.P.vz = 0; G.P.facing = yaw; G.cam.yaw = yaw; G.cam.snap = true; } }; });
  const hold = async (keys, ms) => { for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(ms); for (const k of keys.slice().reverse()) await page.keyboard.up(k); };
  mark('walk'); await hold(['KeyW'], 15000); await hold(['KeyD'], 4000); await hold(['KeyS'], 4000);
  mark('jump'); await page.keyboard.press('Space'); await page.waitForTimeout(2000);
  mark('surge'); await hold(['ShiftLeft', 'KeyW'], 15000);
  mark('punch'); for (let i = 0; i < 4; i++) { await page.evaluate(() => { const W = window.__world, G = window.__game; const p = W.folk.people.filter((q) => q.actor?.group.visible)[0]; if (p) { const nx = p.x + 0.9, nz = p.z; window.T.place(nx, nz, Math.atan2(p.x - nx, p.z - nz)); } }); await page.waitForTimeout(500); await page.keyboard.press('KeyJ'); await page.waitForTimeout(2500); }
  mark('mission (Waterloo): walk in with W+Shift then E');
  const hudDist = async () => { await page.waitForTimeout(3500); return page.evaluate(() => { const m = document.body.innerText.match(/STORY[\s\S]*?(\d+)\s*m\b/); return m ? +m[1] : null; }); };
  const probes = [[0, 0], [60, 0], [0, 60]]; const d = [];
  for (const [x, z] of probes) { await page.evaluate(({ x, z }) => window.T.place(x, z, 0), { x, z }); d.push(await hudDist()); }
  const ex = (d[0] ** 2 - d[1] ** 2 + 3600) / 120, ez = (d[0] ** 2 - d[2] ** 2 + 3600) / 120;
  mark(`entry located by HUD trilateration: ${JSON.stringify(d)} -> (${ex.toFixed(1)}, ${ez.toFixed(1)})`);
  const spot = await page.evaluate(({ ex, ez }) => { const W = window.__world; for (const R of [12, 10, 8, 14, 6]) for (let ang = 0; ang < 360; ang += 10) { const px = ex + Math.cos(ang * Math.PI / 180) * R, pz = ez + Math.sin(ang * Math.PI / 180) * R; if (Math.abs(px) > 140 || Math.abs(pz) > 100) continue; let ok = true; for (let t = 0; t <= 0.85; t += 0.05) if (W.colliders.query(px + (ex - px) * t, pz + (ez - pz) * t, 0.6).some((q) => !q.breakable)) { ok = false; break; } if (ok) return { px, pz }; } return null; }, { ex, ez });
  mark('spot ' + JSON.stringify(spot));
  if (spot) await page.evaluate(({ s, ex, ez }) => window.T.place(s.px, s.pz, Math.atan2(ex - s.px, ez - s.pz)), { s: spot, ex, ez });
  await hold(['ShiftLeft', 'KeyW'], 8000); const pre = await page.evaluate(() => document.body.innerText.match(/Mission complete[^\n]*/)?.[0] || null); mark('auto-arrival toast: ' + pre); if (!pre) { await page.keyboard.press('KeyE'); mark('pressed E at landmark'); } await page.waitForTimeout(3000);
  const m = await page.evaluate(() => ({ reading: document.getElementById('app').classList.contains('reading'), detail: document.querySelector('.pane-detail .detail')?.dataset.id || null, done: document.body.innerText.match(/(\d+)\s*\/\s*12\s*done/)?.[0] || null, toast: document.body.innerText.match(/Mission complete[^\n]*/)?.[0] || null }));
  mark('mission result ' + JSON.stringify(m)); await snap(page, 'X.2-mission-story');
  await page.evaluate(() => window.__game.readClosed?.()); await page.waitForTimeout(1500);
  mark('drive');
  await page.evaluate(() => { const W = window.__world, G = window.__game; const car = W.vehicles.cars.find((c) => c.state === 'traffic' || c.state === 'parked') || W.vehicles.cars[0]; window.T.place(car.x + 1.5, car.z + 1.5, 0); });
  await page.keyboard.press('KeyE'); await page.waitForTimeout(1500);
  const mode = await page.evaluate(() => window.__game.P.mode); mark('mode=' + mode);
  await hold(['KeyW'], 12000); await hold(['KeyW', 'KeyA'], 4000); await hold(['KeyW'], 8000); await page.keyboard.press('KeyH'); await page.keyboard.press('KeyE'); await page.waitForTimeout(1500);
  mark('N x4'); for (let i = 0; i < 4; i++) { await page.keyboard.press('KeyN'); await page.waitForTimeout(3500); }
  await snap(page, 'X.2-end'); mark('end');
  const el = Math.round((Date.now() - t0) / 1000);
  rec('X.2', errors.length === 0 && m.reading ? 'PASS' : 'FAIL', `scripted ${el} s (walk, strafe, jump, 15 s surge, 4 punches, mission Waterloo ${JSON.stringify(m)}, drive mode=${mode}, horn, N x4); console errors+warnings (swiftshader ReadPixels/GL driver noise filtered): ${errors.length} ${JSON.stringify(errors.slice(0, 3))}`, 'X.2-mission-story.png, X.2-end.png');
  console.log(steps.join('\n'));
}
if (which === 'all' || which === '81') {
  const ctx = await b.newContext({ viewport: { width: 400, height: 225 } }); const page = await ctx.newPage(); const samples = [];
  const probe = () => page.evaluate(() => ({ old: ['#timeline', '#caption', '#osd', '.pane-index'].filter((s) => document.querySelector(s)), game: !!document.querySelector('#app.game'), ready: document.documentElement.classList.contains('ready') })).catch(() => null);
  page.goto(URL0 + '?debug', { waitUntil: 'commit' }).catch(() => {});
  for (let i = 0; i < 60; i++) { await page.waitForTimeout(500); const s = await probe(); if (s) samples.push(s); if (s?.ready) break; }
  const bad = samples.filter((s) => s.old.length || !s.game);
  await snap(page, '8.1-ready');
  rec('8.1', samples.length >= 3 && !bad.length ? 'PASS' : 'FAIL', `${samples.length} DOM samples from commit to ready: legacy elements present in ${samples.filter((s) => s.old.length).length}; #app.game missing in ${samples.filter((s) => !s.game).length}`, '8.1-ready.png');
  await ctx.close();
}
if (which === 'all' || which === '88') {
  const c1 = await b.newContext({ viewport: { width: 480, height: 800 }, javaScriptEnabled: false }); const p1 = await c1.newPage(); await p1.goto(URL0); await p1.waitForTimeout(800);
  const t1 = await p1.locator('#static').innerText().catch(() => ''); const v1 = await p1.locator('#static').isVisible(); await p1.screenshot({ path: 'verify/shots-final/8.8-no-js.png' });
  const need = ['Waterloo', 'Robinhood', 'Stripe', 'Prime Intellect', 'Shopify', 'Jenna', 'Sevino', 'Blog']; const miss1 = need.filter((n) => !t1.includes(n));
  const { chromium } = (await import('node:module')).createRequire(import.meta.url)('playwright'); const b2 = await chromium.launch({ args: ['--disable-3d-apis', '--disable-gpu'] }); const c2 = await b2.newContext({ viewport: { width: 480, height: 800 } }); const p2 = await c2.newPage(); const errs = []; p2.on('pageerror', (e) => errs.push(e.message)); await p2.goto(URL0); await p2.waitForTimeout(5000);
  const t2 = await p2.locator('#static').innerText().catch(() => ''); const v2 = await p2.locator('#static').isVisible(); await p2.screenshot({ path: 'verify/shots-final/8.8-no-webgl.png' }); const miss2 = need.filter((n) => !t2.includes(n));
  rec('8.8', v1 && v2 && !miss1.length && !miss2.length && !errs.length ? 'PASS' : 'FAIL', `JS off: #static visible=${v1}, ${t1.length} chars, missing=${JSON.stringify(miss1)}; WebGL off: visible=${v2}, ${t2.length} chars, missing=${JSON.stringify(miss2)}, page errors=${errs.length}`, '8.8-no-js.png, 8.8-no-webgl.png');
  await b2.close();
}
await b.close();
