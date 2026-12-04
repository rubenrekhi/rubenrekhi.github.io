// Contact — the radio tower at the end of the paved road, where you can reach Ruben.
// A tall four-legged lattice mast painted in red and white aviation bands, X-braced all the way
// up and tapering to a little platform with an antenna and a blinking beacon (another one blinks
// half-way up). Three microwave dishes at different heights beam out in different directions.
// At its foot: an equipment hut with a lit window, a cable bridge across to the mast, and a
// little red post box by the path, ready for your letter.
import { P } from './palette.js';

export const meta = { footprint: [6, 6], height: 22, title: 'Contact' };

const RED = '#d9483b';
const WH = '#f3efe6';
const BRACE = '#e9e4da';
const GRAVEL = '#cbc3b3';

/** A square-section bar from p0 to p1 (centre line), t thick. */
function beam(b, p0, p1, t, color, opts = {}) {
  const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  const u = d.map((v) => v / L);
  const rot = [Math.atan2(u[2], u[1]), 0, -Math.asin(u[0])];
  const c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
  return b.box(c, [t, L, t], color, { ...opts, rot, center: true });
}

export function build(b) {
  const G = 0.2;

  // ---- ground: plinth, gravel compound, the path that ends the road -----------------------------
  b.box([0, 0, 0], [6, G, 6], P.stone);
  b.box([0.7, G, -0.95], [3.6, 0.04, 3.7], GRAVEL); // compound under the mast
  b.box([0.75, G, 1.95], [1.2, 0.06, 2.1], P.cream, { mat: 'road' }); // path from the road

  // ---- the lattice mast -------------------------------------------------------------------------
  const MX = 0.7, MZ = -1.1;
  const Y0 = G + 0.3, Y1 = 19.6;
  const HW0 = 1.1, HW1 = 0.28;
  const hw = (y) => HW0 + (HW1 - HW0) * ((y - Y0) / (Y1 - Y0));
  const C = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  const pt = (k, y, s = 1) => [MX + C[k][0] * hw(y) * s, y, MZ + C[k][1] * hw(y) * s];
  // footings
  for (let k = 0; k < 4; k++) b.box([MX + C[k][0] * HW0, G, MZ + C[k][1] * HW0], [0.5, 0.3, 0.5], P.concrete);
  // sections get shorter towards the top; legs alternate red / white
  const L = [Y0, 3.9, 7.0, 9.8, 12.3, 14.6, 16.9, Y1];
  for (let i = 0; i < L.length - 1; i++) {
    const ya = L[i], yb = L[i + 1];
    const col = i % 2 === 0 ? RED : WH;
    for (let k = 0; k < 4; k++) {
      beam(b, pt(k, ya), pt(k, yb), 0.2, col);
      const n = (k + 1) % 4;
      beam(b, pt(k, ya), pt(n, yb), 0.08, BRACE);
      beam(b, pt(n, ya), pt(k, yb), 0.08, BRACE);
    }
  }
  // horizontal ring frames at a few levels (the dish mounts hang off them)
  const ring = (y) => {
    const h = hw(y);
    b.box([MX, y - 0.06, MZ + h], [2 * h, 0.12, 0.1], BRACE);
    b.box([MX, y - 0.06, MZ - h], [2 * h, 0.12, 0.1], BRACE);
    b.box([MX + h, y - 0.06, MZ], [0.1, 0.12, 2 * h], BRACE);
    b.box([MX - h, y - 0.06, MZ], [0.1, 0.12, 2 * h], BRACE);
  };
  [7.0, 9.8, 14.6].forEach(ring);

  // ---- microwave dishes at three heights, beaming three ways -----------------------------------
  const dish = (y, phi, d) => {
    const dir = [Math.sin(phi), Math.cos(phi)];
    const r = hw(y);
    const at = (o) => [MX + dir[0] * (r + o), y, MZ + dir[1] * (r + o)];
    const rot = [Math.PI / 2, phi, 0];
    b.box(at(0.12), [0.14, 0.14, 0.14], P.steel, { rot: [0, phi, 0], center: true }); // mount
    b.cyl(at(0.36), [d, 0.34, d], P.steel, { rot, center: true, seg: 16 }); // drum
    b.dome(at(0.63), [d * 0.98, 0.2, d * 0.98], WH, { rot, center: true }); // radome
  };
  // the low one, facing the road, is a big open parabolic dish: a shallow white shell with its
  // convex back to the mast, a pale reflector face ringed by a white rim, and a feed on a rod
  {
    const y = 7.0, r = hw(y), D = 1.5;
    const at = (o) => [MX, y, MZ + r + o];
    const rot = [Math.PI / 2, 0, 0]; // prim +y -> +z (towards the road)
    b.box(at(0.12), [0.14, 0.14, 0.14], P.steel, { center: true }); // mount
    b.dome(at(0.33), [D, 0.28, D], WH, { rot: [-Math.PI / 2, 0, 0], center: true }); // shell, bulging back
    b.cyl(at(0.5), [D + 0.06, 0.06, D + 0.06], WH, { rot, center: true, seg: 24 }); // rim
    b.cyl(at(0.54), [D - 0.24, 0.04, D - 0.24], P.stone, { rot, center: true, seg: 24 }); // reflector face
    b.cyl(at(0.91), [0.04, 0.7, 0.04], P.steel, { rot, center: true, seg: 6 }); // feed rod
    b.cyl(at(1.29), [0.14, 0.08, 0.14], P.charcoal, { rot, center: true, seg: 8 }); // feed horn
  }
  dish(9.8, Math.PI / 2, 0.95);
  dish(14.6, -Math.PI / 2, 0.85);

  // ---- top: platform, antenna, beacon; a mid-way beacon -----------------------------------------
  b.box([MX, Y1 - 0.05, MZ], [0.95, 0.14, 0.95], WH);
  b.cyl([MX, Y1 + 0.09, MZ], [0.14, 1.75, 0.14], P.steel, { seg: 8 });
  b.cyl([MX, Y1 + 0.6, MZ], [0.36, 0.1, 0.36], RED, { seg: 8 });
  b.sphere([MX, Y1 + 1.84, MZ], [0.45, 0.45, 0.45], P.red, { mat: 'blink' });
  for (const s of [-1, 1]) b.cyl([MX + s * 0.38, Y1 + 0.09, MZ + s * 0.38], [0.05, 0.9, 0.05], P.steel, { seg: 6 });
  for (const k of [1, 3]) {
    const m = pt(k, 10.6);
    b.sphere([m[0] + C[k][0] * 0.13, 10.6, m[2] + C[k][1] * 0.13], [0.3, 0.3, 0.3], P.red, { mat: 'blink', center: true });
  }

  // ---- equipment hut, cable bridge, post box ----------------------------------------------------
  const HX = -1.65, HZ = 1.5, HW = 2.1, HD = 1.8, HH = 2.15;
  b.box([HX, G, HZ], [HW + 0.2, 0.18, HD + 0.2], P.concrete); // pad
  b.box([HX, G + 0.18, HZ], [HW, HH, HD], P.cream);
  b.roof([HX, G + 0.18 + HH, HZ], [HW + 0.35, 0.65, HD + 0.35], P.roofSlate);
  b.windows({ at: [HX - 0.3, G + 1.05, HZ + HD / 2], face: '+z', cols: 2, rows: 1, w: 0.42, h: 0.7, gapX: 0.08, color: P.warmLight });
  b.windows({ at: [HX - HW / 2, G + 1.05, HZ + 0.25], face: '-x', cols: 1, rows: 1, w: 0.7, h: 0.6, color: P.warmLight });
  b.box([HX + 0.55, G + 0.8, HZ + HD / 2 + 0.03], [0.45, 0.6, 0.08], P.steel); // meter cabinet
  b.box([HX + HW / 2 + 0.03, G + 0.18, HZ + 0.2], [0.08, 1.85, 0.8], P.slate); // door, facing the path
  b.box([HX + HW / 2 + 0.06, G + 2.1, HZ + 0.2], [0.14, 0.12, 0.22], P.warmLight, { mat: 'lit' }); // door lamp
  b.box([HX - 0.45, G + 0.18, HZ - HD / 2 - 0.22], [0.8, 0.7, 0.44], P.stone); // AC unit
  b.cyl([HX - 0.45, G + 0.5, HZ - HD / 2 - 0.45], [0.45, 0.04, 0.45], P.charcoal, { rot: [Math.PI / 2, 0, 0], center: true, seg: 12 }); // its fan
  // cable bridge from the hut to the mast
  const BY = G + 1.95;
  const legFL = pt(0, BY);
  beam(b, [HX + HW / 2 - 0.25, BY, HZ - HD / 2], [legFL[0], BY, legFL[2]], 0.2, P.steel);
  // little red post box by the hut
  const PBX = -0.2, PBZ = 2.55;
  b.cyl([PBX, G, PBZ], [0.68, 0.12, 0.68], P.charcoal, { seg: 12 });
  b.cyl([PBX, G + 0.12, PBZ], [0.58, 1.05, 0.58], RED, { seg: 12 });
  b.dome([PBX, G + 1.17, PBZ], [0.64, 0.26, 0.64], RED);
  b.box([PBX, G + 0.84, PBZ + 0.28], [0.26, 0.05, 0.06], P.ink); // the slot
  b.box([PBX + 0.02, G + 0.875, PBZ + 0.33], [0.2, 0.025, 0.16], P.paper, { rot: [-0.4, 0, 0.12], center: true }); // a letter, half posted

  // ---- a lamp by the path and a few shrubs ------------------------------------------------------
  b.cyl([1.6, G, 2.6], [0.1, 2.0, 0.1], P.charcoal, { seg: 6 });
  b.box([1.6, G + 2.0, 2.6], [0.28, 0.22, 0.28], P.warmLight, { mat: 'lit' });
  b.box([1.6, G + 2.22, 2.6], [0.36, 0.06, 0.36], P.charcoal);
  b.box([-2.2, G, -2.55], [0.9, 0.06, 0.55], P.concrete); // gas bottle pad
  for (const x of [-2.42, -1.98]) b.capsule([x, G + 0.06, -2.55], [0.32, 1.1, 0.32], '#6f8fb0');
  for (const [x, z, s] of [[2.45, 2.3, 0.9], [-2.35, -1.4, 1.1], [2.4, -2.45, 0.8], [-1.15, -2.6, 0.7]]) {
    b.sphere([x, G, z], [s, s * 0.8, s], P.leafDark, { mat: 'leaf' });
  }
}
