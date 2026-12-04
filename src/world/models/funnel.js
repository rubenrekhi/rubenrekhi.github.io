// Requirement Funnel (Sep 2026) — turns a pile of mixed procurement documents into one
// deduplicated, fully-cited requirement checklist through eight filters. A giant steel funnel on
// a splayed stand, ringed by eight coloured filter bands, with a heap of mixed (tinted) papers
// and binders tumbling into its mouth. Out of the spout comes one neat white stack (with little
// citation tabs) and, on an easel beside it, the finished checklist with glowing green ticks.
import { P } from './palette.js';

export const meta = { footprint: [7, 7], height: 9, title: 'Requirement Funnel' };

const STEEL = '#b7c0ca';
const DARK = P.charcoal;
const DOCS = [P.paper, '#f6e7a8', '#cfe3f5', '#f5d3d8', P.paper, '#dfeccb'];
const RINGS = ['#e0574a', '#ee8a2c', '#f2c12e', '#8cc152', '#3fb39a', '#3f8fd8', '#5a63c9', '#9a5ac2'];
const TICK = '#5fe08a';

// Orient a y-axis primitive from p0 to p1; d = [thickX, thickZ].
function along(b, kind, p0, p1, d, color, opts = {}) {
  const v = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const L = Math.hypot(v[0], v[1], v[2]);
  const u = v.map((x) => x / L);
  const rot = [Math.atan2(u[2], u[1]), 0, -Math.asin(u[0])];
  const c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
  return b[kind](c, [d[0], L, d[1]], color, { ...opts, rot, center: true });
}

// A sheet of paper (A4-ish, scaled up) centred at c with rotation rot.
function sheet(b, c, rot, color = P.paper, s = 1) {
  b.box(c, [0.62 * s, 0.035, 0.84 * s], color, { rot, center: true });
}

export function build(b) {
  const G = 0.24;
  // ---- plinth --------------------------------------------------------------------------------------
  b.box([0, 0, 0], [7, 0.18, 7], P.stone);
  b.box([0, 0.18, 0], [6.8, 0.06, 6.8], P.cream, { mat: 'road' });

  // ---- the funnel ------------------------------------------------------------------------------------
  const FX = 0, FZ = -0.5;
  const Y0 = 3.0; // tip of the cone
  const H = 4.6; // cone height
  const R = 2.75; // mouth radius
  const YT = Y0 + H;
  const rAt = (y) => (R * (y - Y0)) / H;
  b.cone([FX, YT - H / 2, FZ], [2 * R, H, 2 * R], STEEL, { rot: [Math.PI, 0, 0], center: true, seg: 28, mat: 'shiny' });
  b.cyl([FX, YT - 0.32, FZ], [2 * R + 0.16, 0.26, 2 * R + 0.16], STEEL, { seg: 28, mat: 'shiny' }); // rolled lip (below the rim)
  b.cyl([FX, YT, FZ], [2 * R - 0.24, 0.04, 2 * R - 0.24], DARK, { seg: 28 }); // the dark mouth
  b.dome([FX, YT + 0.02, FZ], [2 * R - 0.9, 0.62, 2 * R - 0.9], P.paper); // heap of paper inside
  // spout
  b.cyl([FX, 2.15, FZ], [0.62, 1.4, 0.62], STEEL, { seg: 16, mat: 'shiny' });
  b.cyl([FX, 2.05, FZ], [0.74, 0.14, 0.74], DARK, { seg: 16 });

  // eight filter rings
  RINGS.forEach((c, i) => {
    const y = 4.55 + i * 0.32;
    const r = rAt(y + 0.15) + 0.05;
    b.cyl([FX, y, FZ], [2 * r, 0.15, 2 * r], c, { seg: 28 });
  });
  // collar + splayed legs
  const CY = 3.75;
  const rc = rAt(CY + 0.3) + 0.06;
  b.cyl([FX, CY, FZ], [2 * rc, 0.3, 2 * rc], DARK, { seg: 20 });
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const top = [FX + sx * rc * 0.68, CY + 0.15, FZ + sz * rc * 0.68];
    const foot = [FX + sx * 2.35, G, FZ + sz * 2.35];
    along(b, 'box', foot, top, [0.16, 0.16], DARK);
    b.box([foot[0], G, foot[2]], [0.42, 0.08, 0.42], DARK);
  }

  // ---- mixed documents tumbling in -----------------------------------------------------------------------
  const M = YT + 0.02;
  const onRim = [
    [[-2.05, M + 0.32, FZ + 1.3], [0.5, 0.4, 0.15], 0],
    [[1.9, M + 0.35, FZ + 1.45], [0.35, -0.6, -0.45], 1],
    [[2.3, M + 0.3, FZ - 0.9], [0.1, 0.9, -0.5], 2],
    [[-2.25, M + 0.3, FZ - 1.05], [-0.4, 0.3, 0.42], 3],
    [[0.2, M + 0.55, FZ + 2.15], [0.42, 0.1, 0.0], 5],
    [[-0.5, M + 0.62, FZ - 0.2], [0.05, 0.7, 0.12], 1],
    [[0.7, M + 0.6, FZ + 0.4], [-0.1, -0.4, 0.15], 2],
  ];
  for (const [c, r, k] of onRim) sheet(b, c, r, DOCS[k]);
  // a couple of binders in the heap
  b.box([0.95, M + 0.35, FZ - 0.9], [0.9, 0.24, 0.65], '#3f8fd8', { rot: [0.2, 0.5, 0.25], center: true });
  b.box([-1.0, M + 0.42, FZ + 0.65], [0.8, 0.2, 0.6], '#c8463c', { rot: [-0.25, -0.3, 0.1], center: true });
  // sheets in the air, tumbling towards the mouth
  const air = [
    [[-1.4, M + 1.5, FZ + 0.4], [0.9, 0.6, 0.5], 0],
    [[1.2, M + 1.9, FZ - 0.2], [-0.5, 1.2, 0.8], 1],
    [[0.1, M + 2.4, FZ + 0.9], [0.3, -0.8, -1.0], 2],
    [[-0.6, M + 1.2, FZ - 1.3], [1.2, 0.2, -0.3], 3],
  ];
  for (const [c, r, k] of air) sheet(b, c, r, DOCS[k]);

  // ---- the neat output -------------------------------------------------------------------------------------
  // a tidy stack under the spout, with a sheet dropping onto it
  b.box([FX, G, FZ], [1.25, 0.9, 1.0], P.white);
  b.box([FX, G + 0.9, FZ], [1.35, 0.06, 1.1], DARK);
  const SY = G + 0.96;
  for (let i = 0; i < 6; i++) b.box([FX + (i % 2 ? 0.015 : -0.01), SY + i * 0.075, FZ], [0.66, 0.07, 0.88], P.paper);
  [['#f2c12e', -0.2], ['#3fb39a', 0.0], ['#e0574a', 0.2]].forEach(([c, dz], i) =>
    b.box([FX + 0.36, SY + 0.08 + i * 0.12, FZ + dz], [0.1, 0.05, 0.12], c)); // citation tabs
  sheet(b, [FX, SY + 0.95, FZ + 0.05], [0.18, 0.2, -0.12]);

  // the checklist on an easel, angled to the road
  b.group({ at: [1.75, G, 2.05], ry: -0.35 }, (g) => {
    const t = 0.22; // lean back
    const ey = [0, Math.cos(t), -Math.sin(t)];
    const ez = [0, Math.sin(t), Math.cos(t)];
    const C = [0, 1.75, 0];
    const at = (u, v, w) => [C[0] + u, C[1] + v * ey[1] + w * ez[1], C[2] + v * ey[2] + w * ez[2]];
    // legs
    along(g, 'box', [-0.55, 0, 0.12], [-0.45, 2.55, -0.45], [0.09, 0.09], P.woodDark);
    along(g, 'box', [0.55, 0, 0.12], [0.45, 2.55, -0.45], [0.09, 0.09], P.woodDark);
    along(g, 'box', [0, 0, -1.0], [0, 2.4, -0.42], [0.08, 0.08], P.woodDark);
    g.box(at(0, -0.95, 0.1), [1.4, 0.08, 0.18], P.woodDark, { rot: [-t, 0, 0], center: true }); // ledge
    // clipboard + sheet + clip
    g.box(at(0, 0, 0), [1.3, 1.8, 0.06], P.wood, { rot: [-t, 0, 0], center: true });
    g.box(at(0, -0.05, 0.05), [1.12, 1.58, 0.03], P.paper, { rot: [-t, 0, 0], center: true });
    g.box(at(0, 0.84, 0.07), [0.5, 0.16, 0.08], P.steel, { rot: [-t, 0, 0], center: true, mat: 'shiny' });
    // header line + four ticked rows
    g.box(at(-0.1, 0.55, 0.08), [0.75, 0.1, 0.02], P.slate, { rot: [-t, 0, 0], center: true });
    for (let i = 0; i < 4; i++) {
      const v = 0.22 - i * 0.3;
      g.box(at(-0.36, v, 0.08), [0.2, 0.2, 0.03], TICK, { rot: [-t, 0, 0], center: true, mat: 'lit' });
      g.box(at(0.16, v, 0.08), [0.62 - (i % 2) * 0.16, 0.07, 0.02], P.warmGray, { rot: [-t, 0, 0], center: true });
    }
  });

  // ---- input waiting: a crate of mixed binders and spilled sheets ----------------------------------------------
  b.box([-2.35, G, 2.3], [1.3, 0.6, 0.95], P.wood);
  ['#c8463c', '#3f8fd8', '#f2c12e', '#5a63c9', '#8cc152'].forEach((c, i) =>
    b.box([-2.85 + i * 0.25, G + 0.4, 2.3], [0.2, 0.62, 0.75], c, { rot: [0, 0, (i - 2) * 0.08] }));
  sheet(b, [-1.2, G + 0.02, 2.75], [0, 0.5, 0], DOCS[1]);
  sheet(b, [-0.55, G + 0.02, 3.0], [0, -0.3, 0], DOCS[2]);
  sheet(b, [-1.0, G + 0.06, 2.95], [0, 0.9, 0], DOCS[0]);
}
