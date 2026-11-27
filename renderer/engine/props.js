// Things the stickman can create on stage. Every prop has a position (x, y),
// alpha, scale and a draw-on `progress` (0→1) so it can "draw itself".

import {
  INK, sketchPath, drawPaths, drawText, measure, rectPoints, circlePoints, hashSeed,
} from './sketch.js';

const SUBTLE = '#57606a';

class Prop {
  constructor(spec) {
    this.id = spec.id;
    this.x = spec.x ?? 0;
    this.y = spec.y ?? 0;
    this.alpha = 1;
    this.scale = 1;
    this.rot = 0;
    this.progress = 1;
    this.holder = null; // stickman carrying it
    this.seed = hashSeed(spec.id || Math.random());
    this.color = spec.color || INK;
  }
  get w() { return 40; }
  get h() { return 40; }
  bounds() {
    return { x: this.x - (this.w * this.scale) / 2, y: this.y - (this.h * this.scale) / 2, w: this.w * this.scale, h: this.h * this.scale };
  }
  draw(ctx) {
    if (this.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    ctx.translate(this.x, this.y);
    if (this.rot) ctx.rotate(this.rot);
    if (this.scale !== 1) ctx.scale(this.scale, this.scale);
    this.drawLocal(ctx);
    ctx.restore();
  }
}

// Text written on stage. Becomes a "chip" (a little card) when picked up,
// so values look like objects you can carry, throw and drop into boxes.
export class Label extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'label';
    this.text = String(spec.text ?? '');
    this.size = spec.size || (spec.chip ? 20 : 26);
    this.shown = this.text.length;
    this.chipT = spec.chip ? 1 : 0;
    this._pathKey = '';
  }
  get w() { return measure(this.text, this.size) + 22 * this.chipT + 4; }
  get h() { return this.size * 1.25 + 8 * this.chipT; }
  drawLocal(ctx) {
    if (this.chipT > 0) {
      const w = measure(this.text, this.size) + 22, h = this.size * 1.25 + 8;
      const key = `${w | 0}x${h | 0}`;
      if (key !== this._pathKey) {
        this._path = sketchPath(rectPoints(-w / 2, -h / 2, w, h), this.seed, { wobble: 0.9 });
        this._pathKey = key;
      }
      ctx.save();
      ctx.globalAlpha *= this.chipT;
      ctx.fillStyle = '#fff3bf';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      drawPaths(ctx, [this._path], 1, { color: this.color, width: 1.8 });
      ctx.restore();
    }
    const visible = this.text.slice(0, Math.floor(this.shown));
    const fullW = measure(this.text, this.size);
    drawText(ctx, visible, -fullW / 2, 1, { size: this.size, color: this.color, align: 'left' });
    if (this.shown < this.text.length) {
      const cx = -fullW / 2 + measure(visible, this.size) + 2;
      ctx.fillStyle = this.color;
      ctx.fillRect(cx, -this.size * 0.45, 2, this.size * 0.9);
    }
  }
}

// A labelled container. Things dropped into it sit in the middle.
export class Box extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'box';
    this.bw = spec.w || 130;
    this.bh = spec.h || 76;
    this.label = spec.label || '';
    this.value = spec.value ?? '';
    this.content = null;
    this.path = sketchPath(rectPoints(-this.bw / 2, -this.bh / 2, this.bw, this.bh), this.seed);
  }
  get w() { return this.bw; }
  get h() { return this.bh; }
  bounds() {
    const b = super.bounds();
    if (this.label) { b.y -= 24; b.h += 24; }
    return b;
  }
  drawLocal(ctx) {
    ctx.save();
    ctx.globalAlpha *= 0.5 * Math.min(1, this.progress * 1.5);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(-this.bw / 2, -this.bh / 2, this.bw, this.bh);
    ctx.restore();
    drawPaths(ctx, [this.path], this.progress, { color: this.color, width: 2.2 });
    if (this.label && this.progress > 0.6) {
      drawText(ctx, this.label, -this.bw / 2 + 2, -this.bh / 2 - 13, { size: 17, color: SUBTLE, align: 'left' });
    }
    if (this.value !== '' && !this.content && this.progress > 0.8) {
      drawText(ctx, String(this.value), 0, 1, { size: 24, color: this.color });
    }
  }
}

// Simple hand-drawn icons for common "things" in explanations.
const ICONS = {
  laptop: () => [
    rectPoints(-32, -36, 64, 42),
    rectPoints(-26, -30, 52, 30),
    [[-40, 8], [40, 8], [47, 18], [-47, 18], [-40, 8]],
  ],
  server: () => [
    rectPoints(-28, -38, 56, 24),
    rectPoints(-28, -12, 56, 24),
    rectPoints(-28, 14, 56, 24),
    [[12, -26], [20, -26]], [[12, 0], [20, 0]], [[12, 26], [20, 26]],
  ],
  book: () => [
    [[0, -22], [-38, -28], [-38, 22], [0, 28]],
    [[0, -22], [38, -28], [38, 22], [0, 28]],
    [[0, -22], [0, 28]],
    [[-30, -14], [-8, -11]], [[-30, -4], [-8, -1]], [[-30, 6], [-8, 9]],
    [[8, -11], [30, -14]], [[8, -1], [30, -4]], [[8, 9], [30, 6]],
  ],
  globe: () => [
    circlePoints(0, 0, 32, 32, 30),
    circlePoints(0, 0, 13, 32, 22),
    [[-32, 0], [32, 0]],
    [[-27, -16], [27, -16]],
    [[-27, 16], [27, 16]],
  ],
  cloud: () => {
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const r = 24 + 7 * Math.abs(Math.sin(a * 3));
      pts.push([Math.cos(a) * r * 1.5, Math.sin(a) * r * 0.85]);
    }
    return [pts];
  },
  database: () => [
    circlePoints(0, -26, 30, 9, 24),
    [[-30, -26], [-30, 26]],
    [[30, -26], [30, 26]],
    circlePoints(0, 26, 30, 9, 14, 0, Math.PI),
    circlePoints(0, 0, 30, 9, 14, 0, Math.PI),
  ],
  file: () => [
    [[-22, -32], [10, -32], [24, -18], [24, 32], [-22, 32], [-22, -30]],
    [[10, -32], [10, -18], [24, -18]],
    [[-14, -8], [14, -8]], [[-14, 4], [14, 4]], [[-14, 16], [8, 16]],
  ],
  person: () => [
    circlePoints(0, -22, 12, 12, 20),
    [[-26, 34], [-24, 14], [-12, 2], [12, 2], [24, 14], [26, 34]],
  ],
  lock: () => [
    rectPoints(-24, -6, 48, 38),
    circlePoints(0, -6, 16, 20, 16, Math.PI, Math.PI),
  ],
};

export const ICON_KINDS = Object.keys(ICONS);

export class Icon extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'icon';
    this.icon = ICONS[spec.kind] ? spec.kind : 'file';
    this.label = spec.label || '';
    this.paths = ICONS[this.icon]().map((pts, i) => sketchPath(pts, this.seed + i));
  }
  get w() { return 96; }
  get h() { return 84; }
  bounds() {
    const b = super.bounds();
    if (this.label) b.h += 26;
    return b;
  }
  drawLocal(ctx) {
    drawPaths(ctx, this.paths, this.progress, { color: this.color, width: 2.2 });
    if (this.label && this.progress > 0.7) drawText(ctx, this.label, 0, 52, { size: 18, color: SUBTLE });
  }
}

// Arrow between two points (already resolved to world coordinates).
export class Arrow extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'arrow';
    const [x0, y0] = spec.from, [x1, y1] = spec.to;
    this.label = spec.label || '';
    this.dashed = !!spec.dashed;
    const bend = spec.bend ?? 0.15;
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
    const cx = mx + nx * len * bend, cy = my + ny * len * bend;
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      pts.push([
        (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1,
        (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1,
      ]);
    }
    this.mid = [0.25 * x0 + 0.5 * cx + 0.25 * x1, 0.25 * y0 + 0.5 * cy + 0.25 * y1];
    this.labelOff = [nx * 16 * Math.sign(bend || 1), ny * 16 * Math.sign(bend || 1)];
    const end = pts[pts.length - 1], prev = pts[pts.length - 4];
    const ang = Math.atan2(end[1] - prev[1], end[0] - prev[0]);
    const head = (a) => [end[0] - Math.cos(ang + a) * 13, end[1] - Math.sin(ang + a) * 13];
    this.line = sketchPath(pts, this.seed, { wobble: 1.3 });
    this.head = [sketchPath([head(0.5), end, head(-0.5)], this.seed + 7, { wobble: 0.4, step: 5 })];
    this.box = {
      x: Math.min(...pts.map((p) => p[0])) - 14, y: Math.min(...pts.map((p) => p[1])) - 14,
    };
    this.box.w = Math.max(...pts.map((p) => p[0])) + 14 - this.box.x;
    this.box.h = Math.max(...pts.map((p) => p[1])) + 14 - this.box.y;
  }
  bounds() { return { ...this.box }; }
  draw(ctx) {
    if (this.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    if (this.dashed) ctx.setLineDash([7, 7]);
    drawPaths(ctx, [this.line], Math.min(1, this.progress / 0.85), { color: this.color, width: 2.2 });
    ctx.setLineDash([]);
    if (this.progress > 0.85) drawPaths(ctx, this.head, (this.progress - 0.85) / 0.15, { color: this.color, width: 2.2 });
    if (this.label && this.progress > 0.5) {
      drawText(ctx, this.label, this.mid[0] + this.labelOff[0], this.mid[1] + this.labelOff[1], { size: 17, color: SUBTLE });
    }
    ctx.restore();
  }
}

// Highlighter / cross-out marks over another thing's bounds.
export class Mark extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'mark';
    const b = spec.target;
    this.style = spec.style;
    this.box = { x: b.x - 8, y: b.y - 8, w: b.w + 16, h: b.h + 16 };
    if (spec.style === 'cross') {
      this.paths = [
        sketchPath([[b.x - 4, b.y - 4], [b.x + b.w + 4, b.y + b.h + 4]], this.seed, { wobble: 1.5 }),
        sketchPath([[b.x + b.w + 4, b.y - 4], [b.x - 4, b.y + b.h + 4]], this.seed + 1, { wobble: 1.5 }),
      ];
      this.color = spec.color || '#d1242f';
    } else if (spec.style === 'circle') {
      this.paths = [sketchPath(circlePoints(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 + 14, b.h / 2 + 12, 32), this.seed, { wobble: 2 })];
      this.color = spec.color || '#d1242f';
    } else {
      const y = b.y + b.h * 0.55;
      this.paths = [sketchPath([[b.x - 6, y], [b.x + b.w + 6, y - 2]], this.seed, { wobble: 1.5 })];
      this.color = spec.color || 'rgba(255, 214, 10, 0.55)';
    }
  }
  bounds() { return { ...this.box }; }
  draw(ctx) {
    if (this.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    const hl = this.style === 'highlight' || !this.style;
    drawPaths(ctx, this.paths, this.progress, { color: this.color, width: hl ? 20 : 3, halo: !hl });
    ctx.restore();
  }
}

// Speech bubble that types its text and follows the speaker's head.
export class Bubble {
  constructor(actor, text, size = 19) {
    this.actor = actor;
    this.text = String(text);
    this.size = size;
    this.shown = 0;
    this.alpha = 1;
    this.lines = null;
  }
  layout(wrapFn) {
    this.lines = wrapFn(this.text, this.size, 250);
    this.bw = Math.max(...this.lines.map((l) => measure(l, this.size))) + 26;
    this.bh = this.lines.length * this.size * 1.2 + 18;
  }
  rect() {
    const [hx, hy] = this.actor.headPoint();
    return { x: hx - this.bw / 2 + 30, y: hy - this.bh - 34, w: this.bw, h: this.bh, tail: [hx + 4, hy - 13] };
  }
  bounds() {
    const r = this.rect();
    return { x: r.x, y: r.y, w: r.w, h: r.h + 30 };
  }
  draw(ctx) {
    if (this.alpha <= 0 || !this.lines) return;
    const r = this.rect();
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    const rad = 12;
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(r.x + rad, r.y);
      ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rad);
      ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, rad);
      const tx = Math.min(Math.max(r.tail[0], r.x + 18), r.x + r.w - 18);
      ctx.lineTo(tx + 6, r.y + r.h);
      ctx.lineTo(r.tail[0], r.tail[1]);
      ctx.lineTo(tx - 8, r.y + r.h);
      ctx.arcTo(r.x, r.y + r.h, r.x, r.y, rad);
      ctx.arcTo(r.x, r.y, r.x + r.w, r.y, rad);
      ctx.closePath();
    };
    shape();
    ctx.fillStyle = 'rgba(255,255,255,0.97)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.actor.color;
    ctx.stroke();
    let left = Math.floor(this.shown);
    this.lines.forEach((line, i) => {
      const part = line.slice(0, Math.max(0, left));
      left -= line.length + 1;
      drawText(ctx, part, r.x + 13, r.y + 9 + this.size * 0.6 + i * this.size * 1.2, {
        size: this.size, color: INK, align: 'left', halo: false,
      });
    });
    ctx.restore();
  }
}

// Little "poof" when something appears or disappears.
export class Poof {
  constructor(x, y, color = INK, r = 26) {
    Object.assign(this, { x, y, color, r, t: 0, done: false });
  }
  update(dt) {
    this.t += dt / 0.45;
    if (this.t >= 1) this.done = true;
  }
  bounds() { return { x: this.x - this.r * 2, y: this.y - this.r * 2, w: this.r * 4, h: this.r * 4 }; }
  draw(ctx) {
    const t = Math.min(1, this.t);
    ctx.save();
    ctx.globalAlpha *= 1 - t;
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const r0 = this.r * (0.4 + t), r1 = this.r * (0.7 + t * 1.2);
      ctx.moveTo(this.x + Math.cos(a) * r0, this.y + Math.sin(a) * r0);
      ctx.lineTo(this.x + Math.cos(a) * r1, this.y + Math.sin(a) * r1);
    }
    ctx.stroke();
    ctx.restore();
  }
}
