// Downloads, decodes and analyses the golden-hour HDRI off the main thread (the RGBE decode to half
// floats and the sun search cost ~70 ms of main-thread time otherwise, right as the city appears).
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { HalfFloatType } from 'three';
import { hdriSun } from './hdri-sun.js';

self.onmessage = async ({ data: { url } }) => {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const tex = new HDRLoader().setDataType(HalfFloatType).parse(await res.arrayBuffer());
    const sun = hdriSun(tex.data, tex.width, tex.height);
    self.postMessage({ tex, sun }, [tex.data.buffer]);
  } catch (e) {
    self.postMessage({ error: String(e?.message || e) });
  }
};
