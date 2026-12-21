// Robinhood — incoming internship, 2027 (the future).
// A One World Trade Center-type tower (New York): a glass cube base with fine vertical fins, then
// a shaft whose corners chamfer away as it rises until its top is a square turned 45°, a lit ring
// and a spire. The Robinhood wordmark is on the base; the feather sits high on the chamfer faces.
import { plaza, skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { type: 'onewtc', x: 0, z: -0.5, w: 11.5, h: 96, glass: '#b9cbd8', logo: 'robinhood', logoSide: 'robinhoodMark' };
export const meta = { footprint: [12, 12], height: 16, title: 'Robinhood (2027)', sign: towerSign(TOWER) };

export function build(b) {
  plaza(b, 12, 12);
  skyscraper(b, TOWER);
}
