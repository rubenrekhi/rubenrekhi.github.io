// Shopify — Applied ML Engineer Intern, May–Aug 2026.
// A 181 Fremont-type tower (San Francisco): a slender glass shaft held in a white diagonal
// exoskeleton, with a sloping glass top. The Shopify logo is on the floors above the bracing, the
// bag on the narrow sides.
import { plaza, skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { type: 'hearst', x: 0, z: 0, w: 12, d: 12, h: 72, logo: 'shopify', logoSide: 'shopifyMark' };
export const meta = { footprint: [12, 12], height: 11, sign: towerSign(TOWER) };

export function build(b) {
  plaza(b, 12, 12);
  skyscraper(b, TOWER);
}
