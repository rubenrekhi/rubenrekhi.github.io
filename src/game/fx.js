// Game effects: the waypoint beacon, the hidden collectibles and fireworks.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  Points,
  PointsMaterial,
  RingGeometry,
} from 'three';

function fadeTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.55, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 128);
  return new CanvasTexture(c);
}

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

/** A tall light column and a pulsing ground ring that mark the current destination. */
export class Beacon {
  constructor(scene) {
    const g = (this.group = new Group());
    const tex = fadeTexture();
    // flip v so the column is bright at the bottom and fades out upwards
    tex.repeat.set(1, -1);
    tex.offset.set(0, 1);
    this.beamMat = new MeshBasicMaterial({ color: '#ffd166', alphaMap: tex, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending, fog: false });
    const beamGeo = new CylinderGeometry(1.3, 1.3, 70, 28, 1, true);
    beamGeo.translate(0, 35, 0);
    this.beam = new Mesh(beamGeo, this.beamMat);
    this.beam.renderOrder = 5;
    this.core = new Mesh(new CylinderGeometry(0.35, 0.35, 70, 12, 1, true).translate(0, 35, 0), this.beamMat);
    this.ringMat = new MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.8, depthWrite: false, blending: AdditiveBlending, fog: false });
    this.ring = new Mesh(new RingGeometry(2.3, 2.75, 56), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.12;
    this.ring2 = new Mesh(new RingGeometry(2.3, 2.5, 56), this.ringMat.clone());
    this.ring2.rotation.x = -Math.PI / 2;
    this.ring2.position.y = 0.12;
    g.add(this.beam, this.core, this.ring, this.ring2);
    g.visible = false;
    scene.add(g);
  }
  set(pos, color = '#ffd166') {
    if (!pos) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.position.set(pos.x, 0, pos.z);
    this.beamMat.color.set(color);
    this.ringMat.color.set(color);
    this.ring2.material.color.set(color);
  }
  update(dt, time, playerDist = 100) {
    if (!this.group.visible) return;
    const k = (time * 0.7) % 1;
    this.ring2.scale.setScalar(1 + k * 1.6);
    this.ring2.material.opacity = 0.7 * (1 - k);
    this.ring.scale.setScalar(1 + Math.sin(time * 3) * 0.04);
    // fade the column when standing in it so it does not blind the chase camera
    this.beamMat.opacity = 0.55 * Math.min(1, Math.max(0.12, (playerDist - 3) / 14));
  }
}

/**
 * Glowing green squares hidden around the island. `spots`: [{ x, y, z }].
 * collect(x, y, z) returns the index of a square within reach (and hides it) or -1.
 */
export class Collectibles {
  constructor(scene, spots, found = new Set()) {
    this.spots = spots;
    this.found = found;
    this.mat = new MeshStandardMaterial({ color: '#3fcf6b', emissive: '#2bd65c', emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.1, flatShading: true });
    this.mesh = new InstancedMesh(new BoxGeometry(0.75, 0.75, 0.75), this.mat, spots.length);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.castShadow = false;
    this.mesh.frustumCulled = false;
    const haloMat = new PointsMaterial({ size: 3.2, map: dotTexture(), color: '#58f08a', transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending, sizeAttenuation: true, fog: false });
    const hp = new Float32Array(spots.length * 3);
    this.haloGeo = new BufferGeometry();
    this.haloGeo.setAttribute('position', new BufferAttribute(hp, 3).setUsage(DynamicDrawUsage));
    this.halo = new Points(this.haloGeo, haloMat);
    this.halo.frustumCulled = false;
    scene.add(this.mesh, this.halo);
    this.o = new Object3D();
    this.update(0, 0);
  }
  update(dt, time) {
    const hp = this.haloGeo.attributes.position.array;
    this.spots.forEach((p, i) => {
      const hidden = this.found.has(i);
      const y = p.y + Math.sin(time * 2 + i) * 0.18;
      this.o.position.set(p.x, hidden ? -50 : y, p.z);
      this.o.rotation.set(0.6, time * 1.6 + i, 0.6);
      this.o.scale.setScalar(hidden ? 0 : 1);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
      hp[i * 3] = p.x;
      hp[i * 3 + 1] = hidden ? -50 : y;
      hp[i * 3 + 2] = p.z;
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.haloGeo.attributes.position.needsUpdate = true;
  }
  collect(x, y, z, r = 1.5) {
    for (let i = 0; i < this.spots.length; i++) {
      if (this.found.has(i)) continue;
      const p = this.spots[i];
      if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r && Math.abs(p.y - y) < 1.25) {
        this.found.add(i);
        return i;
      }
    }
    return -1;
  }
  remaining() {
    return this.spots.map((p, i) => (this.found.has(i) ? null : p)).filter(Boolean);
  }
}

const PALETTE = ['#ff5d73', '#ffd166', '#6cc4ff', '#7cf29a', '#c792ff', '#ff9f43', '#ffffff'];

/** Particle fireworks and sparkle bursts (one pooled Points object). */
export class Fireworks {
  constructor(scene, max = 1400, size = 0.9) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.rocket = new Uint8Array(max);
    this.drag = new Float32Array(max);
    this.next = 0;
    this.alive = 0;
    const g = (this.geo = new BufferGeometry());
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('color', new BufferAttribute(this.col, 3).setUsage(DynamicDrawUsage));
    this.points = new Points(
      g,
      new PointsMaterial({ size, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, sizeAttenuation: true, fog: false }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
    this.queue = [];
    this.c = new Color();
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -999;
  }
  _spawn(x, y, z, vx, vy, vz, color, life, rocket = 0, drag = 0.6) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.c.set(color);
    this.base.set([this.c.r, this.c.g, this.c.b], i * 3);
    this.life[i] = this.maxLife[i] = life;
    this.rocket[i] = rocket;
    this.drag[i] = drag;
    return i;
  }
  /** A ring of sparkles (collecting something). */
  sparkle(x, y, z, color = '#58f08a', n = 46) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.3) * 1.4;
      const sp = 2 + Math.random() * 4;
      this._spawn(x, y, z, Math.cos(a) * sp, e * sp + 2, Math.sin(a) * sp, k % 3 ? color : '#ffffff', 0.7 + Math.random() * 0.6, 0, 1.6);
    }
  }
  /** A soft ring of puffs at the feet (double jump, hard landings). */
  puff(x, y, z, color = '#dfe6f0', n = 22) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const sp = 3 + Math.random() * 2;
      this._spawn(x, y, z, Math.cos(a) * sp, 0.4 + Math.random(), Math.sin(a) * sp, color, 0.35 + Math.random() * 0.2, 0, 5);
    }
  }
  burst(x, y, z, color) {
    const n = 110;
    const c2 = PALETTE[(Math.random() * PALETTE.length) | 0];
    for (let k = 0; k < n; k++) {
      // even directions on a sphere
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const sp = 11 + Math.random() * 3;
      this._spawn(x, y, z, r * Math.cos(a) * sp, u * sp, r * Math.sin(a) * sp, k % 4 ? color : c2, 1.4 + Math.random() * 0.9, 0, 1.1);
    }
  }
  /** Launch a show: `count` rockets around (cx, cz) over `seconds`. */
  show(cx = 0, cz = 0, { count = 14, seconds = 6, spread = 60 } = {}) {
    for (let k = 0; k < count; k++) {
      this.queue.push({
        at: (k / count) * seconds + Math.random() * 0.4,
        x: cx + (Math.random() - 0.5) * spread,
        z: cz + (Math.random() - 0.5) * spread * 0.7,
      });
    }
    this.queue.sort((a, b) => a.at - b.at);
    this.clock = 0;
  }
  update(dt) {
    if (this.queue.length) {
      this.clock = (this.clock || 0) + dt;
      while (this.queue.length && this.queue[0].at <= this.clock) {
        const q = this.queue.shift();
        const color = PALETTE[(Math.random() * PALETTE.length) | 0];
        this._spawn(q.x, 0.5, q.z, (Math.random() - 0.5) * 2, 30 + Math.random() * 8, (Math.random() - 0.5) * 2, color, 3, 1, 0);
      }
    }
    let any = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      any++;
      this.life[i] -= dt;
      const j = i * 3;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[j] *= d;
      this.vel[j + 1] = this.vel[j + 1] * d - (this.rocket[i] ? 16 : 7) * dt;
      this.vel[j + 2] *= d;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.rocket[i] && this.vel[j + 1] < 4) {
        this.life[i] = 0;
        this.c.setRGB(this.base[j], this.base[j + 1], this.base[j + 2]);
        this.burst(this.pos[j], this.pos[j + 1], this.pos[j + 2], '#' + this.c.getHexString());
      }
      const k = this.life[i] <= 0 ? 0 : this.rocket[i] ? 1 : Math.min(1, (this.life[i] / this.maxLife[i]) * 1.6);
      const tw = this.rocket[i] ? 1 : 0.75 + Math.random() * 0.25;
      this.col[j] = this.base[j] * k * tw;
      this.col[j + 1] = this.base[j + 1] * k * tw;
      this.col[j + 2] = this.base[j + 2] * k * tw;
      if (this.life[i] <= 0) this.pos[j + 1] = -999;
    }
    if (any || this.alive) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.color.needsUpdate = true;
    }
    this.alive = any;
  }
}

const _o = new Object3D();
const _c = new Color();
const _dust = new Color('#e8e2d8');
const _c2 = new Color();

/**
 * Explosions for smashing through things: the object bursts into tumbling solid chunks that
 * bounce on the street, with a hot flash, a ground shockwave and a rolling dust cloud.
 * Everything is pooled (two instanced meshes and a few flash/ring meshes) so a smash costs no
 * allocations and only four draw calls.
 */
export class Debris {
  constructor(scene, { max = 420, puffs = 48, lite = false } = {}) {
    this.lite = lite;
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.rot = new Float32Array(max * 3);
    this.spin = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.next = 0;
    this.alive = 0;
    this.chunks = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.75, metalness: 0.05, flatShading: true }), max);
    this.chunks.instanceMatrix.setUsage(DynamicDrawUsage);
    this.chunks.frustumCulled = false;
    this.chunks.castShadow = !lite;
    this.chunks.renderOrder = 4;
    for (let i = 0; i < max; i++) {
      this.chunks.setMatrixAt(i, _o.matrix.makeScale(0, 0, 0));
      this.chunks.setColorAt(i, _c.set('#ffffff'));
    }

    // dust: low-poly puffs that billow out, rise and shrink away
    this.pmax = puffs;
    this.ppos = new Float32Array(puffs * 3);
    this.pvel = new Float32Array(puffs * 3);
    this.prad = new Float32Array(puffs);
    this.plife = new Float32Array(puffs);
    this.pmaxLife = new Float32Array(puffs);
    this.pnext = 0;
    this.palive = 0;
    this.dust = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshLambertMaterial({ color: '#ffffff', emissive: '#5c564e', flatShading: true, transparent: true, opacity: 0.7, depthWrite: false }), puffs);
    this.dust.instanceMatrix.setUsage(DynamicDrawUsage);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 5;
    for (let i = 0; i < puffs; i++) {
      this.dust.setMatrixAt(i, _o.matrix.makeScale(0, 0, 0));
      this.dust.setColorAt(i, _c.set('#ffffff'));
    }

    // flash + shockwave ring, a small pool of each
    const flashGeo = new IcosahedronGeometry(1, 2);
    const ringGeo = new RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);
    this.blasts = [];
    for (let k = 0; k < 4; k++) {
      const flash = new Mesh(flashGeo, new MeshBasicMaterial({ color: '#fff1c9', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, fog: false }));
      const ring = new Mesh(ringGeo, new MeshBasicMaterial({ color: '#fff6e0', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, fog: false }));
      flash.visible = ring.visible = false;
      flash.renderOrder = ring.renderOrder = 7;
      scene.add(flash, ring);
      this.blasts.push({ flash, ring, t: 1, size: 1 });
    }
    this.bnext = 0;
    scene.add(this.chunks, this.dust);
  }

  _chunk(x, y, z, vx, vy, vz, size, color, life) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    const j = i * 3;
    this.pos[j] = x;
    this.pos[j + 1] = y;
    this.pos[j + 2] = z;
    this.vel[j] = vx;
    this.vel[j + 1] = vy;
    this.vel[j + 2] = vz;
    this.rot[j] = Math.random() * 6.28;
    this.rot[j + 1] = Math.random() * 6.28;
    this.rot[j + 2] = Math.random() * 6.28;
    for (let a = 0; a < 3; a++) this.spin[j + a] = (Math.random() - 0.5) * 26;
    this.size[i] = size;
    this.life[i] = life;
    this.chunks.setColorAt(i, _c.set(color).offsetHSL(0, 0, (Math.random() - 0.5) * 0.12));
  }

  _puff(x, y, z, vx, vy, vz, rad, life, color) {
    const i = this.pnext;
    this.pnext = (this.pnext + 1) % this.pmax;
    const j = i * 3;
    this.ppos[j] = x;
    this.ppos[j + 1] = y;
    this.ppos[j + 2] = z;
    this.pvel[j] = vx;
    this.pvel[j + 1] = vy;
    this.pvel[j + 2] = vz;
    this.prad[i] = rad;
    this.plife[i] = this.pmaxLife[i] = life;
    this.dust.setColorAt(i, _c.set(color));
  }

  /**
   * Blow an object apart. (x, z): its base; h: its height; colors: its palette; (dirx, dirz) and
   * speed: the smasher's direction and speed (the debris is thrown along it); size: ~object radius.
   */
  explode(x, z, { h = 2, colors = ['#888888'], dirx = 0, dirz = 0, speed = 30, size = 1, smoke = null } = {}) {
    const top = Math.min(h, 4);
    const n = Math.round((this.lite ? 26 : 46) * Math.min(2.4, 0.7 + size * 0.5));
    const push = Math.min(1.4, speed / 30);
    for (let k = 0; k < n; k++) {
      // a cone of chunks thrown forward plus a spherical burst outwards
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const out = 5 + Math.random() * 9;
      const fwd = (10 + Math.random() * 22) * push;
      const s = (0.05 + Math.random() ** 2.6 * 0.3) * Math.min(1.4, 0.75 + size * 0.2);
      const y = 0.25 + Math.random() * top;
      this._chunk(
        x + (Math.random() - 0.5) * size * 0.6,
        y,
        z + (Math.random() - 0.5) * size * 0.6,
        dirx * fwd + r * Math.cos(a) * out,
        3 + Math.abs(u) * out * 0.9 + Math.random() * 6,
        dirz * fwd + r * Math.sin(a) * out,
        s,
        colors[k % colors.length],
        1.6 + Math.random() * 1.4,
      );
    }
    this.chunks.instanceColor.needsUpdate = true;
    this.alive = 1;
    // dust: a ring of puffs that roll outward low, a few thrown forward and up
    const np = Math.round((this.lite ? 8 : 14) * (size > 2 ? 1.6 : 1));
    for (let k = 0; k < np; k++) {
      const a = (k / np) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 2.5 + Math.random() * 3;
      const f = k < np / 3 ? 0.35 * speed * (0.4 + Math.random() * 0.4) : 0;
      const c = Math.random() < 0.3 ? colors[k % colors.length] : '#e4ded4';
      _c.set(c).lerp(smoke ? _c2.set(smoke) : _dust, smoke ? 0.85 : 0.6);
      this._puff(x, 0.3 + Math.random() * top * 0.6, z, Math.cos(a) * sp + dirx * f, 0.6 + Math.random() * 1.6, Math.sin(a) * sp + dirz * f, (0.35 + Math.random() * 0.45) * Math.min(1.6, 0.8 + size * 0.25), 0.9 + Math.random() * 0.7, '#' + _c.getHexString());
    }
    this.dust.instanceColor.needsUpdate = true;
    this.palive = 1;
    // flash and shockwave
    const b = this.blasts[this.bnext];
    this.bnext = (this.bnext + 1) % this.blasts.length;
    b.t = 0;
    b.size = 1 + size * 0.6;
    b.flash.position.set(x + dirx * 0.6, Math.min(top * 0.5, 1.4), z + dirz * 0.6);
    b.ring.position.set(x, 0.08, z);
    b.flash.visible = b.ring.visible = true;
  }

  update(dt) {
    // flashes: a hot ball that pops out and fades in ~0.18 s; the ring races out over ~0.45 s
    for (const b of this.blasts) {
      if (b.t >= 1) continue;
      b.t = Math.min(1, b.t + dt / 0.45);
      const ft = Math.min(1, b.t * 2.5);
      b.flash.scale.setScalar(b.size * (0.5 + 1.5 * (1 - (1 - ft) ** 3)));
      b.flash.material.opacity = 0.95 * (1 - ft) ** 1.5;
      b.ring.scale.setScalar(b.size * (0.5 + 7 * (1 - (1 - b.t) ** 2.5)));
      b.ring.material.opacity = 0.7 * (1 - b.t) ** 1.6;
      if (b.t >= 1) b.flash.visible = b.ring.visible = false;
    }

    if (this.alive) {
      let any = 0;
      const g = 26;
      for (let i = 0; i < this.max; i++) {
        if (this.life[i] <= 0) continue;
        this.life[i] -= dt;
        const j = i * 3;
        if (this.life[i] <= 0) {
          this.chunks.setMatrixAt(i, _o.matrix.makeScale(0, 0, 0));
          continue;
        }
        any++;
        const s = this.size[i];
        const d = Math.exp(-0.35 * dt);
        this.vel[j] *= d;
        this.vel[j + 2] *= d;
        this.vel[j + 1] -= g * dt;
        this.pos[j] += this.vel[j] * dt;
        this.pos[j + 1] += this.vel[j + 1] * dt;
        this.pos[j + 2] += this.vel[j + 2] * dt;
        const floor = s * 0.5;
        if (this.pos[j + 1] < floor) {
          // bounce and skid on the street, losing spin
          this.pos[j + 1] = floor;
          if (this.vel[j + 1] < -2) this.vel[j + 1] *= -0.38;
          else this.vel[j + 1] = 0;
          this.vel[j] *= 0.72;
          this.vel[j + 2] *= 0.72;
          for (let a = 0; a < 3; a++) this.spin[j + a] *= 0.7;
        }
        for (let a = 0; a < 3; a++) this.rot[j + a] += this.spin[j + a] * dt;
        // shrink away over the last half second
        const k = Math.min(1, this.life[i] / 0.5);
        _o.position.set(this.pos[j], this.pos[j + 1], this.pos[j + 2]);
        _o.rotation.set(this.rot[j], this.rot[j + 1], this.rot[j + 2]);
        _o.scale.setScalar(s * k);
        _o.updateMatrix();
        this.chunks.setMatrixAt(i, _o.matrix);
      }
      this.chunks.instanceMatrix.needsUpdate = true;
      this.alive = any;
    }

    if (this.palive) {
      let any = 0;
      for (let i = 0; i < this.pmax; i++) {
        if (this.plife[i] <= 0) continue;
        this.plife[i] -= dt;
        const j = i * 3;
        if (this.plife[i] <= 0) {
          this.dust.setMatrixAt(i, _o.matrix.makeScale(0, 0, 0));
          continue;
        }
        any++;
        const d = Math.exp(-2.2 * dt);
        this.pvel[j] *= d;
        this.pvel[j + 1] = this.pvel[j + 1] * d + 0.8 * dt;
        this.pvel[j + 2] *= d;
        this.ppos[j] += this.pvel[j] * dt;
        this.ppos[j + 1] += this.pvel[j + 1] * dt;
        this.ppos[j + 2] += this.pvel[j + 2] * dt;
        const t = 1 - this.plife[i] / this.pmaxLife[i];
        // billow out fast, then shrink away
        const sc = this.prad[i] * (0.35 + 1.1 * (1 - (1 - Math.min(1, t * 2.2)) ** 3)) * (1 - t ** 3);
        _o.position.set(this.ppos[j], this.ppos[j + 1], this.ppos[j + 2]);
        _o.rotation.set(i, t * 1.5 + i, 0);
        _o.scale.setScalar(sc);
        _o.updateMatrix();
        this.dust.setMatrixAt(i, _o.matrix);
      }
      this.dust.instanceMatrix.needsUpdate = true;
      this.palive = any;
    }
  }
}
