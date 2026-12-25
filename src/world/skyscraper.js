// Company skyscrapers, each modelled on a real tower type so they read like a real skyline:
//
//   'salesforce'  Salesforce Tower, San Francisco: a square shaft with rounded corners, pearl-white
//                 sunshade fins and spandrels, tapering in its upper third into an open lattice crown.
//   'onewtc'      One World Trade Center, New York: a glass cube base, then a shaft whose corners
//                 chamfer away as it rises until the top is a square turned 45°, and a spire.
//   'shanghai'    Shanghai Tower: a rounded plan that twists and tapers as it climbs.
//   'fremont'     181 Fremont, San Francisco: a slender glass tower inside a white diagonal
//                 exoskeleton, with a sloping glass top.
//   'park432'     432 Park Avenue, New York: a slender white concrete grid of square windows, with
//                 open mechanical floors every dozen storeys.
//   'deco'        New York Art Deco (30 Rockefeller Plaza, the Empire State): limestone piers
//                 running unbroken up the facade, wedding-cake setbacks and a lit lantern.
//
// Original models in the spirit of those buildings, not replicas. Everything is boxes built from
// floor plates and facade segments. Curtain walls use the reflective 'curtain' glass (materials.js),
// one prim per pane, so reflections break at the joints and offices light one by one at night.
//
//   cfg = { type, x, z, w, d, h, glass, logo, logoSide, logoBase }
//   skyscraper(b, cfg)   builds the tower into the model builder
//   towerSign(cfg)       where its logos go: { faces:[{x,y,z,ry,w,h,logo}], y } in model space
import { P } from './models/palette.js';
import { LOGOS } from './logos.js';

const FH = 4; // storey height (m)

// ---------------------------------------------------------------------------------------- plan

/** Corner points of a chamfered rectangle (w × d, corner cut c), rotated by rot, round (cx, cz). */
function outline(cx, cz, w, d, c, rot = 0) {
  const hw = w / 2;
  const hd = d / 2;
  c = Math.min(c, hw - 0.01, hd - 0.01);
  const pts = c > 0.05
    ? [[-hw + c, hd], [hw - c, hd], [hw, hd - c], [hw, -hd + c], [hw - c, -hd], [-hw + c, -hd], [-hw, -hd + c], [-hw, hd - c]]
    : [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]];
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  // rotate like a group's ry: local x -> (cos, -sin), local z -> (sin, cos)
  return pts.map(([x, z]) => [cx + x * cs + z * sn, cz - x * sn + z * cs]);
}

/** The straight sides of an outline: { mx, mz, L, ry, nx, nz } with +z (normal) pointing out. */
function sides(pts, cx, cz) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[(i + 1) % pts.length];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.2) continue;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    let nx = (bz - az) / L;
    let nz = -(bx - ax) / L;
    if (nx * (mx - cx) + nz * (mz - cz) < 0) {
      nx = -nx;
      nz = -nz;
    }
    out.push({ mx, mz, L, nx, nz, ry: Math.atan2(nx, nz) });
  }
  return out;
}

/** A solid floor plate / core for a chamfered rectangle: two crossing boxes and four corner wedges. */
function plate(b, cx, y, cz, w, d, c, rot, h, color, mat = 'metal') {
  c = Math.min(c, w / 2 - 0.01, d / 2 - 0.01);
  b.group({ at: [cx, 0, cz], ry: rot }, (g) => {
    if (c <= 0.05) {
      g.box([0, y, 0], [w, h, d], color, { mat });
      return;
    }
    g.box([0, y, 0], [w - 2 * c, h, d], color, { mat });
    g.box([0, y, 0], [w, h, d - 2 * c], color, { mat });
    const s = c * Math.SQRT2;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.box([sx * (w / 2 - c), y, sz * (d / 2 - c)], [s, h, s], color, { mat, rot: [0, Math.PI / 4, 0] });
  });
}

// ------------------------------------------------------------------------------------ facades

/** Deterministic 0..1 sequence. */
function seeded(seed) {
  let v = seed >>> 0 || 1;
  return () => ((v = (v * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * A pane colour. The glass materials use it only for the glow after dark (by day the glass shows
 * the sky), so this sets each office's light: about a quarter dark, the rest warm white with a
 * little variation, so the company towers read as busy, evenly lit offices at night.
 */
const OFFICE = 0xffe6c4;
function pane(glass, rnd) {
  const k = rnd() < 0.25 ? 0.08 : 0.72 + 0.28 * rnd();
  const ch = (sh) => Math.round(((OFFICE >> sh) & 255) * k).toString(16).padStart(2, '0');
  return '#' + ch(16) + ch(8) + ch(0);
}

/**
 * Curtain wall on one side, `floors` storeys from y: a spandrel band and a row of panes per floor,
 * and vertical fins at the pane joints. f = { glass, spandrel, sp, paneW, fin, finD, finW, rnd }.
 */
function curtain(b, s, y, floors, f) {
  const n = Math.max(1, Math.round(s.L / (f.paneW || 1.6)));
  const pw = s.L / n;
  const sp = f.sp ?? 0.9;
  b.group({ at: [s.mx, 0, s.mz], ry: s.ry }, (g) => {
    for (let k = 0; k < floors; k++) {
      const fy = y + k * FH;
      g.box([0, fy, 0.0], [s.L, sp, 0.14], f.spandrel, { mat: f.spMat || 'metal' });
      for (let i = 0; i < n; i++) g.box([-s.L / 2 + (i + 0.5) * pw, fy + sp, 0.0], [pw - 0.06, FH - sp, 0.1], pane(f.glass, f.rnd), { mat: 'curtain' });
    }
    if (f.finD) for (let i = 0; i <= n; i++) g.box([-s.L / 2 + i * pw, y, f.finD / 2], [f.finW || 0.12, floors * FH, f.finD], f.fin, { mat: f.finMat || 'metal' });
  });
}

/** A concrete grid with square punched windows (432 Park): one bay per ~3.2 m. */
function grid(b, s, y, floors, f) {
  const n = Math.max(1, Math.round(s.L / 3.2));
  const pw = s.L / n;
  b.group({ at: [s.mx, 0, s.mz], ry: s.ry }, (g) => {
    for (let k = 0; k < floors; k++) {
      const fy = y + k * FH;
      g.box([0, fy, 0.08], [s.L + 0.02, 0.75, 0.3], f.frame, { mat: 'concrete' });
      for (let i = 0; i < n; i++) g.box([-s.L / 2 + (i + 0.5) * pw, fy + 0.75, -0.12], [pw - 0.8, FH - 0.75, 0.1], pane(f.glass, f.rnd), { mat: 'win' });
    }
    for (let i = 0; i <= n; i++) g.box([-s.L / 2 + i * pw, y, 0.08], [0.8, floors * FH, 0.3], f.frame, { mat: 'concrete' });
  });
}

/** Art Deco limestone: unbroken piers every ~2.3 m, windows and dark spandrels recessed between. */
function piers(b, s, y, floors, f) {
  const n = Math.max(2, Math.round(s.L / 2.3));
  const pw = s.L / n;
  b.group({ at: [s.mx, 0, s.mz], ry: s.ry }, (g) => {
    for (let i = 0; i <= n; i++) g.box([-s.L / 2 + i * pw, y, 0.12], [i === 0 || i === n ? 0.9 : 0.6, floors * FH, 0.4], f.stone, { mat: 'stone' });
    for (let k = 0; k < floors; k++) {
      const fy = y + k * FH;
      for (let i = 0; i < n; i++) {
        const u = -s.L / 2 + (i + 0.5) * pw;
        g.box([u, fy, -0.05], [pw - 0.5, 1.1, 0.1], f.spandrel, { mat: 'metal' });
        g.box([u, fy + 1.1, -0.1], [pw - 0.5, FH - 1.3, 0.1], pane(f.glass, f.rnd), { mat: 'win' });
      }
    }
    g.box([0, y + floors * FH - 0.3, 0.1], [s.L + 0.1, 0.3, 0.42], f.stone, { mat: 'stone' });
  });
}

/** Logo face on side s at height yc, size fitted to the side (margin each end), off the wall by off. */
function logoOn(s, yc, logo, off, maxH, margin = 0.6) {
  const a = LOGOS[logo]?.aspect || 768 / 288;
  let w = s.L - 2 * margin;
  let h = w / a;
  if (h > maxH) {
    h = maxH;
    w = h * a;
  }
  return { x: s.mx + s.nx * off, y: yc, z: s.mz + s.nz * off, ry: s.ry, w, h, logo };
}

const RED = '#ff3b30';
function beacon(b, x, y, z, r = 0.35) {
  b.sphere([x, y, z], [r, r, r], RED, { mat: 'blink' });
}

/** Lobby: a double-height glass base on every side, a canopy over the front door. */
function lobby(b, cx, cz, w, d, c, glass, frame) {
  const S = sides(outline(cx, cz, w, d, c), cx, cz);
  for (const s of S) curtain(b, s, 0, 2, { glass: '#bcd0da', spandrel: frame, sp: 0.4, paneW: 2.4, fin: frame, finD: 0.25, finW: 0.18, rnd: seeded(7) });
  const front = S.find((s) => s.nz > 0.9) || S[0];
  b.group({ at: [front.mx, 0, front.mz], ry: front.ry }, (g) => {
    g.box([0, 4.4, 1.3], [Math.min(6, front.L * 0.6), 0.3, 2.6], frame, { mat: 'metal' });
    g.box([0, 0, 0.12], [2.4, 3.2, 0.1], P.warmLight, { mat: 'win' });
  });
  plate(b, cx, 0, cz, w - 0.3, d - 0.3, Math.max(0, c - 0.15), 0, 8, '#22262b');
}

// ---------------------------------------------------------------------------------- archetypes

const TYPES = {
  /** Salesforce Tower-like. */
  salesforce(b, cfg, logos) {
    const { x: cx, z: cz, w, d, h } = cfg;
    const rnd = seeded(11);
    const N = Math.round((h * 0.86) / FH); // glazed floors; the crown above is open lattice
    const C = Math.round((h * 0.14) / FH);
    const glass = cfg.glass || '#cfe0ec';
    const pearl = '#ebe7de';
    const size = (k) => {
      const t = k / (N + C);
      const s = t < 0.55 ? 1 : 1 - 0.24 * Math.pow((t - 0.55) / 0.45, 1.2);
      return { w: w * s, d: d * s, c: 1.2 * s };
    };
    lobby(b, cx, cz, w, d, 1.2, glass, pearl);
    for (let k = 2; k < N + C; k++) {
      const p = size(k);
      const y = k * FH;
      const S = sides(outline(cx, cz, p.w, p.d, p.c), cx, cz);
      if (k < N) {
        plate(b, cx, y, cz, p.w - 0.3, p.d - 0.3, p.c - 0.12, 0, FH, '#1d232b');
        for (const s of S) curtain(b, s, y, 1, { glass, spandrel: pearl, sp: 0.75, paneW: 1.5, fin: pearl, finD: 0.32, finW: 0.14, rnd });
      } else {
        // crown: the fins and spandrels carry on as an open lattice round a lit core
        plate(b, cx, y, cz, p.w * 0.55, p.d * 0.55, p.c * 0.5, 0, FH, glass, 'win');
        for (const s of S) {
          b.group({ at: [s.mx, 0, s.mz], ry: s.ry }, (g) => {
            g.box([0, y, 0], [s.L, 0.45, 0.3], pearl, { mat: 'metal' });
            const n = Math.max(1, Math.round(s.L / 1.5));
            for (let i = 0; i <= n; i++) g.box([-s.L / 2 + (i * s.L) / n, y, 0.1], [0.14, FH, 0.32], pearl, { mat: 'metal' });
          });
        }
      }
    }
    const top = size(N + C);
    const ty = (N + C) * FH;
    plate(b, cx, ty, cz, top.w, top.d, top.c, 0, 0.5, pearl);
    beacon(b, cx, ty + 1, cz);
    // logos on the four main faces, over the top glazed floors just under the crown
    if (logos) {
      const k0 = N - 2;
      const p = size(k0);
      const S = sides(outline(cx, cz, p.w, p.d, p.c), cx, cz).filter((s) => s.L > p.c * 2);
      for (const s of S) logos.push(logoOn(s, k0 * FH + FH, Math.abs(s.nz) > 0.5 ? cfg.logo : cfg.logoSide || cfg.logo, 0.45, 2 * FH - 1.2));
    }
  },

  /** One World Trade Center-like. */
  onewtc(b, cfg, logos) {
    const { x: cx, z: cz, w, h } = cfg;
    const rnd = seeded(23);
    const glass = cfg.glass || '#b9cbd8';
    const steel = '#8f9aa5';
    const BASE = 5; // floors of the cube base
    const N = Math.round(h / FH);
    // base: a glass cube with tall fins (the real one has prismatic glass fins over a concrete base)
    lobby(b, cx, cz, w, w, 0, glass, steel);
    const SB = sides(outline(cx, cz, w, w, 0), cx, cz);
    plate(b, cx, 2 * FH, cz, w - 0.3, w - 0.3, 0, 0, (BASE - 2) * FH, '#20262c');
    for (const s of SB) curtain(b, s, 2 * FH, BASE - 2, { glass: '#d5dde2', spandrel: '#c9cfd4', sp: 0.25, paneW: 0.9, fin: '#e4e8ea', finD: 0.3, finW: 0.1, rnd });
    b.box([cx, BASE * FH, cz], [w + 0.3, 0.4, w + 0.3], steel, { mat: 'metal' });
    // shaft: square at the bottom, a square turned 45° at the top
    const a = w * 0.9;
    const size = (k) => {
      const t = (k - BASE) / (N - BASE);
      const ww = a * (1 - 0.2 * t);
      return { w: ww, c: (ww / 2) * t * 0.95 };
    };
    for (let k = BASE; k < N; k++) {
      const p = size(k);
      const y = k * FH + 0.4;
      plate(b, cx, y, cz, p.w - 0.3, p.w - 0.3, Math.max(0, p.c - 0.12), 0, FH, '#1b2129');
      for (const s of sides(outline(cx, cz, p.w, p.w, p.c), cx, cz)) curtain(b, s, y, 1, { glass, spandrel: '#56636f', sp: 0.5, paneW: 1.5, rnd });
    }
    // parapet, a lit ring, and the spire
    const p = size(N);
    const ty = N * FH + 0.4;
    plate(b, cx, ty, cz, p.w, p.w, p.c, 0, 1.6, steel);
    b.cyl([cx, ty + 1.6, cz], [3.2, 1.4, 3.2], '#d8e2ea', { seg: 16, mat: 'lit' });
    b.cyl([cx, ty + 3, cz], [2.6, 0.5, 2.6], steel, { seg: 16, mat: 'metal' });
    b.cyl([cx, ty + 3.5, cz], [0.9, 10, 0.9], '#e9edf0', { seg: 10, mat: 'metal' });
    for (const yy of [6, 10]) b.cyl([cx, ty + 3.5 + yy, cz], [1.3, 0.4, 1.3], steel, { seg: 10, mat: 'metal' });
    b.cyl([cx, ty + 13.5, cz], [0.35, 12, 0.35], '#e9edf0', { seg: 8, mat: 'metal' });
    beacon(b, cx, ty + 25.5, cz, 0.45);
    if (logos) {
      // the wordmark over the front and back of the cube base, the feather on its sides
      for (const s of SB) logos.push(logoOn(s, BASE * FH - 6, Math.abs(s.nz) > 0.5 ? cfg.logo : cfg.logoSide || cfg.logo, 0.4, 5));
      // the feather high on the four chamfer faces, where they are widest
      const k = Math.round(BASE + (N - BASE) * 0.8);
      const q = size(k);
      for (const s of sides(outline(cx, cz, q.w, q.w, q.c), cx, cz).filter((s) => Math.abs(s.nx) > 0.3 && Math.abs(s.nz) > 0.3)) logos.push(logoOn(s, k * FH + 0.4 + FH / 2, cfg.logoSide || cfg.logo, 0.2, FH * 1.6, 0.4));
    }
  },

  /** Shanghai Tower-like. */
  shanghai(b, cfg, logos) {
    const { x: cx, z: cz, w, d, h } = cfg;
    const rnd = seeded(37);
    const glass = cfg.glass || '#c8d8de';
    const PODIUM = 3;
    const N = Math.round(h / FH);
    const TWIST = (110 * Math.PI) / 180;
    const pw = cfg.podiumW || w * 1.3;
    const pd = cfg.podiumD || d * 0.9;
    const pz = cz + (cfg.podiumZ || 0);
    // a low glass podium in front with the wordmark over its entrance
    const SP = sides(outline(cx, pz, pw, pd, 0.8), cx, pz);
    plate(b, cx, 0, pz, pw - 0.3, pd - 0.3, 0.65, 0, PODIUM * FH, '#20262c');
    for (const s of SP) curtain(b, s, 0, PODIUM, { glass: '#c3d5dc', spandrel: '#aab4bb', sp: 0.5, paneW: 2, fin: '#d9dee1', finD: 0.2, finW: 0.12, rnd });
    b.box([cx, PODIUM * FH, pz], [pw + 0.2, 0.35, pd + 0.2], '#aab4bb', { mat: 'metal' });
    const size = (k) => {
      const t = k / N;
      const s = 1 - 0.42 * t;
      return { w: w * s, d: d * s, c: Math.min(w, d) * s * 0.3, rot: t * TWIST };
    };
    for (let k = 0; k < N; k++) {
      const p = size(k);
      const y = k * FH;
      plate(b, cx, y, cz, p.w - 0.3, p.d - 0.3, p.c - 0.1, p.rot, FH, '#1d242a');
      for (const s of sides(outline(cx, cz, p.w, p.d, p.c, p.rot), cx, cz)) curtain(b, s, y, 1, { glass, spandrel: '#7f8c94', sp: 0.45, paneW: 1.6, rnd });
      if (k % 12 === 11) plate(b, cx, y + FH - 0.3, cz, p.w + 0.4, p.d + 0.4, p.c + 0.2, p.rot, 0.3, '#b8c2c8');
    }
    // the top: a sloping glass cap on the last plate
    const p = size(N);
    const ty = N * FH;
    plate(b, cx, ty, cz, p.w, p.d, p.c, p.rot, 0.6, '#b8c2c8');
    b.group({ at: [cx, 0, cz], ry: p.rot }, (g) => g.wedge([0, ty + 0.6, 0], [p.w * 0.9, 5, p.d * 0.9], glass, { mat: 'curtain' }));
    beacon(b, cx, ty + 6, cz);
    if (logos) {
      for (const s of SP.filter((s) => s.nz > 0.9)) logos.push(logoOn(s, PODIUM * FH - 1.8, cfg.logoBase || cfg.logo, 0.3, 2.6, 0.8));
      const k = Math.round(N * 0.86);
      const q = size(k);
      for (const s of sides(outline(cx, cz, q.w, q.d, q.c, q.rot), cx, cz).filter((s) => s.L > q.c * 1.6)) logos.push(logoOn(s, k * FH + FH, cfg.logo, 0.2, 2 * FH - 1, 0.5));
    }
  },

  /** 181 Fremont-like. */
  fremont(b, cfg, logos) {
    const { x: cx, z: cz, w, d, h } = cfg;
    const rnd = seeded(41);
    const glass = cfg.glass || '#d4e2e8';
    const white = '#eef0ef';
    const N = Math.round(h / FH);
    const BR = 6; // floors per brace bay
    const top = N - 3; // braced floors; the logo floors and the sloped top above
    lobby(b, cx, cz, w, d, 0, glass, white);
    const S = sides(outline(cx, cz, w, d, 0), cx, cz);
    plate(b, cx, 2 * FH, cz, w - 0.3, d - 0.3, 0, 0, (N - 2) * FH, '#1e252c');
    for (const s of S) curtain(b, s, 2 * FH, N - 2, { glass, spandrel: '#9aa6ae', sp: 0.4, paneW: 1.5, fin: white, finD: 0.12, finW: 0.08, rnd });
    // the exoskeleton: corner columns, a big X per bay on every face, a ring beam at each bay
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box([cx + (sx * w) / 2, 0, cz + (sz * d) / 2], [0.9, top * FH, 0.9], white, { mat: 'metal' });
    for (let y0 = 2 * FH; y0 + BR * FH <= top * FH + 0.1; y0 += BR * FH) {
      const bh = BR * FH;
      for (const s of S) {
        b.group({ at: [s.mx, 0, s.mz], ry: s.ry }, (g) => {
          const len = Math.hypot(s.L, bh);
          const ang = Math.atan2(bh, s.L);
          g.box([0, y0 + bh / 2, 0.45], [len, 0.55, 0.45], white, { mat: 'metal', center: true, rot: [0, 0, ang] });
          g.box([0, y0 + bh / 2, 0.45], [len, 0.55, 0.45], white, { mat: 'metal', center: true, rot: [0, 0, -ang] });
          g.box([0, y0 + bh - 0.35, 0.4], [s.L + 0.9, 0.7, 0.5], white, { mat: 'metal' });
        });
      }
    }
    // the sloping glass top
    const ty = N * FH;
    plate(b, cx, ty, cz, w + 0.2, d + 0.2, 0, 0, 0.5, white);
    b.group({ at: [cx, 0, cz], ry: Math.PI / 2 }, (g) => g.wedge([0, ty + 0.5, 0], [d, 7, w], glass, { mat: 'curtain' }));
    beacon(b, cx - w * 0.45, ty + 7.2, cz);
    if (logos) for (const s of S) logos.push(logoOn(s, top * FH + 1.5 * FH, Math.abs(s.nz) > 0.5 ? cfg.logo : cfg.logoSide || cfg.logo, 0.3, 2 * FH, 0.9));
  },

  /** 432 Park Avenue-like. */
  park432(b, cfg, logos) {
    const { x: cx, z: cz, w, d, h } = cfg;
    const rnd = seeded(53);
    const glass = cfg.glass || '#c9d3d6';
    const frame = cfg.frame || '#ecebe6';
    const N = Math.round(h / FH);
    lobby(b, cx, cz, w, d, 0, glass, '#3b3f44');
    const S = sides(outline(cx, cz, w, d, 0), cx, cz);
    const TOPB = N - 2; // the top two floors are a solid concrete band that carries the logo
    for (let k0 = 2; k0 < TOPB; k0 += 12) {
      const n = Math.min(10, TOPB - k0);
      plate(b, cx, k0 * FH, cz, w - 0.3, d - 0.3, 0, 0, n * FH, '#24282c');
      for (const s of S) grid(b, s, k0 * FH, n, { glass, frame, rnd });
      if (k0 + n < TOPB) {
        // an open mechanical double floor: the frame only, a dark core with a lit ring
        const y = (k0 + n) * FH;
        plate(b, cx, y, cz, w * 0.6, d * 0.6, 0, 0, 2 * FH, '#2e3236', 'concrete');
        for (const s of S) {
          b.group({ at: [s.mx, 0, s.mz], ry: s.ry }, (g) => {
            const m = Math.max(1, Math.round(s.L / 3.2));
            for (let i = 0; i <= m; i++) g.box([-s.L / 2 + (i * s.L) / m, y, 0.08], [0.8, 2 * FH, 0.3], frame, { mat: 'concrete' });
            g.box([0, y + 2 * FH - 0.75, 0.08], [s.L + 0.02, 0.75, 0.3], frame, { mat: 'concrete' });
          });
        }
      }
    }
    plate(b, cx, TOPB * FH, cz, w + 0.46, d + 0.46, 0, 0, 2 * FH, frame, 'concrete');
    const ty = N * FH;
    b.box([cx, ty, cz], [w + 0.1, 0.8, d + 0.1], frame, { mat: 'concrete' });
    beacon(b, cx + w * 0.4, ty + 1.1, cz + d * 0.4, 0.25);
    beacon(b, cx - w * 0.4, ty + 1.1, cz + d * 0.4, 0.25);
    if (logos) {
      for (const s of S) logos.push(logoOn(s, TOPB * FH + FH, cfg.logo, 0.29, 2 * FH - 1.6, 0.9));
    }
  },

  /** New York Art Deco setback tower. */
  deco(b, cfg, logos) {
    const { x: cx, z: cz, w, d, h } = cfg;
    const rnd = seeded(67);
    const glass = cfg.glass || '#ffe2a8';
    const stone = cfg.stone || P.limestone;
    const spandrel = cfg.spandrel || '#4d4238';
    const N = Math.round(h / FH);
    const tiers = [[0, 0.6, 1, 1], [0.6, 0.8, 0.84, 0.8], [0.8, 0.94, 0.66, 0.6]];
    let last = null;
    for (const [a, z, sw, sd] of tiers) {
      const k0 = Math.round(N * a);
      const k1 = Math.round(N * z);
      const tw = w * sw;
      const td = d * sd;
      const S = sides(outline(cx, cz, tw, td, 0), cx, cz);
      plate(b, cx, k0 * FH, cz, tw - 0.3, td - 0.3, 0, 0, (k1 - k0) * FH, '#2a2622');
      const g0 = k0 === 0 ? 2 : k0;
      for (const s of S) piers(b, s, g0 * FH, k1 - g0, { stone, spandrel, glass, rnd });
      // a setback terrace with a stone parapet
      b.box([cx, k1 * FH, cz], [tw + 0.3, 1.0, td + 0.3], stone, { mat: 'stone' });
      last = { k0, k1, tw, td, S };
    }
    // a bronze-and-stone entrance at the base
    const S0 = sides(outline(cx, cz, w, d, 0), cx, cz);
    for (const s of S0) {
      b.group({ at: [s.mx, 0, s.mz], ry: s.ry }, (g) => {
        g.box([0, 0, 0.05], [s.L, 2 * FH, 0.5], stone, { mat: 'stone' });
        const n = Math.max(1, Math.round(s.L / 3));
        for (let i = 0; i < n; i++) g.box([-s.L / 2 + (i + 0.5) * (s.L / n), 0.6, 0.32], [s.L / n - 1.2, 2 * FH - 2, 0.1], '#ffe2a8', { mat: 'win' });
      });
    }
    // crown: a lit lantern, a stepped cap and a mast
    const ty = last.k1 * FH + 1;
    b.box([cx, ty, cz], [last.tw * 0.62, 5, last.td * 0.62], glass, { mat: 'win' });
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) b.box([cx + sx * last.tw * 0.31, ty, cz + sz * last.td * 0.31], [0.4, 5, 0.4], stone, { mat: 'stone' });
    b.box([cx, ty + 5, cz], [last.tw * 0.7, 0.8, last.td * 0.7], stone, { mat: 'stone' });
    b.box([cx, ty + 5.8, cz], [last.tw * 0.45, 1.6, last.td * 0.45], stone, { mat: 'stone' });
    b.cyl([cx, ty + 7.4, cz], [0.3, 9, 0.3], P.steel, { seg: 8, mat: 'metal' });
    beacon(b, cx, ty + 16.4, cz);
    if (logos) for (const s of last.S) logos.push(logoOn(s, (last.k0 + last.k1) * FH * 0.5 + FH, cfg.logo, 0.5, Math.min(9, (last.k1 - last.k0) * FH - 3), 1.0));
  },
};

export function skyscraper(b, cfg) {
  TYPES[cfg.type](b, cfg, null);
}

// a builder that records nothing, so towerSign can run the same geometry code for logo positions
const NULL = new Proxy({}, { get: (_, k) => (k === 'group' ? (o, fn) => fn(NULL) : () => null) });

/** Where the tower's logos go (model space). y = the bottom of the highest logo (labels hang below it). */
export function towerSign(cfg) {
  const faces = [];
  TYPES[cfg.type](NULL, cfg, faces);
  return { faces, y: Math.max(...faces.map((f) => f.y - f.h / 2)), logo: cfg.logo };
}

/**
 * The tower's forecourt on a w × d lot: a stone plinth, paving, a planted strip along the front
 * with low hedges and street trees in pits, benches, and bollards at the kerb.
 */
export function plaza(b, w, d, { paving = P.stone, front = d / 2 } = {}) {
  b.box([0, 0, 0], [w, 0.2, d], P.concrete, { mat: 'concrete' });
  b.box([0, 0.2, 0], [w - 0.3, 0.05, d - 0.3], paving, { mat: 'road' });
  const z = front - 1.1;
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 - 2.2);
    b.box([x, 0.25, z], [2.8, 0.45, 1.1], P.stone, { mat: 'stone' });
    b.box([x, 0.7, z], [2.6, 0.5, 0.9], '#4f7a3f');
    b.box([x - sx * 2.4, 0.25, z + 0.1], [1.8, 0.42, 0.5], '#8c6a4c'); // bench seat
    b.box([x - sx * 2.4, 0.25, z + 0.1], [1.6, 0.25, 0.4], P.charcoal, { mat: 'metal' });
  }
  for (let i = -2; i <= 2; i++) b.cyl([i * (w / 5.5), 0.25, front - 0.25], [0.12, 0.85, 0.12], P.charcoal, { seg: 8, mat: 'metal' });
}
