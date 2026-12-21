// The load-time analysis of the golden-hour HDRI (see environment.js): shared by the main thread
// and the HDRI worker, so it imports nothing heavier than three's half-float helpers.
import { DataUtils } from 'three';

/**
 * Find the sun (brightest pixel in the upper half; row 0 is the top of the sky), measure the
 * solid-angle weighted mean of the upper sky away from it, and clip the sun disc and its hot core
 * in place (the directional light carries the sun). `px` is RGBA half floats.
 * Returns { az, sy, mean }: the sun's azimuth (atan2(z, x)), its row, and the sky's mean luminance.
 */
export function hdriSun(px, W, H) {
  const f = DataUtils.fromHalfFloat;
  const lum = (i) => 0.2126 * f(px[i]) + 0.7152 * f(px[i + 1]) + 0.0722 * f(px[i + 2]);
  let best = -1;
  let bi = 0;
  for (let y = 0; y < H / 2; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const l = lum(i);
      if (l > best) {
        best = l;
        bi = y * W + x;
      }
    }
  }
  const sx = bi % W;
  const sy = Math.floor(bi / W);
  const az = ((sx + 0.5) / W - 0.5) * Math.PI * 2;
  const sunX = Math.cos(az);
  const sunZ = Math.sin(az);
  let sum = 0;
  let wsum = 0;
  for (let y = 0; y < H / 2; y += 2) {
    const el = (0.5 - (y + 0.5) / H) * Math.PI;
    const ce = Math.cos(el);
    for (let x = 0; x < W; x += 2) {
      const a = ((x + 0.5) / W - 0.5) * Math.PI * 2;
      // dot(dir, sun) with dir = (ce cos a, sin el, ce sin a) and sun = (cos az, 0, sin az)
      if (ce * Math.cos(a) * sunX + ce * Math.sin(a) * sunZ > 0.97 && el < 0.6) continue;
      sum += lum((y * W + x) * 4) * ce;
      wsum += ce;
    }
  }
  const mean = sum / Math.max(1e-6, wsum);
  const cap = DataUtils.toHalfFloat(mean * 14);
  for (let i = 0; i < px.length; i += 4) {
    if (px[i] > cap) px[i] = cap;
    if (px[i + 1] > cap) px[i + 1] = cap;
    if (px[i + 2] > cap) px[i + 2] = cap;
  }
  return { az, sy, mean };
}
