// Company skyscrapers, each a copy of one real tower, proportions kept and scaled to fit:
//
//   'salesforce'  Salesforce Tower, San Francisco            (Stripe)
//   'onewtc'      One World Trade Center, New York           (Robinhood)
//   'swfc'        Shanghai World Financial Center            (Prime Intellect)
//   'hearst'      Hearst Tower, New York                     (Shopify)
//   'park432'     432 Park Avenue, New York                  (Jenna AI)
//   'chrysler'    Chrysler Building, New York                (Sevino)
//
//   cfg = { type, x, z, w, d, h, logo, logoSide, logoBase }
//   skyscraper(b, cfg)   builds the tower into the model builder
//   towerSign(cfg)       where its logos go: { faces:[{x,y,z,ry,w,h,logo}], y } in model space
import { P } from './models/palette.js';
import { LOGOS } from './logos.js';
import { GLOW, scaled, rect, chamf, rrect, ring, loft, cap, fins, vfins, bays, brace, beacon, logoAt } from './icons.js';

// Each company tower is one real skyscraper, written in that building's own metres with the kit in
// icons.js and scaled to fit cfg.w × cfg.d × cfg.h (true proportions). build(k, cfg, logos) pushes
// logo faces (world metres, relative to the tower's centre) when logos is given.
const PEARL = '#ece8df';
const SILVER = '#c9ced2';
const STAINLESS = '#d3d6d9';
const BRICK = '#e8e4da';
const GREY_BRICK = '#5a5e63';
const aspectOf = (logo) => LOGOS[logo]?.aspect || 768 / 288;
const lg = (k, f, y, logo, maxW, maxH, u = 0, off = 0.14) => logoAt(k, f, y, logo, aspectOf(logo), maxW, maxH, u, off);

/**
 * A street entrance centred on the +z face at z (real metres): glass doors in a dark frame, a
 * flat canopy and a step, all sized in world metres so they read at human scale.
 */
function entrance(k, z, trim) {
  // written straight to the world builder: doors are sized for people, not scaled with the tower
  const w = k.raw;
  const zz = z * k.s;
  w.box([0, 0, zz - 0.1], [4.2, 4.0, 0.4], '#1d2126', { mat: 'metal' });
  w.box([0, 0.1, zz + 0.08], [3.8, 3.7, 0.08], '#b9c6cc', { mat: 'win' });
  for (const x of [-1.9, 0, 1.9]) w.box([x, 0, zz + 0.14], [0.1, 3.8, 0.1], '#1d2126', { mat: 'metal' });
  w.box([0, 4.4, zz + 1.2], [5.6, 0.26, 2.6], '#2a2f35', { mat: 'metal' });
  w.box([0, 4.32, zz + 1.2], [5.0, 0.05, 2.2], '#ffe2a8', { mat: 'lit' });
  w.box([0, 0, zz + 0.8], [5.6, 0.18, 1.8], trim, { mat: 'stone' });
}

const TYPES = {
  // Salesforce Tower, San Francisco (2018): a rounded square in pale glass behind pearl-white
  // sunshade fins, tapering in its upper part into an open lattice crown with a lit core.
  salesforce: {
    W: 50, D: 50, H: 326,
    build(k, cfg, logos) {
      const top = 270;
      const wAt = (y) => (y < 110 ? 50 : 50 - 9 * ((y - 110) / (top - 110)));
      const plan = (t) => rrect(wAt(t * top), wAt(t * top), 7.5, 2);
      const storey = 5.5 / k.s;
      entrance(k, 25, PEARL);
      loft(k, plan, 0, top, 12, GLOW, 'curtain', {
        each: (f) => {
          const n = Math.max(1, Math.round(f.slant / storey));
          for (let i = 0; i <= n; i++) {
            const v = -f.slant / 2 + (i * f.slant) / n;
            brace(k, f, -f.L / 2, v, f.L / 2, v, 0.5, 0.9, PEARL);
          }
        },
      });
      // the crown: an open lattice of fins and rings round a lit core
      const cw = wAt(top);
      const crown = (t) => rrect(cw - 6 * t, cw - 6 * t, 7, 2);
      vfins(k, crown(0.5), top, 326 - top, 3.2, PEARL, { depth: 0.9, w: 0.6 });
      fins(k, crown(0.5), top, 10, (326 - top) / 10, PEARL, { th: 0.8, depth: 0.9 });
      ring(k, rrect(cw * 0.7, cw * 0.7, 5, 2), top, 326 - top - 6, GLOW, 'win');
      cap(k, crown(1), 326 - 0.6, 0.6, PEARL, 'metal');
      beacon(k, 0, 327, 0);
      if (logos) {
        const y = top - 14;
        const F = ring(k, plan(y / top), y - 8, 16, null).filter((f) => f.L > 20);
        for (const f of F) logos.push(lg(k, f, y, Math.abs(f.nz) > 0.5 ? cfg.logo : cfg.logoSide || cfg.logo, f.L - 6, 13));
      }
    },
  },

  // One World Trade Center, New York (2014): a 20-storey podium, then a shaft whose square base
  // chamfers away at the corners as it rises until the top is a square turned 45° (eight tall
  // triangles), a parapet, and the spire.
  onewtc: {
    W: 61, D: 61, H: 541,
    build(k, cfg, logos) {
      const a0 = 30.5;
      const plan = (t) => {
        const a = a0 * (1 - t);
        return [[-a, a0], [a, a0], [a0, a], [a0, -a], [a, -a0], [-a, -a0], [-a0, -a], [-a0, a]];
      };
      // podium: glass fins over a light screen wall, entrances in glass
      ring(k, rect(61, 61), 0, 56, '#b9c2c8', 'metal');
      vfins(k, rect(61, 61), 0, 56, 1.1 / k.s, '#dfe6ea', { depth: 0.6, w: 0.5 });
      ring(k, rect(30, 61.4), 0, 6 / k.s, GLOW, 'win');
      const y0 = 56;
      const y1 = 417;
      loft(k, plan, y0, y1, 12, GLOW, 'curtain', { ext: 0.2 });
      const topP = plan(1);
      cap(k, topP, y1, 1, SILVER, 'metal');
      ring(k, topP, y1, 4, SILVER, 'metal');
      k.cyl([0, y1 + 4, 0], [22, 6, 22], SILVER, { seg: 16, mat: 'metal' });
      k.cyl([0, y1 + 10, 0], [3, 541 - y1 - 10, 3], '#e6e9eb', { seg: 8, mat: 'metal' });
      beacon(k, 0, 541, 0);
      if (logos) {
        const y = 370;
        const t = (y - y0) / (y1 - y0);
        const F = ring(k, plan(t), y - 10, 20, null);
        F.forEach((f, i) => {
          if (i % 2 === 1 && f.L > 20) logos.push(lg(k, f, y, (i === 1 || i === 5) ? cfg.logo : cfg.logoSide || cfg.logo, f.L - 6, 16, 0, 0.3));
        });
      }
    },
  },

  // Shanghai World Financial Center (2008): a square base whose two opposite corners are swept
  // away by arcs until the top is a thin slab along the diagonal, pierced by a trapezoid aperture;
  // a low podium in front.
  swfc: {
    W: 58, D: 58, H: 492,
    build(k, cfg, logos) {
      const H = 492;
      const cut = (t) => 46.7 * (1 - Math.sqrt(1 - Math.min(1, t) * Math.min(1, t)));
      const plan = (t) => {
        const c = cut(t);
        return [[-29, 29], [29 - c, 29], [29, 29 - c], [29, -29], [-29 + c, -29], [-29, -29 + c]];
      };
      const yA = H * 0.86;
      loft(k, (t) => plan((t * yA) / H), 0, yA, 16, GLOW, 'curtain');
      // the top: the long (swept) faces open in a trapezoid aperture
      const hole0 = H * 0.89;
      const hole1 = H * 0.965;
      const bandsTop = 3; // about a storey each, and the middle one carries the aperture
      const F = [];
      loft(k, (t) => plan((yA + t * (H - yA)) / H), yA, H, bandsTop, GLOW, 'curtain', {
        storeys: false,
        pick: () => null,
        each: (f, i, j) => {
          if (j !== 1 && j !== 4) return;
          F.push(f);
          const yb = yA + ((i + 0.5) * (H - yA)) / bandsTop;
          const inHole = yb > hole0 && yb < hole1;
          const hw = inHole ? 25 - 8 * ((yb - hole0) / (hole1 - hole0)) : 0;
          if (!inHole) brace(k, f, -f.L / 2, 0, f.L / 2, 0, f.slant, 0.6, GLOW, 'curtain');
          else {
            brace(k, f, -f.L / 2, 0, -hw, 0, f.slant, 0.6, GLOW, 'curtain');
            brace(k, f, hw, 0, f.L / 2, 0, f.slant, 0.6, GLOW, 'curtain');
          }
        },
      });
      // the narrow end faces close in fast near the top: finer bands so they don't stick out
      loft(k, (t) => plan((yA + t * (H - yA)) / H), yA, H, 12, GLOW, 'curtain', {
        storeys: false,
        pick: (i, j) => (j === 1 || j === 4 ? null : { color: GLOW, mat: 'curtain' }),
      });
      cap(k, plan(1), H, 1, SILVER, 'metal', 6);
      // the podium in front, wordmark over the entrance
      if (cfg.podiumW) {
        const pw = cfg.podiumW / k.s;
        const pd = cfg.podiumD / k.s;
        const pz = cfg.podiumZ / k.s;
        const ph = 6.5 / k.s;
        ring(k, rect(pw, pd, 0, pz), 0, ph, GLOW, 'win');
        ring(k, rect(pw + 0.4, pd + 0.4, 0, pz), ph - 1.8 / k.s, 1.8 / k.s, SILVER, 'metal');
        cap(k, rect(pw, pd, 0, pz), ph, 0.6, SILVER, 'metal', 4);
        if (logos) for (const f of ring(k, rect(pw + 0.4, pd + 0.4, 0, pz), 0, ph, null)) if (f.nz > 0.9) logos.push(lg(k, f, ph - 0.9 / k.s, cfg.logoBase || cfg.logo, pw * 0.8, 1.4 / k.s, 0, 0.08));
      }
      // aperture walls
      const tx = Math.SQRT1_2;
      for (const sg of [-1, 1]) {
        for (const yy of [hole0, hole1]) k.box([0, yy - 0.5, 0], [52, 1.2, 18], SILVER, { mat: 'metal', rot: [0, Math.PI / 4, 0] });
        k.box([sg * 20 * tx, hole0, sg * -20 * tx], [1.2, hole1 - hole0, 18], SILVER, { mat: 'metal', rot: [0, Math.PI / 4, 0] });
      }
      if (logos) {
        const y = H * 0.8;
        const P = plan(y / H);
        const f1 = ring(k, P, y - 10, 20, null).filter((f, i) => i === 1 || i === 4);
        for (const f of f1) logos.push(lg(k, f, y, cfg.logo, Math.min(f.L - 10, 34), 24, 0, 0.2));
      }
    },
  },

  // Hearst Tower, New York (2006): the six-storey 1928 cast-stone base, hollowed out, with a
  // glass tower above in a steel diagrid of four-storey triangles that notch in at the corners.
  hearst: {
    W: 61, D: 61, H: 182,
    build(k, cfg, logos) {
      const stone = '#d9cdb3';
      bays(k, rect(61, 61), 0, 19, { stone, pitch: 2.6, frac: 0.42 });
      // a plain cast-stone frieze over the windows carries the wordmark; a cornice above it
      ring(k, rect(61, 61), 19, 9, stone, 'stone');
      ring(k, rect(62, 62), 28, 2.5, stone, 'stone');
      entrance(k, 30.5, stone);
      cap(k, rect(61, 61), 30, 0.8, '#8d8a84');
      const y0 = 31;
      const y1 = 182;
      ring(k, chamf(49, 37, 4.5), y0, y1 - y0, GLOW, 'curtain');
      cap(k, chamf(49, 37, 4.5), y1, 1, SILVER, 'metal');
      const F = ring(k, rect(49, 37), y0, y1 - y0, null);
      const rows = Math.max(3, Math.round(((y1 - y0) * k.s) / 11));
      const rh = (y1 - y0) / rows;
      for (const f of F) {
        const n = Math.max(2, Math.round(f.L / 18));
        const mw = f.L / n;
        for (let r = 0; r < rows; r++) {
          const v0 = -f.slant / 2 + r * rh;
          const v1 = v0 + rh;
          for (let m = 0; m < n; m++) {
            const u0 = -f.L / 2 + m * mw;
            const [va, vb] = r % 2 ? [v1, v0] : [v0, v1];
            brace(k, f, u0, va, u0 + mw / 2, vb, 1.3, 1.1, SILVER);
            brace(k, f, u0 + mw / 2, vb, u0 + mw, va, 1.3, 1.1, SILVER);
          }
          brace(k, f, -f.L / 2, v0, f.L / 2, v0, 0.9, 1.0, SILVER);
        }
        brace(k, f, -f.L / 2, f.slant / 2, f.L / 2, f.slant / 2, 1.2, 1.1, SILVER);
      }
      if (logos) {
        const base = ring(k, rect(61, 61), 0, 30, null);
        for (const f of base) if (f.nz > 0.9) logos.push(lg(k, f, 23.5, cfg.logo, 40, 6.5, 0, 0.06));
        for (const f of F) if (Math.abs(f.nx) > 0.9) logos.push(lg(k, f, y1 - 14, cfg.logoSide || cfg.logo, f.L - 8, 16, 0, 0.35));
      }
    },
  },

  // 432 Park Avenue, New York (2015): a 28.5 m square of white concrete, each face a grid of six
  // 3 m square windows per floor, with five open double-height mechanical floors.
  park432: {
    W: 28.5, D: 28.5, H: 426,
    build(k, cfg, logos) {
      const cell = 1.4 / k.s; // one window, world 1.4 m (the 'grid' material's cell)
      const P = rect(28.5, 28.5);
      const segs = [['lobby', 2]];
      for (let i = 0; i < 5; i++) segs.push(['glass', 12], ['mech', 2]);
      segs.push(['glass', 14], ['band', 2], ['mech', 2]);
      let y = 0;
      let logoY = 0;
      for (const [kind, n] of segs) {
        const h = n * cell;
        if (kind === 'glass' || kind === 'lobby') ring(k, P, y, h, GLOW, kind === 'lobby' ? 'win' : 'grid', { out: -0.25 / k.s });
        else if (kind === 'mech') ring(k, rect(22, 22), y, h, '#16191c', 'metal');
        else {
          ring(k, rect(28.5, 28.5), y, h, '#e9e6df', 'concrete');
          logoY = y + h / 2;
        }
        y += h;
      }
      // the concrete frame: columns and floor beams on the window grid
      const top = y;
      for (const f of ring(k, P, 0, top, null)) {
        for (let i = 0; i <= 6; i++) brace(k, f, -f.L / 2 + (i * f.L) / 6, -top / 2, -f.L / 2 + (i * f.L) / 6, top / 2, 1.1, 0.5, '#e9e6df', 'concrete');
      }
      for (let yy = 2 * cell; yy <= top - 4 * cell + 1; yy += cell) ring(k, P, yy - 0.35, 0.7, '#e9e6df', 'concrete', { t: 0.5, out: 0.25 });
      cap(k, P, top, 0.5, '#e9e6df');
      if (logos) for (const f of ring(k, P, logoY - cell, 2 * cell, null)) logos.push(lg(k, f, logoY, cfg.logo, 26, 2 * cell - 1.4, 0, 0.12));
    },
  },

  // Chrysler Building, New York (1930): white brick with dark window strips, setbacks with grey
  // bands, winged radiator caps and eagle gargoyles at the corners, and the stainless-steel crown of
  // seven terraced arches with triangular windows, under its spire.
  chrysler: {
    W: 61, D: 60, H: 319,
    build(k, cfg, logos) {
      const B = (pts, y, h, o = {}) => bays(k, pts, y, h, { stone: BRICK, pitch: 1.6, frac: 0.45, ...o });
      const step = (w, d, y, h) => {
        B(rect(w, d), y, h);
        ring(k, rect(w, d), y + h - 2, 2, GREY_BRICK, 'stone', { out: 0.14 / k.s }); // proud of the piers
        cap(k, rect(w, d), y + h, 0.6, '#8d8a84');
      };
      step(61, 60, 0, 65);
      entrance(k, 30, BRICK);
      step(50, 50, 65, 30);
      step(40, 40, 95, 25);
      // winged radiator caps at the 31st floor corners
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box([sx * 20, 118, sz * 20], [6, 2, 1.5], STAINLESS, { mat: 'shiny', rot: [0, (sx * sz * Math.PI) / 4, 0] });
      step(30, 30, 120, 120);
      // eagles at the 61st floor
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box([sx * 16, 236, sz * 16], [2, 2, 7], STAINLESS, { mat: 'shiny', rot: [0, Math.atan2(sx, sz), 0] });
      // the crown
      let y = 240;
      for (let i = 0; i < 7; i++) {
        const w = 28 - i * 3.4;
        const th = 6;
        const F = ring(k, rect(w, w), y, th, STAINLESS, 'shiny');
        cap(k, rect(w, w), y + th, 0.3, STAINLESS, 'shiny', 3);
        for (const f of F) {
          k.arch([f.mx + f.nx * 0.5, y + th * 0.15, f.mz + f.nz * 0.5], [w * 1.05, w * 0.75, 1.2], STAINLESS, { mat: 'shiny', rot: [0, f.ry, 0] });
          for (let j = 0; j < 5; j++) {
            const an = 0.35 + (j / 4) * (Math.PI - 0.7);
            const r = w * 0.3;
            k.box([f.mx + f.ux * Math.cos(an) * r + f.nx * 1.2, y + th * 0.15 + Math.sin(an) * r * 0.72, f.mz + f.uz * Math.cos(an) * r + f.nz * 1.2], [1.4, 1.4, 0.4], '#efe7cf', { mat: 'lit', center: true, rot: [0, f.ry, Math.PI / 4] });
          }
        }
        y += th;
      }
      k.cone([0, y, 0], [5, 319 - y, 5], STAINLESS, { seg: 8, mat: 'shiny' });
      if (logos) for (const f of ring(k, rect(30, 30), 190, 40, null)) if (f.nz > 0.9) logos.push(lg(k, f, 210, cfg.logo, 24, 36, 0, 0.3));
    },
  },
};

function run(b, cfg, logos) {
  const T = TYPES[cfg.type];
  const sc = Math.min(cfg.w / T.W, (cfg.d || cfg.w) / T.D, cfg.h / T.H);
  const local = logos ? [] : null;
  b.group({ at: [cfg.x || 0, 0, cfg.z || 0] }, (g) => T.build(scaled(g, sc), cfg, local));
  if (logos) for (const f of local) logos.push({ ...f, x: f.x + (cfg.x || 0), z: f.z + (cfg.z || 0) });
}

export function skyscraper(b, cfg) {
  run(b, cfg, null);
}

// a builder that records nothing, so towerSign can run the same geometry code for logo positions
const NULL = new Proxy({}, { get: (_, k) => (k === 'group' ? (o, fn) => fn(NULL) : () => null) });

/** Where the tower's logos go (model space). y = the bottom of the highest logo (labels hang below it). */
export function towerSign(cfg) {
  const faces = [];
  run(NULL, cfg, faces);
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
