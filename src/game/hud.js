// Game HUD: mission tracker, minimap, prompts, toasts, speedometer and touch controls.
//
//   createHud(root, { map, onSkip, onExit, onPickMission, onAction, onMissions?, touch? }) -> hud
//     root: the #app element (the HUD adds its own container and hides it until show(true))
//     map: { island: { w, d }, streets: STREETS, lots, places: PLACES, water: { creeks: [CREEK, CREEK2], pond: POND, width } }
//          places may be the PLACES object or an array of { id, x, z, ry, w, d }
//     onSkip(): "Skip to destination" pressed       onExit(): "Exit game" pressed
//     onPickMission(id): a mission chosen from the mission list
//     onAction(name): touch buttons — 'use' (enter/exit car, read), 'horn', 'jump'
//     missions(): optional, returns the current mission list; the "Missions" button opens it.
//     onMissions(): optional alternative: the button calls it (answer with hud.openMissions(list)).
//          With neither, the button opens the list last given to setMissions / openMissions.
//     onList(open): optional, the mission list opened or closed
//     onSound(on): optional, the sound toggle was pressed
//     touch: optional boolean to force the touch layout (default: (pointer: coarse), or the first touch)
//
//   hud.show(on)
//   hud.setMission({ id, index, total, title, subtitle, kindLabel, distance, accent } | null)
//   hud.setProgress({ done, total, found, foundTotal })      missions done, collectibles found
//   hud.prompt(text | null)                                   "E · Get in the car" (key chip + text); a word
//          chip like "Use · Read about Shopify" stays visible on touch, a single key hides there
//   hud.toast({ title, body, tone: 'mission' | 'egg' | 'info', ms })
//          a title like "Mission complete · Shopify" shows "Mission complete" as a kicker over "Shopify"
//   hud.setMode('foot' | 'car')                               controls help + speedometer visibility
//   hud.setSpeed(kmh)                                          car, or on foot while surging
//   hud.setSurge(power 0..1)                                  above 0.05 the speedometer shows on foot,
//          in electric blue, and fades out when power returns to 0
//   hud.setSkipProminent(bool)                                "Skip" is a quiet outline button until this
//          is true (e.g. after the first mission walked); default false
//   hud.setSound(on)                                          the sound toggle's state (no callback);
//          the toggle itself calls opts.onSound(on). V is the game's shortcut (shown as its hint).
//   hud.openMissions(list | null)                             list: [{ id, title, subtitle, kindLabel, done, active }]
//          undefined reopens the last list; null closes
//   hud.drawMap({ player: { x, z, heading, view? }, target: { x, z } | null, cars: [{ x, z }], missions: [{ id, x, z, done, active }], eggs: [{ x, z }] })
//          heading = atan2(dx, dz) (three.js rotation.y of a model facing +z). view: optional camera
//          yaw in the same convention; heading-up then turns with the camera. Call every frame.
//   hud.touchInput -> { x: -1..1, y: -1..1, run: bool, jump: bool, active: bool }
//          the virtual joystick (phones / tablets). x: +1 = right, y: +1 = forward (thumb pushed up).
//          run: the Surge / Boost toggle. jump: true while Jump / Brake is held (the handbrake in a car).
//          The same object is mutated in place, so a reference stays live.
//   hud.destroy()
//
// Extras:
//   hud.setMissions(list)        keep the list current without opening it
//   hud.missionsOpen             true while the list is open. The HUD doesn't bind Esc / M (the game
//                                does); it only takes ↑ ↓ Home End while focus is inside the list
//   hud.setReading(on)           the detail panel is open: the tracker shrinks to its buttons beside it
//                                (desktop) and the touch controls hide (phones)
//   hud.setTouch(on)             force the touch layout on / off
//   hud.setMap(partialMap)       e.g. setMap({ lots }) once the city has been built
//   hud.el                       the HUD's root element
import './hud.css';
import { createMinimap } from './minimap.js';

const svg = (body, { fill = false, vb = 24 } = {}) =>
  `<svg viewBox="0 0 ${vb} ${vb}" aria-hidden="true" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const I = {
  skip: svg('<path d="M4 6.5l7 5.5-7 5.5zM12 6.5l7 5.5-7 5.5z"/>'),
  list: svg('<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" stroke-width="2.6"/>'),
  exit: svg('<path d="M14 4h3.5A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5H14"/><path d="M10 8l-4 4 4 4M6 12h10"/>'),
  dir: svg('<path d="M12 3l6.5 17L12 16l-6.5 4z"/>', { fill: true }),
  tick: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  sparkle: svg('<path d="M12 2.5c.7 4.8 2.6 7 7.5 8-4.9 1-6.8 3.2-7.5 8-.7-4.8-2.6-7-7.5-8 4.9-1 6.8-3.2 7.5-8z"/>', { fill: true }),
  info: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.1"/>'),
  chev: svg('<path d="M6 9l6 6 6-6"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  heading: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 6.8l3.6 9.4-3.6-2-3.6 2z" fill="currentColor"/>'),
  use: svg('<path d="M9 11.5V5.8a1.6 1.6 0 0 1 3.2 0v5"/><path d="M12.2 10.2a1.6 1.6 0 0 1 3.2 0v1.3"/><path d="M15.4 11a1.6 1.6 0 0 1 3.2 0v3.5a6.5 6.5 0 0 1-6.5 6.5h-.6a6.2 6.2 0 0 1-5.1-2.7l-2.4-3.6a1.6 1.6 0 0 1 2.6-1.9L9 14.5"/>'),
  punch: svg('<path d="M8 11V8.5a1.6 1.6 0 0 1 3.2 0V10M11.2 9.4a1.6 1.6 0 0 1 3.2 0V10.5M14.4 10.4a1.6 1.6 0 0 1 3 .3V15a5 5 0 0 1-5 5h-1.2A5 5 0 0 1 7 16v-3.6a1.6 1.6 0 0 1 1-1.4"/>'),
  jump: svg('<path d="M12 17V5M6.5 10.5L12 5l5.5 5.5"/><path d="M6 20.5h12"/>'),
  brake: svg('<circle cx="12" cy="12" r="8.5"/><path d="M5.2 6.5a9 9 0 0 0 0 11M18.8 6.5a9 9 0 0 1 0 11" opacity=".5"/><path d="M12 7.8v5.2M12 16.2v.1"/>'),
  run: svg('<path d="M6.5 13.5L12 8l5.5 5.5M6.5 19L12 13.5l5.5 5.5"/>'),
  boost: svg('<path d="M13.5 3L5.5 13.5h6L10.5 21l8-10.5h-6z"/>'),
  horn: svg('<path d="M4 10.5v3a1 1 0 0 0 1 1h2l8.5 4.5v-14L7 9.5H5a1 1 0 0 0-1 1z"/><path d="M7.5 14.5l1 4.5H11l-1-4"/><path d="M19 9.5a3.6 3.6 0 0 1 0 5"/>'),
  surge: svg('<path d="M14.5 3L8 12.5h4.6L11.5 21l6.5-9.5h-4.6z"/><path d="M2.5 9h3.5M3.5 13h3M2.5 17h3.5"/>'),
  soundOn: svg('<path d="M4 10v4h3.2L12 18V6l-4.8 4z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6M18 6.8a7.5 7.5 0 0 1 0 10.4"/>'),
  soundOff: svg('<path d="M4 10v4h3.2L12 18V6l-4.8 4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
};

const FOOT_KEYS = [
  [['Mouse'], 'Look around'],
  [['W', 'A', 'S', 'D'], 'Move (or arrows)'],
  [['Left click'], 'Punch'],
  [['Shift'], 'Surge'],
  [['Space'], 'Jump'],
  [['E'], 'Use · get in a car'],
  [['H'], 'Horn'],
  [['M'], 'Missions'],
  [['T'], 'Skip to mission'],
  [['V'], 'Sound on / off'],
  [['Esc'], 'Free cursor · exit'],
];
const CAR_KEYS = [
  [['W', 'S'], 'Throttle · brake'],
  [['A', 'D'], 'Steer'],
  [['Mouse'], 'Look around'],
  [['Space'], 'Handbrake'],
  [['Shift'], 'Boost'],
  [['E'], 'Get out'],
  [['H'], 'Horn'],
  [['M'], 'Missions'],
  [['V'], 'Sound on / off'],
  [['Esc'], 'Free cursor · exit'],
];
const keysHtml = (rows, cls) =>
  `<dl class="hud-keys ${cls}">${rows.map(([keys, label]) => `<dt>${keys.map((k) => `<kbd>${k}</kbd>`).join('')}</dt><dd>${label}</dd>`).join('')}</dl>`;

const TEMPLATE = `
  <section class="hud-tracker card" aria-label="Current mission">
    <span class="hud-kicker hud-m-kind">Free roam</span>
    <div class="hud-actions">
      <button type="button" class="hud-skip" hidden title="Skip to destination">${I.skip}<span>Skip</span><kbd>T</kbd></button>
      <button type="button" class="hud-ib hud-missions-btn" aria-haspopup="dialog" aria-expanded="false" aria-label="Missions" title="Missions (M)">${I.list}<kbd>M</kbd></button>
      <button type="button" class="hud-ib hud-sound" aria-pressed="true" aria-label="Sound" title="Sound on (V)"><span class="i-on">${I.soundOn}</span><span class="i-off">${I.soundOff}</span><kbd>V</kbd></button>
      <button type="button" class="hud-ib hud-exit" aria-label="Exit game" title="Exit game (Esc)">${I.exit}<kbd>Esc</kbd></button>
    </div>
    <p class="hud-m-title"></p>
    <span class="hud-sr hud-m-sub"></span>
    <span class="hud-dist" hidden><span class="hud-dir">${I.dir}</span><b></b><i>m</i></span>
    <div class="hud-prog" hidden>
      <span class="hud-pips" aria-hidden="true"></span>
      <span class="hud-prog-m"><b>0</b>/<b>0</b></span>
      <span class="hud-prog-e" hidden>${I.sparkle}<b>0</b>/<b>0</b></span>
    </div>
  </section>
  <div class="hud-toasts" role="status" aria-live="polite"></div>
  <div class="hud-map card">
    <button type="button" class="hud-map-mode" aria-pressed="false" aria-label="North up" title="Map: heading up (click for north up)">
      <span class="i-h">${I.heading}</span><span class="i-n" aria-hidden="true">N</span>
    </button>
  </div>
  <div class="hud-speedo card" aria-hidden="true">
    <div class="hud-speedo-n"><b class="hud-kmh">0</b><span class="hud-kicker">km/h</span><span class="hud-surge-i">${I.surge}</span></div>
    <span class="hud-gauge"><i></i></span>
  </div>
  <div class="hud-prompt card" role="status" aria-live="polite" hidden></div>
  <aside class="hud-help" aria-label="Controls">
    <div class="hud-help-card">
      <button type="button" class="hud-help-head" aria-expanded="true"><span class="hud-kicker">Controls</span>${I.chev}</button>
      ${keysHtml(FOOT_KEYS, 'hud-keys-foot')}
      ${keysHtml(CAR_KEYS, 'hud-keys-car')}
    </div>
    <button type="button" class="hud-help-q" aria-label="Show controls" title="Controls">?</button>
  </aside>
  <div class="hud-touch">
    <div class="hud-zone">
      <div class="hud-stick"><div class="hud-knob"></div><span class="hud-stick-hint">Drag to move</span></div>
    </div>
    <div class="hud-pad">
      <button type="button" class="hud-tb" data-act="horn" aria-label="Horn">${I.horn}</button>
      <button type="button" class="hud-tb" data-act="run" aria-pressed="false" aria-label="Surge">
        <span class="hud-foot">${I.surge}</span><span class="hud-car">${I.boost}</span>
        <span class="hud-foot">Surge</span><span class="hud-car">Boost</span>
      </button>
      <button type="button" class="hud-tb" data-act="jump" aria-label="Jump">
        <span class="hud-foot">${I.jump}</span><span class="hud-car">${I.brake}</span>
        <span class="hud-foot">Jump</span><span class="hud-car">Brake</span>
      </button>
      <button type="button" class="hud-tb" data-act="punch" aria-label="Punch">${I.punch}<span class="hud-foot">Punch</span></button>
      <button type="button" class="hud-tb" data-act="use" aria-label="Use">
        <span class="hud-foot">${I.use}</span><span class="hud-car">${I.exit}</span>
        <span class="hud-foot">Use</span><span class="hud-car">Get out</span>
      </button>
    </div>
  </div>
  <div class="hud-missions card" role="dialog" aria-label="Missions" hidden>
    <div class="hud-missions-head">
      <span class="hud-kicker">Missions</span>
      <span class="hud-missions-count"></span>
      <button type="button" class="hud-x" aria-label="Close missions">${I.x}</button>
    </div>
    <ul class="hud-mlist"></ul>
    <div class="hud-missions-foot"><span><kbd>↑</kbd><kbd>↓</kbd> choose</span><span><kbd>↵</kbd> go</span><span><kbd>Esc</kbd> close</span></div>
  </div>`;

const STORE = 'rr-hud';
const store = {
  get() {
    try {
      return JSON.parse(localStorage.getItem(STORE)) || {};
    } catch {
      return {};
    }
  },
  set(patch) {
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...store.get(), ...patch }));
    } catch {
      /* private mode */
    }
  },
};

export function createHud(root, opts = {}) {
  const noop = () => {};
  const { onSkip = noop, onExit = noop, onPickMission = noop, onAction = noop, onMissions = null } = opts;

  const el = document.createElement('div');
  el.className = 'hud';
  el.hidden = true;
  el.dataset.mode = 'foot';
  el.innerHTML = TEMPLATE;
  root.appendChild(el);
  const $ = (s) => el.querySelector(s);

  const ui = {
    tracker: $('.hud-tracker'),
    kind: $('.hud-m-kind'),
    dist: $('.hud-dist'),
    distN: $('.hud-dist b'),
    distU: $('.hud-dist i'),
    dir: $('.hud-dir'),
    title: $('.hud-m-title'),
    sub: $('.hud-m-sub'),
    skip: $('.hud-skip'),
    missionsBtn: $('.hud-missions-btn'),
    exit: $('.hud-exit'),
    sound: $('.hud-sound'),
    prog: $('.hud-prog'),
    pips: $('.hud-pips'),
    progM: $('.hud-prog-m'),
    progE: $('.hud-prog-e'),
    toasts: $('.hud-toasts'),
    map: $('.hud-map'),
    mapMode: $('.hud-map-mode'),
    kmh: $('.hud-kmh'),
    gauge: $('.hud-gauge i'),
    prompt: $('.hud-prompt'),
    help: $('.hud-help'),
    helpHead: $('.hud-help-head'),
    helpQ: $('.hud-help-q'),
    zone: $('.hud-zone'),
    stick: $('.hud-stick'),
    knob: $('.hud-knob'),
    use: $('.hud-tb[data-act="use"]'),
    run: $('.hud-tb[data-act="run"]'),
    dialog: $('.hud-missions'),
    mcount: $('.hud-missions-count'),
    mlist: $('.hud-mlist'),
    mclose: $('.hud-x'),
  };
  const cleanups = [];
  const capture = (node, id) => {
    try {
      node.setPointerCapture(id);
    } catch {
      /* pointer already gone */
    }
  };
  const on = (target, type, fn, o) => {
    target.addEventListener(type, fn, o);
    cleanups.push(() => target.removeEventListener(type, fn, o));
  };

  let shown = false;
  let mode = 'foot';
  let progress = { done: 0, total: 0, found: 0, foundTotal: 0 };
  let mission = null;
  let missionList = [];
  let lastArrow = null;

  // ---------------------------------------------------------------- minimap
  const prefs = store.get();
  const minimap = createMinimap(ui.map, opts.map || {}, {
    colorsFrom: el,
    radius: () => (mode === 'car' ? 84 : 56),
  });
  const setNorthUp = (northUp) => {
    minimap.setNorthUp(northUp);
    ui.mapMode.setAttribute('aria-pressed', String(northUp));
    ui.mapMode.setAttribute('aria-label', 'North up');
    ui.mapMode.title = northUp ? 'Map: north up (click for heading up)' : 'Map: heading up (click for north up)';
  };
  setNorthUp(!!prefs.northUp);
  on(ui.mapMode, 'click', () => {
    const next = !minimap.northUp;
    setNorthUp(next);
    store.set({ northUp: next });
  });
  // theme / time of day: re-read the palette and re-render the static layer
  const themeObs = new MutationObserver(() => minimap.refresh());
  themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  cleanups.push(() => themeObs.disconnect());

  // ---------------------------------------------------------------- tracker
  on(ui.skip, 'click', () => onSkip());
  on(ui.exit, 'click', () => onExit());
  on(ui.missionsBtn, 'click', () => {
    if (dialogOpen) return closeMissions();
    if (onMissions) onMissions();
    else openMissions(typeof opts.missions === 'function' ? opts.missions() : undefined);
  });

  const fmtDist = (d) => {
    if (d < 1000) return [String(Math.max(0, Math.round(d))), 'm'];
    return [(d / 1000).toFixed(d < 10000 ? 1 : 0), 'km'];
  };
  let lastDist = '';
  const FREE_TITLE = 'Pick a mission, or explore';
  function setMission(m) {
    mission = m || null;
    const has = !!mission;
    ui.tracker.classList.toggle('has-m', has);
    ui.skip.hidden = !has;
    if (!has) {
      el.style.removeProperty('--m-accent');
      ui.kind.textContent = 'Free roam';
      ui.title.textContent = FREE_TITLE;
      ui.title.removeAttribute('title');
      ui.sub.textContent = '';
      ui.dist.hidden = true;
      lastDist = '';
      return;
    }
    // called ~10×/s with the same mission: only touch what changed, never re-animate
    const kind = m.kindLabel || (m.index != null && m.total ? `Story · ${m.index} of ${m.total}` : 'Mission');
    if (ui.kind.textContent !== kind) ui.kind.textContent = kind;
    const t = m.title || '';
    if (ui.title.textContent !== t) ui.title.textContent = t;
    const tip = m.subtitle ? `${t} · ${m.subtitle}` : t;
    if (ui.title.title !== tip) ui.title.title = tip;
    if (ui.sub.textContent !== (m.subtitle || '')) ui.sub.textContent = m.subtitle || '';
    if (m.accent) el.style.setProperty('--m-accent', m.accent);
    else el.style.removeProperty('--m-accent');
    const d = m.distance;
    if (d == null || !Number.isFinite(d)) {
      ui.dist.hidden = true;
      lastDist = '';
    } else {
      ui.dist.hidden = false;
      const here = d < 4;
      const [n, u] = here ? ['Here', ''] : fmtDist(d);
      const key = n + u;
      if (key !== lastDist) {
        lastDist = key;
        ui.distN.textContent = n;
        ui.distU.textContent = u;
        ui.dist.classList.toggle('here', here);
        ui.dir.hidden = here;
      }
    }
    const skipTip = t ? `Skip to ${t} (T)` : 'Skip to destination (T)';
    if (ui.skip.title !== skipTip) ui.skip.title = skipTip;
  }
  setMission(null);

  function setProgress({ done = 0, total = 0, found = 0, foundTotal = 0 } = {}) {
    ui.prog.hidden = !total && !foundTotal;
    const pips = total <= 16 ? total : 0;
    if (ui.pips.childElementCount !== pips) ui.pips.innerHTML = '<i></i>'.repeat(pips);
    [...ui.pips.children].forEach((p, i) => p.classList.toggle('on', i < done));
    ui.progM.innerHTML = total ? `<b>${done}</b>/${total} done` : '';
    ui.progM.title = `${done} of ${total} missions done`;
    ui.progE.hidden = !foundTotal;
    ui.progE.innerHTML = `${I.sparkle}<b>${found}</b>/${foundTotal}`;
    ui.progE.title = `${found} of ${foundTotal} secrets found`;
    if (dialogOpen) renderMissions();
    progress = { done, total, found, foundTotal };
  }

  // ---------------------------------------------------------------- prompt
  let promptText = null;
  function prompt(text) {
    text = text || null;
    if (text === promptText) return;
    promptText = text;
    ui.use.classList.toggle('ready', !!text);
    if (!text) {
      ui.prompt.hidden = true;
      return;
    }
    const m = /^(\S{1,6})\s+·\s+(.+)$/.exec(text);
    ui.prompt.replaceChildren();
    if (m) {
      const k = document.createElement('kbd');
      k.textContent = m[1];
      if (/^[A-Z][a-z]+$/.test(m[1]) && !/^(Esc|Shift|Space|Enter|Tab|Ctrl|Alt)$/.test(m[1])) k.className = 'hud-word';
      const s = document.createElement('span');
      s.textContent = m[2];
      ui.prompt.append(k, s);
    } else {
      const s = document.createElement('span');
      s.textContent = text;
      ui.prompt.append(s);
    }
    ui.prompt.classList.toggle('no-key', !m);
    ui.prompt.hidden = false;
    // restart the entrance animation
    ui.prompt.style.animation = 'none';
    void ui.prompt.offsetWidth;
    ui.prompt.style.animation = '';
  }

  // ---------------------------------------------------------------- toasts
  const TONE_ICON = { mission: I.tick, egg: I.sparkle, info: I.info };
  const toastTimers = new Set();
  function toast({ title = '', body = '', tone = 'info', ms = 3800, accent } = {}) {
    const t = document.createElement('div');
    t.className = `hud-toast card tone-${TONE_ICON[tone] ? tone : 'info'}`;
    if (accent) t.style.setProperty('--t-accent', accent);
    const icon = document.createElement('span');
    icon.className = 'hud-toast-i';
    icon.innerHTML = TONE_ICON[tone] || I.info;
    const text = document.createElement('div');
    const split = /^(.{2,40}?)\s+·\s+(.+)$/.exec(title);
    if (split) {
      const k = document.createElement('span');
      k.className = 'hud-kicker hud-toast-k';
      k.textContent = split[1];
      const tt = document.createElement('span');
      tt.className = 'hud-toast-t serif';
      tt.textContent = split[2];
      text.append(k, tt);
    } else {
      const tt = document.createElement('span');
      tt.className = 'hud-toast-t';
      tt.textContent = title;
      text.append(tt);
    }
    const b = document.createElement('span');
    b.className = 'hud-toast-b';
    b.textContent = body || '';
    text.append(b);
    t.append(icon, text);
    ui.toasts.prepend(t);
    while (ui.toasts.childElementCount > 3) ui.toasts.lastElementChild.remove();
    requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('in')));
    const kill = () => {
      t.classList.remove('in');
      t.classList.add('out');
      const rm = setTimeout(() => t.remove(), 320);
      toastTimers.add(rm);
    };
    toastTimers.add(setTimeout(kill, Math.max(1200, ms)));
    return { close: kill };
  }

  // ---------------------------------------------------------------- mode + speed
  function setMode(next) {
    mode = next === 'car' ? 'car' : 'foot';
    el.dataset.mode = mode;
    ui.use.setAttribute('aria-label', mode === 'car' ? 'Get out' : 'Use');
    $('.hud-tb[data-act="jump"]').setAttribute('aria-label', mode === 'car' ? 'Handbrake' : 'Jump');
    ui.run.setAttribute('aria-label', mode === 'car' ? 'Boost' : 'Surge');
    if (mode === 'foot') setSpeed(0);
  }
  let lastKmh = -1;
  function setSpeed(kmh) {
    const v = Math.max(0, Math.round(Math.abs(kmh || 0)));
    if (v === lastKmh) return;
    lastKmh = v;
    ui.kmh.textContent = String(v);
    ui.gauge.style.transform = `scaleX(${Math.min(1, v / 140)})`;
  }
  // Surge (Shift on foot): above 0.05 the speedometer shows on foot too, in electric blue, and
  // fades out once the power is back to 0.
  let surge = 0;
  function setSurge(power) {
    const p = Math.max(0, Math.min(1, Number(power) || 0));
    const was = surge > 0.05;
    if (Math.abs(p - surge) < 0.02 && was === p > 0.05) return;
    surge = p;
    el.style.setProperty('--surge', p.toFixed(2));
    if (was !== p > 0.05) el.classList.toggle('surging', p > 0.05);
  }

  // ---------------------------------------------------------------- sound
  let soundOn = true;
  function setSound(v, fromUser = false) {
    soundOn = !!v;
    ui.sound.setAttribute('aria-pressed', String(soundOn));
    ui.sound.title = soundOn ? 'Sound on (V)' : 'Sound off (V)';
    if (fromUser) opts.onSound?.(soundOn);
  }
  on(ui.sound, 'click', () => setSound(!soundOn, true));

  // ---------------------------------------------------------------- controls help
  // Open when the game starts; folds to a "?" chip after 3 s of movement. Hovering or focusing the
  // chip peeks at the card; clicking pins it open (then it no longer folds by itself).
  const help = { open: true, pinned: false, userFolded: false, moved: 0, t: 0, x: NaN, z: NaN };
  const setHelp = (open) => {
    help.open = open;
    ui.help.classList.toggle('folded', !open);
    ui.helpHead.setAttribute('aria-expanded', String(open));
    ui.helpQ.setAttribute('aria-expanded', String(open));
  };
  on(ui.helpHead, 'click', (e) => {
    if (e.detail) ui.helpHead.blur(); // a mouse click must not leave a focus ring over the city
    if (help.open) {
      setHelp(false);
      help.pinned = false;
      help.userFolded = true;
    } else {
      setHelp(true);
      help.pinned = true;
    }
  });
  on(ui.helpQ, 'click', (e) => {
    setHelp(true);
    help.pinned = true;
    if (!e.detail) ui.helpHead.focus({ preventScroll: true }); // keyboard only
  });
  function trackMovement(p) {
    if (!help.open || help.pinned || !p) return;
    const now = performance.now();
    const dt = help.t ? Math.min(0.1, (now - help.t) / 1000) : 0;
    help.t = now;
    if (Math.hypot(p.x - help.x, p.z - help.z) > 0.01) help.moved += dt;
    help.x = p.x;
    help.z = p.z;
    if (help.moved >= 3) setHelp(false);
  }

  // ---------------------------------------------------------------- missions list
  let dialogOpen = false;
  let returnFocus = null;
  function renderMissions() {
    const list = missionList || [];
    const done = list.filter((m) => m.done).length;
    ui.mcount.textContent = list.length ? `${done} of ${list.length} done` : '';
    const frag = document.createDocumentFragment();
    const groupOf = (m) => (m.kindLabel || '').split('·')[0].trim();
    const grouped = new Set(list.map(groupOf)).size > 1;
    let lastGroup = null;
    for (const m of list) {
      const group = groupOf(m);
      if (grouped && group && group !== lastGroup) {
        const h = document.createElement('h3');
        h.textContent = group === 'Story' ? 'Story' : group === 'Place' ? 'Places' : group;
        frag.append(h);
      }
      lastGroup = group;
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `hud-mrow${m.done ? ' done' : ''}${m.active ? ' active' : ''}`;
      b.dataset.id = m.id;
      const main = document.createElement('span');
      // under a group heading, "Story · 3 of 9" reads as "3 of 9"; a lone "Place" needs no kicker
      const kicker = grouped && group ? (m.kindLabel || '').slice(group.length).replace(/^\s*·\s*/, '') : m.kindLabel;
      if (kicker) {
        const k = document.createElement('span');
        k.className = 'hud-mrow-k';
        k.textContent = kicker;
        main.append(k);
      }
      const t = document.createElement('span');
      t.className = 'hud-mrow-t';
      t.textContent = m.title || m.id;
      main.append(t);
      if (m.subtitle) {
        const s = document.createElement('span');
        s.className = 'hud-mrow-s';
        s.textContent = m.subtitle;
        main.append(s);
      }
      const st = document.createElement('span');
      st.className = 'hud-mrow-st';
      if (m.active) st.textContent = 'Current';
      else if (m.done) st.innerHTML = `${I.tick}Done`;
      b.setAttribute('aria-label', `${m.title || m.id}${m.kindLabel ? `, ${m.kindLabel}` : ''}${m.active ? ', current' : m.done ? ', done' : ''}`);
      if (m.active) b.setAttribute('aria-current', 'true');
      b.append(main, st);
      li.append(b);
      frag.append(li);
    }
    ui.mlist.replaceChildren(frag);
  }
  function openMissions(list) {
    if (list === null) return closeMissions();
    if (Array.isArray(list)) missionList = list;
    renderMissions();
    if (dialogOpen) return;
    dialogOpen = true;
    returnFocus = document.activeElement;
    ui.dialog.hidden = false;
    ui.missionsBtn.setAttribute('aria-expanded', 'true');
    opts.onList?.(true);
    const first = ui.mlist.querySelector('.hud-mrow.active') || ui.mlist.querySelector('.hud-mrow:not(.done)') || ui.mlist.querySelector('.hud-mrow');
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: 'nearest' });
  }
  function closeMissions() {
    if (!dialogOpen) return;
    dialogOpen = false;
    ui.dialog.hidden = true;
    ui.missionsBtn.setAttribute('aria-expanded', 'false');
    if (returnFocus && el.contains(returnFocus) && !returnFocus.closest('.hud-missions')) returnFocus.focus({ preventScroll: true });
    else if (document.activeElement && ui.dialog.contains(document.activeElement)) document.activeElement.blur();
    returnFocus = null;
    opts.onList?.(false);
  }
  on(ui.mclose, 'click', closeMissions);
  on(ui.mlist, 'click', (e) => {
    const b = e.target.closest('.hud-mrow');
    if (!b) return;
    closeMissions();
    onPickMission(b.dataset.id);
  });
  // Arrow keys move through the list while focus is in it. Esc / M belong to the game's own key
  // handler (it toggles with hud.missionsOpen / openMissions), so they pass through untouched.
  on(
    window,
    'keydown',
    (e) => {
      if (!dialogOpen || !ui.dialog.contains(document.activeElement)) return;
      const rows = [...ui.mlist.querySelectorAll('.hud-mrow')];
      const i = rows.indexOf(document.activeElement);
      const go = (j) => {
        const r = rows[Math.max(0, Math.min(rows.length - 1, j))];
        r?.focus();
        r?.scrollIntoView({ block: 'nearest' });
      };
      switch (e.key) {
        case 'ArrowDown':
          go(i < 0 ? 0 : i + 1);
          break;
        case 'ArrowUp':
          go(i < 0 ? rows.length - 1 : i - 1);
          break;
        case 'Home':
          go(0);
          break;
        case 'End':
          go(rows.length - 1);
          break;
        default:
          return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  on(
    document,
    'pointerdown',
    (e) => {
      if (!dialogOpen) return;
      if (ui.dialog.contains(e.target) || ui.missionsBtn.contains(e.target)) return;
      closeMissions();
    },
    true,
  );

  // ---------------------------------------------------------------- touch: joystick + buttons
  const touchInput = { x: 0, y: 0, run: false, jump: false, active: false };
  const coarse = matchMedia('(pointer: coarse)');
  let touchForced = opts.touch;
  const applyTouch = () => {
    const t = touchForced ?? coarse.matches;
    if (t) el.dataset.touch = '';
    else delete el.dataset.touch;
    requestAnimationFrame(() => {
      idleStick();
      measure();
    });
  };
  on(coarse, 'change', applyTouch);
  on(
    window,
    'touchstart',
    () => {
      if (touchForced === undefined && !('touch' in el.dataset)) {
        touchForced = true;
        applyTouch();
      }
    },
    { passive: true, once: true },
  );

  const STICK_R = 46; // knob travel (px)
  const DEAD = 0.12;
  let stickId = null;
  let ox = 0;
  let oy = 0;
  const placeStick = (x, y) => {
    ui.stick.style.transform = `translate(${x}px, ${y}px)`;
  };
  function idleStick() {
    const r = ui.zone.getBoundingClientRect();
    if (!r.width) return;
    const inset = parseFloat(getComputedStyle(el).getPropertyValue('--gap')) || 10;
    placeStick(Math.min(r.width / 2, 78 + inset), r.height - 92);
  }
  function stickMove(e) {
    const r = ui.zone.getBoundingClientRect();
    let dx = e.clientX - ox;
    let dy = e.clientY - oy;
    const L = Math.hypot(dx, dy);
    if (L > STICK_R) {
      // drag past the rim and the base follows the thumb
      const pull = (L - STICK_R) / L;
      ox += dx * pull;
      oy += dy * pull;
      ox = Math.max(r.left + 40, Math.min(r.right - 40, ox));
      oy = Math.max(r.top + 40, Math.min(r.bottom - 40, oy));
      placeStick(ox - r.left, oy - r.top);
      dx = e.clientX - ox;
      dy = e.clientY - oy;
      const L2 = Math.hypot(dx, dy);
      if (L2 > STICK_R) {
        dx *= STICK_R / L2;
        dy *= STICK_R / L2;
      }
    }
    ui.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    let nx = dx / STICK_R;
    let ny = -dy / STICK_R;
    const m = Math.hypot(nx, ny);
    if (m < DEAD) {
      nx = 0;
      ny = 0;
    } else {
      const f = Math.min(1, (m - DEAD) / (1 - DEAD)) / m;
      nx *= f;
      ny *= f;
    }
    touchInput.x = nx;
    touchInput.y = ny;
  }
  on(ui.zone, 'pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId;
    capture(ui.zone, e.pointerId);
    const r = ui.zone.getBoundingClientRect();
    ox = Math.max(r.left + 40, Math.min(r.right - 40, e.clientX));
    oy = Math.max(r.top + 40, Math.min(r.bottom - 40, e.clientY));
    placeStick(ox - r.left, oy - r.top);
    ui.stick.classList.add('on', 'used');
    touchInput.active = true;
    stickMove(e);
    e.preventDefault();
  });
  on(ui.zone, 'pointermove', (e) => {
    if (e.pointerId === stickId) stickMove(e);
  });
  const stickEnd = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    touchInput.x = 0;
    touchInput.y = 0;
    touchInput.active = false;
    ui.knob.style.transform = '';
    ui.stick.classList.remove('on');
    idleStick();
  };
  on(ui.zone, 'pointerup', stickEnd);
  on(ui.zone, 'pointercancel', stickEnd);
  on(ui.zone, 'lostpointercapture', stickEnd);

  const setRun = (v) => {
    touchInput.run = v;
    ui.run.setAttribute('aria-pressed', String(v));
  };
  const press = (act) => {
    if (act === 'run') return setRun(!touchInput.run);
    if (act === 'jump') touchInput.jump = true;
    onAction(act);
  };
  const release = (act) => {
    if (act === 'jump') touchInput.jump = false;
  };
  for (const b of el.querySelectorAll('.hud-tb')) {
    const act = b.dataset.act;
    let lastPointer = 0;
    let held = null;
    on(b, 'pointerdown', (e) => {
      e.preventDefault(); // no focus ring, no synthetic click, no long-press menu
      lastPointer = performance.now();
      held = e.pointerId;
      capture(b, e.pointerId);
      b.classList.add('down');
      press(act);
    });
    const up = (e) => {
      if (e.pointerId !== held) return;
      held = null;
      b.classList.remove('down');
      release(act);
    };
    on(b, 'pointerup', up);
    on(b, 'pointercancel', up);
    on(b, 'lostpointercapture', up);
    on(b, 'contextmenu', (e) => e.preventDefault());
    on(b, 'click', () => {
      if (performance.now() - lastPointer < 800) return; // already handled on pointerdown
      press(act); // keyboard / switch access
      release(act);
    });
  }

  // ---------------------------------------------------------------- layout measurements
  // --hud-stack: where the top-left / top-right cluster ends, so phone toasts sit beneath it
  function measure() {
    if (!shown) return;
    const box = el.getBoundingClientRect();
    const map = ui.map.getBoundingClientRect();
    const top = box.top;
    const b = Math.max(ui.tracker.getBoundingClientRect().bottom, map.top < box.top + box.height / 2 ? map.bottom : 0);
    el.style.setProperty('--hud-stack', `${Math.round(b - top)}px`);
  }
  const ro = new ResizeObserver(() => {
    measure();
    if (stickId === null) idleStick();
  });
  ro.observe(ui.tracker);
  ro.observe(el);
  cleanups.push(() => ro.disconnect());

  applyTouch();

  // ---------------------------------------------------------------- public API
  function show(v) {
    shown = !!v;
    el.hidden = !shown;
    if (!shown) {
      closeMissions();
      touchInput.x = 0;
      touchInput.y = 0;
      touchInput.jump = false;
      touchInput.active = false;
      stickId = null;
    } else {
      if (!help.pinned && !help.userFolded) {
        setHelp(true);
        help.moved = 0;
        help.t = 0;
        help.x = help.z = NaN;
      }
      requestAnimationFrame(() => {
        minimap.resize();
        idleStick();
        measure();
      });
    }
  }

  function drawMap(state = {}) {
    if (!shown) return;
    trackMovement(state.player);
    const accent = state.accent || mission?.accent;
    const res = minimap.draw(accent ? { ...state, accent } : state);
    if (res.arrow != null) {
      const deg = Math.round((res.arrow * 180) / Math.PI);
      if (deg !== lastArrow) {
        lastArrow = deg;
        ui.dir.style.transform = `rotate(${deg}deg)`;
      }
      ui.dir.style.visibility = '';
    } else if (lastArrow !== null) {
      lastArrow = null;
      ui.dir.style.visibility = 'hidden';
    }
  }

  function destroy() {
    for (const fn of cleanups) fn();
    for (const t of toastTimers) clearTimeout(t);
    minimap.destroy();
    el.remove();
  }

  return {
    el,
    show,
    setMission,
    setProgress,
    prompt,
    toast,
    setMode,
    setSpeed,
    openMissions,
    setMissions(list) {
      missionList = Array.isArray(list) ? list : [];
      if (dialogOpen) renderMissions();
    },
    get missionsOpen() {
      return dialogOpen;
    },
    get progress() {
      return progress;
    },
    drawMap,
    touchInput,
    setSurge,
    setSkipProminent(v) {
      ui.tracker.classList.toggle('skip-strong', !!v);
    },
    setSound(v) {
      setSound(v);
    },
    get sound() {
      return soundOn;
    },
    setReading(v) {
      el.classList.toggle('reading', !!v);
      if (v) closeMissions();
    },
    setTouch(v) {
      touchForced = v == null ? undefined : !!v;
      applyTouch();
    },
    setMap(partial) {
      minimap.setMap(partial || {});
    },
    destroy,
  };
}
