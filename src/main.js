// Hydrates the pre-rendered interface and wires it to the 3D city (loaded as a separate chunk).
import './styles.css';
import { renderDetail, findItem, renderPostRows, ACCENT } from './ui/render.js';
import { landmarks, writing } from './content.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const root = document.documentElement;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobileMQ = matchMedia('(max-width: 900px)');

// A malformed escape in the URL (e.g. "#100%") must not stop the page from booting.
const readHash = () => {
  const h = location.hash.slice(1);
  try {
    return decodeURIComponent(h);
  } catch {
    return h;
  }
};

const items = landmarks();
const byId = new Map(items.map((i) => [i.id, i]));

const el = {
  app: $('#app'),
  canvas: $('#scene'),
  labels: $('#labels'),
  topbar: $('#topbar'),
  panel: $('#panel'),
  close: $('.close'),
  body: $('.panel-body'),
  detail: $('.pane-detail'),
  playGame: $('#play-game'),
};

// ---------------------------------------------------------------- capability check

function webglOK() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

if (!webglOK()) {
  root.classList.add('no-3d');
} else {
  try {
    boot();
  } catch (err) {
    console.error(err);
    root.classList.add('no-3d');
  }
}

// ---------------------------------------------------------------- app

function boot() {
  let world = null;
  let selected = null;
  let sheetOpener = null;
  let game = null; // the playable city (loaded on first Play)
  let gameLoading = null;

  const isMobile = () => mobileMQ.matches;
  if (!matchMedia('(min-resolution: 1.5dppx)').matches && navigator.hardwareConcurrency <= 4) root.classList.add('lowfx');


  // ---------- story panel (a landmark clicked on the title screen, or a mission reached while playing) ----------
  /** The story sheet on phones and tablets. */
  function openSheet(open) {
    const m = isMobile();
    const was = el.panel.classList.contains('open');
    if (open && !was) sheetOpener = document.activeElement;
    el.panel.classList.toggle('open', open);
    el.app.classList.toggle('sheet-open', open);
    el.topbar.inert = m && open; // slid away under the open sheet
    if (m && !open && was && el.panel.contains(document.activeElement)) {
      if (sheetOpener && sheetOpener.isConnected && sheetOpener !== document.body && !el.panel.contains(sheetOpener)) sheetOpener.focus({ preventScroll: true });
    }
    el.app.scrollTop = 0;
    updateInsets();
  }

  /** Show the story of landmark `id`, or close the panel with null. */
  function select(id) {
    if (id && !(byId.get(id) || findItem(id))) id = null;
    if (id === selected && id) {
      if (isMobile()) openSheet(true);
      return;
    }
    selected = id;
    if (!id) {
      el.detail.hidden = true;
      el.detail.innerHTML = '';
      world?.select(null);
      el.app.classList.remove('reading');
      openSheet(false);
      game?.readClosed();
      requestAnimationFrame(updateInsets);
      return;
    }
    el.detail.innerHTML = renderDetail(id);
    el.detail.hidden = false;
    el.body.scrollTop = 0;
    el.app.classList.add('reading');
    if (isMobile()) openSheet(true);
    world?.select(byId.has(id) ? id : null);
    requestAnimationFrame(updateInsets);
    el.detail.querySelector('.d-title')?.focus({ preventScroll: true });
  }

  el.close.addEventListener('click', () => select(null));
  for (const row of $$('.links, .topnav')) row.addEventListener('focusin', (e) => e.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }));

  // The page opens at night (set in index.html), then moves on to the next part of the day every
  // TOD_EVERY seconds, with a slow fade. N skips ahead and restarts the wait.
  const TOD_ORDER = ['night', 'day', 'dusk'];
  const TOD_EVERY = 120;
  const TOD_FADE = 5;
  let todAge = 0; // seconds the city has been on screen at the current time of day

  function setTod(name, { immediate = false, fade } = {}) {
    todAge = 0;
    root.dataset.tod = name;
    root.dataset.theme = name === 'night' ? 'dark' : 'light';
    $('meta[name="theme-color"]').setAttribute('content', name === 'night' ? '#0e1424' : name === 'dusk' ? '#e9b48c' : '#f3ede2');
    world?.setTimeOfDay(name, immediate, fade);
  }
  const nextTod = (fade) => setTod(TOD_ORDER[(TOD_ORDER.indexOf(root.dataset.tod) + 1) % TOD_ORDER.length], { fade });
  setTod(root.dataset.tod || 'night', { immediate: true });
  setInterval(() => {
    // wait while the tab is in the background, the city is loading or the text version is showing
    if (document.hidden || !root.classList.contains('ready') || !el.app.getClientRects().length) return;
    if (++todAge >= TOD_EVERY) nextTod(TOD_FADE);
  }, 1000);

  // keyboard
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!el.app.getClientRects().length) return; // the text version is showing: let it scroll
    const tag = (e.target.tagName || '').toLowerCase();
    if (e.key === 'Escape') {
      if (selected) select(null);
      else if (el.panel.classList.contains('open')) openSheet(false);
      return;
    }
    if (!game?.active && selected && !e.repeat && e.code === 'KeyE') {
      e.preventDefault();
      select(null);
      return;
    }
    if (!game?.active && !selected && !e.repeat && (tag === 'body' || e.target === el.canvas) && /^(Key[WASD]|Space|Enter|Arrow(Up|Down|Left|Right))$/.test(e.code)) {
      e.preventDefault();
      startGame();
    }
  });

  // ---------- the game ----------
  async function startGame(mission) {
    if (!world) {
      pendingGame = mission || true;
      return;
    }
    let skipTo = false;
    if (mission && typeof mission === 'object') {
      skipTo = !!mission.skip;
      mission = mission.mission;
    }
    if (game?.active) return;
    if (!game) {
      gameLoading ||= import('./game/game.js').then(({ createGame }) =>
        createGame(world, {
          items,
          reducedMotion,
          accent: (id) => ACCENT[id] || null,
          nextTod: () => nextTod(),
          onStart: () => {
            if (selected) select(null);
            openSheet(false);
            el.app.classList.add('playing');
            world.vehicles.castShadows = true; // the game redraws shadows every frame
            requestAnimationFrame(updateInsets);
          },
          onStop: () => {
            el.app.classList.remove('playing', 'reading');
            world.vehicles.castShadows = false;
            world.refreshShadows();
            world.overview(reducedMotion ? 0.01 : 1.6);
            requestAnimationFrame(updateInsets);
            el.playGame?.focus({ preventScroll: true });
          },
          onRead: (id) => {
            select(id);
          },
          onCloseRead: () => select(null),
        }),
      );
      game = await gameLoading;
      if (window.__world) window.__game = game;
      // compile the game's shaders (the player, effects, street-level detail) before the first
      // game frame, so the start doesn't stutter while they build (capped: never hold the start long)
      await Promise.race([world.warmAll?.(), new Promise((r) => setTimeout(r, 2500))]);
      if (game.active) return; // started meanwhile (a second key press)
    }
    game.start({ mission: typeof mission === 'string' ? mission : undefined });
    if (skipTo) game.skip();
  }
  let pendingGame = /[?&]play\b/.test(location.search);
  // with a story open, Play heads for that landmark
  el.playGame?.addEventListener('click', () => startGame(byId.has(selected) ? selected : undefined));

  // "Back to the 3D city" from the text version (shown via the skip link)
  $('.s-back')?.addEventListener('click', (e) => {
    e.preventDefault();
    location.hash = '';
    history.replaceState(null, '', location.pathname + location.search);
    $('.topnav a')?.focus({ preventScroll: true });
  });

  // ---------- view insets: keep the subject centred in the uncovered area ----------
  function updateInsets() {
    if (!world || !el.app.getClientRects().length) return; // the text version is showing instead
    const W = innerWidth;
    const H = innerHeight;
    // keep the city (or Ruben, while playing) centred in whatever the open story panel leaves uncovered
    const reading = el.app.classList.contains('reading');
    const p = el.panel.getBoundingClientRect();
    const ins = { left: 0, right: 0, top: 0, bottom: 0 };
    if (reading && p.width && p.height) {
      // (the sheet's height, not its position: it may still be sliding in)
      if (isMobile()) ins.bottom = Math.min(H * 0.6, el.panel.offsetHeight);
      else ins.right = W - p.left;
      // on the title screen the chosen landmark can be anywhere: slide the view so its label stays in
      // sight, above the sheet or left of the panel (an inset moves the view by half its size)
      const at = !game?.active && world.labelSpot(selected);
      if (at && isMobile()) ins.bottom = Math.min(ins.bottom, 2 * Math.max(0, at.y - (H - ins.bottom) / 2));
      else if (at) ins.right = Math.max(ins.right, 2 * (at.x - (p.left - 100)));
    }
    world.setInsets(ins);
    world.setObstacles([]);
  }
  addEventListener('resize', () => {
    clearTimeout(updateInsets.tm);
    updateInsets.tm = setTimeout(updateInsets, 60);
  });
  mobileMQ.addEventListener?.('change', () => {
    openSheet(!!selected);
    updateInsets();
  });

  function onSelect(id) {
    if (game?.active) {
      if (id) game.target(id); // clicking a landmark while playing makes it the destination
      return;
    }
    // title screen: clicking a landmark (or its label) opens its story; clicking elsewhere closes it
    world.interact();
    select(id);
  }

  // ---------- load the world ----------
  const start = async () => {
    const { createWorld } = await import('./world/world.js');
    world = await createWorld({
      canvas: el.canvas,
      labelLayer: el.labels,
      items,
      reducedMotion,
      onSelect,
      tod: root.dataset.tod,
    });
    if (import.meta.env.DEV || /[?&]debug\b/.test(location.search)) window.__world = world;
    // the title screen's shadow map is static (redrawn only on changes), so moving cars cast none there
    world.vehicles.castShadows = false;
    world.setTimeOfDay(root.dataset.tod, true);
    updateInsets();
    // the open world: everything built, the camera slowly circling until they press Play
    world.overview(0.01);
    const h = readHash();
    if (byId.has(h)) pendingGame = { mission: h, skip: true };
    requestAnimationFrame(() => root.classList.add('ready'));
    if (pendingGame) startGame(pendingGame);
  };

  // Pick up posts published on the blog after this site was last built (same-origin Atom feed).
  const loadFeed = async () => {
    try {
      const res = await fetch('/blog/feed.xml');
      if (!res.ok) return;
      const xml = new DOMParser().parseFromString(await res.text(), 'application/xml');
      const html = (s) => new DOMParser().parseFromString(s || '', 'text/html').documentElement.textContent.trim();
      const slash = (p) => p.replace(/\/?$/, '/');
      const known = new Set(writing.map((w) => slash(w.href)));
      let added = 0;
      for (const e of xml.querySelectorAll('entry')) {
        const link = e.querySelector('link[rel="alternate"]') || e.querySelector('link');
        const href = link && slash(new URL(link.getAttribute('href'), location.href).pathname);
        const date = (e.querySelector('published') || e.querySelector('updated'))?.textContent.slice(0, 10);
        if (!href || !href.startsWith('/blog/') || !date || known.has(href)) continue;
        let description = html(e.querySelector('summary')?.textContent);
        if (description.length > 180) description = description.slice(0, 177).replace(/\s+\S*$/, '') + '…';
        writing.push({ id: `post-${href}`, title: html(e.querySelector('title')?.textContent) || 'Untitled', date, href, description });
        known.add(href);
        added++;
      }
      if (!added) return;
      writing.sort((a, b) => (a.date < b.date ? 1 : -1));
      $('#post-rows').innerHTML = renderPostRows();
      if (selected === 'blog') el.detail.innerHTML = renderDetail('blog');
    } catch {
      /* the blog feed is optional */
    }
  };
  setTimeout(loadFeed, 1200);

  start().catch((err) => {
    console.error(err);
    root.classList.add('no-3d');
  });
}
