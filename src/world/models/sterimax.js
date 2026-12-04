// Sterimax Inc. — first internship, summer 2023 (pharma; built an IT help desk + approvals app).
// A clean white pharma office with teal window bands and fins, a lower lab wing with a rooftop
// exhaust unit, and the one strong idea: a giant coral / white capsule pill lying diagonally
// across the roof like a sculpture.
import { P } from './palette.js';

export const meta = { footprint: [12, 10], height: 11, title: 'Sterimax' };

const TEAL = '#2f9e9b';
const TEAL_D = '#237a79';
const CORAL = '#e4655a';

export function build(b) {
  // ---- plinth + plaza -------------------------------------------------------------------
  b.box([0, 0, 0], [12, 0.2, 10], P.stone);
  b.box([0, 0.2, 2.5], [11.7, 0.05, 4.85], P.cream, { mat: 'road' }); // z 0.07..4.92

  // ---- main block (2 storeys) -----------------------------------------------------------
  const MX = -1.3, MZ = -1.6, MW = 8.2, MD = 5.4, MT = 7.2;
  const front = MZ + MD / 2; // 1.1
  b.box([MX, 0.2, MZ], [MW, MT - 0.2, MD], P.white);
  // teal floor band wrapping the block
  b.box([MX, 3.6, MZ], [MW + 0.12, 0.38, MD + 0.12], TEAL);
  // parapet coping
  const pt = 0.28, ph = 0.42, ow = MW + 0.16, od = MD + 0.16;
  b.box([MX, MT, MZ + od / 2 - pt / 2], [ow, ph, pt], P.paper);
  b.box([MX, MT, MZ - od / 2 + pt / 2], [ow, ph, pt], P.paper);
  b.box([MX - ow / 2 + pt / 2, MT, MZ], [pt, ph, od - 2 * pt], P.paper);
  b.box([MX + ow / 2 - pt / 2, MT, MZ], [pt, ph, od - 2 * pt], P.paper);

  // ground floor: glazed bays either side of the entrance
  b.windows({ at: [-3.85, 0.75, front], face: '+z', cols: 3, rows: 1, w: 0.85, h: 2.2, gapX: 0.12, color: P.warmLight });
  b.windows({ at: [1.25, 0.75, front], face: '+z', cols: 3, rows: 1, w: 0.85, h: 2.2, gapX: 0.12, color: P.warmLight });
  // entrance: dark frame + double glass door
  b.box([-1.3, 0.25, front - 0.02], [2.0, 2.75, 0.1], P.charcoal);
  b.windows({ at: [-1.3, 0.3, front + 0.08], face: '+z', cols: 2, rows: 1, w: 0.82, h: 2.5, gapX: 0.1, color: P.warmLight });

  // upper floor: ribbon window band with teal fins
  b.windows({ at: [MX, 4.4, front], face: '+z', cols: 6, rows: 1, w: 1.1, h: 1.95, gapX: 0.2, color: P.coolLight });
  for (let i = 0; i < 5; i++) {
    b.box([MX - 2.6 + i * 1.3, 3.98, front + 0.2], [0.1, MT - 3.98, 0.45], TEAL_D);
  }

  // sides + back
  b.windows({ at: [MX - MW / 2, 0.75, MZ], face: '-x', cols: 3, rows: 1, w: 1.1, h: 2.2, gapX: 0.45, color: P.warmLight });
  b.windows({ at: [MX - MW / 2, 4.4, MZ], face: '-x', cols: 4, rows: 1, w: 1.0, h: 1.95, gapX: 0.2, color: P.coolLight });
  b.windows({ at: [MX + MW / 2, 4.85, MZ - 0.3], face: '+x', cols: 4, rows: 1, w: 0.95, h: 1.7, gapX: 0.2, color: P.coolLight });
  b.windows({ at: [MX, 0.75, MZ - MD / 2], face: '-z', cols: 6, rows: 2, w: 1.0, h: 2.0, gapX: 0.3, gapY: 1.65, color: P.warmLight });

  // ---- entrance canopy --------------------------------------------------------------------
  b.box([-1.3, 3.02, front + 0.9], [3.2, 0.18, 1.8], P.paper);
  b.box([-1.3, 2.97, front + 1.83], [3.2, 0.3, 0.1], TEAL);
  for (const x of [-2.7, 0.1]) b.cyl([x, 0.25, front + 1.6], [0.14, 2.77, 0.14], P.steel, { seg: 8 });

  // ---- lab wing (1 tall storey) ------------------------------------------------------------
  const WX = 4.15, WZ = -1.9, WW = 2.7, WD = 4.8, WT = 4.4;
  b.box([WX, 0.2, WZ], [WW, WT - 0.2, WD], P.stone);
  b.box([WX, 4.2, WZ], [WW + 0.14, 0.3, WD + 0.14], P.paper); // coping, top at 4.5
  b.box([WX, 3.6, WZ], [WW + 0.06, 0.38, WD + 0.06], TEAL); // band, continuous with the main one
  b.windows({ at: [WX, 0.75, WZ + WD / 2], face: '+z', cols: 2, rows: 1, w: 0.95, h: 2.55, gapX: 0.25, color: P.coolLight });
  b.windows({ at: [WX + WW / 2, 0.75, WZ], face: '+x', cols: 3, rows: 1, w: 1.0, h: 2.55, gapX: 0.4, color: P.coolLight });
  b.windows({ at: [WX, 0.75, WZ - WD / 2], face: '-z', cols: 2, rows: 1, w: 0.95, h: 2.55, gapX: 0.25, color: P.coolLight });

  // rooftop lab exhaust unit
  b.box([WX, 4.5, -2.5], [1.9, 0.9, 2.0], P.concrete);
  b.box([WX, 4.65, -1.48], [1.5, 0.55, 0.06], P.slate); // louvre
  for (const x of [WX - 0.5, WX + 0.5]) {
    b.cyl([x, 5.4, -2.9], [0.42, 1.45, 0.42], P.steel, { seg: 12 });
    b.cyl([x, 6.0, -2.9], [0.46, 0.18, 0.46], TEAL, { seg: 12 });
    b.frustum([x, 7.0, -2.9], [0.62, 0.32, 0.62], P.steel, { seg: 12, rot: [Math.PI, 0, 0], center: true });
  }

  // ---- the giant capsule pill on the roof ----------------------------------------------
  const a = 0.45; // plan angle
  const ux = -Math.cos(a), uz = Math.sin(a); // capsule +y axis after rot [0, a, PI/2]
  const Lt = 7.6, d = 2.3, dw = 2.38;
  const cx = MX + 0.05, cz = MZ + 0.1, cy = MT + 0.47 + dw / 2;
  const L = 0.7 * Lt, off = 0.15 * Lt;
  // saddles it rests on
  for (const s of [-2.2, 2.2]) {
    b.box([cx + ux * s, MT, cz + uz * s], [0.6, 0.75, 1.6], TEAL_D, { rot: [0, a, 0] });
  }
  b.capsule([cx + ux * off, cy, cz + uz * off], [d, L, d], CORAL, { rot: [0, a, Math.PI / 2], center: true });
  b.capsule([cx - ux * off, cy, cz - uz * off], [dw, L, dw], P.paper, { rot: [0, a, Math.PI / 2], center: true });
  // warm glowing seam ring where the white half slides under the coral half (reads at night)
  const sr = 0.5;
  b.torus([cx + ux * sr, cy, cz + uz * sr], [2.52, 2.52, 0.16], P.warmLight, { rot: [0, a - Math.PI / 2, 0], center: true, mat: 'lit' });

  // ---- plaza details -----------------------------------------------------------------------
  // tree, front-left
  b.cyl([-4.9, 0.25, 3.7], [0.24, 1.5, 0.24], P.trunk, { seg: 8 });
  b.sphere([-4.9, 1.3, 3.7], [1.9, 2.0, 1.9], P.leaf, { mat: 'leaf' });
  // bare branches (hidden inside the crown until the leaves fall)
  b.box([-4.62, 1.75, 3.7], [0.1, 0.9, 0.1], P.trunk, { center: true, rot: [0, 0, -0.55] });
  b.box([-5.17, 1.8, 3.7], [0.09, 0.8, 0.09], P.trunk, { center: true, rot: [0, 0, 0.5] });
  // planters flanking the entrance path
  for (const x of [-3.3, 0.7]) {
    b.box([x, 0.25, 3.7], [1.0, 0.55, 1.0], P.concrete);
    b.sphere([x, 0.7, 3.7], [1.05, 0.95, 1.05], P.leafDark, { mat: 'leaf' });
  }
  // low hedge planters under the ground-floor windows
  for (const x of [-3.85, 1.25]) {
    b.box([x, 0.25, front + 0.55], [2.6, 0.4, 0.55], P.concrete);
    b.box([x, 0.65, front + 0.55], [2.4, 0.35, 0.4], P.pine, { mat: 'conifer' });
  }
  // monument sign with a teal cross
  b.box([4.2, 0.25, 3.6], [2.2, 1.25, 0.35], P.paper);
  b.box([3.55, 0.48, 3.8], [0.22, 0.8, 0.06], TEAL);
  b.box([3.55, 0.77, 3.8], [0.8, 0.22, 0.06], TEAL);
  b.capsule([4.55, 0.88, 3.8], [0.3, 0.9, 0.08], CORAL, { rot: [0, 0, Math.PI / 2], center: true });
  // bench
  for (const x of [1.95, 3.25]) b.box([x, 0.25, 4.35], [0.12, 0.38, 0.5], P.charcoal);
  b.box([2.6, 0.63, 4.35], [1.8, 0.1, 0.6], P.wood);
  b.box([2.6, 0.73, 4.62], [1.8, 0.45, 0.08], P.wood);
  // path bollard lamps
  for (const x of [-2.3, -0.3]) {
    b.cyl([x, 0.25, 4.5], [0.16, 0.7, 0.16], P.charcoal, { seg: 8 });
    b.cyl([x, 0.95, 4.5], [0.2, 0.18, 0.2], P.warmLight, { seg: 8, mat: 'lit' });
  }
}
