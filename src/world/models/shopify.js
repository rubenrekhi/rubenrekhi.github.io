// Shopify — Applied ML Engineer Intern, May–Aug 2026.
// A 181 Fremont-type tower (San Francisco): a slender glass shaft held in a white diagonal
// exoskeleton, with a sloping glass top. The Shopify logo is on the floors above the bracing, the
// bag on the narrow sides.
import { plaza, skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { type: 'fremont', x: 0, z: -0.5, w: 12, d: 9, h: 72, glass: '#d4e2e8', logo: 'shopify', logoSide: 'shopifyMark' };
export const meta = { footprint: [12, 10], height: 11, sign: towerSign(TOWER) };

export function build(b) {
  plaza(b, 12, 10);
  skyscraper(b, TOWER);
}
