// The game layer: walk (or drive) around the city as Ruben, follow missions to each part of his
// story, read about it on arrival, and find what's hidden. Built on the world's hooks
// (addTick, setCameraOverride, setPlayerPos) and the shared colliders.
import { Vector3 } from 'three';
import { TREE_FADE, smashProps } from '../world/city-assets.js';
import { smashPrims } from '../world/prims.js';
import { PLACES, HW, HD, POND, STREETS, CREEK, CREEK2, CREEK_W, ROAD_W, SIDEWALK, SPREAD, road, nearestStreet, rng, clampPlay } from '../world/layout.js';
import { heightAt, WATER_Y } from '../world/terrain.js';
import { colliders } from '../world/colliders.js';
import { U } from '../world/materials.js';
import { skills } from '../content.js';
import { createHud } from './hud.js';
import { Beacon, Collectibles, Debris, Fireworks } from './fx.js';
import { createAudio } from './audio.js';
import { loadHero } from './hero.js';
import { SkillWords } from './words.js';
import { SurgeFx } from './surge.js';

const STORY = ['waterloo', 'jenna', 'shopify', 'sevino', 'studio', 'prime', 'studio3d', 'stripe', 'robinhood'];
const EXTRA = ['blog', 'contact', 'graduation'];

// Movement feel. A Quake-style ground model (friction first, then acceleration only along the
// wished direction) gives snappy starts and short glides to a stop; air control can steer but not
// add speed past a cap, so momentum carries through jumps. Timings follow fast arena shooters,
// speeds are scaled for a city on foot.
const JOG = 6.4; // default pace (world units; the world is ~1.5× human scale)
const SPRINT = 10.6; // above this, letting go means a skid
const SURGE = 42; // Shift: the speedster surge (~100 km/h at human scale)
const KMH = 3.6 / 1.5; // world m/s → displayed km/h
const SURGE_TURN = 3.6; // rad/s at full surge speed: carve, don't pivot
const SURGE_RAMP = 0.45; // seconds to full power
const FRICTION = 9.5;
const STOP_SPEED = 2;
const ACCEL = 14.5;
const AIR_ACCEL = 34;
const AIR_CAP = 6.8;
const TURN = 14; // how fast he turns to face where he is going
const JUMP_V = 9.6;
const DOUBLE_V = 8.8;
const GRAVITY = 25;
const FALL_MUL = 1.45; // fall a little faster than you rise: a snappy, readable arc
const CUT_MUL = 0.5; // letting go of jump early cuts the rise (variable jump height)
const COYOTE = 0.13; // grace period to jump after walking off an edge
const BUFFER = 0.14; // a jump pressed just before landing still happens
const STEP = 0.52; // step up onto kerbs, benches and low walls
const R = 0.65; // the player's collision radius
const TIGHT = 0.4; // his shoulders: never closer to a wall than this, however tight the gap
const BODY = 2.3; // how much headroom he needs to walk under things
const EYE = 2.4;
const LOOK = 0.0024; // radians per pixel of mouse movement
const CAM_FLOOR = 0.6; // the camera never sinks below this height

const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];

const SECRETS = {
  car: { title: 'Secret found · The prototype', body: 'Someone left the keys in it.' },
  edge: { title: 'Secret found · Edge of the world', body: 'Turns out the city does end somewhere.' },
  splash: { title: 'Secret found · Car wash', body: 'Cars are not boats. Noted.' },
  geese: { title: 'Secret found · Goose diplomacy', body: 'The Waterloo geese honk back. They always win.' },
  konami: { title: 'Secret found · ↑↑↓↓←→←→BA', body: 'Fireworks, as is tradition.' },
  speed: { title: 'Secret found · 120 km/h', body: 'Ship fast, drive faster.' },
  squares: { title: 'All squares found', body: 'Golden hoodie unlocked.' },
};

const lerpAngle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** Distance from (x, z) to a landmark's footprint box (0 inside). */
function boxDist(pl, x, z) {
  const dx = x - pl.x;
  const dz = z - pl.z;
  const c = Math.cos(pl.ry);
  const s = Math.sin(pl.ry);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const ex = Math.max(0, Math.abs(lx) - pl.w / 2);
  const ez = Math.max(0, Math.abs(lz) - pl.d / 2);
  return Math.hypot(ex, ez);
}

/** A walkable spot in front of a landmark, on the side facing its street. */
function entryPoint(pl) {
  const ns = nearestStreet(pl.x, pl.z);
  const p = ns.street.path.pointAt(ns.s);
  let dx = p.x - pl.x;
  let dz = p.z - pl.z;
  const L = Math.hypot(dx, dz) || 1;
  dx /= L;
  dz /= L;
  // half-extent of the (rotated) box along that direction
  const c = Math.cos(pl.ry);
  const s = Math.sin(pl.ry);
  const lx = Math.abs(dx * c - dz * s);
  const lz = Math.abs(dx * s + dz * c);
  const ext = Math.min(lx > 1e-4 ? pl.w / 2 / lx : 1e9, lz > 1e-4 ? pl.d / 2 / lz : 1e9);
  const out = colliders.resolve(pl.x + dx * (ext + 2.4), pl.z + dz * (ext + 2.4), 0.7);
  return { x: out.x, z: out.z, facing: Math.atan2(-dx, -dz) };
}

function insideSolid(o, x, z, y, pad) {
  if (o.h < y || o.y0 > y || o.carsOnly || o.kind === 'tree' || o.kind === 'post' || o.kind === 'lamp' || o.kind === 'bin' || o.kind === 'hydrant' || o.kind === 'bollard') return false;
  if (o.type === 'circle') return Math.hypot(x - o.x, z - o.z) < o.r + pad;
  const dx = x - o.x;
  const dz = z - o.z;
  const lx = dx * o.c - dz * o.s;
  const lz = dx * o.s + dz * o.c;
  return Math.abs(lx) < o.hw + pad && Math.abs(lz) < o.hd + pad;
}

function groundAt(x, z) {
  if (Math.abs(x) > HW - 0.2 || Math.abs(z) > HD - 0.2) return -Infinity; // off the island
  const h = heightAt(x, z);
  if (h > -0.05) return 0;
  if (h < WATER_Y && U.uFreeze.value > 0.5) return WATER_Y + 0.03; // frozen: walk on the ice
  // bridges: streets stay level over the water
  const ns = nearestStreet(x, z);
  if (ns && ns.dist < ns.street.width / 2 + 0.6) return 0;
  return h;
}

/** Spots for the hidden squares: a few hand-placed, the rest in quiet corners of the island. */
function squareSpots() {
  const spots = [
    { x: POND.x, y: 0.25, z: POND.z }, // the middle of the goose pond
    { x: HW - 7.5, y: 1.1, z: HD - 7.5 },
    { x: -HW + 7.5, y: 1.1, z: -HD + 7.5 },
    { x: -HW + 7.5, y: 1.1, z: HD - 7.5 },
    { x: HW - 7.5, y: 3.4, z: -HD + 7.5 }, // needs a jump
  ];
  const r = rng(2027);
  let tries = 0;
  while (spots.length < 12 && tries++ < 4000) {
    const x = (r() * 2 - 1) * (HW - 8);
    const z = (r() * 2 - 1) * (HD - 8);
    if (heightAt(x, z) < -0.05) continue;
    if (colliders.query(x, z, 2.2).length) continue;
    const ns = nearestStreet(x, z);
    if (ns && ns.dist < ns.street.width / 2 + 3) continue;
    if (spots.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 24 * 24)) continue;
    spots.push({ x, y: spots.length % 3 === 0 ? 3.4 : 1.3, z });
  }
  return spots;
}

/**
 * createGame(world, { items, accent, onStart, onStop, onRead, onCloseRead, nextTod, reducedMotion })
 *   items: the landmarks (content.landmarks()); accent(id) -> CSS colour or null
 *   onRead(id) / onCloseRead(): open / close the detail panel for a landmark
 */
export function createGame(world, opts) {
  const { scene, camera, canvas, ruben, vehicles, geese } = world;
  const reducedMotion = !!opts.reducedMotion;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const shadowAt = { n: 0, x: 0, z: 0 }; // last shadow-map redraw in the game view
  const byId = new Map(opts.items.map((i) => [i.id, i]));
  // Progress lives only as long as the page: every reload starts the story over.
  const state = { done: new Set(), squares: new Set(), secrets: new Set(), active: null };
  try {
    localStorage.removeItem('rr-game-v1'); // progress saved by older versions of the site
  } catch {}

  const cssColor = (c) => {
    if (!c) return '#ffd166';
    const m = /^var\((--[\w-]+)\)$/.exec(c);
    return m ? getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() || '#ffd166' : c;
  };

  // ---------- missions ----------
  const storyIds = STORY.filter((id) => byId.has(id) && PLACES[id]);
  const missions = [...storyIds, ...EXTRA.filter((id) => byId.has(id) && PLACES[id])].map((id) => {
    const it = byId.get(id);
    const story = storyIds.includes(id);
    const pl = PLACES[id];
    return {
      id,
      story,
      index: story ? storyIds.indexOf(id) + 1 : 0,
      title: it.title,
      subtitle: it.subtitle || '',
      place: pl,
      entry: entryPoint(pl),
      accent: cssColor(opts.accent?.(id)),
    };
  });
  const mById = new Map(missions.map((m) => [m.id, m]));
  const nextMission = (after) => {
    const order = missions.map((m) => m.id);
    const from = after ? order.indexOf(after) + 1 : 0;
    for (let k = 0; k < order.length; k++) {
      const id = order[(from + k) % order.length];
      if (!state.done.has(id)) return id;
    }
    return null;
  };
  state.active = nextMission(null);
  const kindLabel = (m) => (m.story ? `Story · ${m.index} of ${storyIds.length}` : 'Place');

  const sfx = createAudio();
  const surgeFx = new SurgeFx(scene, document.querySelector('#app'), { reducedMotion });
  let hero = null;
  loadHero(`${import.meta.env.BASE_URL}models/ruben.glb`)
    .then(async (h) => {
      await world.warmAll?.(h.group); // compiled before it's first shown
      hero = h;
      hero.group.visible = false;
      scene.add(hero.group);
    })
    .catch((err) => console.warn('Ruben model failed to load; using the simple one', err));
  const snowy = () => U.uSnow.value > 0.5;

  // ---------- scene objects ----------
  const beacon = new Beacon(scene);
  const fireworks = new Fireworks(scene);
  const sparks = new Fireworks(scene, 700, 0.22); // small, fast bits: surge sparks, water spray, skids
  const debris = new Debris(scene, { lite: !!world.lite }); // things smashed apart by the surge
  const squares = new Collectibles(scene, squareSpots(), state.squares);
  squares.mesh.visible = squares.halo.visible = false;
  const hoodieMat = ruben.armL.material;
  const hoodieBase = hoodieMat.color.clone();
  const setGolden = (on) => {
    hoodieMat.color.set(on ? '#e9b730' : hoodieBase);
    hoodieMat.metalness = on ? 0.55 : 0;
    hoodieMat.roughness = on ? 0.35 : 0.85;
  };

  // ---------- HUD ----------
  const mapMissions = missions.map((m) => ({ id: m.id, x: m.place.x, z: m.place.z, done: false, active: false }));
  const hud = createHud(document.querySelector('#app'), {
    map: {
      island: { w: HW * 2, d: HD * 2 },
      streets: STREETS,
      lots: world.cityInfo?.lots || [],
      places: PLACES,
      water: { creeks: [CREEK, CREEK2], pond: POND, width: CREEK_W },
    },
    onSkip: () => skip(),
    onExit: () => stop(),
    onPickMission: (id) => pick(id),
    onAction: (name) => action(name),
    onSound: (on) => {
      sfx.unlock();
      sfx.muted = !on;
      vehicles.muted = !on;
    },
    missions: () => missionList(),
    onList: () => syncMouse(),
  });
  const missionList = () =>
    missions.map((m) => ({ id: m.id, title: m.title, subtitle: m.subtitle, kindLabel: kindLabel(m), done: state.done.has(m.id), active: m.id === state.active }));

  let listOpen = false;
  const missionsOpen = () => (typeof hud.missionsOpen === 'boolean' ? hud.missionsOpen : listOpen);
  function openList(on) {
    listOpen = on;
    hud.openMissions(on ? missionList() : null);
  }

  function toast(title, body, tone = 'info', ms) {
    hud.toast({ title, body, tone, ms });
  }
  function secret(key) {
    if (state.secrets.has(key)) return false;
    state.secrets.add(key);
    const s = SECRETS[key];
    if (s) toast(s.title, s.body, 'egg', 4200);
    return true;
  }
  function progress() {
    hud.setProgress({ done: missions.filter((m) => state.done.has(m.id)).length, total: missions.length, found: state.squares.size, foundTotal: squares.spots.length });
  }

  // ---------- player ----------
  // ---- big hits: smashing through things and slamming into walls feel the same
  let hitStop = 0; // seconds of freeze-frame left
  let lastHit = -10;
  let flashEl = null;
  function flashScreen(a) {
    if (reducedMotion) return;
    if (!flashEl) {
      flashEl = document.createElement('div');
      flashEl.setAttribute('aria-hidden', 'true');
      flashEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0;background:radial-gradient(ellipse at center,rgba(255,244,214,0) 35%,rgba(255,236,200,.55) 100%);';
      document.body.appendChild(flashEl);
    }
    flashEl.style.transition = 'none';
    flashEl.style.opacity = String(a);
    void flashEl.offsetWidth;
    flashEl.style.transition = 'opacity 0.35s ease-out';
    flashEl.style.opacity = '0';
  }
  /** strength 0..1. Freeze-frame, camera shake and lens punch, the impact sound, a rumble on phones. */
  function impact(strength, { blast = false } = {}) {
    const s = clamp(strength, 0, 1);
    // chained smashes (a row of bollards) all crunch, but only the first freezes the frame
    if (clock - lastHit > 0.22) hitStop = Math.max(hitStop, 0.04 + 0.05 * s);
    lastHit = clock;
    cam.shake = Math.max(cam.shake, 0.55 + 0.45 * s);
    P.squash = Math.max(P.squash, 0.3 * s);
    if (!reducedMotion) {
      camera.fov += 5 * s;
      camera.updateProjectionMatrix();
    }
    flashScreen(0.55 * s);
    sfx.impact(s, { blast });
    try {
      navigator.vibrate?.(blast ? [35, 25, 60] : 70);
    } catch {}
  }

  // ---- surge smashing: breakable props (lamps, trees, benches, bins, hydrants) explode instead of stopping you
  const smashed = []; // { o, handle, t } waiting to respawn
  const DEBRIS = { bollard: ['#3a3f45', '#ffffff'], lamp: ['#ffd98a', '#4a5057'], bench: ['#a8794a', '#6b4a2b'], bin: ['#4f7a5a', '#cfd6dc'], hydrant: ['#d23a2c', '#f2c94c'], tree: ['#5fa24a', '#8a5a34', '#9bd06a'] };
  function smashThrough(x, z) {
    for (const o of colliders.query(x, z, R)) {
      if (!o.breakable || o.h <= P.y + STEP || !colliders.overlaps(o, x, z, R)) continue;
      let handle = smashProps(o.x, o.z, o.type === 'box' ? 0.6 : Math.max(0.6, o.R + 0.3));
      if (!handle.count && (o.kind === 'bollard' || o.kind === 'lamp')) handle = smashPrims(o.x, o.z, 0.45); // prim-built (bollards, globe lamps)
      if (!handle.count) continue; // not an instanced model (or not loaded yet): stays solid
      colliders.remove(o);
      smashed.push({ o, handle, t: 0 });
      // barely slow down (that's the point), but hit just as hard as a wall: freeze-frame, big
      // shake, a punch of the lens and a full explosion
      const sp0 = Math.hypot(P.vx, P.vz) || 1;
      const dirx = P.vx / sp0;
      const dirz = P.vz / sp0;
      P.vx *= 0.93;
      P.vz *= 0.93;
      impact(clamp(sp0 / 30, 0.75, 1), { blast: true, dirx, dirz });
      const cols = DEBRIS[o.kind] || DEBRIS.lamp;
      const size = o.kind === 'tree' ? 1.6 : o.kind === 'bench' ? 1.2 : Math.max(0.5, o.R || 0.5);
      debris.explode(o.x, o.z, { h: o.h, colors: cols, dirx, dirz, speed: sp0, size });
      // a spray of hot sparks and fine bits: the "atomized" part
      const top = Math.min(o.h, 3);
      const nSparks = world.lite ? 26 : 48;
      for (let k = 0; k < nSparks; k++) {
        const u = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u);
        const out = 6 + Math.random() * 14;
        const f = (12 + Math.random() * 20) * Math.min(1.3, sp0 / 30);
        const c = k % 3 === 0 ? '#fff4d6' : k % 3 === 1 ? '#ffb347' : cols[k % cols.length];
        sparks._spawn(o.x, 0.3 + Math.random() * top, o.z, dirx * f + r * Math.cos(a) * out, 2 + Math.abs(u) * out, dirz * f + r * Math.sin(a) * out, c, 0.35 + Math.random() * 0.5, 0, 1.8);
      }
    }
  }
  // cars too: surge into one and it goes up in a fireball
  function wreckCars(x, z) {
    const hits = vehicles.wreck?.(x, z, R) || [];
    for (const c of hits) {
      const sp0 = Math.hypot(P.vx, P.vz) || 1;
      const dirx = P.vx / sp0;
      const dirz = P.vz / sp0;
      P.vx *= 0.88;
      P.vz *= 0.88;
      impact(1, { blast: true });
      cam.shake = 1;
      const cols = [c.paint, c.paint, c.paint, '#2b2f36', '#9fc4dc', '#c9ced4'];
      debris.explode(c.x, c.z, { h: 1.8, colors: cols, dirx: dirx * 0.7, dirz: dirz * 0.7, speed: sp0, size: 2.6, smoke: '#8a8580' });
      // fireball: a dense ball of hot sparks rolling up and out
      const n = world.lite ? 50 : 90;
      for (let k = 0; k < n; k++) {
        const u = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u);
        const out = 4 + Math.random() * 12;
        const col = k % 4 === 0 ? '#fff4d6' : k % 4 === 1 ? '#ffd166' : k % 4 === 2 ? '#ff8a3d' : '#ff5a2a';
        sparks._spawn(c.x + (Math.random() - 0.5) * c.hw, 0.6 + Math.random() * 1.4, c.z + (Math.random() - 0.5) * c.hw, dirx * sp0 * 0.25 + r * Math.cos(a) * out, 4 + Math.abs(u) * out, dirz * sp0 * 0.25 + r * Math.sin(a) * out, col, 0.5 + Math.random() * 0.7, 0, 2.2);
      }
    }
  }
  function respawnSmashed(dt) {
    for (let i = smashed.length - 1; i >= 0; i--) {
      const m = smashed[i];
      m.t += dt;
      if (m.t < 25 || Math.hypot(P.x - m.o.x, P.z - m.o.z) < 40) continue;
      m.handle.restore();
      colliders.restore(m.o);
      smashed.splice(i, 1);
    }
  }

  const P = { x: 0, z: 0, y: 0, vy: 0, vx: 0, vz: 0, facing: 0, grounded: true, air: 0, jumpHeld: false, mode: 'foot', wade: false, safe: { x: 0, z: 0 }, safeT: 0, fallT: 0, squash: 0, squashV: 0, lean: 0, tilt: 0, visY: 0, landGrace: 0, doubled: false, spin: 0, surge: 0, skid: 0, stride: 0 };
  const cam = { yaw: 0, pitch: 0.3, dist: 10.5, curDist: 10.5, lastDrag: -10, pos: new Vector3(), look: new Vector3(), focus: new Vector3(), intro: 0, snap: false, shake: 0, dip: 0, dipV: 0 };
  let active = false;
  let reading = null;
  let announceNext = false;
  let prevTod = null;
  let clock = 0;
  let hudT = 0;
  let promptText = null;
  let jumpQueued = 0;
  const keys = new Set();
  const konami = [];

  function input() {
    let ix = 0;
    let iz = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    let run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const t = hud.touchInput;
    if (t && (t.x || t.y)) {
      ix += t.x;
      iz += t.y;
      run = run || t.run;
    } else if (t?.run) run = true;
    return { ix: clamp(ix, -1, 1), iz: clamp(iz, -1, 1), run, brake: keys.has('Space') || !!t?.jump };
  }

  function nearLandmark() {
    const am = mById.get(state.active);
    if (am && boxDist(am.place, P.x, P.z) < 4.2) return am;
    let best = null;
    for (const m of missions) {
      const d = boxDist(m.place, P.x, P.z);
      if (d < 4.2 && (!best || d < best.d)) best = { m, d };
    }
    return best?.m || null;
  }

  function placePlayer(x, z, facing) {
    // never start inside something
    ({ x, z } = colliders.resolve(x, z, R, undefined, STEP, BODY));
    P.x = x;
    P.z = z;
    P.y = Math.max(0, groundAt(x, z), colliders.topAt(x, z, R * 0.6, STEP));
    P.vx = P.vz = P.vy = 0;
    P.facing = facing;
    P.grounded = true;
    P.safe = { x, z };
    P.visY = P.y;
    ruben.facing = facing;
  }

  const SPAWN_S = 238 * SPREAD; // where on the main road a fresh game starts

  function spawnNear(m) {
    if (!m) {
      const rp = road.pointAt(SPAWN_S);
      const rt = road.tangentAt(SPAWN_S);
      const side = ROAD_W / 2 + SIDEWALK * 0.5;
      return { x: rp.x + rt.z * side, z: rp.z - rt.x * side, facing: Math.atan2(rt.x, rt.z) };
    }
    const ns = nearestStreet(m.entry.x, m.entry.z);
    const path = ns.street.path;
    const side0 = path.pointAt(ns.s);
    for (const off of [-34, 34, -24, 24, -14, 14]) {
      let s = ns.s + off;
      if (path.closed) s = ((s % path.length) + path.length) % path.length;
      else if (s < 2 || s > path.length - 2) continue;
      const p = path.pointAt(s);
      const t = path.tangentAt(s);
      // the sidewalk on the landmark's side of the street
      const sgn = Math.sign((m.entry.x - side0.x) * t.z - (m.entry.z - side0.z) * t.x) || 1;
      const w = ns.street.width / 2 + SIDEWALK * 0.5;
      const x = p.x + t.z * w * sgn;
      const z = p.z - t.x * w * sgn;
      if (groundAt(x, z) < -0.05) continue;
      if (colliders.query(x, z, 1.2).some((o) => colliders.overlaps(o, x, z, 1))) continue;
      return { x, z, facing: Math.atan2(m.entry.x - x, m.entry.z - z) };
    }
    return { x: m.entry.x - Math.sin(m.entry.facing) * 12, z: m.entry.z - Math.cos(m.entry.facing) * 12, facing: m.entry.facing };
  }

  function respawn(msg) {
    const ns = nearestStreet(P.safe.x, P.safe.z);
    const p = ns.street.path.pointAt(ns.s);
    const t = ns.street.path.tangentAt(ns.s);
    // the sidewalk, not the middle of the road
    const side = ns.street.width / 2 + 1;
    placePlayer(p.x + t.z * side, p.z - t.x * side, Math.atan2(t.x, t.z));
    cam.yaw = P.facing;
    cam.snap = true;
    if (msg) toast(msg, null, 'info', 2200);
  }

  function updateFoot(dt) {
    const { ix, iz, run, brake } = input();
    // the wished direction, relative to the camera
    const fx = Math.sin(cam.yaw);
    const fz = Math.cos(cam.yaw);
    let mx = fx * iz - fz * ix;
    let mz = fz * iz + fx * ix;
    const L = Math.hypot(mx, mz);
    if (L > 1) {
      mx /= L;
      mz /= L;
    }
    const vmax = JOG * (P.wade ? 0.5 : 1);
    const wx = L > 0.05 ? mx / Math.max(L, 1e-6) : 0;
    const wz = L > 0.05 ? mz / Math.max(L, 1e-6) : 0;
    const wish = vmax * Math.min(1, L);
    // surge power ramps up while Shift is held and he's moving, and bleeds off when released
    const surging = run && L > 0.05;
    const wasPower = P.surge;
    P.surge = surging ? Math.min(1, P.surge + dt / SURGE_RAMP) : Math.max(0, P.surge - dt / 0.5);
    if (P.surge > 0 && wasPower === 0) {
      sfx.boom();
      cam.shake = Math.max(cam.shake, 0.35);
    }
    const cur = Math.hypot(P.vx, P.vz);
    if (P.grounded && surging) {
      // carve toward the stick at a speed-limited turn rate; a hard reverse brakes first
      let dir = cur > 0.5 ? Math.atan2(P.vx, P.vz) : Math.atan2(wx, wz);
      const diff = Math.atan2(Math.sin(Math.atan2(wx, wz) - dir), Math.cos(Math.atan2(wx, wz) - dir));
      const omega = 14 + (SURGE_TURN - 14) * clamp((cur - 8) / 18, 0, 1);
      dir += clamp(diff, -omega * dt, omega * dt);
      const target = Math.abs(diff) > 2.3 ? 0 : SURGE * Math.min(1, L) * (0.35 + 0.65 * P.surge);
      const spd = cur + (target - cur) * (1 - Math.exp(-(target > cur ? 3 : 6) * dt));
      P.vx = Math.sin(dir) * spd;
      P.vz = Math.cos(dir) * spd;
    } else if (P.grounded && cur > SPRINT) {
      // let go at speed: a skid with a little steering, sparks off the heels
      let dir = Math.atan2(P.vx, P.vz);
      if (wish > 0) dir += clamp(Math.atan2(Math.sin(Math.atan2(wx, wz) - dir), Math.cos(Math.atan2(wx, wz) - dir)), -2 * dt, 2 * dt);
      const spd = Math.max(0, cur - 34 * dt);
      P.vx = Math.sin(dir) * spd;
      P.vz = Math.cos(dir) * spd;
      P.skid = 0.15;
    } else if (P.grounded) {
      // friction (eased right after a fast landing so speed carries through)
      const sp0 = Math.hypot(P.vx, P.vz);
      if (sp0 > 1e-4) {
        const drop = Math.max(sp0, STOP_SPEED) * FRICTION * (P.landGrace > 0 ? 0.25 : 1) * dt;
        const k = Math.max(0, sp0 - drop) / sp0;
        P.vx *= k;
        P.vz *= k;
      }
      if (wish > 0) {
        const add = Math.min(ACCEL * wish * dt, wish - (P.vx * wx + P.vz * wz));
        if (add > 0) {
          P.vx += wx * add;
          P.vz += wz * add;
        }
      }
    } else if (wish > 0) {
      const cap = Math.min(AIR_CAP, wish);
      const add = Math.min(AIR_ACCEL * cap * dt, cap - (P.vx * wx + P.vz * wz));
      if (add > 0) {
        P.vx += wx * add;
        P.vz += wz * add;
      }
    }
    P.landGrace = Math.max(0, P.landGrace - dt);

    // horizontal move + collisions, substepped so fast moves can't tunnel; low things can be
    // stepped onto, so they don't block; only the blocked part of the velocity is removed
    const n = clamp(Math.ceil((Math.hypot(P.vx, P.vz) * dt) / (0.55 * R)), 1, 6);
    for (let i = 0; i < n; i++) {
      let nx = P.x + (P.vx * dt) / n;
      let nz = P.z + (P.vz * dt) / n;
      if (P.fallT === 0) {
        if (P.surge > 0.35) {
          smashThrough(nx, nz);
          wreckCars(nx, nz);
        }
        const feet = P.y + STEP;
        const head = P.y + BODY;
        const res = colliders.resolve(nx, nz, R, undefined, feet, head);
        if (res.hit) {
          const d = P.vx * res.nx + P.vz * res.nz;
          if (d < -11) {
            // slammed into a wall at surge speed: bounce off and lose the surge
            P.vx -= 1.35 * d * res.nx;
            P.vz -= 1.35 * d * res.nz;
            P.vx *= 0.45;
            P.vz *= 0.45;
            P.surge = 0;
            impact(clamp(-d / 30, 0.75, 1));
          } else if (d < 0) {
            P.vx -= d * res.nx;
            P.vz -= d * res.nz;
          }
        }
        const c = vehicles.collideCircle(res.x, res.z, R);
        nx = c.x;
        nz = c.z;
        // a car must not shove him through a wall, nor two walls squeeze him into one of them
        if (c.hit) ({ x: nx, z: nz } = colliders.resolve(nx, nz, R, undefined, feet, head));
        if (colliders.blocked(nx, nz, TIGHT, feet, head) && !colliders.blocked(P.x, P.z, TIGHT, feet, head)) {
          nx = P.x;
          nz = P.z;
        }
      }
      P.x = nx;
      P.z = nz;
      clampPlay(P, P, 0.4); // the edge of the playable area: slide along it, never fall off
    }
    const sp = Math.hypot(P.vx, P.vz);

    // face where he's heading, leaning into turns and forward with speed
    const prevFacing = P.facing;
    // (punches go where the visitor is looking, and standing still he turns to look there too)
    if (punchAim > 0) P.facing = lerpAngle(P.facing, cam.yaw, 1 - Math.exp(-30 * dt));
    else if (L > 0.05) P.facing = lerpAngle(P.facing, Math.atan2(mx, mz), 1 - Math.exp(-TURN * dt));
    else if (mouse.locked && P.grounded) P.facing = lerpAngle(P.facing, cam.yaw, 1 - Math.exp(-8 * dt));
    const turnRate = Math.atan2(Math.sin(P.facing - prevFacing), Math.cos(P.facing - prevFacing)) / Math.max(dt, 1e-3);
    P.lean += (clamp(-turnRate * sp * 0.012, -0.32, 0.32) - P.lean) * Math.min(1, dt * 10);
    P.tilt += (clamp(sp / SPRINT, 0, 1) * 0.16 * (P.grounded ? 1 : 0.3) - P.tilt) * Math.min(1, dt * 8);

    // ground: terrain, bridges, and the tops of anything low enough to stand on
    let ground = groundAt(P.x, P.z);
    if (ground !== -Infinity) ground = Math.max(ground, colliders.topAt(P.x, P.z, R * 0.6, P.y + STEP));
    // fast enough, and he runs across the water
    const skim = ground !== -Infinity && ground < WATER_Y && sp > 16 && P.y >= WATER_Y - 0.05;
    if (skim) ground = WATER_Y;

    // jumping: coyote time, input buffering, variable height, heavier fall
    const held = keys.has('Space') || !!hud.touchInput?.jump || brake;
    if (P.grounded) P.air = 0;
    else P.air += dt;
    if (P.grounded) P.doubled = false;
    if (jumpQueued > 0 && (P.grounded || P.air < COYOTE) && !P.wade && P.vy <= 0.5) {
      P.vy = JUMP_V;
      P.grounded = false;
      P.air = COYOTE;
      P.jumpHeld = true;
      jumpQueued = 0;
      P.squash = -0.12; // stretch on take-off
      cam.dipV -= 0.6;
      sfx.jump();
    } else if (jumpQueued > 0 && !P.grounded && P.air >= COYOTE && !P.doubled && P.fallT === 0 && jumpQueued >= BUFFER - 0.02 && !(P.vy < 0 && P.y - ground < 0.9)) {
      // double jump: a second push, steering toward the stick
      P.doubled = true;
      P.vy = Math.max(P.vy * 0.25, 0) + DOUBLE_V;
      if (wish > 0) {
        const keep = Math.max(Math.hypot(P.vx, P.vz), JOG * 0.92);
        P.vx += (wx * keep - P.vx) * 0.55;
        P.vz += (wz * keep - P.vz) * 0.55;
      }
      P.jumpHeld = true;
      jumpQueued = 0;
      P.squash = -0.16;
      if (hero) hero.play('roll', { speed: 1.7 });
      else P.spin = 1; // a quick flip
      fireworks.puff?.(P.x, P.y + 0.3, P.z);
      sfx.jump(1.25);
    }
    jumpQueued = Math.max(0, jumpQueued - dt);
    if (P.jumpHeld && !held) {
      P.jumpHeld = false;
      if (P.vy > 0) P.vy *= CUT_MUL;
    }
    P.vy -= GRAVITY * (P.vy < 0 ? FALL_MUL : 1) * dt;
    const wasGrounded = P.grounded;
    const landV = P.vy;
    if (P.vy > 0) {
      // bump his head on whatever hangs above instead of rising through it
      const room = colliders.ceilingAt(P.x, P.z, TIGHT, P.y + BODY) - BODY - 0.01;
      if (P.y + P.vy * dt > room) P.vy = Math.max(0, (room - P.y) / dt);
    }
    P.y += P.vy * dt;
    if (P.y <= ground) {
      // land, or walk up a step
      P.y = ground;
      P.vy = 0;
      P.grounded = true;
      if (!wasGrounded && landV < -3) {
        const f = clamp(-landV / 14, 0.15, 1);
        P.squash = 0.12 + f * 0.22;
        cam.dipV -= Math.min(-landV, 24) * 0.085 * 6;
        if (-landV > 13) cam.shake = Math.max(cam.shake, 0.45);
        if (Math.hypot(P.vx, P.vz) > 7) P.landGrace = 0.4;
        sfx.land(f * 2.2);
      }
    } else if (P.y > ground + 0.08 && P.vy <= 0 && wasGrounded && ground > -Infinity && P.y - ground < STEP + 0.05) {
      // stepping down a kerb: stick to the ground instead of hopping
      P.y = ground;
    } else if (P.y > ground + 0.02) P.grounded = false;
    P.wade = P.grounded && ground < -0.3 && !skim;
    if (skim && P.grounded && Math.random() < 0.7) {
      const k = Math.random();
      sparks._spawn(P.x, WATER_Y + 0.1, P.z, -P.vx * 0.12 + (Math.random() - 0.5) * 3, 2 + k * 4, -P.vz * 0.12 + (Math.random() - 0.5) * 3, '#cfeaff', 0.5, 0, 2);
    }

    // squash spring
    P.squashV += (-P.squash * 220 - P.squashV * 16) * dt;
    P.squash += P.squashV * dt;
    if (!P.grounded && P.vy > 2) P.squash += (-0.08 - P.squash) * Math.min(1, dt * 10);

    if (ground === -Infinity) {
      P.fallT += dt;
      if (P.fallT > 1.7) {
        P.fallT = 0;
        if (!secret('edge')) toast('Back on solid ground', null, 'info', 1800);
        respawn();
      }
    } else if (P.grounded && !P.wade) {
      P.safeT += dt;
      if (P.safeT > 0.5) {
        P.safeT = 0;
        P.safe.x = P.x;
        P.safe.z = P.z;
      }
    }
    // smooth the visual height so steps up/down don't pop
    P.visY += (P.y - P.visY) * (Math.abs(P.y - P.visY) > 1 ? 1 : Math.min(1, dt * 22));
    P.spin = Math.max(0, P.spin - dt * 2.4);
    const tiltS = P.tilt + P.surge * 0.26;
    let step = false;
    if (hero) {
      ruben.group.visible = false;
      hero.update(dt, { x: P.x, y: P.visY + 0.02, z: P.z, facing: P.facing, speed: sp, air: !P.grounded, squash: P.squash * 0.22, lean: P.lean, tilt: tiltS, surge: P.surge, visible: true });
      P.stride += sp * dt;
      const strideLen = sp < 4.4 ? 1.05 : 1.9;
      if (P.grounded && sp > 0.6 && P.stride > strideLen) {
        P.stride = 0;
        step = P.surge < 0.3;
      }
    } else step = ruben.pose(dt, P.x, P.visY, P.z, P.facing, sp, clock, {
      flip: P.spin > 0 && !reducedMotion ? 1 - P.spin : 0,
      air: !P.grounded,
      wade: P.wade,
      ground: ground === -Infinity ? -999 : ground,
      squash: P.squash,
      lean: P.lean,
      tilt: tiltS,
      winter: snowy(),
    });
    surgeFx.update(dt, clock, {
      x: P.x,
      y: P.visY,
      z: P.z,
      vx: P.vx,
      vz: P.vz,
      power: P.surge * clamp(sp / 14, 0, 1),
      sparks: (x, y, z, vx, vy, vz) => sparks._spawn(x, y, z, vx, vy, vz, Math.random() < 0.5 ? '#9fe2ff' : '#ffffff', 0.25 + Math.random() * 0.2, 0, 3),
    });
    if (P.skid > 0) {
      P.skid -= dt;
      if (Math.random() < 0.6) sparks._spawn(P.x, P.visY + 0.1, P.z, (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3, '#ffd9a0', 0.3, 0, 3);
    }
    sfx.surge(P.surge * clamp(sp / 20, 0, 1));
    hud.setSurge?.(P.surge);
    if (P.surge > 0.05) hud.setSpeed(sp * KMH);
    if (step) sfx.step(P.wade ? 'water' : snowy() ? 'snow' : 'hard', sp > 8 ? 1.3 : 1);
    sfx.wind(clamp((sp - 6) / 8, 0, 1) * 0.4);
  }


  function updateCar(dt) {
    const car = vehicles.driven;
    if (!car) {
      P.mode = 'foot';
      ruben.group.visible = !hero;
      hud.setMode('foot');
      syncMouse();
      return;
    }
    const { ix, iz, run, brake } = input();
    vehicles.drive({ throttle: iz, steer: ix, brake, boost: run }, dt);
    P.x = car.x;
    P.z = car.z;
    P.y = 0;
    P.facing = car.heading;
    const kmh = car.kmh ?? Math.abs(car.speed) * 3.6;
    hud.setSpeed(kmh);
    sfx.wind(clamp((Math.abs(car.speed) - 10) / 30, 0, 1));
    if (kmh > 120) secret('speed');
  }

  function use() {
    if (P.mode === 'car') {
      const p = vehicles.exit();
      sfx.engine(false);
      P.mode = 'foot';
      ruben.group.visible = !hero;
      hud.setMode('foot');
      syncMouse();
      if (p) placePlayer(p.x, p.z, p.ry ?? P.facing);
      return;
    }
    const lm = nearLandmark();
    if (lm) {
      arrive(lm.id, true);
      return;
    }
    const car = vehicles.nearest(P.x, P.z, 3.8);
    if (car) {
      vehicles.enter(car);
      P.mode = 'car';
      P.surge = 0;
      ruben.group.visible = false;
      if (hero) hero.group.visible = false;
      surgeFx.reset();
      hud.setMode('car');
      syncMouse();
      if (car.secret) secret('car');
    }
  }

  // ---------- punching ----------
  const words = new SkillWords(scene, skills);
  let punchCd = 0;
  let punchHit = 0; // seconds until the fist lands
  let punchAim = 0; // seconds he keeps facing where the mouse is looking
  function punch() {
    if (P.mode !== 'foot' || punchCd > 0) return;
    punchCd = 0.45;
    punchHit = 0.12;
    if (mouse.locked) punchAim = 0.35;
    sfx.punch();
    if (hero) hero.punch();
    else ruben.wave = 0.6;
  }
  function punchTick(dt) {
    punchCd = Math.max(0, punchCd - dt);
    punchAim = Math.max(0, punchAim - dt);
    words.update(dt);
    if (punchHit > 0 && (punchHit -= dt) <= 0) {
      const h = world.folk.hit(P.x, P.z, punchAim > 0 ? cam.yaw : P.facing);
      if (h) {
        sfx.thump();
        cam.shake = Math.max(cam.shake, 0.3);
        const dx = h.x - P.x;
        const dz = h.z - P.z;
        const d = Math.hypot(dx, dz) || 1;
        words.pop(h.x, h.y, h.z, dx / d, dz / d, P.y);
        sparks.puff?.(h.x, h.y, h.z);
      }
    }
  }

  function horn() {
    const nearPond = Math.hypot(P.x - POND.x, P.z - POND.z) < POND.r + 14;
    if (P.mode === 'car') {
      vehicles.horn();
    } else {
      ruben.wave = 1.4;
      hero?.play('wave', { speed: 1.4 });
    }
    if (nearPond) {
      geese.scatter?.(4);
      secret('geese');
    }
  }

  function action(name) {
    if (!active) return;
    if (name === 'use') use();
    else if (name === 'jump') jumpQueued = BUFFER;
    else if (name === 'horn') horn();
    else if (name === 'punch') punch();
  }

  // ---------- missions ----------
  function setMissionHud() {
    const m = mById.get(state.active);
    if (!m) {
      hud.setMission(null);
      beacon.set(null);
      return;
    }
    beacon.set(m.entry, m.accent);
    hud.setMission({
      id: m.id,
      index: m.index,
      total: storyIds.length,
      title: m.title,
      subtitle: m.subtitle,
      kindLabel: kindLabel(m),
      distance: Math.hypot(P.x - m.entry.x, P.z - m.entry.z),
      accent: m.accent,
    });
    for (const mm of mapMissions) {
      mm.done = state.done.has(mm.id);
      mm.active = mm.id === state.active;
    }
    hud.setMissions?.(missionList());
    hud.setSkipProminent?.(state.done.size > 0);
  }

  function pick(id) {
    if (!mById.has(id)) return;
    state.active = id;
    setMissionHud();
    openList(false);
    toast(`Waypoint set · ${mById.get(id).title}`, null, 'info', 1800);
    sfx.ping();
  }

  /** Reached a landmark: complete it if it was the mission, then open its story. */
  function arrive(id, manual = false) {
    const m = mById.get(id);
    if (!m) return;
    const first = !state.done.has(id);
    if (first && (id === state.active || manual)) {
      state.done.add(id);
      announceNext = true;
      sparks.sparkle(m.entry.x, 1.5, m.entry.z, m.accent, 70);
      sfx.complete();
      const n = missions.filter((x) => state.done.has(x.id)).length;
      toast(`Mission complete · ${m.title}`, `${n} of ${missions.length} done`, 'mission', 3200);
      if (n === missions.length) {
        fireworks.show(0, 0, { count: 26, seconds: 8, spread: 120 });
        setTimeout(() => toast('Every mission complete', 'Thanks for exploring. Ruben would love to hear from you.', 'mission', 5000), 3400);
      }
    }
    if (id === state.active || state.done.has(state.active)) state.active = nextMission(id);
    setMissionHud();
    progress();
    read(id);
  }

  function read(id) {
    reading = id;
    hud.setReading?.(true);
    syncMouse();
    opts.onRead?.(id);
  }

  function readClosed() {
    if (!reading) return;
    reading = null;
    hud.setReading?.(false);
    syncMouse();
    const m = mById.get(state.active);
    const say = announceNext;
    announceNext = false;
    if (active && m && say) toast(`Next · ${m.title}`, 'Follow the beacon, or skip straight there.', 'info', 2600);
  }

  // A short fade hides the teleport.
  const fadeEl = document.createElement('div');
  fadeEl.className = 'game-fade';
  document.querySelector('#app').appendChild(fadeEl);
  function fade(fn) {
    if (reducedMotion) return fn();
    fadeEl.classList.add('on');
    setTimeout(() => {
      fn();
      requestAnimationFrame(() => fadeEl.classList.remove('on'));
    }, 220);
  }

  function skip() {
    const m = mById.get(state.active);
    if (!m || !active) return;
    if (P.mode === 'car') use();
    sfx.whoosh();
    fade(() => {
      placePlayer(m.entry.x, m.entry.z, m.entry.facing);
      cam.yaw = m.entry.facing;
      cam.snap = true;
      arrive(m.id, true);
    });
  }

  // ---------- camera ----------
  const tmp = new Vector3();
  function occlusion(ax, ay, az, bx, by, bz) {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    const steps = Math.ceil(len / 0.6);
    for (let i = 2; i <= steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const z = az + (bz - az) * t;
      for (const o of colliders.query(x, z, 0.4)) if (insideSolid(o, x, z, y, 0.35)) return Math.max(0, (i - 1) / steps);
      if (y < 2.1) {
        for (const c of nearCars) {
          if (c === vehicles.driven) continue;
          const dx = x - c.x;
          const dz = z - c.z;
          const s = Math.sin(c.heading);
          const k = Math.cos(c.heading);
          const along = dx * s + dz * k;
          const across = dx * k - dz * s;
          const hl = (c.def?.len || 4.6) / 2 + 0.3;
          const hw = (c.def?.wid || 2) / 2 + 0.3;
          if (Math.abs(along) < hl && Math.abs(across) < hw) return Math.max(0, (i - 1) / steps);
        }
      }
    }
    return 1;
  }

  const nearCars = [];
  function cameraUpdate(dt, camera) {
    TREE_FADE.on.value = 1;
    TREE_FADE.focus.value.set(P.x, (P.visY ?? P.y) + 1.4, P.z);
    nearCars.length = 0;
    for (const c of vehicles.cars) if ((c.x - P.x) ** 2 + (c.z - P.z) ** 2 < 400) nearCars.push(c);
    const car = P.mode === 'car' ? vehicles.driven : null;
    const heading = car ? car.heading : P.facing;
    const speed = car ? Math.abs(car.speed) : Math.hypot(P.vx, P.vz);
    // the point the camera orbits: lags a touch behind the player (sense of motion), and looks a
    // little ahead of where he's going; vertical follow is softer so jumps don't jerk the view
    const vx = car ? Math.sin(car.heading) * car.speed : P.vx;
    const vz = car ? Math.cos(car.heading) * car.speed : P.vz;
    const ahead = car ? 0.28 : 0.12;
    const fyTarget = car ? 1.35 : Math.max(P.visY, -3) + EYE;
    if (cam.snap || cam.focus.lengthSq() === 0) cam.focus.set(P.x + vx * ahead, fyTarget, P.z + vz * ahead);
    const kh = 1 - Math.exp(-dt * (car ? 7 : 10 - P.surge * 3));
    const kv = 1 - Math.exp(-dt * (P.grounded || car ? 7 : 3.2));
    cam.focus.x += (P.x + vx * ahead - cam.focus.x) * kh;
    cam.focus.z += (P.z + vz * ahead - cam.focus.z) * kh;
    cam.focus.y += (fyTarget - cam.focus.y) * kv;
    // drifting behind the player when he runs (not while the visitor is steering the view; on foot
    // the mouse alone turns it)
    if ((car || !mouse.used) && clock - cam.lastDrag > (coarse ? 0.6 : 1.6) && speed > (car ? 1 : 3.5)) {
      const fwd = !car || car.speed > -0.5;
      if (fwd) cam.yaw = lerpAngle(cam.yaw, heading, 1 - Math.exp(-dt * (car ? 3.4 : (coarse ? 2.5 : 0.9) + P.surge * 3.2)));
    }
    let want = car ? cam.dist * 1.3 + speed * 0.1 : cam.dist + P.surge * 2.6;
    const pitch = car ? clamp(cam.pitch, 0.04, 0.28) : cam.pitch - P.surge * 0.08;
    const fx = Math.sin(cam.yaw);
    const fz = Math.cos(cam.yaw);
    const F = cam.focus;
    // looking up: the camera slides in along the ground instead of sinking through it
    if (pitch < 0) want = Math.min(want, Math.max(0, F.y - CAM_FLOOR) / Math.sin(-pitch));
    // pull in fast when a wall gets in the way, ease back out slowly
    const t = occlusion(F.x, F.y, F.z, F.x - fx * Math.cos(pitch) * want, F.y + Math.sin(pitch) * want, F.z - fz * Math.cos(pitch) * want);
    const d = Math.max(1.6, want * t - (t < 1 ? 0.3 : 0));
    cam.curDist += (d - cam.curDist) * (d < cam.curDist ? 1 - Math.exp(-dt * 22) : 1 - Math.exp(-dt * 2.5));
    const horiz = Math.cos(pitch) * cam.curDist;
    tmp.set(F.x - fx * horiz, Math.max(CAM_FLOOR, F.y + Math.sin(pitch) * cam.curDist + cam.dip * 0.06), F.z - fz * horiz);
    // landing / take-off dip: a damped spring
    cam.dipV += (-cam.dip * 170 - cam.dipV * 15) * dt;
    cam.dip += cam.dipV * dt;
    if (cam.snap) {
      cam.pos.copy(tmp);
      cam.look.copy(F);
      cam.snap = false;
    } else if (cam.intro > 0) {
      const k = 1 - Math.exp(-dt * 2.6);
      cam.pos.lerp(tmp, k);
      cam.look.lerp(F, k);
    } else {
      cam.pos.copy(tmp);
      cam.look.copy(F);
    }
    cam.intro = Math.max(0, cam.intro - dt);
    camera.position.copy(cam.pos);
    camera.lookAt(cam.look.x, cam.look.y - 0.2 + cam.dip * 0.04, cam.look.z);
    if (cam.shake > 0 && !reducedMotion) {
      // trauma²: small knocks barely register, big hits really shake
      cam.shake = Math.max(0, cam.shake - dt * 2.6);
      const a = cam.shake * cam.shake;
      const tt = clock;
      camera.rotateX(Math.sin(tt * 47) * 0.03 * a);
      camera.rotateY(Math.sin(tt * 39 + 1.3) * 0.03 * a);
      camera.rotateZ(Math.sin(tt * 31 + 2.1) * 0.02 * a);
    }
    // field of view: wider when sprinting, and with speed in the car
    // field of view widens with speed (on foot and in the car), a little more when sprinting
    // portrait phones: hold a 65° horizontal view instead of a narrow vertical one
    const base = camera.aspect < 1 ? Math.min(80, (2 * Math.atan(Math.tan((32.5 * Math.PI) / 180) / camera.aspect) * 180) / Math.PI) : 58;
    const sprintK = clamp((speed - JOG) / (SPRINT - JOG), 0, 1);
    const fov = base + (car ? clamp((speed - 6) / 30, 0, 1) * 16 : sprintK * sprintK * (3 - 2 * sprintK) * 6 + P.surge * 12);
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 5));
      camera.updateProjectionMatrix();
    }
    // the shadow box follows the player and is redrawn every frame (things move); phones redraw
    // it every third frame, or sooner once the player has moved a couple of metres
    if (!world.lite || ++shadowAt.n >= 3 || Math.hypot(P.x - shadowAt.x, P.z - shadowAt.z) > 2) {
      shadowAt.n = 0;
      shadowAt.x = P.x;
      shadowAt.z = P.z;
      world.env?.followShadow?.(P.x, P.z, car ? 40 : 24);
      world.refreshShadows();
    }
  }


  // ---------- frame ----------
  const mapState = { player: { x: 0, z: 0, heading: 0, view: 0 }, target: null, cars: [], missions: mapMissions, eggs: [] };
  function tick(dt, time, events) {
    // freeze-frame after a big hit: the world all but stops for a few hundredths of a second
    if (hitStop > 0) {
      hitStop -= dt;
      dt *= 0.06;
    }
    punchTick(dt);
    clock = time;
    fireworks.update(dt);
    sparks.update(dt);
    debris.update(dt);
    respawnSmashed(dt);
    squares.update(dt, time);
    if (!active) return;
    if (P.mode === 'car') updateCar(dt);
    else updateFoot(dt);

    for (const e of events || []) {
      if (e.type === 'splash') {
        sfx.splash();
        if (P.mode === 'car') secret('splash');
      }
      if (e.type === 'fell' && P.mode === 'car') {
        secret('edge');
        vehicles.exit();
        P.mode = 'foot';
        ruben.group.visible = !hero;
        hud.setMode('foot');
        syncMouse();
        respawn();
      }
      if (e.type === 'crash' && e.speed > 4) {
        cam.shake = Math.min(1, e.speed * 0.05);
        sfx.crash(e.speed / 8);
      }
    }

    // squares
    const got = squares.collect(P.x, P.y + 1.3, P.z, P.mode === 'car' ? 2.8 : 1.6);
    if (got >= 0) {
      const p = squares.spots[got];
      sparks.sparkle(p.x, p.y, p.z);
      sfx.collect(state.squares.size);
      progress();
      if (state.squares.size === squares.spots.length) {
        secret('squares');
        setGolden(true);
        fireworks.show(P.x, P.z, { count: 10, seconds: 4, spread: 40 });
      } else toast(`Green square · ${state.squares.size} of ${squares.spots.length}`, null, 'egg', 1800);
    }

    // arrival at the current mission
    const m = mById.get(state.active);
    const dm = m ? Math.hypot(P.x - m.entry.x, P.z - m.entry.z) : 1e9;
    const reach = 3.2 + Math.hypot(P.vx, P.vz) * 0.12;
    if (m && !reading && (dm < reach || boxDist(m.place, P.x, P.z) < 2.2)) {
      if (P.mode === 'car') use();
      arrive(m.id);
    }
    // walking or driving away closes the story you were reading
    if (reading) {
      const rm = mById.get(reading);
      if (rm && boxDist(rm.place, P.x, P.z) > 22) opts.onCloseRead?.();
    }
    beacon.update(dt, time, dm);

    hudT += dt;
    if (hudT > 0.1) {
      hudT = 0;
      if (m) hud.setMission({ id: m.id, index: m.index, total: storyIds.length, title: m.title, subtitle: m.subtitle, kindLabel: kindLabel(m), distance: dm, accent: m.accent });
      let pr = null;
      const key = coarse ? 'Use' : 'E';
      if (P.mode === 'foot') {
        const lm = nearLandmark();
        if (lm && reading !== lm.id) pr = `${key} · Read about ${lm.title}`;
        else if (!lm && vehicles.nearest(P.x, P.z, 3.8)) pr = `${key} · Get in`;
      }
      if (mouseHint()) pr = 'Click · Look around · Esc exits';
      if (pr !== promptText) hud.prompt((promptText = pr));
    }
    mapState.player.x = P.x;
    mapState.player.z = P.z;
    mapState.player.heading = P.facing;
    mapState.player.view = cam.yaw;
    mapState.target = m ? m.entry : null;
    mapState.cars.length = 0;
    for (const c of vehicles.cars) if (c !== vehicles.driven) mapState.cars.push(c);
    mapState.eggs = squares.remaining();
    hud.drawMap(mapState);
  }
  world.addTick(tick);

  // ---------- input events ----------
  const typing = (e) => {
    const t = e.target;
    return t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName || ''));
  };
  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    konami.push(e.code);
    if (konami.length > KONAMI.length) konami.shift();
    if (konami.length === KONAMI.length && konami.every((c, i) => c === KONAMI[i])) {
      konami.length = 0;
      fireworks.show(active ? P.x : 0, active ? P.z : 0, { count: 18, seconds: 6, spread: active ? 50 : 110 });
      if (active) secret('konami');
    }
    if (!active || typing(e)) return;
    sfx.unlock();
    const onUi = e.target !== document.body && e.target !== canvas && e.target !== document.documentElement;
    const c = e.code;
    if (c === 'Escape') {
      e.preventDefault();
      if (e.repeat) return;
      // the press that hands the cursor back does only that (browsers differ on whether we see it)
      // (`want` is off once the release is under way, so a quick second press still leaves the game)
      if (mouse.locked && mouse.want) return freeMouse();
      if (performance.now() - mouse.lostAt < 250) return;
      if (missionsOpen()) openList(false);
      else if (reading) opts.onCloseRead?.();
      else stop();
      return;
    }
    if (/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(c)) {
      if (c.startsWith('Arrow') && onUi && reading) return; // let the open story scroll
      keys.add(c);
      e.preventDefault();
      return;
    }
    if (onUi && (c === 'Space' || c === 'Enter')) return; // buttons keep their keys
    if (e.repeat) return;
    if (c === 'Space') {
      e.preventDefault();
      keys.add(c);
      if (P.mode === 'foot') jumpQueued = BUFFER;
    } else if (c === 'KeyE' || c === 'KeyF') {
      e.preventDefault();
      use();
    } else if (c === 'KeyH') horn();
    else if (c === 'KeyT') skip();
    else if (c === 'KeyM') {
      openList(!missionsOpen());
    } else if (c === 'KeyR' && P.mode === 'car') {
      vehicles.recover?.();
    } else if (c === 'KeyV') {
      sfx.muted = !sfx.muted;
      vehicles.muted = sfx.muted;
      hud.setSound?.(!sfx.muted);
      toast(sfx.muted ? 'Sound off' : 'Sound on', 'Press V to toggle', 'info', 1400);
    } else if (c === 'KeyN') {
      opts.nextTod?.();
    }
    else if (c === 'KeyC') {
      cam.yaw = P.facing;
      cam.lastDrag = -10;
    }
  }
  function onKeyUp(e) {
    keys.delete(e.code);
    if (e.code.startsWith('Shift')) {
      keys.delete('ShiftLeft');
      keys.delete('ShiftRight');
    }
  }
  addEventListener('keydown', onKeyDown, true);
  addEventListener('keyup', onKeyUp, true);
  addEventListener('blur', () => keys.clear());

  // Mouse: on foot the cursor is captured, so moving it looks around and the left button
  // punches. It is handed back for the story panel and the missions list, and by Esc. In a car it
  // stays free and the camera follows the car.
  const mouse = {
    locked: false,
    used: false, // captured at least once since Play: the view no longer drifts by itself
    want: false,
    lostAt: -1e9,
    askedAt: -1e9,
    refused: 0, // failed attempts in a row
  };
  const canLock = typeof canvas.requestPointerLock === 'function';
  function captureMouse() {
    if (!canLock || mouse.locked) return;
    mouse.want = true;
    mouse.askedAt = performance.now();
    // refusals also arrive as pointerlockerror; older browsers return no promise
    canvas.requestPointerLock()?.catch?.(() => {});
  }
  function freeMouse() {
    mouse.want = false;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }
  /** Captured while exploring on foot, free in a car and while there is something to click. */
  function syncMouse() {
    if (!active || P.mode === 'car' || reading || missionsOpen()) freeMouse();
    else if (!coarse) captureMouse();
  }
  /** Should the HUD say how to get the mouse look back? (not when the browser keeps refusing it) */
  const mouseHint = () => canLock && !coarse && P.mode === 'foot' && !mouse.locked && !reading && !missionsOpen() && mouse.refused < 3 && performance.now() - mouse.askedAt > 500;
  document.addEventListener('pointerlockchange', () => {
    const was = mouse.locked;
    mouse.locked = document.pointerLockElement === canvas;
    if (mouse.locked) {
      if (!mouse.want) return freeMouse(); // granted too late: a story has opened meanwhile
      mouse.used = true;
      mouse.refused = 0;
      drag = null;
      if (document.activeElement !== document.body) document.activeElement?.blur?.(); // Space jumps, not clicks
    } else if (was && mouse.want) {
      mouse.want = false; // Esc, or the window lost focus
      mouse.lostAt = performance.now();
    }
  });
  document.addEventListener('pointerlockerror', () => mouse.refused++);
  addEventListener('mousemove', (e) => {
    if (!active || !mouse.locked || P.mode === 'car') return;
    // some systems report a huge jump now and then
    look(clamp(e.movementX, -300, 300) * LOOK, clamp(e.movementY, -300, 300) * LOOK);
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) cam.lastDrag = clock;
  });
  canvas.addEventListener('contextmenu', (e) => {
    if (active) e.preventDefault();
  });
  function look(right, down) {
    cam.yaw -= right;
    // up at the towers with the mouse captured
    cam.pitch = clamp(cam.pitch + down, !mouse.locked ? 0.04 : -0.65, 1.25);
  }

  // Touch, driving, or a mouse the browser won't capture: drag to look around. Wheel to zoom.
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!active) return;
    if (e.pointerType === 'mouse' && P.mode === 'foot') {
      if (e.button !== 0) return;
      sfx.unlock();
      punch();
      captureMouse();
      if (mouse.locked) return;
    }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
    const s = e.pointerType === 'touch' ? 0.009 : 0.006;
    look(dx * s, dy * s * 0.7);
    cam.lastDrag = clock;
  });
  const endDrag = (e) => {
    if (drag && e.pointerId === drag.id) drag = null;
  };
  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag);
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!active) return;
      e.preventDefault();
      cam.dist = clamp(cam.dist * (1 + e.deltaY * 0.0012), 4, 26);
    },
    { passive: false },
  );

  // ---------- start / stop ----------
  function start({ mission } = {}) {
    if (active) return;
    active = true;
    sfx.unlock();
    opts.onStart?.();
    world.setNearMin(0.25); // the chase camera squeezes up against walls
    if (mission && mById.has(mission)) state.active = mission;
    ruben.body.rotation.set(0, 0, 0);
    ruben.wave = 0;
    ruben.armR.rotation.z = 0;
    ruben.group.visible = true;
    // spawn a short run from the next mission, on its street's sidewalk, looking at it, so the
    // first arrival comes within seconds
    const sp0 = spawnNear(mById.get(state.active));
    placePlayer(sp0.x, sp0.z, sp0.facing);
    const res = colliders.resolve(P.x, P.z, R + 0.2);
    P.x = res.x;
    P.z = res.z;
    P.safe = { x: P.x, z: P.z };
    P.mode = 'foot';
    P.visY = P.y;
    P.squash = P.squashV = P.lean = P.tilt = P.surge = 0;
    surgeFx.reset();
    if (hero) hero.group.visible = true;
    cam.yaw = P.facing;
    cam.pitch = 0.3;
    cam.curDist = cam.dist;
    cam.focus.set(P.x, P.y + EYE, P.z);
    cam.pos.copy(camera.position);
    const dir = new Vector3();
    camera.getWorldDirection(dir);
    cam.look.copy(camera.position).addScaledVector(dir, 40);
    cam.intro = reducedMotion ? 0 : 1.8;
    cam.snap = reducedMotion;
    cam.lastDrag = -10;
    mouse.used = false;
    mouse.refused = 0;
    world.setCameraOverride(cameraUpdate);
    world.setPlayerPos(P);
    squares.mesh.visible = squares.halo.visible = true;
    setGolden(state.squares.size >= squares.spots.length);
    hud.show(true);
    hud.setMode('foot');
    hud.setSound?.(!sfx.muted);
    vehicles.muted = sfx.muted;
    progress();
    setMissionHud();
    syncMouse();
    const m = mById.get(state.active);
    const fresh = state.done.size === 0;
    setTimeout(
      () =>
        active &&
        toast(
          fresh ? 'Welcome to the city' : 'Welcome back',
          m ? `${fresh ? 'First mission' : 'Next'}: ${m.title}. Follow the beacon, or skip straight there.` : 'Every mission is done. Explore freely.',
          'info',
          4200,
        ),
      reducedMotion ? 0 : 900,
    );
  }

  function stop() {
    if (!active) return;
    active = false;
    freeMouse();
    if (P.mode === 'car') vehicles.exit();
    P.mode = 'foot';
    keys.clear();
    sfx.engine(false);
    sfx.surge(0);
    sfx.suspend();
    P.surge = 0;
    surgeFx.reset();
    surgeFx.update(0, clock, { x: 0, y: 0, z: 0, vx: 0, vz: 0, power: 0 });
    if (hero) hero.group.visible = false;
    openList(false);
    hud.prompt((promptText = null));
    hud.show(false);
    beacon.set(null);
    squares.mesh.visible = squares.halo.visible = false;
    setGolden(false);
    world.setPlayerPos(null);
    camera.fov = 30;
    camera.updateProjectionMatrix();
    world.setNearMin();
    world.setCameraOverride(null);
    TREE_FADE.on.value = 0;
    ruben.group.visible = false;
    if (reading) opts.onCloseRead?.();
    reading = null;
    opts.onStop?.();
  }

  return {
    P,
    cam,
    start,
    stop,
    get active() {
      return active;
    },
    get reading() {
      return reading;
    },
    readClosed,
    /** A landmark tapped in the scene while playing: make it the destination. */
    target(id) {
      if (mById.has(id)) pick(id);
    },
    skip,
    fireworks,
    destroy() {
      stop();
      hud.destroy();
      removeEventListener('keydown', onKeyDown, true);
      removeEventListener('keyup', onKeyUp, true);
    },
  };
}
