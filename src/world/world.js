// The 3D city: renderer, camera, time, picking, labels and the frame loop.
import {
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  Group,
  Vector3,
  Vector2,
  Box3,
  Matrix4,
  Raycaster,
  NeutralToneMapping,
  PCFShadowMap,
  SRGBColorSpace,
  LineSegments,
  BufferGeometry,
  Float32BufferAttribute,
  LineBasicMaterial,
  Spherical,
  MathUtils,
  Ray,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { U, applyGroundTextures } from './materials.js';
import { Environment, seasonAt } from './environment.js';
import { PrimSystem } from './prims.js';
import { buildSigns } from './signs.js';
import { MODELS } from './models/index.js';
import { P as PAL } from './models/palette.js';
import { PLACES, FOOT, road, buildTimeMap, S_NOW, HW, HD, STREETS } from './layout.js';
import { buildTerrain, heightAt } from './terrain.js';
import { buildCity } from './city.js';
import { buildCityAssets, lampSpots } from './city-assets.js';
import { Vehicles } from './vehicles.js';
import { createPost } from './post.js';
import { colliders } from './colliders.js';
import { treesDef, roadFurniture } from './decor.js';
import { Ruben, Geese, Clouds, Townsfolk } from './actors.js';
import { NOW, T0, T1 } from '../content.js';

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function placeholder(id) {
  const [w, d, h] = FOOT[id] || [6, 6, 4];
  return {
    build(b) {
      b.box([0, 0, 0], [w * 0.8, h * 0.6, d * 0.8], PAL.stone);
      b.roof([0, h * 0.6, 0], [w * 0.85, h * 0.25, d * 0.85], PAL.roofRed);
    },
  };
}

export function detectWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export async function createWorld({ canvas, labelLayer, items, reducedMotion = false, onSelect, onHover, onTick }) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(innerWidth, innerHeight) < 700;
  const dprMax = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
  let dpr = Math.min(dprMax, coarse ? 1.25 : 1.75); // phones: real textures + HDRI cost fill rate

  const renderer = new WebGLRenderer({ canvas, antialias: (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.5, 2400);
  const env = new Environment(scene, renderer, { shadowSize: small || coarse ? 2048 : 4096, extent: Math.ceil(Math.hypot(HW, HD) * 0.92) });

  // give the main thread back between the expensive build steps (input stays responsive)
  const yieldNow = () => (globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise((r) => setTimeout(r, 0)));

  const terrain = buildTerrain(scene, { lowDetail: small });
  await yieldNow();

  // ---- landmarks + decor --------------------------------------------------------------
  const city = new Group();
  scene.add(city);
  const prims = new PrimSystem(city);
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const it of items) {
    const place = PLACES[it.id];
    if (!place) continue;
    const model = MODELS[it.model || it.id] || placeholder(it.id);
    prims.add({ id: it.id, build: model.build, x: place.x, z: place.z, ry: place.ry, presence: 0 });
  }
  await yieldNow();
  // landmark footprints are solid (the graduation gate only at its two posts, so you can walk through)
  for (const it of items) {
    const pl = PLACES[it.id];
    if (!pl) continue;
    if (it.id === 'graduation') {
      for (const side of [-1, 1]) {
        const ox = Math.cos(pl.ry) * side * pl.w * 0.42;
        const oz = -Math.sin(pl.ry) * side * pl.w * 0.42;
        colliders.addCircle(pl.x + ox, pl.z + oz, 0.9, { h: pl.h, kind: 'landmark', id: it.id });
      }
    } else colliders.addBox(pl.x, pl.z, pl.w * 0.92, pl.d * 0.92, pl.ry, { h: pl.h, kind: 'landmark', id: it.id });
  }
  const cityInfo = buildCity(prims);
  await yieldNow();
  const timeMap = buildTimeMap(items);
  prims.add(treesDef());
  const furniture = roadFurniture(timeMap);
  for (const f of furniture) prims.add({ ...f, presence: 0 });
  await yieldNow();
  prims.finalize();
  // decor placed real models after buildCity's pass: build them too, light the pools under every
  // lamp, and put the scanned asphalt / sidewalk / lawn surfaces on the ground
  buildCityAssets(city);
  env.setLampPools?.(lampSpots, { height: 5.4 });
  applyGroundTextures(scene);
  await yieldNow();

  // object-space bounds (for oriented selection brackets and label anchors)
  const local = new Map();
  for (const o of prims.order) {
    if (!byId.has(o.id)) continue;
    const bx = new Box3();
    const v = new Vector3();
    const corners = [-0.5, 0.5];
    const add = (m) => {
      for (const x of corners) for (const y of corners) for (const z of corners) bx.expandByPoint(v.set(x, y, z).applyMatrix4(m));
    };
    for (const p of o.prims) add(p.m);
    for (const r of o.rigs) for (const p of r.prims) add(r.base.clone().multiply(p.m));
    local.set(o.id, bx);
  }

  const signs = buildSigns(city, prims, local);

  const ruben = new Ruben(scene);
  const geese = new Geese(scene);
  const clouds = new Clouds(scene);
  const folk = new Townsfolk(scene, { count: small ? 14 : 24, sMax: S_NOW });
  folk.load(`${import.meta.env.BASE_URL}models/ruben.glb`).catch((err) => console.warn('Townsfolk model failed; keeping boxes', err));
  const vehicles = new Vehicles(scene, { parking: cityInfo.parking, streets: STREETS, heightAt, colliders, small });
  const post = createPost(renderer, scene, camera, { quality: small || coarse ? 'low' : 'high' });
  /** Per-frame hooks for the game layer: fn(dt, time) runs before the camera update. */
  const tickHooks = new Set();
  let cameraOverride = null; // the game's chase camera takes over the view when set

  const tmpV = new Vector3();

  // ---- camera + controls ----------------------------------------------------------------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 14;
  controls.maxDistance = 320;
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = 1.32;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.9;
  controls.screenSpacePanning = false;
  controls.target.set(0, 0, 2);

  const OVERVIEW = { target: new Vector3(0, 0, 1), radius: small ? 175 : 132, theta: MathUtils.degToRad(16), phi: MathUtils.degToRad(52) };
  const sph = new Spherical(OVERVIEW.radius, OVERVIEW.phi, OVERVIEW.theta);
  camera.position.setFromSpherical(sph).add(OVERVIEW.target);
  controls.target.copy(OVERVIEW.target);
  camera.lookAt(controls.target);

  let follow = false; // camera target tracks Ruben
  let playerPos = null; // { x, z } while the game is running (traffic stops for the player)
  let seasonOverride = null; // the game picks one curated season instead of following the timeline
  let fly = null;
  let userDragging = false;
  let atOverview = false; // showing the whole city (re-fitted when the free area changes)
  let lastInteract = performance.now();
  controls.addEventListener('start', () => {
    userDragging = true;
    fly = null;
    follow = false;
    atOverview = false;
    lastInteract = performance.now();
  });
  controls.addEventListener('end', () => {
    userDragging = false;
    lastInteract = performance.now();
  });

  function flyTo({ target, radius, theta, phi, duration = 1.3 }) {
    const cur = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    let dTheta = (theta ?? cur.theta) - cur.theta;
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    fly = {
      t: 0,
      dur: reducedMotion ? 0.001 : duration,
      fromT: controls.target.clone(),
      toT: target.clone(),
      from: cur,
      to: new Spherical(radius ?? cur.radius, phi ?? cur.phi, cur.theta + dTheta),
    };
  }

  function overview(duration) {
    follow = false;
    atOverview = true;
    const R = fitRadius(OVERVIEW.target, OVERVIEW.theta, OVERVIEW.phi);
    allowZoomOut(R);
    flyTo({ ...OVERVIEW, radius: R, duration });
  }
  /** Let the visitor (and the orbit controls' clamp) reach at least the overview distance. */
  function allowZoomOut(R) {
    controls.maxDistance = Math.max(420, R * 1.05);
  }

  // Find the camera distance at which the whole city fits inside the area the panels leave free.
  const fitPts = [];
  const fitCam = new PerspectiveCamera();
  function fitRadius(target, theta, phi, pad = 0.04, pts = null) {
    if (!pts && !fitPts.length) {
      for (const [x, z] of [[-HW + 3, -HD + 3], [HW - 3, -HD + 3], [-HW + 3, HD - 3], [HW - 3, HD - 3]]) fitPts.push(new Vector3(x, 0, z));
      for (const id of byId.keys()) {
        const o = prims.objects.get(id);
        if (!o) continue;
        const b = o.box;
        for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) fitPts.push(new Vector3(x, Math.min(b.max.y, 14), z));
      }
    }
    fitCam.copy(camera);
    const fx0 = -1 + (2 * insets.left) / W + pad;
    const fx1 = 1 - (2 * insets.right) / W - pad;
    const fy0 = -1 + (2 * insets.bottom) / H + pad;
    const fy1 = 1 - (2 * insets.top) / H - pad;
    const list = pts || fitPts;
    const fits = (R) => {
      fitCam.position.setFromSpherical(new Spherical(R, phi, theta)).add(target);
      fitCam.lookAt(target);
      fitCam.updateMatrixWorld(true);
      for (const p of list) {
        tmpV.copy(p).project(fitCam);
        if (tmpV.z > 1 || tmpV.x < fx0 || tmpV.x > fx1 || tmpV.y < fy0 || tmpV.y > fy1) return false;
      }
      return true;
    };
    let lo = pts ? 8 : 40;
    let hi = pts ? 420 : 1100;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    // the whole city may pull back further on narrow landscape windows; portrait phones keep it
    // larger and let the island's ends run off the sides
    return Math.min(hi, pts ? 300 : W < H ? 520 : 820);
  }

  function focus(id, { duration = 1.3 } = {}) {
    const o = prims.objects.get(id);
    if (!o) return;
    follow = false;
    atOverview = false;
    const b = o.box;
    const c = b.getCenter(new Vector3());
    const size = b.getSize(new Vector3());
    const target = new Vector3(c.x, Math.min(size.y * 0.35, 4), c.z);
    // frame the landmark (with some of its surroundings) inside the uncovered part of the view
    const m = 3;
    const pts = [];
    for (const x of [b.min.x - m, b.max.x + m]) for (const y of [0, b.max.y + 1.5]) for (const z of [b.min.z - m, b.max.z + m]) pts.push(new Vector3(x, y, z));
    // Prefer the three-quarter front view (model front +z is (sin ry, cos ry) in world space), but
    // swing round or look down more steeply when a taller neighbour would stand in the way.
    let best = null;
    for (const [dTheta, dCost] of FOCUS_ANGLES) {
      for (const [deg, pCost] of FOCUS_PITCH) {
        const theta = o.ry + dTheta;
        const phi = MathUtils.degToRad(deg);
        const R = MathUtils.clamp(fitRadius(target, theta, phi, 0.08, pts), 30, 170);
        const cost = occlusion(id, b, target, R, theta, phi) * 4 + dCost + pCost;
        if (!best || cost < best.cost - 1e-6) best = { cost, theta, phi, R };
      }
    }
    flyTo({ target, radius: best.R, theta: best.theta, phi: best.phi, duration });
  }

  // candidate view angles for focus(), with a small cost for straying from the preferred one
  const FOCUS_ANGLES = [[0.42, 0], [-0.42, 0.12], [0.9, 0.2], [-0.9, 0.28], [0, 0.18], [1.4, 0.45], [-1.4, 0.5]];
  const FOCUS_PITCH = [[58, 0], [66, 0.1], [72, 0.25]];
  const occRay = new Ray();
  const occHit = new Vector3();
  const occSample = new Vector3();
  /** Fraction of sample points on a landmark that other (built) landmarks hide from a camera position. */
  function occlusion(id, b, target, R, theta, phi) {
    occRay.origin.setFromSpherical(new Spherical(R, phi, theta)).add(target);
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const hx = (b.max.x - b.min.x) * 0.3;
    const hz = (b.max.z - b.min.z) * 0.3;
    const h = Math.min(b.max.y, 14);
    let hidden = 0;
    let n = 0;
    for (const [fx, fy, fz] of OCC_SAMPLES) {
      occSample.set(cx + fx * hx, fy * h, cz + fz * hz);
      const dist = occSample.distanceTo(occRay.origin);
      occRay.direction.copy(occSample).sub(occRay.origin).normalize();
      n++;
      for (const [oid, ob] of prims.objects) {
        if (oid === id || !byId.has(oid)) continue;
        if (byId.get(oid).appear > t + 1e-3) continue; // not built at this date
        if (occRay.intersectBox(ob.box, occHit) && occHit.distanceTo(occRay.origin) < dist - 0.5) {
          hidden++;
          break;
        }
      }
    }
    return hidden / n;
  }
  const OCC_SAMPLES = [[0, 0.45, 0], [-1, 0.75, -1], [1, 0.75, -1], [-1, 0.75, 1], [1, 0.75, 1], [-1, 0.2, 1], [1, 0.2, 1], [0, 0.95, 0], [0, 0.2, 1]];

  // ---- view insets: keep the city centred in the area not covered by panels --------------
  let insets = { left: 0, right: 0, top: 0, bottom: 0 };
  let W = 1;
  let H = 1;
  function resize() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    renderer.setSize(W, H, false);
    post?.setSize(W, H, renderer.getPixelRatio());
    camera.aspect = W / H;
    applyOffset();
  }
  function applyOffset() {
    const dx = (insets.left - insets.right) / 2;
    const dy = (insets.top - insets.bottom) / 2;
    camera.setViewOffset(W, H, -dx, -dy, W, H);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  {
    const R = fitRadius(OVERVIEW.target, OVERVIEW.theta, OVERVIEW.phi);
    allowZoomOut(R);
    camera.position.setFromSpherical(new Spherical(R, OVERVIEW.phi, OVERVIEW.theta)).add(OVERVIEW.target);
    camera.lookAt(OVERVIEW.target);
  }

  // ---- labels -----------------------------------------------------------------------------
  const labels = [];
  function addLabel(id, text, kind) {
    const el = document.createElement('button');
    el.className = `lbl lbl-${kind}`;
    el.type = 'button';
    el.tabIndex = -1;
    el.innerHTML = `<span class="lbl-dot"></span><span class="lbl-t"></span>`;
    el.querySelector('.lbl-t').textContent = text;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelect?.(id, 'label');
    });
    el.addEventListener('pointerenter', () => setHover(id));
    el.addEventListener('pointerleave', () => setHover(null));
    labelLayer.appendChild(el);
    return el;
  }
  for (const it of items) {
    const o = prims.objects.get(it.id);
    const lb = local.get(it.id);
    if (!o || !lb) continue;
    const anchor = new Vector3((lb.min.x + lb.max.x) / 2, lb.max.y + 1.2, (lb.min.z + lb.max.z) / 2).applyMatrix4(o.world);
    const major = it.kind === 'work' || it.kind === 'edu' || it.id === 'contact' || it.id === 'blog';
    labels.push({ id: it.id, el: addLabel(it.id, it.title, major ? 'major' : 'minor'), anchor, major, x: -1e4, y: -1e4, vis: false });
  }
  const yearLabels = furniture
    .filter((f) => f.year)
    .map((f) => {
      const el = document.createElement('div');
      el.className = 'lbl-year';
      el.textContent = String(f.year);
      labelLayer.appendChild(el);
      return { id: f.id, el, anchor: new Vector3(...f.label), x: 0, y: 0, vis: false };
    });
  const meEl = document.createElement('div');
  meEl.className = 'lbl-me';
  meEl.innerHTML = '<span class="me-name">Ruben</span><span class="me-date"></span>';
  labelLayer.appendChild(meEl);
  const meDate = meEl.querySelector('.me-date');
  let meDateText = '';
  let meShown = true;
  let labelsOn = true;

  function project(v) {
    tmpV.copy(v).project(camera);
    return { x: (tmpV.x * 0.5 + 0.5) * W, y: (-tmpV.y * 0.5 + 0.5) * H, z: tmpV.z };
  }

  // label sizes, measured once fonts are in (labels are laid out even while transparent)
  function measureLabels() {
    for (const l of labels) {
      const t = l.el.querySelector('.lbl-t');
      l.w = t.offsetWidth || 80;
      l.h = t.offsetHeight || 22;
    }
    meW = meEl.offsetWidth || 90;
  }
  let meW = 90;
  measureLabels();
  document.fonts?.ready.then(measureLabels);

  const placed = [];
  const cand = [];
  let obstacles = []; // screen rects of interface cards: labels are not placed half-hidden under them
  const PAD = 3;
  function free(x0, y0, x1, y1) {
    for (const q of placed) if (x0 < q[2] + PAD && x1 > q[0] - PAD && y0 < q[3] + PAD && y1 > q[1] - PAD) return false;
    return true;
  }

  function updateLabels() {
    const camDist = cameraOverride ? 40 : camera.position.distanceTo(controls.target);
    const showMinor = camDist < 95;
    placed.length = 0;
    for (const r of obstacles) placed.push(r);
    cand.length = 0;
    const mp = project(tmpV.copy(ruben.group.position).setY(7.4));
    const meVis = labelsOn && !ruben.manual && mp.z < 1;
    if (meVis !== meShown) {
      meEl.classList.toggle('off', !meVis);
      meShown = meVis;
    }
    if (meVis) {
      meEl.style.transform = `translate3d(${mp.x.toFixed(1)}px, ${mp.y.toFixed(1)}px, 0)`;
      placed.push([mp.x - meW / 2, mp.y - 26, mp.x + meW / 2, mp.y - 6]);
    }
    for (const l of labels) {
      const o = prims.objects.get(l.id);
      const focusL = l.id === hoverId || l.id === selectedId;
      const want = labelsOn && o.presence > 0.7 && (l.major || showMinor || focusL);
      const p = project(l.anchor);
      const onScreen = p.z < 1 && p.x > -50 && p.x < W + 50 && p.y > -30 && p.y < H + 30;
      l.px = p.x;
      l.py = p.y;
      l.pz = p.z;
      l.ok = want && onScreen;
      l.prio = focusL ? 0 : (l.major ? 1 : 3) + (l.vis ? 0 : 1);
      if (l.ok) cand.push(l);
    }
    cand.sort((a, b) => a.prio - b.prio || a.pz - b.pz);
    for (const l of labels) l.next = false;
    for (const l of cand) {
      // keep the pill on screen near the edges (its stem stays on the building)
      l.dx = l.px >= 0 && l.px <= W ? MathUtils.clamp(l.px, l.w / 2 + 6, W - l.w / 2 - 6) - l.px : 0;
      const x0 = l.px + l.dx - l.w / 2;
      const y1 = l.py - 13;
      const y0 = y1 - l.h;
      if (l.prio === 0 || free(x0, y0, x0 + l.w, y1)) {
        placed.push([x0, y0, x0 + l.w, y1]);
        l.next = true;
      }
    }
    for (const l of labels) {
      if (l.next !== l.vis) {
        l.el.classList.toggle('on', l.next);
        l.vis = l.next;
      }
      const hot = l.id === hoverId || l.id === selectedId;
      if (hot !== l.hot) {
        l.el.classList.toggle('hot', hot);
        l.hot = hot;
      }
      if (l.vis) {
        l.el.style.transform = `translate3d(${l.px.toFixed(1)}px, ${l.py.toFixed(1)}px, 0)`;
        const dx = l.dx ? `${l.dx.toFixed(0)}px` : '';
        if (dx !== l.dxs) l.el.style.setProperty('--dx', (l.dxs = dx) || null);
      }
    }
    for (const l of yearLabels) {
      const o = prims.objects.get(l.id);
      const p = project(l.anchor);
      let vis = labelsOn && o.presence > 0.7 && p.z < 1;
      if (vis) vis = free(p.x - 18, p.y - 14, p.x + 18, p.y);
      if (vis !== l.vis) {
        l.el.classList.toggle('on', vis);
        l.vis = vis;
      }
      if (vis) l.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
    }
  }

  // ---- selection brackets ---------------------------------------------------------------------
  function bracketGeometry() {
    const pts = [];
    const c = [-0.5, 0.5];
    const k = 0.22;
    for (const x of c) for (const y of c) for (const z of c) {
      pts.push(x, y, z, x - Math.sign(x) * k, y, z);
      pts.push(x, y, z, x, y - Math.sign(y) * k, z);
      pts.push(x, y, z, x, y, z - Math.sign(z) * k);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pts, 3));
    return g;
  }
  const bracketGeo = bracketGeometry();
  const selBr = new LineSegments(bracketGeo, new LineBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, opacity: 0.95 }));
  const hovBr = new LineSegments(bracketGeo, new LineBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, opacity: 0.5 }));
  selBr.renderOrder = hovBr.renderOrder = 20;
  selBr.visible = hovBr.visible = false;
  selBr.matrixAutoUpdate = hovBr.matrixAutoUpdate = false;
  scene.add(selBr, hovBr);
  let selectedId = null;
  let hoverId = null;
  let selPulse = 0;

  function placeBracket(br, id, grow = 1) {
    const o = prims.objects.get(id);
    const lb = local.get(id);
    if (!o || !lb) {
      br.visible = false;
      return;
    }
    const c = lb.getCenter(new Vector3());
    const s = lb.getSize(new Vector3()).addScalar(1.2 * grow);
    br.matrix.copy(o.world).multiply(new Matrix4().makeTranslation(c.x, c.y + 0.3, c.z)).multiply(new Matrix4().makeScale(s.x, s.y + 0.6, s.z));
    br.matrixWorldNeedsUpdate = true;
    br.visible = o.presence > 0.3;
  }

  function select(id, { fly: doFly = true } = {}) {
    selectedId = id;
    selPulse = 0;
    if (!id) {
      selBr.visible = false;
      return;
    }
    placeBracket(selBr, id, 1);
    if (doFly) focus(id);
  }

  function setHover(id) {
    if (id === hoverId) return;
    hoverId = id;
    canvas.style.cursor = id ? 'pointer' : '';
    if (id && id !== selectedId) placeBracket(hovBr, id, 1);
    else hovBr.visible = false;
    onHover?.(id);
  }

  // ---- picking ------------------------------------------------------------------------------
  const ray = new Raycaster();
  const ndc = new Vector2();
  const hit = new Vector3();
  const pickBoxes = new Map();
  for (const it of items) {
    const o = prims.objects.get(it.id);
    if (o) pickBoxes.set(it.id, o.box.clone().expandByScalar(0.4));
  }
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    let best = null;
    let bd = Infinity;
    for (const [id, box] of pickBoxes) {
      const o = prims.objects.get(id);
      if (o.presence < 0.5) continue;
      if (ray.ray.intersectBox(box, hit)) {
        const d = hit.distanceTo(ray.ray.origin);
        // prefer smaller boxes slightly so small landmarks next to big ones stay clickable
        const sz = box.getSize(tmpV).length();
        const score = d + sz * 0.15;
        if (score < bd) {
          bd = score;
          best = id;
        }
      }
    }
    return best;
  }
  let downAt = null;
  let pendingMove = null;
  canvas.addEventListener('pointerdown', (e) => {
    downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    if (moved < 6 && performance.now() - downAt.t < 600) {
      const id = pick(e.clientX, e.clientY);
      onSelect?.(id, 'scene');
    }
    downAt = null;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') pendingMove = e;
  });
  canvas.addEventListener('pointerleave', () => {
    pendingMove = null;
    setHover(null);
  });

  // ---- time -----------------------------------------------------------------------------------
  let t = T0;
  let playing = false;
  let playTo = NOW;
  let rate = 0.42; // years per second
  const landmarkIds = items.filter((i) => prims.objects.has(i.id)).map((i) => i.id);
  const furnitureS = furniture.map((f) => [f.id, f.s]);

  function applyPresence(immediate = false) {
    for (const id of landmarkIds) {
      const it = byId.get(id);
      prims.setTarget(id, t >= it.appear - 1e-6 ? 1 : 0, immediate);
    }
  }
  function applyFurniture(paved, immediate = false) {
    for (const [id, s] of furnitureS) prims.setTarget(id, paved >= s ? 1 : 0, immediate);
  }

  function setTime(nt, { immediate = false, followCam = true } = {}) {
    if (reducedMotion) immediate = true;
    t = MathUtils.clamp(nt, T0, T1 - 1e-4);
    applyPresence(immediate);
    if (immediate) {
      const s = timeMap.tToS(t);
      ruben.s = s;
      ruben.v = 0;
      applyFurniture(s, true);
    }
    if (followCam && !userDragging) {
      follow = true;
      fly = null;
    }
  }

  function play({ to = NOW, from, follow: followIt = true, rate: r } = {}) {
    if (from !== undefined) setTime(from, { immediate: true, followCam: followIt });
    if (t >= to - 1e-3) setTime(T0, { immediate: true, followCam: followIt });
    if (r) rate = r;
    playTo = to;
    playing = true;
    if (followIt && !userDragging) {
      follow = true;
      fly = null;
    }
  }
  function pause() {
    playing = false;
  }

  // ---- loop -----------------------------------------------------------------------------------
  let last = performance.now();
  let frameAcc = 0;
  let frameN = 0;
  let shadowCountdown = 2;
  const onRestored = () => {
    shadowCountdown = 3;
  };
  canvas.addEventListener('webglcontextrestored', onRestored);
  let lastLeaves = -1;
  let lastSnow = -1;
  let running = true;
  const followCam = new Vector3();
  const startTime = performance.now();

  applyPresence(true);
  applyFurniture(0, true);
  env.setSeason(seasonAt(t));

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = MathUtils.clamp((now - last) / 1000, 0, 0.05); // the first rAF stamp can predate `last`
    last = now;
    const time = (now - startTime) / 1000;
    U.uTime.value = time;

    if (playing) {
      t = Math.min(playTo, t + dt * rate);
      applyPresence();
      if (t >= playTo - 1e-6) {
        playing = false;
        onTick?.({ t, playing, ended: true });
      }
    }

    const sTarget = timeMap.tToS(t);
    const s = ruben.manual ? sTarget : ruben.update(dt, sTarget, time, U.uSnow.value > 0.5);
    terrain.road.uPaved.value = s;
    applyFurniture(s);

    // seasons follow the walker so the weather changes as he walks
    const season = seasonOverride || seasonAt(t);
    const grass = env.setSeason(season);
    terrain.terrainMat.userData.grass.value.copy(grass);
    if (Math.abs(season.leaves - lastLeaves) > 0.02 || Math.abs(season.snow - lastSnow) > 0.05) {
      lastLeaves = season.leaves;
      lastSnow = season.snow;
      shadowCountdown = Math.max(shadowCountdown, 1);
    }

    if (prims.update(dt)) shadowCountdown = Math.max(shadowCountdown, 1);
    prims.spin(dt);
    signs.update(U.uNight.value);
    if (env.update(dt, time)) shadowCountdown = Math.max(shadowCountdown, 1);
    geese.update(dt, time);
    folk.update(dt, time, s, playerPos);
    const vEvents = vehicles.update(dt, time, { player: playerPos, night: U.uNight.value });
    for (const fn of tickHooks) fn(dt, time, vEvents);
    clouds.update(dt);
    clouds.setOpacity(env.isNight ? 0.55 : 0.94);

    if (shadowCountdown > 0) {
      renderer.shadowMap.needsUpdate = true;
      shadowCountdown--;
    }

    // camera
    if (cameraOverride) {
      cameraOverride(dt, camera);
    } else if (fly) {
      fly.t += dt / fly.dur;
      const k = easeInOut(Math.min(1, fly.t));
      controls.target.lerpVectors(fly.fromT, fly.toT, k);
      const sp = new Spherical(
        MathUtils.lerp(fly.from.radius, fly.to.radius, k),
        MathUtils.lerp(fly.from.phi, fly.to.phi, k),
        MathUtils.lerp(fly.from.theta, fly.to.theta, k),
      );
      camera.position.setFromSpherical(sp).add(controls.target);
      if (fly.t >= 1) fly = null;
    } else if (follow && !userDragging) {
      followCam.set(ruben.group.position.x, 0, ruben.group.position.z);
      const k = reducedMotion ? 1 : 1 - Math.exp(-dt * (playing ? 2.2 : 3.5));
      const delta = followCam.sub(controls.target).multiplyScalar(k);
      controls.target.add(delta);
      camera.position.add(delta);
      // ease into a closer, cinematic distance while following
      const off = camera.position.clone().sub(controls.target);
      const want = camera.aspect < 1 ? 128 : 96;
      const len = off.length();
      off.setLength(reducedMotion ? want : len + (want - len) * (1 - Math.exp(-dt * 0.9)));
      camera.position.copy(controls.target).add(off);
    }
    // a slow drift when idle on the overview
    const idle = now - lastInteract > 14000 && !playing && !fly && !selectedId && !reducedMotion;
    controls.autoRotate = idle && !cameraOverride;
    controls.autoRotateSpeed = 0.35;
    if (!cameraOverride) controls.update(dt);

    if (pendingMove) {
      setHover(pick(pendingMove.clientX, pendingMove.clientY));
      pendingMove = null;
    }
    if (selectedId) {
      placeBracket(selBr, selectedId, 1);
      selPulse += dt;
      selBr.material.opacity = 0.65 + Math.sin(selPulse * 4) * 0.3;
    }

    if (post) {
      post.setNight?.(U.uNight.value);
      post.render(dt);
    } else renderer.render(scene, camera);
    updateLabels();
    const md = onTick?.({ t, playing, s }) || '';
    if (md !== meDateText) meDate.textContent = meDateText = md;

    // adaptive resolution
    frameAcc += dt;
    frameN++;
    if (frameAcc > 2.5) {
      const avg = frameAcc / frameN;
      if (avg > 1 / 40 && dpr > 1) {
        dpr = Math.max(1, dpr - 0.25);
        renderer.setPixelRatio(dpr);
        resize();
      } else if (avg < 1 / 58 && dpr < dprMax) {
        dpr = Math.min(dprMax, dpr + 0.25);
        renderer.setPixelRatio(dpr);
        resize();
      }
      frameAcc = 0;
      frameN = 0;
    }
  }
  // compile the shaders up front (in parallel where supported) so the first frames do not stall
  try {
    if (renderer.extensions.has('KHR_parallel_shader_compile')) {
      await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 5000))]);
    }
  } catch {
    /* fall back to compiling on first render */
  }
  last = performance.now();
  requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) last = performance.now();
  });

  return {
    setTime,
    get time() {
      return t;
    },
    get playing() {
      return playing;
    },
    play,
    pause,
    setRate: (r) => (rate = r),
    select,
    focus,
    overview,
    followRuben() {
      fly = null;
      follow = true;
      atOverview = false;
    },
    setTimeOfDay: (name, immediate = false) => {
      env.setTimeOfDay(name, immediate || reducedMotion);
      shadowCountdown = 3;
    },
    hover: (id) => setHover(id),
    stopFollow() {
      follow = false;
    },
    setInsets(v) {
      insets = { ...insets, ...v };
      applyOffset();
      if (atOverview && !userDragging && !follow) {
        const R = fitRadius(OVERVIEW.target, OVERVIEW.theta, OVERVIEW.phi);
        allowZoomOut(R);
        if (fly) fly.to.radius = R;
        else {
          // keep the current angle (the idle drift), change only the distance
          const sp = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
          sp.radius = R;
          camera.position.setFromSpherical(sp).add(controls.target);
        }
      }
    },
    /** Screen rectangles ([x0, y0, x1, y1]) covered by the interface. */
    setObstacles(list) {
      obstacles = list;
    },
    setLabels(on) {
      labelsOn = on; // the next frame shows or hides Ruben's pill
    },
    interact() {
      lastInteract = performance.now();
    },
    timeMap,
    sNow: S_NOW,
    // ---- game layer ----
    scene,
    camera,
    canvas,
    controls,
    env,
    terrain,
    ruben,
    folk,
    geese,
    vehicles,
    colliders,
    cityInfo,
    post,
    get insets() {
      return insets;
    },
    get labelsOn() {
      return labelsOn;
    },
    addTick(fn) {
      tickHooks.add(fn);
      return () => tickHooks.delete(fn);
    },
    /** fn(dt, camera) drives the camera each frame; null hands it back to the orbit controls. */
    setCameraOverride(fn) {
      cameraOverride = fn;
      controls.enabled = !fn;
      if (fn) {
        fly = null;
        follow = false;
        atOverview = false;
      } else {
        // resume orbiting around whatever the camera is looking at
        const dir = new Vector3();
        camera.getWorldDirection(dir);
        const tgt = camera.position.clone().addScaledVector(dir, Math.max(10, camera.position.y / Math.max(0.2, -dir.y)));
        tgt.y = 0;
        controls.target.copy(tgt);
      }
    },
    /** A fixed season (e.g. seasonAt(2026.62) for late summer), or null to follow the timeline. */
    setSeasonOverride(s) {
      seasonOverride = s;
      shadowCountdown = Math.max(shadowCountdown, 1);
    },
    seasonAt,
    setPlayerPos(p) {
      playerPos = p;
    },
    /** Force a shadow-map refresh on the next frame (after the shadow camera moved). */
    refreshShadows() {
      shadowCountdown = Math.max(shadowCountdown, 1);
    },
    pickLandmark: (x, y) => pick(x, y),
    project: (v) => project(v),
    debug: { camera, controls, flyTo, scene, prims, folk },
    renderer,
    destroy() {
      running = false;
      ro.disconnect();
      post?.dispose();
      canvas.removeEventListener('webglcontextrestored', onRestored);
      renderer.dispose();
    },
  };
}
