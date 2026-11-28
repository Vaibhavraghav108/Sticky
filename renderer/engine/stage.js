// The stage: owns every actor and prop, runs the frame loop, draws everything,
// and tells the main process which screen regions should catch the mouse.
//
// Scripts use a virtual 1000 x 600 coordinate space ("stage units") that is
// scaled and centred on the screen, so the same script works on any display.

import { Clock } from './clock.js';
import { sketchPath, drawPaths, wrap, INK } from './sketch.js';

export const STAGE_W = 1000;
export const STAGE_H = 600;

export class Stage {
  constructor(canvas, { onHitRects } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.clock = new Clock();
    this.actors = new Map();
    this.props = new Map();
    this.bubbles = new Set();
    this.effects = [];
    this.backdrop = { alpha: 0, path: sketchPath([[-30, -30], [1030, -30], [1030, 630], [-30, 630], [-30, -27]], 99, { wobble: 1.6 }) };
    this.onHitRects = onHitRects;
    this.wrap = wrap;
    this.last = performance.now();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    requestAnimationFrame((t) => this.frame(t));
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.canvas.width = this.W * dpr;
    this.canvas.height = this.H * dpr;
    this.dpr = dpr;
    // Docked bottom-right and at most ~58% of the screen wide, so the page
    // you're reading stays visible.
    this.s = Math.min(1.0, (this.W * 0.58) / STAGE_W, (this.H * 0.62) / STAGE_H);
    this.ox = this.W - STAGE_W * this.s - 50;
    this.oy = this.H - STAGE_H * this.s - 50;
  }

  toStage(sx, sy) { return [(sx - this.ox) / this.s, (sy - this.oy) / this.s]; }
  toScreenRect(b, pad = 8) {
    return { x: b.x * this.s + this.ox - pad, y: b.y * this.s + this.oy - pad, width: b.w * this.s + pad * 2, height: b.h * this.s + pad * 2 };
  }
  // Bottom-right corner of the screen, where the stickman hangs out when idle.
  homePoint() { return this.toStage(this.W - 70, this.H - 16); }

  // --- registry -----------------------------------------------------------
  addActor(a) { this.actors.set(a.id, a); return a; }
  addProp(p) {
    const old = this.props.get(p.id);
    if (old) this.props.delete(p.id);
    this.props.set(p.id, p);
    return p;
  }
  get(id) { return this.actors.get(id) || this.props.get(id) || null; }

  // --- frame loop -----------------------------------------------------------
  shake(ms = 250, amp = 4) {
    this.shakeT = ms / 1000;
    this.shakeDur = ms / 1000;
    this.shakeAmp = amp;
  }

  // Something is animating (lesson, tween, walking, bubble, poof, dragging)?
  busy() {
    if (this.clock.tweens.size || this.effects.length || this.bubbles.size || this.backdrop.alpha > 0) return true;
    for (const p of this.props.values()) if (p.alive) return true;
    // Standing or hovering at home is "idle" (a hovering bob at ~20 fps looks fine).
    for (const a of this.actors.values()) if (a.moving || (a.pose !== 'stand' && a.pose !== 'float') || Math.abs(a.facingVis - a.facing) > 0.01) return true;
    return false;
  }

  frame(now) {
    // Idle (just breathing): ~20 fps is plenty and saves CPU/battery.
    if (!this.busy() && !this.forceBusy && now - this.last < 50) {
      requestAnimationFrame((t) => this.frame(t));
      return;
    }
    const dtMs = Math.min(60, now - this.last);
    this.last = now;
    this.clock.update(dtMs);
    const dt = (dtMs / 1000) * this.clock.speed;

    for (const a of this.actors.values()) a.update(dt);
    // Carried items follow the hands; hands grip the item.
    for (const a of this.actors.values()) {
      const it = a.held;
      if (!it) continue;
      if (it.kind === 'icon') {
        // One-hand grip. Tools/weapons point along the forearm; other objects stay upright.
        a.reach.b = null;
        const sk = a.skeleton();
        const { hand } = sk.armA;
        // Along the whole arm (shoulder → hand): steadier than the forearm alone.
        const ang = Math.atan2(hand[1] - sk.shoulder[1], hand[0] - sk.shoulder[0]);
        if (it.aims) {
          const r = it.w * it.scale * 0.3;
          it.x = hand[0] + Math.cos(ang) * r;
          it.y = hand[1] + Math.sin(ang) * r;
          it.rot = ang;
          it.flipY = Math.cos(ang) < 0;
        } else {
          it.x = hand[0] + a.facing * it.w * it.scale * 0.3;
          it.y = hand[1] - it.h * it.scale * 0.15;
          it.rot = 0;
          it.flipX = a.facing < 0;
        }
        continue;
      }
      const w = it.w * it.scale;
      const [hx, hy] = a.holdPoint(w);
      it.x = hx; it.y = hy; it.rot = 0;
      const near = hx - a.facing * (w / 2);
      a.reach.a = { pt: [near + a.facing * Math.min(w * 0.55, 24), hy], w: 1 };
      a.reach.b = { pt: [near + a.facing * 3, hy + 2], w: 1 };
    }
    // Living things in the air flap and bob gently.
    for (const p of this.props.values()) {
      if (!p.alive || p.holder) continue;
      p.lifeT = (p.lifeT || Math.random() * 6) + dt;
      p.flap = 0.01 + p.lifeT * 7;
      p.bob = Math.sin(p.lifeT * 2.2) * 5;
    }
    for (const e of this.effects) e.update(dt);
    this.effects = this.effects.filter((e) => !e.done);

    this.draw();
    this.reportHitRects();
    requestAnimationFrame((t) => this.frame(t));
  }

  draw() {
    const { ctx } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    let sx = 0, sy = 0;
    if (this.shakeT > 0) {
      this.shakeT -= 1 / 60;
      const k = Math.max(0, this.shakeT / (this.shakeDur || 1)) * (this.shakeAmp || 4);
      sx = (Math.random() * 2 - 1) * k;
      sy = (Math.random() * 2 - 1) * k;
    }
    ctx.translate(this.ox + sx, this.oy + sy);
    ctx.scale(this.s, this.s);

    if (this.backdrop.alpha > 0) {
      ctx.save();
      ctx.globalAlpha = this.backdrop.alpha;
      ctx.fillStyle = 'rgba(255, 252, 244, 0.93)';
      ctx.beginPath();
      ctx.roundRect(-30, -30, 1060, 660, 18);
      ctx.fill();
      ctx.globalAlpha *= 0.55;
      drawPaths(ctx, [this.backdrop.path], 1, { color: INK, width: 1.6, halo: false });
      ctx.restore();
    }

    const loose = [...this.props.values()].filter((p) => !p.holder);
    // Safety net: props never draw outside the whiteboard, whatever the script says.
    ctx.save();
    if (this.backdrop.alpha > 0) {
      ctx.beginPath();
      ctx.roundRect(-30, -30, 1060, 660, 18);
      ctx.clip();
    }
    for (const p of loose) if (p.kind === 'mark' && p.style === 'highlight') p.draw(ctx);
    for (const p of loose) if (!(p.kind === 'mark' && p.style === 'highlight')) p.draw(ctx);
    ctx.restore();
    for (const a of this.actors.values()) a.draw(ctx);
    for (const a of this.actors.values()) if (a.held) a.held.draw(ctx);
    for (const e of this.effects) e.draw(ctx);
    for (const b of this.bubbles) b.draw(ctx);
  }

  // Everything visible must be inside the hit region (on Linux the window is
  // clipped to it), and only those regions block clicks to apps underneath.
  allBounds() {
    const list = [];
    if (this.backdrop.alpha > 0.01) list.push({ x: -40, y: -40, w: 1080, h: 680 });
    for (const a of this.actors.values()) list.push(a.bounds());
    for (const b of this.bubbles) list.push(b.bounds());
    for (const p of this.props.values()) list.push(p.bounds());
    for (const e of this.effects) list.push(e.bounds());
    return list;
  }

  reportHitRects() {
    if (!this.onHitRects) return;
    this._hitFrame = (this._hitFrame || 0) + 1;
    if (this._hitFrame % 2) return; // at most ~30 updates per second
    let rects = this.allBounds().map((b) => this.toScreenRect(b, 10));
    // Rects fully inside the first one (the lesson backdrop) add nothing.
    if (this.backdrop.alpha > 0.01 && rects.length > 1) {
      const o = rects[0];
      rects = [o, ...rects.slice(1).filter((r) => !(r.x >= o.x && r.y >= o.y && r.x + r.width <= o.x + o.width && r.y + r.height <= o.y + o.height))];
    }
    // Screen-space extras (e.g. the "ask" text box, which is HTML, not canvas).
    if (this.extraScreenRects) rects.push(...this.extraScreenRects());
    // Round to 4px so tiny breathing motion doesn't trigger updates.
    rects = rects.map((r) => ({ x: Math.floor(r.x / 4) * 4, y: Math.floor(r.y / 4) * 4, width: Math.ceil(r.width / 4 + 1) * 4, height: Math.ceil(r.height / 4 + 1) * 4 }));
    const key = rects.map((r) => `${r.x},${r.y},${r.width},${r.height}`).join(';');
    if (key === this._lastHitKey) return;
    this._lastHitKey = key;
    this.onHitRects(rects);
  }

  // Is this screen point over the given actor?
  hitActor(actor, sx, sy) {
    if (!actor) return false;
    const [x, y] = this.toStage(sx, sy);
    const b = actor.bounds();
    const pad = 14;
    return x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;
  }
}
