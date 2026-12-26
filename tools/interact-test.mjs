// End-to-end checks for the game, with real pointer and keyboard input.
// Usage: node tools/interact-test.mjs [url]   (against `npm run preview` or the dev server)
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const url = process.argv[2] || 'http://127.0.0.1:4173/';
const GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args: GL });
let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!cond) failures++;
};

async function open(ctxOpts, { path = '' } = {}) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url + (path || '?debug'));
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 90000 });
  return { page, ctx, errors };
}

// ---------------------------------------------------------------- the first paint
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'commit' });
  await page.waitForSelector('#app');
  const early = await page.evaluate(() => ({
    game: document.getElementById('app').classList.contains('game'),
    old: !!document.querySelector('#timeline, #caption, #osd, .pane-index'),
    panel: getComputedStyle(document.getElementById('panel')).display,
  }));
  ok(early.game, '#app is in game mode from the first paint');
  ok(!early.old, 'the old timeline UI is not in the page at all');
  ok(early.panel === 'none', 'the story panel is hidden before the game starts');
  await ctx.close();
}

// ---------------------------------------------------------------- desktop
{
  const { page, ctx, errors } = await open({ viewport: { width: 1440, height: 900 } });
  ok(await page.$eval('#start-card', (c) => getComputedStyle(c).display !== 'none'), 'the title screen shows the Play button');
  ok(await page.$eval('#panel', (p) => getComputedStyle(p).display === 'none'), 'no story panel on the title screen');

  await page.click('#play-game', { noWaitAfter: true, timeout: 90000 });
  await page.waitForFunction(() => document.getElementById('app').classList.contains('playing'), null, { timeout: 30000 });
  ok(true, 'Play starts the game');
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  const pos = () => page.evaluate(() => [window.__game.P.x, 0, window.__game.P.z]);
  const p0 = await pos();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(4000);
  await page.keyboard.up('KeyW');
  const p1 = await pos();
  ok(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 0.2, 'W moves the player');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- the mouse looks around and punches
{
  const { page, ctx, errors } = await open({ viewport: { width: 640, height: 400 }, reducedMotion: 'reduce' });
  const get = (fn) => page.evaluate(fn);
  const until = (fn) => page.waitForFunction(fn, null, { timeout: 60000 }).then(() => true, () => false);
  await page.click('#play-game', { noWaitAfter: true, timeout: 90000 });
  await until(() => window.__game?.active);
  if (process.env.SHOTS) await page.waitForTimeout(4000), await page.screenshot({ path: `${process.env.SHOTS}/playing.png` });
  ok(await until(() => document.pointerLockElement?.id === 'scene'), 'Play captures the mouse');

  // turning: right is clockwise (yaw falls), up tilts the view above the horizon
  await page.mouse.move(100, 200);
  const c0 = await get(() => ({ yaw: window.__game.cam.yaw, pitch: window.__game.cam.pitch }));
  await page.mouse.move(300, 200, { steps: 4 });
  const c1 = await get(() => ({ yaw: window.__game.cam.yaw, pitch: window.__game.cam.pitch }));
  ok(c1.yaw < c0.yaw - 0.2, `moving the mouse right turns the view right, no button held (${(c1.yaw - c0.yaw).toFixed(2)})`);
  await page.mouse.move(300, 10, { steps: 4 });
  const c2 = await get(() => window.__game.cam.pitch);
  ok(c2 < c1.pitch - 0.2, `moving it up looks up (${c1.pitch.toFixed(2)} to ${c2.toFixed(2)})`);
  await page.mouse.move(300, 200, { steps: 4 });

  // WASD follows the view, and strafing leaves the view alone
  for (const [key, turn] of [['KeyW', 0], ['KeyD', -Math.PI / 2], ['KeyS', Math.PI], ['KeyA', Math.PI / 2]]) {
    // an open stretch of road, looking somewhere new
    await get(() => { const { P, cam } = window.__game; P.x = window.__spot?.x ?? P.x; P.z = window.__spot?.z ?? P.z; window.__spot = { x: P.x, z: P.z }; P.vx = P.vz = 0; });
    const yaw = await get(() => window.__game.cam.yaw);
    await page.keyboard.down(key);
    await until(() => Math.hypot(window.__game.P.vx, window.__game.P.vz) > 3);
    const v = await get(() => ({ dir: Math.atan2(window.__game.P.vx, window.__game.P.vz), yaw: window.__game.cam.yaw }));
    await page.keyboard.up(key);
    const off = Math.abs(Math.atan2(Math.sin(v.dir - yaw - turn), Math.cos(v.dir - yaw - turn)));
    ok(off < 0.35 && v.yaw === yaw, `${key} moves relative to the view, which stays put (off by ${off.toFixed(2)})`);
  }

  // punching: left button only, toward the view, and it never sets a waypoint
  const target = () => page.$eval('.hud-m-title', (t) => t.textContent);
  const t0 = await target();
  await get(() => {
    const f = window.__world.folk;
    const hit = f.hit.bind(f);
    window.__hits = [];
    f.hit = (x, z, facing, ...r) => (window.__hits.push(Math.cos(facing - window.__game.cam.yaw)), hit(x, z, facing, ...r));
  });
  const hits = () => get(() => window.__hits.length);
  for (const k of ['KeyJ', 'KeyX']) await page.keyboard.press(k);
  await page.mouse.click(300, 200, { button: 'right' });
  await page.waitForTimeout(2500);
  ok((await hits()) === 0, 'J, X and the right button do not punch');
  await page.mouse.down();
  await page.mouse.up();
  ok(await until(() => window.__hits.length === 1 && window.__hits[0] > 0.99), 'the left button punches where he is looking');
  ok((await target()) === t0, 'and does not change the mission');

  // the cursor comes back when there is something to click, and is captured again after
  await page.keyboard.press('KeyM');
  ok(await until(() => !document.pointerLockElement && !document.querySelector('.hud-missions').hidden), 'the missions list frees the cursor');
  await page.keyboard.press('KeyM');
  ok(await until(() => document.pointerLockElement), 'closing it captures the mouse again');
  await page.keyboard.press('Escape');
  ok(await until(() => !document.pointerLockElement), 'Esc frees the cursor');
  ok(await get(() => window.__game.active), 'and that press does not leave the game');
  ok(await until(() => /Look around/.test(document.querySelector('.hud-prompt:not([hidden])')?.textContent)), 'a hint says how to go on');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/freed.png` });
  await page.mouse.click(300, 200);
  ok(await until(() => document.pointerLockElement), 'a click captures it again');
  await page.keyboard.press('KeyT');
  ok(await until(() => window.__game.reading && !document.pointerLockElement), 'T skips to the mission, and its story frees the cursor');
  await page.keyboard.press('Escape');
  ok(await until(() => !window.__game.reading && document.pointerLockElement), 'closing the story captures the mouse again');

  // driving: the cursor is free and the camera follows the car, wherever the mouse goes
  await get(() => {
    const { vehicles } = window.__world;
    const c = vehicles.cars.find((c) => c.state === 'parked') || vehicles.cars[0];
    window.__game.P.x = c.x + Math.cos(c.heading) * 2.4;
    window.__game.P.z = c.z - Math.sin(c.heading) * 2.4;
  });
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyE');
  ok(await until(() => window.__game.P.mode === 'car' && !document.pointerLockElement), 'getting in a car frees the cursor');
  const y0 = await get(() => window.__game.cam.yaw);
  await page.mouse.move(100, 200);
  await page.mouse.move(500, 120, { steps: 4 });
  await page.mouse.click(300, 200);
  await page.waitForTimeout(1500);
  ok((await get(() => window.__game.cam.yaw)) === y0 && !(await get(() => document.pointerLockElement)), 'moving or clicking the mouse does not turn the view in a car');
  // start off to the side of the car: driving brings the view back behind it
  await get(() => (window.__game.cam.yaw = window.__world.vehicles.driven.heading + 1));
  await page.keyboard.down('KeyW');
  const behind = await page.waitForFunction(() => {
    const d = window.__game.cam.yaw - window.__world.vehicles.driven.heading;
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < 0.3;
  }, null, { timeout: 40000 }).then(() => true, () => false);
  await page.keyboard.up('KeyW');
  ok(behind, 'the camera follows behind the car');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/car.png` });
  await page.keyboard.press('KeyE');
  ok(await until(() => window.__game.P.mode === 'foot' && document.pointerLockElement), 'getting out captures the mouse again');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  ok(await until(() => !window.__game.active && !document.pointerLockElement), 'Esc twice leaves the game with the cursor free');
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- reading from the title screen, without playing
for (const [name, ctxOpts] of [
  ['desktop', { viewport: { width: 1000, height: 640 } }],
  ['phone', { ...devices['iPhone 13'] }],
]) {
  const { page, ctx, errors } = await open(ctxOpts);
  const hit = (x, y) => (ctxOpts.hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  const story = () => page.evaluate(() => {
    const p = document.getElementById('panel');
    const app = document.getElementById('app');
    return {
      id: getComputedStyle(p).display !== 'none' && getComputedStyle(p).visibility === 'visible' ? p.querySelector('.detail')?.dataset.id ?? null : null,
      playing: app.classList.contains('playing'),
    };
  });
  const waitStory = (id) => page.waitForFunction((id) => (document.querySelector('#app.reading .detail')?.dataset.id ?? null) === id, id, { timeout: 30000 }).catch(() => {});
  const label = (text) => page.evaluate((text) => {
    const t = [...document.querySelectorAll('.lbl.on .lbl-t')].find((e) => e.textContent === text);
    const r = t.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, text);
  // a point on the canvas (not under a label or a card) where the pick finds this landmark, or nothing
  const spot = (id) => page.evaluate((id) => {
    for (let y = 60; y < innerHeight; y += 6) for (let x = 6; x < innerWidth; x += 6) {
      if (document.elementFromPoint(x, y)?.id === 'scene' && window.__world.pickLandmark(x, y) === id) return [x, y];
    }
    return null;
  }, id);

  await page.waitForTimeout(3000);
  await hit(...(await label('Shopify')));
  await waitStory('shopify');
  await page.waitForTimeout(3000);
  let s = await story();
  ok(s.id === 'shopify' && !s.playing, `${name}: clicking a label opens its story without starting the game (${s.id})`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  await hit(...(await spot('jenna')));
  await waitStory('jenna');
  s = await story();
  ok(s.id === 'jenna' && !s.playing, `${name}: clicking another building switches to it (${s.id})`);
  await hit(...(await spot(null)));
  await waitStory(null);
  s = await story();
  ok(s.id === null && !s.playing, `${name}: clicking away from the landmarks closes it`);
  await page.waitForTimeout(3000);
  await hit(...(await spot('jenna')));
  await waitStory('jenna');
  await page.waitForTimeout(1500);
  await hit(...(await page.$eval('#panel .close', (b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })));
  await waitStory(null);
  ok((await story()).id === null, `${name}: the close button closes it`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-title.png` });
  ok(errors.length === 0, `${name}: no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- progress starts over on reload
{
  const { page, ctx, errors } = await open({ viewport: { width: 640, height: 400 }, reducedMotion: 'reduce' });
  // what an older version of the site left behind
  await page.evaluate(() => localStorage.setItem('rr-game-v1', JSON.stringify({ done: ['waterloo', 'jenna'], squares: [0, 1], secrets: ['car'], active: 'shopify' })));
  const play = async () => {
    await page.reload();
    await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 90000 });
    await page.evaluate(() => document.getElementById('play-game').click());
    await page.waitForFunction(() => window.__game?.active, null, { timeout: 90000 });
  };
  const counts = () => page.evaluate(() => [...document.querySelectorAll('#app [title]')].map((e) => e.title).filter((t) => /^\d+ of \d+ (missions|secrets)/.test(t)).map((t) => parseInt(t, 10)).join());
  await play();
  ok((await counts()) === '0,0', `progress saved by older versions is ignored (${await counts()})`);
  await page.evaluate(() => window.__game.skip());
  await page.waitForFunction(() => window.__game.reading, null, { timeout: 60000 });
  const first = await page.evaluate(() => window.__game.reading);
  ok((await counts()) === '1,0', `finishing a mission counts (${await counts()})`);
  await play();
  ok((await counts()) === '0,0', `a reload resets the progress (${await counts()})`);
  await page.evaluate(() => window.__game.skip());
  await page.waitForFunction(() => window.__game.reading, null, { timeout: 60000 });
  ok((await page.evaluate(() => window.__game.reading)) === first, `the story starts from the first mission again (${first})`);
  ok((await page.evaluate(() => localStorage.getItem('rr-game-v1'))) === null, 'no progress is left in storage');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// ---------------------------------------------------------------- arriving at a mission shows its story
{
  const { page, ctx, errors } = await open({ viewport: { width: 1440, height: 900 } }, { path: '?debug#prime' });
  await page.waitForFunction(() => document.getElementById('app').classList.contains('reading'), null, { timeout: 30000 }).catch(() => {});
  const id = await page.$eval('.pane-detail .detail', (d) => d.dataset.id).catch(() => null);
  ok(id === 'prime', `a deep link arrives at its mission and opens the story (${id})`);
  ok(await page.$eval('#panel', (p) => getComputedStyle(p).display !== 'none'), 'the story panel is visible');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  ok(!(await page.$eval('#app', (a) => a.classList.contains('reading'))), 'Escape closes the story');
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- phone
{
  const { page, ctx, errors } = await open({ ...devices['iPhone 13'] });
  ok(await page.$eval('#play-game', (b) => b.getBoundingClientRect().width > 0), 'the Play button shows on a phone');
  ok(errors.length === 0, `no page errors on a phone${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- the text version
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.waitForSelector('#app');
  await page.focus('.skip');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  ok(await page.$eval('#static', (s) => getComputedStyle(s).display !== 'none'), 'the skip link shows the text version');
  ok(await page.$eval('#app', (s) => getComputedStyle(s).display === 'none'), 'and hides the 3D view');
  await page.click('.s-back');
  await page.waitForTimeout(150);
  ok(await page.$eval('#app', (s) => getComputedStyle(s).display !== 'none'), '"Back to the 3D city" returns');
  await ctx.close();

  // without WebGL the text version is the page
  const nogl = await chromium.launch({ args: ['--disable-3d-apis'] });
  const p2 = await (await nogl.newContext()).newPage();
  await p2.goto(url);
  await p2.waitForFunction(() => document.documentElement.classList.contains('no-3d'), null, { timeout: 15000 });
  ok(await p2.$eval('#static', (s) => getComputedStyle(s).display !== 'none'), 'no WebGL: the text version shows');
  ok(await p2.$eval('#static h1', (h) => h.textContent.includes('Ruben')), 'and it has the content');
  await nogl.close();
}

await browser.close();
console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
