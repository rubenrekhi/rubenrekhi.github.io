// Prime Intellect — ML Research Resident, Sep 2026 → now (the current job).
// A precise, monochrome frontier lab: a long crisp white bar raised on slim pilotis with one
// strong dark glass band full of lit windows, and a double-height glass compute hall whose
// racks of GPU servers twinkle with tiny cyan/green LEDs. On the roofs: chillers with spinning
// fans, a slowly sweeping satellite dish, an observatory dome and an antenna with a beacon.
import { P } from './palette.js';
import { skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { x: 0, z: -2.5, w: 15.5, d: 7, h: 96, tiers: 3, twin: true, gap: 3.4, crown: 'spire', skin: '#211f2c', glass: '#e2ddf7', clad: '#121118', logo: 'primeMark' };
export const meta = { footprint: [16, 12], height: 14, title: 'Prime Intellect' , sign: towerSign(TOWER) };

const BLK = P.primeBlack;
const WH = '#f6f4ef'; // crisp lab white
const LED_C = '#5ff2ff';
const LED_G = '#7dffa8';

export function build(b) {
  skyscraper(b, TOWER);
  const G = 0.26; // plaza level

  // ---- plinth + plaza --------------------------------------------------------------------------
  b.box([0, 0, 0], [16, 0.2, 12], P.concrete);
  b.box([0, 0.2, 0], [15.7, 0.06, 11.7], P.stone, { mat: 'road' });
  b.box([-2.8, G, 2.925], [2.4, 0.04, 5.85], P.paper, { mat: 'road' }); // entrance walk (door to plaza edge)

  // ---- the long white bar --------------------------------------------------------------------
  const BX0 = -7.6, BX1 = 2.4; // bar x extent
  const BXC = (BX0 + BX1) / 2, BW = BX1 - BX0;
  const BZ0 = -5.6, BZ1 = 0.8; // upper volume z extent (cantilevers over the lobby)
  const BZC = (BZ0 + BZ1) / 2, BD = BZ1 - BZ0;
  const L1 = 3.26; // underside of the upper volume
  const TOP = 9.0;

  // glazed ground-floor lobby, recessed under the cantilever
  b.box([BXC + 0.2, G, BZC - 0.4], [BW - 0.4, L1 - G, BD - 1.2], '#e9e6df');
  const LF = BZ1 - 1.0; // lobby glass line
  b.windows({ at: [BXC + 0.2, G + 0.1, LF], face: '+z', cols: 7, rows: 1, w: 1.2, h: 2.6, gapX: 0.12, color: P.warmLight });
  b.box([-2.8, G, LF + 0.06], [1.4, 2.62, 0.16], BLK); // door frame
  b.box([-2.8, G, LF + 0.12], [1.1, 2.4, 0.12], P.coolLight, { mat: 'win' });
  // pilotis
  for (const x of [-7.2, -4.6, -1.0, 1.9]) b.box([x, G, BZ1 - 0.35], [0.32, L1 - G, 0.32], WH);
  // back of the lobby: a glazed staff entrance side + two pilotis to match the front
  b.windows({ at: [-2.65, G + 0.3, BZC - 3.0], face: '-z', cols: 5, rows: 1, w: 1.2, h: 2.2, gapX: 0.6, color: P.warmLight });
  for (const x of [-7.2, 1.9]) b.box([x, G, BZ0 + 0.17], [0.32, L1 - G, 0.3], WH);

  // upper volume
  b.box([BXC, L1, BZC], [BW, TOP - L1, BD], WH);
  b.box([BXC, TOP - 0.1, BZC], [BW + 0.06, 0.1, BD + 0.06], '#9eeaff', { mat: 'lit' }); // glowing reveal line
  b.box([BXC, TOP, BZC], [BW + 0.16, 0.22, BD + 0.16], WH); // crisp white cap
  // the dark glass band (wraps around) + ribbon of lit windows
  const BAND0 = 4.3, BANDH = 3.0;
  b.box([BXC, BAND0, BZC], [BW + 0.1, BANDH, BD + 0.1], BLK);
  // one storey-high row of panes (a 3 m band = one lab floor), same 8-column rhythm front and back
  const BW_ = { cols: 8, rows: 1, w: 1.0, h: 2.0, gapX: 0.18, color: P.warmLight };
  b.windows({ ...BW_, at: [BXC, BAND0 + 0.5, BZ1 + 0.05], face: '+z' });
  b.windows({ ...BW_, at: [BXC, BAND0 + 0.5, BZ0 - 0.05], face: '-z' });
  b.windows({ ...BW_, at: [BX0 - 0.05, BAND0 + 0.5, BZC], face: '-x', cols: 4, w: 1.1, gapX: 0.2 });

  // ---- the glass compute hall ------------------------------------------------------------------
  const HX0 = BX1, HX1 = 7.6, HXC = (HX0 + HX1) / 2, HW = HX1 - HX0;
  const HZ0 = -5.6, HZ1 = 1.2, HZC = (HZ0 + HZ1) / 2, HD = HZ1 - HZ0;
  const MEZ = L1; // mezzanine level lines up with the bar's soffit
  const HTOP = 6.6;
  const IN = HX1 - 0.4; // inner face of the side wall
  b.box([HXC, G, HZC], [HW, 0.1, HD], P.stone); // light floor
  b.box([HXC, G, HZ0 + 0.2], [HW, HTOP - G, 0.4], WH); // back wall
  b.box([HX1 - 0.2, G, HZC], [0.4, HTOP - G, HD], WH); // solid side wall
  b.box([(HX0 + IN) / 2, MEZ - 0.25, HZC + 0.3], [IN - HX0, 0.25, HD - 0.6], WH); // mezzanine slab
  b.box([HXC, HTOP - 0.5, HZC], [HW + 0.16, 0.6, HD + 0.16], WH); // roof slab
  // three vertical slits in the side wall
  for (const z of [HZC - 2.2, HZC - 0.4, HZC + 1.4]) {
    b.box([HX1 + 0.04, 1.0, z], [0.08, 4.4, 0.5], BLK);
    b.box([HX1 + 0.06, 1.2, z], [0.06, 4.0, 0.3], P.coolLight, { mat: 'win' });
  }
  b.box([HXC, G, HZ0 - 0.04], [2.6, 2.9, 0.08], P.concrete); // loading door at the back (for GPU deliveries)
  for (const y of [1.2, 2.2]) b.box([HXC, G + y, HZ0 - 0.1], [2.6, 0.06, 0.06], P.warmGray);
  // curtain wall: mullions, head transom, sill and a crisp mezzanine slab nosing
  for (let i = 1; i < 4; i++) b.box([HX0 + i * ((IN - HX0) / 4), G, HZ1 - 0.05], [0.07, HTOP - 0.5 - G, 0.07], BLK);
  b.box([(HX0 + IN) / 2, HTOP - 0.64, HZ1 - 0.05], [IN - HX0, 0.14, 0.1], BLK); // head transom
  b.box([(HX0 + IN) / 2, G, HZ1], [IN - HX0, 0.12, 0.1], BLK); // sill
  b.box([(HX0 + IN) / 2, MEZ - 0.25, HZ1 + 0.02], [IN - HX0, 0.25, 0.12], WH);

  // racks of GPUs: two tiers of cabinets, dotted with blinking LEDs
  const tiers = [G + 0.1, MEZ];
  const LX = [-0.24, 0.0, 0.24, -0.12, 0.12];
  tiers.forEach((y0, t) => {
    for (let i = 0; i < 5; i++) {
      const x = HX0 + 0.5 + i * 0.92;
      const z = HZ1 - 1.35;
      b.box([x, y0, z], [0.82, 2.2, 1.0], BLK);
      for (let k = 0; k < 4; k++) {
        const col = (i + k + t) % 3 === 0 ? LED_G : LED_C;
        b.box([x + LX[(k * 3 + i + t) % 5], y0 + 0.35 + k * 0.48, z + 0.52], [0.15, 0.09, 0.06], col, { mat: 'blink' });
      }
    }
    // cool ceiling light + glowing cold-aisle floor strip
    b.box([(HX0 + IN) / 2, (t === 0 ? MEZ - 0.25 : HTOP - 0.5) - 0.05, HZ1 - 0.45], [IN - HX0 - 0.4, 0.05, 0.3], P.coolLight, { mat: 'lit' });
    b.box([(HX0 + IN) / 2, y0 + (t === 0 ? 0.0 : 0.0), HZ1 - 0.5], [IN - HX0 - 0.4, 0.04, 0.25], '#8fe9ff', { mat: 'lit' });
  });

  // chillers on the hall roof with spinning fans
  const R = HTOP + 0.1;
  for (const x of [HXC - 1.15, HXC + 1.15]) {
    b.box([x, R, HZC - 0.2], [1.9, 0.75, 4.6], P.stone);
    b.box([x + 0.5, R + 0.3, HZC + 2.13], [0.14, 0.1, 0.06], LED_G, { mat: 'blink' }); // status LED
    for (const z of [HZC - 1.3, HZC + 0.9]) {
      b.cyl([x, R + 0.75, z], [1.5, 0.22, 1.5], BLK, { seg: 20 });
      b.rig({ pivot: [x, R + 0.98, z], spin: 'y', speed: 3.5 + ((x + z * 3) % 2) }, (r) => {
        r.cyl([0, 0, 0], [0.3, 0.12, 0.3], P.steel, { seg: 10 });
        r.box([0, 0.03, 0], [1.3, 0.04, 0.22], P.steel, { rot: [0.25, 0, 0] });
        r.box([0, 0.03, 0], [0.22, 0.04, 1.3], P.steel, { rot: [0, 0, 0.25] });
      });
    }
  }

  // ---- bar roof: observatory dome, satellite dish, antenna --------------------------------------
  const RT = TOP + 0.22;
  // observatory
  const OX = -5.4, OZ = -2.6;
  b.cyl([OX, RT, OZ], [3.0, 1.0, 3.0], WH, { seg: 24 });
  b.cyl([OX, RT + 0.92, OZ], [3.16, 0.1, 3.16], BLK, { seg: 24 });
  b.dome([OX, RT + 1.0, OZ], [2.9, 1.45, 2.9], '#e9e7e2', { mat: 'shiny' });
  b.arch([OX, RT + 0.98, OZ], [2.98, 1.5, 0.5], BLK, { rot: [0, Math.PI / 2 - 0.5, 0] }); // slit
  b.cyl([OX + 0.35, RT + 1.95, OZ + 0.55], [0.36, 1.6, 0.36], P.steel, { rot: [0.9, 0.5, 0], center: true, seg: 12 }); // telescope

  // satellite dish (slow sweep)
  const DX = -1.8, DZ = -3.6;
  b.box([DX, RT, DZ], [1.1, 0.3, 1.1], P.stone);
  b.cyl([DX, RT + 0.3, DZ], [0.26, 1.0, 0.26], P.steel, { seg: 10 });
  b.rig({ pivot: [DX, RT + 1.3, DZ], spin: 'y', speed: 0.25 }, (r) => {
    const a = 0.85; // tilt of the dish
    const n = [0, Math.cos(a), Math.sin(a)];
    const c = [0, 0.75, 0.15];
    r.box([0, 0, 0], [0.5, 0.25, 0.5], P.steel);
    r.box([0, 0.15, 0.05], [0.12, 0.75, 0.12], P.steel, { rot: [a * 0.5, 0, 0] });
    r.cyl(c, [2.2, 0.08, 2.2], WH, { rot: [a, 0, 0], center: true, seg: 24 });
    r.dome([c[0] - n[0] * 0.24, c[1] - n[1] * 0.24, c[2] - n[2] * 0.24], [2.1, 0.45, 2.1], '#e6e3dc', { rot: [a + Math.PI, 0, 0], center: true });
    r.cyl([c[0] + n[0] * 0.5, c[1] + n[1] * 0.5, c[2] + n[2] * 0.5], [0.06, 1.0, 0.06], P.steel, { rot: [a, 0, 0], center: true, seg: 6 });
    r.sphere([c[0] + n[0] * 1.0, c[1] + n[1] * 1.0, c[2] + n[2] * 1.0], [0.2, 0.2, 0.2], BLK, { center: true });
  });

  // antenna mast with a beacon
  b.cyl([0.9, RT, -4.6], [0.14, 3.2, 0.14], P.steel, { seg: 6 });
  b.box([0.9, RT + 2.2, -4.6], [0.6, 0.06, 0.06], P.steel);
  b.sphere([0.9, RT + 3.2, -4.6], [0.24, 0.24, 0.24], P.red, { mat: 'blink' });
  // roof hatch + a row of small vents
  b.box([-2.6, RT, -1.0], [1.2, 0.5, 0.9], P.stone);
  for (const x of [0.0, 1.2]) b.box([x, RT, 0.0], [0.5, 0.4, 0.5], P.concrete);

  // ---- plaza: a monolith marker, slim trees, bollards, benches -----------------------------------
  b.box([-6.6, G, 4.4], [0.7, 2.6, 0.4], BLK); // monolith
  b.box([-6.6, G + 1.7, 4.62], [0.36, 0.36, 0.05], LED_C, { mat: 'lit' });
  for (const [x, z] of [[-5.0, 3.6], [0.2, 3.9]]) {
    b.box([x, G, z], [1.3, 0.5, 1.3], WH);
    b.cyl([x, G + 0.5, z], [0.16, 1.4, 0.16], P.trunk, { seg: 6 });
    b.sphere([x, G + 1.5, z], [1.5, 1.9, 1.5], P.leafDark, { mat: 'leaf' });
  }
  for (const x of [-4.3, -1.3]) {
    b.cyl([x, G, 5.4], [0.2, 0.7, 0.2], BLK, { seg: 8 });
    b.cyl([x, G + 0.7, 5.4], [0.22, 0.1, 0.22], P.warmLight, { mat: 'lit', seg: 8 });
  }
  b.box([5.0, G, 3.4], [2.6, 0.42, 0.7], WH); // bench
  b.box([4.9, G, 5.2], [5.0, 0.45, 0.8], WH); // long planter with a clipped hedge
  b.box([4.9, G + 0.45, 5.2], [4.8, 0.6, 0.6], P.leafDark, { mat: 'leaf' });
}
