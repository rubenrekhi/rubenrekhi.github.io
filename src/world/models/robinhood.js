// Robinhood — incoming internship, 2027 (the future).
// A One World Trade Center-type tower (New York): a glass cube base with fine vertical fins, then
// a shaft whose corners chamfer away as it rises until its top is a square turned 45°, a lit ring
// and a spire. The Robinhood wordmark is on the base; the feather sits high on the chamfer faces.
import { plaza, skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { type: 'onewtc', x: 0, z: 0, w: 12, d: 12, h: 102, logo: 'robinhood', logoSide: 'robinhoodMark' };
export const meta = { footprint: [12, 12], height: 16, title: 'Robinhood (2027)', sign: towerSign(TOWER) };

export function build(b) {
  plaza(b, 12, 12);
  skyscraper(b, TOWER);
}
