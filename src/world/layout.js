// Where everything goes. The main road starts at Waterloo, runs past each landmark in date order
// and ends at the graduation gate back beside the campus.
//
// Around it sits a whole city: a ring boulevard near the island edge, connector streets between
// the ring and the timeline road, and districts of procedural buildings (see city.js).
//
// Shared contract (other modules rely on these exports):
//   SPREAD, K, ISLAND, HW, HD, ROAD_W, SIDEWALK, RING_W, STREET_W, laneOffset
//   road              the timeline road path (pointAt / tangentAt / project / length / pts)
//   RING              the ring boulevard path (closed loop)
//   STREETS           [{ id, path, width, kind: 'timeline' | 'ring' | 'street', closed }]
//   nearestStreet(x, z) -> { street, s, dist }
//   PLACES, FOOT, rng
//   CREEK, CREEK2, POND, CREEK_W
import { CatmullRomCurve3, Vector3 } from 'three';

/**
 * How far the city is stretched while its buildings, streets and people keep their size. Everything
 * hand-placed on the 300 × 220 plan (streets, park paths, districts) is multiplied by this, so it is
 * the one number to change for more or less room between things.
 */
export const SPREAD = 1.6;
/** Core scale: the original 100 × 74 maquette's road, creek and pond are spread out by this much. */
export const K = 1.6 * SPREAD;
export const ISLAND = { w: 480, d: 352 }; // x ±240, z ±176 (300 × 220 times SPREAD, on whole metres)
export const HW = ISLAND.w / 2;
export const HD = ISLAND.d / 2;
// Two lanes each, wide enough to drive fast in and to pass the traffic (cars are 2–3 m wide).
export const ROAD_W = 12; // timeline road
export const SIDEWALK = 1.8; // each side of every road
export const RING_W = 13;
export const STREET_W = 12;
/**
 * How far from the centreline traffic drives. Nearer the kerb than the middle of the lane, which
 * leaves a gap down the middle of the road for the player to pass through.
 */
export const laneOffset = (width) => width / 2 - LANE_KERB;
export const LANE_KERB = 2.5;

/** The playable area: a few metres outside the outer ring road (RING2's kerb is 8.4 m from the island edge). */
export const PLAY_X = HW - 5.5;
export const PLAY_Z = HD - 5.5;
/**
 * Slide a point along the playable boundary. `v` (optional {vx, vz}) loses only its outward part, so
 * pushing into an edge or corner slides along it. Returns true if it moved the point.
 */
export function clampPlay(p, v = null, margin = 0) {
  const lx = PLAY_X - margin;
  const lz = PLAY_Z - margin;
  let hit = false;
  if (p.x > lx) { p.x = lx; if (v && v.vx > 0) v.vx = 0; hit = true; }
  else if (p.x < -lx) { p.x = -lx; if (v && v.vx < 0) v.vx = 0; hit = true; }
  if (p.z > lz) { p.z = lz; if (v && v.vz > 0) v.vz = 0; hit = true; }
  else if (p.z < -lz) { p.z = -lz; if (v && v.vz < 0) v.vz = 0; hit = true; }
  return hit;
}

// ---------------------------------------------------------------- paths

/**
 * A path with the same API as the timeline road, from any curve-like sampler or polyline.
 * pts: dense, evenly spaced Vector3 samples. closed: the end joins the start.
 */
function pathFromSamples(pts, closed = false) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const length = cum[cum.length - 1];
  const wrap = (s) => (closed ? ((s % length) + length) % length : Math.min(length, Math.max(0, s)));
  const seg = (s) => {
    // binary search the cumulative table
    let lo = 0;
    let hi = cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const pointAt = (s, out = new Vector3()) => {
    s = wrap(s);
    const i = seg(s);
    const j = Math.min(i + 1, pts.length - 1);
    const span = cum[j] - cum[i] || 1;
    return out.copy(pts[i]).lerp(pts[j], (s - cum[i]) / span);
  };
  const tangentAt = (s, out = new Vector3()) => {
    s = wrap(s);
    const i = Math.min(seg(s), pts.length - 2);
    return out.copy(pts[i + 1]).sub(pts[i]).setY(0).normalize();
  };
  const project = (x, z) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const L2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / L2));
      const dx = a.x + vx * t - x;
      const dz = a.z + vz * t - z;
      const d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = cum[i] + Math.sqrt(L2) * t;
      }
    }
    return { s: best, dist: Math.sqrt(bd) };
  };
  return { pts, length, closed, step: length / Math.max(1, pts.length - 1), pointAt, tangentAt, project };
}

/** Evenly resample a polyline [[x, z], ...] every `step` metres. */
function polyline(points, step = 0.75, closed = false) {
  const P = points.map(([x, z]) => new Vector3(x, 0, z));
  if (closed) P.push(P[0].clone());
  const out = [P[0].clone()];
  let carry = 0;
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1];
    const b = P[i];
    const L = a.distanceTo(b);
    let d = step - carry;
    while (d <= L) {
      out.push(a.clone().lerp(b, d / L));
      d += step;
    }
    carry = L - (d - step);
  }
  const last = P[P.length - 1];
  if (out[out.length - 1].distanceTo(last) > 1e-3) out.push(last.clone());
  return out;
}

/** The timeline road: a centripetal Catmull-Rom through the original control points, scaled by K. */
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
].map(([x, z]) => [x * K, z * K]);

export const road = (() => {
  const curve = new CatmullRomCurve3(PTS.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal');
  const N = 1400;
  const path = pathFromSamples(curve.getSpacedPoints(N), false);
  // smooth evaluation straight from the curve (the samples are only used for projection)
  const pointAt = (s, out = new Vector3()) => out.copy(curve.getPointAt(Math.min(1, Math.max(0, s / path.length))));
  const tangentAt = (s, out = new Vector3()) =>
    out.copy(curve.getTangentAt(Math.min(0.9999, Math.max(0.0001, s / path.length)))).setY(0).normalize();
  return { ...path, curve, pointAt, tangentAt };
})();

/** Centreline half-sizes and corner radii of the two ring boulevards (rounded rectangles). */
export const RING_BOX = { ax: 84 * SPREAD, az: 61 * SPREAD, r: 20 * SPREAD };
export const RING2_BOX = { ax: HW - RING_W / 2 - 8.4, az: HD - RING_W / 2 - 8.4, r: 24 * SPREAD };

/** Ring boulevard: round the core of the city. */
export const RING = (() => {
  const { ax, az, r } = RING_BOX;
  // corners joined by straight edges: front edge (−x → +x), right edge (+z → −z),
  // back edge (+x → −x), left edge (−z → +z)
  const corner = (cx, cz, from, to) => {
    const out = [];
    for (let i = 0; i <= 12; i++) {
      const a = from + ((to - from) * i) / 12;
      out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
    return out;
  };
  const loop = [
    ...corner(-ax + r, az - r, Math.PI, Math.PI / 2), // front-left: from left edge into the front edge
    ...corner(ax - r, az - r, Math.PI / 2, 0), // front-right
    ...corner(ax - r, -az + r, 0, -Math.PI / 2), // back-right
    ...corner(-ax + r, -az + r, -Math.PI / 2, -Math.PI), // back-left
  ];
  return pathFromSamples(polyline(loop, 0.75, true), true);
})();

/** Outer ring boulevard: a bigger rounded rectangle just inside the island edge, with room for the harbour quay. */
export const RING2 = (() => {
  const { ax, az, r } = RING2_BOX;
  const corner = (cx, cz, from, to) => {
    const out = [];
    for (let i = 0; i <= 12; i++) {
      const a = from + ((to - from) * i) / 12;
      out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
    return out;
  };
  const loop = [
    ...corner(-ax + r, az - r, Math.PI, Math.PI / 2),
    ...corner(ax - r, az - r, Math.PI / 2, 0),
    ...corner(ax - r, -az + r, 0, -Math.PI / 2),
    ...corner(-ax + r, -az + r, -Math.PI / 2, -Math.PI),
  ];
  return pathFromSamples(polyline(loop, 0.75, true), true);
})();

/**
 * Connector streets between the ring and the timeline road. Straight runs, placed in gaps between
 * landmarks (checked against PLACES below). Each starts on the ring and ends on the timeline road.
 */
const onPlan = (st) => ({ ...st, from: st.from.map((v) => v * SPREAD) });
const CONNECTOR_STARTS = [
  { id: 'front-west', from: [-30, 61], dir: [0, -1] },
  { id: 'front-east', from: [40, 61], dir: [0, -1] },
  { id: 'back-west', from: [-36, -61], dir: [0, 1] },
  { id: 'back-east', from: [28.5, -61], dir: [0, 1] },
  { id: 'east', from: [84, -2], dir: [-1, 0] },
  { id: 'west', from: [-84, -1], dir: [1, 0] },
].map(onPlan);
/** Straight links between the inner ring (start) and the outer ring (end), found by marching outwards. */
const LINK_STARTS = [
  { id: 'link-n1', from: [-60, 61], dir: [0, 1] },
  { id: 'link-n2', from: [10, 61], dir: [0, 1] },
  { id: 'link-n3', from: [65, 61], dir: [0, 1] },
  { id: 'link-s1', from: [-60, -61], dir: [0, -1] },
  { id: 'link-s2', from: [0, -61], dir: [0, -1] },
  { id: 'link-s3', from: [62, -61], dir: [0, -1] },
  { id: 'link-e1', from: [84, 30], dir: [1, 0] },
  { id: 'link-e2', from: [84, -35], dir: [1, 0] },
  { id: 'link-w1', from: [-84, 30], dir: [-1, 0] },
  { id: 'link-w2', from: [-84, -35], dir: [-1, 0] },
].map(onPlan);
const LINKS = LINK_STARTS.map(({ id, from, dir }) => {
  let [x, z] = from;
  for (let i = 0; i < 2000; i++) {
    if (RING2.project(x, z).dist < 0.15) break;
    x += dir[0] * 0.1;
    z += dir[1] * 0.1;
  }
  return { id, pts: [from, [x, z]] };
});
/** March from the ring inward until the timeline road's centreline. */
const CONNECTORS = CONNECTOR_STARTS.map(({ id, from, dir }) => {
  let [x, z] = from;
  for (let i = 0; i < 1200; i++) {
    if (road.project(x, z).dist < 0.15) break;
    x += dir[0] * 0.1;
    z += dir[1] * 0.1;
  }
  return { id, pts: [from, [x, z]] };
});

export const STREETS = [
  { id: 'timeline', path: road, width: ROAD_W, kind: 'timeline', closed: false },
  { id: 'ring', path: RING, width: RING_W, kind: 'ring', closed: true },
  { id: 'ring2', path: RING2, width: RING_W, kind: 'ring', closed: true },
  ...CONNECTORS.map((c) => ({ id: c.id, path: pathFromSamples(polyline(c.pts, 0.75), false), width: STREET_W, kind: 'street', closed: false })),
  ...LINKS.map((c) => ({ id: c.id, path: pathFromSamples(polyline(c.pts, 0.75), false), width: STREET_W, kind: 'street', closed: false })),
];

/** The street nearest to a point, with arc length and distance to its centreline. */
export function nearestStreet(x, z) {
  let best = null;
  for (const st of STREETS) {
    const p = st.path.project(x, z);
    if (!best || p.dist < best.dist) best = { street: st, s: p.s, dist: p.dist };
  }
  return best;
}

// ---------------------------------------------------------------- landmarks

// Footprint (w × d) and height of each model, matching the briefs the models were built to. For the
// company towers w is the tower's width, which is wider than the podium site it rises from.
export const FOOT = {
  waterloo: [18, 13, 16],
  graduation: [17, 8.5, 15.3],
  jenna: [14, 12, 80],
  sevino: [12, 9, 50],
  prime: [18.5, 12, 100],
  studio3d: [5, 5, 4],
  studio: [10, 9, 9],
  stripe: [12, 10, 132],
  robinhood: [14, 12, 102],
  contact: [6, 6, 22],
  blog: [6, 5, 5],
  shopify: [14, 12, 40],
};

// s: metres along the ORIGINAL (unscaled) road; multiplied by K below. side: 'out' = right of
// travel (towards the island edge on the front/back passes), 'in' = left of travel (towards the
// middle). gap: extra setback from the sidewalk.
const SLOTS = {
  stripe: { s: 24, side: 'in', gap: 0.5 },
  shopify: { s: 46, side: 'out', gap: 0.2 },
  sevino: { s: 64, side: 'in', gap: 1 },
  studio: { s: 88, side: 'in', gap: 0.5 },
  prime: { s: 113, side: 'out', gap: 0.4 },
  studio3d: { s: 124, side: 'in', gap: 0.4 },
  blog: { s: 141, side: 'in', gap: 0.2 },
  contact: { s: 136, side: 'out', gap: 1.5 },
  jenna: { s: 163, side: 'in', gap: 0.6 },
  robinhood: { s: 178, side: 'out', gap: -0.4 }, // clear of the tower beside it in the title overview
};

// Hand-placed landmarks (start of the road).
const MANUAL = {
  waterloo: { x: -40.5 * K - 3, z: 14.5 * K + 4, ry: Math.PI / 2 }, // faces +x, toward the start of the road
};

/** Distance from a road centreline to the front of a building on it. */
export const SETBACK = ROAD_W / 2 + SIDEWALK + 0.8;

export function placements() {
  const out = {};
  const p = new Vector3();
  const t = new Vector3();
  for (const [id, slot] of Object.entries(SLOTS)) {
    const [w, d] = FOOT[id];
    const s = slot.s * K;
    road.pointAt(s, p);
    road.tangentAt(s, t);
    // right-hand normal of travel direction (x,z): (−t.z, t.x) is left; (t.z, −t.x) is right
    const sign = slot.side === 'out' ? 1 : -1;
    const nx = -t.z * sign;
    const nz = t.x * sign;
    const off = SETBACK + (slot.gap || 0) + d / 2;
    const x = p.x + nx * off;
    const z = p.z + nz * off;
    // model front (+z local) must face the road: direction (−nx, −nz)
    const ry = Math.atan2(-nx, -nz);
    out[id] = { id, x, z, ry, s, w, d, h: FOOT[id][2] };
  }
  for (const [id, m] of Object.entries(MANUAL)) {
    const [w, d] = FOOT[id];
    out[id] = { id, ...m, s: 0, w, d, h: FOOT[id][2] };
  }
  // Graduation gate stands across the end of the road, facing back along it.
  {
    const s = road.length - 1.5;
    road.pointAt(s, p);
    road.tangentAt(s, t);
    const [w, d, h] = FOOT.graduation;
    out.graduation = { id: 'graduation', x: p.x + t.x * 1.5, z: p.z + t.z * 1.5, ry: Math.atan2(-t.x, -t.z), s: road.length, w, d, h };
  }
  return out;
}

export const PLACES = placements();
// Simple deterministic RNG for scatter.
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------------------------------------------------------------- water

// A creek from the back edge, through a pond in the middle (Central Park), out over the front edge.
export const CREEK = [
  [12 * K, -HD - 0.5],
  [12 * K, -37.5 * K],
  [11 * K, -28 * K],
  [8.5 * K, -21 * K],
  [7 * K, -12 * K],
  [5.5 * K, -5 * K],
];
export const POND = { x: 3.5 * K, z: 2.5 * K, r: 7.5 * K };
export const CREEK2 = [
  [1.5 * K, 8.5 * K],
  [0.5 * K, 15 * K],
  [1.5 * K, 22 * K],
  [0.5 * K, 30 * K],
  [1 * K, 37.5 * K],
  [1 * K, HD + 0.5],
];
export const CREEK_W = 5.6;
