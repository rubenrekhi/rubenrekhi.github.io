// Game sound, synthesised with Web Audio (no files): footsteps, jumps and landings, pickups,
// mission fanfares, the car's engine and horn, splashes and a soft wind bed.
const STORE = 'rr-game-sound';

export function createAudio() {
  let ctx = null;
  let master = null;
  let noise = null;
  let engine = null;
  let wind = null;
  let surgeBed = null;
  let muted = false;
  try {
    muted = localStorage.getItem(STORE) === 'off';
  } catch {}

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    // a second of white noise, reused by every noisy sound
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  /** Call from a user gesture (the Play click, a key press). */
  function unlock() {
    if (!init()) return;
    if (ctx.state === 'suspended') ctx.resume();
  }

  const ready = () => ctx && ctx.state === 'running' && !muted;

  function env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  function noiseHit({ freq = 1200, q = 1, type = 'bandpass', peak = 0.1, dur = 0.08, a = 0.004, sweep = 0, at = 0 }) {
    if (!ready()) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    env(g, t, a, peak, dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  function tone({ freq = 440, to = 0, type = 'sine', peak = 0.1, dur = 0.2, a = 0.006, at = 0, dest = master }) {
    if (!ready()) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    env(g, t, a, peak, dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function makeEngine() {
    const out = ctx.createGain();
    out.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    lp.Q.value = 2;
    const oscs = [0, 7, -5].map((det, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'sawtooth' : 'square';
      o.detune.value = det;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.5 : 0.18;
      o.connect(g).connect(lp);
      o.start();
      return o;
    });
    lp.connect(out).connect(master);
    return { out, lp, oscs };
  }

  function makeWind() {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 380;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(master);
    src.start();
    return { g, f };
  }

  return {
    unlock,
    get muted() {
      return muted;
    },
    set muted(on) {
      muted = on;
      try {
        localStorage.setItem(STORE, on ? 'off' : 'on');
      } catch {}
      if (ctx) master.gain.setTargetAtTime(on ? 0 : 0.8, ctx.currentTime, 0.05);
    },
    step(surface = 'hard', k = 1) {
      if (surface === 'water') noiseHit({ freq: 700, type: 'lowpass', peak: 0.09 * k, dur: 0.22, a: 0.01, sweep: 0.4 });
      else if (surface === 'snow') noiseHit({ freq: 2400, q: 0.6, peak: 0.05 * k, dur: 0.09, a: 0.01 });
      else noiseHit({ freq: 1500 + Math.random() * 500, q: 1.4, peak: 0.07 * k, dur: 0.055 });
    },
    jump(pitch = 1) {
      noiseHit({ freq: 900 * pitch, q: 0.7, peak: 0.05, dur: 0.16, a: 0.02, sweep: 2.2 });
      tone({ freq: 180 * pitch, to: 340 * pitch, type: 'triangle', peak: 0.045, dur: 0.1 });
    },
    punch() {
      noiseHit({ freq: 1800, q: 0.8, peak: 0.05, dur: 0.1, a: 0.01, sweep: 2.5 });
    },
    thump() {
      tone({ freq: 160, to: 55, type: 'sine', peak: 0.2, dur: 0.14 });
      noiseHit({ freq: 700, type: 'lowpass', peak: 0.12, dur: 0.1 });
    },
    land(force = 1) {
      tone({ freq: 110, to: 45, type: 'sine', peak: Math.min(0.28, 0.08 + force * 0.05), dur: 0.16 });
      noiseHit({ freq: 600, type: 'lowpass', peak: Math.min(0.12, 0.03 + force * 0.025), dur: 0.12 });
    },
    collect(n = 0) {
      const base = 659.25 * Math.pow(2, (n % 5) / 12);
      [1, 1.26, 1.5, 2].forEach((m, i) => tone({ freq: base * m, type: 'triangle', peak: 0.07, dur: 0.22, at: i * 0.055 }));
    },
    complete() {
      [523.25, 659.25, 783.99, 987.77].forEach((f, i) => {
        tone({ freq: f, type: 'triangle', peak: 0.06, dur: 1.4, a: 0.05, at: i * 0.07 });
        tone({ freq: f * 2, type: 'sine', peak: 0.02, dur: 1.1, a: 0.05, at: i * 0.07 + 0.02 });
      });
    },
    ping() {
      tone({ freq: 880, to: 1320, type: 'sine', peak: 0.05, dur: 0.14 });
    },
    whoosh() {
      noiseHit({ freq: 400, q: 0.8, peak: 0.1, dur: 0.45, a: 0.12, sweep: 6 });
    },
    horn() {
      if (!ready()) return;
      const t = ctx.currentTime;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
      g.gain.setValueAtTime(0.09, t + 0.38);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
      lp.connect(g).connect(master);
      for (const f of [392, 494]) {
        const o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.value = f;
        o.connect(lp);
        o.start(t);
        o.stop(t + 0.5);
      }
    },
    splash() {
      noiseHit({ freq: 1800, type: 'lowpass', peak: 0.25, dur: 0.8, a: 0.01, sweep: 0.15 });
      noiseHit({ freq: 500, type: 'bandpass', peak: 0.12, dur: 0.5, a: 0.02, at: 0.08 });
    },
    /**
     * A big hit, 0..1: smashing through something or slamming into a wall. Both use the same
     * layered sound at the same loudness: a sub thump, a crunchy body, a sharp crack and a rattle
     * of debris; `blast` adds an explosive whoomp for things that burst apart.
     */
    impact(strength = 1, { blast = false } = {}) {
      const s = Math.max(0.35, Math.min(1, strength));
      tone({ freq: 140, to: 32, type: 'sine', peak: 0.42 * s, dur: 0.55, a: 0.003 });
      tone({ freq: 70, to: 28, type: 'triangle', peak: 0.22 * s, dur: 0.4, a: 0.003 });
      noiseHit({ freq: 2600, type: 'lowpass', q: 0.7, peak: 0.36 * s, dur: 0.38, a: 0.002, sweep: 0.12 });
      noiseHit({ freq: 4200, q: 0.9, peak: 0.24 * s, dur: 0.06, a: 0.001 });
      if (blast) {
        noiseHit({ freq: 520, type: 'lowpass', q: 0.8, peak: 0.34 * s, dur: 0.9, a: 0.01, sweep: 0.25 });
        tone({ freq: 55, to: 24, type: 'sine', peak: 0.3 * s, dur: 0.8, a: 0.01, at: 0.02 });
      }
      // debris raining down
      const n = blast ? 7 : 4;
      for (let k = 0; k < n; k++) noiseHit({ freq: 1800 + Math.random() * 3500, q: 6 + Math.random() * 6, peak: (0.05 + Math.random() * 0.05) * s, dur: 0.03 + Math.random() * 0.05, at: 0.08 + Math.random() * 0.5 });
    },
    crash(force = 1) {
      noiseHit({ freq: 900, q: 0.5, peak: Math.min(0.3, 0.08 * force), dur: 0.3, sweep: 0.3 });
      tone({ freq: 90, to: 40, type: 'triangle', peak: Math.min(0.25, 0.06 * force), dur: 0.25 });
    },
    /** Continuous engine: on, 0..1 speed, -1..1 throttle. */
    engine(on, speed = 0, throttle = 0) {
      if (!ctx || ctx.state !== 'running') return;
      if (!engine) engine = makeEngine();
      const t = ctx.currentTime;
      const rpm = 0.25 + speed * 0.75 + Math.abs(throttle) * 0.12;
      const f = 38 + rpm * 95;
      for (const o of engine.oscs) o.frequency.setTargetAtTime(f, t, 0.06);
      engine.lp.frequency.setTargetAtTime(300 + rpm * 1400 + Math.abs(throttle) * 400, t, 0.08);
      engine.out.gain.setTargetAtTime(on && !muted ? 0.06 + Math.abs(throttle) * 0.05 : 0, t, on ? 0.1 : 0.2);
    },
    /** The surge kicking in: a low boom and a rising rush. */
    boom() {
      tone({ freq: 95, to: 38, type: 'sine', peak: 0.22, dur: 0.45 });
      noiseHit({ freq: 300, q: 0.7, peak: 0.12, dur: 0.5, a: 0.03, sweep: 9 });
      noiseHit({ freq: 5200, q: 6, peak: 0.05, dur: 0.06, at: 0.05 });
    },
    /** Continuous surge: an electric hum with crackles, 0..1. */
    surge(level = 0) {
      if (!ctx || ctx.state !== 'running') return;
      if (!surgeBed) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        src.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 2400;
        f.Q.value = 2.5;
        const g = ctx.createGain();
        g.gain.value = 0;
        const hum = ctx.createOscillator();
        hum.type = 'sawtooth';
        hum.frequency.value = 110;
        const hg = ctx.createGain();
        hg.gain.value = 0;
        const hl = ctx.createBiquadFilter();
        hl.type = 'lowpass';
        hl.frequency.value = 700;
        src.connect(f).connect(g).connect(master);
        hum.connect(hl).connect(hg).connect(master);
        src.start();
        hum.start();
        surgeBed = { g, f, hum, hg };
      }
      const t = ctx.currentTime;
      const on = !muted && level > 0.02;
      surgeBed.g.gain.setTargetAtTime(on ? 0.03 + level * 0.07 : 0, t, 0.08);
      surgeBed.f.frequency.setTargetAtTime(1800 + level * 2600, t, 0.1);
      surgeBed.hg.gain.setTargetAtTime(on ? level * 0.025 : 0, t, 0.08);
      surgeBed.hum.frequency.setTargetAtTime(90 + level * 60 + Math.random() * 12, t, 0.03);
      if (on && Math.random() < level * 0.22) noiseHit({ freq: 3500 + Math.random() * 3000, q: 9, peak: 0.04 + level * 0.05, dur: 0.025 + Math.random() * 0.03 });
    },
    /** Wind bed, 0..1 (louder when running or driving fast). */
    wind(level = 0) {
      if (!ctx || ctx.state !== 'running') return;
      if (!wind) wind = makeWind();
      const t = ctx.currentTime;
      wind.g.gain.setTargetAtTime(muted ? 0 : 0.012 + level * 0.05, t, 0.4);
      wind.f.frequency.setTargetAtTime(300 + level * 900, t, 0.4);
    },
    suspend() {
      if (engine) engine.out.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      if (wind) wind.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
    },
  };
}
