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

  // The surge bed. Every layer is filtered noise (no pitched hum), and all the movement comes from
  // slow LFOs on the audio clock, so it stays smooth whatever the frame rate.
  function makeSurge() {
    // longer than the shared noise, so the loop can't be heard repeating
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const loop = (offset) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.start(0, offset);
      return src;
    };
    const lfo = (freq) => {
      const o = ctx.createOscillator();
      o.frequency.value = freq;
      o.start();
      return o;
    };
    const gain = (v = 0) => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    const lowpass = (freq) => {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = freq;
      f.Q.value = 0.3;
      return f;
    };

    // air: a separate stream for each ear, each swelling at its own slow pace
    const air = gain();
    air.connect(master);
    const airF = [-0.75, 0.75].map((side, i) => {
      const f = lowpass(320);
      const swell = gain(0.8);
      lfo(i ? 0.43 : 0.31).connect(gain(0.2)).connect(swell.gain);
      const out = loop(i * 2).connect(f).connect(swell);
      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = side;
        out.connect(pan).connect(air);
      } else out.connect(air);
      return f;
    });

    // rumble: its level flutters at the pace of his feet
    const rumble = gain();
    const flutter = gain();
    const feet = lfo(7);
    feet.connect(flutter).connect(rumble.gain);
    loop(1).connect(lowpass(130)).connect(rumble).connect(master);
    return { air, airF, rumble, flutter, feet, last: 0 };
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
    /** The surge kicking in: a soft push of air that swells and passes, over a gentle low thud. */
    surgeStart() {
      tone({ freq: 78, to: 42, type: 'sine', peak: 0.16, dur: 0.4, a: 0.03 });
      noiseHit({ freq: 260, q: 0.6, peak: 0.2, dur: 0.75, a: 0.2, sweep: 4 });
    },
    /** Continuous surge, 0..1: air rushing past both ears over a low rumble that flutters with his feet. */
    surge(level = 0) {
      if (!ctx || ctx.state !== 'running') return;
      const on = !muted && level > 0.02;
      if (!surgeBed) {
        if (!on) return;
        surgeBed = makeSurge();
      }
      const t = ctx.currentTime;
      const k = on ? level : 0;
      // quick to build, slower to let go, so stopping sounds like the air settling
      const tc = k >= surgeBed.last ? 0.1 : 0.22;
      surgeBed.last = k;
      surgeBed.air.gain.setTargetAtTime(k * 0.22, t, tc);
      for (const f of surgeBed.airF) f.frequency.setTargetAtTime(320 + k * 480, t, tc);
      surgeBed.rumble.gain.setTargetAtTime(k * 0.2, t, tc);
      surgeBed.flutter.gain.setTargetAtTime(k * 0.12, t, tc);
      surgeBed.feet.frequency.setTargetAtTime(7 + k * 6, t, 0.15);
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
