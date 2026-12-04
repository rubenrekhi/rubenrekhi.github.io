// Trees, lamps, benches, bridges and year markers, all built with the same primitive system as
// the landmarks so they share the instanced draw calls. Road furniture (lamps, bridges, year
// markers) appears as the road is paved past it.
import { P } from './models/palette.js';
import { road, ROAD_W, ISLAND, PLACES, rng, POND } from './layout.js';
import { heightAt, waterDist } from './terrain.js';

function inFootprint(x, z, margin) {
  for (const p of Object.values(PLACES)) {
    const dx = x - p.x;
    const dz = z - p.z;
    const c = Math.cos(p.ry);
    const s = Math.sin(p.ry);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) < p.w / 2 + margin && Math.abs(lz) < p.d / 2 + margin) return true;
  }
  return false;
}

function conifer(b, x, z, k, tone) {
  const pine = ['#3f7a52', '#4a8656', '#386f4c'][tone % 3];
  b.cyl([x, 0, z], [0.45 * k, 1.1 * k, 0.45 * k], P.trunk, { seg: 6 });
  b.cone([x, 0.8 * k, z], [3.1 * k, 3.0 * k, 3.1 * k], pine, { mat: 'conifer', seg: 7 });
  b.cone([x, 2.4 * k, z], [2.4 * k, 2.6 * k, 2.4 * k], pine, { mat: 'conifer', seg: 7 });
  b.cone([x, 3.9 * k, z], [1.6 * k, 2.2 * k, 1.6 * k], pine, { mat: 'conifer', seg: 7 });
}

function broadleaf(b, x, z, k, tone, r) {
  const leaf = ['#6aa356', '#78ad5a', '#5f9a52', '#86b45e'][tone % 4];
  b.cyl([x, 0, z], [0.42 * k, 2.3 * k, 0.42 * k], P.trunk, { seg: 6 });
  // bare branches, visible once the leaves fall
  const a = r() * Math.PI;
  b.box([x + Math.cos(a) * 0.45 * k, 2.4 * k, z + Math.sin(a) * 0.45 * k], [0.16 * k, 1.5 * k, 0.16 * k], P.trunk, {
    center: true,
    rot: [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6],
  });
  b.box([x - Math.cos(a) * 0.4 * k, 2.6 * k, z - Math.sin(a) * 0.4 * k], [0.14 * k, 1.3 * k, 0.14 * k], P.trunk, {
    center: true,
    rot: [-Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55],
  });
  b.sphere([x, 1.7 * k, z], [3.4 * k, 3.0 * k, 3.4 * k], leaf, { mat: 'leaf' });
  b.sphere([x + 0.9 * k, 2.9 * k, z - 0.4 * k], [2.1 * k, 1.9 * k, 2.1 * k], leaf, { mat: 'leaf' });
}

function bush(b, x, z, k, tone) {
  const leaf = ['#6aa356', '#5f9a52', '#7aae5c'][tone % 3];
  b.sphere([x, 0, z], [1.5 * k, 1.1 * k, 1.5 * k], leaf, { mat: 'leaf', detail: 0 });
}

/** Scatter trees over open ground. */
export function treesDef() {
  return {
    id: 'trees',
    presence: 1,
    build(b) {
      const r = rng(4242);
      const pts = [];
      const hw = ISLAND.w / 2 - 2;
      const hd = ISLAND.d / 2 - 2;
      let tries = 0;
      while (pts.length < 240 && tries++ < 9000) {
        const x = (r() * 2 - 1) * hw;
        const z = (r() * 2 - 1) * hd;
        if (waterDist(x, z) < 1.6) continue;
        if (road.project(x, z).dist < ROAD_W / 2 + 2.2) continue;
        if (inFootprint(x, z, 1.4)) continue;
        // clusters: denser near the edges and the creek, keep a clearing around the pond
        const edge = Math.min(hw - Math.abs(x), hd - Math.abs(z));
        const keep = edge < 9 ? 0.95 : 0.55;
        if (r() > keep) continue;
        if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 3) continue;
        let ok = true;
        for (const q of pts) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < 3.4 * 3.4) { ok = false; break; }
        if (!ok) continue;
        pts.push([x, z]);
      }
      pts.forEach(([x, z], i) => {
        const k = 0.75 + r() * 0.55;
        const kind = r();
        if (kind < 0.42) conifer(b, x, z, k, i);
        else if (kind < 0.86) broadleaf(b, x, z, k, i, r);
        else bush(b, x, z, k, i);
      });
    },
  };
}

/** Lamps, benches, bridges and year markers along the road; each appears when paved past. */
export function roadFurniture(timeMap) {
  const defs = [];
  const p = road.pointAt(0);
  const t = road.tangentAt(0);
  // Bridges: find stretches where the road crosses water.
  const spans = [];
  let start = null;
  for (let s = 0; s <= road.length; s += 0.25) {
    road.pointAt(s, p);
    const wet = heightAt(p.x, p.z) < -0.12;
    if (wet && start === null) start = s;
    if (!wet && start !== null) {
      spans.push([start - 1.2, s + 1.2]);
      start = null;
    }
  }
  spans.forEach(([s0, s1], i) => {
    defs.push({
      id: `bridge-${i}`,
      s: s0,
      build(b) {
        const hw = ROAD_W / 2;
        const segs = Math.max(2, Math.ceil((s1 - s0) / 1.0));
        for (let k = 0; k < segs; k++) {
          const sa = s0 + ((s1 - s0) * k) / segs;
          const sb = s0 + ((s1 - s0) * (k + 1)) / segs;
          const a = road.pointAt(sa);
          const c = road.pointAt(sb);
          const mid = a.clone().add(c).multiplyScalar(0.5);
          const tan = c.clone().sub(a);
          const len = tan.length() + 0.08;
          tan.normalize();
          const ry = Math.atan2(tan.x, tan.z);
          for (const side of [-1, 1]) {
            const nx = -tan.z * side * (hw + 0.2);
            const nz = tan.x * side * (hw + 0.2);
            b.box([mid.x + nx, 0.02, mid.z + nz], [0.42, 0.75, len], P.stone, { rot: [0, ry, 0], center: false });
          }
          // deck underside so the bridge has thickness over the water
          b.box([mid.x, -0.6, mid.z], [ROAD_W + 0.8, 0.62, len], P.concrete, { rot: [0, ry, 0] });
        }
        for (const ss of [s0, s1]) {
          const a = road.pointAt(ss);
          const tn = road.tangentAt(ss);
          for (const side of [-1, 1]) {
            const x = a.x - tn.z * side * (hw + 0.2);
            const z = a.z + tn.x * side * (hw + 0.2);
            b.box([x, 0, z], [0.7, 1.05, 0.7], P.stone);
            b.pyramid([x, 1.05, z], [0.75, 0.35, 0.75], P.warmGray);
          }
        }
      },
    });
  });

  // Lamps every ~13 m, alternating sides; benches now and then.
  let side = 1;
  let n = 0;
  for (let s = 6; s < road.length - 4; s += 13) {
    road.pointAt(s, p);
    road.tangentAt(s, t);
    const ox = -t.z * side * (ROAD_W / 2 + 0.7);
    const oz = t.x * side * (ROAD_W / 2 + 0.7);
    const x = p.x + ox;
    const z = p.z + oz;
    side = -side;
    if (heightAt(x, z) < -0.1 || inFootprint(x, z, 0.3)) continue;
    const id = `lamp-${n++}`;
    const bench = n % 3 === 0;
    const ry = Math.atan2(-ox, -oz);
    defs.push({
      id,
      s,
      build(b) {
        b.cyl([x, 0, z], [0.38, 0.3, 0.38], P.charcoal, { seg: 8 });
        b.cyl([x, 0.3, z], [0.14, 3.3, 0.14], P.charcoal, { seg: 6 });
        b.sphere([x, 3.45, z], [0.62, 0.62, 0.62], P.warmLight, { mat: 'win', detail: 1 });
        b.cone([x, 3.95, z], [0.7, 0.35, 0.7], P.charcoal, { seg: 8 });
        if (bench) {
          b.group({ at: [x + Math.sin(ry) * -0.2 + Math.cos(ry) * 1.6, 0, z + Math.cos(ry) * -0.2 - Math.sin(ry) * 1.6], ry }, (g) => {
            g.box([0, 0.38, 0], [1.7, 0.12, 0.55], P.wood);
            g.box([0, 0.5, -0.28], [1.7, 0.5, 0.1], P.wood);
            g.box([-0.7, 0, 0], [0.12, 0.38, 0.5], P.charcoal);
            g.box([0.7, 0, 0], [0.12, 0.38, 0.5], P.charcoal);
          });
        }
      },
    });
  }

  // Year milestones: a small stone obelisk at Jan 1 of each year, on the inner side.
  for (const year of [2024, 2025, 2026, 2027]) {
    const s = timeMap.tToS(year);
    road.pointAt(s, p);
    road.tangentAt(s, t);
    const x = p.x + t.z * (ROAD_W / 2 + 0.9);
    const z = p.z - t.x * (ROAD_W / 2 + 0.9);
    defs.push({
      id: `year-${year}`,
      s,
      year,
      label: [x, 3.0, z],
      build(b) {
        b.box([x, 0, z], [1.1, 0.3, 1.1], P.stone);
        b.box([x, 0.3, z], [0.62, 2.1, 0.62], P.cream);
        b.pyramid([x, 2.4, z], [0.66, 0.5, 0.66], year === 2027 ? '#6cc4ff' : P.gold);
      },
    });
  }
  return defs;
}
