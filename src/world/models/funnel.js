// Requirement Funnel (Sep 2026) — turns a pile of mixed procurement documents into one
// deduplicated, fully-cited requirement checklist through eight filters. A giant steel funnel on
// a splayed stand, ringed by eight coloured filter bands, with a heap of mixed (tinted) papers
// and binders tumbling into its mouth. Out of the spout comes one neat white stack (with little
// citation tabs) and, on an easel beside it, the finished checklist with glowing green ticks.
import { P } from './palette.js';

export const meta = { footprint: [7, 7], height: 9, title: 'Requirement Funnel' };

const STEEL = '#c8d0d8';
const BODY = '#f6f2ea';
const DARK = P.charcoal;
const DOCS = [P.paper, '#f6e7a8', '#cfe3f5', '#f5d3d8', P.paper, '#dfeccb'];
const RINGS = ['#d9604f', '#e98a3c', '#e9bd3f', '#93c060', '#4db3a0', '#4f93d6', '#6670c9', '#9466bf'];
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
  const FX = 0, FZ = -0.3;
  const Y0 = 3.45; // tip of the cone
  const H = 3.6; // cone height
  const R = 2.08; // mouth radius
  const YT = Y0 + H;
  const rAt = (y) => (R * (y - Y0)) / H;
  b.cone([FX, YT - H / 2, FZ], [2 * R, H, 2 * R], BODY, { rot: [Math.PI, 0, 0], center: true, seg: 28, mat: 'shiny' });
  b.cyl([FX, YT - 0.3, FZ], [2 * R + 0.16, 0.24, 2 * R + 0.16], DARK, { seg: 28 }); // rolled lip (below the rim)
  b.cyl([FX, YT, FZ], [2 * R - 0.22, 0.04, 2 * R - 0.22], DARK, { seg: 28 }); // the dark mouth
  b.dome([FX + 0.05, YT + 0.02, FZ - 0.05], [2 * R - 0.75, 0.55, 2 * R - 0.8], P.paper); // heap of paper inside
  b.cyl([FX, Y0 + 0.35, FZ], [2 * rAt(Y0 + 0.6) + 0.1, 0.25, 2 * rAt(Y0 + 0.6) + 0.1], DARK, { seg: 20 }); // collar

  // the spout: a column of eight coloured filter stages
  const FY0 = 1.42, FH = 0.17, FG = 0.09;
  b.cyl([FX, FY0 - 0.1, FZ], [0.84, Y0 + 0.4 - FY0, 0.84], '#fff1c2', { seg: 16, mat: 'lit' }); // glowing core between the stages
  RINGS.forEach((c, i) => b.cyl([FX, FY0 + i * (FH + FG), FZ], [1.02, FH, 1.02], c, { seg: 20 }));
  b.cyl([FX, FY0 - 0.2, FZ], [0.78, 0.12, 0.78], DARK, { seg: 16 }); // nozzle

  // splayed legs from the collar
  const rc = rAt(Y0 + 0.6) * 0.7;
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const top = [FX + sx * rc, Y0 + 0.47, FZ + sz * rc];
    const foot = [FX + sx * 2.2, G, FZ + sz * 2.2];
    along(b, 'box', foot, top, [0.15, 0.15], DARK);
    b.box([foot[0], G, foot[2]], [0.4, 0.08, 0.4], DARK);
  }

  // ---- mixed documents tumbling in -----------------------------------------------------------------------
  const M = YT;
  // sheets resting on the rim, hanging over the edge (tilted down and out)
  for (let i = 0; i < 7; i++) {
    const a = 0.5 + i * 0.9;
    const rr = R - 0.02;
    const tilt = 0.5;
    sheet(b, [FX + Math.sin(a) * rr, M + 0.1, FZ + Math.cos(a) * rr], [tilt, a + 0.25 * ((i % 3) - 1), 0], DOCS[i % DOCS.length]);
  }
  // sheets lying on the heap
  const onHeap = [
    [[-0.4, M + 0.5, FZ - 0.2], [0.1, 0.7, 0.12], 2],
    [[0.65, M + 0.45, FZ + 0.45], [-0.15, -0.4, 0.2], 3],
    [[-1.15, M + 0.3, FZ - 0.75], [0.25, 1.4, -0.2], 0],
    [[0.2, M + 0.52, FZ - 0.9], [-0.3, 0.2, 0.1], 1],
    [[-0.9, M + 0.42, FZ + 0.7], [0.35, -0.9, 0.0], 5],
  ];
  for (const [c, r, k] of onHeap) sheet(b, c, r, DOCS[k]);
  // a couple of binders in the heap
  b.box([1.0, M + 0.32, FZ - 0.55], [0.85, 0.22, 0.62], '#3f8fd8', { rot: [0.2, 0.5, 0.3], center: true });
  b.box([-0.45, M + 0.52, FZ + 0.35], [0.78, 0.2, 0.58], '#c8463c', { rot: [-0.25, -0.3, 0.12], center: true });
  // sheets in the air, tumbling towards the mouth
  const air = [
    [[-1.35, M + 0.95, FZ + 0.6], [0.9, 0.6, 0.5], 0],
    [[1.2, M + 1.2, FZ - 0.1], [-0.5, 1.2, 0.8], 1],
    [[0.15, M + 1.5, FZ + 0.9], [0.3, -0.8, -1.0], 2],
    [[-0.5, M + 1.35, FZ - 0.8], [1.2, 0.2, -0.3], 3],
    [[0.95, M + 0.85, FZ + 1.45], [0.6, 0.4, 0.3], 5],
  ];
  for (const [c, r, k] of air) sheet(b, c, r, DOCS[k], 1.15);

  // ---- the neat output -------------------------------------------------------------------------------------
  // a tidy stack under the spout, with a sheet dropping onto it
  b.box([FX, G, FZ], [1.3, 0.1, 1.15], P.wood); // pallet
  for (const dx of [-0.45, 0.45]) b.box([FX + dx, G + 0.1, FZ], [0.2, 0.06, 1.15], P.woodDark);
  const SY = G + 0.16;
  for (let i = 0; i < 7; i++) b.box([FX + (i % 2 ? 0.015 : -0.01), SY + i * 0.075, FZ], [0.78, 0.07, 1.0], P.paper);
  [['#f2c12e', -0.25], ['#3fb39a', 0.0], ['#e0574a', 0.25]].forEach(([c, dz], i) =>
    b.box([FX + 0.42, SY + 0.1 + i * 0.15, FZ + dz], [0.1, 0.05, 0.14], c)); // citation tabs
  sheet(b, [FX + 0.05, SY + 0.8, FZ + 0.05], [0.18, 0.2, -0.12], P.paper, 1.1);

  // the duplicates go in the bin
  b.cyl([1.25, G, -1.25], [0.6, 0.62, 0.6], P.slate, { seg: 12 });
  b.cyl([1.25, G + 0.62, -1.25], [0.66, 0.05, 0.66], P.charcoal, { seg: 12 });
  b.sphere([1.15, G + 0.5, -1.2], [0.32, 0.3, 0.32], P.paper, { detail: 0 });
  b.sphere([1.38, G + 0.55, -1.32], [0.28, 0.26, 0.28], DOCS[1], { detail: 0 });
  b.sphere([1.75, G, -0.75], [0.26, 0.24, 0.26], P.paper, { detail: 0 });

  // the checklist on an easel, angled to the road
  b.group({ at: [2.45, G, 0.75], ry: 0.62 }, (g) => {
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
  b.group({ at: [-2.45, G, 0.55], ry: Math.PI / 2 - 0.2 }, (g) => {
    g.box([0, 0, 0], [1.3, 0.6, 0.95], P.wood);
    g.box([0, 0.2, 0.48], [1.3, 0.08, 0.04], P.woodDark);
    ['#c8463c', '#3f8fd8', '#f2c12e', '#5a63c9', '#8cc152'].forEach((c, i) =>
      g.box([-0.5 + i * 0.25, 0.4, 0], [0.2, 0.62, 0.75], c, { rot: [0, 0, (i - 2) * 0.08] }));
  });
  sheet(b, [-1.5, G + 0.02, 1.55], [0, 0.5, 0], DOCS[1]);
  sheet(b, [-1.85, G + 0.02, 2.45], [0, -0.3, 0], DOCS[2]);
  sheet(b, [-1.25, G + 0.06, 2.2], [0, 0.9, 0], DOCS[0]);
}
