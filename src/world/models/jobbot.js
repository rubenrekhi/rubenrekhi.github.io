// Job Application Bot (2024) — a Python bot that applied to jobs automatically.
// A friendly boxy robot on treads (glowing screen face, blinking antenna) waves hello while
// holding up a letter, next to a big blue mailbox overflowing with envelopes. A little conveyor
// belt feeds more letters into the mailbox slot from a tidy stack beside a laptop.
import { P } from './palette.js';

export const meta = { footprint: [7, 6], height: 5, title: 'Job Application Bot' };

const BODY = '#6f8aa8';
const HEAD = '#8ea7c2';
const DARK = '#3c4656';
const MAIL = '#2f60ad';
const MAIL_L = '#4a7fcc';
const PY_BLUE = '#3776ab';
const PY_YELLOW = '#ffd43b';
const STAMP = '#e0574a';
const G = 0.25; // ground (top of plinth)

// A thin box from p0 to p1.
function beam(b, p0, p1, t, color, opts = {}) {
  const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  const u = d.map((v) => v / L);
  const rot = [Math.atan2(u[2], u[1]), 0, -Math.asin(u[0])];
  const c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
  return b.box(c, [t, L, t], color, { ...opts, rot, center: true });
}

// A flat envelope lying in its own xz plane (centre given), optionally with a stamp.
function envelope(b, c, rot, stamp = false) {
  b.box(c, [0.62, 0.04, 0.42], P.paper, { rot, center: true });
  if (stamp) {
    // stamp sits on the envelope's top face, near one corner (local offset rotated with it)
    const [rx, ry, rz] = rot;
    const lx = 0.19, ly = 0.03, lz = -0.1;
    // rotate local offset by Rz then Rx then Ry (YXZ order)
    let x = lx * Math.cos(rz) - ly * Math.sin(rz), y = lx * Math.sin(rz) + ly * Math.cos(rz), z = lz;
    [y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)];
    [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
    b.box([c[0] + x, c[1] + y, c[2] + z], [0.13, 0.03, 0.15], STAMP, { rot, center: true });
  }
}

export function build(b) {
  // ---- plinth --------------------------------------------------------------------------------
  b.box([0, 0, 0], [7, 0.2, 6], P.stone);
  b.box([0, 0.2, 0], [6.8, 0.05, 5.8], P.cream, { mat: 'road' });

  // ---- the robot --------------------------------------------------------------------------------
  b.group({ at: [-1.6, G, 0.2], ry: 0.32 }, (b) => {
    // treads
    for (const x of [-0.56, 0.56]) {
      b.box([x, 0, 0], [0.44, 0.52, 1.25], P.charcoal);
      for (const z of [-0.62, 0.62]) {
        b.cyl([x, 0.26, z], [0.52, 0.44, 0.52], P.charcoal, { rot: [0, 0, Math.PI / 2], center: true, seg: 12 });
        b.cyl([x + Math.sign(x) * 0.24, 0.26, z], [0.28, 0.05, 0.28], P.gold, { rot: [0, 0, Math.PI / 2], center: true, seg: 10 });
      }
    }
    b.box([0, 0.44, 0], [0.84, 0.4, 0.84], DARK); // hips
    // body
    b.box([0, 0.82, 0], [1.6, 1.4, 1.1], BODY);
    b.box([0, 0.94, 0], [1.68, 0.16, 1.18], DARK); // belt
    b.box([0, 1.26, 0.56], [0.86, 0.64, 0.05], DARK); // chest panel
    [PY_BLUE, PY_YELLOW, STAMP].forEach((c, i) => {
      b.cyl([-0.23 + i * 0.23, 1.71, 0.6], [0.16, 0.06, 0.16], c, { rot: [Math.PI / 2, 0, 0], center: true, seg: 10 });
    });
    b.box([0, 1.38, 0.595], [0.6, 0.06, 0.03], P.steel); // grille
    b.box([0, 1.5, 0.595], [0.6, 0.06, 0.03], P.steel);
    b.box([0, 1.1, -0.57], [0.9, 0.9, 0.08], DARK); // back hatch
    b.cyl([0, 2.2, 0], [0.4, 0.27, 0.4], DARK, { seg: 10 }); // neck
    // head with a glowing screen face
    const hy = 2.45;
    b.box([0, hy, 0], [1.45, 1.1, 1.05], HEAD);
    b.box([0, hy + 0.3, -0.545], [0.8, 0.3, 0.05], DARK); // vent plate on the back of the head
    b.box([0, hy + 0.1, 0.535], [1.24, 0.9, 0.05], DARK); // bezel
    b.box([0, hy + 0.16, 0.57], [1.1, 0.78, 0.04], P.screen, { mat: 'lit' });
    for (const x of [-0.23, 0.23]) b.box([x, hy + 0.58, 0.6], [0.16, 0.22, 0.04], P.ink); // eyes
    b.arch([0, hy + 0.4, 0.6], [0.48, 0.22, 0.05], P.ink, { rot: [0, 0, Math.PI], center: true }); // smile
    for (const x of [-0.41, 0.41]) b.box([x, hy + 0.37, 0.6], [0.15, 0.07, 0.04], '#f08a7e'); // cheeks
    for (const x of [-0.785, 0.785]) b.cyl([x, hy + 0.55, 0], [0.38, 0.12, 0.38], P.gold, { rot: [0, 0, Math.PI / 2], center: true, seg: 12 });
    // antenna
    b.cyl([0, hy + 1.1, 0], [0.08, 0.6, 0.08], P.steel, { seg: 6 });
    b.sphere([0, hy + 1.76, 0], [0.24, 0.24, 0.24], P.red, { mat: 'blink', center: true });

    // +x arm raised, holding a letter
    b.sphere([0.92, 1.98, 0], [0.42, 0.42, 0.42], DARK, { center: true });
    beam(b, [0.92, 1.98, 0], [1.3, 1.52, 0.34], 0.24, BODY);
    b.sphere([1.3, 1.52, 0.34], [0.3, 0.3, 0.3], DARK, { center: true });
    beam(b, [1.3, 1.52, 0.34], [1.45, 2.16, 0.6], 0.22, BODY);
    b.box([1.45, 2.16, 0.6], [0.3, 0.24, 0.28], DARK); // claw
    b.box([1.45, 2.36, 0.6], [0.66, 0.44, 0.04], P.paper);
    b.box([1.66, 2.6, 0.625], [0.12, 0.14, 0.02], STAMP);
    // -x arm waving
    b.sphere([-0.92, 1.98, 0], [0.42, 0.42, 0.42], DARK, { center: true });
    beam(b, [-0.92, 1.98, 0], [-1.36, 2.3, 0.12], 0.24, BODY);
    b.sphere([-1.36, 2.3, 0.12], [0.3, 0.3, 0.3], DARK, { center: true });
    beam(b, [-1.36, 2.3, 0.12], [-1.4, 2.92, 0.2], 0.22, BODY);
    b.box([-1.4, 2.92, 0.2], [0.3, 0.32, 0.18], DARK); // mitten hand
    b.box([-1.24, 3.0, 0.2], [0.1, 0.2, 0.14], DARK); // thumb
    // mail satchel on the -x hip, stuffed with letters
    b.box([-0.92, 0.75, 0.05], [0.3, 0.7, 0.8], P.woodDark);
    b.box([-1.08, 1.12, 0.05], [0.04, 0.3, 0.82], P.wood); // flap
    b.box([-0.9, 1.3, -0.05], [0.12, 0.3, 0.5], P.paper, { rot: [0.15, 0, 0] });
    b.box([-0.88, 1.3, 0.22], [0.1, 0.26, 0.44], P.white, { rot: [-0.2, 0, 0] });
  });

  // ---- the mailbox -------------------------------------------------------------------------------
  const MX = 1.15, MZ = -0.5;
  for (const dx of [-0.55, 0.55]) for (const dz of [-0.45, 0.45]) b.box([MX + dx, G, MZ + dz], [0.14, 0.34, 0.14], DARK);
  b.box([MX, G + 0.3, MZ], [1.4, 1.5, 1.2], MAIL);
  b.cyl([MX, G + 1.8, MZ], [1.4, 1.2, 1.4], MAIL, { rot: [Math.PI / 2, 0, 0], center: true, seg: 20 });
  b.box([MX, 1.34, MZ + 0.62], [0.95, 0.4, 0.05], MAIL_L); // pull-down flap
  b.box([MX, 1.6, MZ + 0.66], [0.42, 0.07, 0.06], P.steel); // handle
  b.box([MX, 0.8, MZ + 0.62], [0.52, 0.3, 0.04], P.paper); // label plate
  b.box([MX + 0.715, 1.74, MZ], [0.05, 0.14, 0.78], P.ink); // side slot
  // letters stuck in the slot
  envelope(b, [MX + 0.86, 1.78, MZ - 0.12], [0, 0.15, -0.35]);
  envelope(b, [MX + 0.84, 1.74, MZ + 0.16], [0, -0.2, -0.2], true);

  // overflowing heap on top
  b.dome([MX, G + 2.45, MZ], [1.0, 0.42, 0.95], P.paper);
  const heap = [
    [-0.55, 0.0, 0.2, 0.05], [-0.25, 0.25, -0.3, 0.0], [0.05, -0.2, 0.5, 0.0], [0.4, 0.15, -0.15, 0.08],
    [0.6, -0.2, 0.4, 0.0], [-0.1, 0.05, 0.1, 0.38], [0.25, -0.05, -0.6, 0.3], [-0.4, -0.3, 0.9, 0.12],
  ];
  heap.forEach(([phi, dz, ry, lift], i) => {
    const r = 0.72 + lift;
    const c = [MX + Math.sin(phi) * r, G + 1.8 + Math.cos(phi) * r, MZ + dz];
    envelope(b, c, [0.12 * ((i % 3) - 1), ry, -phi], i % 2 === 0);
  });

  // spilled on the ground
  for (const [x, z, ry, st] of [
    [0.1, 0.65, 0.4, true], [0.7, 0.9, -0.5, false], [1.9, 0.6, 0.9, true], [2.3, -1.4, 0.2, false], [-0.2, -1.2, -0.8, true],
    [-1.0, 1.75, 0.3, false], [-2.6, 1.3, -0.6, true],
  ]) envelope(b, [x, G + 0.02, z], [0, ry, 0], st);

  // ---- little extras: a potted topiary and a signpost pointing to the mailbox -------------------
  b.frustum([-2.75, G, -2.1], [0.9, 0.7, 0.9], P.terracotta, { rot: [Math.PI, 0, 0] });
  b.cone([-2.75, G + 0.6, -2.1], [0.9, 1.5, 0.9], P.pine, { mat: 'conifer', seg: 10 }); // evergreen topiary
  b.cyl([-2.85, G, 2.35], [0.12, 1.75, 0.12], P.woodDark, { seg: 8 });
  b.box([-2.62, G + 1.25, 2.41], [0.9, 0.44, 0.07], P.waterlooGold);
  b.pyramid([-2.0, G + 1.47, 2.41], [0.66, 0.36, 0.07], P.waterlooGold, { rot: [0, 0, -Math.PI / 2], center: true });
  b.box([-2.66, G + 1.34, 2.455], [0.44, 0.26, 0.03], P.paper); // envelope icon
  b.box([-2.5, G + 1.5, 2.475], [0.08, 0.08, 0.02], STAMP);

  // ---- conveyor feeding the slot ---------------------------------------------------------------
  const lo = [3.15, 0.95], hi = [MX + 0.88, 1.66]; // [x, y] of belt centre line ends
  const dx = hi[0] - lo[0], dy = hi[1] - lo[1];
  const L = Math.hypot(dx, dy);
  const th = Math.atan2(-dy, -dx); // box x-axis runs from hi to lo
  const nx = -Math.sin(th), ny = Math.cos(th);
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  b.box([mid[0], mid[1], MZ], [L, 0.1, 0.62], DARK, { rot: [0, 0, th], center: true });
  for (const s of [-1, 1]) {
    b.box([mid[0] + nx * 0.06, mid[1] + ny * 0.06, MZ + s * 0.34], [L + 0.1, 0.16, 0.06], P.waterlooGold, { rot: [0, 0, th], center: true });
  }
  for (const [x, y] of [lo, hi]) b.cyl([x, y, MZ], [0.2, 0.74, 0.2], P.steel, { rot: [Math.PI / 2, 0, 0], center: true, seg: 10 });
  for (const s of [-1, 1]) {
    b.box([lo[0], G, MZ + s * 0.25], [0.1, lo[1] - G - 0.05, 0.1], P.steel);
    b.box([hi[0] + 0.12, G, MZ + s * 0.25], [0.1, hi[1] - G - 0.08, 0.1], P.steel);
  }
  for (const t of [0.2, 0.5, 0.8]) {
    const x = lo[0] + dx * t + nx * 0.07, y = lo[1] + dy * t + ny * 0.07;
    envelope(b, [x, y, MZ + (t - 0.5) * 0.1], [0, (t - 0.5) * 0.5, th], t === 0.5);
  }
  b.box([lo[0] + 0.05, G, MZ], [0.42, 0.42, 0.36], P.slate); // motor

  // ---- crate with a tidy stack of envelopes and the laptop running the bot --------------------
  const CX = 2.6, CZ = 1.95;
  b.box([CX, G, CZ], [1.5, 0.6, 0.85], P.wood);
  b.box([CX, G + 0.6, CZ], [1.54, 0.06, 0.89], P.woodDark);
  for (let i = 0; i < 6; i++) {
    b.box([CX + 0.38, G + 0.66 + i * 0.06, CZ + 0.02], [0.52, 0.055, 0.36], i % 2 ? P.paper : P.white, { rot: [0, (i % 3 - 1) * 0.06, 0] });
  }
  // laptop: base + tilted lid with a Python-coloured "code" screen
  b.box([CX - 0.35, G + 0.66, CZ + 0.05], [0.6, 0.04, 0.42], P.slate);
  b.box([CX - 0.35, G + 0.9, CZ - 0.19], [0.6, 0.42, 0.04], P.slate, { rot: [-0.25, 0, 0], center: true });
  b.box([CX - 0.35, G + 0.9, CZ - 0.165], [0.52, 0.34, 0.02], P.ink, { rot: [-0.25, 0, 0], center: true, mat: 'lit' });
  b.box([CX - 0.42, G + 0.95, CZ - 0.165], [0.3, 0.05, 0.03], PY_BLUE, { rot: [-0.25, 0, 0], center: true, mat: 'lit' });
  b.box([CX - 0.37, G + 0.86, CZ - 0.14], [0.36, 0.05, 0.03], PY_YELLOW, { rot: [-0.25, 0, 0], center: true, mat: 'lit' });
}
