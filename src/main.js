// Hydrates the pre-rendered interface and wires it to the 3D city (loaded as a separate chunk).
import './styles.css';
import { renderDetail, findItem, renderPostRows, renderPostMarker } from './ui/render.js';
import { landmarks, captions, writing, toYear, yearToLabel, NOW, T0, T1 } from './content.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const root = document.documentElement;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobileMQ = matchMedia('(max-width: 900px)');

const items = landmarks();
const byId = new Map(items.map((i) => [i.id, i]));
const CAPS = captions.map((c) => ({ t: toYear(c.at), text: c.text })).sort((a, b) => a.t - b.t);

const el = {
  app: $('#app'),
  canvas: $('#scene'),
  labels: $('#labels'),
  identity: $('#identity'),
  idToggle: $('.id-toggle'),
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
  boot();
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

  const pct = (x) => ((x - T0) / (T1 - T0)) * 100;
  const isMobile = () => mobileMQ.matches;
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
      }
    }
    el.caption.classList.remove('quiet');
    clearTimeout(capHideTimer);
    if (!playing) capHideTimer = setTimeout(() => el.caption.classList.add('quiet'), 9000);
  }

  function renderTime(force = false) {
    const month = Math.floor(t * 12 + 1e-6);
    const left = `${pct(t).toFixed(2)}%`;
    if (left !== renderTime.left) el.head.style.left = renderTime.left = left;
    if (month === lastMonth && !force) return;
    lastMonth = month;
    const label = yearToLabel(t);
    el.bubble.textContent = label;
    el.capDate.textContent = t > NOW + 0.01 ? `${label} · planned` : Math.abs(t - NOW) < 0.04 ? `${label} · now` : label;
    el.osd.innerHTML = `<span class="rec"></span>${label.toUpperCase()}`;
    el.track.setAttribute('aria-valuenow', t.toFixed(3));
    el.track.setAttribute('aria-valuetext', label);
    updateNowButton();
    if (playing || scrubbing || force) showCaption();
  }

  function updateNowButton() {
    if (intro || (playing && tour)) {
      el.skip.hidden = false;
      el.skip.textContent = 'Skip to now';
    } else if (!playing && Math.abs(t - NOW) > 0.03) {
      el.skip.hidden = false;
      el.skip.textContent = 'Back to now';
    } else {
      el.skip.hidden = true;
    }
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
    } else showCaption();
  }

  // ---------- world calls (queued until the world is ready) ----------
  function setTime(nt, opts = {}) {
    t = clamp(nt, T0, T1 - 1e-4);
    world?.setTime(t, { followCam: !selected, ...opts });
    renderTime();
  }

  function play({ to, from, follow = true, rate } = {}) {
    if (!world) return;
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

  function openSheet(open) {
    el.panel.classList.toggle('open', open);
    el.app.classList.toggle('sheet-open', open);
    updateInsets();
  }

  function select(id, { from = 'ui', fly = true, history = true } = {}) {
    const it = id ? byId.get(id) || findItem(id) : null;
    if (!it) id = null;
    if (id === selected && id) {
      if (fly) world?.focus(id);
      if (isMobile()) openSheet(true);
      return;
    }
    selected = id;
    clearTimeout(travelTimer);
    markSelected(id);
    if (!id) {
      el.detail.hidden = true;
      el.detail.innerHTML = '';
      el.index.hidden = false;
      el.back.hidden = true;
      world?.select(null);
      if (history) setHash('');
      if (isMobile() && from !== 'ui-index') openSheet(false);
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
      if (t < li.appear) {
        if (playing) pause();
        t = clamp(li.appear + 0.04, T0, T1 - 1e-4);
        world.setTime(t, { followCam: false });
        renderTime(true);
      }
      world.select(id, { fly });
    } else world?.select(null);
    if (from !== 'ui') el.back.focus({ preventScroll: true });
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
    travelTimer = setTimeout(() => {
      world.play({ to: clamp(a + 0.14, T0, T1 - 1e-3), follow: false, rate: 0.16 });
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
    if (s) return select(s.dataset.select);
  });
  el.panel.addEventListener('pointerover', (e) => {
    const s = e.target.closest('[data-select]');
    world?.hover(s ? s.dataset.select : null);
  });
  el.panel.addEventListener('pointerleave', () => world?.hover(null));
  el.panel.addEventListener('focusin', (e) => {
    const s = e.target.closest('[data-select]');
    if (s) world?.hover(s.dataset.select);
  });
  el.back.addEventListener('click', () => {
    const was = selected;
    select(null, { from: 'ui-index' });
    const row = was && $(`.pane-index [data-select="${was}"]`);
    row?.focus({ preventScroll: false });
  });
  el.close.addEventListener('click', () => {
    openSheet(false);
    if (selected) select(null);
  });
  el.idToggle.addEventListener('click', () => {
    const open = !el.identity.classList.contains('expanded');
    el.identity.classList.toggle('expanded', open);
    el.idToggle.setAttribute('aria-expanded', String(open));
    updateInsets();
  });

  // ---------- events: timeline ----------
  const trackT = (clientX) => {
    const r = el.track.getBoundingClientRect();
    return T0 + clamp((clientX - r.left) / r.width, 0, 1) * (T1 - T0);
  };
  let drag = null;
  let suppressClick = false;
  el.track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const onItem = e.target.closest('[data-select], a');
    drag = { x: e.clientX, id: e.pointerId, moved: !onItem, onItem };
    suppressClick = false;
    // capture only once it is a drag, so a plain click still lands on the bar / dot under it
    if (!onItem) {
      el.track.setPointerCapture(e.pointerId);
      beginScrub(e.clientX);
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
      const s = e.target.closest('[data-select]');
      if (s) {
        e.preventDefault();
        select(s.dataset.select);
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
  setTod(root.dataset.tod || 'day', true);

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
  $('[data-act="index"]').addEventListener('click', () => {
    if (el.panel.classList.contains('open') && !selected) openSheet(false);
    else {
      if (selected) select(null, { from: 'ui-index' });
      openSheet(true);
    }
  });

  // keyboard
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (e.key === 'Escape') {
      if (selected) select(null, { from: 'ui-index' });
      else if (el.panel.classList.contains('open')) openSheet(false);
      else if (intro || playing) endIntro({ jump: true });
      return;
    }
    if (e.key === ' ' && (tag === 'body' || e.target === el.track || e.target === el.canvas)) {
      e.preventDefault();
      el.play.click();
    }
  });

  addEventListener('hashchange', () => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (id && byId.has(id)) select(id, { history: false });
    else if (!id) select(null, { history: false });
  });

  // ---------- view insets: keep the subject centred in the uncovered area ----------
  function updateInsets() {
    if (!world) return;
    const W = innerWidth;
    const H = innerHeight;
    const tl = el.timeline.getBoundingClientRect();
    const id = el.identity.getBoundingClientRect();
    if (isMobile()) {
      const sheet = el.panel.classList.contains('open') ? el.panel.getBoundingClientRect().height : 0;
      const bottom = sheet ? sheet : H - tl.top + 36;
      const top = sheet ? 0 : id.bottom;
      world.setInsets({ left: 0, right: 0, top: Math.min(top, H * 0.3), bottom: Math.min(bottom, H * 0.72) });
    } else {
      const p = el.panel.getBoundingClientRect();
      // the identity card covers the left edge of the island when it is tall relative to the view
      const left = id.bottom > H * 0.38 ? id.right : id.right * 0.5;
      world.setInsets({ left: Math.min(left, W * 0.3), right: W - p.left, top: 0, bottom: H - tl.top });
    }
  }
  addEventListener('resize', () => {
    clearTimeout(updateInsets.tm);
    updateInsets.tm = setTimeout(updateInsets, 60);
  });
  mobileMQ.addEventListener?.('change', () => {
    openSheet(false);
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
  const hashId = decodeURIComponent(location.hash.slice(1));
  const deepLink = hashId && byId.has(hashId) ? hashId : null;
  let seen = false;
  try {
    seen = sessionStorage.getItem('rr-intro') === '1';
  } catch {}
  const doIntro = !reducedMotion && !deepLink && !seen;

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
    world.setTimeOfDay(root.dataset.tod || 'day', true);
    if (labelsBtn.getAttribute('aria-pressed') === 'false') world.setLabels(false);
    updateInsets();
    if (doIntro) {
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
      t = NOW;
      world.setTime(NOW, { immediate: true, followCam: false });
      renderTime(true);
      if (deepLink) select(deepLink, { history: false });
      else world.overview(0.01);
    }
    requestAnimationFrame(() => root.classList.add('ready'));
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
      const lane = $('.lane-proj');
      const markers = writing.filter((w) => toYear(w.date) <= T1).map(renderPostMarker).join('');
      for (const m of $$('.dot-post', lane)) lane.removeChild(m);
      lane.insertAdjacentHTML('beforeend', markers);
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
