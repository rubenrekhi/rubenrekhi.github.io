// Real skyscrapers, one per tower lot. Each model is written in the real building's own metres
// (footprint, setback heights, crown) from published dimensions and photos, then scaled as a whole
// to fit its lot, so proportions stay true while heights fit the city.
//
// The kit below builds everything from thin facade panels laid along a plan outline:
//   ring()   straight walls on a plan        loft()  a skin between plans that change with height
//            (tapers, twists, morphs: each band's panels lean and turn to follow the shape)
//   bays()   stone piers with recessed window strips (Art Deco and Gothic towers)
//   fins()   horizontal sunshades / spandrel bands     vfins()  vertical mullion fins
//   brace()  structural members in a facade's plane (X-bracing, diagrids)
// Glass uses the 'curtain' / 'win' / 'grid' materials, which trace a room behind every pane.
import { P } from './models/palette.js';

export const GLOW = '#ffe6c4'; // office light tint (the glass shaders own the brightness)
/** World storey height: the world is ~1.5x human scale (player 2.6 m), so an office floor is 5.5 m. */
export const STOREY = 5.5;

// ----------------------------------------------------------------------------------- builder

/**
 * A builder that takes real-building metres and writes world metres (× s). Scaled whole, a real
 * tower's ground floor would be shorter than a person, so the bottom LOBBY_IN world metres are
 * stretched by LOBBY_ADD: every tower gets a lobby of human scale and stands that much taller.
 */
const LOBBY_IN = 4;
const LOBBY_ADD = 4.5;
export function scaled(b, s) {
  const Y = (y) => y * s + LOBBY_ADD * Math.min(1, Math.max(0, y * s) / LOBBY_IN);
  const k = { s, raw: b, Y };
  for (const fn of ['box', 'cyl', 'cone', 'frustum', 'sphere', 'dome', 'pyramid', 'wedge', 'corner', 'arch', 'torus']) {
    k[fn] = (pos, size, c, o) => {
      const rot = o && o.rot;
      const centre = !!(o && o.center);
      if (rot && rot[2]) {
        // a rolled member (bracing): move its centre, keep its shape
        return b[fn]([pos[0] * s, Y(pos[1]), pos[2] * s], [size[0] * s, size[1] * s, size[2] * s], c, o);
      }
      // vertical extent of the prim (a leaning panel spans cos(tilt) of its length)
      const ext = size[1] * (rot && rot[0] ? Math.cos(rot[0]) : 1);
      const y0 = centre ? pos[1] - ext / 2 : pos[1];
      const w0 = Y(y0);
      const w1 = Y(y0 + ext);
      const f = ext > 0 ? (w1 - w0) / (ext * s) : 1;
      return b[fn]([pos[0] * s, centre ? (w0 + w1) / 2 : w0, pos[2] * s], [size[0] * s, size[1] * s * f, size[2] * s], c, o);
    };
  }
  return k;
}

// -------------------------------------------------------------------------------------- plans

export const rect = (w, d, cx = 0, cz = 0) => [[cx - w / 2, cz + d / 2], [cx + w / 2, cz + d / 2], [cx + w / 2, cz - d / 2], [cx - w / 2, cz - d / 2]];

/** w × d with corners cut by c (an octagon); c = 0 keeps 8 points so it can morph. */
export function chamf(w, d, c, cx = 0, cz = 0) {
  const hw = w / 2;
  const hd = d / 2;
  c = Math.min(c, hw, hd);
  return [[-hw + c, hd], [hw - c, hd], [hw, hd - c], [hw, -hd + c], [hw - c, -hd], [-hw + c, -hd], [-hw, -hd + c], [-hw, hd - c]].map(([x, z]) => [cx + x, cz + z]);
}

/** w × d with rounded corners of radius r (n segments per corner). */
export function rrect(w, d, r, n = 3, cx = 0, cz = 0) {
  const out = [];
  const hw = w / 2;
  const hd = d / 2;
  r = Math.min(r, hw, hd);
  const C = [[hw - r, hd - r, 0], [hw - r, -hd + r, -Math.PI / 2], [-hw + r, -hd + r, Math.PI], [-hw + r, hd - r, Math.PI / 2]];
  for (const [x, z, a0] of C) {
    for (let i = 0; i <= n; i++) {
      const a = a0 + Math.PI / 2 - (i / n) * (Math.PI / 2);
      out.push([cx + x + Math.cos(a) * r, cz + z + Math.sin(a) * r]);
    }
  }
  return out.reverse();
}

/** n-gon / ellipse; rad(θ) optionally modulates the radius. */
export function ngon(n, rx, rz = rx, rot = 0, cx = 0, cz = 0, rad = null) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    const m = rad ? rad(a) : 1;
    out.push([cx + Math.cos(a) * rx * m, cz + Math.sin(a) * rz * m]);
  }
  return out;
}

export const rotP = (pts, a, cx = 0, cz = 0) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return pts.map(([x, z]) => [cx + (x - cx) * c - (z - cz) * s, cz + (x - cx) * s + (z - cz) * c]);
};
export const scaleP = (pts, sx, sz = sx, cx = 0, cz = 0) => pts.map(([x, z]) => [cx + (x - cx) * sx, cz + (z - cz) * sz]);
export const moveP = (pts, dx, dz) => pts.map(([x, z]) => [x + dx, z + dz]);
export const lerpP = (A, B, t) => A.map(([x, z], i) => [x + (B[i][0] - x) * t, z + (B[i][1] - z) * t]);
const centroid = (pts) => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];

// ------------------------------------------------------------------------------------- panels

/** Outward frame of side a→b of a plan centred at c: unit tangent (local +x), normal, length, yaw. */
function side(a, b, c) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const L = Math.hypot(dx, dz);
  let nx = dz / (L || 1);
  let nz = -dx / (L || 1);
  const mx = (a[0] + b[0]) / 2;
  const mz = (a[1] + b[1]) / 2;
  if (nx * (mx - c[0]) + nz * (mz - c[1]) < 0) {
    nx = -nx;
    nz = -nz;
  }
  return { L, nx, nz, ux: nz, uz: -nx, mx, mz, ry: Math.atan2(nx, nz) };
}

/**
 * One panel spanning a facade band: base side a0→b0 at y, top side a1→b1 at y + h. The panel leans
 * and shifts to follow the plan as it changes with height. Returns the face frame for extras.
 */
function bandPanel(k, a0, b0, a1, b1, y, h, c, color, mat, { t, out = 0, ext = 0 } = {}) {
  const s0 = side(a0, b0, c);
  const s1 = side(a1, b1, c);
  const L = (s0.L + s1.L) / 2;
  if (L < 0.05) return null;
  // an average frame for the band
  let nx = s0.nx + s1.nx;
  let nz = s0.nz + s1.nz;
  const nl = Math.hypot(nx, nz) || 1;
  nx /= nl;
  nz /= nl;
  const ry = Math.atan2(nx, nz);
  const lean = (s0.mx - s1.mx) * nx + (s0.mz - s1.mz) * nz; // > 0: the top steps in
  const th = -Math.atan2(lean, h);
  const slant = Math.hypot(h, lean);
  const mx = (s0.mx + s1.mx) / 2 + nx * (out - t / 2);
  const mz = (s0.mz + s1.mz) / 2 + nz * (out - t / 2);
  if (color) k.box([mx, y + h / 2, mz], [L + ext, slant, t], color, { mat, center: true, rot: [th, ry, 0] });
  return { mx, mz, y: y + h / 2, nx, nz, ux: nz, uz: -nx, ry, th, L, slant, out, t };
}

/** Straight walls along a plan from y, h tall. */
export function ring(k, pts, y, h, color, mat, { t = 0.25 / k.s, out = 0, ext = t * 1.2, skip = null } = {}) {
  const c = centroid(pts);
  const faces = [];
  for (let i = 0; i < pts.length; i++) {
    if (skip && skip(i)) continue;
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    faces.push(bandPanel(k, a, b, a, b, y, h, c, color, mat, { t, out, ext }));
  }
  return faces;
}

/**
 * A skin lofted between plans: plan(t) for t in 0..1 (same point count), n bands from y0 to y1.
 * pick(band, side) may return { color, mat } (or null to leave a gap); each(face, band, side) adds
 * detail on each band's panel.
 */
export function loft(k, plan, y0, y1, n, color, mat, { t = 0.25 / k.s, out = 0, ext = t * 1.4, pick = null, each = null, storeys = true } = {}) {
  // bands at least a storey tall, so the rooms traced behind each panel keep a human scale
  // (storeys: false for faces that narrow fast, where tall bands would stick out)
  if (storeys) n = Math.max(1, Math.min(n, Math.round(((y1 - y0) * k.s) / STOREY)));
  const h = (y1 - y0) / n;
  let P0 = plan(0);
  for (let i = 0; i < n; i++) {
    const P1 = plan((i + 1) / n);
    const c = centroid(P0.map((p, j) => [(p[0] + P1[j][0]) / 2, (p[1] + P1[j][1]) / 2]));
    for (let j = 0; j < P0.length; j++) {
      const jj = (j + 1) % P0.length;
      const pk = pick ? pick(i, j) : { color, mat };
      const f = bandPanel(k, P0[j], P0[jj], P1[j], P1[jj], y0 + i * h, h, c, pk && pk.color, pk && pk.mat, { t, out, ext });
      if (f && each) each(f, i, j);
    }
    P0 = P1;
  }
}

/** A flat roof filling a convex plan (strips, hidden at the edge by the parapet). */
export function cap(k, pts, y, h, color, mat = 'concrete', n = 10) {
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const p of pts) {
    z0 = Math.min(z0, p[1]);
    z1 = Math.max(z1, p[1]);
  }
  const dz = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const zc = z0 + (i + 0.5) * dz;
    let xa = Infinity;
    let xb = -Infinity;
    for (let j = 0; j < pts.length; j++) {
      const [ax, az] = pts[j];
      const [bx, bz] = pts[(j + 1) % pts.length];
      for (const zz of [zc - dz * 0.5, zc + dz * 0.5]) {
        if ((az - zz) * (bz - zz) > 0 || az === bz) continue;
        const x = ax + ((zz - az) / (bz - az)) * (bx - ax);
        xa = Math.min(xa, x);
        xb = Math.max(xb, x);
      }
    }
    if (xb > xa) k.box([(xa + xb) / 2, y, zc], [xb - xa, h, dz * 1.02], color, { mat });
  }
}

/** Horizontal bands (spandrels, sunshades) around a plan every fh from y. */
export function fins(k, pts, y, count, fh, color, { depth = 0.3 / k.s, th = 0.25 / k.s, mat = 'metal', out = depth * 0.5 } = {}) {
  for (let f = 0; f < count; f++) ring(k, pts, y + f * fh, th, color, mat, { t: depth, out, ext: depth * 1.5 });
}

/** Vertical fins every ~pitch along every side of a plan. */
export function vfins(k, pts, y, h, pitch, color, { depth = 0.25 / k.s, w = 0.12 / k.s, mat = 'metal', corners = true } = {}) {
  const c = centroid(pts);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const s = side(a, b, c);
    const n = Math.max(1, Math.round(s.L / pitch));
    for (let j = corners ? 0 : 1; j < n + (corners ? 1 : 0); j++) {
      const u = -s.L / 2 + (j * s.L) / n;
      k.box([s.mx + s.ux * u + s.nx * depth / 2, y + h / 2, s.mz + s.uz * u + s.nz * depth / 2], [w, h, depth], color, { mat, center: true, rot: [0, s.ry, 0] });
    }
  }
}

/** Stone piers with recessed window strips between them, on every side of a plan. */
export function bays(k, pts, y, h, { stone, smat = 'stone', pitch = 3.0, frac = 0.5, depth = 0.22 / k.s, glass = 'win', skip = null } = {}) {
  // pitch is in world metres, so windows keep a human size whatever the building's scale
  pitch /= k.s;
  const c = centroid(pts);
  ring(k, pts, y, h, GLOW, glass, { out: -depth, t: 0.2 / k.s, skip });
  for (let i = 0; i < pts.length; i++) {
    if (skip && skip(i)) continue;
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const s = side(a, b, c);
    const n = Math.max(1, Math.round(s.L / pitch));
    const pw = (s.L / n) * (1 - frac);
    for (let j = 0; j <= n; j++) {
      const u = -s.L / 2 + (j * s.L) / n;
      const w = j === 0 || j === n ? pw * 1.4 : pw;
      const uc = j === 0 ? u + w / 2 - pw * 0.2 : j === n ? u - w / 2 + pw * 0.2 : u;
      k.box([s.mx + s.ux * uc - s.nx * depth * 0.35, y + h / 2, s.mz + s.uz * uc - s.nz * depth * 0.35], [w, h, depth * 1.3], stone, { mat: smat, center: true, rot: [0, s.ry, 0] });
    }
  }
}

/**
 * A straight member in a facade's plane. f = a face frame from ring/loft; (u0, v0)-(u1, v1) in
 * metres across / up the face from its centre; w × d its section.
 */
export function brace(k, f, u0, v0, u1, v1, w, d, color, mat = 'metal') {
  const du = u1 - u0;
  const dv = v1 - v0;
  const len = Math.hypot(du, dv);
  const al = Math.atan2(dv, du);
  const uc = (u0 + u1) / 2;
  const vc = (v0 + v1) / 2;
  // face up-vector (leaning with the panel)
  const vx = Math.sin(f.th) * f.nx;
  const vy = Math.cos(f.th);
  const vz = Math.sin(f.th) * f.nz;
  const o = d / 2 + 0.02;
  const x = f.mx + f.ux * uc + vx * vc + f.nx * (o + 0.01) * Math.cos(f.th);
  const y = f.y + vy * vc;
  const z = f.mz + f.uz * uc + vz * vc + f.nz * (o + 0.01) * Math.cos(f.th);
  k.box([x, y, z], [len, w, d], color, { mat, center: true, rot: [f.th, f.ry, al] });
}

/** A red aircraft light. */
export function beacon(k, x, y, z, r = 0.35) {
  k.box([x, y, z], [r * 0.25 / k.s, r * 0.25 / k.s, r * 0.25 / k.s], '#ff3b30', { mat: 'blink', center: true });
}

/** A logo face (model space, world metres) on face frame f, centred u across and at height y. */
export function logoAt(k, f, y, logo, aspect, maxW, maxH, u = 0, off = 0.12) {
  let w = maxW;
  let h = w / aspect;
  if (h > maxH) {
    h = maxH;
    w = h * aspect;
  }
  const s = k.s;
  // the frame sits mid-panel: step out half the panel's thickness, then off (world m) proud of it
  const o = (f.t || 0) / 2 + off / s;
  return { x: (f.mx + f.ux * u + f.nx * o) * s, y: k.Y(y), z: (f.mz + f.uz * u + f.nz * o) * s, ry: f.ry, w: w * s, h: h * s, logo };
}

// ------------------------------------------------------------------------------------ colours

const LIME = '#dccbab';
const BRICK_W = '#e4dfd3';
const TERRA = '#e2d4b6';
const ALU = '#c3c8cc';
const BLACK = '#1d2024';
const BRONZE = '#4e3d2c';
const STEEL = '#cfd3d6';
const WHITE = '#eceae4';
const ROOF_GLASS = '#5d7286';
const COPPER = '#6c9a86';
const GRANITE_R = '#5b302a';

const parapet = (k, pts, y, c = ALU, mat = 'metal', h = 1.5) => ring(k, pts, y, h, c, mat);

// ------------------------------------------------------------------------------------- towers
// Each: { w, d, h: real footprint (x, z) and full height (m), build(k) }.

export const ICONS = {
  // Empire State Building, New York (1931): 5-storey base on the full lot, setbacks at the 6th,
  // 21st, 25th and 30th floors, then the shaft with its recessed corners to the 81st, the 86th-
  // floor observatory, the lit crown and the mooring mast and antenna. Limestone with aluminium
  // window strips.
  empire: {
    w: 129, d: 57, h: 443,
    build(k) {
      const B = (pts, y, h, o = {}) => bays(k, pts, y, h, { stone: LIME, ...o });
      B(rect(129, 57), 0, 25, { pitch: 3 });
      cap(k, rect(129, 57), 25, 1, LIME, 'stone');
      B(rect(108, 50, 0, -2), 26, 56);
      cap(k, rect(108, 50, 0, -2), 82, 1, LIME, 'stone');
      B(rect(86, 46, 0, -3), 83, 18);
      cap(k, rect(86, 46, 0, -3), 101, 1, LIME, 'stone');
      B(rect(68, 44, 0, -4), 102, 22);
      cap(k, rect(68, 44, 0, -4), 124, 1, LIME, 'stone');
      // the shaft: a cross plan (recessed corners)
      B(rect(58, 30, 0, -4), 125, 195);
      B(rect(38, 42, 0, -4), 125, 195);
      cap(k, rect(58, 30, 0, -4), 320, 1, LIME, 'stone');
      cap(k, rect(38, 42, 0, -4), 320, 1, LIME, 'stone');
      B(rect(44, 28, 0, -4), 321, 24);
      B(rect(30, 36, 0, -4), 321, 24);
      cap(k, rect(44, 36, 0, -4), 345, 1, LIME, 'stone');
      // 86th floor observatory: dark glazing behind a parapet
      ring(k, rect(34, 30, 0, -4), 346, 5, '#2c3238', 'metal');
      ring(k, rect(36, 32, 0, -4), 346, 1.6, LIME, 'stone');
      cap(k, rect(34, 30, 0, -4), 351, 1, LIME, 'stone');
      // the crown: stepped, with tall aluminium-framed windows, lit at night
      B(rect(28, 24, 0, -4), 352, 18, { pitch: 1.6, frac: 0.55 });
      cap(k, rect(28, 24, 0, -4), 370, 1, LIME, 'stone');
      B(rect(20, 18, 0, -4), 371, 10, { pitch: 1.4, frac: 0.55 });
      cap(k, rect(20, 18, 0, -4), 381, 1, LIME, 'stone');
      // mooring mast and antenna
      k.cyl([0, 382, -4], [13, 12, 13], LIME, { seg: 8, mat: 'stone' });
      k.cyl([0, 394, -4], [10, 8, 10], STEEL, { seg: 16, mat: 'shiny' });
      k.cyl([0, 402, -4], [6, 6, 6], STEEL, { seg: 16, mat: 'shiny' });
      k.cyl([0, 408, -4], [2, 34, 2], '#d8d8d8', { seg: 8, mat: 'metal' });
      beacon(k, 0, 442, -4);
    },
  },

  // Transamerica Pyramid, San Francisco (1972): a four-sided pyramid of white quartz precast with
  // rows of punched windows, two "wings" carrying the lifts and stairs rising from the 29th floor
  // on the east and west faces, and an aluminium-clad spire.
  transamerica: {
    w: 53, d: 53, h: 260,
    build(k) {
      const H = 212;
      const half = (t) => 26.5 * (1 - 0.82 * t);
      loft(k, (t) => rect(half(t) * 2, half(t) * 2), 0, H, 16, WHITE, 'concrete', {
        each: (f) => {
          // rows of windows: a glazed strip per storey band set into the precast
          const rows = Math.max(1, Math.round((f.slant * k.s) / STOREY));
          for (let r = 0; r < rows; r++) {
            const v = -f.slant / 2 + ((r + 0.5) * f.slant) / rows;
            // deep enough to stand ~10 cm proud of the precast (closer than that and they z-fight)
            brace(k, f, -f.L * 0.46, v, f.L * 0.46, v, f.slant / rows * 0.48, 0.24 / k.s, GLOW, 'win');
          }
        },
      });
      cap(k, rect(half(1) * 2, half(1) * 2), H, 1, WHITE, 'concrete');
      // wings: east and west, from the 29th floor up past the top of the pyramid
      for (const sx of [-1, 1]) {
        loft(k, (t) => {
          const y = 108 + t * 120;
          const hx = Math.max(half(Math.min(y / H, 1)), 4) - 2;
          return rect(12, 18, sx * (hx + 4), 0);
        }, 108, 228, 6, WHITE, 'concrete');
        k.box([sx * (half(1) + 2), 228, 0], [12 / 1, 1, 18], WHITE, { mat: 'concrete' });
      }
      k.pyramid([0, H, 0], [half(1) * 2 * 0.98, 48, half(1) * 2 * 0.98], STEEL, { mat: 'metal' });
      beacon(k, 0, 260, 0);
    },
  },

  // Willis (Sears) Tower, Chicago (1974): nine 75-ft square tubes in a 3 × 3 bundle, dropping off
  // at the 50th, 66th and 90th floors, black aluminium and bronze glass, black louvred belts at the
  // mechanical floors, and two white antennas.
  willis: {
    w: 68.6, d: 68.6, h: 527,
    build(k) {
      const T = 22.86;
      // heights of each tube [col x, row z] (top two are the centre and west-centre)
      const H = { '-1,-1': 270, '1,1': 270, '1,-1': 330, '-1,1': 330, '0,-1': 412, '1,0': 412, '0,1': 412, '0,0': 442, '-1,0': 442 };
      for (const [key, h] of Object.entries(H)) {
        const [ix, iz] = key.split(',').map(Number);
        const pts = rect(T, T, ix * T, iz * T);
        // panels stop just short of the corners: the tubes share facade planes, so a panel that ran
        // on would lie in its neighbour's plane, and one that ended flush would show its end there
        ring(k, pts, 0, h, GLOW, 'curtain', { ext: -0.08 / k.s });
        vfins(k, pts, 0, h, 4.6, BLACK, { depth: 0.35 / k.s, w: 0.14 / k.s });
        for (const yb of [116, 260, 362, 434]) if (yb < h - 4) ring(k, pts, yb, 10, BLACK, 'metal', { out: 0.1 / k.s });
        ring(k, pts, h - 6, 6, BLACK, 'metal', { out: 0.1 / k.s });
        cap(k, pts, h, 1, '#33363a', 'concrete', 4);
      }
      for (const [x, h] of [[-T * 0.6, 85], [T * 0.4, 75]]) {
        k.cyl([x, 442, 0], [3, h, 3], WHITE, { seg: 8, mat: 'metal' });
        beacon(k, x, 442 + h, 0);
      }
    },
  },

  // John Hancock Center, Chicago (1969): a tapering black box braced by giant X's on every face,
  // with two antennas.
  hancock: {
    w: 80, d: 50, h: 457,
    build(k) {
      const H = 344;
      const plan = (t) => rect(80 - 31 * t, 50 - 20 * t);
      const faces = [];
      // glass in storey bands (one panel the full height would stick out at the top corners and
      // fall short at the bottom ones); the bracing and mullions follow the tapering faces
      loft(k, plan, 0, H, 40, GLOW, 'curtain');
      loft(k, plan, 0, H, 1, null, null, { each: (f) => faces.push(f) });
      cap(k, plan(1), H, 1.5, BLACK, 'metal');
      const X = 5;
      for (const f of faces) {
        const wide = Math.abs(f.nz) > 0.5;
        const w0 = wide ? 80 : 50;
        const w1 = wide ? 49 : 30;
        const half = (v) => (w0 + (w1 - w0) * ((v + f.slant / 2) / f.slant)) / 2 - 0.8;
        const sh = f.slant / X;
        const m = Math.max(2, Math.round((w0 * k.s) / 3.0));
        for (let i = 1; i < m; i++) {
          const fr = -1 + (2 * i) / m;
          brace(k, f, fr * half(-f.slant / 2), -f.slant / 2, fr * half(f.slant / 2), f.slant / 2, 0.12 / k.s, 0.2 / k.s, BLACK);
        }
        for (let i = 0; i < X; i++) {
          const v0 = -f.slant / 2 + i * sh;
          const v1 = v0 + sh;
          brace(k, f, -half(v0), v0, half(v1), v1, 1.6, 1.4, BLACK);
          brace(k, f, half(v0), v0, -half(v1), v1, 1.6, 1.4, BLACK);
          brace(k, f, -half(v0), v0, half(v0), v0, 1.6, 1.4, BLACK);
        }
        brace(k, f, -half(f.slant / 2), f.slant / 2, half(f.slant / 2), f.slant / 2, 1.6, 1.4, BLACK);
        for (const sgn of [-1, 1]) brace(k, f, sgn * (half(-f.slant / 2) + 0.5), -f.slant / 2, sgn * (half(f.slant / 2) + 0.5), f.slant / 2, 1.8, 1.6, BLACK);
      }
      for (const [x, h] of [[-8, 113], [8, 100]]) {
        k.cyl([x, H, 0], [2.4, h, 2.4], WHITE, { seg: 8, mat: 'metal' });
        beacon(k, x, H + h, 0);
      }
    },
  },

  // 30 Rockefeller Plaza, New York (1933): a slender limestone slab, its narrow face to the
  // plaza, stepped back on the sides in a series of wings; recessed window strips throughout.
  rockefeller: {
    w: 58, d: 100, h: 259,
    build(k) {
      const B = (pts, y, h) => bays(k, pts, y, h, { stone: LIME });
      const step = (w, d, cz, y, h) => {
        B(rect(w, d, 0, cz), y, h);
        cap(k, rect(w, d, 0, cz), y + h, 1, LIME, 'stone');
      };
      step(58, 100, 0, 0, 40); // low wings
      step(46, 88, -4, 40, 50);
      step(38, 80, -6, 90, 55);
      step(31, 72, -6, 145, 66);
      step(31, 52, -2, 211, 26);
      step(24, 40, 0, 237, 16);
      ring(k, rect(20, 30), 253, 6, LIME, 'stone');
      cap(k, rect(20, 30), 259, 0.6, '#9a9a96');
    },
  },

  // Citigroup Center, New York (1977): a square aluminium-and-glass tower in horizontal bands,
  // lifted 35 m on four columns at the middle of each side (the corners float), crowned by a
  // roof sloping 45° to the south.
  citigroup: {
    w: 48, d: 48, h: 279,
    build(k) {
      const S = 48;
      // stilts and the core
      for (const [x, z] of [[0, 21], [0, -21], [21, 0], [-21, 0]]) k.box([x, 0, z], [x ? 6 : 7, 35, x ? 7 : 6], ALU, { mat: 'metal' });
      k.box([0, 0, 0], [18, 35, 18], '#9ea7ad', { mat: 'concrete' });
      k.box([0, 34, 0], [S, 2, S], ALU, { mat: 'metal' });
      const top = 236;
      ring(k, rect(S, S), 36, top - 36, GLOW, 'curtain');
      // aluminium spandrel bands: about half of each storey
      const fl = Math.max(1, Math.round(((top - 36) * k.s) / STOREY));
      fins(k, rect(S, S), 36, fl, (top - 36) / fl, ALU, { th: ((top - 36) / fl) * 0.42, depth: 0.2 / k.s, mat: 'metal' });
      // the 45° crown: side walls rise to the slope, the slope faces +z
      const ch = S; // a 45° roof over the full depth
      k.wedge([0, top, 0], [S, ch, S], ALU, { mat: 'metal' });
      // lit slatted crown face (lit after dark)
      const L = Math.hypot(S, ch);
      k.box([0, top + ch / 2, 0.4], [S - 2, L * 0.97, 0.6], '#9aa3aa', { mat: 'metal', center: true, rot: [-Math.PI / 4, 0, 0] });
    },
  },

  // Shanghai Tower (2015): a rounded-triangle plan with a notch at one corner, twisting 120° and
  // tapering as it climbs; nine zones each marked by a white band; the skin rises past the roof.
  shanghaiTower: {
    w: 74, d: 74, h: 632,
    build(k) {
      const base = (R) => {
        const pts = [];
        const n = 7;
        for (let c = 0; c < 3; c++) {
          const a0 = (c * Math.PI * 2) / 3;
          for (let i = 0; i < n; i++) {
            const a = a0 - 0.62 + (i / (n - 1)) * 1.24;
            const r = R * (0.86 + 0.14 * Math.cos(((i / (n - 1)) * 2 - 1) * 1.6));
            pts.push([Math.cos(a) * r, Math.sin(a) * r]);
          }
          if (c === 0) pts.push([Math.cos(a0 + 1.05) * R * 0.62, Math.sin(a0 + 1.05) * R * 0.62]); // the notch
          else pts.push([Math.cos(a0 + 1.05) * R * 0.7, Math.sin(a0 + 1.05) * R * 0.7]);
        }
        return pts;
      };
      const H = 580;
      const plan = (t) => rotP(base(38 * (1 - 0.42 * t)), -(t * Math.PI * 2) / 3 + Math.PI / 2);
      const N = 36;
      loft(k, plan, 0, H, N, GLOW, 'curtain', {
        pick: (i) => (i % 4 === 3 ? { color: WHITE, mat: 'metal' } : { color: GLOW, mat: 'curtain' }),
      });
      cap(k, plan(1), H - 6, 1, '#c8ccd0', 'concrete');
      // the sloping crown fin rising above the roof
      loft(k, (t) => scaleP(plan(1), 1 - 0.5 * t), H, 632, 4, '#dfe4e8', 'metal', { t: 0.15 / k.s });
    },
  },

  // Jin Mao Tower, Shanghai (1999): a pagoda of 16 diminishing segments (each an eighth shorter
  // than the one below) on a notched square plan, silver aluminium fins over glass, a stepped
  // crown and spire.
  jinMao: {
    w: 54, d: 54, h: 421,
    build(k) {
      let y = 0;
      let w = 54;
      let h = 48;
      for (let i = 0; i < 13; i++) {
        const pts = chamf(w, w, w * 0.2);
        ring(k, pts, y, h, GLOW, 'curtain');
        vfins(k, pts, y, h, 3.6, ALU, { depth: 0.22 / k.s, w: 0.12 / k.s });
        ring(k, chamf(w + 1.4, w + 1.4, w * 0.2), y + h - 1.2, 1.2, ALU, 'metal'); // the flared ledge
        y += h;
        h *= 0.875;
        w *= 0.955;
      }
      // the crown: rapid steps, then spire
      for (let i = 0; i < 5; i++) {
        const ww = w * (0.92 - i * 0.14);
        const pts = chamf(ww, ww, ww * 0.22);
        ring(k, pts, y, 7, GLOW, 'curtain');
        vfins(k, pts, y, 7, 3.6, ALU, { depth: 0.22 / k.s, w: 0.1 / k.s });
        ring(k, chamf(ww + 1.2, ww + 1.2, ww * 0.22), y + 6, 1, ALU, 'metal');
        y += 7;
      }
      cap(k, chamf(w * 0.36, w * 0.36, w * 0.08), y, 1, ALU, 'metal');
      k.cone([0, y, 0], [5, 421 - y, 5], ALU, { seg: 8, mat: 'metal' });
      beacon(k, 0, 421, 0);
    },
  },

  // Bank of China Tower, Hong Kong (1990): a square cut on its diagonals into four triangular
  // shafts that stop at different heights under sloping glass roofs, white X-bracing over the
  // glass in great diamonds, and two masts.
  bankOfChina: {
    w: 52, d: 52, h: 367,
    build(k) {
      const h = 26;
      const C = [[-h, h], [h, h], [h, -h], [-h, -h]];
      const tops = [120, 195, 250, 305]; // front, right, back, left quadrants
      for (let q = 0; q < 4; q++) {
        const A = C[q];
        const B = C[(q + 1) % 4];
        const tri = [[0, 0], A, B];
        const top = tops[q];
        const faces = ring(k, tri, 0, top, GLOW, 'curtain');
        // diamonds of white bracing on the outer face
        const f = faces[1];
        const mod = 52;
        const n = Math.floor(top / mod);
        for (let i = 0; i < n; i++) {
          const v0 = -top / 2 + i * mod;
          brace(k, f, -26, v0, 26, v0 + mod, 1.8, 1.4, WHITE);
          brace(k, f, 26, v0, -26, v0 + mod, 1.8, 1.4, WHITE);
          brace(k, f, -26, v0, 26, v0, 1.8, 1.4, WHITE);
        }
        for (const sx of [-26, 26]) brace(k, f, sx, -top / 2, sx, top / 2, 2.2, 1.6, WHITE);
        // the sloping glass roof, rising from the outer edge to the centre: the corner of a box cut
        // off by the slope (square panels would stick out past a triangular face)
        const [a, bb] = A[0] * B[1] - A[1] * B[0] > 0 ? [A, B] : [B, A]; // local +x along a, +z along bb
        k.corner([(A[0] + B[0]) / 2, top, (A[1] + B[1]) / 2], [Math.hypot(...a), 38, Math.hypot(...bb)], ROOF_GLASS, { mat: 'shiny', rot: [0, Math.atan2(-a[1], a[0]), 0] });
      }
      for (const x of [-4, 4]) {
        k.cyl([x, 305 + 30, 0], [1.6, 367 - 335, 1.6], WHITE, { seg: 8, mat: 'metal' });
        beacon(k, x, 367, 0);
      }
    },
  },

  // 30 St Mary Axe (the Gherkin), London (2004): a circular tower swelling to its widest at the
  // 16th floor and closing to a glass lens, with six dark spiralling light wells.
  gherkin: {
    w: 56, d: 56, h: 180,
    build(k) {
      const H = 172;
      const r = (y) => (y < 62 ? 24.5 + 3.6 * Math.sin((y / 62) * Math.PI / 2) : 28.1 * Math.cos(((y - 62) / (H - 62)) * Math.PI * 0.43));
      const N = 24;
      const bands = 22;
      loft(k, (t) => ngon(N, r(t * H), r(t * H), (t * Math.PI) / 3), 0, H, bands, GLOW, 'curtain', {
        pick: (i, j) => ((j + i) % 4 === 0 ? { color: '#1f2a33', mat: 'metal' } : { color: GLOW, mat: 'curtain' }),
      });
      const rt = r(H);
      k.dome([0, H, 0], [rt * 2, rt * 1.6, rt * 2], '#2d3a44', { mat: 'curtain' });
    },
  },

  // The Shard, London (2012): eight sloping glass shards forming an irregular pyramid, splitting
  // apart at the top into a fractured spire.
  shard: {
    w: 60, d: 48, h: 310,
    build(k) {
      const base = [[-24, 24], [10, 24], [30, 6], [30, -10], [12, -24], [-20, -24], [-30, -8], [-30, 10]];
      const apex = [2, 0];
      const H = 280;
      const plan = (t) => base.map(([x, z]) => [x + (apex[0] - x) * t * 0.92, z + (apex[1] - z) * t * 0.92]);
      loft(k, plan, 0, H, 14, GLOW, 'curtain', { ext: -0.35 / k.s });
      cap(k, plan(1), H - 4, 1, '#8d969c', 'metal', 4);
      // the shards run on past the roof by different amounts
      const P = plan(1);
      for (let j = 0; j < P.length; j++) {
        const a = P[j];
        const b = P[(j + 1) % P.length];
        const extra = 14 + ((j * 7) % 5) * 4;
        loft(k, (t) => [[a[0] + (apex[0] - a[0]) * t * 0.5, a[1] + (apex[1] - a[1]) * t * 0.5], [b[0] + (apex[0] - b[0]) * t * 0.5, b[1] + (apex[1] - b[1]) * t * 0.5]], H, H + extra, 2, '#a9b7c0', 'metal', { t: 0.12 / k.s });
      }
      k.cyl([apex[0], H, apex[1]], [2, 30, 2], '#a9b7c0', { seg: 6, mat: 'metal' });
    },
  },

  // Taipei 101 (2004): a tapering base section, then eight flaring 8-storey segments like a stack
  // of bowls on a notched square plan, green-blue glass, and a spire.
  taipei101: {
    w: 50, d: 50, h: 508,
    build(k) {
      const sq = (w) => chamf(w, w, w * 0.14);
      // base section: 25 storeys tapering in
      loft(k, (t) => sq(50 - 8 * t), 0, 100, 4, GLOW, 'curtain');
      ring(k, sq(44), 99, 2, '#8fa79f', 'metal');
      let y = 101;
      for (let i = 0; i < 8; i++) {
        loft(k, (t) => sq(38 + 8 * t), y, y + 33, 2, GLOW, 'curtain');
        ring(k, sq(47), y + 32, 1.4, '#8fa79f', 'metal');
        // ruyi-style corner ornaments
        y += 33;
      }
      loft(k, (t) => sq(30 - 6 * t), y, y + 28, 2, GLOW, 'curtain');
      cap(k, sq(24), y + 28, 1, '#8fa79f', 'metal');
      y += 29;
      k.cyl([0, y, 0], [10, 10, 10], '#8fa79f', { seg: 8, mat: 'metal' });
      k.cyl([0, y + 10, 0], [6, 10, 6], '#8fa79f', { seg: 8, mat: 'metal' });
      k.cone([0, y + 20, 0], [3.5, 508 - y - 20, 3.5], STEEL, { seg: 8, mat: 'metal' });
      beacon(k, 0, 508, 0);
    },
  },

  // Petronas Tower, Kuala Lumpur (1998): an eight-pointed star plan with lobes between its points,
  // stainless-steel sunshade bands over ribbon glazing, setbacks near the top, and a pinnacle.
  petronas: {
    w: 58, d: 58, h: 452,
    build(k) {
      const star = (R) => ngon(32, R, R, 0, 0, 0, (a) => 0.9 + 0.1 * Math.cos(a * 16));
      const tiers = [[0, 260, 29], [260, 300, 26], [300, 330, 23], [330, 345, 20], [345, 356, 17], [356, 366, 14]];
      for (const [y0, y1, R] of tiers) {
        const pts = star(R);
        ring(k, pts, y0, y1 - y0, GLOW, 'curtain', { ext: 0 });
        const fl = Math.max(1, Math.round(((y1 - y0) * k.s) / STOREY));
        for (let f = 0; f < fl; f++) k.cyl([0, y0 + (f + 0.6) * ((y1 - y0) / fl), 0], [R * 2 * 0.99 + 0.6, 1.6, R * 2 * 0.99 + 0.6], STEEL, { seg: 32, mat: 'shiny' });
        cap(k, pts, y1, 1, STEEL, 'metal');
      }
      // pinnacle: drums, a ring of spheres, the mast
      k.cyl([0, 367, 0], [16, 10, 16], STEEL, { seg: 16, mat: 'shiny' });
      k.cyl([0, 377, 0], [10, 8, 10], STEEL, { seg: 16, mat: 'shiny' });
      k.sphere([0, 390, 0], [7, 7, 7], STEEL, { mat: 'shiny' });
      k.cyl([0, 394, 0], [2.4, 58, 2.4], STEEL, { seg: 8, mat: 'metal' });
      beacon(k, 0, 452, 0);
    },
  },

  // 555 California Street, San Francisco (1969): carnelian granite in sawtooth bay windows on
  // every face, rising to an irregular zigzag of setbacks at the top.
  california555: {
    w: 60, d: 42, h: 237,
    build(k) {
      const saw = (w, d, n, depth, cx = 0) => {
        const pts = [];
        const hw = w / 2;
        const hd = d / 2;
        const edge = (ax, az, bx, bz, nx, nz, m) => {
          for (let i = 0; i < m; i++) {
            const t0 = i / m;
            const t1 = (i + 0.5) / m;
            pts.push([ax + (bx - ax) * t0, az + (bz - az) * t0]);
            pts.push([ax + (bx - ax) * t1 + nx * depth, az + (bz - az) * t1 + nz * depth]);
          }
        };
        edge(cx - hw, hd, cx + hw, hd, 0, 1, n);
        edge(cx + hw, hd, cx + hw, -hd, 1, 0, Math.round(n * d / w));
        edge(cx + hw, -hd, cx - hw, -hd, 0, -1, n);
        edge(cx - hw, -hd, cx - hw, hd, -1, 0, Math.round(n * d / w));
        return pts;
      };
      const body = (w, d, cx, y0, y1) => {
        const pts = saw(w, d, Math.round(w / 7.5), 1.8, cx);
        const c = centroid(pts);
        // granite at every bay point, glass between
        ring(k, pts, y0, y1 - y0, GLOW, 'win', { t: 0.2 / k.s, out: -0.2 });
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          void c;
          k.box([p[0], y0, p[1]], [1.6, y1 - y0, 1.6], GRANITE_R, { mat: 'stone', rot: [0, Math.PI / 4, 0] });
        }
        fins(k, rect(w + 3.6, d + 3.6, cx), y0, Math.max(1, Math.round(((y1 - y0) * k.s) / STOREY)), (y1 - y0) / Math.max(1, Math.round(((y1 - y0) * k.s) / STOREY)), GRANITE_R, { th: 1.2, depth: 0.15 / k.s, mat: 'stone' });
        cap(k, rect(w, d, cx), y1, 1, GRANITE_R, 'stone');
      };
      body(60, 42, 0, 0, 205);
      body(40, 30, -8, 205, 222);
      body(20, 22, 14, 205, 230);
      body(18, 18, -16, 222, 237);
    },
  },

  // 56 Leonard, New York (2017): "Jenga" — stacked glass floors cantilevering out at random,
  // more and more irregular towards the top.
  leonard56: {
    w: 38, d: 38, h: 250,
    build(k) {
      let y = 0;
      let i = 0;
      const r = (n) => (Math.sin(n * 12.9898) * 43758.5453) % 1;
      while (y < 248) {
        const fh = ((i < 3 ? 2 : 1 + Math.round(Math.abs(r(i)))) * STOREY) / k.s;
        const jitter = Math.min(1, y / 120);
        const w = 30 + Math.abs(r(i + 0.3)) * 8 * jitter;
        const d = 30 + Math.abs(r(i + 0.7)) * 8 * jitter;
        const ox = r(i + 0.1) * 5 * jitter;
        const oz = r(i + 0.5) * 5 * jitter;
        const top = 248 - y;
        const sc = top < 40 ? 0.6 + top / 100 : 1;
        const pts = rect(w * sc, d * sc, ox, oz);
        ring(k, pts, y, fh, GLOW, 'curtain');
        ring(k, pts, y + fh - 0.9, 0.9, WHITE, 'concrete', { out: 0.15 / k.s });
        cap(k, pts, y + fh - 0.2, 0.2, WHITE);
        y += fh;
        i++;
      }
    },
  },

  // Lipstick Building (885 Third Avenue), New York (1986): an elliptical tower in three
  // telescoping tiers stepped back at the front, bands of red granite and ribbon windows.
  lipstick: {
    w: 50, d: 34, h: 138,
    build(k) {
      const tiers = [[0, 86, 50, 34, 0], [86, 116, 44, 29, -2.5], [116, 138, 38, 24, -5]];
      for (const [y0, y1, a, b, cz] of tiers) {
        const pts = ngon(24, a / 2, b / 2, 0, 0, cz);
        ring(k, pts, y0, y1 - y0, GLOW, 'curtain', { ext: 0 });
        const fl = Math.max(1, Math.round(((y1 - y0) * k.s) / STOREY));
        for (let f = 0; f < fl; f++) k.cyl([0, y0 + f * ((y1 - y0) / fl), cz], [a + 0.5, ((y1 - y0) / fl) * 0.48, b + 0.5], GRANITE_R, { seg: 32, mat: 'stone' });
        k.cyl([0, y1 - 0.6, cz], [a + 0.6, 1.2, b + 0.6], GRANITE_R, { seg: 32, mat: 'stone' });
      }
    },
  },

  // 111 West 57th Street (Steinway Tower), New York (2021): the most slender skyscraper on earth,
  // 1:24; terracotta and bronze piers on its narrow faces, a flat glass north face, and the south
  // face feathering back in setbacks towards the top.
  steinway: {
    w: 60, d: 18, h: 435,
    build(k) {
      const H = 435;
      // south (+z) face steps back in 10 setbacks over the top 40%
      const steps = 10;
      const y0 = H * 0.55;
      ring(k, rect(60, 18), 0, y0, GLOW, 'win', { skip: (i) => i === 1 || i === 3 });
      for (let i = 0; i < steps; i++) {
        const ya = y0 + ((H - y0) * i) / steps;
        const yb = y0 + ((H - y0) * (i + 1)) / steps;
        const d = 18 * (1 - (i + 1) / (steps + 2));
        const pts = rect(60, d, 0, -9 + d / 2);
        ring(k, pts, ya, yb - ya, GLOW, 'curtain', { skip: (j) => j === 1 || j === 3 });
        cap(k, rect(60.6, d + 0.6, 0, -9 + d / 2), yb - 0.5, 0.5, TERRA, 'stone', 4); // a sill just proud of the glass
      }
      // the narrow east and west faces: terracotta piers with bronze between
      for (const sx of [-1, 1]) {
        const x = sx * 30;
        for (let i = 0; i < steps + 1; i++) {
          const ya = i === 0 ? 0 : y0 + ((H - y0) * (i - 1)) / steps;
          const yb = i === 0 ? y0 : y0 + ((H - y0) * i) / steps;
          const d = i === 0 ? 18 : 18 * (1 - i / (steps + 2));
          const zc = -9 + d / 2;
          k.box([x, ya, zc], [0.6, yb - ya, d], BRONZE, { mat: 'metal' });
          const n = Math.max(1, Math.round(d / 3));
          for (let j = 0; j <= n; j++) k.box([x + sx * 0.3, ya, -9 + (j * d) / n], [0.9, yb - ya, 0.9], TERRA, { mat: 'stone' });
        }
      }
      // north (−z) glass is in the ring; on the long faces, terracotta piers every 6 m
      vfins(k, rect(60, 18), 0, y0, 6, TERRA, { depth: 0.3 / k.s, w: 0.4 / k.s, mat: 'stone' });
      cap(k, rect(60, 18 * (1 / (steps + 2)) + 0.1, 0, -9 + 18 / (steps + 2) / 2), H, 1, TERRA, 'stone', 2);
    },
  },

  // Flatiron Building, New York (1902): a 22-storey wedge of rusticated limestone and terracotta
  // on its triangular lot, rounded at the prow, with a deep cornice.
  flatiron: {
    w: 26, d: 52, h: 87,
    build(k) {
      const pts = [[-13, -26], [13, -26], [-7.5, 24], [-8.8, 25.6], [-10.2, 25.8], [-11.3, 25]];
      const B = (y, h, pitch) => bays(k, pts, y, h, { stone: TERRA, pitch, frac: 0.5 });
      B(0, 18, 2.4);
      ring(k, pts, 17.5, 1.5, TERRA, 'stone', { out: 0.3 / k.s });
      B(19, 56, 1.9);
      ring(k, pts, 74.5, 1.5, TERRA, 'stone', { out: 0.3 / k.s });
      B(76, 8, 1.9);
      ring(k, pts, 84, 3, TERRA, 'stone', { out: 0.9 / k.s }); // cornice
      cap(k, pts, 87, 0.4, '#8f8a80');
    },
  },

  // Woolworth Building, New York (1913): a 30-storey Gothic base and a 27-storey tower over the
  // front, terracotta piers and pinnacles, ending in a copper pyramid crown with a lantern.
  woolworth: {
    w: 60, d: 46, h: 241,
    build(k) {
      const B = (pts, y, h, pitch = 1.9) => bays(k, pts, y, h, { stone: TERRA, pitch, frac: 0.5 });
      const pin = (x, y, z, s = 1) => k.cone([x, y, z], [1.6 * s, 7 * s, 1.6 * s], TERRA, { seg: 6, mat: 'stone' });
      B(rect(60, 46), 0, 112);
      ring(k, rect(61, 47), 110, 2, TERRA, 'stone');
      cap(k, rect(60, 46), 112, 1, '#8f8a80');
      for (const [x, z] of [[-30, 23], [30, 23], [-30, -23], [30, -23]]) pin(x, 112, z);
      const tw = (w, y0, y1) => {
        B(rect(w, w, 0, 10), y0, y1 - y0);
        cap(k, rect(w, w, 0, 10), y1, 1, TERRA, 'stone');
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pin((sx * w) / 2, y1, 10 + (sz * w) / 2, 0.8);
      };
      tw(26, 112, 176);
      tw(22, 176, 196);
      tw(18, 196, 208);
      k.pyramid([0, 208, 10], [18, 22, 18], COPPER, { mat: 'metal' });
      k.cyl([0, 222, 10], [6, 8, 6], COPPER, { seg: 8, mat: 'metal' });
      k.cone([0, 230, 10], [3, 11, 3], COPPER, { seg: 8, mat: 'metal' });
    },
  },

  // Seagram Building, New York (1958): a pure bronze-and-glass box set back behind its plaza,
  // continuous bronze I-beam mullions, a recessed glass lobby, and a darker band at the top.
  seagram: {
    w: 46, d: 40, h: 157,
    build(k) {
      const pts = rect(46, 26, 0, 7);
      const H = 157;
      ring(k, rect(40, 20, 0, 7), 0, 7, GLOW, 'win');
      for (let i = 0; i <= 5; i++) for (const z of [-6, 20]) k.box([-23 + i * 9.2, 0, z], [1, 7, 1], BRONZE, { mat: 'metal' });
      ring(k, pts, 7, H - 15, GLOW, 'curtain');
      vfins(k, pts, 7, H - 7, 1.4, BRONZE, { depth: 0.22 / k.s, w: 0.1 / k.s });
      fins(k, pts, 7, Math.max(1, Math.round(((H - 15) * k.s) / STOREY)), (H - 15) / Math.max(1, Math.round(((H - 15) * k.s) / STOREY)), BRONZE, { th: 0.9, depth: 0.08 / k.s });
      ring(k, pts, H - 8, 8, '#2f261d', 'metal');
      cap(k, pts, H, 0.6, BRONZE, 'metal');
      // the rear spine and wings (the spine stands clear of the wings' rear wall and its mullions:
      // in one plane the two walls of windows would flicker through each other)
      const spine = rect(26, 16, 0, -14);
      ring(k, spine, 0, H - 12, GLOW, 'curtain');
      vfins(k, spine, 0, H - 12, 1.4, BRONZE, { depth: 0.22 / k.s, w: 0.1 / k.s });
      cap(k, spine, H - 12, 0.6, BRONZE, 'metal');
      ring(k, rect(46, 14, 0, -13), 0, 36, GLOW, 'curtain');
      vfins(k, rect(46, 14, 0, -13), 0, 36, 1.4, BRONZE, { depth: 0.22 / k.s, w: 0.1 / k.s });
      cap(k, rect(46, 14, 0, -13), 36, 0.6, BRONZE, 'metal');
    },
  },
};

const DOWNTOWN = ['flatiron', 'woolworth', 'seagram'];
const SKYLINE = ['empire', 'transamerica', 'willis', 'hancock', 'rockefeller', 'citigroup', 'shanghaiTower', 'jinMao', 'bankOfChina', 'gherkin', 'shard', 'taipei101', 'petronas', 'california555', 'leonard56', 'lipstick', 'steinway'];

/** Scale that fits icon I on a w × d lot under hMax (a little overhang onto the lot's apron is fine). */
export function fitScale(I, w, d, hMax) {
  return Math.min((w + 3) / I.w, (d + 3) / I.d, hMax / I.h);
}

/**
 * Give each tower lot its own real skyscraper: the downtown lots take the old low-rise classics,
 * the skyline the rest, the tallest on the lots that let them stand tallest.
 */
export function assignIcons(towers) {
  const down = towers.filter((l) => l.district !== 'skyline');
  const sky = towers.filter((l) => l.district === 'skyline');
  down.forEach((l, i) => (l.icon = DOWNTOWN[i % DOWNTOWN.length]));
  const free = [...sky];
  const order = [...SKYLINE].sort((a, b) => ICONS[b].h - ICONS[a].h);
  for (const name of order) {
    if (!free.length) break;
    let best = 0;
    let bh = -1;
    free.forEach((l, i) => {
      const hgt = fitScale(ICONS[name], l.w, l.d, 100) * ICONS[name].h;
      if (hgt > bh) {
        bh = hgt;
        best = i;
      }
    });
    free.splice(best, 1)[0].icon = name;
  }
}

/** Build lot.icon into b (lot frame). Returns { foot, h } in world metres. */
export function buildIcon(b, lot) {
  const I = ICONS[lot.icon];
  const hMax = lot.district === 'skyline' ? 100 : 62;
  const s = fitScale(I, lot.w, lot.d, hMax);
  I.build(scaled(b, s));
  return { foot: [0, 0, Math.min(I.w * s, lot.w + 3), Math.min(I.d * s, lot.d + 3)], h: I.h * s + LOBBY_ADD, s };
}
