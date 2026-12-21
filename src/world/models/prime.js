// Prime Intellect — ML Research Resident, Sep 2026 → now (the current job).
// A Shanghai Tower-type tower: a rounded plan that twists about 110° and tapers as it climbs, with
// a ring of pale fins every twelve floors and a sloping glass cap. A low glass podium in front
// carries the PRIME Intellect wordmark over the entrance; the mark is high on the shaft.
import { plaza, skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { type: 'shanghai', x: 0, z: -1.5, w: 12, d: 11, h: 96, glass: '#c8d8de', podiumW: 16.5, podiumD: 4.6, podiumZ: 3.4, logo: 'primeMark', logoBase: 'prime' };
export const meta = { footprint: [16, 12], height: 14, title: 'Prime Intellect', sign: towerSign(TOWER) };

export function build(b) {
  plaza(b, 16, 12);
  skyscraper(b, TOWER);
}
