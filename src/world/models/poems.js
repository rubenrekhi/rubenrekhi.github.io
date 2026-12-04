// AI Poem Generation (2023) — his first AI project: a small model that writes Shakespeare-style
// verse. A miniature Elizabethan round theatre (the Globe): a 12-sided ring of white plaster
// galleries with dark timber framing under a thatched ring roof, an open yard in the middle with
// a little wooden stage under a red canopy, two stair turrets, and the playhouse hut flying its
// flag on top.
import { P } from './palette.js';

export const meta = { footprint: [8, 8], height: 7, title: 'AI Poem Generation' };

export function build(b) {
  const PI = Math.PI;
  const N = 12;
  const T = Math.tan(PI / N);
  const plaster = P.paper;
  const timber = '#5e4533';
  const thatch = '#d2ad66';
  const AO = 3.25; // outer face apothem
  const AI = 2.45; // courtyard face apothem
  const G0 = 0.22; // ground level on the plinth
  const H = 2.65; // wall height
  const TOP = G0 + H;

  // ---- plinth, yard and path ----------------------------------------------------------------
  b.box([0, 0, 0], [7.9, G0, 7.9], P.stone);
  b.cyl([0, G0, 0], [2 * AI + 0.2, 0.04, 2 * AI + 0.2], '#c9b48a', { seg: N, mat: 'road', rot: [0, PI / N, 0] });
  b.box([0, G0, 3.55], [1.3, 0.04, 0.8], P.cream, { mat: 'road' });

  // ---- the ring of galleries ----------------------------------------------------------------
  for (let k = 0; k < N; k++) {
    const phi = (k * 2 * PI) / N;
    b.group({ at: [0, 0, 0], ry: phi }, (g) => {
      const wo = 2 * AO * T; // outer face width
      g.box([0, G0, AO - 0.15], [wo + 0.01, H, 0.3], plaster);
      g.box([0, G0 + 1.22, AO + 0.02], [wo - 0.1, 0.14, 0.08], timber); // floor beam
      if (k !== 0) {
        // a diagonal brace in the lower tier and a small leaded window in the upper tier
        g.box([0, G0 + 0.62, AO + 0.03], [1.3, 0.11, 0.06], timber, { rot: [0, 0, k % 2 ? 0.66 : -0.66], center: true });
        g.box([0, G0 + 1.62, AO], [0.52, 0.55, 0.1], P.warmLight, { mat: 'win' });
      }
      // courtyard face: two tiers of open galleries (dark by day, lamp-lit at night)
      const wi = 2 * AI * T;
      g.box([0, G0, AI + 0.15], [wi + 0.01, H, 0.3], plaster);
      if (k !== 6) g.box([0, G0 + 0.3, AI - 0.04], [wi - 0.28, 0.82, 0.1], P.warmLight, { mat: 'win' });
      g.box([0, G0 + 1.48, AI - 0.04], [wi - 0.28, 0.82, 0.1], P.warmLight, { mat: 'win' });
    });
    // corner posts on the outer face and on the courtyard face (open timber galleries)
    const pc = phi + PI / N;
    const r = AO / Math.cos(PI / N);
    b.box([Math.sin(pc) * r, G0, Math.cos(pc) * r], [0.2, H, 0.2], timber, { rot: [0, pc, 0] });
    const ri = AI / Math.cos(PI / N);
    b.box([Math.sin(pc) * ri, G0, Math.cos(pc) * ri], [0.16, H, 0.16], timber, { rot: [0, pc, 0] });
  }

  // ---- thatched ring roof: 24 gabled segments, ridge in the middle of the ring --------------
  const RI = 2.28; // inner eave apothem
  const RE = 3.72; // outer eave apothem
  const R2 = 24;
  for (let k = 0; k < R2; k++) {
    const phi = ((k + 0.5) * 2 * PI) / R2;
    b.group({ at: [0, 0, 0], ry: phi }, (g) => {
      g.roof([0, TOP, (RI + RE) / 2], [2 * RE * Math.tan(PI / R2) + 0.02, 0.82, RE - RI], thatch);
    });
  }

  // ---- stair turrets on either side ----------------------------------------------------------
  for (const s of [-1, 1]) {
    const a = s * (PI / 2);
    const r = AO + 0.05;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    // the drum rises well clear of the ring roof so a band of plaster shows under its thatch cap
    b.cyl([x, G0, z], [1.0, H + 1.3, 1.0], plaster, { seg: 6 });
    b.cone([x, TOP + 1.25, z], [1.2, 1.1, 1.2], thatch, { seg: 6 });
  }

  // ---- entrance on the front ----------------------------------------------------------------
  b.box([0, G0, AO], [1.0, 2.0, 0.12], timber); // 2 m door (taller than a person)
  b.roof([0, G0 + 2.15, AO + 0.22], [1.6, 0.5, 0.62], thatch); // porch hood, tucked under the eave

  // lanterns flanking the door and two clipped bushes at the front corners
  for (const s of [-1, 1]) {
    b.box([s * 0.95, G0, AO + 0.55], [0.1, 1.3, 0.1], timber);
    b.box([s * 0.95, G0 + 1.3, AO + 0.55], [0.24, 0.3, 0.24], P.warmLight, { mat: 'lit' });
    b.sphere([s * 3.25, G0, 3.25], [0.9, 0.8, 0.9], P.leafDark, { mat: 'leaf' });
  }

  // ---- the stage in the yard ----------------------------------------------------------------
  const SZ = -AI + 0.72; // stage centre z
  b.box([0, G0, SZ], [2.4, 0.62, 1.44], P.wood);
  const ST = G0 + 0.62;
  for (const x of [-0.92, 0.92]) b.cyl([x, ST, SZ + 0.48], [0.18, 1.3, 0.18], P.cream, { seg: 8 });
  b.box([0, ST + 1.3, SZ - 0.02], [2.2, 0.14, 1.36], P.woodDark); // the "heavens"
  b.roof([0, ST + 1.44, SZ - 0.02], [2.3, 0.5, 1.42], P.roofRed);
  // tiring-house wall behind the stage: two doors and a curtain
  b.box([-0.66, ST, -AI + 0.04], [0.42, 1.05, 0.1], timber);
  b.box([0.66, ST, -AI + 0.04], [0.42, 1.05, 0.1], timber);
  b.box([0, ST, -AI + 0.04], [0.55, 1.2, 0.1], P.red);

  // ---- the hut on the roof with its flag -----------------------------------------------------
  const HZ = -2.75;
  b.box([0, TOP - 0.1, HZ], [1.6, 1.3, 1.1], plaster);
  b.box([0, TOP + 0.45, HZ + 0.56], [0.42, 0.5, 0.06], P.warmLight, { mat: 'win' });
  b.box([0, TOP + 0.56, HZ - 0.56], [0.5, 0.44, 0.06], P.warmLight, { mat: 'win' }); // rear window, above the thatch
  b.roof([0, TOP + 1.2, HZ], [1.8, 0.65, 1.3], thatch);
  b.cyl([0.5, TOP + 1.5, HZ], [0.07, 1.75, 0.07], timber, { seg: 6 });
  b.box([1.0, TOP + 2.67, HZ], [0.9, 0.52, 0.05], P.white);
  b.box([1.0, TOP + 2.88, HZ], [0.92, 0.1, 0.11], P.red);
  b.box([1.0, TOP + 2.67, HZ], [0.12, 0.54, 0.11], P.red);
}
