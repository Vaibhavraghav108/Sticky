// Hand-drawn marks on the document: highlight, underline, circle, margin note and a
// little pointer arrow. They are SVG inside each page's container, so they scroll
// with the page. Same wobbly look as the board (sketchPath), drawn in with a
// stroke-dashoffset animation.

import { sketchPath, circlePoints, hashSeed, wrap, FONT, INK } from '../renderer/engine/sketch.js';
import { unionRect } from './quote.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs = {}) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
const d = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');

const NOTE_W = 104;     // fits in the page gutter (GUTTER in doc.js is 110)
const NOTE_FONT = 15;

export class Marks {
  /** @param {import('./doc.js').PdfDoc} doc */
  constructor(doc) {
    this.doc = doc;
    this.items = [];          // { page, node }
    this.noteBottom = new Map(); // page → lowest note edge, so notes don't overlap
    this.n = 0;
    this.pointerNode = null;
  }

  get tween() { return this.doc.tween; }

  clear() {
    for (const { node } of this.items) node.remove();
    this.items = [];
    this.noteBottom.clear();
    this.pointerNode = null;
  }

  _add(page, node) {
    this.doc.svg(page)?.append(node);
    this.items.push({ page, node });
    return node;
  }

  // Draw a list of <path>s one after another (progress 0..1 across all of them).
  async _draw(paths, ms) {
    const lens = paths.map((p) => p.getTotalLength() || 1);
    const total = lens.reduce((a, b) => a + b, 0) || 1;
    paths.forEach((p, i) => { p.style.strokeDasharray = `${lens[i]}`; p.style.strokeDashoffset = `${lens[i]}`; });
    await this.tween(ms, (k) => {
      let used = k * total;
      paths.forEach((p, i) => {
        const part = Math.max(0, Math.min(1, used / lens[i]));
        p.style.strokeDashoffset = `${lens[i] * (1 - part)}`;
        used -= lens[i];
      });
    });
    paths.forEach((p) => { p.style.strokeDasharray = 'none'; p.style.strokeDashoffset = '0'; });
  }

  // Translucent yellow marker band over each line of the quote.
  async highlight(page, rects, { color = 'rgba(255, 214, 0, 0.45)' } = {}) {
    const g = this._add(page, el('g'));
    const paths = rects.map((r) => {
      const seed = hashSeed(`hl${this.n++}`);
      const cy = r.y + r.h * 0.55;
      const sp = sketchPath([[r.x - 2, cy], [r.x + r.w + 2, cy]], seed, { wobble: 0.9 });
      const p = el('path', { d: d(sp.pts), fill: 'none', stroke: color, 'stroke-width': (r.h * 0.9).toFixed(1), 'stroke-linecap': 'butt', 'stroke-linejoin': 'round' });
      p.style.mixBlendMode = 'multiply'; // the text stays readable through the band
      g.append(p);
      return p;
    });
    await this._draw(paths, 350 + rects.length * 250);
  }

  // Wobbly blue line under each line of the quote.
  async underline(page, rects, { color = '#2f6fdb' } = {}) {
    const g = this._add(page, el('g'));
    const paths = rects.map((r) => {
      const y = r.y + r.h * 0.97;
      const sp = sketchPath([[r.x - 1, y], [r.x + r.w + 1, y + 1]], hashSeed(`ul${this.n++}`), { wobble: 1.3 });
      const p = el('path', { d: d(sp.pts), fill: 'none', stroke: color, 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      g.append(p);
      return p;
    });
    await this._draw(paths, 300 + rects.length * 250);
  }

  // A pen loop around the whole quote.
  async circle(page, rects, { color = '#c62f4a' } = {}) {
    const u = unionRect(rects);
    if (!u) return;
    const cx = u.x + u.w / 2, cy = u.y + u.h / 2;
    // Tight: the loop must not reach the neighbouring words (a 14px margin looked 2 characters off).
    const rx = u.w / 2 * 1.08 + 5, ry = u.h / 2 * 1.5 + 3;
    const sp = sketchPath(circlePoints(cx, cy, rx, ry, 40), hashSeed(`ci${this.n++}`), { wobble: 1.8, step: 7 });
    const p = el('path', { d: d(sp.pts), fill: 'none', stroke: color, 'stroke-width': 2.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    this._add(page, p);
    await this._draw([p], 650);
  }

  // A paper sticky note in the right gutter, with a short tail line to the quote.
  async note(page, rects, text) {
    const u = unionRect(rects);
    const size = this.doc.pageSize(page);
    if (!u || !size) return;
    const lines = wrap(String(text || '').slice(0, 140), NOTE_FONT, NOTE_W - 16);
    const h = lines.length * NOTE_FONT * 1.15 + 16;
    const x = size.w + 8;
    // Keep notes from stacking on each other.
    let y = Math.max(4, u.y - 4);
    y = Math.max(y, (this.noteBottom.get(page) || -Infinity) + 6);
    this.noteBottom.set(page, y + h);

    const g = this._add(page, el('g'));
    g.style.opacity = '0';
    // Leader line: out under the last line of the quote (in the gap below it, never through the
    // text), along to the page edge, then up/down to the note.
    const last = rects[rects.length - 1];
    const gy = last.y + last.h + 3;
    const tail = sketchPath([[last.x + last.w + 2, gy], [size.w + 2, gy], [x + 2, Math.min(y + 14, y + h - 4)]], hashSeed(`nt${this.n++}`), { wobble: 0.8 });
    const tp = el('path', { d: d(tail.pts), fill: 'none', stroke: INK, 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-dasharray': '5 4' });
    g.append(tp);
    const rot = ((hashSeed(text) % 5) - 2) * 0.8; // a slightly crooked sticky note
    const card = el('g', { transform: `rotate(${rot} ${x} ${y})` });
    card.append(
      el('rect', { x, y, width: NOTE_W, height: h, rx: 3, fill: '#fff3a8', stroke: INK, 'stroke-width': 1.4 }),
    );
    const t = el('text', { x: x + 8, y: y + 8 + NOTE_FONT * 0.85, 'font-family': FONT, 'font-size': NOTE_FONT, fill: INK });
    lines.forEach((ln, i) => {
      const s = el('tspan', { x: x + 8, dy: i ? NOTE_FONT * 1.15 : 0 });
      s.textContent = ln;
      t.append(s);
    });
    card.append(t);
    g.append(card);
    await this.tween(260, (k) => { g.style.opacity = String(k); });
    g.style.opacity = '1';
  }

  // A short curved orange arrow that never crosses text. Quote at the start of its line: it
  // comes in from the empty margin. Mid-line quote: it comes from above-left through the thin
  // gap above the line and ends just above the first character.
  async pointer(page, rect, textLeft) {
    this.pointerNode?.remove();
    const atStart = rect.x - textLeft < 14;
    let S, C, E;
    if (atStart) {
      const cy = rect.y + rect.h * 0.55;
      E = [rect.x - 5, cy]; S = [rect.x - 40, cy - 14]; C = [rect.x - 24, cy - 16];
    } else {
      E = [rect.x + 2, rect.y - 2]; S = [rect.x - 34, rect.y - 7]; C = [rect.x - 14, rect.y - 12];
    }
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, u = 1 - t;
      pts.push([u * u * S[0] + 2 * u * t * C[0] + t * t * E[0], u * u * S[1] + 2 * u * t * C[1] + t * t * E[1]]);
    }
    const sp = sketchPath(pts, hashSeed(`pt${this.n++}`), { wobble: 0.4, step: 4 });
    const ang = Math.atan2(E[1] - pts[11][1], E[0] - pts[11][0]);
    const hd = (da) => [E[0] - Math.cos(ang + da) * 8, E[1] - Math.sin(ang + da) * 8];
    const [h1, h2] = [hd(0.5), hd(-0.5)];
    const g = el('g');
    const stroke = { fill: 'none', stroke: '#e0662a', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    const shaft = el('path', { d: d(sp.pts), ...stroke });
    const head = el('path', { d: `M${h1[0]} ${h1[1]} L${E[0]} ${E[1]} L${h2[0]} ${h2[1]}`, ...stroke });
    g.append(shaft, head);
    this.doc.svg(page)?.append(g);
    this.pointerNode = g;
    this.items.push({ page, node: g });
    await this._draw([shaft, head], 300);
  }

  clearPointer() {
    this.pointerNode?.remove();
    this.pointerNode = null;
  }
}
