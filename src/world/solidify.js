// Colliders from the city's own geometry. Every primitive a person can reach becomes an obstacle
// with its real footprint, underside and top, so what looks solid is solid wherever a model is
// placed, and new models need no collision code. Hand-made colliders (lots, lamps, trees, benches)
// are registered first; anything they already cover is skipped here.
//
//   solidifyPrims(prims, colliders)   call once, after every model has been added to the PrimSystem
import { Vector3 } from 'three';

const REACH = 12; // nothing starting higher than this can be reached by jumping (m)
const MIN_TOP = 0.1; // paint, paving and mats lower than this stay flat ground
const MIN_SIZE = 0.1; // ignore wires and trim thinner than this in both directions
const TOL = 0.12; // how far a part may stand proud of an obstacle and still count as covered
const LAYER = 0.5; // sloped shapes become steps of this height (climbable: see STEP in game.js)
const POST = 0.7; // parts narrower than this are posts: the chase camera looks past them

const ROUND = new Set(['cyl', 'cone', 'frustum', 'sphere', 'dome', 'capsule']);
/** Foliage gives way; clipped hedges (boxes) don't. */
const isSoft = (p, geo) => (p.mat === 'leaf' || p.mat === 'conifer') && geo !== 'box';

const _v = new Vector3();

/** The box around some local points of a primitive, turned to yaw ry. */
function boxAround(m, pts, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, y, z] of pts) {
    _v.set(x, y, z).applyMatrix4(m);
    const lx = _v.x * c - _v.z * s;
    const lz = _v.x * s + _v.z * c;
    x0 = Math.min(x0, lx); x1 = Math.max(x1, lx);
    y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y);
    z0 = Math.min(z0, lz); z1 = Math.max(z1, lz);
  }
  const lx = (x0 + x1) / 2;
  const lz = (z0 + z1) / 2;
  return { x: lx * c + lz * s, z: -lx * s + lz * c, w: x1 - x0, d: z1 - z0, ry, y0, h: y1 };
}

function corners(x0, x1, y0, y1, z0, z1) {
  const out = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) out.push([x, y, z]);
  return out;
}

/** Obstacle shapes for one primitive: boxes { x, z, w, d, ry, y0, h } and circles { x, z, r, y0, h }. */
function shapesOf(geo, arg, m) {
  const e = m.elements;
  const sx = Math.hypot(e[0], e[1], e[2]);
  const sy = Math.hypot(e[4], e[5], e[6]);
  const sz = Math.hypot(e[8], e[9], e[10]);
  const yaw = Math.atan2(-e[2], e[0]);
  const out = [];

  // hollow shapes, in segments round the opening
  if (geo === 'arch' || geo === 'torus' || geo === 'ring') {
    const n = geo === 'arch' ? 8 : 12;
    const span = geo === 'arch' ? Math.PI : Math.PI * 2;
    const inner = geo === 'ring' ? (arg || 85) / 200 : geo === 'arch' ? 0.34 : 0.3;
    for (let i = 0; i < n; i++) {
      const pts = [];
      for (const a of [(i / n) * span, ((i + 1) / n) * span]) {
        for (const r of [inner, 0.5]) {
          for (const t of [-0.5, 0.5]) {
            const u = Math.cos(a) * r;
            const v = Math.sin(a) * r;
            pts.push(geo === 'ring' ? [u, t, v] : geo === 'arch' ? [u, 2 * v - 0.5, t] : [u, v, t]);
          }
        }
      }
      out.push(boxAround(m, pts, geo === 'ring' ? yaw - ((i + 0.5) / n) * span : yaw));
    }
    return out;
  }

  if (Math.hypot(e[4], e[6]) < 0.02 * sy) {
    const y0 = e[13] - sy / 2;
    const slope = geo === 'roof' || geo === 'wedge' || geo === 'pyramid' || geo === 'cone' || geo === 'corner';
    const n = slope ? Math.max(1, Math.min(8, Math.ceil(sy / LAYER))) : 1;
    const dir = e[5] < 0 ? -1 : 1; // a cone can hang point down
    for (let i = 0; i < n; i++) {
      const a = i / n - 0.5;
      const b = (i + 1) / n - 0.5;
      const k = slope ? 1 - (i + 0.3) / n : 1; // how much of the footprint is left in this layer
      if (ROUND.has(geo) && Math.abs(sx - sz) < 0.1 * Math.max(sx, sz)) {
        const lo = dir > 0 ? y0 + sy * (a + 0.5) : y0 + sy * (0.5 - b);
        out.push({ x: e[12], z: e[14], r: ((sx + sz) / 4) * k, y0: lo, h: lo + sy / n });
      } else {
        const kx = geo === 'pyramid' || geo === 'cone' ? k / 2 : 0.5;
        const kz = k / 2;
        out.push(boxAround(m, corners(-kx, kx, a, b, -kz - (geo === 'wedge' ? 0.5 - kz : 0), geo === 'wedge' ? k - 0.5 : kz), yaw));
      }
    }
    return out;
  }

  // leaning parts: slices along the longest side, each with its own underside and top
  const long = sx >= sy && sx >= sz ? 0 : sy >= sz ? 1 : 2;
  const L = Math.max(sx, sy, sz);
  const ax = e[long * 4];
  const az = e[long * 4 + 2];
  const ry = Math.hypot(ax, az) > 0.05 * L ? Math.atan2(-az, ax) : yaw;
  const n = Math.max(1, Math.min(16, Math.ceil(L / LAYER)));
  for (let i = 0; i < n; i++) {
    const lim = [[-0.5, 0.5], [-0.5, 0.5], [-0.5, 0.5]];
    lim[long] = [i / n - 0.5, (i + 1) / n - 0.5];
    out.push(boxAround(m, corners(...lim[0], ...lim[1], ...lim[2]), ry));
  }
  return out;
}

/** Is shape s inside obstacle o (give or take tol)? */
function covers(o, s, tol) {
  if (s.r !== undefined) {
    if (o.type === 'circle') return Math.hypot(s.x - o.x, s.z - o.z) + s.r <= o.r + tol;
    const dx = s.x - o.x;
    const dz = s.z - o.z;
    return Math.abs(dx * o.c - dz * o.s) + s.r <= o.hw + tol && Math.abs(dx * o.s + dz * o.c) + s.r <= o.hd + tol;
  }
  const c = Math.cos(s.ry);
  const n = Math.sin(s.ry);
  for (const lx of [-s.w / 2, s.w / 2]) {
    for (const lz of [-s.d / 2, s.d / 2]) {
      const dx = s.x + lx * c + lz * n - o.x;
      const dz = s.z - lx * n + lz * c - o.z;
      if (o.type === 'circle') {
        if (Math.hypot(dx, dz) > o.r + tol) return false;
      } else if (Math.abs(dx * o.c - dz * o.s) > o.hw + tol || Math.abs(dx * o.s + dz * o.c) > o.hd + tol) return false;
    }
  }
  return true;
}

export function solidifyPrims(prims, colliders) {
  const shapes = [];
  for (const obj of prims.order) {
    for (const p of obj.prims) {
      const [geo, arg] = p.geo.split(':');
      if (isSoft(p, geo)) continue;
      const e = p.world.elements;
      if (e[13] - (Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9])) / 2 > REACH) continue;
      for (const s of shapesOf(geo, Number(arg), p.world)) {
        s.size = s.r !== undefined ? 2 * s.r : Math.max(s.w, s.d);
        if (s.h < MIN_TOP || s.y0 > REACH || s.size < MIN_SIZE) continue;
        s.id = obj.id;
        shapes.push(s);
      }
    }
  }
  // the big parts first, so trim and windows on them turn out to be covered already
  const area = (s) => (s.r !== undefined ? 3 * s.r * s.r : s.w * s.d);
  shapes.sort((a, b) => area(b) - area(a) || b.h - a.h);
  let added = 0;
  for (const s of shapes) {
    const covered = colliders.query(s.x, s.z, 0.1).some((o) => {
      if (o.carsOnly) return false;
      // the pieces of a smashable prop must go when it does
      if (o.breakable && s.size < 1.2) return covers(o, s, 0.5);
      return o.y0 <= s.y0 + TOL && o.h >= s.h - 0.03 && covers(o, s, TOL);
    });
    if (covered) continue;
    const opts = { h: s.h, y0: s.y0, kind: s.size < POST ? 'post' : 'wall', id: s.id };
    if (s.r !== undefined) colliders.addCircle(s.x, s.z, s.r, opts);
    else colliders.addBox(s.x, s.z, s.w, s.d, s.ry, opts);
    added++;
  }
  return added;
}
