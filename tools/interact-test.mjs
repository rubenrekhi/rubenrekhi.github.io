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
  // E opens the story of the landmark you stand at, and closes it again
  const story = (open) => page.waitForFunction((o) => document.getElementById('app').classList.contains('reading') === o && !!window.__game.reading === o, open, { timeout: 30000 }).then(() => true, () => false);
  await page.keyboard.press('KeyE');
  ok(await story(true), 'E opens the story');
  await page.keyboard.press('KeyE');
  ok(await story(false), 'E closes the story');
  await page.keyboard.press('KeyE');
  ok(await story(true), 'E opens it again');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/story-e.png` });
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
