// Shared skyscraper builder for the company landmarks. A tower rises behind each landmark's own
// building (which stays as its podium), built in the same vocabulary as the city's own office
// towers (city.js `tower`): a dark spandrel core, a glass band on every floor (the 'win' material
// lights them at night), slim aluminium fins on a 1.5 m grid, set-back terraces with gravel roofs,
// a parapet and rooftop plant. No neon outlines. The top floors of the upper tier are an opaque
// cladding band, and the company's logo is mounted flush on it (see towerSign / signs.js).
//
//   cfg = { x, z, w, d, h, tiers, style ('glass' | 'stone'), skin, glass, clad, cladMat, crown, twin, gap,
//           logo (front/back faces), logoSide (the narrower side faces; defaults to logo) }
//   skyscraper(b, cfg)   builds it into the model builder
//   towerSign(cfg)       where the logos go: { faces:[{x,y,z,ry,w,h}], y, logo } in model space
import { P } from './models/palette.js';
import { LOGOS } from './logos.js';

const FH = 4; // storey height (m)
const SPLIT = [[1], [0.62, 0.38], [0.5, 0.3, 0.2]];
const SHRINK_W = 0.94;
const SHRINK_D = 0.94;
const FIN = 1.5; // mullion fin pitch (m)
const LOGO_MARGIN = 0.5; // clear cladding each side of a logo (m)

/** Deterministic 0..1 sequence. */
function seeded(seed) {
  let v = seed >>> 0 || 1;
  return () => ((v = (v * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * A pane's colour, which tints the glass and sets its glow after dark: about a third of the
 * offices are dim, the rest vary a little, so a facade never reads as one flat sheet.
 */
function paneColor(glass, rnd) {
  const r = rnd();
  const k = r < 0.35 ? 0.3 : 0.6 + 0.4 * rnd();
  const c = parseInt(glass.slice(1), 16);
  const ch = (sh) => Math.round(((c >> sh) & 255) * k).toString(16).padStart(2, '0');
  return '#' + ch(16) + ch(8) + ch(0);
}

/** Tier sizes: [{ y, h, w, d, floors }] bottom-up. */
export function tiers(cfg) {
  const n = cfg.tiers || 3;
  const frac = SPLIT[n - 1];
  const out = [];
  let y = 0;
  let w = cfg.w;
  let d = cfg.d;
  for (let i = 0; i < n; i++) {
    const floors = Math.max(2, Math.round((cfg.h * frac[i]) / FH));
    out.push({ y, h: floors * FH, w, d, floors });
    y += floors * FH + 0.35;
    w *= SHRINK_W;
    d *= SHRINK_D;
  }
  return out;
}

/** Faces of one tower that face outwards (a twin's inner faces look at its partner). */
function towerFaces(cfg, side) {
  if (!cfg.twin) return ['+z', '-z', '+x', '-x'];
  return side < 0 ? ['+z', '-z', '-x'] : ['+z', '-z', '+x'];
}

/** Logo size on a face of length L: as wide as the face allows, capped in height. */
function logoSize(L, aspect, maxH) {
  let w = L - 2 * LOGO_MARGIN;
  let h = w / aspect;
  if (h > maxH) {
    h = maxH;
    w = h * aspect;
  }
  return { w, h };
}

/** The twin towers' geometry: [{ cx, w, h, side }]. */
function parts(cfg) {
  if (!cfg.twin) return [{ cx: cfg.x, w: cfg.w, h: cfg.h, side: 0 }];
  const w = (cfg.w - cfg.gap) / 2;
  const off = (w + cfg.gap) / 2;
  return [-1, 1].map((sx) => ({ cx: cfg.x + sx * off, w, h: cfg.h * (sx < 0 ? 1 : 0.94), side: sx }));
}

/**
 * The cladding band at the top of a tower's upper tier, sized for its logo.
 * Returns { t (the tier), floors, y0, y1, maxH }.
 */
function band(cfg, w, h) {
  const ts = tiers({ ...cfg, w, h });
  const t = ts[ts.length - 1];
  const aspect = LOGOS[cfg.logo]?.aspect || 768 / 288;
  const maxH = cfg.logoMaxH || 7.5;
  const hz = logoSize(t.w, aspect, maxH).h;
  const hx = logoSize(t.d, LOGOS[cfg.logoSide]?.aspect || aspect, maxH).h;
  const need = Math.max(hz, hx) + 1.2;
  const floors = Math.min(t.floors - 1, Math.max(1, Math.ceil(need / FH)));
  return { t, floors, y0: t.y + t.h - floors * FH, y1: t.y + t.h, maxH };
}

function oneTower(b, cfg, cx, cz, w, d, h, faces) {
  const c = { ...cfg, w, d, h };
  const ts = tiers(c);
  const skin = cfg.skin || '#3a4652';
  const glass = cfg.glass || P.officeLight;
  const clad = cfg.clad || skin;
  const bd = cfg.logo ? band(cfg, w, h) : null;
  const stone = cfg.style === 'stone';
  const rnd = seeded(Math.round(cx * 31 + cz * 17 + h * 7));
  const cladMat = cfg.cladMat || 'metal';
  let top = 0;
  let tw = w;
  let td = d;
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    const last = i === ts.length - 1;
    tw = t.w;
    td = t.d;
    top = t.y + t.h;
    const glazed = last && bd ? t.floors - bd.floors : t.floors; // floors with glass
    const gh = glazed * FH;
    b.box([cx, t.y, cz], [t.w, t.h, t.d], skin, { mat: stone ? 'stone' : 'metal' });
    for (const f of faces) {
      const alongX = f === '+z' || f === '-z';
      const L = alongX ? t.w : t.d;
      const s = f[0] === '+' ? 1 : -1;
      const put = (u, y, off, [sw, sh, sd], color, opts) =>
        alongX ? b.box([cx + u, y, cz + s * (t.d / 2 + off)], [sw, sh, sd], color, opts) : b.box([cx + s * (t.w / 2 + off), y, cz + u], [sd, sh, sw], color, opts);
      if (stone) {
        // punched windows in a stone wall, in metal surrounds, on a 2.6 m pitch
        const n = Math.max(1, Math.floor((L - 2.2) / 2.6));
        const pitch = (L - 2.2) / n;
        for (let k = 0; k < glazed; k++) {
          for (let i = 0; i < n; i++) {
            const u = -L / 2 + 1.1 + (i + 0.5) * pitch;
            put(u, t.y + k * FH + 0.8, 0.0, [1.6, 2.5, 0.08], paneColor(glass, rnd), { mat: 'win' });
            put(u, t.y + k * FH + 0.66, 0.1, [1.9, 0.14, 0.24], P.frameDark, { mat: 'metal' });
          }
        }
        for (let k = 2; k < glazed; k += 2) put(0, t.y + k * FH - 0.1, 0.06, [L + 0.1, 0.2, 0.14], skin, { mat: 'stone' });
      } else {
        // glass per floor, in 3 m panes so each office can be lit or dark at night
        const np = Math.max(2, Math.round(L / 3));
        const pw = L / np;
        for (let k = 0; k < glazed; k++) {
          for (let i = 0; i < np; i++) put(-L / 2 + (i + 0.5) * pw, t.y + k * FH + 0.55, 0.02, [pw - 0.04, FH - 0.85, 0.1], paneColor(glass, rnd), { mat: 'win' });
        }
        // vertical fins on a 1.5 m grid, up to the cladding band
        const n = Math.max(2, Math.round(L / FIN));
        for (let k = 0; k <= n; k++) put(-L / 2 + (k * L) / n, t.y, 0.1, [0.07, gh, 0.2], P.mullion, { mat: 'metal' });
      }
    }
    if (stone) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box([cx + (sx * t.w) / 2, t.y, cz + (sz * t.d) / 2], [0.6, t.h, 0.6], skin, { mat: 'stone' });
    if (last && bd) {
      // the logo band: smooth cladding, a thin reveal line top and bottom
      b.box([cx, bd.y0, cz], [t.w + 0.12, bd.y1 - bd.y0, t.d + 0.12], clad, { mat: cladMat });
      b.box([cx, bd.y0 - 0.12, cz], [t.w + 0.3, 0.24, t.d + 0.3], P.mullion, { mat: 'metal' });
    }
    if (!last) {
      // set-back terrace: an aluminium edge and a gravel roof
      b.box([cx, top, cz], [t.w + 0.3, 0.35, t.d + 0.3], P.mullion, { mat: 'metal' });
      b.box([cx, top + 0.35, cz], [t.w, 0.04, t.d], P.gravel);
    }
  }
  // ---- roof: parapet, plant, and the crown ---------------------------------------------------
  const py = top;
  b.box([cx, py, cz], [tw + 0.3, 1.1, td + 0.3], clad, { mat: cladMat });
  b.box([cx, py + 1.1, cz], [tw + 0.36, 0.1, td + 0.36], P.mullion, { mat: 'metal' });
  const ry = py + 0.4;
  b.box([cx, ry, cz], [tw - 0.6, 0.06, td - 0.6], P.gravel);
  const crown = cfg.crown || 'plant';
  const m = Math.min(tw, td);
  if (crown === 'lantern') {
    // a glazed lantern storey with a flat cap
    b.box([cx, ry, cz], [tw * 0.62, 4, td * 0.62], glass, { mat: 'win' });
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) b.box([cx + sx * tw * 0.31, ry, cz + sz * td * 0.31], [0.12, 4, 0.12], P.mullion, { mat: 'metal' });
    b.box([cx, ry + 4, cz], [tw * 0.7, 0.4, td * 0.7], clad, { mat: cladMat });
    return top + 5;
  }
  if (crown === 'prism') {
    // a sloping glazed roof over the plant floor
    b.wedge([cx, ry, cz], [tw * 0.98, m * 0.45, td * 0.98], glass, { mat: 'win' });
    b.cyl([cx, ry, cz - td * 0.3], [0.2, m * 0.45 + 7, 0.2], P.steel, { seg: 8, mat: 'metal' });
    b.sphere([cx, ry + m * 0.45 + 7, cz - td * 0.3], [0.4, 0.4, 0.4], '#ff3b30', { mat: 'blink' });
    return top + m * 0.45;
  }
  // plant screen (louvres round the rooftop machinery) and maybe a mast
  const sw = tw * 0.66;
  const sd = td * 0.62;
  b.box([cx, ry, cz], [sw - 0.3, 3, sd - 0.3], P.concrete, { mat: 'concrete' });
  for (let k = 0; k < 6; k++) b.box([cx, ry + 0.3 + k * 0.48, cz], [sw, 0.12, sd], P.mullion, { mat: 'metal' });
  b.box([cx, ry + 3, cz], [sw + 0.1, 0.12, sd + 0.1], P.mullion, { mat: 'metal' });
  if (crown === 'spire') {
    b.cyl([cx, ry + 3.1, cz], [0.35, 1.2, 0.35], P.steel, { seg: 8, mat: 'metal' });
    b.cyl([cx, ry + 4.3, cz], [0.16, 12, 0.16], P.steel, { seg: 8, mat: 'metal' });
    b.sphere([cx, ry + 16.3, cz], [0.4, 0.4, 0.4], '#ff3b30', { mat: 'blink' });
  }
  for (const sx of [-1, 1]) b.sphere([cx + (sx * tw) / 2, py + 1.3, cz + td / 2], [0.22, 0.22, 0.22], '#ff3b30', { mat: 'blink' });
  return top + 3;
}

export function skyscraper(b, cfg) {
  const ps = parts(cfg);
  for (const p of ps) oneTower(b, cfg, p.cx, cfg.z, p.w, cfg.d, p.h, towerFaces(cfg, p.side));
  if (cfg.twin) {
    // a two-storey glazed skybridge between the pair
    const by = Math.round((cfg.h * 0.55) / FH) * FH;
    b.box([cfg.x, by, cfg.z], [cfg.gap + 0.4, 2 * FH, cfg.d * 0.45], cfg.skin || '#3a4652', { mat: 'metal' });
    for (const s of [-1, 1]) {
      for (let k = 0; k < 2; k++) b.box([cfg.x, by + k * FH + 0.55, cfg.z + s * (cfg.d * 0.225 + 0.02)], [cfg.gap + 0.3, FH - 0.85, 0.1], cfg.glass || P.officeLight, { mat: 'win' });
    }
    b.box([cfg.x, by + 2 * FH, cfg.z], [cfg.gap + 0.6, 0.3, cfg.d * 0.45 + 0.2], P.mullion, { mat: 'metal' });
  }
}

/**
 * Logo placement: on every outward face of the cladding band at the top of each tower, as large
 * as the face allows, flush with the cladding (a few cm proud so it never z-fights).
 * Returns { faces:[{x,y,z,ry,w,h,logo}], y, logo } in model space (y = bottom of the lowest logo).
 */
export function towerSign(cfg) {
  const aspect = LOGOS[cfg.logo]?.aspect || 768 / 288;
  const faces = [];
  let yMin = Infinity;
  const OFF = 0.06 + 0.06; // half the cladding's extra width + a hair
  for (const p of parts(cfg)) {
    const bd = band(cfg, p.w, p.h);
    const t = bd.t;
    const yc = (bd.y0 + bd.y1) / 2;
    for (const f of towerFaces(cfg, p.side)) {
      const alongX = f === '+z' || f === '-z';
      const s = f[0] === '+' ? 1 : -1;
      const logo = !alongX && cfg.logoSide ? cfg.logoSide : cfg.logo;
      const { w, h } = logoSize(alongX ? t.w : t.d, LOGOS[logo]?.aspect || aspect, bd.maxH);
      if (alongX) faces.push({ x: p.cx, y: yc, z: cfg.z + s * (t.d / 2 + OFF), ry: s > 0 ? 0 : Math.PI, w, h, logo });
      else faces.push({ x: p.cx + s * (t.w / 2 + OFF), y: yc, z: cfg.z, ry: (s * Math.PI) / 2, w, h, logo });
      yMin = Math.min(yMin, yc - h / 2);
    }
  }
  return { faces, y: yMin, logo: cfg.logo };
}
