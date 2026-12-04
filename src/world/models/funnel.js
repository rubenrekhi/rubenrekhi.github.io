// Requirement Funnel (Sep 2026) — turns a pile of mixed procurement documents into one
// deduplicated, fully-cited requirement checklist through eight filters. A giant steel funnel on
// a splayed stand, ringed by eight coloured filter bands, with a heap of mixed (tinted) papers
// and binders tumbling into its mouth. Out of the spout comes one neat white stack (with little
// citation tabs) and, on an easel beside it, the finished checklist with glowing green ticks.
import { P } from './palette.js';

export const meta = { footprint: [7, 7], height: 9, title: 'Requirement Funnel' };

const BODY = '#f6d36e'; // warm gold, matte (std, no metalness) so it stays clean in its own shadow
const METAL = P.steel; // lip, collar, nozzle, stand
const DARK = P.charcoal; // only the open mouth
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

  // ---- the neat output (built bottom-up: pallet, stack, then the spout above it) ------------------------
  const FX = 0, FZ = -0.3;
  b.box([FX, G, FZ], [1.5, 0.1, 1.5], P.wood); // pallet
  for (const dx of [-0.5, 0.5]) b.box([FX + dx, G + 0.1, FZ], [0.22, 0.06, 1.5], P.woodDark);
  const SY = G + 0.16;
  // one tidy 1.1 x 1.3 x 0.9 m stack of ten sheets, citation tabs sticking out on +x
  for (let i = 0; i < 10; i++) b.box([FX + (i % 2 ? 0.015 : -0.01), SY + i * 0.09, FZ], [1.1, 0.085, 1.3], P.paper);
  [['#f2c12e', -0.42], ['#3fb39a', -0.12], ['#e0574a', 0.18], ['#4f93d6', 0.45]].forEach(([c, dz], i) =>
    b.box([FX + 0.57, SY + 0.14 + i * 0.2, FZ + dz], [0.12, 0.05, 0.16], c)); // citation tabs
  const STOP = SY + 0.9;
  sheet(b, [FX + 0.05, STOP + 0.16, FZ + 0.05], [0.18, 0.2, -0.12], P.paper, 1.1); // one more dropping in

  // ---- the funnel ------------------------------------------------------------------------------------
  // the spout: a column of eight coloured filter stages around a glowing core
  const NY = STOP + 0.32; // nozzle bottom
  b.cyl([FX, NY, FZ], [0.78, 0.12, 0.78], METAL, { seg: 16 }); // nozzle
  const FY0 = NY + 0.2, FH = 0.17, FG = 0.11;
  const Y0 = FY0 + 7 * (FH + FG) + FH; // tip of the cone = top of the column
  b.cyl([FX, FY0 - 0.1, FZ], [0.84, Y0 + 0.25 - (FY0 - 0.1), 0.84], '#fff1c2', { seg: 16, mat: 'lit' }); // glowing core
  RINGS.forEach((c, i) => b.cyl([FX, FY0 + i * (FH + FG), FZ], [1.02, FH, 1.02], c, { seg: 20 }));
  b.cyl([FX, Y0 - 0.02, FZ], [0.96, 0.3, 0.96], METAL, { seg: 20 }); // collar

  const H = 3.3; // cone height
  const R = 2.08; // mouth radius
  const YT = Y0 + H;
  b.cone([FX, YT - H / 2, FZ], [2 * R, H, 2 * R], BODY, { rot: [Math.PI, 0, 0], center: true, seg: 28 });
  b.cyl([FX, YT - 0.3, FZ], [2 * R + 0.16, 0.24, 2 * R + 0.16], METAL, { seg: 28 }); // rolled lip (below the rim)
  b.cyl([FX, YT, FZ], [2 * R - 0.22, 0.04, 2 * R - 0.22], DARK, { seg: 28 }); // the dark mouth
  b.cyl([FX, YT + 0.04, FZ], [2 * R - 0.3, 0.03, 2 * R - 0.3], '#ffe2a0', { seg: 28, mat: 'lit' }); // warm glow inside the mouth
  b.dome([FX + 0.05, YT + 0.05, FZ - 0.05], [2 * R - 0.75, 0.55, 2 * R - 0.8], P.paper); // heap of paper inside

  // the stand: a support ring hugging the cone, four chunky legs, braces on three sides (the front
  // stays open to show the output). Legs at yaw 67/157/247/337 keep the road view of the output clear.
  const RY = 5.9 + (Y0 - 3.95); // ring sits where the cone is ~1.36 m in radius
  b.cyl([FX, RY, FZ], [2.9, 0.25, 2.9], METAL, { seg: 24 });
  const RF = 2.6, RT = 1.36, LT = RY + 0.12, BY = 1.6;
  const legAt = (yaw, y) => {
    const r = RF + ((RT - RF) * (y - G)) / (LT - G);
    return [FX + Math.sin(yaw) * r, y, FZ + Math.cos(yaw) * r];
  };
  const yaws = [67, 157, 247, 337].map((d) => (d * Math.PI) / 180);
  for (const yw of yaws) {
    const foot = legAt(yw, G);
    along(b, 'box', foot, legAt(yw, LT), [0.24, 0.24], METAL);
    b.box([foot[0], G, foot[2]], [0.48, 0.08, 0.48], P.slate);
  }
  for (let i = 0; i < 3; i++) along(b, 'box', legAt(yaws[i], BY), legAt(yaws[i + 1], BY), [0.1, 0.1], METAL);

  // ---- mixed documents tumbling in -----------------------------------------------------------------------
  const M = YT;
  // sheets resting on the rim, hanging over the edge (gently tilted down and out)
  for (let i = 0; i < 7; i++) {
    const a = 0.5 + i * 0.9;
    const rr = R - 0.02;
    sheet(b, [FX + Math.sin(a) * rr, M + 0.03, FZ + Math.cos(a) * rr], [0.28, a + 0.25 * ((i % 3) - 1), 0], DOCS[i % DOCS.length]);
  }
  // sheets lying on the heap
  const onHeap = [
    [[-0.4, M + 0.53, FZ - 0.2], [0.1, 0.7, 0.12], 2],
    [[0.65, M + 0.48, FZ + 0.45], [-0.15, -0.4, 0.2], 3],
    [[-1.15, M + 0.33, FZ - 0.75], [0.25, 1.4, -0.2], 0],
    [[0.2, M + 0.55, FZ - 0.9], [-0.3, 0.2, 0.1], 1],
    [[-0.9, M + 0.45, FZ + 0.7], [0.35, -0.9, 0.0], 5],
  ];
  for (const [c, r, k] of onHeap) sheet(b, c, r, DOCS[k]);
  // a couple of binders in the heap
  b.box([1.0, M + 0.35, FZ - 0.55], [0.85, 0.22, 0.62], '#3f8fd8', { rot: [0.2, 0.5, 0.3], center: true });
  b.box([-0.45, M + 0.55, FZ + 0.35], [0.78, 0.2, 0.58], '#c8463c', { rot: [-0.25, -0.3, 0.12], center: true });
  // a stream of near-flat sheets arcing down from the input side (-x) into the mouth
  const air = [
    [[-2.3, M + 1.4, 0.6], [0.3, 0.5, 0.25], 0],
    [[-1.7, M + 1.15, 0.3], [-0.2, 0.9, 0.35], 1],
    [[-1.0, M + 0.95, 0.0], [0.35, 1.6, -0.25], 2],
    [[-0.4, M + 0.8, -0.2], [-0.15, 2.3, 0.2], 3],
  ];
  for (const [c, r, k] of air) sheet(b, c, r, DOCS[k], 1.15);

  // the duplicates go in the bin
  b.cyl([1.25, G, -1.25], [0.6, 0.62, 0.6], P.slate, { seg: 12 });
  b.cyl([1.25, G + 0.62, -1.25], [0.66, 0.05, 0.66], P.charcoal, { seg: 12 });
  b.sphere([1.15, G + 0.5, -1.2], [0.32, 0.3, 0.32], P.paper, { detail: 0 });
  b.sphere([1.38, G + 0.55, -1.32], [0.28, 0.26, 0.28], DOCS[1], { detail: 0 });
  b.sphere([1.75, G, -0.75], [0.26, 0.24, 0.26], P.paper, { detail: 0 });

  // the finished checklist: a giant clipboard on a slanted display stand out front, leaning well back
  // so it faces the (elevated) road camera and stays low enough not to hide the stack behind it
  b.group({ at: [2.05, G, 2.35], ry: 0.2 }, (g) => {
    const t = 0.75; // lean back
    const ey = [0, Math.cos(t), -Math.sin(t)];
    const ez = [0, Math.sin(t), Math.cos(t)];
    const C = [0, 1.055, 0]; // board centre (bottom edge ~0.25 m up, top edge ~1.85 m)
    const at = (u, v, w) => [C[0] + u, C[1] + v * ey[1] + w * ez[1], C[2] + v * ey[2] + w * ez[2]];
    const R_ = { rot: [-t, 0, 0], center: true };
    // two triangular cheeks carry the board: their slope runs parallel to the board, 0.01 inside
    // its back face, so the board rests on them (no gap, no coplanar faces)
    const w0 = -0.02;
    const v0 = -(C[1] + w0 * ez[1]) / ey[1]; // where that plane meets the ground
    const zf = v0 * ey[2] + w0 * ez[2];
    const CD = 1.5, CH = (CD * Math.cos(t)) / Math.sin(t);
    for (const x of [-0.62, 0.62]) g.wedge([x, 0, zf - CD / 2], [0.09, CH, CD], P.woodDark);
    g.box(at(0, -1.14, 0.035), [1.7, 0.08, 0.31], P.woodDark, R_); // ledge (touches the board's bottom edge)
    // clipboard + sheet + clip
    g.box(at(0, 0, 0), [1.6, 2.2, 0.06], P.wood, R_);
    g.box(at(0, -0.06, 0.05), [1.4, 1.94, 0.03], P.paper, R_);
    g.box(at(0, 1.03, 0.07), [0.6, 0.18, 0.08], P.steel, { ...R_, mat: 'shiny' });
    // header line + four ticked rows
    g.box(at(-0.12, 0.7, 0.085), [0.9, 0.12, 0.02], P.slate, R_);
    for (let i = 0; i < 4; i++) {
      const v = 0.3 - i * 0.36;
      g.box(at(-0.45, v, 0.08), [0.24, 0.24, 0.03], TICK, { ...R_, mat: 'lit' });
      g.box(at(0.18, v, 0.085), [0.75 - (i % 2) * 0.18, 0.08, 0.02], P.warmGray, R_);
    }
  });

  // ---- input waiting: a crate of mixed binders and spilled sheets ----------------------------------------------
  b.group({ at: [-2.45, G, 0.55], ry: Math.PI / 2 - 0.2 }, (g) => {
    g.box([0, 0, 0], [1.3, 0.6, 0.95], P.wood);
    g.box([0, 0.2, 0.48], [1.3, 0.08, 0.04], P.woodDark);
    ['#c8463c', '#3f8fd8', '#f2c12e', '#5a63c9', '#8cc152'].forEach((c, i) =>
      g.box([-0.5 + i * 0.25, 0.4, 0], [0.2, 0.62, 0.75], c, { rot: [0, 0, (i - 2) * 0.08] }));
  });
  sheet(b, [-1.75, G + 0.02, 1.75], [0, 0.5, 0], DOCS[1]);
  sheet(b, [-2.35, G + 0.02, 2.55], [0, -0.3, 0], DOCS[2]);
  sheet(b, [-1.6, G + 0.037, 2.75], [0.045, 0.9, 0], DOCS[0]); // drapes from the sheet below onto the plaza
}
