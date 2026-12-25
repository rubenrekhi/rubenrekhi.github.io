// Company logo signage on the landmark facades. Logos are simple wordmarks drawn to canvas
// textures (no external assets). Each sign is placed from the landmark's own object-space
// bounding box (front face = local +z, near the top), so it follows any change to a model's size.
import { Group, Mesh, BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, CanvasTexture, SRGBColorSpace, Matrix4 } from 'three';
import { LOGOS } from './logos.js';

const W = 1024; // design space (logos are drawn 1024x256) ...
const H = 256;
const CW = 768; // ... into one atlas cell of 768x288 each (one shared texture and material)
const CH = 288;
const COLS = 2;
const ROWS = 4;
const ASPECT = CW / CH;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

const DESIGNS = {
  stripe(c) {
    fill(c, '#635bff');
    text(c, 'stripe', '#fff', 'italic 800 170px ' + FONT, W / 2, H / 2 + 6);
  },
  robinhood(c) {
    fill(c, '#0b1a12');
    // feather
    c.fillStyle = '#00c805';
    c.beginPath();
    c.moveTo(150, 205);
    c.quadraticCurveTo(110, 90, 230, 45);
    c.quadraticCurveTo(250, 130, 150, 205);
    c.fill();
    c.strokeStyle = '#0b1a12';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(150, 205);
    c.quadraticCurveTo(170, 130, 215, 75);
    c.stroke();
    text(c, 'Robinhood', '#00c805', '700 125px ' + FONT, 640, H / 2 + 6);
  },
  shopify(c) {
    fill(c, '#95bf47');
    // shopping bag
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(105, 80);
    c.lineTo(235, 80);
    c.lineTo(250, 215);
    c.lineTo(90, 215);
    c.closePath();
    c.fill();
    c.strokeStyle = '#fff';
    c.lineWidth = 14;
    c.beginPath();
    c.arc(170, 82, 36, Math.PI, 0);
    c.stroke();
    text(c, 'shopify', '#fff', '800 150px ' + FONT, 640, H / 2 + 8);
  },
  prime(c) {
    fill(c, '#0a0a12');
    c.fillStyle = '#7c5cff';
    c.beginPath();
    c.moveTo(130, 40);
    c.lineTo(210, 128);
    c.lineTo(130, 216);
    c.lineTo(50, 128);
    c.closePath();
    c.fill();
    c.fillStyle = '#0a0a12';
    c.beginPath();
    c.moveTo(130, 90);
    c.lineTo(165, 128);
    c.lineTo(130, 166);
    c.lineTo(95, 128);
    c.closePath();
    c.fill();
    text(c, 'PRIME', '#fff', '800 92px ' + FONT, 640, 90, 'center', 6);
    text(c, 'INTELLECT', '#b7a6ff', '800 92px ' + FONT, 640, 190, 'center', 6);
  },
  jenna(c) {
    fill(c, '#1b1033');
    const g = c.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#ff7ad9');
    g.addColorStop(1, '#8b5cf6');
    c.fillStyle = g;
    c.beginPath(); // 4-point sparkle
    c.moveTo(150, 30);
    c.quadraticCurveTo(160, 118, 250, 128);
    c.quadraticCurveTo(160, 138, 150, 226);
    c.quadraticCurveTo(140, 138, 50, 128);
    c.quadraticCurveTo(140, 118, 150, 30);
    c.fill();
    c.font = '800 150px ' + FONT;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('Jenna AI', 650, H / 2 + 8);
  },
  sevino(c) {
    fill(c, '#5c1230');
    c.fillStyle = '#f4d58d';
    c.fillRect(0, 0, W, 14);
    c.fillRect(0, H - 14, W, 14);
    text(c, 'Sevino', '#fff4e0', 'italic 900 190px Georgia, "Times New Roman", serif', W / 2, H / 2 + 8);
  },
  waterloo(c) {
    fill(c, '#111');
    c.fillStyle = '#ffd54f';
    c.fillRect(0, 0, W, 16);
    c.fillRect(0, H - 16, W, 16);
    text(c, 'UNIVERSITY OF', '#ffd54f', '700 70px Georgia, serif', W / 2, 78, 'center', 8);
    text(c, 'WATERLOO', '#fff', '800 110px Georgia, serif', W / 2, 168, 'center', 10);
  },
};

function fill(c, col) {
  c.fillStyle = col;
  c.fillRect(-W, -H, W * 3, H * 3); // overfill: the cell clip trims it
}
function text(c, s, col, font, x, y, align = 'center', spacing = 0) {
  c.font = font;
  c.fillStyle = col;
  c.textAlign = align;
  c.textBaseline = 'middle';
  if ('letterSpacing' in c) c.letterSpacing = spacing + 'px';
  c.fillText(s, x, y);
  if ('letterSpacing' in c) c.letterSpacing = '0px';
}

const ORDER = Object.keys(DESIGNS);
let atlas = null;
/** One canvas texture holding every logo; cell (col,row) per design id. */
function getAtlas() {
  if (atlas) return atlas;
  const cv = document.createElement('canvas');
  cv.width = CW * COLS;
  cv.height = CH * ROWS;
  const c = cv.getContext('2d');
  ORDER.forEach((id, i) => {
    const ox = (i % COLS) * CW;
    const oy = Math.floor(i / COLS) * CH;
    c.save();
    c.beginPath();
    c.rect(ox, oy, CW, CH);
    c.clip();
    c.translate(ox, oy + (CH - H * 0.75) / 2);
    c.scale(0.75, 0.75);
    DESIGNS[id](c);
    c.restore();
  });
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  atlas = { tex: t, cell: (id) => ORDER.indexOf(id) };
  return atlas;
}

/** UV rect (u0,v0,u1,v1) of a logo's cell, inset by a texel so mips do not bleed. */
function cellUV(i) {
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  const e = 1.5;
  return [(col * CW + e) / (CW * COLS), 1 - ((row + 1) * CH - e) / (CH * ROWS), ((col + 1) * CW - e) / (CW * COLS), 1 - (row * CH + e) / (CH * ROWS)];
}

/** One merged quad per face: {x,y,z} centre, ry yaw (0 faces +z), w width. */
function quads(faces, uv) {
  const pos = [];
  const uvs = [];
  const idx = [];
  const nor = [];
  faces.forEach((f, n) => {
    const hw = f.w / 2;
    const hh = (f.h ?? f.w / ASPECT) / 2;
    const cs = Math.cos(f.ry);
    const sn = Math.sin(f.ry);
    // local corners (x right, y up) rotated about y, then translated
    for (const [lx, ly] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
      pos.push(f.x + lx * cs, f.y + ly, f.z - lx * sn);
      nor.push(sn, 0, cs);
    }
    uvs.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    const b = n * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}


/**
 * A material for one official logo (an SVG from logos.js) with a transparent background: the
 * artwork is drawn to a canvas once it loads, and alphaTest cuts the logo out so it reads as letters
 * mounted on the cladding rather than a panel.
 */
const logoMats = new Map();
function logoMaterial(id) {
  if (logoMats.has(id)) return logoMats.get(id);
  const L = LOGOS[id];
  const c = document.createElement('canvas');
  const big = 1024;
  c.width = L.aspect >= 1 ? big : Math.round(big * L.aspect);
  c.height = L.aspect >= 1 ? Math.round(big / L.aspect) : big;
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  // dark artwork glows white at night (halo-lit letters), so it gets its own white emissive map
  const ec = L.dark ? document.createElement('canvas') : null;
  const etex = ec ? new CanvasTexture(ec) : tex;
  if (ec) {
    ec.width = c.width;
    ec.height = c.height;
    etex.colorSpace = SRGBColorSpace;
  }
  const mat = new MeshStandardMaterial({ map: tex, emissiveMap: etex, emissive: 0xffffff, emissiveIntensity: L.dark ? 0 : 0.45, roughness: 0.5, metalness: 0, alphaTest: 0.45 });
  mat.userData.dark = !!L.dark;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    tex.needsUpdate = true;
    if (ec) {
      const e = ec.getContext('2d');
      e.drawImage(img, 0, 0, ec.width, ec.height);
      e.globalCompositeOperation = 'source-in';
      e.fillStyle = '#ffffff';
      e.fillRect(0, 0, ec.width, ec.height);
      etex.needsUpdate = true;
    }
  };
  img.src = L.url;
  logoMats.set(id, mat);
  return mat;
}

/**
 * Add signage to each listed landmark. One shared atlas texture + material; one mesh per landmark
 * (all faces merged), so the whole set costs a draw call per landmark.
 *  - skyscrapers (custom[id] = towerSign()): the official logo, flush on the cladding band at the top
 *  - other landmarks: a large panel on the front (local +z) and the back
 * @param parent Group to add to.
 * @param prims PrimSystem, `local` Map<id, Box3> of object-space bounds.
 */
export function buildSigns(parent, prims, local, ids = Object.keys(DESIGNS), custom = {}) {
  const signs = [];
  const { tex, cell } = getAtlas();
  const mat = new MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.55, metalness: 0 });
  for (const id of ids) {
    const o = prims.objects.get(id);
    const lb = local.get(id);
    if (!o || !lb || !DESIGNS[id]) continue;
    const cs = custom[id];
    let faces;
    if (cs && cs.faces) faces = cs.faces;
    else {
      const bw = lb.max.x - lb.min.x;
      const bh = lb.max.y - lb.min.y;
      const width = Math.min(bw * 0.98, bh * 1.5, 17);
      const cx = (lb.min.x + lb.max.x) / 2;
      const cy = lb.max.y - width / ASPECT / 2 - 0.3;
      faces = [
        { x: cx, y: cy, z: lb.max.z + 0.25, ry: 0, w: width },
        { x: cx, y: cy, z: lb.min.z - 0.25, ry: Math.PI, w: width },
      ];
    }
    // faces with an official logo get its artwork (one mesh per logo); the rest use the atlas
    const groups = new Map();
    for (const f of faces) {
      const logo = f.logo && LOGOS[f.logo] ? f.logo : null;
      if (!groups.has(logo)) groups.set(logo, []);
      groups.get(logo).push(f);
    }
    const root = new Group();
    root.matrixAutoUpdate = false;
    for (const [logo, fs] of groups) {
      const mesh = logo ? new Mesh(quads(fs, [0, 0, 1, 1]), logoMaterial(logo)) : new Mesh(quads(fs, cellUV(cell(id))), mat);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      root.add(mesh);
    }
    parent.add(root);
    signs.push({ o, root });
  }
  return {
    /** night: 0..1 (U.uNight). */
    update(night) {
      for (const s of signs) {
        s.root.matrix.copy(s.o.world);
        s.root.matrixWorldNeedsUpdate = true;
      }
      mat.emissiveIntensity = 0.45 + 0.55 * night;
      for (const m of logoMats.values()) m.emissiveIntensity = m.userData.dark ? 1.2 * night : 0.45 + 0.55 * night;
    },
  };
}
