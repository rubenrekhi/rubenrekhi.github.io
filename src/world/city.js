// The city around the timeline road: districts of procedural buildings, Central Park, a harbour,
// street furniture and parking, built with the same primitive system as the landmarks.
//
//   export function buildCity(prims) -> { lots, parking }
//     Adds prim defs for every city building / park / street furniture item to `prims` (a
//     PrimSystem, via prims.add({ id, build, x, z, ry })), registers a collider for
//     what isn't a primitive or can be smashed in `colliders` (./colliders.js; solidify.js
//     derives the rest from the primitives), and returns:
//       lots:    [{ id, x, z, w, d, ry, h, kind, district }]   building footprints (minimap, AI)
//       parking: [{ x, z, ry }]                                 curbside spots for parked cars
//                (ry = heading of a car parked in the right-hand lane: local +z → direction of travel)
//
// Districts (districtAt): downtown towers at the back between the ring and the timeline road's back
// pass (tallest at the back, so the default camera still sees the core), mixed-use midrise flanking
// it, low houses at the front, a campus in the west by Waterloo, industry and a harbour quay in the
// east, and Central Park inside the timeline loop. Lots are placed by marching along each street
// and fitting rectangles into a shared occupancy grid (decor.js), so nothing overlaps streets,
// water, landmarks (+4 m) or other lots. Deterministic: everything comes from seeded rng().
import { Matrix4, Quaternion, Euler, Vector3 } from 'three';
import { P } from './models/palette.js';
import { placeMatrix, placeModel, placeTree, buildCityAssets, WORLD, BENCH } from './city-assets.js';
import { STREETS, SIDEWALK, PLACES, rng, road, HW, HD, POND, SPREAD, nearestStreet } from './layout.js';
import { PARK_PATHS, PARK_PLAZAS, PARK_BRIDGES, WATER_Y, bayParking, kerbBump } from './terrain.js';
import { colliders } from './colliders.js';
import { assignIcons, buildIcon } from './icons.js';
import { occ, OCC, streetFurnitureDefs, insideLoop, insideRing, insideRing2, broadleaf, bush, bench, globeLamp, bin, bollard, ensureCityMaterials } from './decor.js';

const pick = (r, arr) => arr[Math.floor(r() * arr.length) % arr.length];
const range = (r, a, b) => a + (b - a) * r();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** [x, z] at arc s on a street path, `lat` metres right of travel, plus the unit tangent. */
function along(path, s, lat) {
  const p = path.pointAt(s);
  const t = path.tangentAt(s);
  return { x: p.x - t.z * lat, z: p.z + t.x * lat, tx: t.x, tz: t.z };
}

const CORE_X = -4; // downtown centre (between the two back connectors)

/** Which district a point belongs to. */
export function districtAt(x, z) {
  if (insideLoop(x, z)) return 'park';
  if (!insideRing2(x, z)) return 'outskirts';
  const px = x / SPREAD; // on the original plan
  const pz = z / SPREAD;
  if (!insideRing(x, z)) {
    // the outer band between the two ring boulevards: the skyline district at the back, then
    // residential to the front, campus to the west and industry to the east
    if (pz < -64) return Math.abs(px) < 104 ? 'skyline' : 'midrise';
    if (px > 90) return 'industrial';
    if (px < -90) return pz < 22 ? 'campus' : 'residential';
    if (pz > 64) return px > 70 ? 'midrise' : 'residential';
    return 'midrise';
  }
  if (px > 66 || (px > 56 && pz > 30)) return 'industrial';
  if (px < -66 || (px < -46 && pz > 34)) return 'campus';
  if (pz < -32) return Math.abs(px - CORE_X) < 37 ? 'downtown' : 'midrise';
  if (pz > 34) return 'residential';
  return 'midrise';
}

// ---------------------------------------------------------------- building kit
//
// Real proportions for a street-level camera: 3.2–3.6 m storeys (4–4.5 m shop floors), 0.9 m
// sills, windows ~1.3 × 1.7 m set into surrounds that stand proud of the wall, storefronts with a
// stall riser, mullions, a door and a lit fascia, cornices and parapets, rooftop plant. Walls use
// the patterned materials registered in decor.js (brick / concrete / stone / cladding / metal).

const FACES = { '+z': [0, 1, 0], '-z': [0, -1, Math.PI], '+x': [1, 0, Math.PI / 2], '-x': [-1, 0, -Math.PI / 2] };
const ALL = ['+z', '-z', '+x', '-x'];

/** Run fn(g, L, face) in each face's frame: origin on the wall at ground level, x along it, +z out. */
function eachFace(b, { cx = 0, cz = 0, w, d, faces = ALL }, fn) {
  for (const f of faces) {
    const [fx, fz, ry] = FACES[f];
    b.group({ at: [cx + (fx * w) / 2, 0, cz + (fz * d) / 2], ry }, (g) => fn(g, fx === 0 ? w : d, f));
  }
}

/** A window in a face frame: glass flush with the wall (sill at y) inside a surround. */
function windowAt(g, x, y, ww, wh, { glow = P.warmLight, frameC = P.frameWhite, frameMat = 'std', frame = true, depth = 0.2 } = {}) {
  g.box([x, y, 0], [ww, wh, 0.08], glow, { mat: 'win' });
  if (frame) g._add('frame', [x, y - wh * (0.06 / 0.88), depth / 2], [ww / 0.72, wh / 0.88, depth], frameC, { mat: frameMat });
}

/** Rows of punched windows across a face of length L: `floors` storeys of height fh from y0. */
function punched(g, L, { y0, floors, fh, ww = 1.3, wh = 1.7, sill = 0.9, pitch = 2.9, margin = 0.9, skip = null, ...o }) {
  const n = Math.max(1, Math.floor((L - 2 * margin) / pitch));
  const p = (L - 2 * margin) / n;
  const w = Math.min(ww, p - 0.6);
  if (w < 0.5) return;
  for (let f = 0; f < floors; f++) {
    for (let i = 0; i < n; i++) {
      if (skip && skip(f, i, n)) continue;
      windowAt(g, -L / 2 + margin + (i + 0.5) * p, y0 + f * fh + sill, w, Math.min(wh, fh - sill - 0.35), o);
    }
  }
}

/** Steps up to a door at x, out from the wall (the lot pad is at ground level). */
function steps(g, x, w, n = 1) {
  for (let i = 0; i < n; i++) g.box([x, 0, 0.2 + (n - 1 - i) * 0.16 + 0.08 * i], [w, 0.14 * (i + 1), 0.4 + 0.32 * (n - 1 - i)], P.stone, { mat: 'stone' });
}

/**
 * A shopfront in a face frame from x0 to x1: stall riser, glazing in bays with mullions, a door
 * bay, a fascia with a lit sign, and an optional awning and projecting sign.
 */
function storefront(g, x0, x1, { top = 3.3, frameC = P.frameDark, fascia = P.charcoal, sign = P.signs[0], awning = null, blade = false, door = 0.5, glow = '#e9c487' } = {}) {
  const L = x1 - x0;
  if (L < 1.6) return;
  const cx = (x0 + x1) / 2;
  const n = Math.max(1, Math.round(L / 2.3));
  const p = L / n;
  const di = Math.min(n - 1, Math.max(0, Math.floor(door * n)));
  for (let i = 0; i < n; i++) {
    const bx = x0 + (i + 0.5) * p;
    if (i === di && p > 1.3) {
      const dw = Math.min(1.25, p - 0.3);
      g.box([bx, 0, -0.02], [dw, 2.35, 0.06], '#a9bcc6', { mat: 'win' });
      g.box([bx, 2.35, 0.03], [dw + 0.12, 0.1, 0.1], frameC, { mat: 'metal' });
      g.box([bx, 0, 0.03], [0.06, 2.35, 0.08], frameC, { mat: 'metal' });
      g.box([bx, 2.45, -0.02], [p - 0.1, top - 2.45, 0.06], glow, { mat: 'win' });
      steps(g, bx, dw + 0.4);
    } else {
      g.box([bx, 0, 0.0], [p, 0.5, 0.14], frameC, { mat: 'metal' }); // stall riser
      g.box([bx, 0.5, -0.02], [p - 0.08, top - 0.5, 0.06], glow, { mat: 'win' });
    }
  }
  for (let i = 0; i <= n; i++) g.box([x0 + i * p, 0, 0.04], [0.09, top, 0.12], frameC, { mat: 'metal' });
  g.box([cx, top - 0.06, 0.04], [L, 0.1, 0.12], frameC, { mat: 'metal' });
  g.box([cx, top + 0.04, 0.08], [L + 0.12, 0.72, 0.18], fascia);
  g.box([cx, top + 0.19, 0.18], [Math.min(L * 0.62, 5.5), 0.42, 0.05], sign, { mat: 'lit' });
  if (awning) {
    const a = Math.atan2(0.55, 1.35);
    g.box([cx, top - 0.38, 0.68], [L * 0.94, 0.04, Math.hypot(1.35, 0.55)], awning, { center: true, rot: [a, 0, 0] });
    g.box([cx, top - 0.94, 1.36], [L * 0.94, 0.26, 0.03], awning);
    for (const sx of [-1, 1]) g.box([cx + (sx * L * 0.94) / 2, top - 0.38, 0.68], [0.03, 0.06, 1.45], P.frameDark, { mat: 'metal', center: true, rot: [a, 0, 0] });
  }
  if (blade) {
    const bx = x1 - 0.5;
    g.box([bx, top + 1.0, 0.5], [0.07, 0.8, 0.75], sign, { mat: 'lit' });
    g.box([bx, top + 1.82, 0.45], [0.05, 0.05, 0.95], P.frameDark, { mat: 'metal' });
  }
}

/** A residents' entrance in a face frame: door, surround, canopy, steps. */
function entrance(g, x, { c = P.frameDark, surround = P.stone, w = 1.2 } = {}) {
  g.box([x, 0.14, -0.02], [w, 2.3, 0.08], '#6a4a38');
  g.box([x, 2.0, 0.0], [w, 0.4, 0.06], P.warmLight, { mat: 'win' });
  g._add('frame', [x, 0.0, 0.1], [(w + 0.06) / 0.72, 2.62 / 0.88, 0.2], surround, { mat: 'stone' });
  g.box([x, 2.85, 0.55], [w + 0.9, 0.12, 1.1], c, { mat: 'metal' });
  g.box([x, 2.6, 0.08], [0.18, 0.18, 0.08], P.warmLight, { mat: 'lit' });
  steps(g, x, w + 0.6, 1);
}

/** Cornice, parapet and flat roof on a volume of w × d whose walls end at y. Returns the roof top. */
function crown(b, { cx = 0, cz = 0, w, d, y, c, mat = 'stone', parapet = 0.85, wallC = c, wallMat = mat }) {
  b.box([cx, y - 0.18, cz], [w + 0.2, 0.18, d + 0.2], c, { mat });
  b.box([cx, y, cz], [w + 0.42, 0.24, d + 0.42], c, { mat });
  const top = y + 0.24;
  if (parapet <= 0) {
    b.box([cx, top, cz], [w + 0.3, 0.04, d + 0.3], P.membrane);
    return top + 0.04;
  }
  const t = 0.28;
  b.box([cx, top, cz + d / 2 - t / 2], [w, parapet, t], wallC, { mat: wallMat });
  b.box([cx, top, cz - d / 2 + t / 2], [w, parapet, t], wallC, { mat: wallMat });
  b.box([cx + w / 2 - t / 2, top, cz], [t, parapet, d - 2 * t], wallC, { mat: wallMat });
  b.box([cx - w / 2 + t / 2, top, cz], [t, parapet, d - 2 * t], wallC, { mat: wallMat });
  for (const [px, pz, pw, pd] of [[0, d / 2 - t / 2, w + 0.06, t + 0.08], [0, -d / 2 + t / 2, w + 0.06, t + 0.08], [w / 2 - t / 2, 0, t + 0.08, d - 2 * t], [-w / 2 + t / 2, 0, t + 0.08, d - 2 * t]]) {
    b.box([cx + px, top + parapet, cz + pz], [pw, 0.07, pd], P.stone, { mat: 'stone' });
  }
  b.box([cx, top, cz], [w - 2 * t, 0.05, d - 2 * t], P.gravel);
  return top + 0.05;
}

/** Rooftop plant on a flat roof at y: AC units with fans, vent stacks, a stair bulkhead, maybe a tank. */
function rooftop(b, r, { cx = 0, cz = 0, w, d, y, wallC = P.concrete, wallMat = 'concrete', tank = false, bulk = true }) {
  const nAC = 1 + Math.floor(r() * Math.min(4, (w * d) / 40));
  for (let i = 0; i < nAC; i++) {
    const x = cx + (r() - 0.5) * (w - 3);
    const z = cz + (r() - 0.5) * (d - 3);
    b.box([x, y, z], [1.5, 0.95, 1.1], P.plant, { mat: 'metal' });
    b.cyl([x - 0.3, y + 0.95, z], [0.7, 0.05, 0.7], P.frameDark, { seg: 12, mat: 'metal' });
  }
  for (let i = 0; i < 2; i++) b.cyl([cx + (r() - 0.5) * (w - 2), y, cz + (r() - 0.5) * (d - 2)], [0.28, 1.0 + r() * 0.8, 0.28], P.steel, { seg: 8, mat: 'metal' });
  if (bulk && w > 6 && d > 6) {
    const bx = cx + w * 0.22;
    const bz = cz - d * 0.2;
    b.box([bx, y, bz], [2.6, 2.5, 2.9], wallC, { mat: wallMat });
    b.box([bx, y + 2.5, bz], [2.8, 0.12, 3.1], P.membrane);
    b.box([bx, y, bz + 1.46], [0.95, 2.05, 0.05], P.frameDark, { mat: 'metal' });
  }
  if (tank) waterTank(b, cx - w * 0.22, y, cz + d * 0.15, r);
}

// ---- modular facades ------------------------------------------------------------------------
// Poly Haven's "Modular Urban Apartments Facade" (CC0): 3 m wall modules with recessed windows and
// doors, string courses, a crown and corner piers, scaled ×1.5 to the world (4.5 m bays/storeys).
// Each module spans x −3..0 with its wall plane at z = 0, facing +z; city.js lays them along each
// face of a block and closes the volume with a dark core and a roof slab (prims).
const KIT = 1.5;
const BAY = 3 * KIT;
/** How far the kit's plinths and corner piers stand proud of the walls, both sides together. */
const KIT_PROUD = 0.5;
const KIT_STYLES = [
  { up: ['bay_window_centered_large_01'], top: 'bay_window_centered_large_03', side: 'bay_window_centered_small_01' },
  { up: ['bay_window_centered_double_01'], top: 'bay_window_centered_large_03', side: 'bay_window_centered_small_01' },
  { up: ['bay_window_centered_small_01', 'bay_window_centered_small_01'], top: 'bay_window_centered_small_01', side: 'bay_window_centered_small_01' },
  { up: ['bay_door_window_small_01', 'bay_window_centered_large_01'], top: 'bay_window_centered_large_03', side: 'bay_window_centered_small_01' },
  { up: ['bay_window_centered_double_01', 'bay_window_centered_small_01'], top: 'bay_window_centered_small_01', side: 'bay_window_centered_small_01' },
];
/** Multipliers on the kit's brick (null = as authored): darker, sooty, buff, pale, rosy. */
const BRICK_TINTS = [null, null, '#d9c3b5', '#b9a497', '#f3dcae', '#e6e0da', '#ffd2c2'];
const ONE = new Vector3(1, 1, 1);
const _kq = new Quaternion();
const _kv = new Vector3();
const _ks = new Vector3();
const _km = new Matrix4();
const _kw = new Matrix4();
const IDQ = new Quaternion();

/** World matrix of a lot's local frame. */
function lotMatrix(lot) {
  return new Matrix4().compose(new Vector3(lot.x, 0, lot.z), new Quaternion().setFromEuler(new Euler(0, lot.ry, 0)), ONE);
}

/**
 * Lay facade modules round a block of w × d centred at (cx, cz) in the lot frame, `floors`
 * storeys of BAY. ground[face]: 'shop' (leave the ground storey open for a storefront; a door
 * bay at `doorAt`), 'door' (a door bay in the middle), 'blank', or windows (default).
 * Returns { H, bays: { face: { n, sx } } } — the wall top and each face's bay layout.
 */
function kitBlock(lot, { cx = 0, cz = 0, w, d, floors, style, tint = null, ground = {}, doorAt = {}, crown: crownOn = true, plain = [] }) {
  const lotM = lotMatrix(lot);
  const opts = { tint };
  const H = floors * BAY;
  const bays = {};
  for (const f of ALL) {
    const [fx, fz, fry] = FACES[f];
    const L = fx === 0 ? w : d;
    const n = Math.max(1, Math.round(L / BAY));
    const sx = L / (3 * n); // stretches a 3 m module to an exact share of the wall (KIT included)
    bays[f] = { n, sx, L };
    const base = new Matrix4().multiplyMatrices(lotM, new Matrix4().compose(new Vector3(cx + (fx * w) / 2, 0, cz + (fz * d) / 2), _kq.setFromEuler(new Euler(0, fry, 0)), ONE));
    const put = (name, u, y, sxx = sx) => {
      _km.compose(_kv.set(u, y, 0), IDQ, _ks.set(sxx, KIT, KIT));
      placeMatrix(name, _kw.multiplyMatrices(base, _km), opts);
    };
    const g = ground[f] || 'win';
    const door = doorAt[f] ?? (g === 'door' ? Math.floor((n - 1) / 2) : -1);
    const isPlain = plain.includes(f);
    for (let k = 0; k < floors; k++) {
      const y = k * BAY;
      for (let i = 0; i < n; i++) {
        const u = -L / 2 + (i + 1) * 3 * sx;
        let name;
        if (k === 0) {
          if (i === door) name = style.door || 'bay_door_centered_large_01';
          else if (g === 'shop') continue;
          else if (g === 'blank' || (isPlain && (i + k) % 2 === 0)) name = 'wall_standard_standard_01';
          else name = style.side;
        } else if (isPlain) name = (i + k) % 3 === 2 ? 'wall_standard_standard_01' : style.side;
        else if (k === floors - 1 && floors > 2) name = style.top;
        else if (f === '+z' || f === '-z') name = style.up[(i + (k > 1 ? 1 : 0)) % style.up.length];
        else name = style.side;
        put(name, u, y);
        if (k > 0) put('cornice_standard_standard_01', u, y - 0.15);
        else if (g !== 'shop' || i === door) put('base_standard_01', u, 0);
        if (k === floors - 1 && crownOn) put('crown_standard_standard_01', u, H);
      }
      put('wall_pier_corner_01', L / 2, y, KIT);
    }
    if (crownOn) put('crown_pier_corner_01', L / 2, H, KIT);
  }
  return { H, bays };
}

/** The dark core behind the kit walls (window recesses reach 0.36 m in) and a flat roof. */
function kitCore(b, { cx = 0, cz = 0, w, d, H, roof = true }) {
  b.box([cx, 0, cz], [w - 0.9, H - 0.02, d - 0.9], '#2e2c2a');
  if (roof) {
    b.box([cx, H - 0.14, cz], [w - 0.34, 0.14, d - 0.34], P.membrane);
    b.box([cx, H, cz], [w - 1.0, 0.04, d - 1.0], P.gravel);
  }
}

/** Rooftop units as models (and a stair bulkhead) on a flat roof at y. */
function kitRooftop(b, lot, r, { cx = 0, cz = 0, w, d, y, bulk = true }) {
  const M = lotMatrix(lot);
  const n = 1 + Math.floor(r() * Math.min(4, (w * d) / 45));
  for (let i = 0; i < n; i++) {
    const x = cx + (r() - 0.5) * (w - 4);
    const z = cz + (r() - 0.5) * (d - 4);
    const p = new Vector3(x, y + 0.32 * WORLD, z).applyMatrix4(M);
    placeModel('aircon', p.x, p.y, p.z, lot.ry + Math.floor(r() * 4) * (Math.PI / 2), WORLD);
  }
  if (bulk && w > 7 && d > 7) {
    const bx = cx + w * 0.2;
    const bz = cz - d * 0.18;
    b.box([bx, y, bz], [3, 3.2, 3.4], P.concrete, { mat: 'concrete' });
    b.box([bx, y + 3.2, bz], [3.2, 0.14, 3.6], P.membrane);
    b.box([bx, y, bz + 1.71], [1.2, 2.6, 0.05], P.frameDark, { mat: 'metal' });
  }
}

/** Wall finishes: material kind + a colour. */
const WALLS = {
  brick: { mat: 'brick', colors: [P.brick, P.brickLight, P.brickDark, '#a85c45', '#b97a5a', '#8e4d3d'] },
  render: { mat: 'std', colors: [P.stucco, P.stuccoRose, P.stuccoSage, P.stuccoBlue, P.stuccoOchre, '#e9e3d6'] },
  concrete: { mat: 'concrete', colors: [P.concrete, '#b8b4ab', '#c6c1b6', '#a9a8a2'] },
  stone: { mat: 'stone', colors: [P.limestone, P.sandstone, '#d9d1c1', '#cbbfa8'] },
};
function wallFor(r, weights) {
  let roll = r() * weights.reduce((a, [, w]) => a + w, 0);
  for (const [kind, w] of weights) {
    roll -= w;
    if (roll <= 0) return { kind, mat: WALLS[kind].mat, c: pick(r, WALLS[kind].colors) };
  }
  const kind = weights[0][0];
  return { kind, mat: WALLS[kind].mat, c: pick(r, WALLS[kind].colors) };
}

const WALLS_HOUSE = [P.stucco, P.stuccoRose, P.stuccoSage, P.stuccoBlue, P.stuccoOchre, P.white, '#c8a27c', '#b7c4cf'];
const DOORS = ['#3f5f7a', '#7a3b33', '#2f5d4a', '#c9a13a', '#33363d', '#8a5a3c'];
const FRAMES = [P.frameWhite, P.frameDark, P.frameBronze, P.frameWhite];

/** Colliders for a lot, given in its local frame (front = +z). */
function solidsFor(lot) {
  const c = Math.cos(lot.ry);
  const s = Math.sin(lot.ry);
  const W = (lx, lz) => [lot.x + lx * c + lz * s, lot.z - lx * s + lz * c];
  return {
    box(lx, lz, w, d, h, kind = 'building', ry = 0) {
      const [x, z] = W(lx, lz);
      colliders.addBox(x, z, w, d, lot.ry + ry, { h, kind, id: lot.id });
    },
    circle(lx, lz, r, h, kind = 'post') {
      const [x, z] = W(lx, lz);
      colliders.addCircle(x, z, r, { h, kind, id: lot.id });
    },
    world: W,
  };
}

function waterTank(b, x, y, z, r) {
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box([x + sx * 0.6, y, z + sz * 0.6], [0.14, 0.9, 0.14], P.charcoal, { mat: 'metal' });
  b.box([x, y + 0.9, z], [1.6, 0.1, 1.6], P.charcoal, { mat: 'metal' });
  b.cyl([x, y + 1.0, z], [1.9, 1.9, 1.9], r() < 0.5 ? P.wood : P.woodDark, { seg: 12 });
  for (const fy of [0.35, 1.3]) b.cyl([x, y + 1.0 + fy, z], [1.94, 0.05, 1.94], P.charcoal, { seg: 12, mat: 'metal' });
  b.cone([x, y + 2.9, z], [2.1, 0.8, 2.1], P.charcoal, { seg: 12, mat: 'metal' });
}

/** Planter with a clipped shrub (forecourts, plazas). */
function planter(b, x, z, w, d, r) {
  b.box([x, 0, z], [w, 0.55, d], P.concrete, { mat: 'concrete' });
  b.box([x, 0.55, z], [w - 0.16, 0.04, d - 0.16], '#4d3b2c');
  b.box([x, 0.55, z], [w - 0.3, 0.55 + r() * 0.3, d - 0.3], P.hedge, { mat: 'conifer' });
}

// ---------------------------------------------------------------- building types

function tower(b, lot, r, S) {
  if (lot.icon) {
    const info = buildIcon(b, lot);
    lot.h = info.h;
    S.box(0, 0, info.foot[2], info.foot[3], info.h, 'building');
    return { foot: info.foot, h: info.h };
  }
  const pw = lot.w - 0.4;
  const pd = lot.d - 0.4;
  const H = lot.h;
  const glass = lot.style === 'glass';
  const stone = wallFor(r, [['stone', 3], ['concrete', 1]]);
  // office glow at about half strength: a whole floor strip lights at once, and at full strength the
  // generic towers blew out to white and outshone the company landmarks at night
  const glow = r() < 0.7 ? '#6c7680' : '#807562';
  const frameC = pick(r, [P.frameDark, P.frameBronze, '#5b636b']);
  // podium: two tall storeys in stone, shopfronts and a lobby on the street
  const podH = 8.4;
  b.box([0, 0, 0], [pw, podH, pd], stone.c, { mat: stone.mat });
  b.box([0, 0, 0], [pw + 0.16, 0.6, pd + 0.16], P.stone, { mat: 'stone' });
  eachFace(b, { w: pw, d: pd }, (g, L, f) => {
    if (f === '+z') {
      storefront(g, -L / 2 + 0.5, -1.6, { top: 3.9, frameC, fascia: frameC, sign: pick(r, P.signs), door: 0.9 });
      storefront(g, 1.6, L / 2 - 0.5, { top: 3.9, frameC, fascia: frameC, sign: pick(r, P.signs), door: 0.1, blade: r() < 0.5 });
      // lobby: double doors under a canopy
      g.box([0, 0, -0.02], [2.6, 3.4, 0.06], '#b5c6cf', { mat: 'win' });
      for (const x of [-1.3, 0, 1.3]) g.box([x, 0, 0.04], [0.1, 3.4, 0.1], frameC, { mat: 'metal' });
      g.box([0, 4.2, 1.2], [4.2, 0.18, 2.4], frameC, { mat: 'metal' });
      g.box([0, 4.12, 1.2], [3.8, 0.04, 2.1], P.warmLight, { mat: 'win' });
      g.box([0, 4.4, 0.2], [3.2, 0.5, 0.08], pick(r, P.signs), { mat: 'lit' });
      steps(g, 0, 3.4, 2);
    } else punched(g, L, { y0: 0, floors: 1, fh: 4.2, ww: 1.8, wh: 2.6, sill: 0.8, pitch: 3.2, glow: '#ffe2a8', frameC, frameMat: 'metal' });
    punched(g, L, { y0: 4.2, floors: 1, fh: 4.2, ww: 2.0, wh: 2.3, sill: 0.9, pitch: 3.2, glow, frameC, frameMat: 'metal' });
  });
  b.box([0, podH - 0.1, 0], [pw + 0.3, 0.4, pd + 0.3], P.stone, { mat: 'stone' });
  // the shaft, in 1–3 set-back tiers
  const tiers = H > 36 ? 3 : H > 25 ? 2 : 1;
  const frac = [[1], [0.66, 0.34], [0.52, 0.3, 0.18]][tiers - 1];
  let y = podH + 0.3;
  let tw = pw * 0.9;
  let td = pd * 0.88;
  let tz = -pd * 0.04;
  const shaftH = H - y;
  const skin = glass ? pick(r, ['#3d4a55', '#4b5560', '#56606a', '#2f3a44']) : stone.c;
  for (let i = 0; i < tiers; i++) {
    const floors = Math.max(1, Math.round((shaftH * frac[i] - 0.3) / 3.6));
    const fh = 3.6;
    const th = floors * fh;
    if (glass) {
      // curtain wall: a dark spandrel core, a glass band per floor, slim fins on a 1.5 m grid
      b.box([0, y, tz], [tw, th, td], skin, { mat: 'metal' });
      eachFace(b, { cz: tz, w: tw, d: td }, (g, L) => {
        for (let f = 0; f < floors; f++) g.box([0, y + f * fh + 0.55, 0.02], [L - 0.1, fh - 0.85, 0.1], glow, { mat: 'curtain' });
        const nF = Math.max(2, Math.round(L / 1.5));
        for (let k = 0; k <= nF; k++) g.box([-L / 2 + (k * L) / nF, y, 0.1], [0.07, th, 0.2], P.mullion, { mat: 'metal' });
      });
    } else {
      b.box([0, y, tz], [tw, th, td], stone.c, { mat: stone.mat });
      eachFace(b, { cz: tz, w: tw, d: td }, (g, L) => punched(g, L, { y0: y, floors, fh, ww: 1.5, wh: 2.1, sill: 0.8, pitch: 2.6, margin: 1.1, glow, frameC, frameMat: 'metal', depth: 0.26 }));
      for (let f = 1; f < floors; f += 2) b.box([0, y + f * fh - 0.08, tz], [tw + 0.12, 0.16, td + 0.12], stone.c, { mat: stone.mat });
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box([(sx * tw) / 2, y, tz + (sz * td) / 2], [0.7, th, 0.7], stone.c, { mat: stone.mat });
    }
    y += th;
    if (i < tiers - 1) {
      // set-back terrace
      b.box([0, y, tz], [tw + 0.3, 0.35, td + 0.3], glass ? P.mullion : stone.c, { mat: glass ? 'metal' : stone.mat });
      b.box([0, y + 0.35, tz], [tw, 0.04, td], P.gravel);
      y += 0.35;
      tw *= 0.78;
      td *= 0.8;
      tz -= td * 0.06;
    }
  }
  const roofY = crown(b, { cz: tz, w: tw, d: td, y, c: glass ? P.mullion : stone.c, mat: glass ? 'metal' : stone.mat, parapet: 1.1, wallC: glass ? skin : stone.c, wallMat: glass ? 'metal' : stone.mat });
  if (lot.helipad) {
    const r0 = Math.min(tw, td) * 0.85;
    b.cyl([0, roofY, tz], [r0, 0.3, r0], P.charcoal, { seg: 16, mat: 'concrete' });
    b.box([-r0 * 0.16, roofY + 0.3, tz], [0.38, 0.03, r0 * 0.44], P.white);
    b.box([r0 * 0.16, roofY + 0.3, tz], [0.38, 0.03, r0 * 0.44], P.white);
    b.box([0, roofY + 0.3, tz], [r0 * 0.32, 0.03, 0.38], P.white);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      b.sphere([Math.cos(a) * r0 * 0.47, roofY + 0.3, tz + Math.sin(a) * r0 * 0.47], [0.22, 0.22, 0.22], '#ffd23a', { mat: 'blink' });
    }
  } else rooftop(b, r, { cz: tz, w: tw - 0.6, d: td - 0.6, y: roofY, wallC: glass ? skin : stone.c, wallMat: glass ? 'metal' : stone.mat, tank: r() < 0.4 });
  if (lot.antenna) {
    const ah = 5 + r() * 5;
    const ax = -tw * 0.25;
    const az = tz - td * 0.2;
    b.cyl([ax, roofY, az], [0.9, 0.5, 0.9], P.steel, { seg: 8, mat: 'metal' });
    b.cyl([ax, roofY, az], [0.22, ah, 0.22], P.steel, { seg: 8, mat: 'metal' });
    b.sphere([ax, roofY + ah, az], [0.45, 0.45, 0.45], '#ff3b30', { mat: 'blink' });
  }
  if (H > 36) for (const sx of [-1, 1]) b.sphere([(sx * tw) / 2, roofY + 1.0, tz + td / 2], [0.28, 0.28, 0.28], '#ff3b30', { mat: 'blink' });
  S.box(0, 0, pw, pd, roofY, 'building');
  return { foot: [0, 0, pw, pd], h: roofY };
}

function midrise(b, lot, r, S) {
  const w = lot.w - 0.2;
  const d = lot.d - 0.2;
  const floors = Math.min(lot.floors, 6);
  const style = pick(r, KIT_STYLES);
  const tint = pick(r, BRICK_TINTS);
  const shopC = pick(r, [P.frameDark, '#3d4d44', '#5a3a30', '#2f4558', P.charcoal]);
  const nFront = Math.max(1, Math.round(w / BAY));
  const di = nFront > 1 ? nFront - 1 : -1; // residents' door in the last front bay
  const { H, bays } = kitBlock(lot, { w, d, floors, style, tint, ground: { '+z': 'shop', '-z': 'door' }, doorAt: { '+z': di }, plain: ['-z'] });
  kitCore(b, { w, d, H });
  eachFace(b, { w, d, faces: ['+z'] }, (g, L) => {
    const bw = 3 * bays['+z'].sx;
    const x1 = di >= 0 ? -L / 2 + di * bw : L / 2;
    const two = x1 + L / 2 > 13;
    const mid = (-L / 2 + x1) / 2;
    if (two) {
      storefront(g, -L / 2 + 0.4, mid - 0.2, { top: 3.4, frameC: shopC, fascia: shopC, sign: pick(r, P.signs), awning: r() < 0.6 ? pick(r, P.awnings) : null, door: 0.3 });
      storefront(g, mid + 0.2, x1 - 0.35, { top: 3.4, frameC: shopC, fascia: pick(r, [shopC, P.charcoal, '#7a2f2a']), sign: pick(r, P.signs), awning: r() < 0.5 ? pick(r, P.awnings) : null, door: 0.6, blade: r() < 0.4 });
    } else storefront(g, -L / 2 + 0.4, x1 - 0.35, { top: 3.4, frameC: shopC, fascia: shopC, sign: pick(r, P.signs), awning: r() < 0.65 ? pick(r, P.awnings) : null, door: 0.5, blade: r() < 0.4 });
    g.box([mid, 4.12, -0.1], [x1 + L / 2, 0.3, 0.22], shopC);
  });
  kitRooftop(b, lot, r, { w, d, y: H, bulk: floors > 3 });
  S.box(0, 0, w + KIT_PROUD, d + KIT_PROUD, H, 'building');
  return { foot: [0, 0, w, d], h: H + 1.1 };
}

function shop(b, lot, r, S) {
  const w = lot.w - 0.4;
  const d = lot.d - 0.3;
  const floors = lot.storeys;
  const style = pick(r, KIT_STYLES);
  const tint = pick(r, BRICK_TINTS);
  const shopC = pick(r, [P.frameDark, '#3d4d44', '#5a3a30', '#2f4558', '#7a2f2a']);
  const { H } = kitBlock(lot, { w, d, floors, style, tint, ground: { '+z': 'shop', '-z': 'blank' }, plain: ['-z', '+x', '-x'] });
  kitCore(b, { w, d, H });
  eachFace(b, { w, d, faces: ['+z'] }, (g, L) => {
    storefront(g, -L / 2 + 0.4, L / 2 - 0.4, { top: 3.5, frameC: shopC, fascia: shopC, sign: pick(r, P.signs), awning: r() < 0.7 ? pick(r, P.awnings) : null, door: r(), blade: r() < 0.35 });
    g.box([0, 4.2, -0.1], [L - 0.2, 0.25, 0.22], shopC);
  });
  kitRooftop(b, lot, r, { w, d, y: H, bulk: false });
  S.box(0, 0, w + KIT_PROUD, d + KIT_PROUD, H, 'building');
  return { foot: [0, 0, w, d], h: H + 1.1 };
}

function house(b, lot, r, S) {
  const lw = lot.w;
  const ld = lot.d;
  const storeys = r() < 0.65 ? 2 : 1;
  const hw = Math.min(lw - 2.4, 6.4 + r() * 2.2);
  const hd = Math.max(5.6, Math.min(ld - 4.6, 6 + r() * 1.8));
  const yardF = 2.3 + r() * 0.9;
  const hz = ld / 2 - yardF - hd / 2;
  const side = r() < 0.5 ? -1 : 1;
  const hx = side * Math.max(0, (lw - hw) / 2 - 0.75);
  const floors = storeys === 2 ? 2 : 1;
  const style = { up: ['bay_window_centered_small_01'], top: 'bay_window_centered_small_01', side: 'bay_window_centered_small_01', door: 'bay_door_centered_small_01' };
  const tint = pick(r, BRICK_TINTS);
  const { H: wallH, bays } = kitBlock(lot, { cx: hx, cz: hz, w: hw, d: hd, floors, style, tint, ground: { '+z': 'door' }, crown: false, plain: ['-z'] });
  kitCore(b, { cx: hx, cz: hz, w: hw, d: hd, H: wallH, roof: false });
  const wallC = '#a8684f';
  const wallMat = 'brick';
  const roofC = pick(r, [P.roofRed, P.roofSlate, P.roofBrown, P.terracotta, '#5f656e']);
  // roof: brick gables under two thin slopes that overhang the walls, gutters, a chimney
  const roofH = 2.2 + Math.min(hw, hd) * 0.26;
  const ridgeX = r() < 0.6;
  b.group({ at: [hx, 0, hz], ry: ridgeX ? 0 : Math.PI / 2 }, (g) => {
    const sw = ridgeX ? hw : hd; // along the ridge
    const sd = ridgeX ? hd : hw; // across it
    g.roof([0, wallH, 0], [sw - 0.02, roofH, sd - 0.02], wallC, { mat: wallMat });
    const a = Math.atan2(roofH, sd / 2);
    const e = 0.55;
    const len = (sd / 2 + e) / Math.cos(a) + 0.08;
    const t = 0.18;
    for (const sz of [-1, 1]) {
      const zc = (sz * (sd / 2 + e)) / 2;
      const yc = wallH + roofH - (sd / 2 + e) * Math.tan(a) * 0.5;
      g.box([0, yc + Math.cos(a) * t * 0.5, zc + sz * Math.sin(a) * t * 0.5], [sw + 0.8, t, len], roofC, { center: true, rot: [sz * a, 0, 0] });
      g.box([0, wallH - e * Math.tan(a) - 0.18, sz * (sd / 2 + e - 0.02)], [sw + 0.8, 0.16, 0.16], P.frameWhite, { mat: 'metal' });
    }
    g.box([0, wallH + roofH - 0.02, 0], [sw + 0.84, 0.14, 0.3], roofC);
  });
  b.box([hx + hw * 0.28, wallH - 0.3, hz - hd * 0.16], [0.8, roofH + 1.3, 0.8], P.brickDark, { mat: 'brick' });
  b.box([hx + hw * 0.28, wallH + roofH + 1.0, hz - hd * 0.16], [0.95, 0.12, 0.95], P.stone, { mat: 'stone' });
  const fb = bays['+z'];
  const dx = -hw / 2 + (Math.floor((fb.n - 1) / 2) + 0.5) * 3 * fb.sx;
  // garden: front fence with a gate, hedge on one side, back fence, paths
  const z1 = ld / 2 - 0.1;
  const fenceC = r() < 0.6 ? P.white : P.wood;
  const g0 = hx + dx - 0.65;
  const g1 = hx + dx + 0.65;
  for (const [a, c] of [[-lw / 2, g0], [g1, lw / 2]]) {
    if (c - a < 0.3) continue;
    b.box([(a + c) / 2, 0, z1], [c - a, 0.12, 0.1], P.stone, { mat: 'stone' });
    const np = Math.max(1, Math.round((c - a) / 0.16));
    // pickets as one slatted box per run (rails + posts)
    b.box([(a + c) / 2, 0.12, z1], [c - a, 0.07, 0.06], fenceC);
    b.box([(a + c) / 2, 0.62, z1], [c - a, 0.07, 0.06], fenceC);
    for (let i = 0; i <= Math.ceil((c - a) / 1.8); i++) b.box([a + Math.min(c - a, i * 1.8), 0, z1], [0.1, 0.95, 0.1], fenceC);
    for (let i = 0; i < np; i += 2) b.box([a + 0.08 + i * 0.16, 0.12, z1 + 0.04], [0.07, 0.72, 0.03], fenceC);
    S.box((a + c) / 2, z1, c - a, 0.2, 0.9, 'fence');
  }
  b.box([lw / 2 - 0.35, 0, 0], [0.6, 1.25, ld - 0.4], P.hedge, { mat: 'conifer' });
  S.box(lw / 2 - 0.35, 0, 0.6, ld - 0.4, 1.25, 'hedge');
  b.box([0, 0, -ld / 2 + 0.06], [lw, 1.6, 0.06], P.wood);
  for (let x = -lw / 2; x <= lw / 2; x += 2.0) b.box([x, 0, -ld / 2 + 0.1], [0.1, 1.7, 0.1], P.woodDark);
  S.box(0, -ld / 2 + 0.06, lw, 0.2, 1.6, 'fence');
  const fz = hz + hd / 2;
  b.box([hx + dx, 0, (z1 + fz) / 2], [1.1, 0.04, z1 - fz], P.paving, { mat: 'stone' });
  const gapX = side > 0 ? hx - hw / 2 + lw / 2 : lw / 2 - (hx + hw / 2) - 0.6;
  if (gapX > 2.6) {
    const cx = side > 0 ? -lw / 2 + gapX / 2 : hx + hw / 2 + gapX / 2;
    b.box([cx, 0, (z1 + hz) / 2], [2.5, 0.04, z1 - hz], P.concrete, { mat: 'concrete' });
  }
  const back = hz - hd / 2 + ld / 2;
  if (back > 2.6 && r() < 0.75) {
    const tx = (r() - 0.5) * (lw - 3);
    const tz = -ld / 2 + back / 2;
    const p = new Vector3(tx, 0, tz).applyMatrix4(lotMatrix(lot));
    placeTree(p.x, p.z, { kind: 'broadleaf', height: 9 + r() * 3 });
    S.circle(tx, tz, 0.3, 3, 'tree');
  }
  if (r() < 0.7) bush(b, (side > 0 ? -1 : 1) * (lw / 2 - 1.2), z1 - 0.9, 0.7, Math.floor(r() * 3));
  if (r() < 0.45) {
    b.box([hx - side * hw * 0.3, 0, fz + 0.45], [1.8, 0.28, 0.6], P.stone, { mat: 'stone' });
    for (let i = 0; i < 3; i++) b.sphere([hx - side * hw * 0.3 + (i - 1) * 0.55, 0.22, fz + 0.45], [0.42, 0.32, 0.42], pick(r, ['#e86a8a', '#f2c14e', '#b48ee0', '#ff8a5c']), { detail: 0 });
  }
  S.box(hx, hz, hw + KIT_PROUD, hd + KIT_PROUD, wallH + roofH, 'building');
  return { foot: [hx, hz, hw, hd], h: wallH + roofH };
}

function hall(b, lot, r, S) {
  const w = lot.w - 0.6;
  const d = Math.min(lot.d - 3.2, 11);
  const storeys = lot.storeys;
  const sh = 5.2; // the world is ~1.5x human scale: a campus storey is twice the 2.6 m player
  const base = 0.9;
  const H = base + storeys * sh;
  const wall = wallFor(r, [['brick', 2], ['stone', 2]]);
  const trim = pick(r, [P.limestone, P.white, P.cream]);
  const hz = lot.d / 2 - 3.0 - d / 2;
  b.box([0, 0, hz], [w + 0.3, base, d + 0.3], P.stone, { mat: 'stone' });
  b.box([0, base, hz], [w, H - base, d], wall.c, { mat: wall.mat });
  for (let f = 1; f < storeys; f++) b.box([0, base + f * sh - 0.1, hz], [w + 0.14, 0.2, d + 0.14], trim, { mat: 'stone' });
  eachFace(b, { cz: hz, w, d }, (g, L, f) => {
    // pilasters between tall windows
    const n = Math.max(2, Math.round(L / 3.4));
    const p = L / n;
    for (let i = 0; i <= n; i++) g.box([-L / 2 + i * p, base, 0.06], [0.5, H - base, 0.14], trim, { mat: 'stone' });
    for (let fl = 0; fl < storeys; fl++) {
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + (i + 0.5) * p;
        if (f === '+z' && fl === 0 && Math.abs(x) < 3) continue;
        windowAt(g, x, base + fl * sh + 0.7, Math.min(1.5, p - 1.1), 2.5, { glow: P.warmLight, frameC: trim, frameMat: 'stone', depth: 0.24 });
      }
    }
  });
  const top = crown(b, { cz: hz, w, d, y: H, c: trim, mat: 'stone', parapet: 0 });
  b.roof([0, top, hz], [w + 0.2, 2.2 + d * 0.08, d + 0.2], P.roofSlate);
  // portico: steps, columns, entablature, pediment
  const pz = hz + d / 2 + 1.3;
  for (let i = 0; i < 3; i++) b.box([0, 0, pz + 0.3 * (2 - i) * 0.5], [6.4 - i * 0.3, 0.3 * (i + 1), 2.6 + (2 - i) * 0.3], P.stone, { mat: 'stone' });
  for (const cx of [-2.25, -0.75, 0.75, 2.25]) {
    b.cyl([cx, 0.9, pz + 0.5], [0.62, 0.3, 0.62], trim, { seg: 12, mat: 'stone' });
    b.cyl([cx, 1.2, pz + 0.5], [0.46, 3.6, 0.46], trim, { seg: 12, mat: 'stone' });
    b.box([cx, 4.8, pz + 0.5], [0.62, 0.22, 0.62], trim, { mat: 'stone' });
  }
  b.box([0, 5.02, pz + 0.2], [6.0, 0.6, 2.6], trim, { mat: 'stone' });
  b.roof([0, 5.62, pz + 0.2], [2.6, 1.3, 6.2], trim, { rot: [0, Math.PI / 2, 0] });
  b.box([0, base, hz + d / 2 - 0.02], [1.8, 3.0, 0.1], '#4a3a30');
  b.box([0, base + 3.0, hz + d / 2], [1.8, 0.7, 0.06], P.warmLight, { mat: 'win' });
  if (lot.clock) {
    const tzc = hz - d * 0.1;
    b.box([0, top, tzc], [3.4, 7.5, 3.4], wall.c, { mat: wall.mat });
    b.box([0, top + 7.5, tzc], [3.8, 0.4, 3.8], trim, { mat: 'stone' });
    for (const [fx, fz, ry] of Object.values(FACES)) {
      b.cyl([fx * 1.72, top + 5.2, tzc + fz * 1.72], [1.6, 0.08, 1.6], P.cream, { seg: 16, mat: 'lit', center: true, rot: [Math.PI / 2, ry, 0] });
      b.box([fx * 1.77, top + 5.2, tzc + fz * 1.77], [0.1, 0.6, 0.1], P.ink, { rot: [0, ry, 0] });
      b.box([fx * 1.77, top + 5.2, tzc + fz * 1.77], [0.45, 0.08, 0.1], P.ink, { rot: [0, ry, 0] });
    }
    b.pyramid([0, top + 7.9, tzc], [3.8, 3.4, 3.8], P.roofSlate);
    b.cyl([0, top + 11.3, tzc], [0.12, 1.4, 0.12], P.gold, { seg: 8, mat: 'metal' });
  }
  S.box(0, hz, w + 0.3, d + 0.3, H, 'building');
  S.box(0, pz, 6.4, 2.6, 5.6, 'building');
  return { foot: [0, hz, w, d], h: top + 2.2 + (lot.clock ? 9 : 0) };
}

function warehouse(b, lot, r, S) {
  const w = lot.w - 0.6;
  const d = lot.d - 1.2;
  const h = 6 + r() * 3;
  const wallC = pick(r, [P.corrugated, '#a7b3a0', '#c9c4b8', '#9aa0a8', '#b9a48a', '#8c9aa2', '#c8c2b4']);
  const z0 = -0.5;
  b.box([0, 0, z0], [w, h, d], wallC, { mat: 'cladding' });
  b.box([0, 0, z0], [w + 0.1, 1.2, d + 0.1], P.concrete, { mat: 'concrete' });
  b.box([0, h - 0.6, z0], [w + 0.14, 0.6, d + 0.14], pick(r, [P.slate, P.charcoal, P.white, P.safety]), { mat: 'metal' });
  if (r() < 0.5) {
    const nT = Math.max(3, Math.round(w / 4.5));
    const tw = w / nT;
    for (let i = 0; i < nT; i++) {
      const x = -w / 2 + (i + 0.5) * tw;
      b.wedge([x, h, z0], [d, 1.8, tw], P.roofGray, { rot: [0, Math.PI / 2, 0], mat: 'cladding' });
      b.box([x - tw / 2 + 0.06, h, z0], [0.1, 1.5, d * 0.92], '#aebdcc', { mat: 'win' });
    }
  } else b.roof([0, h, z0], [w + 0.5, 1.6, d + 0.5], P.roofGray, { mat: 'cladding' });
  // loading dock with roller doors
  const nd = Math.max(1, Math.min(3, Math.floor((w - 5) / 5)));
  const dockW = nd * 4.6;
  const dx0 = -w / 2 + 0.8 + dockW / 2;
  b.box([dx0, 0, z0 + d / 2 + 1.0], [dockW + 0.6, 1.2, 2.0], P.concrete, { mat: 'concrete' });
  for (let i = 0; i < nd; i++) {
    const x = dx0 - dockW / 2 + 2.3 + i * 4.6;
    b.box([x, 1.2, z0 + d / 2 + 0.03], [3.4, 3.6, 0.1], pick(r, ['#7d858d', '#6c7480', '#8a8f94']), { mat: 'cladding' });
    b.box([x, 4.8, z0 + d / 2 + 0.06], [3.7, 0.25, 0.14], P.safety, { mat: 'metal' });
    for (const sx of [-1, 1]) b.box([x + sx * 1.6, 1.2, z0 + d / 2 + 2.0], [0.25, 1.0, 0.25], P.safety, { mat: 'metal' });
  }
  b.box([dx0, 4.9, z0 + d / 2 + 1.0], [dockW + 0.8, 0.16, 2.2], P.frameDark, { mat: 'metal' });
  // office end: concrete, two floors of framed windows, a door
  const ow = 4.4;
  const ox = w / 2 - ow / 2 - 0.1;
  b.box([ox, 0, z0], [ow, h + 0.8, d + 0.2], pick(r, [P.white, '#d6d2c8', P.concrete]), { mat: 'concrete' });
  eachFace(b, { cx: ox, cz: z0, w: ow, d: d + 0.2, faces: ['+z'] }, (g, L) => {
    punched(g, L, { y0: 0, floors: 2, fh: Math.max(3.6, (h + 0.8) / 2), ww: 1.4, wh: 1.8, sill: 1.0, pitch: 2.2, margin: 0.5, glow: P.officeLight, frameC: P.frameDark, frameMat: 'metal', skip: (f, i) => f === 0 && i === 0 });
    g.box([-L / 2 + 1.1, 0, -0.02], [1.3, 3.4, 0.08], '#a9bcc6', { mat: 'win' });
    g.box([-L / 2 + 1.1, 3.5, 0.4], [1.8, 0.1, 0.8], P.frameDark, { mat: 'metal' });
  });
  b.box([-w * 0.12, h - 2.3, z0 + d / 2 + 0.07], [Math.min(6, w * 0.35), 0.9, 0.12], pick(r, P.signs), { mat: 'lit' });
  for (const vx of [-w * 0.3, w * 0.05]) b.cyl([vx, h + 0.6, z0], [0.7, 1.0, 0.7], P.steel, { seg: 12, mat: 'metal' });
  S.box(0, z0, w, d, h, 'building');
  S.box(dx0, z0 + d / 2 + 1.0, dockW + 0.6, 2.0, 1.2, 'wall');
  return { foot: [0, z0, w, d], h: h + 1.6 };
}

function silos(b, lot, r, S) {
  const n = lot.w > 11 ? 4 : 3;
  const rad = clamp((lot.w - 3.2 - 0.15 * (n - 1)) / (2 * n), 1.4, Math.min(2.3, lot.d / 2 - 0.3));
  const h = 10 + r() * 2.5;
  const col = pick(r, ['#e4e0d6', '#d6d2c8', '#c7ccd0']);
  const total = n * 2 * rad + (n - 1) * 0.15;
  const x0 = -lot.w / 2 + 0.4 + rad;
  for (let i = 0; i < n; i++) {
    const x = x0 + i * (2 * rad + 0.15);
    b.cyl([x, 0, 0], [2 * rad + 0.3, 0.6, 2 * rad + 0.3], P.concrete, { seg: 16, mat: 'concrete' });
    b.cyl([x, 0.6, 0], [2 * rad, h - 0.6, 2 * rad], col, { seg: 16, mat: 'concrete' });
    b.dome([x, h, 0], [2 * rad, rad * 0.7, 2 * rad], P.steel, { mat: 'metal' });
    for (const fy of [0.3, 0.65]) b.cyl([x, h * fy, 0], [2 * rad + 0.08, 0.22, 2 * rad + 0.08], P.warmGray, { seg: 16, mat: 'metal' });
    S.circle(x, 0, rad, h, 'building');
  }
  const tx = x0 + total - rad + 1.5;
  b.box([tx, 0, 0], [2.4, h + 3.6, 2.4], pick(r, [P.rust, P.corrugated, '#b9a48a']), { mat: 'cladding' });
  b.box([tx, h + 3.6, 0], [2.8, 0.3, 2.8], P.charcoal, { mat: 'metal' });
  b.sphere([tx, h + 4.0, 0], [0.4, 0.4, 0.4], '#ff3b30', { mat: 'blink' });
  b.box([(x0 + tx) / 2 - 0.4, h + 0.7, 0], [tx - x0 + 1.2, 1.0, 1.0], P.corrugated, { mat: 'cladding' });
  // a caged ladder up the stair tower
  b.box([tx, 0.5, 1.25], [0.6, h + 3, 0.08], P.frameDark, { mat: 'metal' });
  S.box(tx, 0, 2.4, 2.4, h + 3.6, 'building');
  return { foot: [0, 0, lot.w - 0.8, 2 * rad], h: h + 4 };
}

function containerYard(b, lot, r, S) {
  const cols = Math.max(1, Math.floor((lot.w - 0.6) / 6.4));
  const rows = Math.max(1, Math.floor((lot.d - 0.6) / 2.6));
  let hMax = 0;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (r() < 0.15) continue;
      const x = -lot.w / 2 + 0.3 + 3.2 + i * 6.4;
      const z = -lot.d / 2 + 0.3 + 1.3 + j * 2.6;
      const stack = 1 + Math.floor(r() * 3);
      for (let k = 0; k < stack; k++) container(b, x, k * 2.6, z, 0, pick(r, P.containers));
      S.box(x, z, 6.1, 2.45, stack * 2.6, 'building');
      hMax = Math.max(hMax, stack * 2.6);
    }
  }
  return { foot: [0, 0, lot.w - 0.6, lot.d - 0.6], h: hMax };
}

/** A 20 ft shipping container: ribbed shell, darker door end, corner castings. */
function container(b, x, y, z, ry, c) {
  b.group({ at: [x, y, z], ry }, (g) => {
    g.box([0, 0, 0], [6.06, 2.55, 2.44], c, { mat: 'cladding' });
    g.box([3.04, 0.05, 0], [0.04, 2.45, 2.3], c, { mat: 'metal' });
    for (const sz of [-0.5, 0.5]) g.box([3.07, 0.2, sz], [0.04, 2.15, 0.05], P.steel, { mat: 'metal' });
  });
}

function cafe(b, lot, r, S) {
  const w = Math.min(lot.w - 1, 6);
  const d = Math.min(lot.d - 2.4, 3.8);
  const z0 = -lot.d / 2 + d / 2 + 0.3;
  if (r() < 0.55) {
    // glass café pavilion
    b.box([0, 0, z0], [w, 0.3, d], P.stone, { mat: 'stone' });
    eachFace(b, { cz: z0, w: w - 0.3, d: d - 0.3 }, (g, L, f) => {
      g.box([0, 0.3, -0.02], [L - 0.1, 2.6, 0.06], '#ffe2a8', { mat: 'win' });
      const n = Math.max(2, Math.round(L / 1.3));
      for (let i = 0; i <= n; i++) g.box([-L / 2 + (i * L) / n, 0.3, 0.02], [0.08, 2.6, 0.08], P.frameDark, { mat: 'metal' });
      if (f === '+z') steps(g, 0, 1.6);
    });
    b.box([0, 0.3, z0], [w - 0.4, 2.6, d - 0.4], '#8a6a50');
    b.box([0, 2.9, z0], [w + 0.9, 0.22, d + 0.9], P.white);
    b.box([0, 3.12, z0 + d / 2 + 0.3], [Math.min(4, w * 0.7), 0.5, 0.1], pick(r, P.signs), { mat: 'lit' });
  } else {
    // kiosk with an awning
    const wall = pick(r, [P.stuccoSage, P.stuccoRose, P.stuccoBlue, P.cream]);
    b.box([0, 0, z0], [w * 0.8, 2.9, d], wall);
    eachFace(b, { cz: z0, w: w * 0.8, d, faces: ['+z'] }, (g, L) => {
      g.box([0, 1.0, -0.02], [L * 0.7, 1.2, 0.06], '#ffe2a8', { mat: 'win' });
      g.box([0, 0.95, 0.25], [L * 0.75, 0.06, 0.5], P.wood);
      const a = Math.atan2(0.5, 1.2);
      g.box([0, 2.3, 0.6], [L, 0.04, 1.3], pick(r, P.awnings), { center: true, rot: [a, 0, 0] });
    });
    b.box([0, 2.9, z0], [w * 0.8 + 0.3, 0.3, d + 0.3], P.white);
    b.box([0, 3.2, z0 + d / 2], [w * 0.5, 0.55, 0.12], pick(r, P.signs), { mat: 'lit' });
  }
  S.box(0, z0, w, d, 3, 'building');
  const nT = w > 5 ? 3 : 2;
  for (let i = 0; i < nT; i++) {
    const x = (i - (nT - 1) / 2) * 2.2;
    const z = z0 + d / 2 + 1.6;
    table(b, x, z, r);
    S.circle(x, z, 0.45, 1, 'furniture');
  }
  return { foot: [0, z0, w, d], h: 3.3 };
}

function table(b, x, z, r) {
  b.cyl([x, 0, z], [0.75, 0.04, 0.75], P.frameDark, { seg: 12, mat: 'metal' });
  b.cyl([x, 0.04, z], [0.07, 0.7, 0.07], P.frameDark, { seg: 8, mat: 'metal' });
  b.cyl([x, 0.74, z], [0.8, 0.04, 0.8], P.white, { seg: 12 });
  b.cyl([x, 0.78, z], [0.05, 1.5, 0.05], P.frameDark, { seg: 8, mat: 'metal' });
  b.cone([x, 1.95, z], [2.4, 0.5, 2.4], pick(r, P.awnings), { seg: 12 });
  for (const sx of [-0.62, 0.62]) {
    b.box([x + sx, 0, z], [0.42, 0.45, 0.42], P.frameDark, { mat: 'metal' });
    b.box([x + sx * 1.18, 0.45, z], [0.05, 0.45, 0.42], P.frameDark, { mat: 'metal' });
  }
}

const BUILD = { tower, midrise, shop, house, hall, warehouse, silos, containers: containerYard, cafe };
const PAD = { tower: P.paving, shop: P.paving, midrise: P.paving, warehouse: P.concrete, silos: P.concrete, containers: P.concrete, cafe: P.paving, hall: P.paving };
const PAD_MAT = { warehouse: 'concrete', silos: 'concrete', containers: 'concrete' };

// ---------------------------------------------------------------- lot placement

/**
 * Lot size and kind for a district, depending on which street it faces. pass: 'ring' |
 * 'timeline' | 'street' | 'infill' | 'fill' (pockets left over; size: 0 = big … 2 = small).
 */
function specFor(district, pass, r, size = 0) {
  const fill = pass === 'fill';
  const set = fill ? 0 : 0.95;
  switch (district) {
    case 'downtown':
      if (pass === 'ring' || (fill && size === 0)) return { kind: 'tower', w: range(r, 10.5, 14), dMax: fill ? 12 : 15, dMin: 10, set: fill ? 0 : 1.4, gap: range(r, 0.8, 2) };
      if (fill && size === 1) return { kind: 'midrise', w: range(r, 8, 10), dMax: 10, dMin: 7, set, gap: 0.5 };
      return { kind: 'shop', w: range(r, 6.5, 10), dMax: 7.5, dMin: 4.5, set, gap: range(r, 0.3, 1.0) };
    case 'skyline':
      if (pass === 'ring' || pass === 'street' || (fill && size === 0)) return { kind: 'tower', w: range(r, 12, 17), dMax: fill ? 13 : 16, dMin: 10.5, set: fill ? 0 : 1.6, gap: range(r, 1.5, 3.5) };
      if (fill && size === 1) return { kind: 'midrise', w: range(r, 8, 10), dMax: 10, dMin: 7, set, gap: 0.5 };
      return { kind: 'shop', w: range(r, 6.5, 10), dMax: 7.5, dMin: 4.5, set, gap: range(r, 0.3, 1.0) };
    case 'midrise':
      if (fill && size === 2) return { kind: 'shop', w: range(r, 6, 8), dMax: 7, dMin: 5, set, gap: 0.5 };
      return { kind: 'midrise', w: range(r, size ? 7 : 8.5, size ? 9 : 12), dMax: pass === 'ring' ? 12 : 10, dMin: size ? 6.5 : 7, set, gap: range(r, 0.1, 0.8) };
    case 'residential':
      if (pass === 'street' && r() < 0.35) return { kind: 'shop', w: range(r, 7, 9), dMax: 8, dMin: 5, set, gap: range(r, 0.3, 0.9) };
      if (size) return { kind: 'house', w: range(r, 7.4, 8.6), dMax: 9, dMin: 7.8, set, gap: 0 };
      return { kind: 'house', w: range(r, 8.6, 10.5), dMax: 12, dMin: 8.4, set, gap: range(r, 0, 0.3) };
    case 'campus':
      if (size) return { kind: 'hall', w: range(r, 10, 12.5), dMax: 11, dMin: 9.5, set, gap: 2 };
      return { kind: 'hall', w: range(r, 13, 17), dMax: 12.5, dMin: 9.5, set: fill ? 0 : 1.2, gap: range(r, 2, 4) };
    case 'industrial': {
      const roll = r();
      if (size === 2) return { kind: 'containers', w: range(r, 7, 13.5), dMax: 6, dMin: 3, set, gap: 1 };
      if (roll < 0.18) return { kind: 'silos', w: range(r, 10, 12.5), dMax: 5.2, dMin: 3.6, set: fill ? 0 : 1.5, gap: 2 };
      if (roll < 0.32) return { kind: 'containers', w: range(r, 13, 20), dMax: 8.5, dMin: 3, set: fill ? 0 : 1.2, gap: 1.2 };
      return { kind: 'warehouse', w: range(r, size ? 9 : 12, size ? 12 : 18), dMax: pass === 'ring' ? 12 : 10, dMin: 6.5, set: fill ? 0 : 1.5, gap: range(r, 1, 2) };
    }
    case 'park':
      if (pass !== 'infill') return null;
      return { kind: 'cafe', w: range(r, 6.5, 8.5), dMax: 7, dMin: 6, set, gap: range(r, 14, 30), sparse: 0.5 };
    default:
      return null;
  }
}

/** Clear ground (m) every lot keeps between itself and the next one, by kind. */
const AIR = { tower: 9.5, midrise: 5.5, shop: 5, house: 4, hall: 7.5, warehouse: 6.5, silos: 5, containers: 5, cafe: 5 };
/** Lots in the pockets behind the street rows stand further off still, so blocks keep an open middle. */
const FILL_AIR = 6;

const LOT_BLOCK = OCC.STREET_CLEAR | OCC.NEAR_WATER | OCC.LANDMARK_CLEAR | OCC.BUILDING | OCC.YARD | OCC.PATH | OCC.FURN | OCC.EDGE;

/** Is a lot of w × d free to build on, with `air` metres of open ground to every other lot? */
function roomFor(x, z, w, d, ry, air) {
  return !occ.test(x, z, w, d, ry, LOT_BLOCK) && !occ.test(x, z, w + 2 * air, d + 2 * air, ry, OCC.YARD | OCC.BUILDING);
}

/**
 * Walk along one side of a street, fitting lots that face it. k: +1 right / −1 left of travel.
 * allow: districts this pass may build in.
 */
function march(lots, st, k, s0, s1, pass, allow, r) {
  const half = st.width / 2;
  let s = s0;
  while (s < s1 - 4) {
    const probe = along(st.path, s + 3, k * (half + SIDEWALK + 6));
    const district = districtAt(probe.x, probe.z);
    if (!allow.includes(district)) {
      s += 2;
      continue;
    }
    let spec = specFor(district, pass, r);
    if (!spec) {
      s += 2;
      continue;
    }
    if (spec.sparse && r() < spec.sparse) {
      s += spec.gap * 0.5;
      continue;
    }
    spec.gap += AIR[spec.kind];
    const sc = s + spec.w / 2;
    if (sc > s1) break;
    const a = along(st.path, sc, 0);
    const nx = -a.tz * k;
    const nz = a.tx * k;
    const front = half + bumpOver(st, k, s, s + spec.w) + SIDEWALK + spec.set;
    const ry = Math.atan2(-nx, -nz);
    let placed = null;
    for (let d = spec.dMax; d >= spec.dMin - 1e-6; d -= 0.75) {
      const cx = a.x + nx * (front + d / 2);
      const cz = a.z + nz * (front + d / 2);
      if (roomFor(cx, cz, spec.w, d, ry, AIR[spec.kind])) {
        placed = { x: cx, z: cz, w: spec.w, d, ry };
        break;
      }
    }
    if (!placed && pass !== 'infill') {
      // try a narrower lot of the same district before moving on
      const small = specFor(district, pass, r, 1);
      small.gap += AIR[small.kind];
      const a2 = along(st.path, s + small.w / 2, 0);
      const mx = -a2.tz * k;
      const mz = a2.tx * k;
      const ry2 = Math.atan2(-mx, -mz);
      const f2 = half + bumpOver(st, k, s, s + small.w) + SIDEWALK + small.set;
      for (let d = small.dMax; d >= small.dMin - 1e-6; d -= 0.75) {
        const cx = a2.x + mx * (f2 + d / 2);
        const cz = a2.z + mz * (f2 + d / 2);
        if (roomFor(cx, cz, small.w, d, ry2, AIR[small.kind])) {
          placed = { x: cx, z: cz, w: small.w, d, ry: ry2 };
          spec = small;
          break;
        }
      }
    }
    if (placed) {
      addLot(lots, { ...placed, kind: spec.kind, district, set: spec.set, street: st.id, s: s + spec.w / 2 });
      s += spec.w + spec.gap;
    } else s += 1.0;
  }
}

/** The furthest a lay-by pushes the kerb back on side k of st between arcs s0 and s1. */
function bumpOver(st, k, s0, s1) {
  let m = 0;
  for (let s = s0 - 1; s <= s1 + 1; s += 1) m = Math.max(m, kerbBump(st, k, s));
  return m;
}

function addLot(lots, lot) {
  lot.id = `lot-${lots.length}`;
  occ.mark(lot.x, lot.z, lot.w, lot.d, lot.ry, OCC.YARD);
  // the setback in front of the lot stays clear too
  if (lot.set > 0.1) {
    const fx = Math.sin(lot.ry) * (lot.d / 2 + lot.set / 2);
    const fz = Math.cos(lot.ry) * (lot.d / 2 + lot.set / 2);
    occ.mark(lot.x + fx, lot.z + fz, lot.w, lot.set, lot.ry, OCC.YARD);
  }
  lots.push(lot);
}

/**
 * Pockets left between the street-facing rows: scan the free cells and fit the biggest lot that
 * will go, facing the nearest street (or turned a quarter, if that fits better).
 */
function fillPockets(lots, r) {
  const allow = ['downtown', 'skyline', 'midrise', 'residential', 'campus', 'industrial'];
  for (let z = -HD + 3; z < HD - 3; z += 1.5) {
    for (let x = -HW + 3; x < HW - 3; x += 1.5) {
      if (occ.at(x, z) & LOT_BLOCK) continue;
      const district = districtAt(x, z);
      if (!allow.includes(district)) continue;
      const ns = nearestStreet(x, z);
      const t = ns.street.path.tangentAt(ns.s);
      const p = ns.street.path.pointAt(ns.s);
      let nx = -t.z;
      let nz = t.x;
      if ((x - p.x) * nx + (z - p.z) * nz < 0) {
        nx = -nx;
        nz = -nz;
      }
      const ry0 = Math.atan2(-nx, -nz);
      let done = false;
      for (let size = 0; size < 3 && !done; size++) {
        const spec = specFor(district, 'fill', r, size);
        for (const turn of [0, Math.PI / 2]) {
          if (done) break;
          const ry = ry0 + turn;
          const c = Math.cos(ry);
          const s = Math.sin(ry);
          for (let d = spec.dMax; d >= spec.dMin - 1e-6 && !done; d -= 1) {
            const [w, dd] = turn ? [d, spec.w] : [spec.w, d];
            // the scanned cell is one corner of the lot: try all four
            for (const [qx, qz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
              const lx = (qx * w) / 2;
              const lz = (qz * dd) / 2;
              const cx = x + lx * c + lz * s;
              const cz = z - lx * s + lz * c;
              if (!roomFor(cx, cz, w, dd, ry0, AIR[spec.kind] + FILL_AIR)) continue;
              // lots keep facing the street; a quarter turn just swaps width and depth
              addLot(lots, { x: cx, z: cz, w, d: dd, ry: ry0, kind: spec.kind, district, set: 0, street: null, s: 0, fill: true });
              done = true;
              break;
            }
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------- park, harbour, corners

function addFixed(prims, id, x, z, ry, build) {
  prims.add({ id, x, z, ry, build });
}

function park(prims, r) {
  const W = (x, z, ry = 0) => ({ x, z, ry });
  // fountain
  const F = PARK_PLAZAS.find((p) => p.id === 'fountain');
  addFixed(prims, 'park-fountain', F.x, F.z, 0, (b) => {
    // a two-tier stone fountain: moulded basin, water, a pedestal bowl and a jet
    b.cyl([0, 0, 0], [5.6, 0.14, 5.6], P.stone, { seg: 16, mat: 'stone' });
    b._add('ring:88', [0, 0.14, 0], [5.0, 0.5, 5.0], P.limestone, { mat: 'stone' }); // basin wall
    b._add('ring:88', [0, 0.64, 0], [5.25, 0.1, 5.25], P.stone, { mat: 'stone' }); // coping
    b.cyl([0, 0.14, 0], [4.6, 0.04, 4.6], '#3f5a63', { seg: 16, mat: 'stone' }); // basin floor
    b.cyl([0, 0.46, 0], [4.56, 0.04, 4.56], '#5f8fa6', { seg: 16, mat: 'shiny' }); // water
    b.cyl([0, 0.14, 0], [0.9, 1.5, 0.9], P.limestone, { seg: 12, mat: 'stone' });
    b.cone([0, 1.25, 0], [2.3, 0.5, 2.3], P.limestone, { seg: 16, mat: 'stone', center: true, rot: [Math.PI, 0, 0] });
    b._add('ring:88', [0, 1.5, 0], [2.3, 0.16, 2.3], P.stone, { mat: 'stone' }); // bowl lip
    b.cyl([0, 1.5, 0], [2.0, 0.12, 2.0], '#6f9fb6', { seg: 16, mat: 'shiny' }); // bowl water
    b.cyl([0, 1.66, 0], [0.34, 0.7, 0.34], P.limestone, { seg: 12, mat: 'stone' });
    b.sphere([0, 2.3, 0], [0.5, 0.36, 0.5], P.limestone, { mat: 'stone' });
    b.cyl([0, 2.6, 0], [0.09, 0.9, 0.09], '#d9eef7', { seg: 8, mat: 'shiny' });
    b.cone([0, 1.62, 0], [1.2, 0.9, 1.2], '#cfe6f0', { seg: 12, mat: 'shiny' });
  });
  colliders.addCircle(F.x, F.z, 2.4, { h: 0.6, kind: 'fountain' });
  occ.markCircle(F.x, F.z, 2.6, OCC.FURN);

  // bandstand
  const B = PARK_PLAZAS.find((p) => p.id === 'pavilion');
  addFixed(prims, 'park-bandstand', B.x, B.z, 0, (b) => {
    b.cyl([0, 0, 0], [8.4, 0.6, 8.4], P.stone, { seg: 8 });
    b.box([0, 0, 4.4], [2.4, 0.3, 1.0], P.stone);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      b.cyl([Math.cos(a) * 3.6, 0.6, Math.sin(a) * 3.6], [0.26, 3.2, 0.26], P.white, { seg: 8 });
    }
    b.cyl([0, 3.8, 0], [9.0, 0.28, 9.0], P.white, { seg: 8 });
    b.cone([0, 4.08, 0], [9.4, 2.6, 9.4], P.copper, { seg: 8 });
    b.sphere([0, 6.6, 0], [0.5, 0.5, 0.5], P.gold);
    b.sphere([0, 3.3, 0], [0.6, 0.6, 0.6], P.warmLight, { mat: 'win' });
  });
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    colliders.addCircle(B.x + Math.cos(a) * 3.6, B.z + Math.sin(a) * 3.6, 0.2, { h: 4, kind: 'post' });
  }
  occ.markCircle(B.x, B.z, 4.6, OCC.FURN);

  // café terrace
  const C = PARK_PLAZAS.find((p) => p.id === 'cafe');
  addFixed(prims, 'park-cafe', C.x, C.z, Math.PI * 0.08, (b) => {
    b.box([0, 0, -1.6], [3.4, 2.7, 2.4], P.cream);
    b.box([0, 2.7, -1.4], [4.2, 0.22, 3.2], P.slate);
    eachFace(b, { cz: -1.6, w: 3.4, d: 2.4, faces: ['+z'] }, (g, L) => {
      g.box([0, 0.9, -0.02], [L * 0.7, 1.2, 0.06], '#ffe2a8', { mat: 'win' });
      g.box([0, 0.85, 0.2], [L * 0.75, 0.06, 0.4], P.wood);
    });
    b.wedge([0, 2.1, -0.05], [3.0, 0.5, 0.9], P.awnings[0]);
    b.box([0, 2.95, -0.25], [2.4, 0.5, 0.1], P.signs[1], { mat: 'lit' });
    for (const [x, z] of [[-2.2, 1.6], [0.4, 2.2], [2.6, 1.2]]) table(b, x, z, r);
  });
  occ.markCircle(C.x, C.z, 4.4, OCC.FURN);

  // playground
  const G = PARK_PLAZAS.find((p) => p.id === 'playground');
  addFixed(prims, 'park-playground', G.x, G.z, 0.2, (b) => {
    b.cyl([0, 0, 0], [10.6, 0.06, 10.6], P.sand, { seg: 16 });
    // swings
    for (const sx of [-1.6, 1.6]) {
      b.box([sx, 1.25, 1.6], [0.14, 2.7, 0.14], P.red, { center: true, rot: [0.32, 0, 0] });
      b.box([sx, 1.25, 3.0], [0.14, 2.7, 0.14], P.red, { center: true, rot: [-0.32, 0, 0] });
    }
    b.box([0, 2.5, 2.3], [3.5, 0.16, 0.16], P.red);
    for (const sx of [-0.7, 0.7]) {
      b.box([sx, 0.6, 2.3], [0.03, 1.9, 0.03], P.charcoal);
      b.box([sx, 0.55, 2.3], [0.55, 0.08, 0.3], P.wood);
    }
    // slide tower
    b.box([-2.4, 0, -2.0], [1.5, 2.0, 1.5], P.safety);
    b.pyramid([-2.4, 2.0, -2.0], [1.8, 1.0, 1.8], P.red);
    b.wedge([-2.4, 0, -0.1], [0.9, 1.95, 2.4], '#4aa3d8');
    // seesaw + roundabout
    b.box([2.6, 0, -2.2], [0.3, 0.45, 0.3], P.charcoal);
    b.box([2.6, 0.45, -2.2], [3.2, 0.1, 0.35], P.awnings[2], { center: true, rot: [0, 0, 0.14] });
    b.cyl([2.4, 0, 0.6], [2.0, 0.25, 2.0], P.awnings[5], { seg: 12 });
    b.cyl([2.4, 0.25, 0.6], [0.12, 0.9, 0.12], P.charcoal, { seg: 8 });
  });
  occ.markCircle(G.x, G.z, 6.2, OCC.FURN);

  // pier on the pond's west bank, with a rowboat
  const px = POND.x - POND.r - 2.2;
  const pz = POND.z - 4.0;
  addFixed(prims, 'park-pier', px, pz, 0, (b) => {
    b.box([3.2, 0.02, 0], [7.4, 0.2, 1.8], P.wood);
    for (const x of [0.5, 2.6, 4.7, 6.6]) for (const z of [-0.75, 0.75]) b.cyl([x, -0.7, z], [0.18, 1.0, 0.18], P.woodDark, { seg: 8 });
    b.group({ at: [5.4, WATER_Y, 1.9], ry: 0.25 }, (g) => {
      g.box([0, -0.12, 0], [1.1, 0.42, 2.6], '#d8584a');
      g.wedge([0, -0.12, 1.65], [1.1, 0.42, 0.7], '#d8584a', { rot: [0, Math.PI, 0] });
      g.box([0, 0.12, 0], [0.9, 0.08, 0.3], P.wood);
    });
  });

  // footbridges where the pond loop crosses the creeks
  PARK_BRIDGES.forEach((br, i) => {
    const mx = (br.x0 + br.x1) / 2;
    const mz = (br.z0 + br.z1) / 2;
    const len = Math.hypot(br.x1 - br.x0, br.z1 - br.z0);
    const ry = Math.atan2(br.x1 - br.x0, br.z1 - br.z0);
    addFixed(prims, `park-footbridge-${i}`, mx, mz, ry, (b) => {
      b.box([0, -0.25, 0], [br.w, 0.47, len], P.wood);
      for (const sx of [-1, 1]) {
        b.box([sx * (br.w / 2 + 0.05), 0.22, 0], [0.12, 0.85, len], P.woodDark);
        b.box([sx * (br.w / 2 + 0.05), 1.0, 0], [0.18, 0.1, len + 0.2], P.wood);
        for (const ez of [-1, 1]) b.box([sx * (br.w / 2 + 0.05), 0, ez * (len / 2)], [0.25, 1.15, 0.25], P.woodDark);
      }
      b.arch([0, -1.05, 0], [0.5, len * 0.7, len * 0.95], P.stone, { center: true, rot: [0, Math.PI / 2, 0] });
    });
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    for (const sx of [-1, 1]) {
      const lx = sx * (br.w / 2 + 0.05);
      colliders.addBox(mx + lx * c, mz - lx * s, 0.2, len, ry, { h: 1.1, kind: 'wall' });
    }
  });

  // benches and lamps along the paths
  const benches = [];
  const lamps = [];
  for (const p of PARK_PATHS) {
    if (p.w < 1.9) continue;
    const pts = p.pts;
    const step = p.closed ? 16 : 22;
    let acc = 0;
    let side = 1;
    for (let i = 1; i < pts.length - 1; i++) {
      acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (acc < step) continue;
      acc = 0;
      const [x, z] = pts[i];
      const tx = pts[i + 1][0] - pts[i - 1][0];
      const tz = pts[i + 1][1] - pts[i - 1][1];
      const tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl;
      const nz = tx / tl;
      const off = p.w / 2 + 0.75;
      const bx = x + nx * off * side;
      const bz = z + nz * off * side;
      if (!occ.testCircle(bx, bz, 1.0, OCC.FURN | OCC.LANDMARK | OCC.WATER | OCC.STREET | OCC.BUILDING)) {
        occ.markCircle(bx, bz, 1.0, OCC.FURN);
        benches.push([bx, bz, Math.atan2(-nx * side, -nz * side)]);
      }
      const lx = x - nx * (p.w / 2 + 0.5) * side;
      const lz = z - nz * (p.w / 2 + 0.5) * side;
      if (!occ.testCircle(lx, lz, 0.5, OCC.FURN | OCC.LANDMARK | OCC.WATER | OCC.STREET | OCC.BUILDING)) {
        occ.markCircle(lx, lz, 0.6, OCC.FURN);
        lamps.push([lx, lz]);
      }
      side = -side;
    }
  }
  // flower beds round the fountain and bandstand
  const beds = [];
  for (const pl of [F, B]) {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3;
      const x = pl.x + Math.cos(a) * (pl.r + 1.2);
      const z = pl.z + Math.sin(a) * (pl.r + 1.2);
      if (occ.testCircle(x, z, 0.9, OCC.FURN | OCC.PATH | OCC.LANDMARK | OCC.WATER | OCC.STREET)) continue;
      occ.markCircle(x, z, 1.0, OCC.FURN);
      beds.push([x, z, -a]);
    }
  }
  // a statue where the north path leaves the loop, picnic tables on the east lawn
  const statue = [-6.5 * SPREAD, -12.5 * SPREAD];
  const picnic = [[30, 14], [27, 19], [40, -14]].map(([x, z]) => [x * SPREAD, z * SPREAD]).filter(([x, z]) => !occ.testCircle(x, z, 1.4, OCC.FURN | OCC.PATH | OCC.LANDMARK | OCC.WATER | OCC.STREET));
  for (const [x, z] of picnic) occ.markCircle(x, z, 1.5, OCC.FURN);
  const statueOk = !occ.testCircle(statue[0], statue[1], 1.2, OCC.FURN | OCC.PATH | OCC.LANDMARK | OCC.WATER);
  if (statueOk) occ.markCircle(statue[0], statue[1], 1.3, OCC.FURN);

  addFixed(prims, 'park-furniture', 0, 0, 0, (b) => {
    for (const [x, z, ry] of benches) placeModel('bench', x, 0, z, ry, WORLD * 0.85);
    for (const [x, z] of lamps) placeModel('lamp', x, 0, z, (x * 7 + z) % (Math.PI * 2), WORLD);
    for (const [x, z, ry] of beds) {
      b.group({ at: [x, 0, z], ry }, (g) => {
        g.box([0, 0, 0], [2.5, 0.34, 1.1], P.stone, { mat: 'stone' });
        g.box([0, 0.34, 0], [2.3, 0.04, 0.9], '#4d3b2c');
        for (let i = 0; i < 5; i++) {
          const fc = ['#d9587e', '#f0c445', '#9b7bd4', '#f07a4f', '#f4f0f2'][(i + Math.round(x)) % 5];
          g.sphere([(i - 2) * 0.44, 0.34, (i % 2) * 0.24 - 0.12], [0.5, 0.34, 0.5], '#5d8f47', { mat: 'leaf' });
          g.sphere([(i - 2) * 0.44, 0.5, (i % 2) * 0.24 - 0.12], [0.38, 0.22, 0.38], fc, { mat: 'leaf' });
        }
      });
    }
    if (statueOk) {
      b.box([statue[0], 0, statue[1]], [1.6, 0.4, 1.6], P.stone);
      b.box([statue[0], 0.4, statue[1]], [1.1, 1.6, 1.1], P.limestone);
      b.capsule([statue[0], 2.0, statue[1]], [0.55, 1.5, 0.45], P.copper);
      b.sphere([statue[0], 3.55, statue[1]], [0.42, 0.45, 0.42], P.copper);
    }
    for (const [x, z] of picnic) {
      b.group({ at: [x, 0, z], ry: 0.4 }, (g) => {
        g.box([0, 0.72, 0], [2.0, 0.08, 0.8], P.wood);
        for (const sz of [-0.7, 0.7]) g.box([0, 0.42, sz], [2.0, 0.07, 0.3], P.wood);
        for (const sx of [-0.8, 0.8]) g.box([sx, 0, 0], [0.1, 0.72, 1.6], P.woodDark);
      });
    }
  });
  for (const [x, z, ry] of benches) colliders.addBox(x, z, ...BENCH, ry, { h: 0.6, kind: 'bench' });
  for (const [x, z] of lamps) colliders.addCircle(x, z, 0.2, { h: 4, kind: 'lamp' });
  if (statueOk) colliders.addCircle(statue[0], statue[1], 0.9, { h: 3.5, kind: 'statue' });
  for (const [x, z] of picnic) colliders.addBox(x, z, 2.0, 1.6, 0.4, { h: 0.8, kind: 'furniture' });
  void W;
}

/** East-edge harbour: a quay outside the ring with gantry cranes, containers and bollards. */
function harbour(prims, r) {
  const QX = HW - 4.6;
  const Z0 = -46 * SPREAD;
  const Z1 = 46 * SPREAD;
  const cranes = [-22 * SPREAD, 17 * SPREAD];
  addFixed(prims, 'harbour-quay', QX, 0, 0, (b) => {
    b.box([0, 0, 0], [5.3, 0.1, Z1 - Z0], P.concrete);
    b.box([2.35, 0.1, 0], [0.22, 0.03, Z1 - Z0], P.safety);
    for (let z = Z0 + 2; z < Z1; z += 6.5) b.cyl([2.15, 0.1, z], [0.38, 0.5, 0.38], P.charcoal, { seg: 8 });
    // containers in a single row between the cranes, leaving a walkway along the ring side
    let z = Z0 + 1.5;
    while (z < Z1 - 6.5) {
      if (cranes.some((c) => Math.abs(z + 3 - c) < 5.5) || r() < 0.18) {
        z += 4;
        continue;
      }
      const stack = 1 + Math.floor(r() * 3);
      for (let k = 0; k < stack; k++) b.box([0.4, 0.1 + k * 2.6, z + 3.03], [2.44, 2.55, 6.06], pick(r, P.containers));
      z += 6.4;
    }
  });
  occ.mark(QX, 0, 5.4, Z1 - Z0, 0, OCC.FURN);
  cranes.forEach((cz, i) => {
    addFixed(prims, `harbour-crane-${i}`, QX, cz, 0, (b) => {
      const col = i ? P.safety : P.rust;
      for (const lx of [-2.0, 2.0]) {
        for (const lz of [-2.6, 2.6]) b.box([lx, 0.1, lz], [0.55, 14, 0.55], col);
        b.box([lx, 0.1, 0], [0.6, 0.7, 6.4], P.charcoal);
        b.box([lx, 13.4, 0], [0.5, 0.6, 5.8], col);
      }
      for (const lz of [-2.6, 2.6]) b.box([0, 13.5, lz], [4.6, 0.7, 0.5], col);
      // boom out over the edge and back-reach with the machinery house
      b.box([4.5, 14.3, 0], [27, 1.1, 2.0], col);
      b.box([-6.2, 15.4, 0], [4.6, 2.6, 4.2], P.white);
      b.box([-6.2, 14.3, 0], [3.0, 1.1, 3.0], P.charcoal);
      // A-frame and stays
      for (const lz of [-0.8, 0.8]) {
        b.box([0, 17.4, lz], [0.4, 6.4, 0.4], col, { center: true });
        const len = Math.hypot(18, 5.6);
        b.box([9, 17.9, lz], [len, 0.14, 0.14], P.charcoal, { center: true, rot: [0, 0, -Math.atan2(5.6, 18)] });
        b.box([-3.5, 17.7, lz], [Math.hypot(7, 5.4), 0.14, 0.14], P.charcoal, { center: true, rot: [0, 0, Math.atan2(5.4, 7)] });
      }
      // trolley, cab and spreader
      b.box([9.5, 12.7, 0], [2.4, 1.6, 2.4], P.white);
      b.box([9.5, 12.9, 1.22], [2.0, 0.9, 0.06], P.officeLight, { mat: 'win' });
      for (const lx of [8.9, 10.1]) b.box([lx, 7.2, 0], [0.05, 5.5, 0.05], P.charcoal);
      b.box([9.5, 6.7, 0], [2.6, 0.5, 6.1], P.charcoal);
      b.sphere([18, 14.9, 0], [0.5, 0.5, 0.5], '#ff3b30', { mat: 'blink' });
      b.sphere([0, 20.7, 0], [0.5, 0.5, 0.5], '#ff3b30', { mat: 'blink' });
    });
    for (const lx of [-2.0, 2.0]) for (const lz of [-2.6, 2.6]) colliders.addCircle(QX + lx, cz + lz, 0.45, { h: 14, kind: 'post' });
  });
}

/** Landmarks in the island's four corners, outside the ring. */
function corners(prims, r) {
  // NE: a pair of fuel tanks
  for (const [i, [x, z, rad]] of [[HW - 8, -HD + 7, 3.4], [HW - 4.8, -HD + 14.5, 2.6]].entries()) {
    addFixed(prims, `corner-tank-${i}`, x, z, 0, (b) => {
      b.cyl([0, 0, 0], [2 * rad, 4.6, 2 * rad], P.white, { seg: 16 });
      b.dome([0, 4.6, 0], [2 * rad, rad * 0.45, 2 * rad], '#e4e0d6');
      b.cyl([0, 2.0, 0], [2 * rad + 0.08, 0.3, 2 * rad + 0.08], P.red, { seg: 16 });
      b.box([rad * 0.72, 0, rad * 0.72], [0.5, 4.9, 0.5], P.charcoal, { rot: [0, Math.PI / 4, 0] });
    });
    colliders.addCircle(x, z, rad, { h: 5, kind: 'building' });
    occ.markCircle(x, z, rad + 0.5, OCC.BUILDING);
  }
  // SE: a lighthouse on the corner of the island
  {
    const [x, z] = [HW - 8, HD - 7];
    addFixed(prims, 'corner-lighthouse', x, z, 0, (b) => {
      b.cyl([0, 0, 0], [5.0, 0.5, 5.0], P.stone, { seg: 12 });
      b.box([-1.8, 0.5, 1.4], [2.6, 2.4, 2.2], P.white);
      b.roof([-1.8, 2.9, 1.4], [2.9, 1.0, 2.5], P.roofRed);
      for (let k = 0; k < 4; k++) b.frustum([0, 0.5 + k * 3.0, 0], [3.4 - k * 0.55, 3.0, 3.4 - k * 0.55], k % 2 ? P.red : P.white, { seg: 8 });
      b.cyl([0, 12.5, 0], [2.6, 0.3, 2.6], P.charcoal, { seg: 12 });
      b.cyl([0, 12.8, 0], [1.5, 1.5, 1.5], P.warmLight, { seg: 8, mat: 'win' });
      b.cone([0, 14.3, 0], [2.0, 1.2, 2.0], P.red, { seg: 8 });
      b.sphere([0, 15.5, 0], [0.4, 0.4, 0.4], '#ffffff', { mat: 'blink' });
    });
    colliders.addCircle(x, z, 2.2, { h: 15, kind: 'building' });
    occ.markCircle(x, z, 2.8, OCC.BUILDING);
  }
  // NW: a water tower
  {
    const [x, z] = [-HW + 8, -HD + 6.5];
    addFixed(prims, 'corner-watertower', x, z, 0, (b) => {
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        b.box([Math.cos(a) * 1.6, 0, Math.sin(a) * 1.6], [0.35, 11, 0.35], P.steel);
      }
      b.cyl([0, 4.5, 0], [3.4, 0.25, 3.4], P.steel, { seg: 8 });
      b.cyl([0, 11, 0], [5.0, 4.2, 5.0], '#c7ccd0', { seg: 16 });
      b.cone([0, 15.2, 0], [5.4, 1.8, 5.4], P.slate, { seg: 16 });
      b.sphere([0, 17.0, 0], [0.35, 0.35, 0.35], '#ff3b30', { mat: 'blink' });
    });
    occ.markCircle(x, z, 3, OCC.BUILDING);
  }
  // SW: the campus observatory
  {
    const [x, z] = [-HW + 8, HD - 7];
    addFixed(prims, 'corner-observatory', x, z, 0.7, (b) => {
      b.cyl([0, 0, 0], [6.2, 0.5, 6.2], P.stone, { seg: 16 });
      b.cyl([0, 0.5, 0], [5.4, 3.4, 5.4], P.white, { seg: 16 });
      b.dome([0, 3.9, 0], [5.6, 2.9, 5.6], P.steel);
      b.box([0, 4.0, 1.4], [0.9, 2.6, 2.4], P.charcoal, { rot: [-0.5, 0, 0] });
      b.box([0, 0.5, 2.72], [1.2, 2.2, 0.1], '#4a3a30');
    });
    colliders.addCircle(x, z, 2.8, { h: 6, kind: 'building' });
    occ.markCircle(x, z, 3.4, OCC.BUILDING);
  }
  void r;
}

// ---------------------------------------------------------------- parking

/** Kerbside spots: every slot of every parking lay-by (terrain.js), cars heading with the traffic. */
function parkingSpots() {
  return bayParking();
}

// ---------------------------------------------------------------- build

/** Street furniture on a lot's paved setback: planters and bollards in front of towers and halls. */
function forecourt(b, lot, S) {
  const z = lot.d / 2 + lot.set / 2;
  if (lot.kind === 'tower' && lot.set > 1.2) {
    const r = rng(Math.floor(Math.abs(lot.x * 31 + lot.z * 17)) + 3);
    for (const sx of [-1, 1]) {
      const x = sx * (lot.w / 2 - 1.2);
      planter(b, x, z - 0.1, 1.6, 0.9, r);
      S.box(x, z - 0.1, 1.6, 0.9, 1.1, 'wall');
    }
  }
  if (lot.kind === 'hall' && lot.set > 1) {
    for (const sx of [-3.8, 3.8]) {
      bollard(b, sx, z);
      S.circle(sx, z, 0.12, 0.9, 'bollard');
    }
  }
}

export function buildCity(prims) {
  ensureCityMaterials();
  const r = rng(2026);
  for (const def of streetFurnitureDefs()) prims.add(def);

  harbour(prims, rng(11));
  corners(prims, rng(12));
  park(prims, rng(13));

  // lots: towers along the ring first (the skyline), then everything facing the timeline road,
  // then the rest of the ring, the connectors, little cafés on the park side, and pockets
  const lots = [];
  const [ring, ring2] = STREETS.filter((s) => s.kind === 'ring');
  const tl = STREETS.find((s) => s.kind === 'timeline');
  const L = ring.path.length;
  const ALLD = ['skyline', 'downtown', 'midrise', 'residential', 'campus', 'industrial'];
  march(lots, ring, -1, 0, L, 'ring', ['downtown', 'midrise', 'industrial'], r);
  march(lots, tl, 1, 0, tl.path.length, 'timeline', ALLD, r);
  march(lots, ring, -1, 0, L, 'ring', ['residential', 'campus', 'midrise', 'industrial', 'downtown'], r);
  // the outer band: both sides of the inner ring's outside, the outer ring's inside
  march(lots, ring, 1, 0, L, 'ring', ['skyline', 'midrise', 'industrial', 'residential', 'campus'], r);
  march(lots, ring2, -1, 0, ring2.path.length, 'ring', ['skyline', 'midrise', 'industrial', 'residential', 'campus'], r);
  for (const st of STREETS) {
    if (st.kind !== 'street') continue;
    for (const k of [1, -1]) march(lots, st, k, 0, st.path.length, 'street', ALLD, r);
  }
  march(lots, tl, -1, 0, tl.path.length, 'infill', ['park'], r);
  fillPockets(lots, r);

  // heights and the odd special
  const towers = [];
  for (const lot of lots) {
    const lr = rng(1 + Math.floor((lot.x + 200) * 131 + (lot.z + 200) * 977));
    lot.r = lr;
    const px = lot.x / SPREAD; // on the original plan
    const pz = lot.z / SPREAD;
    if (lot.kind === 'tower') {
      const f = clamp(1 - Math.abs(px - CORE_X) / 42, 0, 1);
      const back = clamp((-pz - 38) / 14, 0, 1); // the ring row stands tallest
      lot.h = clamp(19 + 26 * Math.pow(f, 0.8) * (0.55 + 0.45 * back) + (lr() - 0.5) * 6, 18, 47);
      if (lot.district === 'skyline') {
        // a real skyline: the back district rises in a gradient towards its middle, 40–82 m
        const mid = clamp(1 - Math.abs(px) / 110, 0, 1);
        lot.h = clamp(34 + 40 * Math.pow(mid, 0.9) + (lr() - 0.4) * 14, 34, 84);
      }
      if (lot.fill) lot.h = Math.min(lot.h, lot.district === 'skyline' ? 46 : 28);
      lot.style = lr() < 0.6 ? 'glass' : 'stone';
      towers.push(lot);
    } else if (lot.kind === 'midrise') {
      lot.floors = pz < -20 ? 5 + Math.floor(lr() * 4) : pz < 10 ? 4 + Math.floor(lr() * 3) : 3 + Math.floor(lr() * 2);
      lot.balconies = lr() < 0.5;
      lot.mansard = lr() < 0.2;
    } else if (lot.kind === 'shop') lot.storeys = lr() < 0.5 ? 1 : 2;
    else if (lot.kind === 'hall') lot.storeys = 2 + (lr() < 0.5 ? 1 : 0);
  }
  towers.sort((a, b) => b.h - a.h);
  if (towers[0]) towers[0].helipad = true;
  for (const t of towers.slice(1, 4)) t.antenna = true;
  // every tower is its own real skyscraper (icons.js)
  assignIcons(towers);
  const halls = lots.filter((l) => l.kind === 'hall');
  if (halls.length) halls[Math.floor(halls.length / 2)].clock = true;

  // phones: leave out the small infill lots (shops, fills) in the outer band, and two in five
  // houses and apartment blocks there: their facades are the heaviest geometry, far from the action
  const lite = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700;
  const out = [];
  let nFacade = 0;
  for (const lot of lots) {
    if (lite && !insideRing(lot.x, lot.z)) {
      if (lot.kind === 'shop' || (lot.fill && lot.kind !== 'tower')) continue;
      if ((lot.kind === 'house' || lot.kind === 'midrise') && nFacade++ % 5 < 2) continue;
    }
    const S = solidsFor(lot);
    let info = null;
    prims.add({
      id: `city-${lot.id}`,
      x: lot.x,
      z: lot.z,
      ry: lot.ry,
      build(b) {
        const pad = PAD[lot.kind];
        if (pad) b.box([0, 0, lot.set / 2], [lot.w + (lot.kind === 'tower' ? 2 : 0.4), 0.05, lot.d + lot.set], pad, { mat: PAD_MAT[lot.kind] || 'stone' });
        info = BUILD[lot.kind](b, lot, lot.r, S);
        forecourt(b, lot, S);
      },
    });
    const [fx, fz, fw, fd] = info.foot;
    const [wx, wz] = S.world(fx, fz);
    occ.mark(wx, wz, fw, fd, lot.ry, OCC.BUILDING);
    out.push({ id: lot.id, x: wx, z: wz, w: fw, d: fd, ry: lot.ry, h: info.h, kind: lot.kind, district: lot.district, icon: lot.icon });
  }

  buildCityAssets(prims.root);
  return { lots: out, parking: parkingSpots() };
}
