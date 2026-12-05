// The primitive system. Models are written against a tiny builder API (box, cyl, roof, ...);
// every primitive in the city ends up in a handful of InstancedMeshes keyed by
// geometry + material, so the whole world renders in roughly 20 draw calls.
//
// Objects grow out of the ground when their "presence" goes 0 -> 1 and sink back when it goes
// 1 -> 0. Presence is a pure function of a single number, so scrubbing time backwards simply
// plays the growth in reverse.
import {
  Matrix4,
  Vector3,
  Quaternion,
  Euler,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  LineSegments,
  BufferGeometry,
  Float32BufferAttribute,
  EdgesGeometry,
  Box3,
  MeshDepthMaterial,
  RGBADepthPacking,
  DynamicDrawUsage,
} from 'three';
import { geometry } from './geometries.js';
import { materials, U, makeGhostLine, makeGhostReveal } from './materials.js';

const _m = new Matrix4();
const _m2 = new Matrix4();
const _m3 = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _v = new Vector3();
const _s = new Vector3();
const _c = new Color();

const FACE = {
  '+z': { n: [0, 0, 1], u: [1, 0, 0] },
  '-z': { n: [0, 0, -1], u: [-1, 0, 0] },
  '+x': { n: [1, 0, 0], u: [0, 0, -1] },
  '-x': { n: [-1, 0, 0], u: [0, 0, 1] },
};

export const easeOutBack = (t) => {
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * Builder handed to each model's build(b) function.
 * Coordinates are metres in the model's local space: origin at the centre of its footprint on
 * the ground, +y up, front facing +z (towards the road).
 * By default `pos` is the centre of the primitive's BASE: [x, yBottom, z].
 * Pass { center: true } to give the centre of the primitive instead (useful when rotated).
 */
export class Builder {
  constructor(obj) {
    this.obj = obj;
    this.target = obj.prims;
    this.planned = false;
    this.xform = new Matrix4();
  }

  _add(geo, pos, size, color, opts = {}) {
    const [x, y, z] = pos;
    const [sx, sy, sz] = size;
    const cy = opts.center ? y : y + sy / 2;
    const rot = opts.rot || [0, 0, 0];
    _q.setFromEuler(_e.set(rot[0], rot[1], rot[2], 'YXZ'));
    const m = new Matrix4().compose(_v.set(x, cy, z), _q, _s.set(sx, sy, sz));
    m.premultiply(this.xform);
    const prim = {
      geo,
      mat: opts.mat || 'std',
      color: new Color(color === undefined ? '#cccccc' : color),
      m,
      planned: this.planned || !!opts.plan,
    };
    this.target.push(prim);
    return prim;
  }

  box(pos, size, color, opts) { return this._add('box', pos, size, color, opts); }
  cyl(pos, size, color, opts) { return this._add(opts?.seg ? `cyl:${opts.seg}` : 'cyl', pos, size, color, opts); }
  cone(pos, size, color, opts) { return this._add(opts?.seg ? `cone:${opts.seg}` : 'cone', pos, size, color, opts); }
  frustum(pos, size, color, opts) { return this._add(opts?.seg ? `frustum:${opts.seg}` : 'frustum', pos, size, color, opts); }
  sphere(pos, size, color, opts) { return this._add(opts?.detail !== undefined ? `sphere:${opts.detail}` : 'sphere', pos, size, color, opts); }
  dome(pos, size, color, opts) { return this._add('dome', pos, size, color, opts); }
  torus(pos, size, color, opts) { return this._add('torus', pos, size, color, opts); }
  arch(pos, size, color, opts) { return this._add('arch', pos, size, color, opts); }
  capsule(pos, size, color, opts) { return this._add('capsule', pos, size, color, opts); }
  roof(pos, size, color, opts) { return this._add('roof', pos, size, color, opts); }
  wedge(pos, size, color, opts) { return this._add('wedge', pos, size, color, opts); }
  pyramid(pos, size, color, opts) { return this._add('pyramid', pos, size, color, opts); }

  /**
   * A grid of windows on a facade.
   * at: [x, yBottom, z] = centre-bottom of the grid, ON the wall surface.
   * face: '+z' | '-z' | '+x' | '-x' — which way the facade faces.
   */
  windows({ at, face = '+z', cols = 3, rows = 2, w = 1, h = 1.2, gapX = 0.6, gapY = 0.8, depth = 0.12, color = '#ffd58a', mat = 'win' }) {
    const f = FACE[face];
    const totalW = cols * w + (cols - 1) * gapX;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const off = -totalW / 2 + w / 2 + c * (w + gapX);
        const px = at[0] + f.u[0] * off + f.n[0] * (depth / 2 - 0.02);
        const pz = at[2] + f.u[2] * off + f.n[2] * (depth / 2 - 0.02);
        const py = at[1] + r * (h + gapY);
        const alongX = face === '+z' || face === '-z';
        this.box([px, py, pz], alongX ? [w, h, depth] : [depth, h, w], color, { mat });
      }
    }
  }

  /** Run fn with an extra local transform (translate + y-rotation) applied to everything inside. */
  group({ at = [0, 0, 0], ry = 0 }, fn) {
    const prev = this.xform.clone();
    _q.setFromEuler(_e.set(0, ry, 0));
    this.xform.multiply(_m.compose(_v.set(at[0], at[1], at[2]), _q, _s.set(1, 1, 1)));
    fn(this);
    this.xform.copy(prev);
  }

  /**
   * A rig: a sub-assembly that animates (spins). pivot is in model space.
   * spin: 'x' | 'y' | 'z'; speed in radians per second. Prims inside are relative to the pivot.
   */
  rig({ pivot = [0, 0, 0], spin = 'y', speed = 1, ry = 0 }, fn) {
    const rig = { pivot, spin, speed, ry, prims: [] };
    const prevTarget = this.target;
    const prevX = this.xform.clone();
    this.target = rig.prims;
    this.xform.identity();
    fn(this);
    this.target = prevTarget;
    this.xform.copy(prevX);
    // Remember where the rig sits relative to the model so the parent transform applies.
    rig.base = prevX.clone().multiply(_m.makeTranslation(pivot[0], pivot[1], pivot[2])).multiply(_m2.makeRotationY(ry));
    this.obj.rigs.push(rig);
    return rig;
  }

  /** Parts that are planned but not built yet: drawn as a glowing blueprint. */
  plan(fn) {
    const prev = this.planned;
    this.planned = true;
    fn(this);
    this.planned = prev;
  }
}

const unitCorners = [];
for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) unitCorners.push(new Vector3(x, y, z));

function primBox(m, out) {
  out.makeEmpty();
  for (const c of unitCorners) out.expandByPoint(_v.copy(c).applyMatrix4(m));
  return out;
}

function depthMaterialFor(matKey) {
  if (matKey !== 'leaf') return undefined;
  const d = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  d.onBeforeCompile = (shader) => {
    shader.uniforms.uLeaves = U.uLeaves;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uLeaves;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           float sd = fract( sin( dot( instanceMatrix[3].xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
         #else
           float sd = 0.5;
         #endif
         float leaf = clamp( uLeaves * 1.35 - sd * 0.35, 0.0, 1.0 );
         transformed *= leaf * leaf * ( 3.0 - 2.0 * leaf );`,
      );
  };
  return d;
}

/** Create instanced meshes for a list of prims, grouped by geometry+material. */
function instance(prims, parent, { shadows = true } = {}) {
  const mats = materials();
  const groups = new Map();
  for (const p of prims) {
    const key = `${p.geo}|${p.mat}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(p);
  }
  const meshes = [];
  for (const [key, list] of groups) {
    const [geo, mat] = key.split('|');
    const material = mats[mat];
    if (!material) throw new Error(`Unknown material kind "${mat}"`);
    const mesh = new InstancedMesh(geometry(geo), material, list.length);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    const emissive = mat === 'lit' || mat === 'blink';
    mesh.castShadow = shadows && mat !== 'blink';
    mesh.receiveShadow = shadows && !emissive;
    const depth = depthMaterialFor(mat);
    if (depth) mesh.customDepthMaterial = depth;
    list.forEach((p, i) => {
      p.mesh = mesh;
      p.index = i;
      mesh.setColorAt(i, p.color);
      mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
    });
    mesh.instanceColor.needsUpdate = true;
    parent.add(mesh);
    meshes.push(mesh);
  }
  return meshes;
}

let activeSystem = null;

/**
 * Hide the solid prims centred within r of (x, z) (a smashed bollard / lamp). Returns { count, restore() }.
 * Only for fully shown objects (street furniture); a smashed prim stays hidden across write().
 */
export function smashPrims(x, z, r) {
  const hidden = [];
  if (activeSystem) {
    for (const o of activeSystem.order) {
      if (o.presence < 1) continue;
      for (const p of o.prims) {
        if (p.planned || p.gone || !p.world) continue;
        const e = p.world.elements;
        if (Math.hypot(e[12] - x, e[14] - z) > r) continue;
        p.gone = true;
        p.mesh.setMatrixAt(p.index, _m.makeScale(0, 0, 0));
        p.mesh.instanceMatrix.needsUpdate = true;
        hidden.push(p);
      }
    }
  }
  return {
    count: hidden.length,
    restore() {
      for (const p of hidden) {
        p.gone = false;
        p.mesh.setMatrixAt(p.index, p.world);
        p.mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

export class PrimSystem {
  constructor(root) {
    activeSystem = this;
    this.root = root; // Group the city lives in
    this.objects = new Map();
    this.order = [];
    this.meshes = [];
    this.dirtyMeshes = new Set();
    this.changed = false; // anything moved this frame (shadow map needs refresh)
  }

  /**
   * def: { id, build(b), x, z, ry, presence?: 0..1 }
   */
  add(def) {
    const obj = {
      id: def.id,
      def,
      prims: [],
      rigs: [],
      x: def.x || 0,
      z: def.z || 0,
      ry: def.ry || 0,
      presence: def.presence ?? 0,
      target: def.presence ?? 0,
      speed: def.speed ?? 1.4,
      shown: -1,
      box: new Box3(),
      height: 1,
      hasPlan: false,
    };
    obj.world = new Matrix4().compose(
      new Vector3(obj.x, 0, obj.z),
      new Quaternion().setFromEuler(new Euler(0, obj.ry, 0)),
      new Vector3(1, 1, 1),
    );
    const b = new Builder(obj);
    def.build(b, def);

    // Bake world matrices, bounds and growth parameters.
    const tmp = new Box3();
    const all = [];
    for (const p of obj.prims) {
      p.world = p.m.clone().premultiply(obj.world);
      primBox(p.world, tmp);
      p.anchor = new Vector3((tmp.min.x + tmp.max.x) / 2, tmp.min.y, (tmp.min.z + tmp.max.z) / 2);
      obj.box.union(tmp);
      all.push(p);
    }
    for (const r of obj.rigs) {
      r.world = r.base.clone().premultiply(obj.world);
      for (const p of r.prims) {
        primBox(p.m.clone().premultiply(r.world), tmp);
        obj.box.union(tmp);
      }
    }
    if (obj.box.isEmpty()) obj.box.setFromCenterAndSize(new Vector3(obj.x, 0.5, obj.z), new Vector3(1, 1, 1));
    obj.height = Math.max(0.5, obj.box.max.y);
    // Stagger: lower parts grow first, with a little jitter so it feels organic.
    let k = 0;
    for (const p of all) {
      const h = clamp01(p.anchor.y / obj.height);
      p.delay = h * 0.55 + ((k++ * 0.618) % 1) * 0.08;
    }
    obj.hasPlan = obj.prims.some((p) => p.planned);
    this.objects.set(obj.id, obj);
    this.order.push(obj);
    return obj;
  }

  finalize() {
    // Solid prims of every object share global instanced meshes.
    const solid = [];
    for (const o of this.order) for (const p of o.prims) if (!p.planned) solid.push(p);
    this.meshes = instance(solid, this.root);

    // Rigs get their own little group so they can spin.
    for (const o of this.order) {
      for (const r of o.rigs) {
        const pivot = new Group();
        pivot.matrixAutoUpdate = false;
        const spinner = new Group();
        pivot.add(spinner);
        for (const p of r.prims) p.world = p.m;
        const meshes = instance(r.prims, spinner, { shadows: false });
        for (const p of r.prims) p.mesh.setMatrixAt(p.index, p.m);
        for (const m of meshes) m.instanceMatrix.needsUpdate = true;
        r.pivotGroup = pivot;
        r.spinner = spinner;
        this.root.add(pivot);
      }
    }

    // Planned prims: merged blueprint fill + edges per object, revealed bottom-up.
    for (const o of this.order) {
      if (!o.hasPlan) continue;
      const reveal = { value: -1 };
      const fillPos = [];
      const linePos = [];
      for (const p of o.prims) {
        if (!p.planned) continue;
        const g = geometry(p.geo);
        const src = g.index ? g.toNonIndexed() : g;
        const a = src.attributes.position;
        for (let i = 0; i < a.count; i++) {
          _v.fromBufferAttribute(a, i).applyMatrix4(p.world);
          fillPos.push(_v.x, _v.y, _v.z);
        }
        const e = edgesFor(p.geo);
        const ea = e.attributes.position;
        for (let i = 0; i < ea.count; i++) {
          _v.fromBufferAttribute(ea, i).applyMatrix4(p.world);
          linePos.push(_v.x, _v.y, _v.z);
        }
      }
      const fg = new BufferGeometry();
      fg.setAttribute('position', new Float32BufferAttribute(fillPos, 3));
      const lg = new BufferGeometry();
      lg.setAttribute('position', new Float32BufferAttribute(linePos, 3));
      const fill = new Mesh(fg, makeGhostReveal(reveal));
      const lines = new LineSegments(lg, makeGhostLine(reveal));
      fill.renderOrder = 2;
      lines.renderOrder = 3;
      fill.frustumCulled = lines.frustumCulled = false;
      this.root.add(fill, lines);
      o.plan = { reveal, fill, lines };
    }

    for (const o of this.order) this.write(o);
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  setTarget(id, t, immediate = false) {
    const o = this.objects.get(id);
    if (!o) return;
    o.target = t;
    if (immediate) o.presence = t;
  }

  /** Advance presences; returns true if anything changed (so shadows need a refresh). */
  update(dt) {
    let changed = false;
    for (const o of this.order) {
      if (o.presence !== o.target) {
        const step = dt * o.speed;
        o.presence = o.target > o.presence ? Math.min(o.target, o.presence + step) : Math.max(o.target, o.presence - step * 1.6);
      }
      if (o.presence !== o.shown) {
        this.write(o);
        changed = true;
      }
    }
    if (this.dirtyMeshes.size) {
      for (const m of this.dirtyMeshes) m.instanceMatrix.needsUpdate = true;
      this.dirtyMeshes.clear();
    }
    return changed;
  }

  spin(dt) {
    for (const o of this.order) {
      if (o.presence <= 0) continue;
      for (const r of o.rigs) {
        if (!r.speed) continue;
        r.spinner.rotation[r.spin] += r.speed * dt;
      }
    }
  }

  write(o) {
    const P = o.presence;
    for (const p of o.prims) {
      if (p.planned || p.gone) continue;
      const t = clamp01((P - p.delay) / 0.38);
      if (t <= 0) {
        _m.makeScale(0, 0, 0);
      } else if (t >= 1) {
        _m.copy(p.world);
      } else {
        const e = easeOutBack(t);
        const xz = 0.45 + 0.55 * Math.min(1, e);
        // scale around the anchor (bottom centre of the prim)
        _m.makeTranslation(p.anchor.x, p.anchor.y, p.anchor.z)
          .multiply(_m2.makeScale(xz, e, xz))
          .multiply(_m3.makeTranslation(-p.anchor.x, -p.anchor.y, -p.anchor.z))
          .multiply(p.world);
      }
      p.mesh.setMatrixAt(p.index, _m);
      this.dirtyMeshes.add(p.mesh);
    }
    for (const r of o.rigs) {
      const t = clamp01((P - 0.55) / 0.45);
      const e = t <= 0 ? 0 : t >= 1 ? 1 : easeOutBack(t);
      r.pivotGroup.matrix.copy(r.world).multiply(_m.makeScale(e || 1e-5, e || 1e-5, e || 1e-5));
      r.pivotGroup.matrixWorldNeedsUpdate = true;
      r.pivotGroup.visible = e > 0;
    }
    if (o.plan) {
      o.plan.reveal.value = P <= 0 ? -1 : P * (o.height + 0.5);
      o.plan.fill.visible = o.plan.lines.visible = P > 0;
    }
    o.shown = P;
  }

  /** World-space bounding box of an object. */
  bounds(id) {
    return this.objects.get(id)?.box;
  }
}

const edgeCache = new Map();
function edgesFor(key) {
  let e = edgeCache.get(key);
  if (!e) {
    e = new EdgesGeometry(geometry(key), 28);
    edgeCache.set(key, e);
  }
  return e;
}
