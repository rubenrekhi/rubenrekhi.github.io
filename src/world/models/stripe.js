// Stripe — incoming internship, 2027 (the future).
// A 432 Park Avenue-type tower (New York), the tallest in the city: a slender white concrete grid of
// square windows with an open mechanical double floor every twelve storeys. The Stripe wordmark is
// near the top.
import { plaza, skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { type: 'park432', x: 0, z: -0.5, w: 8.4, d: 8.4, h: 130, logo: 'stripe' };
export const meta = { footprint: [10, 10], height: 18, title: 'Stripe (2027)', sign: towerSign(TOWER) };

export function build(b) {
  plaza(b, 10, 10);
  skyscraper(b, TOWER);
}
