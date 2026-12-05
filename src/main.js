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
  back: $('.back'),
  close: $('.close'),
  body: $('.panel-body'),
  index: $('.pane-index'),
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
  const known = (id) => !!id && (byId.has(id) || !!findItem(id));
  if (!matchMedia('(min-resolution: 1.5dppx)').matches && navigator.hardwareConcurrency <= 4) root.classList.add('lowfx');


  // ---------- selection + panel ----------
  function markSelected(id) {
    for (const n of $$('[data-select].sel')) n.classList.remove('sel');
    if (id) for (const n of $$(`[data-select="${id}"]`)) n.classList.add('sel');
  }

  /** The index sheet on phones and tablets. focus: move keyboard focus into it. */
  function openSheet(open, { focus = false } = {}) {
    const m = isMobile();
    const was = el.panel.classList.contains('open');
    if (open && !was) sheetOpener = document.activeElement;
    el.panel.classList.toggle('open', open);
    el.app.classList.toggle('sheet-open', open);
    el.topbar.inert = m && open; // slid away under the open sheet
    if (m && open && focus) (el.back.hidden ? el.close : el.back).focus({ preventScroll: true });
    if (m && !open && was && el.panel.contains(document.activeElement)) {
      if (sheetOpener && sheetOpener.isConnected && sheetOpener !== document.body && !el.panel.contains(sheetOpener)) sheetOpener.focus({ preventScroll: true });
    }
    el.app.scrollTop = 0;
    updateInsets();
  }

  function select(id, { from = 'ui', fly = true, history = true } = {}) {
    const inGame = !!game?.active;
    if (inGame) {
      // while playing, the panel only shows the story being read; the camera stays with the player
      fly = false;
      history = false;
    }
    const it = id ? byId.get(id) || findItem(id) : null;
    if (!it) id = null;
    if (id === selected && id) {
      if (fly) world?.focus(id);
      if (isMobile()) openSheet(true);
      return;
    }
    selected = id;
    markSelected(id);
    if (!id) {
      el.detail.hidden = true;
      el.detail.innerHTML = '';
      el.index.hidden = false;
      el.back.hidden = true;
      world?.select(null);
      if (history) setHash('');
      if (inGame) {
        el.app.classList.remove('reading');
        openSheet(false);
        game.readClosed();
        requestAnimationFrame(updateInsets);
      } else if (isMobile() && from !== 'ui-index') openSheet(false);
      return;
    }
    el.detail.innerHTML = renderDetail(id);
    el.detail.hidden = false;
    el.index.hidden = true;
    el.back.hidden = false;
    el.body.scrollTop = 0;
    if (isMobile()) openSheet(true);
    if (history) setHash(id);
    if (world && byId.has(id)) world.select(id, { fly });
    else world?.select(null);
    // the row that was activated is now hidden (or, on phones, covered by the sheet): focus the title
    if (from === 'panel') el.detail.querySelector('.d-title')?.focus({ preventScroll: true });
    else if (from !== 'ui') el.back.focus({ preventScroll: true });
  }


  function setHash(id) {
    const url = id ? `#${id}` : location.pathname + location.search;
    if ((location.hash || '') === (id ? `#${id}` : '')) return;
    history.replaceState(null, '', url);
  }

  // ---------- events: panel ----------
  el.panel.addEventListener('click', (e) => {
    const s = e.target.closest('[data-select]');
    if (s) return select(s.dataset.select, { from: 'panel' });
  });
  el.panel.addEventListener('pointerover', (e) => {
    const s = e.target.closest('[data-select]');
    world?.hover(s ? s.dataset.select : null);
  });
  el.panel.addEventListener('pointerleave', () => world?.hover(null));
  // keyboard focus highlights the building, like hover
  const focusHover = (node) => {
    node.addEventListener('focusin', (e) => {
      const s = e.target.closest('[data-select]');
      world?.hover(s ? s.dataset.select : null);
    });
    node.addEventListener('focusout', (e) => {
      if (!node.contains(e.relatedTarget) && !node.matches(':hover')) world?.hover(null);
    });
  };
  focusHover(el.panel);
  el.back.addEventListener('click', () => {
    const was = selected;
    select(null, { from: 'ui-index' });
    const row = was && $(`.pane-index [data-select="${was}"]`);
    row?.focus({ preventScroll: false });
  });
  el.close.addEventListener('click', () => {
    if (selected) select(null, { from: 'ui-index' });
    openSheet(false);
  });
  for (const row of $$('.links, .topnav')) row.addEventListener('focusin', (e) => e.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }));


  function setTod(name, immediate = false) {
    root.dataset.tod = name;
    root.dataset.theme = name === 'night' ? 'dark' : 'light';
    $('meta[name="theme-color"]').setAttribute('content', name === 'night' ? '#0e1424' : name === 'dusk' ? '#e9b48c' : '#f3ede2');
    world?.setTimeOfDay(name, immediate);
  }
  setTod(root.dataset.tod || 'dusk', true);

  // keyboard
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!el.app.getClientRects().length) return; // the text version is showing: let it scroll
    const tag = (e.target.tagName || '').toLowerCase();
    if (e.key === 'Escape') {
      if (selected) {
        if (el.panel.contains(document.activeElement)) el.back.click();
        else select(null, { from: 'ui-index' });
      } else if (el.panel.classList.contains('open')) openSheet(false);
      return;
    }
    if (!game?.active && !e.repeat && (tag === 'body' || e.target === el.canvas) && /^(Key[WASD]|Space|Enter|Arrow(Up|Down|Left|Right))$/.test(e.code)) {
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
          setTod: (name) => setTod(name),
          getTod: () => root.dataset.tod,
          onStart: () => {
            if (selected) select(null, { history: false });
            openSheet(false);
                    setHash('');
            el.app.classList.add('game', 'playing');
            world.vehicles.castShadows = true; // the game redraws shadows every frame
            requestAnimationFrame(updateInsets);
          },
          onStop: () => {
            el.app.classList.remove('playing', 'reading');
            world.vehicles.castShadows = false;
            world.refreshShadows();
            world.ruben.setManual(true); // he stays off the timeline road: the city is a fixed open world
            world.ruben.group.visible = false;
            world.overview(reducedMotion ? 0.01 : 1.6);
            requestAnimationFrame(updateInsets);
            el.playGame?.focus({ preventScroll: true });
          },
          onRead: (id) => {
            el.app.classList.add('reading');
            select(id, { from: 'ui', fly: false, history: false });
            requestAnimationFrame(updateInsets);
          },
          onCloseRead: () => select(null, { from: 'game', history: false }),
        }),
      );
      game = await gameLoading;
      if (window.__world) window.__game = game;
    }
    game.start({ mission: typeof mission === 'string' ? mission : undefined });
    if (skipTo) game.skip();
  }
  let pendingGame = /[?&]play\b/.test(location.search);
  el.playGame?.addEventListener('click', () => startGame());

  addEventListener('hashchange', () => {
    const id = readHash();
    if (known(id)) select(id, { history: false });
    else if (!id) select(null, { history: false });
    if (id !== 'static') requestAnimationFrame(updateInsets);
  });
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
    // keep Ruben centred in whatever the open story panel leaves uncovered
    const reading = el.app.classList.contains('reading');
    const p = el.panel.getBoundingClientRect();
    const ins = { left: 0, right: 0, top: 0, bottom: 0 };
    if (reading && p.width && p.height) {
      if (isMobile()) ins.bottom = Math.min(H * 0.6, H - p.top);
      else ins.right = W - p.left;
    }
    world.setInsets(ins);
    world.setObstacles([]);
  }
  addEventListener('resize', () => {
    clearTimeout(updateInsets.tm);
    updateInsets.tm = setTimeout(updateInsets, 60);
  });
  mobileMQ.addEventListener?.('change', () => {
    openSheet(false);
    updateInsets();
  });

  function onSelect(id, source) {
    if (game?.active) {
      if (id) game.target(id); // clicking a landmark while playing makes it the destination
      return;
    }
    // title screen: clicking a landmark starts the game with it as the mission
    if (id && source === 'scene') startGame({ mission: id });
  }

  function onHover(id) {
    for (const n of $$('[data-select].hot')) n.classList.remove('hot');
    if (id) for (const n of $$(`[data-select="${id}"]`)) n.classList.add('hot');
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
      onHover,
    });
    if (import.meta.env.DEV || /[?&]debug\b/.test(location.search)) window.__world = world;
    world.setSeasonOverride(world.seasonAt(2026.62)); // late summer, always
    // the title screen's shadow map is static (redrawn only on changes), so moving cars cast none there
    world.vehicles.castShadows = false;
    world.setTimeOfDay(root.dataset.tod || 'dusk', true);
    updateInsets();
    // the open world: everything built, the camera slowly circling until they press Play
    world.ruben.setManual(true);
    world.ruben.group.visible = false;
    world.overview(0.01);
    const h = readHash();
    if (known(h) && byId.has(h)) pendingGame = { mission: h, skip: true };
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
