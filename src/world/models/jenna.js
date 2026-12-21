// Jenna AI — founding engineer, Jun 2025–Apr 2026, Toronto: launched an AI financial advisor
// (1100+ monthly users), real-time WebSockets, big latency wins. A sleek startup tower of pale
// stone and glass ribbons with a violet blade; on the roof terrace the strong idea: a rising bar
// chart (violet -> gold) with a glowing arrow shooting up and to the right. A rose cornerstone
// at the base (founding engineer) and a violet lobby canopy.
import { P } from './palette.js';
import { skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { x: 0, z: -1.5, w: 11.5, d: 7, h: 80, tiers: 3, crown: 'spire', style: 'stone', skin: '#e3dccf', glass: '#ffe9c4', clad: '#1b1033', logo: 'jenna' };
export const meta = { footprint: [10, 10], height: 18, title: 'Jenna AI' , sign: towerSign(TOWER) };

const STONE = '#ebe4d8';
const STONE_D = '#d9d0c1';
const VIOLET = '#7d64c9';
const VIOLET_D = '#5d4b9e';
const ROSE = '#d98d9c';
const BARS = ['#7d64c9', '#9d63c2', '#c16aa9', '#e08a82', '#e9b443'];
const GLOW = '#fff0c2';

export function build(b) {
  skyscraper(b, TOWER);
  // ---- plinth + plaza ----------------------------------------------------------------------
  b.box([0, 0, 0], [10, 0.2, 10], P.stone);
  b.box([0, 0.2, 3.35], [9.7, 0.05, 3.2], P.cream, { mat: 'road' }); // z 1.75..4.95

  // ---- tower ----------------------------------------------------------------------------------
  const TW = 6.0, TD = 5.6, TZ = -1.25;
  const front = TZ + TD / 2; // 1.55
  const LOB = 3.9; // lobby top
  // lobby: recessed glass box between corner piers
  b.box([0, 0.2, TZ], [TW - 0.5, LOB - 0.2, TD - 0.5], STONE_D);
  b.windows({ at: [-0.7, 0.55, front - 0.25], face: '+z', cols: 2, rows: 1, w: 1.15, h: 3.2, gapX: 0.15, color: P.warmLight });
  b.windows({ at: [0, 0.55, TZ - TD / 2 + 0.25], face: '-z', cols: 3, rows: 1, w: 1.3, h: 3.2, gapX: 0.2, color: P.warmLight });
  b.windows({ at: [TW / 2 - 0.25, 0.55, TZ], face: '+x', cols: 3, rows: 1, w: 1.3, h: 3.2, gapX: 0.2, color: P.warmLight });
  b.windows({ at: [-TW / 2 + 0.25, 0.55, TZ], face: '-x', cols: 3, rows: 1, w: 1.3, h: 3.2, gapX: 0.2, color: P.warmLight });
  // entrance doors (right of centre, under the canopy)
  b.box([1.4, 0.25, front - 0.22], [1.6, 3.0, 0.1], VIOLET_D);
  b.windows({ at: [1.4, 0.3, front - 0.17], face: '+z', cols: 2, rows: 1, w: 0.62, h: 2.6, gapX: 0.1, color: P.warmLight });
  // corner piers
  for (const [x, z] of [[TW / 2 - 0.3, front - 0.3], [-TW / 2 + 0.3, TZ - TD / 2 + 0.3], [TW / 2 - 0.3, TZ - TD / 2 + 0.3]]) {
    b.box([x, 0.2, z], [0.6, LOB - 0.2, 0.6], STONE);
  }
  // front-left pier with the rose cornerstone at its foot (+ a little gold plaque)
  b.box([-TW / 2 + 0.3, 1.45, front - 0.3], [0.6, LOB - 1.45, 0.6], STONE);
  b.box([-TW / 2 + 0.45, 0.2, front - 0.45], [1.3, 1.25, 1.3], ROSE);
  b.box([-TW / 2 + 0.45, 0.6, front + 0.2 + 0.02], [0.7, 0.42, 0.06], P.gold, { mat: 'shiny' });

  // office floors: tall stone spandrel + recessed glass ribbon, 3 floors
  const FL = 3, FH = 2.9, SP = 0.95;
  for (let i = 0; i < FL; i++) {
    const y0 = LOB + i * FH;
    b.box([0, y0, TZ], [TW, SP, TD], STONE);
    b.box([0, y0 + 0.75, TZ], [TW + 0.06, 0.1, TD + 0.06], ROSE); // rose pinstripe
    b.box([0, y0 + SP, TZ], [TW - 0.3, FH - SP, TD - 0.3], i === 1 ? P.coolLight : P.warmLight, { mat: 'win' });
  }
  const ROOF = LOB + FL * FH; // 12.6
  b.box([0, ROOF, TZ], [TW, 0.45, TD], STONE); // roof slab
  b.box([0, ROOF + 0.1, TZ], [TW + 0.06, 0.12, TD + 0.06], VIOLET); // violet crown line
  const TER = ROOF + 0.45; // terrace floor 13.05
  // vertical stone mullions across the ribbons (front, back + sides)
  const MW = 0.2, MH = ROOF - LOB - SP;
  for (const x of [-1.5, 0, 1.5]) {
    b.box([x, LOB + SP, front - 0.12], [MW, MH, 0.2], STONE);
    b.box([x, LOB + SP, TZ - TD / 2 + 0.12], [MW, MH, 0.2], STONE);
  }
  for (const z of [TZ - 1.4, TZ + 1.4]) {
    b.box([TW / 2 - 0.12, LOB + SP, z], [0.2, MH, MW], STONE);
    b.box([-TW / 2 + 0.12, LOB + SP, z], [0.2, MH, MW], STONE);
  }
  // violet 'founding' blade up the front-LEFT corner, rising out of the rose cornerstone past
  // the roof (kept clear of the bar chart so the hero reads cleanly from the default view)
  const CS = 1.45; // cornerstone top
  b.box([-TW / 2, CS, front], [0.42, ROOF + 1.8 - CS, 0.42], VIOLET);
  // an AI 'sparkle' finial on top of the blade (four flat points, glowing)
  const SK = 1.3; // sparkle scale
  const SY = ROOF + 1.8 + 0.87 * SK;
  for (const [r, dx, dy] of [[0, 0, 0.31], [Math.PI, 0, -0.31], [Math.PI / 2, -0.24, 0], [-Math.PI / 2, 0.24, 0]]) {
    const long = dy !== 0;
    b.pyramid([-TW / 2 + dx * 1.4 * SK, SY + dy * 1.4 * SK, front], [(long ? 0.46 : 0.4) * SK, (long ? 0.87 : 0.66) * SK, 0.16 * SK], '#e9a8ff', { mat: 'lit', center: true, rot: [0, 0, r] });
  }
  // parapet: stone rim on the sides/back, low glass balustrade at the front
  const pr = 0.18, ph = 0.55;
  b.box([0, TER, TZ - TD / 2 + pr / 2], [TW, ph, pr], STONE);
  b.box([-TW / 2 + pr / 2, TER, TZ], [pr, ph, TD - 2 * pr], STONE);
  b.box([TW / 2 - pr / 2, TER, TZ - 0.2], [pr, ph, TD - 2 * pr - 0.4], STONE);
  b.box([-0.2, TER, front - pr / 2], [TW - 0.4, ph, 0.08], '#bcd6e4', { mat: 'shiny' });
  b.box([-0.2, TER + ph, front - pr / 2], [TW - 0.4, 0.06, 0.14], ROSE);

  // ---- the rising bar chart + glowing arrow on the terrace ------------------------------------
  const hs = [1.3, 1.95, 2.6, 3.3, 3.95];
  const bw = 0.95, gap = 0.15, bz = TZ - 0.25;
  const bx0 = -2.2; // bars span x -2.675..2.675, clear of the 0.18 m parapet rims
  b.box([0, TER, bz], [5.45, 0.18, bw + 0.4], VIOLET_D); // base rail
  b.box([0, TER + 0.05, bz + (bw + 0.4) / 2 + 0.01], [5.35, 0.07, 0.04], '#c9b6ff', { mat: 'lit' }); // LED strip
  hs.forEach((h, i) => {
    const x = bx0 + i * (bw + gap);
    b.box([x, TER + 0.18, bz], [bw, h, bw], BARS[i]);
  });
  // arrow, laid against the bars' front faces, rising left -> right
  const az = bz + bw / 2 + 0.11;
  const S = [bx0 - 0.35, TER + 0.18 + 0.55];
  const Q = [bx0 + 4 * (bw + gap) + 0.15, TER + 0.18 + hs[4] - 0.3];
  const th = Math.atan2(Q[1] - S[1], Q[0] - S[0]);
  const L = Math.hypot(Q[0] - S[0], Q[1] - S[1]);
  const AH = 1.15;
  const ux = Math.cos(th), uy = Math.sin(th);
  b.box([(S[0] + Q[0]) / 2, (S[1] + Q[1]) / 2, az], [L, 0.36, 0.2], GLOW, { mat: 'lit', center: true, rot: [0, 0, th] });
  b.pyramid([Q[0] + ux * (AH / 2 - 0.15), Q[1] + uy * (AH / 2 - 0.15), az], [1.15, AH, 0.22], GLOW, { mat: 'lit', center: true, rot: [0, 0, th - Math.PI / 2] });
  // a slimmer twin on the back faces so the growth still reads from behind
  const bk = bz - bw / 2 - 0.11;
  b.box([(S[0] + Q[0]) / 2, (S[1] + Q[1]) / 2, bk], [L, 0.26, 0.2], GLOW, { mat: 'lit', center: true, rot: [0, 0, th] });
  b.pyramid([Q[0] + ux * (0.9 / 2 - 0.12), Q[1] + uy * (0.9 / 2 - 0.12), bk], [0.9, 0.9, 0.22], GLOW, { mat: 'lit', center: true, rot: [0, 0, th - Math.PI / 2] });

  // real-time mast with a blinking light (back right)
  b.box([2.2, TER, TZ - 2.0], [0.7, 0.4, 0.7], STONE_D);
  b.cyl([2.2, TER + 0.4, TZ - 2.0], [0.12, 2.6, 0.12], P.steel, { seg: 8 });
  b.sphere([2.2, TER + 3.0, TZ - 2.0], [0.22, 0.22, 0.22], P.red, { mat: 'blink' });
  // a little rooftop bench + planter on the terrace (people enjoying the view)
  b.box([-2.3, TER, TZ - 2.1], [1.1, 0.5, 0.7], STONE_D);
  b.sphere([-2.3, TER + 0.45, TZ - 2.1], [0.9, 0.7, 0.6], P.leaf, { mat: 'leaf' });

  // ---- lobby canopy ----------------------------------------------------------------------------
  b.box([1.4, 3.25, front + 0.85], [3.0, 0.2, 2.2], P.paper);
  b.box([1.4, 3.2, front + 1.95], [3.0, 0.32, 0.1], VIOLET);
  for (const x of [0.1, 2.7]) b.cyl([x, 0.25, front + 1.7], [0.12, 3.0, 0.12], P.steel, { seg: 8 });

  // ---- plaza -----------------------------------------------------------------------------------
  for (const [x, z, s] of [[-3.7, 3.4, 1.3], [3.9, 3.9, 1.1]]) {
    b.cyl([x, 0.25, z], [s + 0.2, 0.55, s + 0.2], STONE_D, { seg: 12 });
    b.sphere([x, 0.7, z], [s, s, s], P.leaf, { mat: 'leaf' });
  }
  b.box([-1.6, 0.25, 4.3], [2.2, 0.2, 0.65], STONE_D);
  b.box([-1.6, 0.45, 4.3], [2.0, 0.16, 0.55], P.wood);
  b.box([-1.6, 0.61, 4.52], [2.0, 0.45, 0.1], P.wood);
  // a few visitors (1100+ monthly users, give or take)
  for (const [x, z, c] of [[-0.3, 3.3, VIOLET], [0.5, 2.6, ROSE], [3.0, 2.9, P.slate]]) {
    b.capsule([x, 0.25, z], [0.42, 1.2, 0.34], c);
    b.sphere([x, 1.42, z], [0.3, 0.32, 0.3], '#e8c3a0');
  }
  // side trees
  for (const [x, z, s] of [[-4.2, -1.6, 1.5], [4.25, -3.2, 1.3], [4.2, -0.6, 1.0]]) {
    b.cyl([x, 0.2, z], [0.18, s * 0.9, 0.18], P.trunk, { seg: 6 });
    b.sphere([x, s * 0.7, z], [s, s * 1.1, s], P.leaf, { mat: 'leaf' });
  }
  // path to the doors
  b.box([1.4, 0.2, 2.55], [1.8, 0.09, 2.0], P.concrete, { mat: 'road' });
}
