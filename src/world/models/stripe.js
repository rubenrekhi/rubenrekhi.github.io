// Stripe — incoming internship, 2027 (the future).
// A Salesforce Tower-type office tower (San Francisco): a rounded-corner square shaft in pale glass
// behind pearl-white sunshade fins, tapering in its upper third into an open lattice crown that
// glows at night. The Stripe wordmark sits on all four faces just under the crown.
import { plaza, skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { type: 'salesforce', x: 0, z: -0.5, w: 12, d: 10, h: 92, glass: '#cfe0ec', logo: 'stripe' };
export const meta = { footprint: [12, 12], height: 16, title: 'Stripe (2027)', sign: towerSign(TOWER) };

export function build(b) {
  plaza(b, 12, 12);
  skyscraper(b, TOWER);
}
