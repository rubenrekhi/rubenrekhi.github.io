// Shared skyscraper builder for the company landmarks. A tall, lit tower rises behind each
// landmark's own building (which stays as its podium): stepped tiers with a window band on every
// floor (the 'win' material lights them at night, some stay dark), glowing LED corner strips and
// tier rings, and a crown (spire / arches / lantern / slanted prism). Original designs, inspired by
// night skylines (Chongqing's lit towers, Kuala Lumpur's twin towers and ornate tops).
//
//   cfg = { x, z, w, d, h, tiers, skin, glow, led, crown, twin, gap }
//   skyscraper(b, cfg)   builds it into the model builder
//   towerSign(cfg)       where the company's logo sign goes: { x, y, z, w } in model space

const FH = 4; // storey height (m)
const SPLIT = [[1], [0.62, 0.38], [0.5, 0.3, 0.2]];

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
    y += floors * FH + 0.5;
    w *= 0.8;
    d *= 0.82;
  }
  return out;
}

export function towerSign(cfg) {
  const t = tiers(cfg)[0];
  const cz = cfg.z + t.d / 2 + 0.16;
  // a big billboard, wider than the face, so it reads from the title overview and the street
  return { x: cfg.x, y: t.y + t.h * 0.78, z: cz + 0.4, w: cfg.signW || Math.max(20, t.w * 2) };
}

function oneTower(b, cfg, cx, cz, w, d, h, { faces = ['+z', '-z', '+x', '-x'], crown = cfg.crown } = {}) {
  const c = { ...cfg, w, d, h };
  const ts = tiers(c);
  const skin = cfg.skin || '#3a4652';
  const glow = cfg.glow || '#d9ecff';
  const led = cfg.led || '#7c5cff';
  let top = 0;
  let tw = w;
  let td = d;
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    tw = t.w;
    td = t.d;
    top = t.y + t.h;
    b.box([cx, t.y, cz], [t.w, t.h, t.d], skin, { mat: 'metal' });
    for (let f = 0; f < t.floors; f++) {
      const y = t.y + f * FH + 0.9;
      if (faces.includes('+z')) b.box([cx, y, cz + t.d / 2 + 0.02], [t.w - 0.9, FH - 1.5, 0.12], glow, { mat: 'win' });
      if (faces.includes('-z')) b.box([cx, y, cz - t.d / 2 - 0.02], [t.w - 0.9, FH - 1.5, 0.12], glow, { mat: 'win' });
      if (faces.includes('+x')) b.box([cx + t.w / 2 + 0.02, y, cz], [0.12, FH - 1.5, t.d - 0.9], glow, { mat: 'win' });
      if (faces.includes('-x')) b.box([cx - t.w / 2 - 0.02, y, cz], [0.12, FH - 1.5, t.d - 0.9], glow, { mat: 'win' });
    }
    // LED corner strips and a ring round the top of the tier
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([cx + (sx * t.w) / 2, t.y, cz + (sz * t.d) / 2], [0.34, t.h, 0.34], led, { mat: 'lit' });
    b.box([cx, t.y + t.h, cz], [t.w + 0.5, 0.45, t.d + 0.5], led, { mat: 'lit' });
    if (t.floors > 8) b.box([cx, t.y + t.h * 0.5, cz], [t.w + 0.3, 0.3, t.d + 0.3], led, { mat: 'lit' });
  }
  // ---- crown -----------------------------------------------------------------------------
  const cy = top + 0.45;
  const m = Math.min(tw, td);
  b.box([cx, cy, cz], [tw * 0.9, 1.0, td * 0.9], '#2b3139', { mat: 'metal' });
  const y1 = cy + 1.0;
  if (crown === 'arches') {
    b.arch([cx, y1, cz], [tw * 0.92, tw * 0.9, 0.5], led, { mat: 'lit' });
    b.arch([cx, y1, cz], [0.5, tw * 0.9, td * 0.92], led, { mat: 'lit', rot: [0, Math.PI / 2, 0] });
    b.cyl([cx, y1 + tw * 0.4, cz], [0.26, 11, 0.26], '#cfd6dd', { seg: 8, mat: 'metal' });
    b.sphere([cx, y1 + tw * 0.4 + 11, cz], [0.5, 0.5, 0.5], '#ff3b30', { mat: 'blink' });
  } else if (crown === 'lantern') {
    b.box([cx, y1, cz], [tw * 0.62, 3.6, td * 0.62], glow, { mat: 'lit' });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([cx + sx * tw * 0.31, y1, cz + sz * td * 0.31], [0.4, 3.6, 0.4], '#c9a45c', { mat: 'metal' });
    b.dome([cx, y1 + 3.6, cz], [tw * 0.7, tw * 0.4, td * 0.7], '#c9a45c', { mat: 'shiny' });
    b.cyl([cx, y1 + 3.6 + tw * 0.4, cz], [0.28, 10, 0.28], '#e5c97a', { seg: 8, mat: 'shiny' });
    b.sphere([cx, y1 + 3.6 + tw * 0.4 + 10, cz], [0.5, 0.5, 0.5], '#ff3b30', { mat: 'blink' });
  } else if (crown === 'prism') {
    b.wedge([cx, y1, cz], [tw * 0.96, m * 0.9, td * 0.96], led, { mat: 'lit' });
    b.cyl([cx, y1, cz - td * 0.3], [0.26, m * 0.9 + 9, 0.26], '#cfd6dd', { seg: 8, mat: 'metal' });
    b.sphere([cx, y1 + m * 0.9 + 9, cz - td * 0.3], [0.5, 0.5, 0.5], '#ff3b30', { mat: 'blink' });
  } else {
    // spire: stepped pyramid, glowing band, needle
    b.frustum([cx, y1, cz], [tw * 0.7, 4, td * 0.7], skin, { mat: 'metal' });
    b.box([cx, y1 + 4, cz], [tw * 0.4, 0.5, td * 0.4], led, { mat: 'lit' });
    b.cyl([cx, y1 + 4.5, cz], [0.3, 14, 0.3], '#cfd6dd', { seg: 8, mat: 'metal' });
    b.sphere([cx, y1 + 18.5, cz], [0.55, 0.55, 0.55], '#ff3b30', { mat: 'blink' });
  }
  return top;
}

export function skyscraper(b, cfg) {
  if (cfg.twin) {
    // two slim towers joined by a glowing skybridge (Kuala Lumpur-style pair)
    const w = (cfg.w - cfg.gap) / 2;
    const off = (w + cfg.gap) / 2;
    for (const sx of [-1, 1]) oneTower(b, cfg, cfg.x + sx * off, cfg.z, w, cfg.d, cfg.h * (sx < 0 ? 1 : 0.94), { faces: ['+z', '+x', '-x'] });
    const by = Math.round((cfg.h * 0.55) / FH) * FH;
    b.box([cfg.x, by, cfg.z], [cfg.gap + 0.4, 5.5, cfg.d * 0.5], cfg.skin || '#3a4652', { mat: 'metal' });
    b.box([cfg.x, by + 1.2, cfg.z + cfg.d * 0.25 + 0.03], [cfg.gap + 0.5, 3, 0.1], cfg.glow || '#d9ecff', { mat: 'win' });
    b.box([cfg.x, by + 5.5, cfg.z], [cfg.gap + 0.8, 0.4, cfg.d * 0.5 + 0.4], cfg.led || '#7c5cff', { mat: 'lit' });
  } else oneTower(b, cfg, cfg.x, cfg.z, cfg.w, cfg.d, cfg.h);
}
