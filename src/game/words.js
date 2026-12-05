// Skill words knocked out of townsfolk: a canvas-texture sprite that pops up, falls, bounces a
// couple of times, sits for a moment, then fades.
import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';

const COLORS = ['#ffd24a', '#7fe3ff', '#ff8fb1', '#9dff8a', '#c9a7ff', '#ffb066'];
const GRAVITY = 22;
const STAY = 3.2;
const FADE = 0.8;

function makeTexture(text, color) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = '700 84px "JetBrains Mono", ui-monospace, monospace';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 56;
  c.width = w;
  c.height = 140;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 16;
  ctx.strokeStyle = '#14161c';
  ctx.strokeText(text, w / 2, 74);
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, 74);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return { t, aspect: w / 140 };
}

export class SkillWords {
  constructor(scene, words) {
    this.scene = scene;
    this.words = words;
    this.live = [];
    this.bag = [];
    this.last = null;
  }

  /** Next skill: shuffled, so punches in a row never repeat until the list runs out. */
  next() {
    if (!this.bag.length) {
      this.bag = [...this.words].sort(() => Math.random() - 0.5);
      if (this.bag[this.bag.length - 1] === this.last && this.bag.length > 1) this.bag.reverse();
    }
    return (this.last = this.bag.pop());
  }

  pop(x, y, z, awayX = 0, awayZ = 0, ground = 0.05) {
    const text = this.next();
    const { t, aspect } = makeTexture(text, COLORS[Math.floor(Math.random() * COLORS.length)]);
    const m = new SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false });
    const sp = new Sprite(m);
    const h = 0.55;
    sp.scale.set(h * aspect, h, 1);
    sp.renderOrder = 20;
    sp.position.set(x, y, z);
    this.scene.add(sp);
    const sx = awayX + (Math.random() - 0.5) * 1.5;
    const sz = awayZ + (Math.random() - 0.5) * 1.5;
    this.live.push({ sp, m, t, vx: sx * 1.6, vy: 8 + Math.random() * 2.5, vz: sz * 1.6, ground: ground + h * 0.5, bounces: 0, age: 0, rest: 0 });
    if (this.live.length > 14) this.remove(this.live[0]);
    return text;
  }

  remove(w) {
    w.sp.removeFromParent();
    w.m.dispose();
    w.t.dispose();
    this.live.splice(this.live.indexOf(w), 1);
  }

  update(dt) {
    for (const w of [...this.live]) {
      w.age += dt;
      if (w.bounces < 3) {
        w.vy -= GRAVITY * dt;
        w.sp.position.x += w.vx * dt;
        w.sp.position.y += w.vy * dt;
        w.sp.position.z += w.vz * dt;
        if (w.sp.position.y <= w.ground && w.vy < 0) {
          w.sp.position.y = w.ground;
          w.bounces++;
          w.vy = w.bounces >= 3 ? 0 : -w.vy * 0.45;
          w.vx *= 0.6;
          w.vz *= 0.6;
        }
      } else w.rest += dt;
      const left = STAY + FADE - w.rest;
      if (w.bounces >= 3) {
        w.m.opacity = Math.min(1, Math.max(0, left / FADE));
        if (left <= 0) this.remove(w);
      }
    }
  }
}
