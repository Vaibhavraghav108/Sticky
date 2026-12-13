// Things the stickman can create on stage. Every prop has a position (x, y),
// alpha, scale and a draw-on `progress` (0→1) so it can "draw itself".

import {
  INK, sketchPath, drawPaths, drawText, measure, wrap, rectPoints, circlePoints, hashSeed,
} from './sketch.js';
import { polyRects } from './layout.js';
import { drawChip, drawPaths2, chipSize } from './chip.js';
import { getPicture, SPRITE_PAD } from './iconlib.js';

const SUBTLE = '#57606a';
const ICON_LABEL = 18; // px, icon label text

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
    this.dashed = !!spec.dashed;
    this.noBlock = !!spec.noBlock; // auto-layout ignores it (e.g. a zoom frame things go inside)
  }
  get w() { return 40; }
  get h() { return 40; }
  bounds() {
    return { x: this.x - (this.w * this.scale) / 2, y: this.y - (this.h * this.scale) / 2, w: this.w * this.scale, h: this.h * this.scale };
  }
  draw(ctx) {
    if (this.alpha <= 0 || this.pending) return; // pending: spot reserved, not drawn yet
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    ctx.translate(this.x, this.y);
    if (this.rot) ctx.rotate(this.rot);
    if (this.scale !== 1) ctx.scale(this.scale, this.scale);
    if (this.dashed) ctx.setLineDash([8, 7]);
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
// A list you can look things up in: a phonebook, a dictionary, a cache, a database
// table, a menu. Rows type themselves in; a lookup moves a highlight down the rows
// (misses fade, the match lights up green) so you SEE how the search works.
const ROW_H = 30, TABLE_FONT = 19;
export class Table extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'table';
    this.label = spec.label || '';
    this.head = spec.head || null; // ['name', 'number'] column titles (optional)
    this.rows = (spec.rows || []).map(([k, v]) => [String(k), String(v ?? '')]);
    this.rowsShown = this.rows.length;
    this.scan = -1;        // row the highlight is on (can be fractional while moving)
    this.state = [];       // per row: 'miss' | 'hit'
    this.layoutCols();
  }
  layoutCols() {
    const all = this.head ? [this.head, ...this.rows] : this.rows;
    this.kw = Math.max(70, ...all.map(([k]) => measure(k, TABLE_FONT))) + 22;
    this.vw = Math.max(60, ...all.map(([, v]) => measure(v, TABLE_FONT))) + 22;
    this._pathKey = '';
  }
  addRow(k, v) { this.rows.push([String(k), String(v ?? '')]); this.layoutCols(); }
  get nRows() { return this.rows.length + (this.head ? 1 : 0); }
  get w() { return this.kw + this.vw; }
  get h() { return Math.max(1, this.nRows) * ROW_H; }
  bounds() {
    const b = super.bounds();
    if (this.label) { b.y -= 24; b.h += 24; }
    return b;
  }
  bodyBounds() { return super.bounds(); }
  // Centre of row i in stage coordinates (for pointing at it).
  rowPoint(i, side = 1) {
    const r = i + (this.head ? 1 : 0);
    const y = this.y + (-this.h / 2 + (r + 0.5) * ROW_H) * this.scale;
    return [this.x + side * (this.w / 2) * this.scale, y];
  }
  drawLocal(ctx) {
    const w = this.w, h = this.h, x0 = -w / 2, y0 = -h / 2;
    const key = `${w | 0}x${h | 0}`;
    if (key !== this._pathKey) {
      const paths = [sketchPath(rectPoints(x0, y0, w, h), this.seed, { wobble: 0.9 })];
      paths.push(sketchPath([[x0 + this.kw, y0 + 2], [x0 + this.kw, y0 + h - 2]], this.seed + 1, { wobble: 0.6 }));
      for (let r = 1; r < this.nRows; r++) paths.push(sketchPath([[x0 + 3, y0 + r * ROW_H], [x0 + w - 3, y0 + r * ROW_H]], this.seed + 2 + r, { wobble: 0.5 }));
      this._paths = paths;
      this._pathKey = key;
    }
    const p = Math.min(1, this.progress * 1.4);
    ctx.save();
    ctx.globalAlpha *= 0.9 * p;
    ctx.fillStyle = '#fffef8';
    ctx.fillRect(x0, y0, w, h);
    if (this.head) { ctx.fillStyle = '#eef2f6'; ctx.fillRect(x0, y0, w, ROW_H); }
    ctx.restore();
    const off = this.head ? 1 : 0;
    // Row states and the moving search highlight sit under the text.
    for (let i = 0; i < this.rows.length; i++) {
      const st = this.state[i];
      if (st === 'hit') { ctx.fillStyle = 'rgba(46, 160, 67, 0.28)'; ctx.fillRect(x0 + 2, y0 + (i + off) * ROW_H + 2, w - 4, ROW_H - 4); }
    }
    if (this.scan >= 0) {
      ctx.fillStyle = 'rgba(255, 212, 59, 0.55)';
      ctx.fillRect(x0 + 2, y0 + (this.scan + off) * ROW_H + 2, w - 4, ROW_H - 4);
    }
    drawPaths(ctx, this._paths, this.progress, { color: this.color, width: 1.8 });
    if (this.head && this.progress > 0.6) {
      drawText(ctx, this.head[0], x0 + this.kw / 2, y0 + ROW_H / 2, { size: TABLE_FONT - 1, color: SUBTLE });
      drawText(ctx, this.head[1], x0 + this.kw + this.vw / 2, y0 + ROW_H / 2, { size: TABLE_FONT - 1, color: SUBTLE });
    }
    if (this.progress > 0.6) {
      for (let i = 0; i < Math.min(this.rows.length, Math.floor(this.rowsShown)); i++) {
        const cy = y0 + (i + off + 0.5) * ROW_H;
        const st = this.state[i];
        const col = st === 'miss' ? '#a0a7b0' : st === 'hit' ? '#1a7f37' : this.color;
        drawText(ctx, this.rows[i][0], x0 + this.kw / 2, cy, { size: TABLE_FONT, color: col });
        drawText(ctx, this.rows[i][1], x0 + this.kw + this.vw / 2, cy, { size: TABLE_FONT, color: col });
      }
    }
    if (this.label) drawText(ctx, this.label, 0, y0 - 14, { size: 18, color: SUBTLE });
  }
}

// Bar chart: chances, amounts, comparisons. Bars grow in one after another; the
// picked bar (the winner, the chosen next word) turns green.
const BAR_W = 46, BAR_GAP = 18, BAR_H = 150;
export class Bars extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'bars';
    this.label = spec.label || '';
    this.items = []; // [{ name, value, shown }]
    this.setItems(spec.items || []);
    this.grow = 0;     // 0..1 over the whole chart (staggered per bar)
    this.pick = null;  // index of the highlighted bar
    this.unit = spec.unit ?? null;
  }
  setItems(items) {
    const old = new Map(this.items.map((it) => [it.name, it.shown]));
    this.items = items.map(([name, v]) => {
      const value = Number.parseFloat(String(v).replace(/[^0-9.\-]/g, '')) || 0;
      return { name: String(name), value, raw: String(v), from: old.get(String(name)) ?? 0, shown: old.get(String(name)) ?? 0 };
    });
    this.max = Math.max(1e-9, ...this.items.map((it) => it.value));
    this.colW = Math.max(BAR_W, ...this.items.map((it) => measure(it.name, 15) + 8));
  }
  get w() { return this.items.length * (this.colW + BAR_GAP) - BAR_GAP + 20; }
  get h() { return BAR_H + 44; }
  bounds() {
    const b = super.bounds();
    if (this.label) { b.y -= 22; b.h += 22; }
    return b;
  }
  drawLocal(ctx) {
    const n = this.items.length, x0 = -this.w / 2 + 10, base = this.h / 2 - 26, top = base - BAR_H;
    // Baseline
    if (!this._base || this._baseW !== this.w) {
      this._base = sketchPath([[-this.w / 2, base], [this.w / 2, base]], this.seed, { wobble: 0.7 });
      this._baseW = this.w;
    }
    drawPaths(ctx, [this._base], Math.min(1, this.grow * 3), { color: this.color, width: 1.8 });
    this.items.forEach((it, i) => {
      // Staggered growth: bar i starts a little after bar i-1.
      const k = Math.max(0, Math.min(1, this.grow * (1 + n * 0.25) - i * 0.25));
      const target = it.value / this.max;
      it.shown = it.from + (target - it.from) * k;
      const bh = Math.max(1, it.shown * BAR_H);
      const x = x0 + i * (this.colW + BAR_GAP) + (this.colW - BAR_W) / 2;
      const picked = this.pick === i;
      ctx.save();
      ctx.fillStyle = picked ? 'rgba(46, 160, 67, 0.55)' : 'rgba(84, 142, 245, 0.45)';
      ctx.fillRect(x, base - bh, BAR_W, bh);
      ctx.strokeStyle = picked ? '#1a7f37' : this.color;
      ctx.lineWidth = picked ? 2.4 : 1.6;
      ctx.strokeRect(x, base - bh, BAR_W, bh);
      ctx.restore();
      if (k > 0.3) drawText(ctx, it.raw, x + BAR_W / 2, base - bh - 12, { size: 16, color: picked ? '#1a7f37' : this.color });
      drawText(ctx, it.name, x + BAR_W / 2, base + 14, { size: 15, color: picked ? '#1a7f37' : SUBTLE });
    });
    if (this.label) drawText(ctx, this.label, 0, top - 30, { size: 18, color: SUBTLE });
  }
}

// Weighted links from one thing to others: thicker, darker line = stronger
// (attention between words, how much each part matters, a network). Ends follow
// the things if they move.
export class Links extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'links';
    this.noBlock = true; // lines don't push other things away
    this.from = spec.from;    // thing
    this.targets = spec.targets; // [{ thing, w }]
    this.color = spec.color || '#e0662a';
    this.progress = 0;
  }
  endPoints(t) {
    const a = this.from.bounds(), b = t.bounds();
    return [[a.x + a.w / 2, a.y], [b.x + b.w / 2, b.y]];
  }
  curve(t) {
    const [p0, p1] = this.endPoints(t);
    const d = Math.abs(p1[0] - p0[0]);
    const c = [(p0[0] + p1[0]) / 2, Math.min(p0[1], p1[1]) - 30 - d * 0.35];
    return [p0, c, p1];
  }
  bounds() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const { thing } of this.targets) {
      for (const [x, y] of this.curve(thing)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    }
    return isFinite(x0) ? { x: x0 - 10, y: y0 - 20, w: x1 - x0 + 20, h: y1 - y0 + 24 } : { x: 0, y: 0, w: 0, h: 0 };
  }
  draw(ctx) {
    if (this.alpha <= 0) return;
    const n = this.targets.length;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    ctx.lineCap = 'round';
    this.targets.forEach(({ thing, w }, i) => {
      const k = Math.max(0, Math.min(1, this.progress * (1 + n * 0.15) - i * 0.15));
      if (k <= 0 || !thing) return;
      const [p0, c, p1] = this.curve(thing);
      ctx.strokeStyle = this.color;
      ctx.globalAlpha = this.alpha * (0.35 + 0.65 * w);
      ctx.lineWidth = 2 + 11 * w;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      // Draw the quadratic curve up to k.
      const steps = 24;
      for (let j = 1; j <= Math.ceil(steps * k); j++) {
        const t = Math.min(k, j / steps), u = 1 - t;
        ctx.lineTo(u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]);
      }
      ctx.stroke();
      if (k >= 1 && w >= 0.12) {
        const mx = 0.25 * p0[0] + 0.5 * c[0] + 0.25 * p1[0], my = 0.25 * p0[1] + 0.5 * c[1] + 0.25 * p1[1];
        ctx.globalAlpha = this.alpha;
        drawText(ctx, `${Math.round(w * 100)}%`, mx, my - 10, { size: 15, color: this.color });
      }
    });
    ctx.restore();
  }
}

// Numbers as coloured cells: a vector (one column), a matrix, an attention table,
// pixels of an image. Blue = low / negative, orange = high. Cells fill in row by row.
const CELL_W = 44, CELL_H = 26;
export class Grid extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'grid';
    this.label = spec.label || '';
    this.cells = spec.cells || [[]];         // rows of strings
    this.rowLabels = spec.rowLabels || null;
    this.colLabels = spec.colLabels || null;
    const nums = this.cells.flat().map((v) => Number.parseFloat(v)).filter((v) => Number.isFinite(v));
    this.lo = nums.length ? Math.min(...nums) : 0;
    this.hi = nums.length ? Math.max(...nums) : 1;
    this.cols = Math.max(1, ...this.cells.map((r) => r.length));
    this.cw = Math.max(CELL_W, ...this.cells.flat().map((v) => measure(String(v), 14) + 10));
    this.lw = this.rowLabels ? Math.max(...this.rowLabels.map((l) => measure(l, 15))) + 12 : 0;
    this.lh = this.colLabels ? 20 : 0;
    this.progress = 0;
    // scan / reduce (runner do_scan): cells not computed yet stay blank, a sliding window
    // frames the cells being worked on (with the filter's numbers in their corners), and
    // marked cells (the max of a pool) get a green ring.
    this.hidden = new Set(spec.hidden || []); // "r,c"
    this.win = null;  // { r, c, h, w, kernel?: rows of strings }
    this.marks = [];  // [[r, c]]
  }
  // Centre of cell (r, c) in stage coordinates.
  cellCenter(r, c) {
    const lx = -this.w / 2 + this.lw + (c + 0.5) * this.cw, ly = -this.h / 2 + this.lh + (r + 0.5) * CELL_H;
    return [this.x + lx * this.scale, this.y + ly * this.scale];
  }
  // Centre of a block of cells (the window) in stage coordinates.
  blockCenter(r, c, h, w) {
    const [x0, y0] = this.cellCenter(r, c), [x1, y1] = this.cellCenter(r + h - 1, c + w - 1);
    return [(x0 + x1) / 2, (y0 + y1) / 2];
  }
  get w() { return this.lw + this.cols * this.cw; }
  get h() { return this.lh + this.cells.length * CELL_H; }
  bounds() {
    const b = super.bounds();
    if (this.label) {
      b.y -= 22; b.h += 22;
      // A label wider than the cells sticks out on both sides: count it, so nothing is placed under it.
      const lw = measure(this.label, 18) * this.scale;
      if (lw > b.w) { b.x -= (lw - b.w) / 2; b.w = lw; }
    }
    return b;
  }
  cellColor(v) {
    const x = Number.parseFloat(v);
    if (!Number.isFinite(x)) return 'rgba(255,255,255,0.9)';
    if (this.lo < 0 && this.hi > 0) {
      // Diverging: negative = blue, positive = orange, 0 = white.
      const k = x < 0 ? x / this.lo : x / this.hi;
      return x < 0 ? `rgba(84, 142, 245, ${0.12 + 0.6 * k})` : `rgba(240, 140, 60, ${0.12 + 0.6 * k})`;
    }
    const k = this.hi > this.lo ? (x - this.lo) / (this.hi - this.lo) : 1;
    return `rgba(240, 140, 60, ${0.1 + 0.7 * k})`;
  }
  drawLocal(ctx) {
    const x0 = -this.w / 2 + this.lw, y0 = -this.h / 2 + this.lh;
    const total = this.cells.length * this.cols;
    let idx = 0;
    this.cells.forEach((row, r) => {
      if (this.rowLabels?.[r] != null && this.progress > 0.1) drawText(ctx, this.rowLabels[r], x0 - 6, y0 + (r + 0.5) * CELL_H, { size: 15, color: SUBTLE, align: 'right' });
      for (let c = 0; c < this.cols; c++, idx++) {
        if (idx / total > this.progress) continue;
        const v = this.hidden.has(`${r},${c}`) ? '' : row[c] ?? '';
        const x = x0 + c * this.cw, y = y0 + r * CELL_H;
        ctx.fillStyle = this.cellColor(v);
        ctx.fillRect(x, y, this.cw, CELL_H);
        ctx.strokeStyle = 'rgba(31,35,40,0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, this.cw, CELL_H);
        drawText(ctx, String(v), x + this.cw / 2, y + CELL_H / 2, { size: 14, color: this.color });
      }
    });
    for (const [r, c] of this.marks) {
      ctx.save();
      ctx.strokeStyle = '#1a7f37';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x0 + (c + 0.5) * this.cw, y0 + (r + 0.5) * CELL_H, this.cw * 0.42, CELL_H * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const wn = this.win;
    if (wn) {
      const x = x0 + wn.c * this.cw, y = y0 + wn.r * CELL_H;
      ctx.save();
      ctx.fillStyle = 'rgba(224, 102, 42, 0.12)';
      ctx.fillRect(x, y, wn.w * this.cw, wn.h * CELL_H);
      ctx.strokeStyle = '#e0662a';
      ctx.lineWidth = 3.5;
      ctx.strokeRect(x - 1, y - 1, wn.w * this.cw + 2, wn.h * CELL_H + 2);
      ctx.restore();
      // The filter's numbers in the corner of each cell it covers: "this pixel × that".
      if (wn.kernel) {
        for (let i = 0; i < wn.h; i++) for (let j = 0; j < wn.w; j++) {
          const k = wn.kernel[i]?.[j];
          if (k == null) continue;
          drawText(ctx, `×${k}`, x + (j + 1) * this.cw - 3, y + i * CELL_H + 7, { size: 10, color: '#c2410c', align: 'right' });
        }
      }
    }
    if (this.colLabels && this.progress > 0.1) this.colLabels.forEach((l, c) => drawText(ctx, l, x0 + (c + 0.5) * this.cw, y0 - 10, { size: 14, color: SUBTLE }));
    if (this.label) drawText(ctx, this.label, 0, -this.h / 2 - 12, { size: 18, color: SUBTLE });
  }
}

// Scene heading at the top of the board ("1. Find the address"), underlined
// with a hand-drawn stroke. Gives a lesson a structure kids can follow.
export class Title extends Label {
  constructor(spec) {
    super({ ...spec, size: spec.size || 32 });
    this.kind = 'title';
    this.underT = 0;
  }
  drawLocal(ctx) {
    super.drawLocal(ctx);
    if (this.underT <= 0) return;
    const w = measure(this.text, this.size) + 16;
    const key = `${w | 0}`;
    if (key !== this._underKey) {
      this._under = sketchPath([[-w / 2, this.size * 0.62], [w / 2, this.size * 0.55]], this.seed + 5, { wobble: 1.1 });
      this._underKey = key;
    }
    drawPaths(ctx, [this._under], this.underT, { color: '#bf8700', width: 3 });
  }
}

export class Box extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'box';
    this.bw = spec.w || 130;
    this.bh = spec.h || 76;
    this.label = spec.label || '';
    this.value = spec.value ?? '';
    this.items = []; // cards inside (a container can hold several)
    this.path = sketchPath(rectPoints(-this.bw / 2, -this.bh / 2, this.bw, this.bh), this.seed);
  }
  get w() { return this.bw; }
  get h() { return this.bh; }
  get content() { return this.items[this.items.length - 1] || null; }
  // The label sits above the box, left-aligned. A long one wraps (2 lines at most) and its real
  // width counts: box labels used to run into each other (found by renderer/overlapcheck.js).
  labelLines() {
    if (this._lblKey !== `${this.label}|${this.bw}`) {
      this._lblKey = `${this.label}|${this.bw}`;
      const lines = wrap(this.label, 17, Math.max(this.bw + 30, 170));
      this._lbl = lines.length > 2 ? [lines[0], `${lines.slice(1).join(' ').slice(0, 30)}…`] : lines;
      this._lblW = Math.max(...this._lbl.map((l) => measure(l, 17))) + 4;
    }
    return this._lbl;
  }
  bounds() {
    const b = super.bounds();
    if (this.label) {
      const n = this.labelLines().length, lh = 20 * this.scale;
      b.y -= 4 + n * lh; b.h += 4 + n * lh;
      b.w = Math.max(b.w, this._lblW * this.scale);
    }
    return b;
  }
  bodyBounds() { return super.bounds(); } // without the label: arrows aim here
  drawLocal(ctx) {
    ctx.save();
    ctx.globalAlpha *= 0.5 * Math.min(1, this.progress * 1.5);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(-this.bw / 2, -this.bh / 2, this.bw, this.bh);
    ctx.restore();
    drawPaths(ctx, [this.path], this.progress, { color: this.color, width: 2.2 });
    if (this.label && this.progress > 0.6) {
      const lines = this.labelLines();
      lines.forEach((l, i) => drawText(ctx, l, -this.bw / 2 + 2, -this.bh / 2 - 13 - (lines.length - 1 - i) * 20, { size: 17, color: SUBTLE, align: 'left' }));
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

// An object. Either one of our hand-tuned icons above, or a library icon
// (spec.polys: polylines on a 24x24 grid centred on 0,0, from iconlib.js).
export class Icon extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'icon';
    this.label = spec.label || '';
    this.size = Number(spec.size) || 1;
    if (spec.picture) {
      // A colour picture (Fluent Emoji). Drawn from a sprite made by iconlib.loadPicture.
      this.icon = spec.name;
      this.pic = spec.name;
      this.facesLeft = !!spec.facesLeft;
      this.paths = [];
      this.box = [80 * this.size, 80 * this.size];
    } else if (spec.polys) {
      this.icon = spec.name || 'icon';
      const S = 3.3 * this.size;
      this.paths = spec.polys.map((pl, i) => sketchPath(pl.map(([x, y]) => [x * S, y * S]), this.seed + i, { wobble: 0.45, step: 9 }));
      this.box = [80 * this.size, 80 * this.size];
    } else {
      this.icon = ICONS[spec.kind] ? spec.kind : 'file';
      this.paths = ICONS[this.icon]().map((pts, i) => sketchPath(pts.map(([x, y]) => [x * this.size, y * this.size]), this.seed + i));
      this.box = [96 * this.size, 84 * this.size];
    }
    this.flipY = false; // set while held and pointing left, so a gun isn't upside down
    this.flipX = false; // mirror (e.g. a bird flying left)
    this.flap = 0; // >0 while flying: wings flap (vertical squash)
  }
  get w() { return this.box[0]; }
  get h() { return this.box[1]; }
  // The label counts in the bounds with its real width, so auto-layout keeps neighbours'
  // labels apart, not just the icons ("internal: battery 80%" ran into the next label).
  bounds() {
    const b = super.bounds();
    if (this.label && !this.holder) {
      const lines = this.labelLines();
      const lw = Math.max(...lines.map((l) => measure(l, ICON_LABEL))) + 6;
      if (lw > b.w) { b.x = this.x - lw / 2; b.w = lw; }
      b.h += 8 + lines.length * 19;
    }
    return b;
  }
  // Long labels wrap (at most 3 lines) instead of running sideways.
  labelLines() {
    if (this._lblKey !== this.label) {
      const lines = this.label ? wrap(this.label, ICON_LABEL, 150) : [];
      this._lbl = lines.length > 3 ? [...lines.slice(0, 2), `${lines.slice(2).join(' ').slice(0, 18)}…`] : lines;
      this._lblKey = this.label;
    }
    return this._lbl;
  }
  bodyBounds() { return super.bounds(); } // without the label: arrows aim here
  draw(ctx) {
    if (this.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    ctx.translate(this.x, this.y + (this.alive ? this.bob || 0 : 0));
    if (this.rot) ctx.rotate(this.rot);
    const sy = this.flap ? 0.55 + 0.45 * Math.abs(Math.cos(this.flap)) : 1;
    const fx = this.pic ? this.flipX !== this.facesLeft : this.flipX; // pictures mostly face left
    ctx.scale(this.scale * (fx ? -1 : 1), this.scale * sy * (this.flipY ? -1 : 1));
    if (this.pic) this.drawPicture(ctx);
    else drawPaths(ctx, this.paths, this.progress, { color: this.color, width: 2.2 / this.scale });
    ctx.restore();
    if (this.label && this.progress > 0.7 && !this.holder) {
      this.labelLines().forEach((l, i) => drawText(ctx, l, this.x, this.y + this.h / 2 + 12 + i * 19, { size: ICON_LABEL, color: SUBTLE, alpha: this.alpha }));
    }
  }
  // "Draws itself" like the line icons: the ink outline is traced round (a sweep),
  // then the colour floods in with a small pop.
  drawPicture(ctx) {
    const sp = getPicture(this.pic);
    if (!sp) return;
    const W = this.box[0];
    const k = W / (sp.size - SPRITE_PAD * 2); // sprite px → stage px
    const D = sp.size * k;
    const p = this.progress;
    // A side colour (e.g. which army a tank belongs to): a soft ground patch under it.
    if (this.color && this.color !== INK && p > 0.5 && !this.holder) {
      ctx.save();
      ctx.globalAlpha *= 0.35 * Math.min(1, (p - 0.5) * 2);
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.ellipse(0, W * 0.42, W * 0.46, W * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (p < 1) {
      const sweep = Math.min(1, p / 0.55);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, D, -Math.PI / 2, -Math.PI / 2 + sweep * Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(sp.outline, -D / 2, -D / 2, D, D);
      ctx.restore();
    }
    if (p > 0.45) {
      const t = Math.min(1, (p - 0.45) / 0.55);
      const pop = 0.9 + 0.1 * t + Math.sin(t * Math.PI) * 0.06;
      ctx.save();
      ctx.globalAlpha *= t;
      ctx.scale(pop, pop);
      ctx.drawImage(sp.full, -D / 2, -D / 2, D, D);
      ctx.restore();
    }
  }
  // Front tip in world space (e.g. a gun's muzzle) for a held, rotated icon.
  tip() {
    const r = (this.w * this.scale) / 2;
    return [this.x + Math.cos(this.rot) * r, this.y + Math.sin(this.rot) * r];
  }
}

// Dimension line with end ticks and a label, e.g. "about 5 m".
export class Measure extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'measure';
    const [x0, y0] = spec.from, [x1, y1] = spec.to;
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
    const off = spec.offset ?? 26;
    const a = [x0 + nx * off, y0 + ny * off], b = [x1 + nx * off, y1 + ny * off];
    const tick = (p) => sketchPath([[p[0] - nx * 7, p[1] - ny * 7], [p[0] + nx * 7, p[1] + ny * 7]], this.seed + 3, { wobble: 0.3, step: 5 });
    this.paths = [sketchPath([a, b], this.seed, { wobble: 0.6 }), tick(a), tick(b)];
    this.label = spec.text || '';
    this.mid = [(a[0] + b[0]) / 2 + nx * 14, (a[1] + b[1]) / 2 + ny * 14];
    const xs = [a[0], b[0], this.mid[0]], ys = [a[1], b[1], this.mid[1]];
    this.box = { x: Math.min(...xs) - 40, y: Math.min(...ys) - 16, w: Math.max(...xs) - Math.min(...xs) + 80, h: Math.max(...ys) - Math.min(...ys) + 32 };
    this.linePts = [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b];
  }
  bounds() { return { ...this.box }; }
  // For auto-layout: the ruler line and its label, not the whole bbox.
  obstacleRects() {
    const pts = [];
    for (let i = 0; i <= 10; i++) pts.push([this.linePts[0][0] + (this.linePts[2][0] - this.linePts[0][0]) * i / 10, this.linePts[0][1] + (this.linePts[2][1] - this.linePts[0][1]) * i / 10]);
    const r = polyRects(pts, 8);
    if (this.label) { const w = measure(this.label, 18) + 8; r.push({ x: this.mid[0] - w / 2, y: this.mid[1] - 12, w, h: 24 }); }
    return r;
  }
  draw(ctx) {
    if (this.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    ctx.setLineDash([]);
    drawPaths(ctx, this.paths, this.progress, { color: '#8250df', width: 1.8 });
    if (this.label && this.progress > 0.6) drawText(ctx, this.label, this.mid[0], this.mid[1], { size: 18, color: '#8250df' });
    ctx.restore();
  }
}

// A freehand doodle from a few points (for things no icon covers).
export class Doodle extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'doodle';
    const pts = spec.points;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    this.x = (Math.min(...xs) + Math.max(...xs)) / 2;
    this.y = (Math.min(...ys) + Math.max(...ys)) / 2;
    this.dw = Math.max(20, Math.max(...xs) - Math.min(...xs));
    this.dh = Math.max(20, Math.max(...ys) - Math.min(...ys));
    const local = pts.map(([x, y]) => [x - this.x, y - this.y]);
    this.paths = [sketchPath(spec.closed ? [...local, local[0]] : local, this.seed, { wobble: 1 })];
    this.label = spec.label || '';
  }
  get w() { return this.dw; }
  get h() { return this.dh; }
  drawLocal(ctx) {
    if (this.free) {
      // On the real screen: a thick line with a dark and a light edge and a chip for its name,
      // like the marks (a 2 px line and grey words were lost on busy pages).
      drawPaths2(ctx, this.paths, this.progress, { color: this.color, width: 4.4 });
      if (this.label && this.progress > 0.7) drawChip(ctx, this.label, 0, this.dh / 2 + 22, { color: this.color, size: 16, pop: (this.progress - 0.7) / 0.3 });
      return;
    }
    drawPaths(ctx, this.paths, this.progress, { color: this.color, width: 2.2 });
    if (this.label && this.progress > 0.7) drawText(ctx, this.label, 0, this.dh / 2 + 14, { size: 17, color: SUBTLE });
  }
}

// Arrow between two points (already resolved to world coordinates).
// Owner 2026-12-06 (HeyClicky demos): strong, saturated arrows: a thick stroke in a colour (the
// default is the annotation orange, never black), a solid head that pops in when the line arrives,
// a label chip in the arrow's colour. spec.thin: the dashed pointer line from me's hand.
export const ARROW_COLOR = '#f76707';
const ARROW_W = 4.4, ARROW_LABEL = 16;
export class Arrow extends Prop {
  constructor(spec) {
    super(spec);
    this.kind = 'arrow';
    if (!spec.color) this.color = ARROW_COLOR;
    this.thin = !!spec.thin;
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
    this.pts = pts;
    this.mid = [0.25 * x0 + 0.5 * cx + 0.25 * x1, 0.25 * y0 + 0.5 * cy + 0.25 * y1];
    this.labelOff = [nx * 16 * Math.sign(bend || 1), ny * 16 * Math.sign(bend || 1)];
    this.labelPos = null; // set by auto-layout to a free spot beside the line
    this.width = this.thin ? 2.4 : ARROW_W;
    // The head: a solid triangle (pointer lines keep a small open V). The line stops at the
    // head's base, so its round cap never pokes out past the tip.
    const end = pts[pts.length - 1];
    const headL = this.thin ? 13 : Math.min(22, Math.max(14, len * 0.3));
    let cut = pts.length - 1;
    while (cut > 1 && Math.hypot(end[0] - pts[cut - 1][0], end[1] - pts[cut - 1][1]) < headL * 0.75) cut--;
    const base = pts[Math.max(0, cut - 1)];
    const ang = Math.atan2(end[1] - base[1], end[0] - base[0]);
    this.headAt = { end, ang, L: headL };
    const linePts = this.thin ? pts : [...pts.slice(0, cut), [end[0] - Math.cos(ang) * headL * 0.6, end[1] - Math.sin(ang) * headL * 0.6]];
    const head = (a) => [end[0] - Math.cos(ang + a) * 13, end[1] - Math.sin(ang + a) * 13];
    this.line = sketchPath(linePts, this.seed, { wobble: this.thin ? 1.3 : 0.9 });
    this.head = [sketchPath([head(0.5), end, head(-0.5)], this.seed + 7, { wobble: 0.4, step: 5 })];
    this.box = {
      x: Math.min(...pts.map((p) => p[0])) - 14, y: Math.min(...pts.map((p) => p[1])) - 14,
    };
    this.box.w = Math.max(...pts.map((p) => p[0])) + 14 - this.box.x;
    this.box.h = Math.max(...pts.map((p) => p[1])) + 14 - this.box.y;
  }
  bounds() {
    if (!this.label) return { ...this.box };
    const l = this.labelRect();
    const x = Math.min(this.box.x, l.x), y = Math.min(this.box.y, l.y);
    return { x, y, w: Math.max(this.box.x + this.box.w, l.x + l.w) - x, h: Math.max(this.box.y + this.box.h, l.y + l.h) - y };
  }
  labelCenter() { return this.labelPos || [this.mid[0] + this.labelOff[0], this.mid[1] + this.labelOff[1]]; }
  labelSize() { return chipSize(this.label, ARROW_LABEL); }
  labelRect(c = this.labelCenter()) {
    const [w, h] = this.labelSize();
    return { x: c[0] - w / 2, y: c[1] - h / 2, w, h };
  }
  // Point and unit normal at t (0..1) along the curve.
  at(t) {
    const n = this.pts.length - 1;
    const i = Math.max(1, Math.min(n - 1, Math.round(t * n)));
    const [ax, ay] = this.pts[i - 1], [bx, by] = this.pts[i + 1];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    return { p: this.pts[i], n: [-(by - ay) / len, (bx - ax) / len] };
  }
  // For auto-layout: the line itself (skipping the very ends, which touch
  // the things it connects) plus the label.
  obstacleRects() {
    const r = polyRects(this.pts.slice(2, -2), 7);
    if (this.label) r.push(this.labelRect());
    return r;
  }
  draw(ctx) {
    if (this.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    const p = this.progress;
    // On the real screen (free) the line gets a dark and a light edge, to read on any page; on
    // the board's paper a light edge is enough.
    const stroke = (paths, k, width) => (this.free ? drawPaths2(ctx, paths, k, { color: this.color, width, edge: this.thin ? 0.7 : 1 })
      : drawPaths(ctx, paths, k, { color: this.color, width }));
    if (this.dashed) ctx.setLineDash(this.thin ? [7, 7] : [13, 10]);
    stroke([this.line], Math.min(1, p / 0.85), this.width);
    ctx.setLineDash([]);
    if (this.thin) { if (p > 0.85) stroke(this.head, (p - 0.85) / 0.15, this.width); }
    else if (p > 0.78) this.drawHead(ctx, (p - 0.78) / 0.22);
    if (this.label && p > 0.5) {
      const [lx, ly] = this.labelCenter();
      drawChip(ctx, this.label, lx, ly, { color: this.color, size: ARROW_LABEL, pop: (p - 0.5) / 0.4 });
    }
    ctx.restore();
  }
  // A solid head that pops in (grows past full size and settles) when the line arrives.
  drawHead(ctx, t) {
    const { end, ang, L } = this.headAt;
    const k = t >= 1 ? 1 : Math.max(0, 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2));
    const l = L * k, wd = L * 0.62 * k;
    const bx = end[0] - Math.cos(ang) * l, by = end[1] - Math.sin(ang) * l;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(end[0] + Math.cos(ang) * 1.5, end[1] + Math.sin(ang) * 1.5);
    ctx.lineTo(bx + nx * wd, by + ny * wd);
    ctx.lineTo(end[0] - Math.cos(ang) * l * 0.72, end[1] - Math.sin(ang) * l * 0.72);
    ctx.lineTo(bx - nx * wd, by - ny * wd);
    ctx.closePath();
    ctx.lineJoin = 'round';
    if (this.free) { ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(10, 12, 16, 0.42)'; ctx.stroke(); }
    ctx.lineWidth = 2.6; ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)'; ctx.stroke();
    ctx.fillStyle = this.color; ctx.fill();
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
const BOARD_LIMITS = { x0: -20, x1: 1020, y0: -20 };
export class Bubble {
  constructor(actor, text, size = 19) {
    this.actor = actor;
    this.text = String(text);
    this.size = size;
    this.shown = 0;
    this.alpha = 1;
    this.lines = null;
    this.offset = [0, 0]; // chosen by auto-layout so the bubble doesn't cover props
    this.wrapW = 250;
    this.at = null; // a fixed top-left (stage units) instead of above the head: a kit lesson's strip
  }
  layout(wrapFn) {
    this.lines = wrapFn(this.text, this.size, this.wrapW);
    this.bw = Math.max(...this.lines.map((l) => measure(l, this.size))) + 26;
    this.bh = this.lines.length * this.size * 1.2 + 18;
  }
  rect() {
    const [hx, hy] = this.actor.headPoint();
    if (this.at) return { x: this.at[0], y: this.at[1], w: this.bw, h: this.bh, tail: [hx + 4, hy - 13] };
    // Keep the bubble on the stage; the tail still points at the head.
    const [ox, oy] = this.offset;
    // Page mode's class-wide limits (the visible part of the page), else the board.
    const L = Bubble.limits || BOARD_LIMITS;
    const x = Math.max(L.x0, Math.min(L.x1 - this.bw, hx - this.bw / 2 + 30 + ox));
    const y = Math.max(L.y0, hy - this.bh - 34 + oy);
    return { x, y, w: this.bw, h: this.bh, tail: [hx + 4, hy - 13] };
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
    // The tail is a short wedge pointing at the speaker, from the edge that faces
    // them (auto-layout may put the bubble beside the head, not above it).
    const [hx, hy] = r.tail;
    const side = hy > r.y + r.h - 4 ? 'bottom' : hx < r.x ? 'left' : hx > r.x + r.w ? 'right' : 'bottom';
    const tip = (bx, by) => {
      // Short near the head; a bubble pushed far up (over a tall answer card) gets a long, thin
      // tail that still reaches its speaker, so it is clear who is talking.
      const d = Math.hypot(hx - bx, hy - by) || 1, dx = hx - bx, dy = hy - by, k0 = d > 110 ? Math.min(1, (d - 22) / d) : Math.min(1, 70 / d);
      // Beside his head the tail stops at its edge: it ran across his face (I-252).
      const k = side === 'bottom' ? k0 : Math.min(k0, Math.max(0.25, (d - 20) / d));
      return [bx + dx * k, by + dy * k];
    };
    const ty = Math.min(Math.max(hy, r.y + 14), r.y + r.h - 14);
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(r.x + rad, r.y);
      ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rad);
      if (side === 'right') {
        ctx.lineTo(r.x + r.w, ty - 7);
        ctx.lineTo(...tip(r.x + r.w, ty));
        ctx.lineTo(r.x + r.w, ty + 7);
      }
      ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, rad);
      if (side === 'bottom') {
        const tx = Math.min(Math.max(hx, r.x + 18), r.x + r.w - 18);
        ctx.lineTo(tx + 6, r.y + r.h);
        ctx.lineTo(...tip(tx - 1, r.y + r.h));
        ctx.lineTo(tx - 8, r.y + r.h);
      }
      ctx.arcTo(r.x, r.y + r.h, r.x, r.y, rad);
      if (side === 'left') {
        ctx.lineTo(r.x, ty + 7);
        ctx.lineTo(...tip(r.x, ty));
        ctx.lineTo(r.x, ty - 7);
      }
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

// --- Effects (short-lived, not addressable by id) ------------------------------

// Muzzle flash: a quick star of lines.
export class Flash {
  constructor(x, y, ang = 0) { Object.assign(this, { x, y, ang, t: 0, done: false }); }
  update(dt) { this.t += dt / 0.16; if (this.t >= 1) this.done = true; }
  bounds() { return { x: this.x - 30, y: this.y - 30, w: 60, h: 60 }; }
  draw(ctx) {
    const t = Math.min(1, this.t);
    ctx.save();
    ctx.globalAlpha *= 1 - t;
    ctx.strokeStyle = '#f59f00';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      const a = this.ang + i * 0.45;
      const r = (i === 0 ? 24 : 15) * (0.6 + t * 0.6);
      ctx.moveTo(this.x + Math.cos(a) * 4, this.y + Math.sin(a) * 4);
      ctx.lineTo(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r);
    }
    ctx.stroke();
    ctx.restore();
  }
}

// Something flying in a straight line with a fading trail (bullet, arrow, beam…).
export class Projectile {
  constructor(from, to, ms, style = 'bullet', color = INK) {
    Object.assign(this, { from, to, ms, style, color, t: 0, done: false });
    this.ang = Math.atan2(to[1] - from[1], to[0] - from[0]);
  }
  update(dt) { this.t += (dt * 1000) / this.ms; if (this.t >= 1.25) this.done = true; }
  pos(t) { return [this.from[0] + (this.to[0] - this.from[0]) * t, this.from[1] + (this.to[1] - this.from[1]) * t]; }
  bounds() {
    const xs = [this.from[0], this.to[0]], ys = [this.from[1], this.to[1]];
    return { x: Math.min(...xs) - 12, y: Math.min(...ys) - 12, w: Math.abs(xs[0] - xs[1]) + 24, h: Math.abs(ys[0] - ys[1]) + 24 };
  }
  draw(ctx) {
    const head = Math.min(1, this.t);
    const tail = Math.max(0, Math.min(1, this.t - (this.style === 'beam' ? 1 : 0.35)));
    const [hx, hy] = this.pos(head), [tx, ty] = this.pos(tail);
    ctx.save();
    ctx.lineCap = 'round';
    // trail
    const g = ctx.createLinearGradient(tx, ty, hx, hy);
    g.addColorStop(0, 'rgba(120,120,120,0)');
    g.addColorStop(1, this.style === 'beam' ? this.color : 'rgba(90,90,90,0.55)');
    ctx.strokeStyle = g;
    ctx.lineWidth = this.style === 'beam' ? 3 : 1.6;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
    if (this.t <= 1 && this.style !== 'beam') {
      ctx.translate(hx, hy);
      ctx.rotate(this.ang);
      ctx.strokeStyle = this.color;
      ctx.fillStyle = this.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (this.style === 'arrow') {
        ctx.moveTo(-26, 0); ctx.lineTo(0, 0); ctx.moveTo(-7, -4); ctx.lineTo(0, 0); ctx.lineTo(-7, 4);
        ctx.stroke();
      } else if (this.style === 'stone') {
        ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.ellipse(0, 0, 5, 2, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
}

// Impact: short lines bursting out from a point.
export class Burst {
  constructor(x, y, color = '#d1242f') { Object.assign(this, { x, y, color, t: 0, done: false }); }
  update(dt) { this.t += dt / 0.35; if (this.t >= 1) this.done = true; }
  bounds() { return { x: this.x - 40, y: this.y - 40, w: 80, h: 80 }; }
  draw(ctx) {
    const t = Math.min(1, this.t);
    ctx.save();
    ctx.globalAlpha *= 1 - t * t;
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.2;
      const r0 = 6 + t * 14, r1 = 12 + t * 26;
      ctx.moveTo(this.x + Math.cos(a) * r0, this.y + Math.sin(a) * r0);
      ctx.lineTo(this.x + Math.cos(a) * r1, this.y + Math.sin(a) * r1);
    }
    ctx.stroke();
    ctx.restore();
  }
}

// "!" above a stickman's head (surprise / shock).
export class Exclaim {
  constructor(actor, text = '!') { Object.assign(this, { actor, text, t: 0, done: false }); }
  update(dt) { this.t += dt / 1.1; if (this.t >= 1) this.done = true; }
  pos() {
    const t = this.actor;
    if (t.headPoint) { const [x, y] = t.headPoint(); return [x + 14, y - 30]; }
    return [t.x + 10, t.y - (t.h * t.scale) / 2 - 18];
  }
  bounds() { const [x, y] = this.pos(); return { x: x - 20, y: y - 26, w: 40, h: 46 }; }
  draw(ctx) {
    const [x, y] = this.pos();
    const pop = this.t < 0.15 ? 0.6 + (this.t / 0.15) * 0.6 : this.t < 0.25 ? 1.2 - ((this.t - 0.15) / 0.1) * 0.2 : 1;
    ctx.save();
    ctx.globalAlpha *= this.t > 0.8 ? 1 - (this.t - 0.8) / 0.2 : 1;
    ctx.translate(x, y);
    ctx.scale(pop, pop);
    drawText(ctx, this.text, 0, 0, { size: 34, color: '#d1242f' });
    ctx.restore();
  }
}

// Dust kicked up at the feet: landing, starting a run, skidding to a stop.
// side: -1 = only to the left, 1 = only to the right, 0 = both ways.
export class Dust {
  constructor(x, y, side = 0, n = 5, size = 1) {
    this.puffs = [];
    for (let i = 0; i < n; i++) {
      const dir = side || (i % 2 ? 1 : -1);
      this.puffs.push({ vx: dir * (40 + Math.random() * 70) * size, vy: -(10 + Math.random() * 30) * size, r: (3.5 + Math.random() * 3.5) * size, x: x + dir * 4, y: y - 2 });
    }
    Object.assign(this, { x, y, t: 0, done: false, size });
  }
  update(dt) {
    this.t += dt / 0.55;
    for (const p of this.puffs) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy *= 0.9; }
    if (this.t >= 1) this.done = true;
  }
  bounds() { const r = 60 * this.size; return { x: this.x - r, y: this.y - r * 0.6, w: r * 2, h: r * 0.8 }; }
  draw(ctx) {
    const t = Math.min(1, this.t);
    ctx.save();
    ctx.globalAlpha *= (1 - t) * 0.8;
    ctx.strokeStyle = '#8c959f';
    ctx.fillStyle = 'rgba(234, 238, 242, 0.9)';
    ctx.lineWidth = 1.3;
    for (const p of this.puffs) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.6 + t * 0.9), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Twinkling 4-point stars: "it clicked!", a match found, a value that changed.
export class Sparkle {
  constructor(x, y, { color = '#d4a72c', n = 5, r = 30 } = {}) {
    this.stars = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.8;
      const d = r * (0.55 + Math.random() * 0.6);
      this.stars.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.8, s: 3.5 + Math.random() * 4, delay: Math.random() * 0.3 });
    }
    Object.assign(this, { x, y, r, color, t: 0, done: false });
  }
  update(dt) { this.t += dt / 0.85; if (this.t >= 1) this.done = true; }
  bounds() { const r = this.r * 1.4 + 10; return { x: this.x - r, y: this.y - r, w: r * 2, h: r * 2 }; }
  draw(ctx) {
    ctx.save();
    ctx.fillStyle = this.color;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.5;
    for (const st of this.stars) {
      const k = Math.max(0, Math.min(1, (this.t - st.delay) / (1 - st.delay)));
      if (k <= 0) continue;
      const sc = Math.sin(k * Math.PI) * st.s; // grow, then shrink away
      ctx.save();
      ctx.translate(st.x, st.y - k * 8);
      ctx.rotate(k * 1.2);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rr = i % 2 ? sc * 0.32 : sc;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

// Speed streaks trailing a fast-moving thing (a thrown card, a flying icon).
export class SpeedTrail {
  constructor(target, ms = 600, color = INK) {
    Object.assign(this, { target, life: ms / 1000, color, pts: [], t: 0, done: false });
  }
  update(dt) {
    this.t += dt;
    const tg = this.target;
    if (this.t < this.life && tg) this.pts.push([tg.x, tg.y, this.t]);
    this.pts = this.pts.filter((p) => this.t - p[2] < 0.18);
    if (this.t >= this.life && !this.pts.length) this.done = true;
  }
  bounds() {
    if (!this.pts.length) return { x: 0, y: 0, w: 0, h: 0 };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of this.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { x: x0 - 16, y: y0 - 16, w: x1 - x0 + 32, h: y1 - y0 + 32 };
  }
  draw(ctx) {
    if (this.pts.length < 2) return;
    ctx.save();
    ctx.strokeStyle = this.color;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.6;
    const last = this.pts[this.pts.length - 1], first = this.pts[0];
    const dx = last[0] - first[0], dy = last[1] - first[1];
    const d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d;
    for (const off of [-7, 0, 7]) {
      ctx.globalAlpha = off ? 0.3 : 0.45;
      ctx.beginPath();
      this.pts.forEach(([x, y], i) => {
        const shrink = i / this.pts.length;
        const px = x + nx * off * shrink, py = y + ny * off * shrink;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      });
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Cartoon fight cloud: a jiggling ball of dust with fists, feet and stars poking out.
// Hides the actual clash (kid-friendly, no blood) while making it read as a fight.
export class Scuffle {
  constructor(x, y, w = 140, ms = 1400) {
    Object.assign(this, { x, y, w, life: ms / 1000, t: 0, done: false });
    this.puffs = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * Math.PI * 2, r: 0.55 + Math.random() * 0.35, s: 0.32 + Math.random() * 0.18 }));
  }
  update(dt) { this.t += dt; if (this.t >= this.life) this.done = true; }
  bounds() { const r = this.w * 0.9; return { x: this.x - r, y: this.y - r * 0.75, w: r * 2, h: r * 1.5 }; }
  draw(ctx) {
    const k = this.t / this.life;
    const grow = Math.min(1, k * 6) * (k > 0.85 ? 1 - (k - 0.85) / 0.15 : 1);
    if (grow <= 0) return;
    const R = (this.w / 2) * grow;
    const jig = (i) => Math.sin(this.t * 23 + i * 1.9) * 4;
    ctx.save();
    // Limbs and stars sticking out (drawn first, so the cloud overlaps their roots).
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = this.t * 3 + i * 1.05 + Math.sin(this.t * 9 + i) * 0.4;
      const x0 = this.x + Math.cos(a) * R * 0.7, y0 = this.y + Math.sin(a) * R * 0.55;
      const len = R * (0.45 + 0.25 * Math.abs(Math.sin(this.t * 13 + i)));
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len * 0.8); ctx.stroke();
      ctx.beginPath(); ctx.arc(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len * 0.8, 3.2, 0, Math.PI * 2); ctx.stroke(); // fist / foot
    }
    ctx.fillStyle = 'rgba(250, 248, 242, 0.97)';
    ctx.strokeStyle = 'rgba(31,35,40,0.8)';
    ctx.lineWidth = 2;
    for (const [i, p] of this.puffs.entries()) {
      ctx.beginPath();
      ctx.arc(this.x + Math.cos(p.a) * R * p.r + jig(i), this.y + Math.sin(p.a) * R * p.r * 0.7 + jig(i + 4), R * p.s + 6, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(this.x, this.y, R * 0.55, 0, Math.PI * 2); ctx.fill();
    // Stars popping out of the top.
    ctx.fillStyle = '#d4a72c';
    for (let i = 0; i < 3; i++) {
      const sx = this.x + (i - 1) * R * 0.6, sy = this.y - R * 0.75 - Math.abs(Math.sin(this.t * 7 + i * 2)) * 10;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(this.t * 4 + i);
      ctx.beginPath();
      for (let j = 0; j < 10; j++) { const rr = j % 2 ? 2.4 : 6; ctx.lineTo(Math.cos((j / 10) * Math.PI * 2) * rr, Math.sin((j / 10) * Math.PI * 2) * rr); }
      ctx.closePath(); ctx.fill(); ctx.restore();
    }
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
