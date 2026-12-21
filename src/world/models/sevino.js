// Sevino — an AI-native stock brokerage where you trade in plain English (Ruben is CTO: FastAPI +
// a Claude agent harness + a SwiftUI app, with a human-in-the-loop gate before money moves).
// A New York Art Deco tower (30 Rockefeller Plaza, the Empire State): limestone piers running
// unbroken up the facade, bronze spandrels, wedding-cake setbacks and a lit lantern with a mast.
// The Sevino mark is on the top setback.
import { plaza, skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { type: 'deco', x: 0, z: -0.5, w: 11, d: 8, h: 64, glass: '#ffe2a8', spandrel: '#5a4636', logo: 'sevino' };
export const meta = { footprint: [11, 9], height: 10, title: 'Sevino', sign: towerSign(TOWER) };

export function build(b) {
  plaza(b, 11, 9);
  skyscraper(b, TOWER);
}
