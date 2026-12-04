// The speedster surge: a streak of light behind Ruben, lightning crackling around him, sparks off
// his feet and speed lines at the edge of the screen. power 0..1 drives everything.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
} from 'three';

const N = 40; // trail samples
const ARCS = 5;
const ARC_PTS = 9;

function ribbon(n) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 2 * 3), 3).setUsage(DynamicDrawUsage));
  g.setAttribute('color', new BufferAttribute(new Float32Array(n * 2 * 3), 3).setUsage(DynamicDrawUsage));
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  g.setIndex(idx);
  return g;
}

export class SurgeFx {
  constructor(scene, root, { reducedMotion = false } = {}) {
    this.reducedMotion = reducedMotion;
    this.samples = []; // { x, y, z, t }
    const mat = new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });
    this.wall = new Mesh(ribbon(N), mat); // tall, faint body streak
    this.core = new Mesh(ribbon(N), mat); // thin, bright core at the hips
    for (const m of [this.wall, this.core]) {
      m.frustumCulled = false;
      m.renderOrder = 4;
      scene.add(m);
    }
    this.arcs = [];
    for (let i = 0; i < ARCS; i++) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(ARC_PTS * 3), 3).setUsage(DynamicDrawUsage));
      const l = new Line(g, new LineBasicMaterial({ color: i % 2 ? '#d9f3ff' : '#8fd6ff', transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }));
      l.frustumCulled = false;
      l.renderOrder = 5;
      l.visible = false;
      scene.add(l);
      this.arcs.push({ l, t: 0 });
    }
    this.cA = new Color('#9fe2ff');
    this.cB = new Color('#5f7dff');
    this.cCore = new Color('#f2fbff');
    // speed lines (screen space)
    this.lines = document.createElement('div');
    this.lines.className = 'speedlines';
    root.appendChild(this.lines);
    this.power = 0;
  }

  reset() {
    this.samples.length = 0;
  }

  update(dt, time, { x, y, z, vx, vz, power, sparks }) {
    this.power = power;
    const on = power > 0.02;
    // record the path
    const last = this.samples[0];
    if (on && (!last || (last.x - x) ** 2 + (last.z - z) ** 2 > 0.09)) {
      this.samples.unshift({ x, y, z, t: time });
      if (this.samples.length > N) this.samples.length = N;
    }
    // samples fade out over ~0.32 s
    while (this.samples.length && time - this.samples[this.samples.length - 1].t > 0.34) this.samples.pop();
    if (!on && !this.samples.length) {
      this.wall.visible = this.core.visible = false;
      for (const a of this.arcs) a.l.visible = false;
      this.lines.style.opacity = '0';
      return;
    }
    this.wall.visible = this.core.visible = this.samples.length > 1;
    this._fill(this.wall, time, (s, i, k) => [s.y + 0.15, s.y + 1.6], 0.55, this.cA, this.cB);
    this._fill(this.core, time, (s, i, k) => [s.y + 0.82, s.y + 1.02], 1.3, this.cCore, this.cA);

    // lightning arcs: jagged polylines that crawl from his body back along the streak
    for (const a of this.arcs) {
      a.t -= dt;
      if (a.t <= 0 && on && Math.random() < power * 0.9) {
        a.t = 0.04 + Math.random() * 0.06;
        const p = a.l.geometry.attributes.position.array;
        const len = Math.min(this.samples.length - 1, 4 + ((Math.random() * 10) | 0));
        let px = x + (Math.random() - 0.5) * 0.5;
        let py = y + 0.4 + Math.random() * 1.2;
        let pz = z + (Math.random() - 0.5) * 0.5;
        for (let i = 0; i < ARC_PTS; i++) {
          const s = this.samples[Math.min(len, Math.round((i / (ARC_PTS - 1)) * len))] || { x, y, z };
          const j = 0.25 + i * 0.06;
          const tx = s.x + (Math.random() - 0.5) * j * 2;
          const ty = s.y + 0.3 + Math.random() * 1.4;
          const tz = s.z + (Math.random() - 0.5) * j * 2;
          px += (tx - px) * 0.7;
          py += (ty - py) * 0.7;
          pz += (tz - pz) * 0.7;
          p[i * 3] = px;
          p[i * 3 + 1] = py;
          p[i * 3 + 2] = pz;
        }
        a.l.geometry.attributes.position.needsUpdate = true;
        a.l.visible = true;
        a.l.material.opacity = 0.6 + Math.random() * 0.4;
      } else if (a.t <= 0) a.l.visible = false;
    }

    // sparks kicked up behind his feet
    if (on && sparks && Math.random() < power * 0.8) {
      const sp = Math.hypot(vx, vz) || 1;
      const bx = -vx / sp;
      const bz = -vz / sp;
      for (let k = 0; k < 2; k++) {
        sparks(x + bx * 0.3, y + 0.15, z + bz * 0.3, bx * (3 + Math.random() * 5) + (Math.random() - 0.5) * 3, 1.5 + Math.random() * 3, bz * (3 + Math.random() * 5) + (Math.random() - 0.5) * 3);
      }
    }

    // speed lines at the edges of the screen
    const o = Math.max(0, (power - 0.25) / 0.75);
    this.lines.style.opacity = (o * (this.reducedMotion ? 0.25 : 0.55)).toFixed(3);
    if (!this.reducedMotion && o > 0) this.lines.style.transform = `rotate(${(Math.random() * 6).toFixed(2)}deg) scale(${(1.05 + Math.random() * 0.04).toFixed(3)})`;
  }

  _fill(mesh, time, span, gain, c0, c1) {
    const pos = mesh.geometry.attributes.position.array;
    const col = mesh.geometry.attributes.color.array;
    const n = this.samples.length;
    for (let i = 0; i < N; i++) {
      const s = this.samples[Math.min(i, n - 1)];
      const j = i * 6;
      if (!s || i >= n) {
        // collapse unused segments onto the tail
        const t = this.samples[n - 1] || { x: 0, y: -999, z: 0 };
        pos[j] = pos[j + 3] = t.x;
        pos[j + 1] = pos[j + 4] = t.y;
        pos[j + 2] = pos[j + 5] = t.z;
        col.fill(0, j, j + 6);
        continue;
      }
      const [y0, y1] = span(s, i);
      const jit = (Math.random() - 0.5) * 0.08;
      pos[j] = s.x + jit;
      pos[j + 1] = y0;
      pos[j + 2] = s.z - jit;
      pos[j + 3] = s.x - jit;
      pos[j + 4] = y1;
      pos[j + 5] = s.z + jit;
      const age = Math.min(1, (time - s.t) / 0.34);
      const head = Math.min(1, i / 2); // soft start right at his back
      const a = (1 - age) * (1 - age) * head * gain * this.power;
      const k = i / N;
      const r = c0.r + (c1.r - c0.r) * k;
      const g = c0.g + (c1.g - c0.g) * k;
      const b = c0.b + (c1.b - c0.b) * k;
      col[j] = r * a * 0.6;
      col[j + 1] = g * a * 0.6;
      col[j + 2] = b * a * 0.6;
      col[j + 3] = r * a;
      col[j + 4] = g * a;
      col[j + 5] = b * a;
    }
    mesh.geometry.attributes.position.needsUpdate = true;
    mesh.geometry.attributes.color.needsUpdate = true;
  }

  dispose() {
    this.lines.remove();
  }
}
