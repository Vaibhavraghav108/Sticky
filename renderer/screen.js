// Screen mode on the desktop (replaces the browser extension's page mode).
//
// The user's screen (or a part they circled) went to Claude as a screenshot. Claude answers
// with the usual board script plus a few screen actions:
//   mark id box="x0,y0,x1,y1" [style=box|circle|underline|highlight] [label]   (screenshot px)
//   point who=me at=<mark>|px:x,y      (a dotted line runs from its hand to the spot)
//   arrow from=<board thing> to=<mark>, draw points="px:x,y px:x,y ..."
// The marks are drawn on the overlay over the real screen (the overlay covers the work area),
// so they sit exactly on the thing Claude saw. They are "free" props: drawn outside the board's
// clip, and on Linux only their outline is part of the click region (clicks still reach the app).
//
// Also here: pictures Claude draws itself (brain/picture.js), as an SVG card on the board.

import { Runner } from './engine/runner.js';
import { Arrow, Doodle, Bubble } from './engine/props.js';
import { setLayoutBounds, obstacles, bubbleOffset } from './engine/layout.js';
import { sketchPath, drawPaths, drawText, circlePoints, rectPoints, measure, hashSeed, INK } from './engine/sketch.js';
import { ease } from './engine/clock.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const MARK_COLOR = '#e8590c';
const LABEL_PX = 16; // mark labels, screen px (readable at any board scale)
const STYLE_WORDS = { highlight: 'highlight', hl: 'highlight', marker: 'highlight', underline: 'underline', line: 'underline', circle: 'circle', ring: 'circle', oval: 'circle', box: 'box', frame: 'box', square: 'box', rect: 'box', loop: 'loop' };

// A mark on the real screen. Its place is kept in SCREEN pixels (overlay CSS px) and turned
// into stage units every time it is asked, so it never moves when the board's camera zooms.
export class ScreenMark {
  constructor({ id, stage, rect, style = 'box', label = '', loop = null, hidden = false }) {
    this.kind = 'screenmark';
    this.id = id;
    this.stage = stage;
    this.rect = rect;           // { x, y, w, h } screen px
    this.style = style;
    this.label = String(label || '').slice(0, 40);
    this.loop = loop;           // the user's drawn loop (screen px points), style 'loop'
    this.hidden = hidden;       // an anchor for px:x,y (pointed at, not drawn)
    this.free = true;           // drawn outside the board
    // Under the board, a mark is an obstacle: the board's own things are placed around it
    // (the board has a see-through window there, stage.boardHoles). Anchors never block.
    this.noBlock = hidden;
    this.alpha = 1;
    this.progress = 1;
    this.holder = null;
    this.scale = 1;
    this.rot = 0;
    this.glowUntil = 0;
    this.seed = hashSeed(id);
  }
  toStage(x, y) { return this.stage.toStage(x, y); }
  bounds() {
    const [x0, y0] = this.toStage(this.rect.x, this.rect.y);
    const [x1, y1] = this.toStage(this.rect.x + this.rect.w, this.rect.y + this.rect.h);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  bodyBounds() { return this.bounds(); }
  // Linux click region: just the outline strips (and the label), so the app under the box
  // still gets its clicks during a lesson.
  screenRects() {
    if (this.hidden || this.alpha <= 0.02) return [];
    if (this.underBoard && this.stage.boardOpaque && this.stage.backdrop.alpha > 0.3) return [];
    const { x, y, w, h } = this.rect, t = 16;
    const out = [
      { x: x - t, y: y - t, width: w + 2 * t, height: 2 * t },
      { x: x - t, y: y + h - t, width: w + 2 * t, height: 2 * t },
      { x: x - t, y: y - t, width: 2 * t, height: h + 2 * t },
      { x: x + w - t, y: y - t, width: 2 * t, height: h + 2 * t },
    ];
    if (this.style === 'circle' || this.style === 'loop') out.push({ x: x - w * 0.12 - t, y: y - h * 0.12 - t, width: w * 1.24 + 2 * t, height: h * 1.24 + 2 * t });
    if (this.label && this.labelRect) { const r = this.labelRect; out.push({ x: r.x - 6, y: r.y - 6, width: r.w + 12, height: r.h + 12 }); }
    return out;
  }
  glow(ms = 2400) { this.glowUntil = performance.now() + ms; }
  draw(ctx) {
    if (this.hidden || this.alpha <= 0) return;
    if (this.underBoard && this.stage.boardOpaque && this.stage.backdrop.alpha > 0.3) return; // under the board's sheet
    const b = this.bounds();
    const s = this.stage.s || 1;
    const pad = 5 / s;
    const x = b.x - pad, y = b.y - pad, w = b.w + 2 * pad, h = b.h + 2 * pad;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    const glowing = performance.now() < this.glowUntil && this.style !== 'loop';
    if (glowing) {
      const k = 0.5 + 0.5 * Math.sin(performance.now() / 160);
      ctx.save();
      ctx.shadowColor = 'rgba(255, 196, 0, 0.95)';
      ctx.shadowBlur = (12 + 10 * k) * (1 / s);
      ctx.fillStyle = 'rgba(255, 214, 10, 0.16)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8 / s);
      ctx.fill();
      ctx.restore();
    }
    // Paths are made in stage units now (the camera may have moved since the last frame).
    let paths, width = 3.2 / Math.max(0.6, s), color = MARK_COLOR, halo = true;
    if (this.style === 'loop' && this.loop?.length > 2) {
      const pts = this.loop.map(([px, py]) => this.toStage(px, py));
      paths = [sketchPath(pts, this.seed, { wobble: 0.6, closed: true })];
      color = '#f08c00';
      // A soft glow on the loop's line only (the user's own circle), pulsing while it is pointed
      // at. No tint inside: it muddied the circled text (tester, 2026-12-01).
      const k = performance.now() < this.glowUntil ? 0.5 + 0.5 * Math.sin(performance.now() / 160) : 0;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 196, 0, ${0.35 + 0.3 * k})`;
      ctx.lineWidth = 6 / s;
      ctx.shadowColor = 'rgba(255, 196, 0, 0.9)';
      ctx.shadowBlur = (8 + 10 * k) / s;
      ctx.beginPath();
      pts.forEach(([x2, y2], i) => (i ? ctx.lineTo(x2, y2) : ctx.moveTo(x2, y2)));
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    } else if (this.style === 'circle') {
      paths = [sketchPath(circlePoints(x + w / 2, y + h / 2, w / 2 + 10 / s, h / 2 + 9 / s, 34), this.seed, { wobble: 1.6 })];
    } else if (this.style === 'underline') {
      paths = [sketchPath([[x, y + h + 2 / s], [x + w, y + h]], this.seed, { wobble: 1.2 })];
    } else if (this.style === 'highlight') {
      paths = [sketchPath([[x, y + h / 2], [x + w, y + h / 2 - 1]], this.seed, { wobble: 1 })];
      width = Math.max(10, h); color = 'rgba(255, 214, 10, 0.42)'; halo = false;
    } else {
      paths = [sketchPath([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y + 2 / s]], this.seed, { wobble: 1.3 })];
    }
    drawPaths(ctx, paths, this.progress, { color, width, halo });
    if (this.label && this.labelRect && this.progress > 0.6) this.drawLabel(ctx, s, Math.min(1, (this.progress - 0.6) / 0.4));
    ctx.restore();
  }
  // The label is a small paper tag (screen px in labelRect, set by ScreenRunner.placeMarkLabel):
  // outside the circled part when there is room, with a thin line to the mark, so it never sits
  // on the words being explained (tester, 2026-12-01).
  drawLabel(ctx, s, a) {
    const r = this.labelRect;
    const [x0, y0] = this.toStage(r.x, r.y), [x1, y1] = this.toStage(r.x + r.w, r.y + r.h);
    ctx.save();
    ctx.globalAlpha *= a;
    if (r.lead) {
      const [lx, ly] = this.toStage(...r.lead[0]), [mx, my] = this.toStage(...r.lead[1]);
      ctx.strokeStyle = MARK_COLOR; ctx.lineWidth = 1.6 / s; ctx.setLineDash([4 / s, 4 / s]);
      ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(mx, my); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.fillStyle = '#fffdf6'; ctx.strokeStyle = MARK_COLOR; ctx.lineWidth = 1.5 / s;
    ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 6 / s;
    ctx.beginPath(); ctx.roundRect(x0, y0, x1 - x0, y1 - y0, 7 / s); ctx.fill(); ctx.shadowColor = 'transparent'; ctx.stroke();
    drawText(ctx, this.label, x0 + 8 / s, (y0 + y1) / 2 + 1 / s, { size: LABEL_PX / s, align: 'left', color: '#a3360a', halo: false });
    ctx.restore();
  }
}

// ------------------------------------------------------------------------------------
// A note card (quick answers, owner 2026-12-01): a few short items on a sticky note next to the
// stickman, e.g. "Piper: free, works offline; ElevenLabs: most natural, paid". Items type in one
// after another; `pick` sweeps a marker over one and ticks it. Off the board it is a free prop
// (drawn on the real screen); on an open board it is placed like any board thing.
const NOTE_TITLE = 22, NOTE_ITEM = 19, NOTE_LH = 25, NOTE_PAD = 16, NOTE_MAXW = 300;
const NOTE_ACCENT = '#2f6fdb';
export function parseNoteItems(v) {
  let parts = String(v ?? '').split(/\s*[;|\n]\s*/).map((t) => t.trim()).filter(Boolean);
  // "Piper, ElevenLabs, Coqui": commas split only when no item has a "name: what" part.
  if (parts.length === 1 && !parts[0].includes(':') && parts[0].includes(',')) parts = parts[0].split(/\s*,\s*/).filter(Boolean);
  return parts.slice(0, 6).map((t) => {
    // "name: words" or "name – words" (a dash with spaces round it); never split code like "n -= v".
    const m = t.match(/^([^:]{1,40}?):\s+(.+)$/) || t.match(/^(.{1,40}?)\s+[–—-]\s+(.+)$/);
    return m ? { name: m[1].trim().slice(0, 40), rest: m[2].trim().slice(0, 90) } : { name: t.slice(0, 60), rest: '' };
  });
}
export class NoteCard {
  constructor({ id, title = '', items = [] }) {
    this.kind = 'note';
    this.id = id;
    this.title = String(title || '').slice(0, 40);
    this.entries = items;
    this.x = 0; this.y = 0;
    this.alpha = 1; this.scale = 1; this.progress = 1; this.rot = -0.022;
    this.holder = null;
    this.shown = items.length;   // items typed in so far (fractional while typing)
    this.pick = -1;              // the marked item
    this.pickK = 0;              // marker sweep 0..1
    this.seed = hashSeed(id);
    this.label = this.title;
    this.text = items.map((it) => `${it.name} ${it.rest}`).join(' '); // "show every sentence" finds it by its words
    this.layout();
  }
  // Lines per item: the name (blue) then its words, wrapped to the card.
  layout() {
    const lines = [];
    let w = this.title ? measure(this.title, NOTE_TITLE) : 0;
    this.entries.forEach((it, i) => {
      const head = it.rest ? `${it.name}: ` : it.name;
      const hw = measure(head, NOTE_ITEM);
      const words = it.rest ? it.rest.split(/\s+/) : [];
      let line = '', first = true, out = [];
      const room = () => NOTE_MAXW - 18 - (first ? hw : 0);
      // A word longer than a line (a URL, code) is cut into pieces that fit.
      const pieces = [];
      for (const wd of words) {
        let rest = wd;
        while (measure(rest, NOTE_ITEM) > NOTE_MAXW - 30 && rest.length > 4) {
          let k = rest.length - 1;
          while (k > 2 && measure(rest.slice(0, k), NOTE_ITEM) > NOTE_MAXW - 30) k--;
          pieces.push(rest.slice(0, k));
          rest = rest.slice(k);
        }
        pieces.push(rest);
      }
      for (const wd of pieces) {
        const t = line ? `${line} ${wd}` : wd;
        if (measure(t, NOTE_ITEM) > room() && line) { out.push({ text: line, first }); first = false; line = wd; } else line = t;
      }
      if (line || first) out.push({ text: line, first });
      out = out.slice(0, 4);
      for (const l of out) {
        const lw = 18 + (l.first ? hw : 0) + measure(l.text, NOTE_ITEM);
        w = Math.max(w, lw);
        lines.push({ item: i, head: l.first ? head : '', text: l.text, hw: l.first ? hw : 0 });
      }
    });
    this.lines = lines;
    this.w = Math.min(NOTE_MAXW, Math.max(150, w)) + NOTE_PAD * 2;
    this.titleH = this.title ? NOTE_TITLE + 14 : 0;
    this.h = NOTE_PAD * 2 + this.titleH + lines.length * NOTE_LH + (this.entries.length - 1) * 4;
    this._path = sketchPath(rectPoints(-this.w / 2, -this.h / 2, this.w, this.h), this.seed, { wobble: 0.8 });
  }
  // Middle of line n, measured from the card's top edge.
  lineY(n) {
    let y = NOTE_PAD + this.titleH, prev = null;
    for (let i = 0; i < n; i++) { if (prev !== null && this.lines[i].item !== prev) y += 4; prev = this.lines[i].item; y += NOTE_LH; }
    if (prev !== null && this.lines[n] && this.lines[n].item !== prev) y += 4;
    return y + NOTE_LH / 2;
  }
  // Centre of item i's first line, at the card's edge facing `fromX` (for pointing at it).
  itemPoint(i, fromX) {
    const n = this.lines.findIndex((l) => l.item === i);
    const y = this.y + (n < 0 ? 0 : this.lineY(n) - this.h / 2) * this.scale;
    const side = fromX < this.x ? -1 : 1;
    return [this.x + side * (this.w / 2 - 6) * this.scale, y];
  }
  findItem(v) {
    if (v == null || v === '') return -1;
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= this.entries.length && String(v).trim() === String(n)) return n - 1;
    const s = String(v).toLowerCase().trim();
    let i = this.entries.findIndex((it) => it.name.toLowerCase() === s);
    if (i < 0) i = this.entries.findIndex((it) => it.name.toLowerCase().startsWith(s) || s.startsWith(it.name.toLowerCase()));
    if (i < 0) i = this.entries.findIndex((it) => `${it.name} ${it.rest}`.toLowerCase().includes(s));
    return i;
  }
  // With room for the tape on top and the soft shadow (Linux draws only inside the click region).
  bounds() {
    const w = this.w * this.scale, h = this.h * this.scale;
    return { x: this.x - w / 2 - 6, y: this.y - h / 2 - 10, w: w + 12, h: h + 26 };
  }
  bodyBounds() { return this.bounds(); }
  draw(ctx) {
    if (this.alpha <= 0) return;
    const w = this.w, h = this.h, x0 = -w / 2, y0 = -h / 2;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rot);
    if (this.scale !== 1) ctx.scale(this.scale, this.scale);
    const p = Math.min(1, this.progress * 1.3);
    // Paper with a soft shadow, a strip of tape on top.
    ctx.save();
    ctx.globalAlpha *= p;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#fff8d6';
    ctx.fillRect(x0, y0, w, h);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(x0, y0, w, Math.min(h, 10));
    ctx.translate(0, y0);
    ctx.rotate(0.04);
    ctx.fillStyle = 'rgba(214, 222, 230, 0.75)';
    ctx.fillRect(-34, -9, 68, 18);
    ctx.restore();
    drawPaths(ctx, [this._path], this.progress, { color: INK, width: 1.6, halo: false });
    if (this.progress < 0.7) { ctx.restore(); return; }
    let y = y0 + NOTE_PAD;
    if (this.title) {
      drawText(ctx, this.title, x0 + NOTE_PAD, y + NOTE_TITLE / 2, { size: NOTE_TITLE, align: 'left', halo: false });
      const tw = measure(this.title, NOTE_TITLE);
      drawPaths(ctx, [sketchPath([[x0 + NOTE_PAD, y + NOTE_TITLE + 3], [x0 + NOTE_PAD + tw, y + NOTE_TITLE + 3]], this.seed + 3, { wobble: 0.6 })], 1, { color: '#e8590c', width: 2, halo: false });
    }
    const shownItems = Math.floor(this.shown + 1e-6), partial = this.shown - shownItems;
    this.lines.forEach((l, n) => {
      if (l.item > shownItems || (l.item === shownItems && partial <= 0)) return;
      const cy = y0 + this.lineY(n);
      const a = l.item < shownItems ? 1 : partial;
      const x = x0 + NOTE_PAD;
      // The picked item: a yellow marker sweeps over its lines, then a tick.
      if (l.item === this.pick && this.pickK > 0) {
        const lw = 18 + l.hw + measure(l.text, NOTE_ITEM) + 6;
        ctx.fillStyle = 'rgba(255, 212, 59, 0.6)';
        ctx.fillRect(x - 4, cy - NOTE_LH / 2 + 3, lw * this.pickK, NOTE_LH - 5);
      }
      const ticked = l.item === this.pick && this.pickK > 0.6;
      if (l.head && ticked) {
        // The picked item: its bullet turns into a green tick.
        const tick = sketchPath([[x - 3, cy], [x + 2, cy + 6], [x + 12, cy - 8]], this.seed + 9, { wobble: 0.4 });
        drawPaths(ctx, [tick], Math.min(1, (this.pickK - 0.6) / 0.4), { color: '#1f9d55', width: 3, halo: false });
      } else if (l.head) drawText(ctx, '•', x + 4, cy, { size: NOTE_ITEM, align: 'center', halo: false, alpha: a, color: NOTE_ACCENT });
      if (l.head) {
        drawText(ctx, l.head, x + 18, cy, { size: NOTE_ITEM, align: 'left', halo: false, alpha: a, color: NOTE_ACCENT });
      }
      drawText(ctx, l.text, x + 18 + l.hw, cy, { size: NOTE_ITEM, align: 'left', halo: false, alpha: a });
    });
    ctx.restore();
  }
}

// ------------------------------------------------------------------------------------
// A code card (owner, 2026-12-01: "can you help me write the code" must SHOW the code): real
// lines in a code font, typed in line by line, simple colours, a Copy button. A DOM card like
// the pictures (crisp text, a real button), placed in stage units. It stays after the lesson
// until its × is pressed or the next lesson starts, since the user types along with it.
//   code id=c1 lang=python [title] text="line 1\nline 2"   (the brain turns a | block into this)
//   code id=c1 line=3                                          lights up line 3, me points at it
const CODE_FONT = 14, CODE_LH = 21, CODE_HEAD = 30, CODE_PAD = 10, CODE_MAXW = 560;
const KEYWORDS = new Set('def class return if elif else for while in not and or import from as with try except finally raise pass break continue lambda yield None True False self function const let var new this async await of switch case default public private static void int long double float bool boolean string String char struct fn mut impl use pub match loop'.split(' '));
const escHtml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function colourCode(line) {
  // comments, strings, numbers, keywords; everything else plain (escaped).
  const out = [];
  const re = /(#.*$|\/\/.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)|([^A-Za-z_\d"'#/]+|.)/g;
  let m;
  while ((m = re.exec(line))) {
    if (m[1]) out.push(`<span class="cc-cm">${escHtml(m[1])}</span>`);
    else if (m[2]) out.push(`<span class="cc-st">${escHtml(m[2])}</span>`);
    else if (m[3]) out.push(`<span class="cc-nu">${m[3]}</span>`);
    else if (m[4]) out.push(KEYWORDS.has(m[4]) ? `<span class="cc-kw">${m[4]}</span>` : escHtml(m[4]));
    else out.push(escHtml(m[5]));
  }
  return out.join('');
}
export class CodeCard {
  constructor({ id, stage, layer, lang = '', title = '', code = '', onCopy, onClose }) {
    this.kind = 'code';
    this.id = id;
    this.stage = stage;
    this.label = title || lang || 'code';
    this.text = code;
    this.alpha = 1; this.scale = 1; this.progress = 1; this.rot = 0;
    this.holder = null;
    this.x = 0; this.y = 0;
    this.lines = String(code).replace(/\t/g, '    ').split('\n').slice(0, 40);
    while (this.lines.length > 1 && !this.lines[this.lines.length - 1].trim()) this.lines.pop();
    const longest = Math.max(10, ...this.lines.map((l) => l.length));
    this.font = Math.max(10.5, Math.min(CODE_FONT, (CODE_MAXW - 2 * CODE_PAD - 30) / (longest * 0.61)));
    this.lh = Math.round(this.font * 1.5);
    this.w = Math.min(CODE_MAXW, Math.max(260, longest * this.font * 0.61 + 2 * CODE_PAD + 34));
    this.h = CODE_HEAD + this.lines.length * this.lh + 2 * CODE_PAD;
    const el = document.createElement('div');
    el.className = 'codecard';
    el.innerHTML = `<div class="cc-head"><span class="cc-title"></span><span class="cc-btns"><button class="cc-copy" title="Copy the code">Copy</button><button class="cc-x" title="Close">×</button></span></div><div class="cc-body"></div>`;
    el.querySelector('.cc-title').textContent = `${lang ? `${lang} · ` : ''}${title || 'code'}`;
    el.style.width = `${this.w}px`;
    el.style.height = `${this.h}px`;
    const body = el.querySelector('.cc-body');
    body.style.fontSize = `${this.font}px`;
    body.style.lineHeight = `${this.lh}px`;
    this.rows = this.lines.map((l, i) => {
      const r = document.createElement('div');
      r.className = 'cc-line';
      r.innerHTML = `<i>${i + 1}</i><span>${colourCode(l) || ' '}</span>`;
      r.style.visibility = 'hidden';
      body.appendChild(r);
      return r;
    });
    el.querySelector('.cc-copy').addEventListener('click', (e) => {
      e.stopPropagation();
      onCopy?.(this.lines.join('\n'));
      const b = e.currentTarget;
      b.textContent = 'Copied ✓';
      setTimeout(() => { b.textContent = 'Copy'; }, 1400);
    });
    el.querySelector('.cc-x').addEventListener('click', (e) => { e.stopPropagation(); onClose?.(this); });
    layer.appendChild(el);
    this.el = el;
    this.shownLines = 0;
  }
  bounds() { return { x: this.x - this.w * this.scale / 2, y: this.y - this.h * this.scale / 2, w: this.w * this.scale, h: this.h * this.scale }; }
  bodyBounds() { return this.bounds(); }
  draw() {} // DOM
  linePoint(i, fromX) {
    const y = this.y + (-this.h / 2 + CODE_HEAD + CODE_PAD + (i + 0.5) * this.lh) * this.scale;
    return [fromX < this.x ? this.x - this.w / 2 * this.scale : this.x + this.w / 2 * this.scale, y];
  }
  showLines(n) {
    const k = Math.floor(n);
    if (k === this.shownLines) return;
    this.shownLines = k;
    this.rows.forEach((r, i) => { r.style.visibility = i < k ? 'visible' : 'hidden'; });
  }
  light(i) { this.rows.forEach((r, j) => r.classList.toggle('on', j === i)); }
  sync(visible) {
    const st = this.el.style;
    st.display = visible ? '' : 'none';
    if (!visible) return;
    const s = this.stage.s, b = this.bounds();
    st.transform = `translate(${Math.round(b.x * s + this.stage.ox)}px, ${Math.round(b.y * s + this.stage.oy)}px) scale(${s * this.scale})`;
    st.opacity = String(clamp(this.alpha, 0, 1));
  }
  screenRect() { return this.stage.toScreenRect(this.bounds(), 6); }
  remove() { this.el.remove(); }
}
export const CODE_CSS = `
  .codecard { position: fixed; left: 0; top: 0; transform-origin: 0 0; box-sizing: border-box; pointer-events: auto;
    background: #1f2328; color: #e6edf3; border-radius: 10px; overflow: hidden;
    box-shadow: 0 0 0 3px rgba(255,255,255,0.75), 0 8px 22px rgba(0,0,0,0.28); }
  .cc-head { height: ${CODE_HEAD}px; display: flex; align-items: center; justify-content: space-between; padding: 0 8px 0 12px;
    background: #2d333b; font: 13px system-ui, sans-serif; color: #adbac7; }
  .cc-btns button { font: 12px system-ui, sans-serif; color: #e6edf3; background: #3d444d; border: 0; border-radius: 6px; padding: 3px 9px; margin-left: 5px; cursor: pointer; }
  .cc-btns button:hover { background: #57606a; }
  .cc-body { padding: ${CODE_PAD}px 0; font-family: ui-monospace, 'DejaVu Sans Mono', 'Menlo', monospace; white-space: pre; }
  .cc-line { display: flex; padding-right: ${CODE_PAD}px; }
  .cc-line.on { background: rgba(255, 212, 59, 0.22); }
  .cc-line i { width: 30px; flex: none; text-align: right; padding-right: 10px; color: #636e7b; font-style: normal; }
  .cc-kw { color: #f47067; } .cc-st { color: #96d0ff; } .cc-nu { color: #6cb6ff; } .cc-cm { color: #768390; }
`;
// "code …" + "| line" + … + "end": one step with the lines joined (renderer replays; the brain
// does the same for live lessons in brain/index.js).
export function mergeCodeBlocks(lines) {
  const out = [];
  let block = null;
  const flush = () => {
    if (!block) return;
    const m = block.head.replace(/^\+?\s*code\s*/i, '');
    const kv = {};
    m.replace(/(\w+)=("([^"]*)"|(\S+))/g, (_, k, __, q, b) => { kv[k] = q ?? b; return ''; });
    out.push(`${block.head.startsWith('+') ? '+' : ''}${JSON.stringify({ do: 'code', id: kv.id || 'code1', lang: kv.lang || '', title: kv.title || '', code: block.lines.join('\n') })}`);
    block = null;
  };
  for (const raw of lines) {
    const line = String(raw);
    if (block) {
      if (/^\s*\|/.test(line)) { block.lines.push(line.replace(/^\s*\| ?/, '')); continue; }
      const end = /^\s*end\s*$/i.test(line);
      flush();
      if (end) continue;
    }
    if (/^\+?\s*code\b/i.test(line.trim()) && !/\b(text|code|line)=/.test(line)) { block = { head: line.trim(), lines: [] }; continue; }
    out.push(line);
  }
  flush();
  return out;
}

// ------------------------------------------------------------------------------------
// A picture Claude drew (SVG, streamed part by part). A DOM card over the canvas, glued to a
// spot on the board (stage units), scaled with the board. Parts stay hidden until `show`.
const SVGNS = 'http://www.w3.org/2000/svg';
const TITLE_H = 34, PAD = 10;
const DRAWN = 'path,line,polyline,polygon,rect,circle,ellipse';

function sanitize(node) {
  const bad = new Set(['script', 'foreignobject', 'iframe', 'image', 'a', 'animate', 'set', 'animatemotion', 'animatetransform', 'audio', 'video']);
  const walk = (el) => {
    for (const c of [...el.children]) {
      if (bad.has(c.localName.toLowerCase())) { c.remove(); continue; }
      for (const at of [...c.attributes]) {
        const n = at.name.toLowerCase(), v = at.value;
        if (n.startsWith('on') || n === 'src' || ((n === 'href' || n === 'xlink:href') && !v.trim().startsWith('#'))) c.removeAttribute(at.name);
        else if (/url\(\s*['"]?(?!#)/i.test(v)) c.removeAttribute(at.name);
      }
      if (c.localName === 'style') c.textContent = c.textContent.replace(/@import[^;]*;?/gi, '').replace(/url\(\s*['"]?(?!#)[^)]*\)/gi, 'none');
      walk(c);
    }
  };
  walk(node);
  return node;
}
function parsePiece(svgText) {
  const doc = new DOMParser().parseFromString(`<svg xmlns="${SVGNS}">${svgText}</svg>`, 'image/svg+xml');
  if (doc.querySelector('parsererror')) return null;
  return sanitize(doc.documentElement);
}

export class BoardPicture {
  constructor({ id, stage, layer, title, widthU = 470 }) {
    this.kind = 'picture';
    this.id = id;
    this.stage = stage;
    this.label = title || 'picture';
    this.alpha = 1; this.scale = 1; this.progress = 1; this.rot = 0;
    this.holder = null;
    this.x = 0; this.y = 0;
    this.vb = [0, 0, 800, 500];
    this.widthU = widthU;
    this.parts = new Map();
    this.order = [];
    this.shown = new Set();
    this.done = false;
    this.waiters = [];
    const card = document.createElement('div');
    card.className = 'pic';
    card.innerHTML = '<div class="pic-title"></div><div class="pic-drawing"><div class="pic-wait">✏️ drawing…</div></div>';
    card.querySelector('.pic-title').textContent = this.label;
    this.svg = document.createElementNS(SVGNS, 'svg');
    this.svg.setAttribute('viewBox', this.vb.join(' '));
    this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    card.querySelector('.pic-drawing').appendChild(this.svg);
    layer.appendChild(card);
    this.el = card;
    this.sizeCard();
  }
  get w() { return this.widthU + PAD * 2; }
  get h() { return this.widthU * (this.vb[3] / this.vb[2]) + TITLE_H + PAD; }
  sizeCard() {
    const dh = this.widthU * (this.vb[3] / this.vb[2]);
    Object.assign(this.svg.style, { width: `${this.widthU}px`, height: `${dh}px` });
  }
  bounds() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }
  bodyBounds() { return this.bounds(); }
  draw() {} // DOM, not canvas
  sync() {
    const on = this.stage.props.get(this.id) === this;
    const st = this.el.style;
    st.display = on ? '' : 'none';
    if (!on) return;
    const s = this.stage.s;
    st.transform = `translate(${Math.round(this.x * s + this.stage.ox)}px, ${Math.round(this.y * s + this.stage.oy)}px) scale(${s * this.scale})`;
    st.opacity = String(clamp(this.alpha, 0, 1));
  }
  setHead(head, parts, title) {
    const vb = head.match(/viewBox\s*=\s*["']([^"']+)["']/i)?.[1].split(/[\s,]+/).map(Number);
    if (vb?.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0) { this.vb = vb; this.svg.setAttribute('viewBox', vb.join(' ')); this.sizeCard(); }
    if (Array.isArray(parts)) this.order = parts;
    if (title && (!this.label || this.label === 'picture')) { this.label = title; this.el.querySelector('.pic-title').textContent = title; }
  }
  addBase(svgText) {
    const n = parsePiece(svgText);
    if (n) for (const c of [...n.childNodes]) this.svg.insertBefore(c, this.svg.firstChild?.localName === 'defs' ? this.svg.firstChild.nextSibling : this.svg.firstChild);
  }
  addPart(name, svgText) {
    const g = parsePiece(svgText)?.firstElementChild;
    if (!g) return;
    g.removeAttribute('id');
    this.parts.set(name, g);
    if (!this.order.includes(name)) this.order.push(name);
    this.el.querySelector('.pic-wait')?.remove();
    this.wake();
  }
  finish() { this.done = true; this.el.querySelector('.pic-wait')?.remove(); this.wake(); }
  wake() { const w = this.waiters; this.waiters = []; w.forEach((f) => f()); }
  hasPart(name) { return this.parts.has(name); }
  waitFor(name, maxMs = 40000) {
    if (this.parts.has(name) || this.done) return Promise.resolve(this.parts.has(name));
    return new Promise((resolve) => {
      let over = false;
      const check = () => { if (over) return; if (this.parts.has(name) || this.done) { over = true; resolve(this.parts.has(name)); } else this.waiters.push(check); };
      this.waiters.push(check);
      setTimeout(() => { if (!over) { over = true; resolve(false); } }, maxMs);
    });
  }
  resolvePart(name) {
    const n = String(name || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
    if (this.parts.has(n) || this.order.includes(n)) return n;
    const all = [...new Set([...this.order, ...this.parts.keys()])];
    return all.find((p) => p.startsWith(n) || n.startsWith(p)) || all.find((p) => p.includes(n) || n.includes(p)) || n;
  }
  nextHidden() { return this.order.find((p) => !this.shown.has(p) && this.parts.has(p)) || null; }
  async reveal(name, clock, ms = 1500) {
    const g = this.parts.get(name);
    if (!g || this.shown.has(name)) return;
    this.shown.add(name);
    this.svg.appendChild(g);
    const info = [...g.querySelectorAll(DRAWN)].map((el) => {
      const cs = getComputedStyle(el);
      let len = 0;
      try { len = el.getTotalLength(); } catch {}
      const stroked = cs.stroke && cs.stroke !== 'none' && parseFloat(cs.strokeWidth) > 0;
      const filled = cs.fill && cs.fill !== 'none';
      if (!stroked && filled) { el.style.stroke = '#4a3a2a'; el.style.strokeWidth = '1.6'; }
      if (len > 0) { el.style.strokeDasharray = `${len} ${len}`; el.style.strokeDashoffset = String(len); }
      if (filled) el.style.fillOpacity = '0';
      return { el, len, stroked, filled };
    });
    const texts = [...g.querySelectorAll('text')];
    for (const t of texts) t.style.opacity = '0';
    const n = info.length || 1;
    await clock.tween(ms, (k) => {
      info.forEach((it, i) => {
        const a = (i / n) * 0.5, kk = clamp((k - a) / 0.5, 0, 1);
        if (it.len > 0) it.el.style.strokeDashoffset = String(it.len * (1 - kk));
        if (it.filled) it.el.style.fillOpacity = String(clamp((k - 0.35) / 0.45, 0, 1));
      });
      for (const t of texts) t.style.opacity = String(clamp((k - 0.65) / 0.35, 0, 1));
    });
    for (const it of info) {
      it.el.style.removeProperty('stroke-dasharray'); it.el.style.removeProperty('stroke-dashoffset'); it.el.style.removeProperty('fill-opacity');
      if (!it.stroked && it.filled) { it.el.style.removeProperty('stroke'); it.el.style.removeProperty('stroke-width'); }
    }
    for (const t of texts) t.style.removeProperty('opacity');
  }
  glow(name, on) {
    const g = this.parts.get(name);
    if (g) g.style.filter = on ? 'drop-shadow(0 0 5px rgba(255, 196, 0, 0.95)) drop-shadow(0 0 2px rgba(255, 170, 0, 0.9))' : '';
  }
  partPoint(name) {
    const g = this.parts.get(name);
    if (g && this.shown.has(name)) {
      const r = g.getBoundingClientRect();
      if (r.width || r.height) return this.stage.toStage(r.left + r.width / 2, r.top + r.height / 2);
    }
    return [this.x + this.w / 2, this.y + this.h / 2];
  }
  remove() { this.el.remove(); }
}

export const PICTURE_CSS = `
  #pics { position: fixed; left: 0; top: 0; width: 0; height: 0; pointer-events: none; z-index: 1; }
  .pic { position: fixed; left: 0; top: 0; transform-origin: 0 0; box-sizing: border-box; pointer-events: none;
    padding: ${PAD}px; padding-top: 0; background: #fffdf6; border: 2px solid #1f2328; border-radius: 14px 16px 13px 15px;
    box-shadow: 0 0 0 4px rgba(255,255,255,0.7), 0 6px 18px rgba(0,0,0,0.18); }
  .pic-title { height: ${TITLE_H}px; line-height: ${TITLE_H}px; text-align: center; color: #1f2328; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    font-family: 'Patrick Hand', 'Comic Sans MS', sans-serif; font-size: 21px; padding: 0 10px; }
  .pic-drawing { position: relative; }
  .pic-drawing svg { display: block; overflow: visible; }
  .pic-wait { position: absolute; left: 0; right: 0; top: 40%; text-align: center; color: #8c959f;
    font-family: 'Patrick Hand', 'Comic Sans MS', sans-serif; font-size: 20px; animation: picwig 1s ease-in-out infinite; }
  @keyframes picwig { 50% { transform: rotate(-3deg) translateY(-3px); } }
`;

// ------------------------------------------------------------------------------------
// The desktop runner with screen actions and pictures. Without a screenshot it is the plain
// board runner (px: points and box= marks are just skipped).
//
// Circle it (owner, 2026-12-01): no whiteboard by default. The screen dims (the circle and the
// marks stay bright), the stickman runs next to the circle and answers right there: a word's
// meaning needs a pointer and a sentence, not a drawing. The board opens only when Claude
// writes `board` (a drawing helps), or by itself when Claude starts drawing board things.
// Things that work without the board: the screen actions, speech, poses, moods, waits, notes.
//
// Quick answers (owner, 2026-12-01): every question now starts like that, circled or not
// (unless the ask box switch says Whiteboard). "Which TTS can I use?" gets a few bubbles and a
// note card next to the stickman, where it stands; a whiteboard lesson starts with `board`.
const OFF_BOARD_OK = new Set(['mark', 'point', 'say', 'think', 'pose', 'mood', 'wait', 'face', 'highlight', 'underline', 'circle', 'board', 'clear', 'remove', 'walk', 'run', 'nod', 'shrug', 'cheer', 'anim', 'dance', 'celebrate', 'jump', 'shock', 'meta', 'learn', 'note', 'code']);
const BOARD_LIMITS = { x0: 12, y0: 66, x1: 988, y1: 588 };
export class ScreenRunner extends Runner {
  constructor(stage, { picLayer } = {}) {
    super(stage);
    this.picLayer = picLayer;
    this.screenMap = null;          // { x, y, w, h (overlay px of the image), sentW, sentH } for this lesson
    this.nextScreenMap = null;      // set by app.js just before the lesson's stream starts
    this.pictures = new Map();
    this.earlyPics = {};
    this.picsLive = false;          // a Claude stream may still send picture parts
    this.beforeStep = (step) => this.waitForPart(step);
    this.onScreen = false;          // a lesson that has not opened the board (yet)
    this.nextAnswer = null;         // 'auto' | 'quick' | 'board' for the next lesson (brain 'start' event)
    this.lastAnswer = 'board';
    this.boardAllowed = true;       // false while the Whiteboard banner is off (a 'quick' lesson)
    this.quickSide = -1;            // quick answer: the note card and the lesson bar go on this side of "me"
    this.pinned = [];               // code cards left up after their lesson (until × or the next lesson)
    this.codeCards = new Set();     // every code card with a DOM element
    const f = stage.onFrame;
    stage.onFrame = () => {
      f?.();
      for (const p of this.pictures.values()) p.sync();
      // Code cards are DOM: shown while on stage or pinned, hidden when a scene cleared them.
      for (const c of this.codeCards) c.sync(stage.props.get(c.id) === c || this.pinned.includes(c));
    };
  }

  // ---- screenshot px → overlay px → stage units
  pxToScreen(px, py) {
    const m = this.screenMap;
    if (!m) return null;
    return [m.x + clamp(px, 0, m.sentW) * (m.w / m.sentW), m.y + clamp(py, 0, m.sentH) * (m.h / m.sentH)];
  }
  parsePx(v) {
    const m = typeof v === 'string' && v.trim().match(/^(?:px|shot|scr):\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)$/i);
    return m ? [Number(m[1]), Number(m[2])] : null;
  }
  // px:x,y used as a thing (point at it, arrow to it): a hidden anchor mark.
  anchorFor(v) {
    const p = this.parsePx(v);
    if (!p) return null;
    const sp = this.pxToScreen(...p);
    if (!sp) return null;
    const id = `_px${Math.round(p[0])}_${Math.round(p[1])}`;
    let a = this.stage.props.get(id);
    if (!a) a = this.stage.addProp(new ScreenMark({ id, stage: this.stage, rect: { x: sp[0] - 6, y: sp[1] - 6, w: 12, h: 12 }, hidden: true }));
    return id;
  }
  exec(step) {
    if (step && typeof step === 'object' && !step._sm) {
      step = { ...step, _sm: true };
      this.curStepText = [step.do, step.id ?? step.who ?? step.item ?? step.target ?? '', typeof step.text === 'string' ? `"${step.text.slice(0, 40)}"` : ''].filter(Boolean).join(' ');
      for (const k of ['at', 'to', 'from', 'target', 'near', 'right', 'left', 'above', 'below']) {
        if (this.parsePx(step[k])) step[k] = this.anchorFor(step[k]) || undefined;
      }
      if (this.onScreen && !this.offBoardOk(step)) {
        // Whiteboard off (owner 2026-12-02): drawings still come, straight on the screen (no paper).
        return this.openBoard().then(() => super.exec(step));
      }
    }
    return super.exec(step);
  }
  offBoardOk(step) {
    const d = String(step.do || '').toLowerCase();
    if (OFF_BOARD_OK.has(d)) return true;
    // Lines between screen things (or a path traced over the screen) need no board either.
    if (d === 'arrow') return [step.from, step.to].every((r) => this.thing(r)?.kind === 'screenmark');
    if (d === 'draw') return typeof step.points === 'string' && /px:/i.test(step.points);
    return false;
  }

  // Screen bounds in stage units (where the stickman, bubbles and lines may go off the board).
  screenBounds(pad = 12) {
    const st = this.stage;
    const [x0, y0] = st.toStage(pad, pad + 40), [x1, y1] = st.toStage(st.W - pad, st.H - pad);
    return { x0, y0, x1, y1 };
  }
  clampPt(p) {
    if (!this.onScreen) return super.clampPt(p);
    const b = this.screenBounds(20);
    return [clamp(Number(p[0]) || 0, b.x0, b.x1), clamp(Number(p[1]) || 0, b.y0 + 60, b.y1)];
  }
  // Where the stickman stands to explain a screen thing: beside it (the side with more room),
  // feet level with its bottom, so its arm points at it.
  standBeside(rect) {
    const st = this.stage, k = 1 / st.s;
    // A mark inside the circle: stand beside the circle (never on the words being explained).
    const circ = st.props.get('circ')?.rect;
    if (circ && rect !== circ && rect.x >= circ.x - 4 && rect.y >= circ.y - 4 && rect.x + rect.w <= circ.x + circ.w + 4 && rect.y + rect.h <= circ.y + circ.h + 4) rect = circ;
    const roomR = st.W - (rect.x + rect.w), roomL = rect.x;
    const sx = roomR >= 90 || roomR >= roomL ? rect.x + rect.w + 46 : rect.x - 46;
    const sy = clamp(rect.y + Math.min(rect.h, 160) * 0.5 + 90 * st.s, 150, st.H - 14);
    const [x, y] = st.toStage(clamp(sx, 40, st.W - 40), sy);
    return [x, y + 0 * k];
  }
  // `board`: the whiteboard comes in (on the side away from the circle) and the stickman runs to it.
  async do_board() { return this.openBoard(); }
  // Whiteboard off (`quick`, owner 2026-12-02: "Claude can draw diagrams, sketches, lines without a
  // whiteboard"): the same drawing area, but bare: no paper sheet, the screen dimmed behind it so the
  // ink reads on any background. The area is where the board would be (the user's size and place).
  async openBoard() {
    if (!this.onScreen) return;
    if (this.boardOpening) return this.boardOpening;
    this.boardOpening = (async () => {
      const st = this.stage;
      const c = st.props.get('circ');
      if (c?.rect) this.placeBoardBeside(c.rect);
      this.onScreen = false;
      Bubble.limits = null;
      setLayoutBounds(BOARD_LIMITS);
      if (!c?.rect) st.barSpot = null; // quick start: the lesson bar goes back above the board
      st.barMoved?.();
      // A note card from the quick start would sit on the board: it goes.
      for (const p of [...st.props.values()]) if (p.kind === 'note' && p.free) this.fadeRemove(p, 250);
      for (const b of st.bubbles) b.alpha = 0;
      st.bubbles.clear();
      if (this.main) this.main.bubble = null;
      const d0 = st.dim || 0;
      const bare = !this.boardAllowed;
      st.bare = bare;
      await Promise.all([
        bare ? (this.dimLifted ? null : this.clock.tween(350, (t) => { st.dim = Math.max(d0, t); }))
          : this.clock.tween(350, (t) => { st.backdrop.alpha = t; st.dim = d0 * (1 - t); }),
        this.walkTo(this.main, [90, 540], { run: true }),
      ]);
      this.main.face(this.main.x + 10);
      this.main.setPose('stand');
    })();
    return this.boardOpening;
  }

  // The board next to a circled part (tester, 2026-12-01: it sat half on the circled article).
  // It goes into the biggest free space beside the circle (left, right, above, below) when it
  // fits there at 70% of its size or more. A circle too big for that: the board covers it as a
  // clean sheet (no see-through windows, the page's marks under it are hidden while it is up).
  placeBoardBeside(c) {
    const st = this.stage, base = st.baseBs || st.bs, m = 28, BW = 1090, BH = 700;
    const regions = [
      { x: m, y: m, w: c.x - 2 * m, h: st.H - 2 * m },
      { x: c.x + c.w + m, y: m, w: st.W - (c.x + c.w) - 2 * m, h: st.H - 2 * m },
      { x: m, y: m, w: st.W - 2 * m, h: c.y - 2 * m },
      { x: m, y: c.y + c.h + m, w: st.W - 2 * m, h: st.H - (c.y + c.h) - 2 * m },
    ];
    let best = null;
    for (const r of regions) {
      if (r.w <= 0 || r.h <= 0) continue;
      const sc = Math.min(base, r.w / BW, r.h / BH);
      if (!best || sc > best.s) best = { s: sc, x: r.x + (r.w - BW * sc) / 2 + 30 * sc, y: r.y + r.h - BH * sc + 30 * sc };
    }
    if (best && best.s >= 0.7 * base) { st.setBoardPlace(best); return; }
    // Too big a circle: cover it, on the side that hides the least of it.
    if (c.x + c.w / 2 > st.W / 2) st.setBoardLeft(true);
    st.boardOpaque = true;
    const bx0 = st.bx - 30 * st.bs, by0 = st.by - 30 * st.bs, bx1 = st.bx + 1030 * st.bs, by1 = st.by + 630 * st.bs;
    for (const p of st.props.values()) {
      if (p.kind !== 'screenmark' || !p.rect) continue;
      const r = p.rect;
      if (r.x < bx1 && r.x + r.w > bx0 && r.y < by1 && r.y + r.h > by0) p.underBoard = true;
    }
  }

  // ---- lesson
  async beginLesson() {
    this.dimLifted = false;
    for (const c of this.codeCards) c.remove();
    this.codeCards.clear();
    this.pinned = [];
    this.screenMap = this.nextScreenMap;
    this.nextScreenMap = null;
    // Demos and old replays (no mode given) start on the board as before.
    const mode = this.nextAnswer || 'board';
    this.nextAnswer = null;
    this.lastAnswer = mode;
    // 'quick' (Whiteboard banner off) = never the board. Demos, old replays ('auto' from My lessons,
    // no mode) keep theirs: they were made for it.
    this.boardAllowed = mode !== 'quick';
    this.picsLive = !!this.nextLive;
    this.nextLive = false;
    this.boardOpening = null;
    for (const p of this.pictures.values()) p.remove();
    this.pictures.clear();
    this.earlyPics = {};
    let circ = this.stage.props.get('circ');
    // Replay / Go deeper of a circle lesson: the circle and its map come back.
    if (!circ && this.screenMap && this.lastScreen?.circ) circ = this.stage.addProp(new ScreenMark({ id: 'circ', stage: this.stage, ...this.lastScreen.circ, style: 'loop' }));
    if (this.screenMap && circ?.rect) this.lastScreen = { map: this.screenMap, circ: { rect: circ.rect, loop: circ.loop } };
    else if (!this.screenMap) this.lastScreen = null;
    if (this.screenMap && circ?.rect) {
      // Circle lesson: dim the screen, run to the circle, explain there.
      const st = this.stage, me = this.main;
      this.onScreen = true;
      const sb = this.screenBounds(10);
      Bubble.limits = { x0: sb.x0, x1: sb.x1, y0: sb.y0 };
      setLayoutBounds({ x0: sb.x0, y0: sb.y0, x1: sb.x1, y1: sb.y1 });
      // The Pause/Stop bar goes under the circle (or above it), not on it.
      const cr = circ.rect;
      st.barSpot = (w, h) => (this.screenMap ? { x: cr.x, y: cr.y + cr.h + 14 + h <= st.H - 8 ? cr.y + cr.h + 14 : Math.max(8, cr.y - h - 14) } : null);
      await Promise.all([
        this.clock.tween(400, (k) => { if (!this.dimLifted) st.dim = Math.max(st.dim || 0, k); }),
        this.walkTo(me, this.standBeside(circ.rect), { run: true }),
      ]);
      me.face(st.toStage(circ.rect.x + circ.rect.w / 2, 0)[0]);
      me.setPose('stand');
      return;
    }
    if (mode !== 'board') return this.beginQuick();
    return super.beginLesson();
  }
  // No board yet: the stickman stays where it is and answers right there. Its bubbles and the
  // note card may go anywhere on the screen; `board` (or any board thing) brings the board in.
  async beginQuick() {
    const st = this.stage, me = this.main;
    this.onScreen = true;
    const sb = this.screenBounds(10);
    Bubble.limits = { x0: sb.x0, x1: sb.x1, y0: sb.y0 };
    setLayoutBounds({ x0: sb.x0, y0: sb.y0, x1: sb.x1, y1: sb.y1 });
    const b = me.bounds();
    this.quickSide = (b.x - sb.x0) * st.s >= 360 || b.x - sb.x0 >= sb.x1 - (b.x + b.w) ? -1 : 1;
    // The Pause/Stop bar sits beside its feet (the note card goes above it).
    st.barSpot = (w, h) => {
      if (!this.onScreen || this.screenMap) return null;
      const mb = st.toScreenRect(me.bounds(), 0), feet = me.y * st.s + st.oy;
      return { x: this.quickSide < 0 ? mb.x - 24 - w : mb.x + mb.width + 24, y: feet - h };
    };
    st.barMoved?.();
    me.face(me.x + this.quickSide * 10);
    me.setPose('stand');
  }
  // The user clicked the dimmed screen: they want to use it. The dim fades away for the rest of
  // this lesson (marks, cards and the stickman stay); clicks then reach the apps underneath.
  liftDim() {
    const st = this.stage;
    if (this.dimLifted || !(st.dim > 0)) return;
    this.dimLifted = true;
    const d0 = st.dim;
    this.clock.tween(300, (k) => { st.dim = d0 * (1 - k); }).then(() => { st.dim = 0; });
  }
  // Replay (lesson bar): a circle lesson needs its screen map again, a quick answer its mode.
  prepareReplay() {
    if (this.lastScreen) this.nextScreenMap = this.lastScreen.map;
    this.nextAnswer = this.lastAnswer;
  }
  // Stopping must not wait for a picture part that will never come (cancelled drawing).
  async stop() {
    for (const p of this.pictures.values()) p.finish();
    return super.stop();
  }
  async endLesson() {
    const st = this.stage;
    // A quick answer's note card stays up a little longer, so it can be read (Stop skips this).
    const note = [...st.props.values()].find((p) => p.kind === 'note' && p.alpha > 0.5);
    if (note && !this.stopRequested) await this.clock.wait(Math.min(9000, 2500 + note.text.length * 45));
    // Code cards stay up (the user types along): out of the stage, so they don't fade with it.
    for (const p of [...st.props.values()]) if (p.kind === 'code') { st.props.delete(p.id); this.pinned.push(p); }
    for (const c of [...this.codeCards]) if (!this.pinned.includes(c)) { c.remove(); this.codeCards.delete(c); }
    const d0 = st.dim || 0;
    this.onScreen = false;
    await Promise.all([super.endLesson(), d0 > 0 ? this.clock.tween(500, (k) => { st.dim = d0 * (1 - k); }) : null]);
    st.dim = 0;
    st.bare = false;
    st.barSpot = null;
    Bubble.limits = null;
    setLayoutBounds(BOARD_LIMITS);
    st.setBoardLeft(false);
    if (st.boardPlace) st.setBoardPlace(null);
    st.boardOpaque = false;
    for (const p of this.pictures.values()) p.remove();
    this.pictures.clear();
    this.screenMap = null;
    this.picsLive = false;
    this.claimed?.clear(); // stop spots of cards a stopped lesson left half-way
  }
  // Screen marks and pictures stay across scenes (`title` clears only the board's drawings).
  clearBoard(opts = {}) {
    const keep = [...(opts.keep || []), ...this.pictures.values(), ...[...this.stage.props.values()].filter((p) => p.kind === 'screenmark')];
    return super.clearBoard({ ...opts, keep });
  }

  // ---- screen actions
  // mark id box="x0,y0,x1,y1" [style] [label]  (screenshot px). Also accepts at=px:x,y + w/h.
  async do_mark(step) {
    const id = String(step.id || `m${this.autoId++}`);
    let b = step.box ?? step.rect ?? step.area ?? step.region;
    if (typeof b === 'string') b = b.split(/[\s,]+/).map(Number);
    let rect = null;
    if (Array.isArray(b) && b.length >= 4 && b.slice(0, 4).every(Number.isFinite)) {
      let [x0, y0, x1, y1] = b;
      if (x1 < x0) [x0, x1] = [x1, x0];
      if (y1 < y0) [y0, y1] = [y1, y0];
      const a = this.pxToScreen(x0, y0), c = this.pxToScreen(x1, y1);
      if (a && c) rect = { x: a[0], y: a[1], w: Math.max(6, c[0] - a[0]), h: Math.max(6, c[1] - a[1]) };
    }
    if (!rect) {
      const t = step.target && this.thing(step.target);
      if (t?.kind === 'screenmark') { if (step.style) t.style = STYLE_WORDS[String(step.style).toLowerCase()] || t.style; t.glow(); return; }
      console.warn('mark: no box on the screen', step);
      return;
    }
    const style = STYLE_WORDS[String(step.style || 'box').toLowerCase()] || 'box';
    const m = this.stage.addProp(new ScreenMark({ id, stage: this.stage, rect, style, label: step.label || '' }));
    // Marked while the board covers that part of the screen: it stays under the board's sheet.
    const st = this.stage;
    if (st.boardOpaque && st.backdrop.alpha > 0.3) {
      const bx0 = st.bx - 30 * st.bs, by0 = st.by - 30 * st.bs, bx1 = st.bx + 1030 * st.bs, by1 = st.by + 630 * st.bs;
      if (rect.x < bx1 && rect.x + rect.w > bx0 && rect.y < by1 && rect.y + rect.h > by0) m.underBoard = true;
    }
    if (m.label) this.placeMarkLabel(m);
    m.progress = 0;
    m.glow(1800);
    await this.clock.tween(520, (k) => { m.progress = k; }, ease.inOut);
  }
  // Where a mark's label tag goes (screen px): beside the circled part at the mark's height, on
  // the side with room, below other tags already there; else just above the mark (a paper tag).
  placeMarkLabel(m) {
    const st = this.stage, W = st.W, H = st.H;
    const w = measure(m.label, LABEL_PX) + 16, h = LABEL_PX + 10;
    const circ = st.props.get('circ')?.rect;
    const taken = [...st.props.values()].filter((o) => o !== m && o.kind === 'screenmark' && o.labelRect).map((o) => o.labelRect);
    const free = (r) => r.x >= 6 && r.x + r.w <= W - 6 && r.y >= 6 && r.y + r.h <= H - 6 && !taken.some((t) => r.x < t.x + t.w + 4 && r.x + r.w + 4 > t.x && r.y < t.y + t.h + 4 && r.y + r.h + 4 > t.y);
    const cy = m.rect.y + m.rect.h / 2;
    const tries = [];
    if (circ && m !== st.props.get('circ')) {
      const sides = W - (circ.x + circ.w) >= circ.x ? [1, -1] : [-1, 1];
      for (const side of sides) {
        const x = side > 0 ? circ.x + circ.w + 16 : circ.x - 16 - w;
        for (const dy of [0, 32, -32, 64, -64, 96, -96]) tries.push({ x, y: cy - h / 2 + dy, w, h, lead: [[side > 0 ? x : x + w, cy + dy], [side > 0 ? m.rect.x + m.rect.w + 3 : m.rect.x - 3, cy]] });
      }
    }
    const above = { x: Math.min(m.rect.x, W - w - 6), y: Math.max(6, m.rect.y - h - 6), w, h };
    tries.push(above, { ...above, y: above.y - 32 }, { x: above.x, y: m.rect.y + m.rect.h + 6, w, h });
    m.labelRect = tries.find(free) || above;
  }
  async do_highlight(step) { const t = this.thing(step.target ?? step.id); if (t?.kind === 'screenmark') { t.style = 'highlight'; t.glow(); return; } return super.do_highlight?.(step); }

  // Pointing at the real screen: it stays on the board, faces the spot, points, and a dotted
  // line runs from its hand to the mark (a far point on the board works as before).
  async do_point(step) {
    const t = this.thing(step.at ?? step.target ?? step.to);
    if (t?.kind !== 'screenmark' && t?.kind !== 'picture') return super.do_point(step);
    if (t.kind === 'picture') return super.do_point({ ...step, at: t.id });
    const a = this.actor(step.who || 'me');
    if (!a) return;
    t.glow?.(2600);
    // No board: walk over beside the thing (the whole screen is the stage now).
    if (this.onScreen && t.rect && a === this.main) {
      const to = this.standBeside(t.rect);
      if (Math.hypot(to[0] - a.x, to[1] - a.y) > 30) await this.walkTo(a, to);
    }
    await super.do_pose({ ...step, who: a.id, pose: 'point', at: t.id, ms: 1 });
    const hand = a.skeleton().armA.hand;
    const end = this.edgePoint(t.id, hand, 6);
    if (Math.hypot(end[0] - hand[0], end[1] - hand[1]) * this.stage.s < 120) { await this.clock.wait(step.ms ?? 350); return; }
    const ar = new Arrow({ id: `_pt${this.autoId++}`, from: hand, to: end, dashed: true, bend: 0.08, color: '#e8590c' });
    ar.free = true;
    this.stage.addProp(ar);
    ar.progress = 0;
    await this.clock.tween(380, (k) => { ar.progress = k; }, ease.out);
    // The line fades after a moment (the mark stays).
    this.clock.wait(2600).then(() => this.stage.props.get(ar.id) === ar && this.fadeRemove(ar, 400));
    await this.clock.wait(step.ms ?? 350);
  }

  // Arrows/doodles that reach onto the screen are drawn outside the board.
  async do_arrow(step) {
    const before = new Set(this.stage.props.keys());
    await super.do_arrow(step);
    for (const [id, p] of this.stage.props) if (!before.has(id) && p.kind === 'arrow') this.freeIfOutside(p);
  }
  freeIfOutside(p) {
    const b = p.bounds();
    if (b.x < -30 || b.y < -30 || b.x + b.w > 1030 || b.y + b.h > 630) p.free = true;
  }
  async do_draw(step) {
    if (typeof step.points === 'string' && /px:/i.test(step.points)) {
      const pts = step.points.trim().split(/\s+(?=px:)|[;]+/).map((t) => this.parsePx(t.trim())).filter(Boolean).map((p) => this.pxToScreen(...p)).filter(Boolean).map((p) => this.stage.toStage(...p));
      if (pts.length < 2) return;
      const d = this.stage.addProp(new Doodle({ id: step.id || `d${this.autoId++}`, points: pts, closed: !!step.closed, label: step.label, color: '#e8590c' }));
      d.free = true;
      d.progress = 0;
      await this.clock.tween(300 + pts.length * 80, (k) => { d.progress = k; }, ease.inOut);
      return;
    }
    return super.do_draw(step);
  }

  // ---- code cards
  async do_code(step) {
    const id = String(step.id || step.target || `code${this.autoId++}`);
    let c = this.stage.props.get(id);
    if (c?.kind !== 'code') c = null;
    const text = typeof step.code === 'string' ? step.code : typeof step.text === 'string' ? step.text.replace(/\\n/g, '\n') : '';
    if (!c && text.trim()) {
      // One code card at a time: a new one replaces the old (on screen and pinned).
      for (const p of this.codeCards) { if (this.stage.props.get(p.id) === p) this.stage.props.delete(p.id); p.remove(); }
      this.codeCards.clear();
      this.pinned = [];
      c = new CodeCard({ id, stage: this.stage, layer: this.picLayer, lang: step.lang || step.language || '', title: step.title || step.label || '', code: text,
        onCopy: (t) => this.onCopy?.(t), onClose: (card) => this.closeCard(card) });
      this.codeCards.add(c);
      if (this.onScreen) { c.free = true; this.placeCard(c); } else this.place(c, step);
      c.alpha = 0;
      this.stage.addProp(c);
      this.lastPlaced = c;
      this.bubblesOff(c);
      await this.clock.tween(260, (k) => { c.alpha = k; });
      await this.clock.tween(Math.min(6000, 250 + c.lines.length * 260), (k) => c.showLines(k * c.lines.length + 0.999), ease.linear);
      c.showLines(c.lines.length);
    }
    if (!c) return;
    const line = Number(step.line ?? step.row);
    if (Number.isInteger(line) && line >= 1 && line <= c.lines.length) {
      c.light(line - 1);
      const me = this.main;
      if (me) { me.face(c.x); await super.do_pose({ who: 'me', pose: 'point', at: c.linePoint(line - 1, me.x), ms: 1 }); }
    }
  }
  closeCard(card) {
    if (this.stage.props.get(card.id) === card) this.stage.props.delete(card.id);
    this.pinned = this.pinned.filter((p) => p !== card);
    this.codeCards.delete(card);
    card.remove();
  }
  // Pinned code cards are clickable (Copy, ×): the click region needs them (Linux).
  pinnedRects() { return this.pinned.map((c) => c.screenRect()); }
  pinnedContains(x, y) { return [...this.pinned, ...[...this.stage.props.values()].filter((p) => p.kind === 'code')].some((c) => { const r = c.screenRect(); return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height; }); }

  // ---- note cards (quick answers)
  // note id items="name: words; name: words" [title] [pick=<item name or number>]
  // The same id again with pick= marks another item (or adds items).
  async do_note(step) {
    const id = String(step.id || step.target || `n${this.autoId++}`);
    let n = this.stage.props.get(id);
    if (n?.kind !== 'note') n = null;
    const items = parseNoteItems(step.items ?? step.text ?? step.list ?? step.rows);
    if (!n) {
      if (!items.length) { console.warn('note: no items', step); return; }
      n = new NoteCard({ id, title: step.title || step.label || '', items });
      if (this.onScreen) {
        // One note at a time on the screen: a new one takes the old one's place.
        for (const p of [...this.stage.props.values()]) if (p.kind === 'note' && p.free) this.fadeRemove(p, 220);
        n.free = true;
        this.placeCard(n);
      } else this.place(n, step);
      n.shown = 0;
      n.progress = 0;
      n.scale = 0.85;
      this.stage.addProp(n);
      this.lastPlaced = n;
      this.bubblesOff(n);
      await this.clock.tween(320, (k) => { n.progress = k; n.scale = 0.85 + 0.15 * k; }, ease.backOut);
      n.scale = 1;
      await this.clock.tween(260 + n.entries.length * 330, (k) => { n.shown = k * n.entries.length; }, ease.linear);
      n.shown = n.entries.length;
    }
    const pick = step.pick ?? step.best ?? step.mark;
    if (pick != null) await this.pickNote(n, pick);
  }
  async pickNote(n, v) {
    const i = n.findItem(v);
    if (i < 0) return;
    n.pick = i;
    n.pickK = 0;
    const me = this.main;
    if (me) {
      me.face(n.x);
      super.do_pose({ who: 'me', pose: 'point', at: n.itemPoint(i, me.x), ms: 1 });
    }
    await this.clock.tween(420, (k) => { n.pickK = k; }, ease.out);
    if (me?.setMood) me.setMood('happy', 1.2);
  }
  // A bubble already up where the card landed moves to a free spot.
  bubblesOff(n) {
    const r = n.bounds();
    for (const b of this.stage.bubbles) {
      const q = b.bounds();
      if (q.x < r.x + r.w && q.x + q.w > r.x && q.y < r.y + r.h && q.y + q.h > r.y && b.actor) {
        const obs = obstacles(this.stage, { exclude: [b.actor, b], bubbles: true });
        b.offset = bubbleOffset(b.bw, b.bh, (off) => { b.offset = off; return b.bounds(); }, obs);
      }
    }
  }
  // Where a card (note or code) goes on the screen: near the stickman, but never on the part the
  // user circled, the marks, other cards, bubbles, the space above its head or the stickman
  // itself. Candidates all over the screen; the cheapest wins (covering costs far more than
  // distance). A big circle leaves only margins: then the margin, else the circle's emptiest part.
  placeCard(n) {
    const st = this.stage, me = this.main, sb = this.screenBounds(14);
    const b = me.bounds(), w = n.w, h = n.h, barH = 58 / st.s;
    const blockers = [];
    for (const p of st.props.values()) {
      if (p === n || p.alpha <= 0.05 || p.hidden) continue;
      if (p.kind === 'screenmark') blockers.push({ r: p.bounds(), k: p.id === 'circ' ? 1 : 4 });
      else if (p.kind === 'note' || p.kind === 'code' || p.kind === 'picture') blockers.push({ r: p.bounds(), k: p.free || !this.onScreen ? 4 : 1 });
    }
    for (const c of this.pinned) blockers.push({ r: c.bounds(), k: 4 });
    for (const bb of st.bubbles) blockers.push({ r: bb.bounds(), k: 2 });
    const zw = 300, zx = clamp(me.x - zw / 2, sb.x0, sb.x1 - zw);
    blockers.push({ r: { x: zx, y: b.y - 100, w: zw, h: 100 }, k: 1.5 }); // its bubbles go here
    blockers.push({ r: b, k: 4 });
    blockers.push({ r: { x: b.x - 30, y: me.y - barH, w: b.w + 60, h: barH }, k: 0.5 }); // the lesson bar
    const overlap = (a, c) => Math.max(0, Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x)) * Math.max(0, Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y));
    const near = [b.x - 26 - w / 2, me.y - barH - h / 2];
    const cands = [near, [b.x + b.w + 26 + w / 2, me.y - barH - h / 2], [b.x - 26 - w / 2, b.y - 10 - h / 2], [b.x + b.w + 26 + w / 2, b.y - 10 - h / 2]];
    const stepX = Math.max(40, (sb.x1 - sb.x0) / 24), stepY = Math.max(40, (sb.y1 - sb.y0) / 14);
    for (let x = sb.x0 + w / 2; x <= sb.x1 - w / 2; x += stepX) for (let y = sb.y0 + h / 2 + 10; y <= sb.y1 - h / 2; y += stepY) cands.push([x, y]);
    let best = null, bestCost = Infinity;
    for (const [cx0, cy0] of cands) {
      const cx = clamp(cx0, sb.x0 + w / 2, sb.x1 - w / 2), cy = clamp(cy0, sb.y0 + h / 2 + 10, sb.y1 - h / 2);
      const r = { x: cx - w / 2 - 8, y: cy - h / 2 - 8, w: w + 16, h: h + 16 };
      let cost = 0;
      for (const o of blockers) cost += overlap(r, o.r) * o.k;
      cost += Math.hypot(cx - me.x, cy - (me.y - 60)) * 3;
      if (cost < bestCost) { bestCost = cost; best = [cx, cy]; }
    }
    [n.x, n.y] = best;
  }
  // "Show every sentence" never glows a whole note card (a picked item is shown by pick=).
  mentioned(text, speaker) {
    const t = super.mentioned(text, speaker);
    return t?.kind === 'note' ? null : t;
  }

  // ---- pictures (brain/picture.js)
  async do_picture(step) {
    const id = String(step.id || `pic${this.autoId++}`);
    if (this.pictures.has(id) || !this.picLayer) return;
    // Only while a Claude stream can still send its parts (a replay of My lessons can't).
    if (!this.picsLive && !this.earlyPics[id]) return;
    const pic = new BoardPicture({ id, stage: this.stage, layer: this.picLayer, title: step.title || step.label || '' });
    for (const ev of this.earlyPics[id] || []) this.applyPic(pic, ev);
    delete this.earlyPics[id];
    this.pictures.set(id, pic);
    pic.x = 1000 - pic.w - 20;
    pic.y = 74;
    // One picture per scene (High model: all picture lines come first): a later picture waits
    // off stage until its first `show`, then replaces the one before.
    if ([...this.pictures.values()].some((p) => p !== pic && this.stage.props.get(p.id) === p)) { pic.waiting = true; return; }
    return this.bringPicture(pic);
  }
  async bringPicture(pic) {
    pic.waiting = false;
    for (const p of this.pictures.values()) {
      if (p !== pic && this.stage.props.get(p.id) === p) this.clock.tween(300, (k) => { p.alpha = 1 - k; }).then(() => { if (this.stage.props.get(p.id) === p) this.stage.props.delete(p.id); p.sync?.(); });
    }
    this.stage.addProp(pic);
    pic.scale = 0.6; pic.alpha = 0;
    await this.clock.tween(380, (k) => { pic.scale = 0.6 + 0.4 * k; pic.alpha = k; }, ease.backOut);
  }
  onPicture(ev) {
    const pic = this.pictures.get(ev.pic);
    if (!pic) { (this.earlyPics[ev.pic] = this.earlyPics[ev.pic] || []).push(ev); return; }
    this.applyPic(pic, ev);
  }
  applyPic(pic, ev) {
    if (ev.head) pic.setHead(ev.head, ev.parts, ev.title);
    else if (ev.base) pic.addBase(ev.base);
    else if (ev.part) pic.addPart(ev.part, ev.svg);
    else if (ev.done) pic.finish();
  }
  async waitForPart(step) {
    if (step?.do !== 'show' && step?.do !== 'reveal') return;
    const pic = this.pictures.get(String(step.id ?? step.picture ?? step.target ?? ''));
    if (!pic) return;
    const part = pic.resolvePart(step.part ?? step.what ?? step.text);
    if (pic.hasPart(part) || pic.done) return;
    const me = this.main;
    me.setPose('write');
    me.setMood('think', 30);
    let b = null;
    const t = setTimeout(() => {
      if (pic.hasPart(part) || this.stopRequested) return;
      b = this.do_say({ who: 'me', text: 'Let me draw it for you…', mood: 'think' });
    }, 1500);
    await pic.waitFor(part);
    clearTimeout(t);
    await b;
    me.setMood(null);
    if (me.pose === 'write') me.setPose('stand');
  }
  async do_show(step) {
    const pic = this.pictures.get(String(step.id ?? step.picture ?? step.target ?? ''));
    if (!pic) return;
    if (pic.waiting) await this.bringPicture(pic);
    let part = step.part ?? step.what ?? step.text;
    part = part ? pic.resolvePart(part) : pic.nextHidden();
    if (!part || !pic.hasPart(part)) return;
    for (const p of pic.order) { if (p === part) break; if (pic.hasPart(p) && !pic.shown.has(p)) await pic.reveal(p, this.clock, 500); }
    await pic.reveal(part, this.clock, step.ms ?? 1500);
    for (const p of pic.shown) pic.glow(p, false);
    pic.glow(part, true);
    const me = this.main;
    if (me) await super.do_pose({ who: 'me', pose: 'point', at: pic.partPoint(part), ms: 1 });
  }
}
