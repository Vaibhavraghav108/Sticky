// The stage in page mode: no whiteboard. The canvas covers the browser window (over the
// page, never catching the mouse) and stage units are PAGE units: a point stays glued to
// the same spot of the page, so when the page scrolls, everything drawn next to a
// paragraph scrolls with it. Only the stickman "me" rides along with the window, so it
// is always on screen. Scale: ~0.7–0.95 px per unit, so the stickman is ~85–110 px tall.

import { Stage } from '../shared/engine/stage.js';
import { setLayoutBounds } from '../shared/engine/layout.js';
import { Bubble } from '../shared/engine/props.js';

const TITLE_STRIP = 58; // px at the top of the window kept for scene titles
const PAPER = 'rgba(255, 253, 246, 0.93)';
const BACKED = new Set(['label', 'icon', 'box', 'table', 'bars', 'grid', 'title']);

export class PageStage extends Stage {
  constructor(canvas, opts = {}) {
    super(canvas, opts);
    this.pageText = opts.pageText || null;
    this.frameNo = 0;
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    // clientWidth: the window without its scrollbar.
    this.W = document.documentElement.clientWidth || window.innerWidth;
    this.H = window.innerHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.canvas.style.width = `${this.W}px`;
    this.canvas.style.height = `${this.H}px`;
    this.dpr = dpr;
    this.ps = Math.max(0.8, Math.min(1, this.H / 820));
    this._textAt = 0;
    this.applyCam();
  }

  // Stops for good when page mode is closed.
  schedule() { if (!this.dead) super.schedule(); }

  // Called every frame: follow the page's scroll position.
  applyCam() {
    const s = this.ps;
    this.s = s;
    this.ox = -window.scrollX;
    this.oy = -window.scrollY;
    // Scene titles are fixed at the top centre of the window (board units = 1000 wide).
    this.bs = s;
    this.bx = this.W / 2 - 500 * s;
    this.by = 4;
    const v = this.view();
    if (this._view && (v.x !== this._view.x || v.y !== this._view.y)) {
      const dx = v.x - this._view.x, dy = v.y - this._view.y;
      for (const a of this.actors.values()) if (a.rides) { a.x += dx; a.y += dy; }
    }
    this._view = v;
    setLayoutBounds({ x0: v.x + 10, y0: v.y + TITLE_STRIP / s, x1: v.x + v.w - 10, y1: v.y + v.h - 8 });
    Bubble.limits = { x0: v.x + 4, x1: v.x + v.w - 4, y0: v.y + 4 };
  }

  // The visible part of the page, in stage units.
  view() {
    const s = this.ps || 1;
    return { x: window.scrollX / s, y: window.scrollY / s, w: this.W / s, h: this.H / s };
  }

  updateCamera() { this.applyCam(); }
  camIdentity() { return true; }
  camMoving() { return false; }
  async camHome() { this.camOn = false; this.camGoal = null; this.focus.clear(); }
  // Bottom corner of the window, on the side the stickman last worked on (so it never
  // has to walk across the text to get home).
  homePoint() { return this.toStage(this.homeSide < 0 ? 56 : this.W - 56, this.H - 10); }
  inView(b, margin = 0) {
    const v = this.view();
    return b.x + b.w > v.x - margin && b.x < v.x + v.w + margin && b.y + b.h > v.y - margin && b.y < v.y + v.h + margin;
  }

  // Where the page's own text and pictures are (stage units). Things placed by the
  // engine avoid them (weight < 1: still allowed when there's no other room).
  // textWeight is raised while a loose card is placed: a card on top of the article's
  // words hides them (seen: a plucked "memory cells" card landed on the line above).
  extraObstacles() {
    if (!this.pageText) return [];
    const now = performance.now();
    if (!this._text || now - this._textAt > 400) {
      const s = this.ps;
      this._text = this.pageText.clientRects().map((r) => ({
        rect: { x: (r.left + window.scrollX) / s, y: (r.top + window.scrollY) / s, w: r.width / s, h: r.height / s },
        owner: null,
      }));
      this._textAt = now;
    }
    const weight = this.textWeight || 0.35;
    return this._text.map((o) => ({ ...o, weight }));
  }

  // Same as the desktop stage minus the whiteboard, plus a paper card behind loose
  // props so they read over the page's text, and a paper strip behind scene titles.
  draw() {
    this.frameNo++;
    const { ctx, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    let sx = 0, sy = 0;
    if (this.shakeT > 0) {
      this.shakeT -= 1 / 60;
      const k = Math.max(0, this.shakeT / (this.shakeDur || 1)) * (this.shakeAmp || 4);
      sx = (Math.random() * 2 - 1) * k;
      sy = (Math.random() * 2 - 1) * k;
    }
    const camera = () => { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.translate(this.ox + sx, this.oy + sy); ctx.scale(this.s, this.s); };
    const board = () => { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.translate(this.bx + sx, this.by + sy); ctx.scale(this.bs, this.bs); };
    camera();
    const loose = [...this.props.values()].filter((p) => !p.holder);
    const v = this.view();
    const visible = (p) => { const b = p.bounds(); return b.x + b.w > v.x - 200 && b.x < v.x + v.w + 200 && b.y + b.h > v.y - 200 && b.y < v.y + v.h + 200; };
    // Marks on the page's words first (under everything else).
    for (const p of loose) if (p.kind === 'pagemark' && visible(p)) p.draw(ctx);
    for (const p of loose) if (p.kind === 'mark' && p.style === 'highlight') p.draw(ctx);
    for (const p of loose) {
      if (!BACKED.has(p.kind) || p.kind === 'title' || p.pending || p.alpha <= 0.02 || !visible(p)) continue;
      const b = p.bounds();
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.alpha) * Math.min(1, (p.progress ?? 1) * 3) * 0.95;
      ctx.fillStyle = PAPER;
      ctx.beginPath();
      ctx.roundRect(b.x - 6, b.y - 5, b.w + 12, b.h + 10, 10);
      ctx.fill();
      ctx.restore();
    }
    for (const p of loose) {
      if (p.kind === 'pagemark' || p.kind === 'title' || (p.kind === 'mark' && p.style === 'highlight')) continue;
      p.draw(ctx);
    }
    // A soft shadow under each stickman: it stands ON the page, even mid-page in a margin.
    for (const a of this.actors.values()) {
      if (a.scale < 0.3 || a.alpha < 0.1 || a.bodyRot) continue;
      ctx.save();
      ctx.globalAlpha = 0.13 * a.alpha * Math.max(0.3, 1 + (a.yOff || 0) / 60);
      ctx.fillStyle = '#1f2328';
      ctx.beginPath();
      ctx.ellipse(a.x, a.y + 1, 19 * a.scale, 3.6 * a.scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (const a of this.actors.values()) a.draw(ctx);
    for (const a of this.actors.values()) if (a.held) a.held.draw(ctx);
    for (const e of this.effects) e.draw(ctx);
    for (const b of this.bubbles) b.draw(ctx);
    board();
    for (const p of loose) {
      if (p.kind !== 'title' || p.alpha <= 0.02) continue;
      const b = p.bounds();
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = PAPER;
      ctx.strokeStyle = 'rgba(31,35,40,0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(b.x - 14, b.y - 6, b.w + 28, b.h + 14, 14);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      p.draw(ctx);
    }
    this.onDrawn?.();
  }

  // Nothing to report: the overlay never catches the mouse (only the small hit area
  // over the stickman does, positioned by main.js).
  reportHitRects() {}
}
