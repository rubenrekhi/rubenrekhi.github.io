import { launch, open, rec, cam, snap, tod } from './lib.mjs';
const b = await launch();
const { page, ctx } = await open(b, { w: 800, h: 450 });
await tod(page, 'day');
await cam(page, { pos: [0, 150, 1], look: [0, 0, 0], fov: 50 }); await snap(page, '8.6-old-road-topdown');
await cam(page, { pos: [-52.8, 40, 35.2 + 1], look: [-52.8, 0, 35.2], fov: 50 }); await snap(page, '8.6-old-road-end-A-topdown');
await cam(page, { pos: [-60.8, 40, 12.8 + 1], look: [-60.8, 0, 12.8], fov: 50 }); await snap(page, '8.6-old-road-end-B-topdown');
await ctx.close(); await b.close();
