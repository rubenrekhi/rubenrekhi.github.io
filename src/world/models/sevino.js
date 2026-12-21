// Sevino — an AI-native stock brokerage where you trade in plain English (Ruben is CTO: FastAPI +
// a Claude agent harness + a SwiftUI app, with a human-in-the-loop gate before money moves).
// A small modern trading house in deep teal and ink with a glowing green ticker band wrapping the
// facade and a rising candlestick chart on the roof. The hero: a bronze charging bull on a plinth
// in the plaza, next to a giant smartphone kiosk whose glowing screen shows a chat + a chart.
import { P } from './palette.js';
import { skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { x: 0, z: -1.4, w: 11.5, d: 6, h: 62, tiers: 3, crown: 'lantern', style: 'stone', skin: '#c9b79c', glass: '#ffe2a8', clad: '#5a1f2b', cladMat: 'std', logo: 'sevino' };
export const meta = { footprint: [11, 9], height: 10, title: 'Sevino' , sign: towerSign(TOWER) };

const TEAL = '#21505b';
const TEAL_L = '#3c7682';
const INK = '#1d2830';
const BASE = '#e4ddd0'; // pale stone ground floor (light base, dark band, teal top)
const GREEN = '#2fbf71';
const GLOW = '#58f59a';
const BRONZE = '#b9813f';
const BRONZE_D = '#87592b';
const HORN = '#ead19a';

export function build(b) {
  skyscraper(b, TOWER);
  // ---- plinth + plaza ----------------------------------------------------------------------
  b.box([0, 0, 0], [11, 0.2, 9], P.stone);
  b.box([0, 0.2, 2.15], [10.7, 0.05, 4.5], P.cream, { mat: 'road' }); // z -0.1..4.4

  // ---- the trading house -------------------------------------------------------------------
  const W = 8.4, D = 4.0, Z = -2.3;
  const front = Z + D / 2; // -0.3
  const G1 = 3.1, TB = 3.75, TOP = 5.75; // ground floor top, ticker band top, wall top
  // ground floor: pale stone storefront
  b.box([0, 0.2, Z], [W, G1 - 0.2, D], BASE);
  b.windows({ at: [-1.62, 0.55, front], face: '+z', cols: 4, rows: 1, w: 1.15, h: 2.25, gapX: 0.15, color: P.warmLight }); // x -4.15..0.91, clear of the door frame
  b.windows({ at: [3.05, 0.55, front], face: '+z', cols: 1, rows: 1, w: 1.3, h: 2.25, color: P.warmLight });
  b.box([1.55, 0.25, front + 0.03], [1.2, 2.55, 0.1], TEAL_L); // door frame
  b.box([1.55, 0.3, front + 0.06], [0.9, 2.35, 0.1], P.warmLight, { mat: 'win' });
  b.windows({ at: [W / 2, 0.55, Z], face: '+x', cols: 2, rows: 1, w: 1.3, h: 2.25, gapX: 0.5, color: P.warmLight });
  b.windows({ at: [-W / 2, 0.55, Z], face: '-x', cols: 2, rows: 1, w: 1.3, h: 2.25, gapX: 0.5, color: P.warmLight });
  b.windows({ at: [0, 0.55, Z - D / 2], face: '-z', cols: 4, rows: 1, w: 1.3, h: 2.25, gapX: 0.6, color: P.warmLight });
  // ticker band wrapping the building: ink band + glowing green 'quotes'
  b.box([0, G1, Z], [W + 0.16, TB - G1, D + 0.16], INK);
  const tz = front + 0.08 + 0.025;
  const ty = G1 + 0.2;
  const quotes = [[-3.6, 0.5], [-2.85, 0.25], [-2.3, 0.6], [-1.5, 0.35], [-0.9, 0.7], [-0.05, 0.3], [0.55, 0.55], [1.35, 0.25], [1.95, 0.65], [2.85, 0.35], [3.55, 0.5]];
  quotes.forEach(([x, w], i) => {
    const up = i !== 3 && i !== 8;
    b.box([x, ty, tz], [w, 0.25, 0.05], up ? GLOW : '#ff6b5e', { mat: 'lit' });
  });
  // back: a few quotes too, so the band reads from behind
  const bzq = Z - D / 2 - 0.105;
  [[-3.2, 0.55, 1], [-1.9, 0.35, 1], [-0.6, 0.6, 0], [0.8, 0.4, 1], [2.1, 0.65, 1], [3.2, 0.3, 1]].forEach(([x, w, up]) => {
    b.box([x, ty, bzq], [w, 0.25, 0.05], up ? GLOW : '#ff6b5e', { mat: 'lit' });
  });
  for (const s of [1, -1]) {
    const tx = s * (W / 2 + 0.08 + 0.025);
    for (const [z, w] of [[Z - 1.2, 0.6], [Z - 0.3, 0.35], [Z + 0.5, 0.7], [Z + 1.4, 0.4]]) {
      b.box([tx, ty, z], [0.05, 0.25, w], GLOW, { mat: 'lit' });
    }
  }
  // upper floor: deep teal with tall slot windows
  b.box([0, TB, Z], [W, TOP - TB, D], TEAL);
  b.windows({ at: [0, TB + 0.3, front], face: '+z', cols: 7, rows: 1, w: 0.62, h: 1.5, gapX: 0.5, color: P.warmLight });
  b.windows({ at: [W / 2, TB + 0.3, Z], face: '+x', cols: 3, rows: 1, w: 0.62, h: 1.5, gapX: 0.5, color: P.warmLight });
  b.windows({ at: [-W / 2, TB + 0.3, Z], face: '-x', cols: 3, rows: 1, w: 0.62, h: 1.5, gapX: 0.5, color: P.warmLight });
  b.windows({ at: [0, TB + 0.3, Z - D / 2], face: '-z', cols: 7, rows: 1, w: 0.62, h: 1.5, gapX: 0.5, color: P.warmLight });
  // coping
  b.box([0, TOP, Z], [W + 0.2, 0.25, D + 0.2], TEAL_L);
  const ROOF = TOP + 0.25; // 6.0

  // ---- rooftop candlestick chart (rising, one red dip) ----------------------------------------
  const cz = Z - 0.1;
  b.box([0, ROOF, cz], [7.0, 0.15, 1.1], P.steel);
  const R0 = ROOF + 0.15;
  const candles = [
    [-2.9, 0.3, 0.8, GREEN],
    [-1.75, 0.85, 0.75, GREEN],
    [-0.6, 1.15, 0.55, P.red],
    [0.55, 1.35, 0.95, GREEN],
    [1.7, 2.0, 0.85, GREEN],
    [2.85, 2.55, 0.95, GREEN],
  ];
  const mids = [];
  const CB = 0.8; // candle body size
  for (const [x, y0, h, c] of candles) {
    const wb = Math.max(0, y0 - 0.3); // wick bottom
    if (wb > 0.05) b.box([x, R0, cz], [0.12, wb, 0.12], '#c3cad3'); // slim, light support post
    b.box([x, R0 + wb, cz], [0.08, y0 + h + 0.3 - wb, 0.08], c); // wick, in the body's colour
    b.box([x, R0 + y0, cz], [CB, h, CB], c);
    mids.push([x, R0 + y0 + h / 2]);
  }
  // glowing trend line through the candle bodies, just in front of them (and a twin behind)
  for (let i = 0; i < mids.length - 1; i++) {
    const [x0, y0] = mids[i];
    const [x1, y1] = mids[i + 1];
    const th = Math.atan2(y1 - y0, x1 - x0);
    const L = Math.hypot(x1 - x0, y1 - y0);
    for (const sz of [1, -1]) {
      b.box([(x0 + x1) / 2, (y0 + y1) / 2, cz + sz * (CB / 2 + 0.07)], [L + 0.1, 0.12, 0.1], GLOW, { mat: 'lit', center: true, rot: [0, 0, th] });
    }
  }

  // ---- the charging bull (hero) ----------------------------------------------------------------
  const BXc = -1.9, BZc = 2.2;
  b.box([BXc, 0.25, BZc], [5.4, 0.62, 2.3], P.concrete);
  b.box([BXc, 0.87, BZc], [5.6, 0.12, 2.5], P.stone);
  b.box([BXc, 0.4, BZc + 1.15 + 0.02], [1.2, 0.34, 0.06], BRONZE, { mat: 'shiny' }); // plaque
  b.box([BXc, 0.9, BZc + 1.25 + 0.02], [5.4, 0.06, 0.04], P.warmLight, { mat: 'lit' }); // glowing lip on the cap
  // ground uplights in front of the plinth (glow at night)
  for (const x of [BXc - 1.9, BXc + 1.9]) {
    b.cyl([x, 0.25, BZc + 1.6], [0.4, 0.14, 0.4], P.charcoal, { seg: 8 });
    b.cyl([x, 0.39, BZc + 1.6], [0.3, 0.04, 0.3], P.warmLight, { mat: 'lit', seg: 8 });
  }
  b.group({ at: [BXc + 0.3, 0.99, BZc - 0.08], ry: -0.3 }, (b) => {
    const k = 1.38;
    const o = { mat: 'shiny', center: true };
    const S = (x, y, z, w, h, d, c) => b.sphere([x * k, y * k, z * k], [w * k, h * k, d * k], c, o);
    const B = (x, y, z, w, h, d, c, rot) => b.box([x * k, y * k, z * k], [w * k, h * k, d * k], c, rot ? { ...o, rot } : o);
    // a rod (cyl / cone / box) from a to c, thickness t
    const rod = (prim, a, c, t, color) => {
      const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const L = Math.hypot(...d);
      const n = d.map((v) => v / L);
      const rz = Math.asin(-n[0]);
      const rx = Math.atan2(n[2], n[1]);
      b[prim]([((a[0] + c[0]) / 2) * k, ((a[1] + c[1]) / 2) * k, ((a[2] + c[2]) / 2) * k], [t * k, L * k, t * k], color, { ...o, rot: [rx, 0, rz] });
    };
    // stocky legs (front braced forward, hind pushing back) + hooves
    for (const z of [-0.32, 0.32]) {
      B(0.85, 0.38, z, 0.36, 0.8, 0.36, BRONZE, [0, 0, 0.3]);
      B(0.98, 0.07, z, 0.42, 0.14, 0.42, BRONZE_D);
      B(-1.1, 0.4, z, 0.38, 0.8, 0.38, BRONZE, [0, 0, -0.4]);
      B(-1.26, 0.07, z, 0.42, 0.14, 0.42, BRONZE_D);
    }
    // body: barrel + massive shoulder hump + haunches, merged by a capsule along the back
    b.capsule([-0.1 * k, 1.1 * k, 0], [1.15 * k, 2.4 * k, 1.05 * k], BRONZE, { ...o, rot: [0, 0, Math.PI / 2] });
    S(0.55, 1.35, 0, 1.55, 1.55, 1.3, BRONZE);
    S(-1.0, 1.15, 0, 1.2, 1.2, 1.1, BRONZE);
    b.capsule([-0.225 * k, 1.45 * k, 0], [1.1 * k, 2.65 * k, 1.05 * k], BRONZE, { ...o, rot: [0, 0, Math.PI / 2] });
    // thick neck + lowered head + muzzle
    S(1.25, 1.0, 0, 1.0, 1.0, 0.95, BRONZE);
    B(1.75, 0.75, 0, 0.8, 0.75, 0.78, BRONZE, [0, 0, -0.6]);
    B(2.06, 0.45, 0, 0.45, 0.45, 0.58, BRONZE_D, [0, 0, -0.6]);
    S(1.86, 0.88, 0.37, 0.12, 0.12, 0.06, '#3a2a1c'); // eyes
    S(1.86, 0.88, -0.37, 0.12, 0.12, 0.06, '#3a2a1c');
    // big horns: out sideways, then sweeping forward and up
    for (const s of [1, -1]) {
      const h0 = [1.68, 1.02, 0.28 * s];
      const h1 = [1.78, 1.22, 0.78 * s];
      const h2 = [2.4, 1.62, 0.9 * s];
      rod('cyl', h0, h1, 0.2, HORN);
      S(h1[0], h1[1], h1[2], 0.2, 0.2, 0.2, HORN);
      rod('cone', h1, h2, 0.2, HORN);
      // small ear sticking out sideways just below the horn root
      B(1.62, 0.94, 0.46 * s, 0.3, 0.12, 0.2, BRONZE_D, s > 0 ? [0, 0, 0] : [0, Math.PI, 0]);
    }
    // whip tail: out of the rump, flicking up and curling back with a small bronze tuft
    const tl = [[-1.55, 1.45, 0], [-1.98, 1.64, 0], [-2.18, 1.97, 0.1], [-1.98, 2.18, 0.18]];
    for (let i = 0; i < tl.length - 1; i++) {
      const t = 0.15 - i * 0.02;
      rod('cyl', tl[i], tl[i + 1], t, BRONZE);
      if (i < tl.length - 2) S(...tl[i + 1], t, t, t, BRONZE);
    }
    S(...tl[3], 0.2, 0.2, 0.18, BRONZE);
  });

  // ---- giant smartphone kiosk ------------------------------------------------------------------
  b.group({ at: [4.1, 0.25, 2.75], ry: 0.42 }, (b) => {
    b.box([0, 0, 0], [1.3, 0.35, 0.8], P.charcoal); // stand
    b.box([0, 0.35, 0], [1.6, 2.85, 0.24], TEAL); // phone body
    b.box([0, 0.4, 0], [1.66, 2.75, 0.16], TEAL_L); // edge band (shows on the sides)
    const fz = 0.12 + 0.02;
    b.box([0, 0.55, fz], [1.38, 2.42, 0.04], '#eaf7f1', { mat: 'lit' }); // screen
    b.box([0, 2.82, fz + 0.035], [0.42, 0.1, 0.04], INK); // speaker notch
    const uz = fz + 0.045;
    // chat: the user's plain-English order (green, right) + the agent's reply (grey, left)
    b.box([0.22, 2.3, uz], [0.78, 0.3, 0.04], '#3fcf8e', { mat: 'lit' });
    b.box([-0.2, 1.85, uz], [0.85, 0.34, 0.04], '#c8d5dc', { mat: 'lit' });
    // mini chart card: rising green line
    b.box([0, 0.75, uz], [1.14, 0.9, 0.04], '#d6eee3', { mat: 'lit' });
    const pts = [[-0.45, 0.92], [-0.18, 1.12], [0.05, 1.02], [0.42, 1.48]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      b.box([(x0 + x1) / 2, (y0 + y1) / 2, uz + 0.04], [Math.hypot(x1 - x0, y1 - y0) + 0.05, 0.07, 0.03], '#1fa463', { mat: 'lit', center: true, rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)] });
    }
    // the human-in-the-loop 'approve' button
    b.box([0, 0.6, uz], [0.6, 0.12, 0.04], '#1fa463', { mat: 'lit' });
  });

  // ---- plaza extras ------------------------------------------------------------------------------
  b.box([4.75, 0.25, 0.55], [1.0, 0.55, 1.0], P.paper);
  b.sphere([4.75, 0.75, 0.55], [1.05, 0.95, 1.05], P.leaf, { mat: 'leaf' });
  b.box([1.55, 0.2, 0.55], [1.4, 0.09, 1.3], P.concrete, { mat: 'road' }); // path to the door
}
