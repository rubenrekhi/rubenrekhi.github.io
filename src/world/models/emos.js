// AI OS for Engineering Managers (Jul 2026) — aggregates GitHub, Linear and Slack into one
// real-time picture of what shipped, what's blocked and where risk is forming.
// An air-traffic-control tower for an engineering org: a tapered white shaft carrying a wide
// glass control cab (consoles glowing inside), a radar sweeping on the roof, and at its foot an
// operations block whose whole front is a status board of green / amber / red dashboard tiles.
// Three little dishes on the roof pull in the feeds; a windsock tells you which way the wind blows.
import { P } from './palette.js';

export const meta = { footprint: [8, 8], height: 14, title: 'AI OS for Engineering Managers' };

const WH = '#f3efe6';
const BEZEL = '#2b2e35';
const OK = '#63d68f';
const WARN = '#f6b44c';
const BAD = '#f2604f';
const CHART = '#7fd7ff';
const RADAR = '#aeb8c4';

export function build(b) {
  const G = 0.22; // plaza level

  // ---- plinth + plaza ---------------------------------------------------------------------------
  b.box([0, 0, 0], [8, G, 8], P.stone);
  b.box([-0.3, G, 3.25], [7.2, 0.04, 1.5], P.cream, { mat: 'road' }); // forecourt

  // ---- operations block with the status-board front ---------------------------------------------
  const BX0 = -3.6, BX1 = 3.0, BZ0 = -0.6, BZ1 = 2.4, BH = 3.2;
  const BXC = (BX0 + BX1) / 2, BZC = (BZ0 + BZ1) / 2;
  b.box([BXC, G, BZC], [BX1 - BX0, BH, BZ1 - BZ0], WH);
  b.box([BXC, G + BH, BZC], [BX1 - BX0 + 0.12, 0.22, BZ1 - BZ0 + 0.12], P.cream); // parapet cap
  b.box([BXC, G, BZC], [BX1 - BX0 + 0.06, 0.3, BZ1 - BZ0 + 0.06], P.warmGray); // base band

  // status board: a dark bezel with a grid of glowing tiles
  const SX = -1.0, SW = 4.6, SY = G + 0.55, SH = 2.3;
  b.box([SX, SY, BZ1 + 0.04], [SW, SH, 0.08], BEZEL);
  const TW = 0.74, TH = 0.56, GX = 0.12, GY = 0.14;
  const gx0 = SX - (5 * TW + 4 * GX) / 2 + TW / 2;
  const TZF = BZ1 + 0.1; // tile centre plane
  const tile = (c, r, col, span = 1) => {
    const w = span * TW + (span - 1) * GX;
    const x = gx0 + c * (TW + GX) + (w - TW) / 2;
    b.box([x, SY + 0.18 + r * (TH + GY), TZF], [w, TH, 0.05], col, { mat: 'lit' });
    return x;
  };
  [[OK, OK, WARN, OK, OK], [OK, BAD, OK, OK, WARN]].forEach((row, r) => row.forEach((col, c) => tile(c, r, col)));
  // top row: a burn-up chart spanning two tiles, then three more status tiles
  const cx = tile(0, 2, '#1f4f69', 2);
  [0.16, 0.26, 0.22, 0.36, 0.44].forEach((h, i) => {
    b.box([cx - 0.6 + i * 0.3, SY + 0.18 + 2 * (TH + GY) + 0.06, TZF + 0.045], [0.18, h, 0.04], CHART, { mat: 'lit' });
  });
  [OK, WARN, OK].forEach((col, i) => tile(2 + i, 2, col));
  // entrance: glass door + canopy, right of the board
  b.box([2.15, G, BZ1 + 0.03], [1.1, 2.3, 0.08], BEZEL);
  b.box([2.15, G + 0.05, BZ1 + 0.08], [0.9, 2.15, 0.06], P.warmLight, { mat: 'win' });
  b.box([2.15, G + 2.45, BZ1 + 0.45], [1.6, 0.14, 0.9], P.cream);
  // side windows
  b.windows({ at: [BX0, G + 1.1, BZC], face: '-x', cols: 2, rows: 1, w: 0.9, h: 1.1, gapX: 0.5, color: P.warmLight });
  b.windows({ at: [BX1, G + 1.1, BZC + 0.4], face: '+x', cols: 1, rows: 1, w: 1.2, h: 1.1, color: P.warmLight });
  b.windows({ at: [-2.0, G + 1.1, BZ0], face: '-z', cols: 2, rows: 1, w: 0.9, h: 1.1, gapX: 0.6, color: P.warmLight });

  // roof: three feed dishes (one per source) + a plant box
  const RT = G + BH + 0.22;
  const feeds = [
    [-3.0, P.charcoal],
    [-2.0, '#6c72d8'],
    [-1.0, '#a3557f'],
  ];
  for (const [x, col] of feeds) {
    b.cyl([x, RT, 1.4], [0.12, 0.45, 0.12], P.steel, { seg: 6 });
    b.cyl([x, RT + 0.62, 1.48], [0.75, 0.12, 0.75], WH, { rot: [0.9, 0, 0], center: true, seg: 14 });
    b.cyl([x, RT + 0.62 + 0.062, 1.48 + 0.078], [0.36, 0.06, 0.36], col, { rot: [0.9, 0, 0], center: true, seg: 10 });
  }
  b.box([-2.4, RT, -0.05], [1.6, 0.6, 0.9], P.stone);
  b.box([-2.4, RT + 0.6, -0.05], [0.7, 0.08, 0.7], P.warmGray);

  // ---- the control tower ---------------------------------------------------------------------
  const TX = 1.4, TZ = -1.7;
  const SH0 = G, SHH = 8.4; // shaft base, height
  const r0 = 1.2; // shaft base radius
  const rAt = (y) => r0 - 0.5 * r0 * ((y - SH0) / SHH);
  b.frustum([TX, SH0, TZ], [2 * r0, SHH, 2 * r0], WH, { seg: 16 });
  // a stack of slit windows up the front of the shaft
  for (const y of [4.0, 5.4, 6.8]) b.box([TX, y, TZ + rAt(y + 0.35) + 0.01], [0.3, 0.7, 0.1], P.warmLight, { mat: 'win' });
  // ...and a few round the back, so the shaft isn't blank from behind
  for (const y of [4.7, 6.1]) b.box([TX, y, TZ - rAt(y + 0.35) - 0.01], [0.3, 0.7, 0.1], P.warmLight, { mat: 'win' });
  b.box([TX - rAt(5.75) - 0.01, 5.4, TZ], [0.1, 0.7, 0.3], P.warmLight, { mat: 'win' });
  // the head: flared neck, gallery deck, glass cab, roof
  const NK = SH0 + SHH - 0.4;
  b.frustum([TX, NK + 0.65, TZ], [2.7, 1.3, 2.7], WH, { seg: 16, rot: [Math.PI, 0, 0], center: true });
  const CF = NK + 1.3; // cab floor top
  b.cyl([TX, CF - 0.3, TZ], [4.1, 0.3, 4.1], P.cream, { seg: 8 }); // gallery deck
  const CD = 3.6, CH = 2.1; // tall enough for a 1.8 m controller to stand at the consoles
  b.cyl([TX, CF, TZ], [CD, CH, CD], '#2d3a4b', { seg: 8, mat: 'shiny' }); // dark glass drum
  const apo = (CD / 2) * Math.cos(Math.PI / 8);
  const F8 = Math.PI / 8;
  // one pane per facet, so most of the ring glows at night even if a few stay dark
  for (let k = 0; k < 8; k++) {
    const a = F8 + (k * Math.PI) / 4;
    b.box([TX + Math.sin(a) * (apo + 0.03), CF + 0.125, TZ + Math.cos(a) * (apo + 0.03)], [1.25, CH - 0.25, 0.05], P.coolLight, { mat: 'win', rot: [0, a, 0] });
  }
  // mullions on the corners of the octagon (corners sit on the axes and diagonals)
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const R = CD / 2;
    b.box([TX + Math.sin(a) * R, CF, TZ + Math.cos(a) * R], [0.1, CH, 0.1], WH, { rot: [0, a, 0] });
  }
  // console screens glowing on the glass, one per facet, at a standing controller's eye level
  const scr = [[F8, CHART], [-F8, OK], [3 * F8, WARN], [-3 * F8, CHART], [5 * F8, OK], [-5 * F8, OK], [7 * F8, CHART], [-7 * F8, WARN]];
  for (const [a, col] of scr) {
    b.box([TX + Math.sin(a) * (apo + 0.09), CF + 0.8, TZ + Math.cos(a) * (apo + 0.09)], [0.7, 0.38, 0.06], col, { mat: 'lit', rot: [0, a, 0] });
  }
  const RF = CF + CH;
  b.cyl([TX, RF, TZ], [4.3, 0.28, 4.3], WH, { seg: 8 }); // roof, overhanging
  b.cyl([TX, RF + 0.28, TZ], [2.4, 0.3, 2.4], P.cream, { seg: 8 });
  b.cyl([TX, RF + 0.58, TZ], [0.5, 0.45, 0.5], P.steel, { seg: 10 }); // radar pedestal
  // aviation light on a short mast at the roof edge
  b.cyl([TX - 1.5, RF + 0.28, TZ - 0.6], [0.08, 0.8, 0.08], P.steel, { seg: 6 });
  b.sphere([TX - 1.5, RF + 1.08, TZ - 0.6], [0.2, 0.2, 0.2], P.red, { mat: 'blink' });

  // the radar: a curved reflector sweeping round
  b.rig({ pivot: [TX, RF + 1.03, TZ], spin: 'y', speed: 1.2 }, (r) => {
    r.cyl([0, 0, 0], [0.6, 0.14, 0.6], P.charcoal, { seg: 10 });
    r.box([0, 0.14, 0], [0.16, 0.35, 0.16], P.steel);
    const tilt = -0.3;
    r.box([0, 0.75, -0.1], [1.4, 0.55, 0.1], RADAR, { rot: [tilt, 0, 0], center: true });
    for (const s of [-1, 1]) {
      r.box([s * 1.08, 0.75, 0.0], [0.82, 0.55, 0.1], RADAR, { rot: [tilt, -s * 0.38, 0], center: true });
    }
    r.box([0, 0.47, -0.2], [2.6, 0.1, 0.12], P.charcoal); // spine
    r.box([0, 0.5, 0.35], [0.12, 0.12, 0.7], P.steel); // feed arm
    r.box([0, 0.5, 0.72], [0.2, 0.16, 0.12], P.charcoal); // feed horn
  });

  // ---- the plaza: windsock, a tree, bench and bollards; a little grove out back -------------
  // windsock at the front-left corner, blowing back along the building
  const WX = -3.7, WZ = 3.7;
  b.cyl([WX, G, WZ], [0.1, 2.9, 0.1], P.steel, { seg: 6 });
  b.group({ at: [WX, G + 2.78, WZ], ry: 1.05 }, (g) => {
    const sock = -Math.PI / 2 - 0.22; // droops a little
    const ax = [-Math.sin(sock), Math.cos(sock)];
    g.frustum([ax[0] * 0.42, ax[1] * 0.42, 0], [0.5, 0.8, 0.5], '#f07a2a', { rot: [0, 0, sock], center: true, seg: 10 });
    g.frustum([ax[0] * 0.95, ax[1] * 0.95, 0], [0.27, 0.26, 0.27], WH, { rot: [0, 0, sock], center: true, seg: 10 });
  });
  // planter tree in the +x side yard, behind the side window and clear of the entrance
  b.box([3.5, G, 0.0], [0.8, 0.45, 0.8], WH);
  b.cyl([3.5, G + 0.45, 0.0], [0.14, 0.9, 0.14], P.trunk, { seg: 6 });
  b.sphere([3.5, G + 1.15, 0.0], [1.0, 1.3, 1.0], P.leaf, { mat: 'leaf' });
  // bench with a backrest, facing the road
  b.box([-1.7, G, 3.6], [1.8, 0.42, 0.55], P.wood);
  b.box([-1.7, G + 0.42, 3.35], [1.8, 0.45, 0.1], P.wood);
  // blue taxiway lights along the front edge of the forecourt
  for (const x of [-2.9, -0.6, 1.5, 2.5]) {
    b.cyl([x, G + 0.04, 3.9], [0.14, 0.12, 0.14], P.steel, { seg: 8 });
    b.cyl([x, G + 0.16, 3.9], [0.12, 0.08, 0.12], '#7fb2ff', { mat: 'lit', seg: 8 });
  }
  for (const x of [0.2, 1.1]) {
    b.cyl([x, G, 3.75], [0.2, 0.6, 0.2], P.slate, { seg: 8 });
    b.cyl([x, G + 0.6, 3.75], [0.24, 0.12, 0.24], WH, { seg: 8 });
  }
  for (const [x, z, h] of [[-3.2, -3.1, 2.6], [-1.9, -3.2, 2.0]]) {
    b.cyl([x, G, z], [0.2, 0.5, 0.2], P.trunk, { seg: 6 });
    b.cone([x, G + 0.4, z], [1.3, h, 1.3], P.pine, { mat: 'conifer', seg: 8 });
  }
  b.sphere([-2.5, G, -1.6], [1.1, 0.8, 1.1], P.leafDark, { mat: 'leaf' });
}
