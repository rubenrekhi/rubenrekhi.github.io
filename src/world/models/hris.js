// HRIS system (Nov 2025) — a lightweight HR information system with org-chart visualisation.
// A pocket-park art installation: an org chart sculpture (1 -> 3 -> 6 pastel cards, each with a
// little avatar, joined by elbow connectors) standing on a low plinth, with shrubs and a bench.
import { P } from './palette.js';

export const meta = { footprint: [6, 6], height: 6, title: 'HRIS' };

const LINE = P.steel; // brushed-steel armature (gallery feel, stays legible at night)
const AVATAR = '#fff4e0'; // glowing person icons
const TOP = '#f6ab9f';
const MID = ['#c3b3ef', '#a3dcc3', '#a7cdf0'];
const BOT = ['#f6b8d0', '#d8c5f6', '#afe3dc', '#d2e6a0', '#f7dc8e', '#f9c3a1'];
const ONLINE = '#7ee08a';

export function build(b) {
  // ---- pocket park base ------------------------------------------------------------------------
  b.box([0, 0, 0], [6, 0.2, 6], P.stone);
  b.box([0, 0.2, 2.15], [1.4, 0.05, 1.7], P.cream, { mat: 'road' }); // path in from the road
  // sculpture plinth
  const NZ = -0.75; // chart plane
  b.box([0, 0.2, NZ], [5.4, 0.3, 1.35], P.paper);
  b.box([0, 0.5, NZ], [5.2, 0.1, 1.15], P.cream);
  b.box([0, 0.36, NZ + 1.35 / 2 + 0.01], [5.0, 0.07, 0.04], P.warmLight, { mat: 'lit' }); // LED lip
  const Y0 = 0.6;

  // ---- the org chart ---------------------------------------------------------------------------
  const T = 0.2; // connector thickness
  const node = (x, y, w, h, d, c) => {
    b.box([x, y, NZ], [w, h, d], c);
    const f = NZ + d / 2;
    // avatar: head + shoulders, just proud of the card face (lit: crisp by day, glowing by night)
    b.sphere([x, y + h * 0.5, f], [h * 0.28, h * 0.28, 0.08], AVATAR, { mat: 'lit' });
    b.dome([x, y + h * 0.16, f], [h * 0.5, h * 0.28, 0.08], AVATAR, { mat: 'lit' });
    // little 'online' status dot in the corner (glows)
    b.box([x + w / 2 - 0.13, y + h - 0.2, f], [0.09, 0.09, 0.07], ONLINE, { mat: 'lit' });
  };
  const vbar = (x, y0, y1) => b.box([x, y0, NZ], [T, y1 - y0, T], LINE, { mat: 'shiny' });
  const hbar = (x0, x1, y) => b.box([(x0 + x1) / 2, y, NZ], [x1 - x0 + T, T, T], LINE, { mat: 'shiny' });

  const hb = 0.72, hm = 0.86, ht = 1.06, stub = 0.42;
  const famX = [-1.75, 0, 1.75];
  const pair = 0.42;
  // bottom row (6)
  const yB = Y0;
  const yBusB = yB + hb + stub;
  famX.forEach((fx, fi) => {
    [-pair, pair].forEach((o, k) => {
      node(fx + o, yB, 0.68, hb, 0.75, BOT[fi * 2 + k]);
      vbar(fx + o, yB + hb, yBusB);
    });
    hbar(fx - pair, fx + pair, yBusB);
  });
  // middle row (3)
  const yM = yBusB + T + stub;
  const yBusM = yM + hm + stub;
  famX.forEach((fx, fi) => {
    vbar(fx, yBusB + T, yM);
    node(fx, yM, 0.98, hm, 0.85, MID[fi]);
    vbar(fx, yM + hm, yBusM);
  });
  hbar(famX[0], famX[2], yBusM);
  // top (1)
  const yT = yBusM + T + stub;
  vbar(0, yBusM + T, yT);
  node(0, yT, 1.3, ht, 0.95, TOP);
  // a tiny gold star on the top card (the head of the org)
  b.pyramid([0, yT + ht, NZ], [0.32, 0.3, 0.32], P.gold, { mat: 'shiny' });

  // ---- planting + seating ------------------------------------------------------------------------
  // evergreen hedge in a planter behind (keeps snowy greenery in winter), a slim conifer at the
  // front-left corner and a round seasonal shrub
  b.box([0, 0.2, -2.45], [5.4, 0.35, 0.8], P.concrete);
  for (const x of [-2.0, -0.7, 0.6, 1.9]) b.sphere([x, 0.45, -2.45], [1.15, 0.85, 0.85], x > -1 && x < 1 ? '#467f57' : P.pine, { mat: 'conifer' });
  b.cyl([-2.55, 0.2, 2.55], [0.15, 0.4, 0.15], P.trunk, { seg: 6 });
  b.cone([-2.55, 0.6, 2.55], [0.9, 1.7, 0.9], P.pine, { mat: 'conifer', seg: 8 });
  b.sphere([-1.65, 0.2, 2.6], [0.7, 0.55, 0.7], P.leafDark, { mat: 'leaf' });
  // a visitor admiring the chart
  b.capsule([1.02, 0.2, 1.45], [0.4, 1.15, 0.32], P.slate);
  b.sphere([1.02, 1.31, 1.45], [0.28, 0.3, 0.28], '#e8c3a0');
  b.sphere([2.4, 0.2, 1.35], [0.85, 0.7, 0.85], P.pine, { mat: 'conifer' });
  // bench facing the sculpture
  for (const x of [1.05, 2.45]) b.box([x, 0.2, 2.35], [0.12, 0.42, 0.5], P.paper); // leg slabs
  b.box([1.75, 0.62, 2.35], [1.6, 0.1, 0.5], P.wood);
  b.box([1.75, 0.72, 2.57], [1.6, 0.45, 0.08], P.wood);
}
