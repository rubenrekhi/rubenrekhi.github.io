// Jenna AI — founding engineer, Jun 2025–Apr 2026, Toronto: launched an AI financial advisor
// (1100+ monthly users), real-time WebSockets, big latency wins.
// A 432 Park Avenue-type tower (New York): a slender white concrete grid of square windows with an
// open mechanical double floor every twelve storeys. The Jenna AI logo is near the top.
import { plaza, skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { type: 'park432', x: 0, z: -0.5, w: 10, d: 9, h: 84, glass: '#c9d3d6', logo: 'jenna' };
export const meta = { footprint: [10, 10], height: 18, title: 'Jenna AI', sign: towerSign(TOWER) };

export function build(b) {
  plaza(b, 10, 10);
  skyscraper(b, TOWER);
}
