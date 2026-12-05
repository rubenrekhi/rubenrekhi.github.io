// Company logo signage on the landmark facades. Logos are simple wordmarks drawn to canvas
// textures (no external assets). Each sign is placed from the landmark's own object-space
// bounding box (front face = local +z, near the top), so it follows any change to a model's size.
import { Group, Mesh, PlaneGeometry, BoxGeometry, MeshStandardMaterial, CanvasTexture, SRGBColorSpace, Matrix4, Vector3 } from 'three';

const W = 1024;
const H = 256;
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
    fill(c, '#f4ecdf');
    text(c, 'Sevino', '#7a1f3d', 'italic 700 170px Georgia, "Times New Roman", serif', W / 2, H / 2 + 8);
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
  c.fillRect(0, 0, W, H);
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

function makeTexture(id) {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  DESIGNS[id](cv.getContext('2d'));
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Add a sign to each listed landmark.
 * @param parent Group to add to.
 * @param prims PrimSystem, `local` Map<id, Box3> of object-space bounds.
 */
export function buildSigns(parent, prims, local, ids = Object.keys(DESIGNS)) {
  const signs = [];
  const v = new Vector3();
  for (const id of ids) {
    const o = prims.objects.get(id);
    const lb = local.get(id);
    if (!o || !lb || !DESIGNS[id]) continue;
    const bw = lb.max.x - lb.min.x;
    const bh = lb.max.y - lb.min.y;
    const width = Math.min(bw * 0.86, bh * 1.3, 11);
    const height = width * (H / W);
    const tex = makeTexture(id);
    const mat = new MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.6, metalness: 0 });
    const g = new Group();
    const face = new Mesh(new PlaneGeometry(width, height), mat);
    const frameMat = new MeshStandardMaterial({ color: 0x15151a, roughness: 0.7 });
    const frame = new Mesh(new BoxGeometry(width + 0.3, height + 0.3, 0.14), frameMat);
    frame.position.z = -0.04;
    face.position.z = 0.05;
    const back = new Mesh(new PlaneGeometry(width, height), mat);
    back.rotation.y = Math.PI; // readable from behind too
    back.position.z = -0.13;
    g.add(frame, face, back);
    // front face of the bounding box, centred, tucked just under the roofline
    const cx = (lb.min.x + lb.max.x) / 2;
    const cy = lb.max.y - height / 2 - Math.max(0.5, bh * 0.06);
    const fz = lb.max.z + 0.12;
    g.position.set(cx, cy, fz);
    g.updateMatrix();
    const local4 = g.matrix.clone();
    g.matrixAutoUpdate = false;
    const root = new Group();
    root.matrixAutoUpdate = false;
    root.add(g);
    parent.add(root);
    face.castShadow = frame.castShadow = true;
    signs.push({ o, mat, root, g, local4, base: new Matrix4().copy(o.world), cy, v });
  }
  return {
    /** night: 0..1 (U.uNight). Signs follow their building's growth (presence). */
    update(night) {
      for (const s of signs) {
        const p = s.o.presence;
        s.root.visible = p > 0.55;
        if (!s.root.visible) continue;
        s.root.matrix.copy(s.o.world);
        s.g.matrix.copy(s.local4);
        s.root.matrixWorldNeedsUpdate = true;
        s.g.matrixWorldNeedsUpdate = true;
        s.mat.emissiveIntensity = 0.1 + 0.9 * night;
      }
    },
  };
}
