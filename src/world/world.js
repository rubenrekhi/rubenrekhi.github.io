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
import { U, applyGroundTextures, setGroundTexturesLite } from './materials.js';
import { Environment, seasonAt, HDRI_URL_SMALL } from './environment.js';
import { PrimSystem } from './prims.js';
import { buildSigns } from './signs.js';
import { MODELS } from './models/index.js';
import { P as PAL } from './models/palette.js';
import { PLACES, FOOT, road, HW, HD, SPREAD, STREETS } from './layout.js';
import { buildTerrain, heightAt } from './terrain.js';
import { buildCity } from './city.js';
import { buildCityAssets, lampSpots, setLowShadowDetail, setCityChunked, cullCityCells } from './city-assets.js';
import { Vehicles } from './vehicles.js';
import { createPost } from './post.js';
import { colliders } from './colliders.js';
import { solidifyPrims } from './solidify.js';
import { treesDef, roadFurniture } from './decor.js';
import { Ruben, Geese, Clouds, Townsfolk } from './actors.js';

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

export async function createWorld({ canvas, labelLayer, items, reducedMotion = false, onSelect, onHover, tod: initialTod = null }) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(innerWidth, innerHeight) < 700;
  const lite = small || coarse; // phones and small screens: fewer draw calls, cheaper effects
  setLowShadowDetail(lite);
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
  const env = new Environment(scene, renderer, { shadowSize: lite ? 2048 : 4096, extent: Math.ceil(Math.hypot(HW, HD) * 0.92), hdri: lite ? HDRI_URL_SMALL : true });
  setGroundTexturesLite(lite);

  let post = null; // the post-processing chain (created below)
  // compile the shaders of a model that streamed in (lit by this scene) before it is shown, in
  // parallel where the browser allows, so it does not stall the frame it first appears in
  const parallelCompile = renderer.extensions.has('KHR_parallel_shader_compile');
  const warm = (obj) => (parallelCompile && post ? post.compile(obj, camera).catch(() => {}) : Promise.resolve());
  /**
   * warm(), hidden parts included: game-only meshes, the city's per-cell copies, a model that is
   * about to be shown. Lights keep their real visibility (light counts are part of the shaders).
   */
  function warmAll(obj = scene) {
    const lit = new Set();
    scene.traverseVisible((o) => o.isLight && lit.add(o));
    const changed = [];
    obj.traverse((o) => {
      if (o.isLight ? o.visible && !lit.has(o) : !o.visible) {
        changed.push(o);
        o.visible = !o.visible;
      }
    });
    try {
      return warm(obj);
    } finally {
      for (const o of changed) o.visible = !o.visible;
    }
  }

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
    prims.add({ id: it.id, build: model.build, x: place.x, z: place.z, ry: place.ry,  });
  }
  await yieldNow();
  // cars stay off the landmarks' plazas; what stops people there is the models' own shape (see
  // solidifyPrims below)
  for (const it of items) {
    const pl = PLACES[it.id];
    if (!pl) continue;
    if (it.id === 'graduation') continue; // the road runs through the gate
    colliders.addBox(pl.x, pl.z, pl.w * 0.92, pl.d * 0.92, pl.ry, { h: pl.h, kind: 'landmark', id: it.id, carsOnly: true });
  }
  const cityInfo = buildCity(prims);
  await yieldNow();
  prims.add(treesDef());
  const furniture = roadFurniture();
  for (const f of furniture) prims.add(f);
  await yieldNow();
  solidifyPrims(prims, colliders);
  prims.finalize();
  // decor placed real models after buildCity's pass: build them too, light the pools under every
  // lamp, and put the scanned asphalt / sidewalk / lawn surfaces on the ground
  buildCityAssets(city, { warm: warmAll });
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

  const signs = buildSigns(city, prims, local, undefined, Object.fromEntries(Object.entries(MODELS).filter(([, m]) => m.meta?.sign).map(([id, m]) => [id, m.meta.sign])));

  const ruben = new Ruben(scene);
  const geese = new Geese(scene);
  const clouds = new Clouds(scene);
  const folk = new Townsfolk(scene, { count: small ? 14 : 42, sMax: road.length, streets: STREETS });
  folk.load(`${import.meta.env.BASE_URL}models/ruben.glb`, { warm }).catch((err) => console.warn('Townsfolk model failed; keeping boxes', err));
  const vehicles = new Vehicles(scene, { parking: cityInfo.parking, streets: STREETS, heightAt, colliders, small });
  post = createPost(renderer, scene, camera, { quality: small || coarse ? 'low' : 'high' });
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

  // The near plane follows the camera out. Depth precision falls with distance² / near, and the
  // windows stand only centimetres proud of the walls behind them, so a near plane fixed for
  // street level makes them flicker through each other (z-fighting) in the overview.
  const NEAR = 0.5;
  const STREET_TOP = 18; // trees, lamps, people and traffic all stay below this height (m)
  let nearMin = NEAR;
  /** The largest safe near distance for a camera at `pos`: half way to the closest thing. */
  function nearFor(pos, min = nearMin) {
    let d = pos.y - STREET_TOP;
    for (const o of prims.order) {
      if (d * 0.5 <= min) return min;
      d = Math.min(d, o.box.distanceToPoint(pos));
    }
    d = Math.min(d, clouds.distanceTo(pos));
    return Math.max(min, d * 0.5);
  }
  function updateNear() {
    const near = nearFor(camera.position);
    // small changes are not worth a new projection
    if (near >= camera.near * 0.8 && near <= camera.near * 1.25 && near !== nearMin) return;
    if (near === camera.near) return;
    camera.near = near;
    camera.updateProjectionMatrix();
  }

  const OVERVIEW = { target: new Vector3(0, 0, 1), radius: (small ? 175 : 132) * SPREAD, theta: MathUtils.degToRad(16), phi: MathUtils.degToRad(52) };
  const sph = new Spherical(OVERVIEW.radius, OVERVIEW.phi, OVERVIEW.theta);
  camera.position.setFromSpherical(sph).add(OVERVIEW.target);
  controls.target.copy(OVERVIEW.target);
  camera.lookAt(controls.target);

  let playerPos = null; // { x, z } while the game is running (traffic stops for the player)
  let fly = null;
  let userDragging = false;
  let atOverview = false; // showing the whole city (re-fitted when the free area changes)
  let lastInteract = performance.now();
  controls.addEventListener('start', () => {
    userDragging = true;
    fly = null;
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
    let hi = pts ? 420 : 1100 * SPREAD;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    // the whole city may pull back further on narrow landscape windows; portrait phones keep it
    // larger and let the island's ends run off the sides
    return Math.min(hi, pts ? 300 : W < H ? 520 * SPREAD : 820 * SPREAD);
  }

  // ---- view insets: keep the city centred in the area not covered by panels --------------
  let insets = { left: 0, right: 0, top: 0, bottom: 0 };
  const offset = { x: 0, y: 0 }; // the view's shift in px, easing towards the insets' centre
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
    camera.setViewOffset(W, H, -offset.x, -offset.y, W, H);
    camera.updateProjectionMatrix();
  }
  function easeOffset(dt) {
    const dx = (insets.left - insets.right) / 2 - offset.x;
    const dy = (insets.top - insets.bottom) / 2 - offset.y;
    if (!dx && !dy) return;
    const k = reducedMotion || Math.hypot(dx, dy) < 0.3 ? 1 : 1 - Math.exp(-dt * 9);
    offset.x += dx * k;
    offset.y += dy * k;
    applyOffset();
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
  // where a tower's label may go when its spot is taken: down the tower first, then to either side
  const SLIDE_SPOTS = [[0, 0], [0, 30], [0, 60], [0, 90], [-1, 0], [1, 0], [-1, 30], [1, 30], [-1, 60], [1, 60]];
  const labels = [];
  function addLabel(id, text, kind) {
    const el = document.createElement('button');
    el.className = `lbl lbl-${kind}`;
    el.type = 'button';
    el.tabIndex = -1;
    el.innerHTML = `<span class="lbl-dot"></span><span class="lbl-t"></span>`;
    el.querySelector('.lbl-t').textContent = text;
    // a tap on a building can move the labels, and a phone sends its click after the move: a label
    // that slid under the finger only takes the click if the press started on it
    let pressed = false;
    el.addEventListener('pointerdown', () => (pressed = true));
    el.addEventListener('pointercancel', () => (pressed = false));
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.detail && !pressed) return;
      pressed = false;
      onSelect?.(id);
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
    const sg = MODELS[it.model || it.id]?.meta?.sign; // towers: label sits at the logo sign, not the spire
    const anchor = new Vector3((lb.min.x + lb.max.x) / 2, sg ? sg.y - 24 : lb.max.y + 1.2, (lb.min.z + lb.max.z) / 2).applyMatrix4(o.world);
    const major = it.kind === 'work' || it.kind === 'edu' || !!sg || it.id === 'contact' || it.id === 'blog';
    labels.push({ id: it.id, el: addLabel(it.id, it.title, major ? 'major' : 'minor'), anchor, major, slide: !!sg, x: -1e4, y: -1e4, vis: false });
  }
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
  }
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
    for (const l of labels) {
      const o = prims.objects.get(l.id);
      const focusL = l.id === hoverId || l.id === selectedId;
      const want = labelsOn && (l.major || showMinor || focusL);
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
      // if the spot is taken, slide the label down its tower, then sideways (the stem still points at the building)
      l.oy = 0;
      const dx0 = l.dx;
      const side = l.w * 0.6 + 4;
      const spots = l.prio === 0 ? [[0, 0]] : l.slide ? SLIDE_SPOTS : [[0, 0], [-1, 0], [1, 0]];
      for (const [sx, k] of spots) {
        const dx = sx ? MathUtils.clamp(l.px + dx0 + sx * side, l.w / 2 + 6, W - l.w / 2 - 6) - l.px : dx0;
        const x0 = l.px + dx - l.w / 2;
        const y1 = l.py + k - 13;
        const y0 = y1 - l.h;
        if (l.prio === 0 || free(x0, y0, x0 + l.w, y1)) {
          placed.push([x0, y0, x0 + l.w, y1]);
          l.next = true;
          l.oy = k;
          l.dx = dx;
          break;
        }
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
        l.el.style.transform = `translate3d(${l.px.toFixed(1)}px, ${(l.py + l.oy).toFixed(1)}px, 0)`;
        const dx = l.dx ? `${l.dx.toFixed(0)}px` : '';
        if (dx !== l.dxs) l.el.style.setProperty('--dx', (l.dxs = dx) || null);
      }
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
    br.visible = true;
  }

  function select(id) {
    selectedId = id;
    selPulse = 0;
    if (!id) {
      selBr.visible = false;
      return;
    }
    placeBracket(selBr, id, 1);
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
      onSelect?.(id, e);
    }
    downAt = null;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (document.pointerLockElement) {
      pendingMove = null; // the game has the mouse: nothing is under the cursor
      setHover(null);
    } else if (e.pointerType === 'mouse') pendingMove = e;
  });
  canvas.addEventListener('pointerleave', () => {
    pendingMove = null;
    setHover(null);
  });

  // ---- loop -----------------------------------------------------------------------------------
  let last = performance.now();
  let frameAcc = 0;
  let frameN = 0;
  let frameEma = 1 / 60;
  let shadowCountdown = 2;
  const onRestored = () => {
    shadowCountdown = 3;
  };
  canvas.addEventListener('webglcontextrestored', onRestored);
  let running = true;
  const startTime = performance.now();

  // one fixed season: late summer
  const season = seasonAt(2026.62);
  terrain.terrainMat.userData.grass.value.copy(env.setSeason(season));

  let nextDpr = 0; // a resolution change waiting for the next frame
  let dprTop = dprMax; // lowered once a resolution proves too heavy, so it does not go up and down

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    // resizing clears the canvas, so it happens before the frame is drawn, never after
    if (nextDpr) {
      dpr = nextDpr;
      nextDpr = 0;
      renderer.setPixelRatio(dpr);
      resize();
    }
    const raw = (now - last) / 1000;
    const dt = MathUtils.clamp(raw, 0, 0.05); // the first rAF stamp can predate `last`
    last = now;
    const time = (now - startTime) / 1000;
    U.uTime.value = time;

    prims.spin(dt);
    signs.update(U.uNight.value);
    if (env.update(dt, time)) shadowCountdown = Math.max(shadowCountdown, 1);
    geese.update(dt, time);
    setCityChunked(!!playerPos);
    // phones: in the game view, skip distant props (and anything past the fog) — far fewer draw calls
    if (lite && playerPos) cullCityCells(camera.position.x, camera.position.z, env.fog.far + 20);
    folk.update(dt, time, playerPos, camera.position);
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
    }
    // a slow drift when idle on the overview
    const idle = now - lastInteract > 14000 && !fly && !selectedId && !reducedMotion;
    controls.autoRotate = idle && !cameraOverride;
    controls.autoRotateSpeed = 0.35;
    if (!cameraOverride) controls.update(dt);
    easeOffset(dt);
    updateNear();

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

    // adaptive resolution, judged on the steady frame rate: one-off stalls (a model or texture
    // arriving, a tab switch) and the first seconds, while things stream in, don't count, so they
    // don't drop the resolution (and rebuild every render target) for nothing
    const spike = raw > 0.1 && raw > 3 * frameEma; // a slow device's every frame still counts
    frameEma += (Math.min(raw, 1) - frameEma) * 0.1;
    if (spike || time < 3) return;
    frameAcc += dt;
    frameN++;
    if (frameAcc > 2.5) {
      const avg = frameAcc / frameN;
      if (avg > 1 / 40 && dpr > 1) {
        nextDpr = dprTop = Math.max(1, dpr - 0.25);
      } else if (avg < 1 / 58 && dpr < dprTop) {
        nextDpr = Math.min(dprTop, dpr + 0.25);
      }
      frameAcc = 0;
      frameN = 0;
    }
  }
  // compile the shaders up front (in parallel where supported) so the first frames do not stall,
  // for the time of day the page opens at and the buffer the frame is really drawn into
  try {
    if (parallelCompile) {
      if (initialTod) env.setTimeOfDay(initialTod, true);
      post?.setNight?.(U.uNight.value);
      await Promise.race([Promise.all([warmAll(scene), post?.precompile(camera)]), new Promise((r) => setTimeout(r, 5000))]);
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
    select,
    overview,
    setTimeOfDay: (name, immediate = false, fade) => {
      env.setTimeOfDay(name, immediate || reducedMotion, fade);
      shadowCountdown = 3;
    },
    hover: (id) => setHover(id),
    stopFollow() {
      },
    setInsets(v) {
      insets = { ...insets, ...v };
      // a story opening over the overview only slides the city aside; it keeps its size
      const covered = insets.left || insets.right || insets.top || insets.bottom;
      if (atOverview && !userDragging && !covered) {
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
    /** Where a landmark's label points on screen with no insets applied, or null when it is out of view. */
    labelSpot(id) {
      const l = labels.find((q) => q.id === id);
      const p = l && project(l.anchor);
      return p && p.z < 1 ? { x: p.x - offset.x, y: p.y - offset.y } : null;
    },
    /** Screen rectangles ([x0, y0, x1, y1]) covered by the interface. */
    setObstacles(list) {
      obstacles = list;
    },
    setLabels(on) {
      labelsOn = on;
    },
    interact() {
      lastInteract = performance.now();
    },
    // ---- game layer ----
    lite,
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
    /** How close the near plane may come (m); no argument restores the overview's. */
    setNearMin(m = NEAR) {
      nearMin = m;
    },
    setPlayerPos(p) {
      playerPos = p;
    },
    /** Force a shadow-map refresh on the next frame (after the shadow camera moved). */
    refreshShadows() {
      shadowCountdown = Math.max(shadowCountdown, 1);
    },
    pickLandmark: (x, y) => pick(x, y),
    /** Compile the shaders under obj (default: the whole scene, hidden parts too) before they are needed. */
    warmAll,
    project: (v) => project(v),
    debug: { camera, controls, flyTo, scene, prims, folk, nearFor },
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
