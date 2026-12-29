// Jenna AI — founding engineer, Jun 2025–Apr 2026, Toronto: launched an AI financial advisor
// (1100+ monthly users), real-time WebSockets, big latency wins.
// A Salesforce Tower-type office tower (San Francisco): a rounded-corner square shaft in pale glass
// behind pearl-white sunshade fins, tapering in its upper third into an open lattice crown that
// glows at night. The Jenna AI logo sits on all four faces just under the crown.
import { plaza, skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { type: 'salesforce', x: 0, z: 0, w: 12, d: 12, h: 100, logo: 'jenna' };
export const meta = { footprint: [12, 12], height: 16, title: 'Jenna AI', sign: towerSign(TOWER) };

export function build(b) {
  plaza(b, 12, 12);
  skyscraper(b, TOWER);
}
