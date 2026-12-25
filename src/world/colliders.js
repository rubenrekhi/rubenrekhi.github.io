// Static 2D collision for the walkable / drivable city: oriented boxes (buildings, walls) and
// circles (tree trunks, lamp posts) in a uniform spatial hash. Everything is on the ground plane
// (x, z); `h` is the obstacle's top, so very low things can be ignored by callers if needed, and
// `y0` its underside, so you can walk below things that hang overhead.
//
// Usage:
//   colliders.addBox(x, z, w, d, ry, { h, y0, kind, id })   w along local x, d along local z, ry like Object3D.rotation.y
//   colliders.addCircle(x, z, r, { h, y0, kind, id })
//   carsOnly: true on either makes an obstacle that stops cars but not people.
//   colliders.resolve(x, z, r, out)  -> pushes a circle of radius r out of every obstacle it overlaps.
//                                       out = { x, z, hit, nx, nz } (n = summed push direction, normalised)
//   colliders.query(x, z, r)         -> obstacles whose bounds touch the circle
//   colliders.clear()

const CELL = 8;
/** Cars pass under anything higher than this (m). */
const CAR_H = 2.2;

/**
 * Prop kinds the surge can smash through. Breakable is a property of the collider (set from its kind
 * unless `breakable` is passed explicitly to addBox / addCircle), so new props only need a kind here.
 * Taller things (crane legs, towers) never break, unless `breakable: true` is passed.
 */
export const BREAKABLE_KINDS = new Set(['lamp', 'tree', 'bench', 'bin', 'hydrant', 'bollard', 'furniture']);
const MAX_BREAK_H = 7;
// an explicit `breakable` wins (park trees are tall but still smash); otherwise kind and height decide
const isBreakable = (kind, h, breakable) => breakable ?? (BREAKABLE_KINDS.has(kind) && h <= MAX_BREAK_H);

function key(ix, iz) {
  return ix * 73856093 ^ iz * 19349663;
}

class Colliders {
  constructor() {
    this.grid = new Map();
    this.all = [];
    this._seen = new Set();
    this._list = [];
  }

  clear() {
    this.grid.clear();
    this.all.length = 0;
  }

  _insert(o) {
    const x0 = Math.floor((o.x - o.R) / CELL);
    const x1 = Math.floor((o.x + o.R) / CELL);
    const z0 = Math.floor((o.z - o.R) / CELL);
    const z1 = Math.floor((o.z + o.R) / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = key(ix, iz);
        let cell = this.grid.get(k);
        if (!cell) this.grid.set(k, (cell = []));
        cell.push(o);
      }
    }
    this.all.push(o);
    return o;
  }

  /** Take an obstacle out of play (smashed). `restore(o)` puts it back. */
  remove(o) {
    const i = this.all.indexOf(o);
    if (i < 0) return false;
    this.all.splice(i, 1);
    this._cells(o, (cell) => {
      const j = cell.indexOf(o);
      if (j >= 0) cell.splice(j, 1);
    });
    return true;
  }

  restore(o) {
    if (!this.all.includes(o)) this._insert(o);
  }

  _cells(o, fn) {
    const x0 = Math.floor((o.x - o.R) / CELL);
    const x1 = Math.floor((o.x + o.R) / CELL);
    const z0 = Math.floor((o.z - o.R) / CELL);
    const z1 = Math.floor((o.z + o.R) / CELL);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const cell = this.grid.get(key(ix, iz));
      if (cell) fn(cell);
    }
  }

  addBox(x, z, w, d, ry = 0, { h = 10, y0 = 0, kind = 'building', id = null, breakable, carsOnly = false } = {}) {
    const hw = w / 2;
    const hd = d / 2;
    return this._insert({ type: 'box', x, z, hw, hd, c: Math.cos(ry), s: Math.sin(ry), ry, R: Math.hypot(hw, hd), h, y0, kind, id, carsOnly, breakable: isBreakable(kind, h, breakable) });
  }

  addCircle(x, z, r, { h = 4, y0 = 0, kind = 'post', id = null, breakable, carsOnly = false } = {}) {
    return this._insert({ type: 'circle', x, z, r, R: r, h, y0, kind, id, carsOnly, breakable: isBreakable(kind, h, breakable) });
  }

  query(x, z, r) {
    const list = this._list;
    const seen = this._seen;
    list.length = 0;
    seen.clear();
    const x0 = Math.floor((x - r) / CELL);
    const x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL);
    const z1 = Math.floor((z + r) / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const cell = this.grid.get(key(ix, iz));
        if (!cell) continue;
        for (const o of cell) {
          if (seen.has(o)) continue;
          seen.add(o);
          const dx = o.x - x;
          const dz = o.z - z;
          const rr = o.R + r;
          if (dx * dx + dz * dz <= rr * rr) list.push(o);
        }
      }
    }
    return list;
  }

  /** Does the circle (x, z, r) overlap obstacle o? */
  overlaps(o, x, z, r) {
    if (o.type === 'circle') return Math.hypot(x - o.x, z - o.z) < o.r + r;
    const dx = x - o.x;
    const dz = z - o.z;
    const lx = dx * o.c - dz * o.s;
    const lz = dx * o.s + dz * o.c;
    const ex = Math.max(0, Math.abs(lx) - o.hw);
    const ez = Math.max(0, Math.abs(lz) - o.hd);
    return ex * ex + ez * ez < r * r;
  }

  /** The highest top (h) no higher than maxH among obstacles under the circle, or 0. */
  topAt(x, z, r, maxH) {
    let top = 0;
    for (const o of this.query(x, z, r)) if (!o.carsOnly && o.h <= maxH && o.h > top && this.overlaps(o, x, z, r)) top = o.h;
    return top;
  }

  /** The lowest underside at or above minY among obstacles over the circle, or Infinity. */
  ceilingAt(x, z, r, minY) {
    let low = Infinity;
    for (const o of this.query(x, z, r)) if (!o.carsOnly && o.y0 >= minY && o.y0 < low && this.overlaps(o, x, z, r)) low = o.y0;
    return low;
  }

  /** Is a person (circle, feet able to step up to `feet`, crown at `head`) overlapping anything? */
  blocked(x, z, r, feet, head) {
    for (const o of this.query(x, z, r)) if (!o.carsOnly && o.h > feet && o.y0 < head && this.overlaps(o, x, z, r)) return true;
    return false;
  }

  /**
   * Push a circle out of all overlapping obstacles (a few relaxation passes).
   * ignoreBelow: obstacles whose top is at or below this height are skipped (something standing
   * or jumping above them, or able to step up onto them).
   * head: a walking person's crown height; obstacles above it are skipped. Leave it out for cars.
   */
  resolve(x, z, r, out = { x: 0, z: 0, hit: false, nx: 0, nz: 0, obstacle: null }, ignoreBelow = -Infinity, head = null) {
    const top = head ?? CAR_H;
    out.hit = false;
    out.obstacle = null;
    let px = x;
    let pz = z;
    let sx = 0;
    let sz = 0;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const o of this.query(px, pz, r)) {
        if (o.h <= ignoreBelow || o.y0 >= top || (o.carsOnly && head !== null)) continue;
        let nx;
        let nz;
        let depth;
        if (o.type === 'circle') {
          const dx = px - o.x;
          const dz = pz - o.z;
          const d = Math.hypot(dx, dz);
          depth = o.r + r - d;
          if (depth <= 0) continue;
          nx = d > 1e-6 ? dx / d : 1;
          nz = d > 1e-6 ? dz / d : 0;
        } else {
          // to box-local space (ry rotates local → world: world = R(ry) · local)
          const dx = px - o.x;
          const dz = pz - o.z;
          const lx = dx * o.c - dz * o.s;
          const lz = dx * o.s + dz * o.c;
          const cx = Math.max(-o.hw, Math.min(o.hw, lx));
          const cz = Math.max(-o.hd, Math.min(o.hd, lz));
          let ex = lx - cx;
          let ez = lz - cz;
          let d = Math.hypot(ex, ez);
          if (d > 1e-6) {
            depth = r - d;
            if (depth <= 0) continue;
            ex /= d;
            ez /= d;
          } else {
            // stepped up underneath something at head height: let him walk out from under it
            if (head !== null && o.y0 > ignoreBelow + 0.7) continue;
            // centre inside the box: push out through the nearest face
            const fx = o.hw - Math.abs(lx);
            const fz = o.hd - Math.abs(lz);
            if (fx < fz) {
              ex = Math.sign(lx) || 1;
              ez = 0;
              depth = fx + r;
            } else {
              ex = 0;
              ez = Math.sign(lz) || 1;
              depth = fz + r;
            }
          }
          // back to world space
          nx = ex * o.c + ez * o.s;
          nz = -ex * o.s + ez * o.c;
        }
        px += nx * depth;
        pz += nz * depth;
        sx += nx;
        sz += nz;
        out.hit = true;
        out.obstacle = o;
        moved = true;
      }
      if (!moved) break;
    }
    const n = Math.hypot(sx, sz) || 1;
    out.x = px;
    out.z = pz;
    out.nx = sx / n;
    out.nz = sz / n;
    return out;
  }
}

/** The one shared instance: city.js, decor.js and world.js fill it; the player and vehicles read it. */
export const colliders = new Colliders();
