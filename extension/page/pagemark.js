// A mark on the page's REAL words (page mode): highlighter, underline, circle or box,
// drawn on the overlay exactly over the words' line boxes. It is a normal "thing" for
// the engine (bounds, centre, obstacle), so the stickman can point at it, arrows can go
// to it, things can be placed next to it, and a copy of the words can be plucked off it.
// The page itself is never changed.

import { sketchPath, drawPaths, circlePoints, rectPoints, hashSeed } from '../shared/engine/sketch.js';
import { PageText } from './pagetext.js';

const STYLE_COLOR = {
  highlight: 'rgba(255, 208, 0, 0.42)',
  underline: '#e0662a',
  circle: '#d1242f',
  box: '#2f6fdb',
};
export const MARK_STYLES = Object.keys(STYLE_COLOR);

export class PageMark {
  constructor({ id, range, text, style, stage, block, color }) {
    this.kind = 'pagemark';
    this.id = id;
    this.range = range;
    this.text = text;
    this.label = text;
    this.block = block || null;
    this.stage = stage;
    this.style = MARK_STYLES.includes(style) ? style : 'highlight';
    this.color = color || null;
    this.alpha = 1;
    this.scale = 1; // the engine "pulses" things through scale: here it makes the words glow
    this.progress = 1;
    this.flash = 0;
    this.lifted = false; // a copy was plucked off: a dashed outline stays on the original
    this.holder = null;
    this.rot = 0;
    this.seed = hashSeed(id);
    this._frame = -1;
  }

  // Line boxes of the words in stage units (recomputed once per frame: the page may
  // reflow, or the words may sit in a scrolling box of their own).
  rects() {
    const st = this.stage;
    if (this._frame === st.frameNo && this._rects) return this._rects;
    const s = st.ps, sx = window.scrollX, sy = window.scrollY;
    let rs = [];
    try { rs = PageText.lineRects(this.range); } catch {}
    this._rects = rs.map((r) => ({ x: (r.left + sx) / s, y: (r.top + sy) / s, w: (r.right - r.left) / s, h: (r.bottom - r.top) / s }));
    if (!this._rects.length && this._last) this._rects = this._last; // detached: keep the last place
    this._last = this._rects;
    this._frame = st.frameNo;
    return this._rects;
  }

  bounds() {
    const rs = this.rects();
    if (!rs.length) return { x: 0, y: 0, w: 0, h: 0 };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rs) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  bodyBounds() { return this.bounds(); }
  // The words being explained must never be covered: a heavy obstacle for the layout.
  obstacleRects() { return this.rects().map((r) => ({ x: r.x - 4, y: r.y - 3, w: r.w + 8, h: r.h + 6, weight: 3 })); }

  get x() { const b = this.bounds(); return b.x + b.w / 2; }
  set x(_) {} // a page mark can't be moved (the words stay where they are)
  get y() { const b = this.bounds(); return b.y + b.h / 2; }
  set y(_) {}
  get w() { return this.bounds().w; }
  get h() { return this.bounds().h; }

  // The words' font size on the page (px), so a plucked copy starts at the same size.
  fontPx() {
    try {
      const n = this.range.startContainer;
      const el = n.nodeType === 1 ? n : n.parentElement;
      return parseFloat(getComputedStyle(el).fontSize) || 16;
    } catch { return 16; }
  }

  paths() {
    const rs = this.rects();
    const key = `${this.style}|${rs.map((r) => `${r.x | 0},${r.y | 0},${r.w | 0},${r.h | 0}`).join(';')}`;
    if (key === this._pathKey) return this._paths;
    this._pathKey = key;
    const b = this.bounds();
    let paths;
    if (this.style === 'underline') {
      paths = rs.map((r, i) => sketchPath([[r.x - 2, r.y + r.h + 1], [r.x + r.w + 2, r.y + r.h]], this.seed + i, { wobble: 1 }));
    } else if (this.style === 'circle') {
      paths = [sketchPath(circlePoints(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 + 12, b.h / 2 + 9, 32), this.seed, { wobble: 1.6 })];
    } else if (this.style === 'box') {
      paths = [sketchPath(rectPoints(b.x - 5, b.y - 4, b.w + 10, b.h + 8), this.seed, { wobble: 1 })];
    } else {
      paths = rs.map((r, i) => sketchPath([[r.x - 3, r.y + r.h * 0.55], [r.x + r.w + 3, r.y + r.h * 0.5]], this.seed + i, { wobble: 1.2 }));
    }
    this._paths = paths;
    return paths;
  }

  draw(ctx) {
    if (this.alpha <= 0.01) return;
    const rs = this.rects();
    if (!rs.length) return;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    // Glow while it is being talked about / pointed at.
    const glow = Math.max(this.flash, Math.min(1, (this.scale - 1) / 0.14));
    if (glow > 0.01) {
      ctx.fillStyle = `rgba(255, 214, 10, ${0.28 * glow})`;
      for (const r of rs) { ctx.beginPath(); ctx.roundRect(r.x - 5 * glow, r.y - 4 * glow, r.w + 10 * glow, r.h + 8 * glow, 6); ctx.fill(); }
    }
    if (this.lifted) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(87, 96, 106, 0.8)';
      ctx.lineWidth = 1.4;
      for (const r of rs) { ctx.beginPath(); ctx.roundRect(r.x - 3, r.y - 2, r.w + 6, r.h + 4, 4); ctx.stroke(); }
      ctx.restore();
    }
    const hl = this.style === 'highlight';
    const h = rs.reduce((m, r) => Math.max(m, r.h), 0);
    drawPaths(ctx, this.paths(), this.progress, {
      color: this.color || STYLE_COLOR[this.style],
      width: hl ? h * 0.85 : 2.6,
      halo: !hl,
    });
    ctx.restore();
  }
}
