// Where everything goes. The road IS the timeline: it starts at Waterloo, runs through every job
// and project in date order, passes "now", becomes a gravel construction track through the
// planned 2027 sites, and ends at the graduation gate back beside the campus.
import { CatmullRomCurve3, Vector3 } from 'three';
import { NOW, T0, T1 } from '../content.js';

export const ISLAND = { w: 100, d: 74 }; // x ±50, z ±37
export const ROAD_W = 4.4;

// Road centreline control points (x, z). Front pass runs left→right near the camera, a wide
// turn on the right, the back pass runs right→left, then the future hooks back to the campus.
const PTS = [
  [-33, 22],
  [-20, 23.5],
  [-6, 22.5],
  [8, 23.5],
  [22, 22.5],
  [33, 19],
  [40.5, 9],
  [40, -4],
  [33, -14],
  [20, -18],
  [6, -16.5],
  [-8, -18.5],
  [-22, -17],
  [-33, -12],
  [-39, -2],
  [-38, 8],
];

export const road = (() => {
  const curve = new CatmullRomCurve3(PTS.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal');
  const N = 900;
  const pts = curve.getSpacedPoints(N);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const length = cum[cum.length - 1];
  const step = length / N;
  const pointAt = (s, out = new Vector3()) => {
    const u = Math.min(1, Math.max(0, s / length));
    return out.copy(curve.getPointAt(u));
  };
  const tangentAt = (s, out = new Vector3()) => {
    const u = Math.min(0.9999, Math.max(0.0001, s / length));
    return out.copy(curve.getTangentAt(u)).setY(0).normalize();
  };
  /** nearest arc length for a world point (brute force over samples; used offline) */
  const project = (x, z) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return { s: best * step, dist: Math.sqrt(bd) };
  };
  return { curve, pts, length, step, pointAt, tangentAt, project };
})();

// Footprint (w × d) and height of each model, matching the briefs the models were built to.
export const FOOT = {
  waterloo: [18, 13, 16],
  graduation: [10, 5, 9],
  poems: [8, 8, 7],
  hashtable: [7, 6, 4],
  sterimax: [12, 10, 11],
  enova: [14, 12, 16],
  chess: [10, 10, 4],
  jobbot: [7, 6, 5],
  squirll: [10, 10, 10],
  jenna: [10, 10, 18],
  hris: [6, 6, 6],
  sevino: [11, 9, 10],
  prime: [16, 12, 14],
  studio3d: [5, 5, 4],
  studio: [10, 9, 9],
  funnel: [7, 7, 9],
  stripe: [12, 12, 16],
  robinhood: [12, 12, 16],
  emos: [8, 8, 14],
  contact: [6, 6, 22],
  zeus: [10, 8, 9],
  swedata: [9, 8, 8],
  blog: [6, 5, 5],
  shopify: [12, 10, 11],
};

// s: metres along the road. side: 'out' = right of travel (towards the island edge on the
// front/back passes), 'in' = left of travel (towards the middle). gap: extra setback.
const SLOTS = {
  sterimax: { s: 13, side: 'in' },
  poems: { s: 12, side: 'out' },
  hashtable: { s: 23, side: 'out' },
  enova: { s: 29, side: 'in' },
  chess: { s: 34, side: 'out' },
  jobbot: { s: 45.5, side: 'out' },
  squirll: { s: 46, side: 'in' },
  jenna: { s: 59, side: 'in', gap: 0.5 },
  hris: { s: 55, side: 'out' },
  shopify: { s: 72, side: 'out', gap: 0.2 },
  sevino: { s: 82, side: 'in', gap: 1 },
  emos: { s: 92, side: 'out' },
  zeus: { s: 99, side: 'in', gap: 0.5 },
  studio: { s: 104, side: 'out' },
  prime: { s: 119, side: 'out', gap: 0.4 },
  funnel: { s: 111, side: 'in' },
  studio3d: { s: 121, side: 'in', gap: 0.4 },
  swedata: { s: 133, side: 'in' },
  blog: { s: 145, side: 'in', gap: 0.2 },
  contact: { s: 143, side: 'out', gap: 1.5 },
  stripe: { s: 163, side: 'in', gap: 0.6 },
  robinhood: { s: 170, side: 'out', gap: -0.4 },
};

// Hand-placed landmarks (start and end of the road).
const MANUAL = {
  waterloo: { x: -40.5, z: 14.5, ry: Math.PI / 2 }, // faces +x, toward the start of the road
};

export function placements() {
  const out = {};
  const p = new Vector3();
  const t = new Vector3();
  for (const [id, slot] of Object.entries(SLOTS)) {
    const [w, d] = FOOT[id];
    road.pointAt(slot.s, p);
    road.tangentAt(slot.s, t);
    // right-hand normal of travel direction (x,z): (−t.z, t.x) is left; (t.z, −t.x) is right
    const sign = slot.side === 'out' ? 1 : -1;
    const nx = -t.z * sign;
    const nz = t.x * sign;
    const off = ROAD_W / 2 + 1.1 + (slot.gap || 0) + d / 2;
    const x = p.x + nx * off;
    const z = p.z + nz * off;
    // model front (+z local) must face the road: direction (−nx, −nz)
    const ry = Math.atan2(-nx, -nz);
    out[id] = { id, x, z, ry, s: slot.s, w, d };
  }
  for (const [id, m] of Object.entries(MANUAL)) {
    const [w, d] = FOOT[id];
    out[id] = { id, ...m, s: 0, w, d };
  }
  // Graduation gate stands across the end of the road, facing back along it.
  {
    const s = road.length - 1.5;
    road.pointAt(s, p);
    road.tangentAt(s, t);
    const [w, d] = FOOT.graduation;
    out.graduation = { id: 'graduation', x: p.x + t.x * 1.5, z: p.z + t.z * 1.5, ry: Math.atan2(-t.x, -t.z), s: road.length, w, d };
  }
  return out;
}

export const PLACES = placements();
export const S_NOW = 151;
export const S_FUTURE = S_NOW + 2; // gravel starts here

/**
 * Time ↔ road mapping. Each landmark pins its date to its spot on the road, so the walker
 * (and camera) reach a building at the moment it was built. Busy years get more road.
 */
export function buildTimeMap(items) {
  const pairs = [[T0, 0]];
  const sorted = items
    .filter((i) => PLACES[i.id] && i.id !== 'waterloo' && i.id !== 'contact' && i.id !== 'graduation' && !i.future)
    .map((i) => [i.appear, PLACES[i.id].s])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [t, s] of sorted) {
    const [lt, ls] = pairs[pairs.length - 1];
    if (t > lt + 1e-4 && s > ls + 0.5) pairs.push([t, s]);
    else if (t > lt + 1e-4) pairs.push([t, ls + 0.5]);
  }
  pairs.push([NOW, S_NOW]);
  pairs.push([2027.0, S_FUTURE + 8]);
  pairs.push([2027.6, road.length - 12]);
  pairs.push([T1 - 0.05, road.length - 2]);
  pairs.push([T1, road.length - 2]);
  // enforce monotonic
  for (let i = 1; i < pairs.length; i++) {
    if (pairs[i][1] < pairs[i - 1][1]) pairs[i][1] = pairs[i - 1][1];
  }
  const tToS = (t) => {
    if (t <= pairs[0][0]) return pairs[0][1];
    for (let i = 1; i < pairs.length; i++) {
      const [t1, s1] = pairs[i];
      const [t0, s0] = pairs[i - 1];
      if (t <= t1) return s0 + ((s1 - s0) * (t - t0)) / (t1 - t0 || 1);
    }
    return pairs[pairs.length - 1][1];
  };
  return { pairs, tToS };
}

// Simple deterministic RNG for scatter.
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Water: a creek from the back edge, through a pond in the middle band, out over the front edge.
export const CREEK = [
  [12, -37.5],
  [11, -28],
  [8.5, -21],
  [7, -12],
  [5.5, -5],
];
export const POND = { x: 3.5, z: 2.5, r: 7.5 };
export const CREEK2 = [
  [1.5, 8.5],
  [0.5, 15],
  [1.5, 22],
  [0.5, 30],
  [1, 37.5],
];
export const CREEK_W = 4.2;
