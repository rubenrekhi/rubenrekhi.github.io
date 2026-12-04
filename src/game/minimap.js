// Minimap: a 2D canvas of the island around the player, heading-up (default) or north-up.
//
// The static layers (island, water, streets, city lots) are rendered once into an offscreen
// canvas at a fixed metres → pixels scale and blitted each frame with one transformed drawImage.
// Landmarks, cars, collectibles, the target and the player are drawn live on top.
//
// World → map: x to the right, −z up (north), the same way the overview camera looks at the city.
// Headings use the three.js rotation.y convention: heading = atan2(dx, dz), so forward is
// (sin h, cos h) in world x/z.
//
//   const mm = createMinimap(wrapEl, map, { colorsFrom: el, radius: () => metres })
//   mm.draw({ player: { x, z, heading }, target, cars, missions, eggs, accent }) -> { arrow }
//   mm.setNorthUp(bool), mm.setMap(map), mm.refresh(), mm.destroy()

const TAU = Math.PI * 2;
const SIDEWALK = 1.8;
const P = 6; // static layer: device pixels per metre
const PAD = 6; // metres of empty margin around the island in the static layer

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * t;
};

const ptsOf = (line) => (line || []).map((p) => (Array.isArray(p) ? { x: p[0], z: p[1] } : { x: p.x, z: p.z }));
const placesOf = (places) => (Array.isArray(places) ? places : Object.values(places || {}));

export function createMinimap(wrap, map, { colorsFrom = wrap, radius = () => 46 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'hud-map-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  wrap.prepend(canvas);
  const ctx = canvas.getContext('2d');

  let W = 0; // css px
  let H = 0;
  let dpr = 1;
  let colors = null;
  let layer = null; // { canvas, x0, z0, w, d } in metres
  let northUp = false;
  let places = placesOf(map.places);
  const view = { heading: 0, radius: radius(), init: false, t: 0 };

  // ---- colours (CSS custom properties on the HUD, so light / dark come from the stylesheet)
  function readColors() {
    const cs = getComputedStyle(colorsFrom);
    const v = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
    colors = {
      land: v('--map-land', '#e1e4d3'),
      edge: v('--map-edge', 'rgba(27,29,34,.28)'),
      water: v('--map-water', '#a8cbe0'),
      walk: v('--map-walk', '#efece3'),
      road: v('--map-road', '#ffffff'),
      lane: v('--map-lane', 'rgba(27,29,34,.18)'),
      lot: v('--map-lot', '#cfcabd'),
      lotEdge: v('--map-lot-edge', 'rgba(27,29,34,.12)'),
      park: v('--map-park', '#cfdcb8'),
      place: v('--map-place', '#3a3f4c'),
      player: v('--map-player', '#1b1c20'),
      halo: v('--map-halo', '#fbf9f4'),
      car: v('--map-car', '#6c707a'),
      egg: v('--map-egg', '#d6951c'),
      accent: v('--accent', '#2753cf'),
      ink: v('--ink', '#1b1c20'),
      font: v('--mono', 'ui-monospace, monospace'),
    };
  }

  // ---- static layer
  function renderStatic() {
    const island = map.island || { w: 190, d: 140 };
    const w = island.w + PAD * 2;
    const d = island.d + PAD * 2;
    const c = layer?.canvas || document.createElement('canvas');
    c.width = Math.ceil(w * P);
    c.height = Math.ceil(d * P);
    const g = c.getContext('2d');
    g.setTransform(P, 0, 0, P, (island.w / 2 + PAD) * P, (island.d / 2 + PAD) * P);
    g.clearRect(-w, -d, w * 2, d * 2);

    // island slab with a soft drop shadow
    g.save();
    g.shadowColor = colors.edge;
    g.shadowBlur = 2.2 * P;
    g.fillStyle = colors.land;
    g.fillRect(-island.w / 2, -island.d / 2, island.w, island.d);
    g.restore();
    g.lineWidth = 0.35;
    g.strokeStyle = colors.edge;
    g.strokeRect(-island.w / 2, -island.d / 2, island.w, island.d);

    // clip everything else to the island
    g.save();
    g.beginPath();
    g.rect(-island.w / 2, -island.d / 2, island.w, island.d);
    g.clip();

    // water
    const water = map.water || {};
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = colors.water;
    g.fillStyle = colors.water;
    g.lineWidth = water.width || 5.6;
    for (const creek of water.creeks || []) {
      const pts = ptsOf(creek);
      if (pts.length < 2) continue;
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
      g.stroke();
    }
    if (water.pond) {
      g.beginPath();
      g.arc(water.pond.x, water.pond.z, water.pond.r, 0, TAU);
      g.fill();
    }

    // parks under the streets, buildings over them
    const lots = map.lots || [];
    const rect = (o, fill, stroke) => {
      g.save();
      g.translate(o.x, o.z);
      g.rotate(-(o.ry || 0));
      g.fillStyle = fill;
      g.fillRect(-o.w / 2, -o.d / 2, o.w, o.d);
      if (stroke) {
        g.lineWidth = 0.18;
        g.strokeStyle = stroke;
        g.strokeRect(-o.w / 2, -o.d / 2, o.w, o.d);
      }
      g.restore();
    };
    const isPark = (l) => /park|green|garden|plaza/i.test(l.kind || '');
    for (const l of lots) if (isPark(l)) rect(l, colors.park);

    // streets: every casing first, then every carriageway, so junctions merge cleanly
    const streets = map.streets || [];
    const trace = (st) => {
      const pts = st.path?.pts || [];
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
      if (st.closed) g.closePath();
    };
    g.strokeStyle = colors.walk;
    for (const st of streets) {
      g.lineWidth = st.width + SIDEWALK * 2;
      trace(st);
      g.stroke();
    }
    g.strokeStyle = colors.road;
    for (const st of streets) {
      g.lineWidth = st.width;
      trace(st);
      g.stroke();
    }
    g.setLineDash([1.6, 2.2]);
    g.lineCap = 'butt';
    g.lineWidth = 0.22;
    g.strokeStyle = colors.lane;
    for (const st of streets) {
      if (st.kind === 'street') continue;
      trace(st);
      g.stroke();
    }
    g.setLineDash([]);

    for (const l of lots) if (!isPark(l)) rect(l, colors.lot, colors.lotEdge);
    g.restore();

    layer = { canvas: c, x0: -island.w / 2 - PAD, z0: -island.d / 2 - PAD, w, d };
  }

  function refresh() {
    readColors();
    renderStatic();
  }

  // ---- size
  function resize() {
    // the canvas fills the card's padding box (inside its 1px border)
    W = wrap.clientWidth;
    H = wrap.clientHeight;
    dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
  }
  const ro = new ResizeObserver(resize);
  ro.observe(wrap);
  resize();
  refresh();

  // ---- live layer
  const out = { arrow: null };

  function draw(state = {}) {
    if (!W || !H || !layer) return out;
    const now = performance.now();
    const dt = Math.min(0.1, view.t ? (now - view.t) / 1000 : 0.016);
    view.t = now;
    const still = reducedMotion();

    const p = state.player || null;
    const px = p ? p.x : 0;
    const pz = p ? p.z : 0;
    const heading = p ? p.heading || 0 : 0;
    // heading-up follows the camera when the game passes its yaw (player.view), so "up" on the
    // map is "into the screen" in 3D; otherwise it follows where the player faces
    const camYaw = p && Number.isFinite(p.view) ? p.view : null;
    const facing = camYaw ?? heading;
    if (!view.init || still || camYaw != null) {
      view.heading = facing; // a camera yaw is smooth already
      if (!view.init || still) view.radius = radius();
      view.init = true;
    } else {
      view.heading = lerpAngle(view.heading, facing, 1 - Math.exp(-dt * 12));
    }
    if (view.init && !still) view.radius += (radius() - view.radius) * (1 - Math.exp(-dt * 2.5));
    const up = northUp || !p;
    const rot = up ? 0 : view.heading - Math.PI;
    const k = Math.min(W, H) / 2 / view.radius;
    const cx = W / 2;
    const cy = up ? H / 2 : H * 0.6; // heading-up shows more of what's ahead
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const toScreen = (x, z) => {
      const dx = (x - px) * k;
      const dz = (z - pz) * k;
      return [cx + dx * cos - dz * sin, cy + dx * sin + dz * cos];
    };

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // world-space layers
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.scale(k, k);
    ctx.translate(-px, -pz);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(layer.canvas, layer.x0, layer.z0, layer.w, layer.d);

    // landmarks
    const missions = state.missions || [];
    const byId = new Map();
    for (const m of missions) byId.set(m.id, m);
    const accent = colorOf(state.accent) || colors.accent;
    const ticks = [];
    for (const pl of places) {
      const m = byId.get(pl.id);
      ctx.save();
      ctx.translate(pl.x, pl.z);
      ctx.rotate(-(pl.ry || 0));
      ctx.globalAlpha = m?.done && !m.active ? 0.3 : 0.92;
      ctx.fillStyle = m?.active ? accent : colors.place;
      ctx.fillRect(-pl.w / 2, -pl.d / 2, pl.w, pl.d);
      if (m?.active) {
        ctx.globalAlpha = 1;
        ctx.lineWidth = 2 / k;
        ctx.strokeStyle = colors.halo;
        ctx.strokeRect(-pl.w / 2, -pl.d / 2, pl.w, pl.d);
      }
      ctx.restore();
      if (m?.done) ticks.push(toScreen(pl.x, pl.z));
    }
    ctx.restore();

    // screen-space markers (stay upright and constant size)
    const placeIds = new Set(places.map((pl) => pl.id));
    for (const m of missions) {
      if (placeIds.has(m.id) || m.x == null) continue;
      const [sx, sy] = toScreen(m.x, m.z);
      diamond(sx, sy, 4.5, m.active ? accent : colors.place, m.done && !m.active ? 0.35 : 1);
      if (m.done) ticks.push([sx, sy]);
    }
    for (const [sx, sy] of ticks) tick(sx, sy);

    for (const c of state.cars || []) {
      if (p && Math.abs(c.x - px) < 1.6 && Math.abs(c.z - pz) < 1.6) continue; // the car we're in
      const [sx, sy] = toScreen(c.x, c.z);
      if (sx < -4 || sy < -4 || sx > W + 4 || sy > H + 4) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.8, 0, TAU);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = colors.halo;
      ctx.stroke();
      ctx.fillStyle = colors.car;
      ctx.fill();
    }

    const tw = still ? 0 : now / 1000;
    (state.eggs || []).forEach((e, i) => {
      const [sx, sy] = toScreen(e.x, e.z);
      if (sx < -6 || sy < -6 || sx > W + 6 || sy > H + 6) return;
      sparkle(sx, sy, 4.2 + Math.sin(tw * 3 + i * 1.7) * 0.8);
    });

    // target: a ring on the map, or an arrow pinned to the edge when it's off the map
    out.arrow = null;
    if (state.target && p) {
      const [tx, ty] = toScreen(state.target.x, state.target.z);
      const m = 13;
      if (tx >= m && tx <= W - m && ty >= m && ty <= H - m) {
        ring(tx, ty, accent, still ? 0 : (now % 1600) / 1600);
      } else {
        const dx = tx - cx;
        const dy = ty - cy;
        let t = Infinity;
        if (dx > 0) t = Math.min(t, (W - m - cx) / dx);
        if (dx < 0) t = Math.min(t, (m - cx) / dx);
        if (dy > 0) t = Math.min(t, (H - m - cy) / dy);
        if (dy < 0) t = Math.min(t, (m - cy) / dy);
        const [ex, ey] = dodge(cx + dx * t, cy + dy * t, m);
        edgeArrow(ex, ey, Math.atan2(dy, dx), accent);
      }
      // bearing relative to where the player faces (for the tracker's little arrow)
      // (the target's direction relative to the view, as a clockwise angle from straight up)
      const bx = state.target.x - px;
      const bz = state.target.z - pz;
      const hc = -Math.cos(facing);
      const hs = -Math.sin(facing);
      out.arrow = Math.atan2(bx * hc - bz * hs, -(bx * hs + bz * hc));
    }

    // north marker on the rim
    {
      const nx = Math.sin(rot); // world −z rotated into screen space
      const ny = -Math.cos(rot);
      const ox = W / 2;
      const oy = H / 2;
      const m = 11;
      let t = Infinity;
      if (nx > 1e-6) t = Math.min(t, (W - m - ox) / nx);
      if (nx < -1e-6) t = Math.min(t, (m - ox) / nx);
      if (ny > 1e-6) t = Math.min(t, (H - m - oy) / ny);
      if (ny < -1e-6) t = Math.min(t, (m - oy) / ny);
      north(...dodge(ox + nx * t, oy + ny * t, m));
    }

    // the player
    if (p) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI - heading + rot); // 0 (straight up) when heading-up follows the player
      ctx.beginPath();
      ctx.moveTo(0, -8.5);
      ctx.lineTo(6.2, 7);
      ctx.lineTo(0, 3.6);
      ctx.lineTo(-6.2, 7);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = colors.halo;
      ctx.stroke();
      ctx.fillStyle = colors.player;
      ctx.fill();
      ctx.restore();
    }
    return out;
  }

  // keep rim markers out from under the orientation button in the top-right corner
  const BTN = 38;
  function dodge(x, y, m) {
    if (x < W - BTN || y > BTN) return [x, y];
    return y <= m + 0.5 ? [W - BTN - 2, y] : [x, BTN + 2];
  }

  // ---- marks
  function tick(x, y) {
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, TAU);
    ctx.fillStyle = colors.halo;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 2.8, y + 0.2);
    ctx.lineTo(x - 0.8, y + 2.2);
    ctx.lineTo(x + 3, y - 2.2);
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = colors.ink;
    ctx.stroke();
  }
  function diamond(x, y, r, fill, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = colors.halo;
    ctx.stroke();
    ctx.restore();
  }
  function sparkle(x, y, r) {
    const q = r * 0.28;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + q, y - q, x + r, y);
    ctx.quadraticCurveTo(x + q, y + q, x, y + r);
    ctx.quadraticCurveTo(x - q, y + q, x - r, y);
    ctx.quadraticCurveTo(x - q, y - q, x, y - r);
    ctx.fillStyle = colors.egg;
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = colors.halo;
    ctx.stroke();
  }
  function ring(x, y, color, phase) {
    if (phase) {
      ctx.beginPath();
      ctx.arc(x, y, 6 + phase * 9, 0, TAU);
      ctx.globalAlpha = 1 - phase;
      ctx.lineWidth = 2;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = colors.halo;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 1.8, 0, TAU);
    ctx.fillStyle = colors.halo;
    ctx.fill();
  }
  function edgeArrow(x, y, angle, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(7.5, 0);
    ctx.lineTo(-5, 6.5);
    ctx.lineTo(-2.2, 0);
    ctx.lineTo(-5, -6.5);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = colors.halo;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }
  function north(x, y) {
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, TAU);
    ctx.fillStyle = colors.halo;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors.lane;
    ctx.stroke();
    ctx.fillStyle = colors.ink;
    ctx.font = `700 8.5px ${colors.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', x, y + 0.5);
  }

  const colorOf = (c) => (typeof c === 'string' && c && !c.startsWith('var(') ? c : null);

  return {
    draw,
    setNorthUp(on) {
      northUp = !!on;
    },
    get northUp() {
      return northUp;
    },
    setMap(next) {
      map = { ...map, ...next };
      places = placesOf(map.places);
      renderStatic();
    },
    refresh,
    resize,
    destroy() {
      ro.disconnect();
      canvas.remove();
      layer = null;
    },
  };
}
