// Hydrates the pre-rendered interface and wires it to the 3D city (loaded as a separate chunk).
import './styles.css';
import { renderDetail, findItem, renderPostRows, renderPostMarker, ACCENT } from './ui/render.js';
import { landmarks, captions, writing, toYear, yearToLabel, NOW, T0, T1 } from './content.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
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
const CAPS = captions.map((c) => ({ t: toYear(c.at), text: c.text })).sort((a, b) => a.t - b.t);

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
  caption: $('#caption'),
  capDate: $('.cap-date'),
  capText: $('.cap-text'),
  skip: $('.skip-intro'),
  osd: $('#osd'),
  timeline: $('#timeline'),
  play: $('.play'),
  track: $('.track'),
  head: $('.head'),
  bubble: $('.bubble'),
  capLive: $('#cap-live'),
  indexBtn: $('[data-act="index"]'),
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
  let t = NOW; // the timeline's notion of time (mirrors the world once it is up)
  let playing = false;
  let intro = false;
  let selected = null;
  let scrubbing = false;
  let lastMonth = -1;
  let capIdx = -2;
  let capChangedAt = 0;
  let capHideTimer = 0;
  let tour = false; // slow down at each caption while playing through
  let travelTimer = 0;
  let touched = false; // the visitor used the timeline or index before the world finished loading
  let pendingPlay = false;
  let sheetOpener = null;
  let game = null; // the playable city (loaded on first Play)
  let gameLoading = null;

  const pct = (x) => ((x - T0) / (T1 - T0)) * 100;
  const isMobile = () => mobileMQ.matches;
  const known = (id) => !!id && (byId.has(id) || !!findItem(id));
  if (!matchMedia('(min-resolution: 1.5dppx)').matches && navigator.hardwareConcurrency <= 4) root.classList.add('lowfx');

  // ---------- time display ----------
  function captionAt(x) {
    let i = -1;
    for (let k = 0; k < CAPS.length; k++) if (CAPS[k].t <= x + 1e-4) i = k;
    return Math.max(0, i);
  }

  function showCaption(force = false) {
    const i = captionAt(t);
    if (i !== capIdx || force) {
      const changed = i !== capIdx;
      capIdx = i;
      capChangedAt = performance.now();
      if (changed) {
        el.capText.classList.add('swap');
        clearTimeout(showCaption.tm);
        showCaption.tm = setTimeout(() => {
          el.capText.textContent = CAPS[capIdx].text;
          el.capText.classList.remove('swap');
        }, reducedMotion ? 0 : 160);
        if (!playing) announce();
      }
    }
    el.caption.classList.remove('quiet');
    clearTimeout(capHideTimer);
    if (!playing) capHideTimer = setTimeout(() => el.caption.classList.add('quiet'), 9000);
  }

  const nearNow = () => Math.abs(t - NOW) <= 0.03;

  /** Read the current chapter to screen readers (only when it settles, never mid-time-lapse). */
  function announce() {
    if (!world || capIdx < 0) return;
    const text = CAPS[capIdx].text;
    if (el.capLive.textContent !== text) el.capLive.textContent = text;
  }

  function renderTime(force = false) {
    const month = Math.floor(t * 12 + 1e-6);
    const left = `${pct(t).toFixed(2)}%`;
    if (left !== renderTime.left) {
      el.head.style.left = renderTime.left = left;
      el.bubble.style.transform = `translate(-${pct(t).toFixed(1)}%, -100%)`;
    }
    const status = nearNow() ? 'now' : t > NOW ? 'planned' : '';
    updateNowButton();
    if (month === lastMonth && status === renderTime.status && !force) return;
    lastMonth = month;
    renderTime.status = status;
    const label = yearToLabel(t);
    el.bubble.textContent = label;
    el.capDate.textContent = status ? `${label} · ${status}` : label;
    el.osd.innerHTML = `<span class="rec"></span>${label.toUpperCase()}`;
    el.head.setAttribute('aria-valuenow', t.toFixed(3));
    el.head.setAttribute('aria-valuetext', label);
    if (playing || scrubbing || force) showCaption();
  }

  function updateNowButton() {
    const txt = intro || (playing && tour) ? 'Skip to now' : !playing && !nearNow() ? 'Back to now' : '';
    if (el.skip.hidden !== !txt) el.skip.hidden = !txt;
    if (txt && el.skip.textContent !== txt) el.skip.textContent = txt;
  }

  /** A Play pressed while the city is still loading: show it as playing, start it once the city is ready. */
  function queuePlay(on) {
    pendingPlay = on;
    if (world) return;
    el.timeline.classList.toggle('playing', on);
    el.play.setAttribute('aria-label', on ? 'Pause the time-lapse' : 'Play the time-lapse');
  }

  function setPlaying(p) {
    playing = p;
    el.timeline.classList.toggle('playing', p);
    el.osd.classList.toggle('playing', p);
    el.play.setAttribute('aria-label', p ? 'Pause the time-lapse' : 'Play the time-lapse');
    updateNowButton();
    if (p) {
      el.caption.classList.remove('quiet');
      clearTimeout(capHideTimer);
    } else {
      showCaption();
      announce();
    }
  }

  // ---------- world calls (queued until the world is ready) ----------
  function setTime(nt, opts = {}) {
    clearTimeout(travelTimer);
    if (!world) touched = true;
    if (pendingPlay) queuePlay(false);
    t = clamp(nt, T0, T1 - 1e-4);
    world?.setTime(t, { followCam: !selected, ...opts });
    renderTime();
  }

  function play({ to, from, follow = true, rate } = {}) {
    if (!world) {
      touched = true;
      queuePlay(!pendingPlay); // a second click before the city is ready means "stop"
      return;
    }
    clearTimeout(travelTimer);
    let target = to;
    if (target === undefined) {
      if (t >= NOW - 0.01 && t < NOW + 0.01) {
        from = T0;
        target = NOW;
      } else target = t < NOW ? NOW : T1 - 1e-3;
    }
    tour = rate === undefined;
    world.play({ to: target, from, follow, rate: rate || 0.5 });
    t = world.time;
    capIdx = -2;
    setPlaying(true);
    renderTime(true);
  }

  function pause() {
    clearTimeout(travelTimer);
    if (pendingPlay) queuePlay(false);
    world?.pause();
    tour = false;
    setPlaying(false);
  }

  /** Leave the opening time-lapse. jump: go straight to now. overview: fly out to the whole city. */
  function endIntro({ jump = false, overview = true } = {}) {
    const was = intro;
    intro = false;
    try {
      sessionStorage.setItem('rr-intro', '1');
    } catch {}
    if (jump) {
      pause();
      t = NOW;
      world?.setTime(NOW, { immediate: was, followCam: false });
      renderTime(true);
      showCaption(true);
    }
    if ((was || jump) && overview && world && !selected) world.overview(reducedMotion ? 0.01 : was ? 2.4 : 1.6);
    updateNowButton();
  }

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
    el.timeline.inert = el.caption.inert = m && open; // covered by the sheet
    el.indexBtn.setAttribute('aria-expanded', String(m && open));
    if (m && open && focus) (el.back.hidden ? el.close : el.back).focus({ preventScroll: true });
    if (m && !open && was && el.panel.contains(document.activeElement)) {
      const back = sheetOpener && sheetOpener.isConnected && sheetOpener !== document.body && !el.panel.contains(sheetOpener) ? sheetOpener : el.indexBtn;
      back.focus({ preventScroll: true });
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
    if (id && pendingPlay) queuePlay(false);
    const it = id ? byId.get(id) || findItem(id) : null;
    if (!it) id = null;
    if (id === selected && id) {
      if (fly) world?.focus(id);
      if (isMobile()) openSheet(true);
      return;
    }
    selected = id;
    if (!world) touched = true;
    clearTimeout(travelTimer);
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
    if (intro) endIntro();
    clearTimeout(capHideTimer);
    el.caption.classList.add('quiet');
    el.detail.innerHTML = renderDetail(id);
    el.detail.hidden = false;
    el.index.hidden = true;
    el.back.hidden = false;
    el.body.scrollTop = 0;
    if (isMobile()) openSheet(true);
    if (history) setHash(id);
    const li = byId.get(id);
    if (world && li) {
      // make sure it exists at the current time: if not, move time forward and watch it grow
      if (t < li.appear && !inGame) {
        if (playing) pause();
        landOn(li);
      }
      world.select(id, { fly });
    } else world?.select(null);
    // the row that was activated is now hidden (or, on phones, covered by the sheet): focus the title
    if (from === 'panel' || (from === 'track' && isMobile())) el.detail.querySelector('.d-title')?.focus({ preventScroll: true });
    else if (from !== 'ui' && from !== 'track') el.back.focus({ preventScroll: true });
  }

  /** Move time to just after a landmark appears (never past "now" for something that already exists). */
  function landOn(li, immediate = false) {
    const target = li.appear <= NOW ? Math.min(li.appear + 0.04, NOW) : li.appear + 0.04;
    t = clamp(target, T0, T1 - 1e-4);
    world.setTime(t, { followCam: false, immediate });
    renderTime(true);
  }

  function travel(id) {
    const li = byId.get(id);
    if (!li || !world) return;
    if (intro) endIntro({ overview: false });
    pause();
    if (selected !== id) select(id, { fly: true });
    else world.focus(id);
    clearTimeout(travelTimer);
    const a = li.appear;
    t = clamp(a - 0.3, T0, T1 - 1e-4);
    world.setTime(t, { followCam: false });
    renderTime(true);
    showCaption(true);
    const from = t;
    travelTimer = setTimeout(() => {
      if (Math.abs(world.time - from) > 1e-3) return; // the visitor moved time in the meantime
      const end = a <= NOW ? Math.min(a + 0.14, NOW) : a + 0.14;
      world.play({ to: clamp(end, T0, T1 - 1e-3), follow: false, rate: 0.16 });
      tour = false;
      setPlaying(true);
    }, reducedMotion ? 0 : 1100);
  }

  function setHash(id) {
    const url = id ? `#${id}` : location.pathname + location.search;
    if ((location.hash || '') === (id ? `#${id}` : '')) return;
    history.replaceState(null, '', url);
  }

  // ---------- events: panel ----------
  el.panel.addEventListener('click', (e) => {
    const tr = e.target.closest('[data-travel]');
    if (tr) return travel(tr.dataset.travel);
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
  focusHover(el.track);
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

  // ---------- events: timeline ----------
  const trackT = (clientX) => {
    const r = el.track.getBoundingClientRect();
    return T0 + clamp((clientX - r.left) / r.width, 0, 1) * (T1 - T0);
  };
  const lane = $('.lane-proj', el.track);
  /** The bar or tick under the pointer. In the tick lane, the nearest tick wins, so small targets are easy to hit. */
  function itemAt(e) {
    const direct = e.target.closest('.bar, a');
    if (direct) return direct;
    if (e.target.closest('.nowmark')) return null; // the "now" label scrubs to now
    const r = lane.getBoundingClientRect();
    const coarse = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (e.clientY < r.top - 4 || e.clientY > r.bottom + (coarse ? 14 : 6)) return e.target.closest('[data-select]');
    let best = null;
    let bd = coarse ? 16 : 9;
    for (const d of $$('.dot', lane)) {
      if (d.hidden || (d.classList.contains('dot-post') && !d.classList.contains('cluster'))) continue;
      const b = d.getBoundingClientRect();
      const dist = Math.hypot(b.left + b.width / 2 - e.clientX, (b.top + b.height / 2 - e.clientY) * 0.5);
      if (dist < bd) {
        bd = dist;
        best = d;
      }
    }
    return best;
  }

  /**
   * Stack ticks that are too close to tell apart (by pixels, so it holds on every width) into two rows.
   * A tick with no room in either row folds into a cluster with its neighbour; the cluster opens the
   * index, which lists them all.
   */
  function packDots() {
    const w = el.track.clientWidth;
    if (!w) return;
    const gap = isMobile() ? 13 : 11;
    const last = [];
    const head = [];
    const ds = $$('.dot', lane)
      .map((d) => ({ d, x: (parseFloat(d.style.left) / 100) * w }))
      .sort((a, b) => a.x - b.x);
    for (const { d } of ds) {
      if (!d.dataset.title) d.dataset.title = d.title;
      d.hidden = false;
      d.classList.remove('cluster');
      d._members = null;
    }
    for (const { d, x } of ds) {
      const j = last[0] === undefined || x - last[0] >= gap ? 0 : last[1] === undefined || x - last[1] >= gap ? 1 : -1;
      if (j < 0) {
        const h = head[last[0] >= last[1] ? 0 : 1];
        h.classList.add('cluster');
        (h._members = h._members || [h]).push(d);
        d.hidden = true;
        continue;
      }
      last[j] = x;
      head[j] = d;
      if (d.style.getPropertyValue('--j') !== String(j)) d.style.setProperty('--j', j);
    }
    for (const { d } of ds) {
      if (d.hidden) continue;
      const names = (d._members || [d]).map((m) => m.dataset.title.split(' · ')[0].replace(/^Blog: /, ''));
      const label = d._members ? `${names.join(', ')}: open the index` : null;
      if (label) d.setAttribute('aria-label', label);
      else d.removeAttribute('aria-label');
      d.title = label || d.dataset.title;
    }
  }

  /** Open the index at the section that lists a cluster's ticks (Projects, or Writing for posts only). */
  function showCluster(d) {
    const posts = (d._members || [d]).every((m) => m.classList.contains('dot-post'));
    if (selected) select(null, { from: 'ui-index' });
    if (isMobile()) openSheet(true, { focus: true });
    $(posts ? '#h-wri' : '#h-proj')?.scrollIntoView({ block: 'start' });
    el.app.scrollTop = 0; // only the index itself should scroll
  }
  packDots();
  if ('ResizeObserver' in window) new ResizeObserver(packDots).observe(el.track);

  let drag = null;
  let suppressClick = false;
  let downItem = null;
  let downAt = 0;
  el.track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const onItem = itemAt(e);
    downItem = onItem;
    downAt = performance.now();
    drag = { x: e.clientX, id: e.pointerId, moved: !onItem, onItem };
    suppressClick = false;
    // capture only once it is a drag, so a plain click still lands on the bar / dot under it
    if (!onItem) {
      el.track.setPointerCapture(e.pointerId);
      const now = e.target.closest('.nowmark');
      beginScrub(now ? now.getBoundingClientRect().left : e.clientX);
    }
  });
  el.track.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.abs(e.clientX - drag.x) > 4) {
      drag.moved = true;
      suppressClick = true;
      el.track.setPointerCapture(e.pointerId);
      beginScrub(e.clientX);
    }
    if (drag.moved) scrubTo(e.clientX);
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) {
      scrubbing = false;
      el.timeline.classList.remove('scrubbing');
      showCaption();
    }
    drag = null;
  };
  el.track.addEventListener('pointerup', endDrag);
  el.track.addEventListener('pointercancel', endDrag);
  el.track.addEventListener(
    'click',
    (e) => {
      if (suppressClick) {
        e.preventDefault();
        e.stopPropagation();
        suppressClick = false;
        return;
      }
      const recent = downItem && performance.now() - downAt < 1500 ? downItem : null;
      downItem = null;
      const s = recent || e.target.closest('[data-select], a');
      if (!s) return;
      if (s.classList.contains('cluster')) {
        e.preventDefault();
        showCluster(s);
      } else if (s.dataset.select) {
        e.preventDefault();
        select(s.dataset.select, { from: 'track' });
      } else if (s.href && !e.target.closest('a')) {
        // a near miss on a blog-post marker
        e.preventDefault();
        location.href = s.href;
      }
    },
    true,
  );
  el.track.addEventListener('pointerover', (e) => {
    const s = e.target.closest('[data-select]');
    world?.hover(s ? s.dataset.select : null);
  });
  el.track.addEventListener('pointerleave', () => world?.hover(null));

  function beginScrub(x) {
    clearTimeout(travelTimer);
    if (intro) endIntro({ overview: false });
    if (playing) pause();
    scrubbing = true;
    el.timeline.classList.add('scrubbing');
    scrubTo(x);
  }
  function scrubTo(x) {
    // snap gently to "now" so it is easy to come back
    let nt = trackT(x);
    const r = el.track.getBoundingClientRect();
    if (Math.abs(((nt - NOW) / (T1 - T0)) * r.width) < 6) nt = NOW;
    setTime(nt);
    world?.interact();
  }

  el.track.addEventListener('keydown', (e) => {
    if (e.target !== el.head) return;
    const step = e.shiftKey ? 1 : 1 / 12;
    let nt = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') nt = t + step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') nt = t - step;
    else if (e.key === 'PageUp') nt = t + 1;
    else if (e.key === 'PageDown') nt = t - 1;
    else if (e.key === 'Home') nt = T0;
    else if (e.key === 'End') nt = NOW;
    if (nt === null) return;
    e.preventDefault();
    clearTimeout(travelTimer);
    if (intro) endIntro({ overview: false });
    if (playing) pause();
    setTime(nt);
    showCaption();
  });

  el.play.addEventListener('click', () => {
    if (playing) {
      if (intro) endIntro({ overview: false });
      pause();
    } else play();
  });

  el.skip.addEventListener('click', () => endIntro({ jump: true }));

  // tools
  const todButtons = $$('[data-tod]', el.timeline);
  function setTod(name, immediate = false) {
    root.dataset.tod = name;
    root.dataset.theme = name === 'night' ? 'dark' : 'light';
    for (const b of todButtons) b.setAttribute('aria-pressed', String(b.dataset.tod === name));
    $('meta[name="theme-color"]').setAttribute('content', name === 'night' ? '#0e1424' : name === 'dusk' ? '#e9b48c' : '#f3ede2');
    world?.setTimeOfDay(name, immediate);
  }
  for (const b of todButtons) b.addEventListener('click', () => setTod(b.dataset.tod));
  setTod(root.dataset.tod || 'dusk', true);

  $('[data-act="overview"]').addEventListener('click', () => {
    if (intro) endIntro();
    if (selected) select(null);
    world?.overview(1.6);
  });
  const labelsBtn = $('[data-act="labels"]');
  labelsBtn.addEventListener('click', () => {
    const on = labelsBtn.getAttribute('aria-pressed') !== 'true';
    labelsBtn.setAttribute('aria-pressed', String(on));
    world?.setLabels(on);
  });
  el.indexBtn.addEventListener('click', () => {
    if (el.panel.classList.contains('open') && !selected) openSheet(false);
    else {
      if (selected) select(null, { from: 'ui-index' });
      openSheet(true, { focus: true });
    }
  });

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
      else if (intro || playing) endIntro({ jump: true });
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
            if (intro) endIntro({ jump: true, overview: false });
            pause();
            if (selected) select(null, { history: false });
            openSheet(false);
            t = T_FULL;
            world.setTime(T_FULL, { immediate: true, followCam: false });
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
    else if (id === 'static' && playing) pause(); // the text version is showing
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
    if (game?.active || el.app.classList.contains('game')) {
      // the game (and its title screen): keep Ruben centred in whatever the open story panel leaves uncovered
      const reading = el.app.classList.contains('reading');
      const p = el.panel.getBoundingClientRect();
      const ins = { left: 0, right: 0, top: 0, bottom: 0 };
      if (reading && p.width && p.height) {
        if (isMobile()) ins.bottom = Math.min(H * 0.6, H - p.top);
        else ins.right = W - p.left;
      }
      world.setInsets(ins);
      world.setObstacles([]);
      return;
    }
    const tl = el.timeline.getBoundingClientRect();
    // layout boxes (offset*), not transformed ones: the top bar may be mid-slide
    const nav = $('.topnav', el.topbar);
    const id = { right: el.topbar.offsetLeft + nav.offsetLeft + nav.offsetWidth, bottom: el.topbar.offsetTop + el.topbar.offsetHeight };
    if (isMobile()) {
      const sheet = el.panel.classList.contains('open') ? el.panel.offsetHeight : 0;
      const bottom = sheet ? sheet : H - tl.top + 36;
      const top = sheet ? 0 : id.bottom;
      world.setInsets({ left: 0, right: 0, top: Math.min(top, H * 0.3), bottom: Math.min(bottom, H * 0.72) });
    } else {
      const p = el.panel.getBoundingClientRect();
      world.setInsets({ left: 0, right: W - p.left, top: id.bottom * 0.5, bottom: H - tl.top });
    }
    // labels are not placed half-hidden under the cards
    const box = (n) => {
      const r = n.getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom];
    };
    const idBox = [el.topbar.offsetLeft, el.topbar.offsetTop, id.right, id.bottom];
    const obstacles = [box(el.timeline), box($('.tools', el.timeline))];
    if (!(isMobile() && el.panel.classList.contains('open'))) obstacles.push(idBox);
    if (!isMobile()) obstacles.push(box(el.panel));
    world.setObstacles(obstacles);
  }
  addEventListener('resize', () => {
    clearTimeout(updateInsets.tm);
    updateInsets.tm = setTimeout(updateInsets, 60);
  });
  mobileMQ.addEventListener?.('change', () => {
    openSheet(false);
    packDots();
    updateInsets();
  });

  // ---------- frame callback from the world ----------
  function onTick({ t: wt, playing: wp, ended }) {
    t = wt;
    if (playing && tour && world) {
      // linger on each chapter long enough to read it, then hurry to the next one
      const since = (performance.now() - capChangedAt) / 1000;
      const k = clamp((since - 1.7) / 0.9, 0, 1);
      world.setRate(0.06 + (0.62 - 0.06) * k * k * (3 - 2 * k));
    }
    renderTime();
    if (ended || (playing && !wp)) {
      tour = false;
      setPlaying(false);
      if (intro) setTimeout(() => endIntro(), 900);
      renderTime(true);
    }
    return yearToLabel(wt).replace(/ (\d\d)(\d\d)$/, ' ’$2');
  }

  function onSelect(id, source) {
    if (game?.active) {
      if (id) game.target(id); // clicking a landmark while playing makes it the destination
      return;
    }
    if (el.app.classList.contains('game')) {
      // title screen: clicking a landmark starts the game with it as the mission
      if (id && source === 'scene') startGame({ mission: id });
      return;
    }
    if (source === 'scene' && !id) {
      if (selected) select(null, { from: 'scene' });
      return;
    }
    if (id) select(id, { from: source });
  }

  function onHover(id) {
    for (const n of $$('[data-select].hot')) n.classList.remove('hot');
    if (id) for (const n of $$(`[data-select="${id}"]`)) n.classList.add('hot');
  }

  // ---------- load the world ----------
  const hashId = readHash();
  const deepLink = known(hashId) ? hashId : null;
  let seen = false;
  try {
    seen = sessionStorage.getItem('rr-intro') === '1';
  } catch {}
  // The city is a fixed open world now: fully built, one season, no time-lapse.
  const doIntro = false;
  void seen;
  // the moment everything has been built (future landmarks included)
  const T_FULL = Math.min(T1 - 1e-3, Math.max(NOW, ...items.map((i) => i.appear || T0)) + 0.06);

  renderTime(true);
  if (!doIntro) showCaption(true);

  const start = async () => {
    const { createWorld } = await import('./world/world.js');
    world = await createWorld({
      canvas: el.canvas,
      labelLayer: el.labels,
      items,
      reducedMotion,
      onSelect,
      onHover,
      onTick,
    });
    if (import.meta.env.DEV || /[?&]debug\b/.test(location.search)) window.__world = world;
    world.setSeasonOverride(world.seasonAt(2026.62)); // late summer, always
    el.app.classList.add('game');
    // the title screen's shadow map is static (redrawn only on changes), so moving cars cast none there
    world.vehicles.castShadows = false;
    world.setTimeOfDay(root.dataset.tod || 'dusk', true);
    if (labelsBtn.getAttribute('aria-pressed') === 'false') world.setLabels(false);
    updateInsets();
    if (true) {
      // the open world: everything built, the camera slowly circling until they press Play
      t = T_FULL;
      world.setTime(T_FULL, { immediate: true, followCam: false });
      world.ruben.setManual(true);
      world.ruben.group.visible = false;
      world.overview(0.01);
      renderTime(true);
      const h = readHash();
      if (known(h) && byId.has(h)) pendingGame = { mission: h, skip: true };
    } else if (doIntro && !touched && !selected) {
      t = T0;
      world.setTime(T0, { immediate: true, followCam: false });
      renderTime(true);
      showCaption(true);
      intro = true;
      updateNowButton();
      setTimeout(() => {
        if (!intro) return;
        play({ from: T0, to: NOW });
      }, 900);
    } else {
      // keep whatever the visitor did while the city was loading
      if (!touched) t = NOW;
      world.setTime(t, { immediate: true, followCam: false });
      renderTime(true);
      const li = selected && byId.get(selected);
      if (selected) {
        // its detail is already on screen: bring the city to it, leave the panel (focus, scroll) alone
        if (li) {
          if (t < li.appear) landOn(li, true);
          world.select(selected, { fly: true });
        }
      } else {
        const h = readHash(); // the visitor may have changed it while the city loaded
        if (known(h)) select(h, { history: false });
      }
      if (!selected || !byId.has(selected)) world.overview(0.01);
      const queued = pendingPlay;
      pendingPlay = false;
      el.timeline.classList.remove('playing');
      el.play.setAttribute('aria-label', 'Play the time-lapse');
      if (queued && !selected) play();
      else updateNowButton();
    }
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
      const markers = writing.filter((w) => toYear(w.date) <= T1).map(renderPostMarker).join('');
      for (const m of $$('.dot-post', lane)) lane.removeChild(m);
      lane.insertAdjacentHTML('beforeend', markers);
      packDots();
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
