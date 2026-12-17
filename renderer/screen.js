// Screen mode on the desktop (replaces the browser extension's page mode).
//
// The user's screen (or a part they circled) went to Claude as a screenshot. Claude answers
// with the usual board script plus a few screen actions:
//   mark id box="x0,y0,x1,y1" [style=box|circle|underline|highlight] [label]   (screenshot px)
//   point who=me at=<mark>|px:x,y      (a dotted line runs from its hand to the spot)
//   arrow from=<board thing> to=<mark>, draw points="px:x,y px:x,y ..."
//   flow id points="px:..." [color] [label]   (arrowheads gliding along a path on the page)
// The marks are drawn on the overlay over the real screen (the overlay covers the work area),
// so they sit exactly on the thing Claude saw. They are "free" props: drawn outside the board's
// clip, and on Linux only their outline is part of the click region (clicks still reach the app).
//
// Also here: pictures Claude draws itself (brain/picture.js), as an SVG card on the board.

import { Runner } from './engine/runner.js';
import { AnswerNotes } from './notes.js';
import { Arrow, Doodle, Bubble } from './engine/props.js';
import { setLayoutBounds, obstacles, bubbleOffset, readPlacement, overlapArea } from './engine/layout.js';
import { sketchPath, drawPaths, drawText, circlePoints, rectPoints, measure, hashSeed, INK } from './engine/sketch.js';
import { drawChip, drawLeader, drawPaths2, chipSize, rgba, rgbOf, luminance } from './engine/chip.js';
import { ease } from './engine/clock.js';
import { Card3D } from './engine/card3d.js';
import { buildInSandbox, CAPS as SANDBOX_CAPS } from './engine/sandbox3d.js';
import { checkModel } from './engine/model3d-check.js';
import { KitCard, kitBroken } from './engine/kitcard.js';
import { findIcon, specificKind } from './engine/iconlib.js';
import { repeatsLine, kitHoldMs, standSpot } from './card-layout.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const AGE_HOLD = { kid: 1.25, senior: 1.4 }; // how much longer a kit step stays up for that age group
const MARK_COLOR = '#e8590c';
const HL_YELLOW = '#ffee00'; // a highlighter's own fluorescent yellow (style=highlight without a colour)
const LABEL_PX = 18; // mark label chips, screen px (readable at any board scale)
const MARK_W = 5.5;  // mark strokes, screen px (thick enough to see on a busy page, owner 2026-12-06)
const STYLE_WORDS = { highlight: 'highlight', hl: 'highlight', marker: 'highlight', underline: 'underline', line: 'underline', circle: 'circle', ring: 'circle', oval: 'circle', box: 'box', frame: 'box', square: 'box', rect: 'box', loop: 'loop', pulse: 'pulse', beat: 'pulse', beating: 'pulse', throb: 'pulse' };
// color= on marks and flows: a few clear, saturated inks (red/blue for blood with and without
// oxygen, hot/cold, in/out). Every mark is drawn with a dark and a light edge (chip.js), so these
// read on a light page and on a dark one. Anything else keeps the orange mark ink.
const COLOR_WORDS = { red: '#f03e3e', blue: '#228be6', green: '#37b24d', orange: MARK_COLOR, purple: '#ae3ec9', yellow: '#fab005', pink: '#e64980', teal: '#1098ad', black: '#1f2328' };
const colorOf = (v) => COLOR_WORDS[String(v || '').toLowerCase()] || (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : MARK_COLOR);

// A mark on the real screen. Its place is kept in SCREEN pixels (overlay CSS px) and turned
// into stage units every time it is asked, so it never moves when the board's camera zooms.
export class ScreenMark {
  constructor({ id, stage, rect, style = 'box', label = '', loop = null, hidden = false, color = MARK_COLOR, colorSet = true }) {
    this.kind = 'screenmark';
    this.color = color;
    this.colorSet = colorSet;   // false: no color= given (a highlight then takes marker yellow)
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
    this.onPic = !!stage?.onPicture?.();
  }
  // A mark on the user's screenshot while that picture is closed (I-243): kept, so it shows when
  // the thumbnail is clicked, but not drawn, or it would land on the real screen where the picture
  // would be. Whether it is on the screenshot is fixed when it is made (the lesson's screen map is
  // dropped when it ends, the mark may stay); app.js sets stage.onPicture and stage.pictureClosed.
  get veiled() { return this.onPic && !!this.stage.pictureClosed?.(); }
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
    // 'spot' (guidance) never takes a click: the user taps the very thing it lights up.
    if (this.hidden || this.veiled || this.style === 'glide' || this.style === 'spot' || this.alpha <= 0.02) return [];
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
  // ring: a dashed ring turns round the mark while it glows (me pointing at it), like a spotlight.
  glow(ms = 2400, ring = false) { this.glowUntil = performance.now() + ms; if (ring) { this.ringFrom = performance.now(); this.ringUntil = this.glowUntil; } }
  // Keeps frames coming for the beat, and for the turning ring while it shows.
  get alive() { return ((this.style === 'pulse' || this.style === 'spot') && this.alpha > 0.02) || performance.now() < (this.ringUntil || 0); }
  // The colour it is drawn in: a highlight with no color= is marker yellow, and "yellow" on a
  // highlight is the bright marker yellow (the amber of a yellow line went olive on dark pages).
  ink() {
    if (this.style === 'highlight') {
      if (!this.colorSet || this.color === COLOR_WORDS.yellow) return HL_YELLOW;
      // A very dark highlighter (black, navy) would be a dark slab with a light rule over the
      // words, read as strikethrough (re-test 2026-12-07): it becomes a light tint of itself.
      if (luminance(this.color) < 0.12) { const [r, g, b] = rgbOf(this.color); return `rgb(${[r, g, b].map((c) => Math.round(c + (255 - c) * 0.62)).join(', ')})`; }
    }
    return this.color || MARK_COLOR;
  }
  // For the board's auto-layout: the mark and its chip (arrow labels keep off both).
  obstacleRects() {
    const out = [this.bounds()];
    const r = this.labelRect;
    if (this.label && r) { const [x0, y0] = this.toStage(r.x, r.y), [x1, y1] = this.toStage(r.x + r.w, r.y + r.h); out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, weight: 2 }); }
    return out;
  }
  draw(ctx) {
    // 'glide' (glide to ask): the part the user glided over. Never drawn: only its soft spotlight
    // in the dim shows (stage.js), and lessons place things round it as round a circle.
    if (this.hidden || this.veiled || this.style === 'glide' || this.alpha <= 0) return;
    if (this.style === 'spot') { this.drawSpot(ctx); return; }
    if (this.underBoard && this.stage.boardOpaque && this.stage.backdrop.alpha > 0.3) return; // under the board's sheet
    const b = this.bounds();
    const s = this.stage.s || 1, u = 1 / s;
    const pad = 5 * u;
    const x = b.x - pad, y = b.y - pad, w = b.w + 2 * pad, h = b.h + 2 * pad;
    const now = performance.now();
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    const color = this.ink();
    const glowing = now < this.glowUntil && this.style !== 'loop';
    const gk = glowing ? 0.5 + 0.5 * Math.sin(now / 160) : 0;
    if (glowing) {
      // A soft glow in the mark's own colour (was a pale yellow wash that vanished on white).
      ctx.save();
      ctx.shadowColor = rgba(color, 0.9);
      ctx.shadowBlur = (14 + 12 * gk) * u;
      ctx.strokeStyle = rgba(color, 0.5);
      ctx.lineWidth = 3 * u;
      ctx.beginPath();
      ctx.roundRect(x - 2 * u, y - 2 * u, w + 4 * u, h + 4 * u, 8 * u);
      ctx.stroke();
      ctx.restore();
    }
    if (now < (this.ringUntil || 0) && this.style !== 'loop') this.drawRing(ctx, x, y, w, h, u, color, now);
    // Paths are made in stage units now (the camera may have moved since the last frame).
    let paths, width = MARK_W * u;
    if (this.style === 'loop' && this.loop?.length > 2) {
      const pts = this.loop.map(([px, py]) => this.toStage(px, py));
      paths = [sketchPath(pts, this.seed, { wobble: 0.6, closed: true })];
      // A soft glow on the loop's line only (the user's own circle), pulsing while it is pointed
      // at. No tint inside: it muddied the circled text (tester, 2026-12-01).
      const k = now < this.glowUntil ? 0.5 + 0.5 * Math.sin(now / 160) : 0;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 196, 0, ${0.35 + 0.3 * k})`;
      ctx.lineWidth = 7 * u;
      ctx.shadowColor = 'rgba(255, 196, 0, 0.9)';
      ctx.shadowBlur = (8 + 10 * k) * u;
      ctx.beginPath();
      pts.forEach(([x2, y2], i) => (i ? ctx.lineTo(x2, y2) : ctx.moveTo(x2, y2)));
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
      // A light rim just inside the circle: on a dark page the dim outside cannot be seen, so the
      // circled part is lit from its edge instead (white on a white page changes nothing).
      ctx.save();
      ctx.beginPath(); pts.forEach(([x2, y2], i) => (i ? ctx.lineTo(x2, y2) : ctx.moveTo(x2, y2))); ctx.closePath();
      ctx.clip();
      ctx.lineJoin = 'round';
      for (const [wd, al] of [[64, 0.05], [38, 0.06], [18, 0.08], [7, 0.1]]) {
        ctx.strokeStyle = `rgba(255, 250, 235, ${al * this.progress})`; ctx.lineWidth = wd * u;
        ctx.beginPath(); pts.forEach(([x2, y2], i) => (i ? ctx.lineTo(x2, y2) : ctx.moveTo(x2, y2))); ctx.closePath(); ctx.stroke();
      }
      ctx.restore();
      drawPaths2(ctx, paths, this.progress, { color: '#f59f00', width: 3.5 * u, u });
    } else if (this.style === 'pulse') {
      // A beating part (a heart, a pump, a signal): a steady ring plus two rings that swell out
      // and fade, "lub-dub", over and over while the lesson runs (it is `alive`).
      const cx = x + w / 2, cy = y + h / 2, rx = w / 2 + 8 * u, ry = h / 2 + 8 * u;
      const t = (now % 1100) / 1100;
      ctx.save();
      ctx.strokeStyle = color;
      for (const t0 of [0, 0.22]) {
        const k = t - t0;
        if (k < 0 || k > 0.6) continue;
        const q = k / 0.6;
        ctx.lineWidth = (7 - 4 * q) * u;
        ctx.globalAlpha = this.alpha * (1 - q) * 0.85 * this.progress;
        ctx.beginPath(); ctx.ellipse(cx, cy, rx * (1 + 0.28 * q), ry * (1 + 0.28 * q), 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
      paths = [sketchPath(circlePoints(cx, cy, rx, ry, 34), this.seed, { wobble: 1.2 })];
    } else if (this.style === 'circle') {
      paths = [sketchPath(circlePoints(x + w / 2, y + h / 2, w / 2 + 10 * u, h / 2 + 9 * u, 34), this.seed, { wobble: 1.6 })];
    } else if (this.style === 'underline') {
      // Right under the box's own bottom edge (not the padded one) and thin: the thick bar 7 px
      // lower lay on the next line's words (tester run 7, 2026-12-09).
      const yb = b.y + b.h + 2 * u;
      paths = [sketchPath([[b.x - 2 * u, yb + 0.6 * u], [b.x + b.w + 2 * u, yb]], this.seed, { wobble: 0.5 })];
      width = 3 * u;
    } else if (this.style === 'highlight') {
      this.drawHighlight(ctx, x, y, w, h, u, color);
    } else {
      paths = [sketchPath([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y + 2 * u]], this.seed, { wobble: 1.3 })];
    }
    if (paths && this.style !== 'loop') drawPaths2(ctx, paths, this.progress, { color, width, u });
    if (this.label && this.labelRect && this.progress > 0.6) this.drawLabel(ctx, s, Math.min(1, (this.progress - 0.6) / 0.4));
    ctx.restore();
  }
  // Guidance (renderer/guide.js): the thing to tap, lit like a soft lamp, not circled (owner,
  // 2026-12-07: "just highlight the area like Clicky"). A warm see-through fill, a glowing edge
  // that breathes, and two ripples going out when it appears so the eye finds it. It is taken
  // away as soon as the window scrolls or changes, so it never sits on the wrong thing.
  drawSpot(ctx) {
    const b = this.bounds();
    const u = 1 / (this.stage.s || 1);
    const pad = 6 * u, r = 8 * u;
    const x = b.x - pad, y = b.y - pad, w = b.w + 2 * pad, h = b.h + 2 * pad;
    const now = performance.now();
    const age = now - (this.born || now);
    const k = 0.5 + 0.5 * Math.sin(now / 260);
    ctx.save();
    ctx.globalAlpha *= this.alpha * Math.min(1, age / 180);
    ctx.fillStyle = `rgba(255, 196, 72, ${0.14 + 0.06 * k})`;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
    ctx.shadowColor = 'rgba(255, 176, 32, 0.95)';
    ctx.shadowBlur = (12 + 12 * k) * u;
    ctx.strokeStyle = `rgba(255, 170, 20, ${0.75 + 0.25 * k})`;
    ctx.lineWidth = 2.5 * u;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.stroke();
    ctx.shadowBlur = 0;
    for (const t0 of [0, 450]) { // two ripples, once
      const q = (age - t0) / 900;
      if (q < 0 || q > 1) continue;
      const g = 18 * q * u;
      ctx.globalAlpha = this.alpha * (1 - q) * 0.8;
      ctx.lineWidth = (3 - 2 * q) * u;
      ctx.beginPath(); ctx.roundRect(x - g, y - g, w + 2 * g, h + 2 * g, r + g); ctx.stroke();
    }
    ctx.restore();
  }
  // A highlighter pen: a crisp, flat fluorescent band over the words, square-cut like a real
  // marker stroke, with a thin solid edge so it shows on white and on dark pages alike. No glow,
  // no blur, no wobbly under-stroke (owner 2026-12-11: "very sharp high marker yellow"; the old
  // soft glowing band read as fuzzy). The overlay cannot multiply with the page under it, so the
  // band is see-through enough to keep the words readable.
  drawHighlight(ctx, x, y, w, h, u, color) {
    const p = this.progress, r = 2 * u;
    const wp = w * Math.min(1, p / 0.8); // the band sweeps in from the left, like a marker
    if (wp <= 0) return;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, wp, h, r);
    ctx.fillStyle = rgba(color, 0.45);
    ctx.fill();
    ctx.lineWidth = 2 * u; ctx.strokeStyle = color; ctx.stroke();
    // A hairline dark rim outside the edge: the band's border shows on a white page too.
    ctx.beginPath(); ctx.roundRect(x - 1.5 * u, y - 1.5 * u, wp + 3 * u, h + 3 * u, r + 1.5 * u);
    ctx.lineWidth = 1 * u; ctx.strokeStyle = 'rgba(10, 12, 16, 0.4)'; ctx.stroke();
    ctx.restore();
  }
  // The dashed ring of a spotlight round the mark (turns slowly while me points at it).
  drawRing(ctx, x, y, w, h, u, color, now) {
    const cx = x + w / 2, cy = y + h / 2;
    const rx = Math.max(w / 2 + 16 * u, 26 * u), ry = Math.max(h / 2 + 14 * u, 22 * u);
    const left = (this.ringUntil - now) / 600;
    const a = Math.min(1, left, (now - this.ringFrom) / 250);
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.lineCap = 'round';
    ctx.setLineDash([12 * u, 9 * u]);
    ctx.lineDashOffset = -(now / 28) * u;
    const ring = () => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke(); };
    ctx.strokeStyle = 'rgba(10, 12, 16, 0.45)'; ctx.lineWidth = 8.5 * u; ring();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'; ctx.lineWidth = 6.5 * u; ring();
    ctx.strokeStyle = color; ctx.lineWidth = 4.2 * u; ring();
    ctx.restore();
  }
  // The label is a pill chip in the mark's own colour (screen px in labelRect, set by
  // ScreenRunner.placeMarkLabel), with a solid leader to a dot on the mark. Outside the circled
  // part when there is room, its leader running in the gap above the marked line, so it never
  // sits on (or strikes through) the words being explained.
  drawLabel(ctx, s, a) {
    const r = this.labelRect, u = 1 / s, color = this.ink();
    if (r.lead) drawLeader(ctx, r.lead.map((q) => this.toStage(...q)), { color, u, alpha: Math.min(1, a * 1.5) });
    const [cx, cy] = this.toStage(r.x + r.w / 2, r.y + r.h / 2);
    drawChip(ctx, this.label, cx, cy, { color, size: LABEL_PX, u, pop: a });
  }
}

// A flow on the real screen (owner 2026-12-04: "arrows moving inside the arteries, how blood
// flows"): a soft coloured track along a path over the page, with arrowheads that keep gliding
// along it while the lesson runs. Blood through a vessel, current through a wire, water through
// a pipe, data along a line of a diagram. It is a screen mark (kind screenmark): it stays across
// scenes, me can point at it, its label is a tag beside it, and clicks still reach the app.
const FLOW_GAP = 58, FLOW_SPEED = 80; // screen px between arrowheads, px per second
// A path through points as a smooth curve (Catmull-Rom, sampled about every 6 px): a flow
// bends round its corners instead of turning sharply (owner 2026-12-05: "flow animation smoother").
function smoothPts(pts) {
  if (pts.length < 3) return pts;
  const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const steps = Math.max(2, Math.min(40, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 6)));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  out.push([...pts[pts.length - 1]]);
  return out;
}

export class ScreenFlow extends ScreenMark {
  constructor({ id, stage, pts: rawPts, color = MARK_COLOR, label = '' }) {
    const pts = smoothPts(rawPts);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    super({ id, stage, rect: { x: x0, y: y0, w: Math.max(6, Math.max(...xs) - x0), h: Math.max(6, Math.max(...ys) - y0) }, style: 'flow', label, color });
    this.pts = pts;              // screen px
    this.noBlock = true;         // a thin line: board things may cross it
    this.lens = [0];
    for (let i = 1; i < pts.length; i++) this.lens.push(this.lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.len = this.lens[this.lens.length - 1] || 1;
  }
  get alive() { return this.alpha > 0.02; }
  // Points every `step` px along the path (screen px): a flow between two marks has only its two
  // ends as points, so layout checks sample it instead.
  samples(step = 12) { const out = []; for (let d = 0; d <= this.len; d += step) { const p = this.at(d); out.push([p.x, p.y]); } return out; }
  // The point and direction at a distance along the path (screen px).
  at(d) {
    let i = 1;
    while (i < this.lens.length - 1 && this.lens[i] < d) i++;
    const a = this.pts[i - 1], b = this.pts[i], seg = this.lens[i] - this.lens[i - 1] || 1;
    const k = clamp((d - this.lens[i - 1]) / seg, 0, 1);
    return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  }
  screenRects() {
    if (this.alpha <= 0.02 || !(this.label && this.labelRect)) return [];
    const r = this.labelRect;
    return [{ x: r.x - 6, y: r.y - 6, width: r.w + 12, height: r.h + 12 }];
  }
  draw(ctx) {
    if (this.alpha <= 0) return;
    if (this.underBoard && this.stage.boardOpaque && this.stage.backdrop.alpha > 0.3) return;
    const s = this.stage.s || 1, upto = this.len * this.progress;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // The track: a wide soft band and a thin core, drawn as far as the pen has got.
    const track = [];
    for (let i = 0; i < this.pts.length; i++) {
      if (this.lens[i] <= upto) track.push(this.pts[i]);
      else { const p = this.at(upto); track.push([p.x, p.y]); break; }
    }
    const st = track.map(([x, y]) => this.toStage(x, y));
    const glowing = performance.now() < this.glowUntil;
    // A slim solid track with a dark and a light edge (reads on any page) over a faint glow. The
    // old 11 px translucent band smeared over the words it crossed (visual test, 2026-12-06).
    const line = () => { ctx.beginPath(); st.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
    ctx.strokeStyle = this.color; ctx.globalAlpha = this.alpha * (glowing ? 0.3 : 0.16); ctx.lineWidth = (glowing ? 16 : 11) / s; line();
    ctx.globalAlpha = this.alpha;
    for (const [style, w] of [['rgba(10, 12, 16, 0.4)', 8], ['rgba(255, 255, 255, 0.9)', 6], [this.color, 3.6]]) { ctx.strokeStyle = style; ctx.lineWidth = w / s; line(); }
    // The arrowheads glide along (only on the part already drawn): fewer and bigger than before,
    // solid in the colour with a white then dark rim, so each one is seen but the words between
    // them stay readable.
    const off = (performance.now() / 1000 * FLOW_SPEED) % FLOW_GAP;
    for (let d = off; d < upto - 4; d += FLOW_GAP) {
      const p = this.at(d), [x, y] = this.toStage(p.x, p.y), r = 13 / s;
      // Fade in at the start and out at the end, so they seem to come from and go somewhere.
      const fade = Math.min(1, d / 24, (this.len - d) / 24);
      ctx.globalAlpha = this.alpha * fade;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(p.ang) * r, y + Math.sin(p.ang) * r);
      ctx.lineTo(x + Math.cos(p.ang + 2.45) * r, y + Math.sin(p.ang + 2.45) * r);
      ctx.lineTo(x - Math.cos(p.ang) * r * 0.25, y - Math.sin(p.ang) * r * 0.25);
      ctx.lineTo(x + Math.cos(p.ang - 2.45) * r, y + Math.sin(p.ang - 2.45) * r);
      ctx.closePath();
      ctx.lineWidth = 3.4 / s; ctx.strokeStyle = 'rgba(10, 12, 16, 0.45)'; ctx.stroke();
      ctx.lineWidth = 1.8 / s; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.fillStyle = this.color; ctx.fill();
    }
    ctx.globalAlpha = this.alpha;
    if (this.label && this.labelRect && this.progress > 0.6) this.drawLabel(ctx, s, Math.min(1, (this.progress - 0.6) / 0.4));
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
    // Several names start alike ("Left atrium", "Left ventricle"): the one sharing the most
    // letters with pick= wins, not the first (I-90).
    if (i < 0) {
      const common = (a, b) => { let k = 0; while (k < a.length && a[k] === b[k]) k++; return k; };
      let best = 0;
      this.entries.forEach((it, j) => {
        const n = it.name.toLowerCase();
        if (!(n.startsWith(s) || s.startsWith(n))) return;
        const c = common(n, s);
        if (c > best) { best = c; i = j; }
      });
    }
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
// Kit warnings that mean a step drew less than it should (R-3): a missing object, a failed line.
const KIT_PROBLEM = /needs |step skipped|^error:|is not defined|is not a function|cannot read|undefined/i;
// A step that works on the screenshot itself (a mark, a point or arrow at px:, a lit answer line)
// or draws: a Circle answer with one is paced (ScreenRunner.flushNotes, N-3).
function pageStep(st) {
  const d = String(st?.do || '').toLowerCase();
  if (!d) return false;
  if (d === 'mark' || d === 'flow' || d === 'kit' || d === 'board') return true;
  if (d === 'answer') return st.box != null || st.rect != null;
  return ['point', 'arrow', 'draw', 'highlight'].includes(d) && /px:/i.test(JSON.stringify(st));
}
function emptyKitJson(line) {
  const t = String(line).trim();
  if (!/^\+?\{\s*"do"\s*:\s*"kit"/.test(t)) return null;
  try {
    const o = JSON.parse(t.replace(/^\+/, ''));
    return o && o.do === 'kit' && !String(o.code || '').trim() ? o : null;
  } catch { return null; }
}
export function mergeCodeBlocks(lines) {
  const out = [];
  let block = null;
  const flush = () => {
    if (!block) return;
    const kit = /^\+?\s*kit\b/i.test(block.head); // a kit step (D-032), as brain/codeblock.js
    const m = block.head.replace(/^\+?\s*(code|kit)\s*/i, '');
    const kv = {};
    m.replace(/(\w+)=("([^"]*)"|(\S+))/g, (_, k, __, q, b) => { kv[k] = q ?? b; return ''; });
    const base = block.json || {}; // an old empty JSON kit step (N-1, as brain/codeblock.js emptyKitJson)
    const title = kv.title || base.title;
    const step = kit ? { do: 'kit', caption: kv.caption || base.caption || '', code: block.lines.join('\n'), ...(title ? { title } : {}) }
      : { do: 'code', id: kv.id || 'code1', lang: kv.lang || '', title: kv.title || '', code: block.lines.join('\n') };
    out.push(`${block.head.startsWith('+') ? '+' : ''}${JSON.stringify(step)}`);
    block = null;
  };
  for (const raw of lines) {
    const line = String(raw);
    if (block) {
      // A stray `title="…"` line inside a kit block joins its head (brain/codeblock.js ATTR_LINE, R-3).
      if (/^\+?\s*kit\b/i.test(block.head) && /^\s*(caption|title)=("[^"]*"|\S+)(\s+(caption|title)=("[^"]*"|\S+))*\s*$/i.test(line)) { block.head += ` ${line.trim()}`; continue; }
      if (/^\s*\|/.test(line)) { block.lines.push(line.replace(/^\s*\| ?/, '')); continue; }
      const end = /^\s*end\s*$/i.test(line);
      flush();
      if (end) continue;
    }
    const json = emptyKitJson(line);
    if (json) { block = { head: `${line.trim().startsWith('+') ? '+' : ''}kit`, lines: [], json }; continue; }
    if (/^\+?\s*(code|kit)\b/i.test(line.trim()) && !/\b(text|code|line)=/.test(line)) { block = { head: line.trim(), lines: [] }; continue; }
    out.push(line);
  }
  flush();
  return out;
}

// ------------------------------------------------------------------------------------
// A picture Claude drew (SVG, streamed part by part). A DOM card over the canvas, glued to a
// spot on the board (stage units), scaled with the board. Parts stay hidden until `show`.
const SVGNS = 'http://www.w3.org/2000/svg';
const TITLE_H = 34, PAD = 10, CREDIT_H = 18;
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

// A smooth SVG path through points (Catmull-Rom as cubic Béziers).
function smoothD(pts) {
  const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}
// A photo's edges as dark pencil lines on a clear background (a data URL), for the sketch-in.
let sketchSeq = 0;
function edgeImage(img) {
  const W = Math.min(960, img.naturalWidth), H = Math.round((W * img.naturalHeight) / img.naturalWidth);
  if (!W || !H) return null;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H); // see-through diagrams: their lines on white
  cx.drawImage(img, 0, 0, W, H);
  const src = cx.getImageData(0, 0, W, H).data;
  const g = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = 0.299 * src[i * 4] + 0.587 * src[i * 4 + 1] + 0.114 * src[i * 4 + 2];
  const mag = new Float32Array(W * H);
  let sum = 0, sum2 = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const gx = g[i - W + 1] + 2 * g[i + 1] + g[i + W + 1] - g[i - W - 1] - 2 * g[i - 1] - g[i + W - 1];
    const gy = g[i + W - 1] + 2 * g[i + W] + g[i + W + 1] - g[i - W - 1] - 2 * g[i - W] - g[i - W + 1];
    const m = Math.hypot(gx, gy);
    mag[i] = m; sum += m; sum2 += m * m;
  }
  const n = W * H, mean = sum / n, sd = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  const t = mean + sd * 0.9;
  const out = cx.createImageData(W, H), o = out.data;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, Math.min(1, (mag[i] - t) / (t * 1.2 + 1)));
    o[i * 4] = 43; o[i * 4 + 1] = 43; o[i * 4 + 2] = 43; o[i * 4 + 3] = Math.round(a * 235);
  }
  cx.putImageData(out, 0, 0);
  return cv.toDataURL('image/png');
}

const madeName = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);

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
  get h() { return this.widthU * (this.vb[3] / this.vb[2]) + TITLE_H + PAD + (this.credit ? CREDIT_H : 0); }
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
  // A real picture (brain/photo.js): the image under the parts, and who made it (its licence asks
  // for the credit). Only a data: image URL is taken, built here, never from SVG text.
  setPhoto(url, credit) {
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(url || ''))) return;
    this.photo?.remove();
    const im = document.createElementNS(SVGNS, 'image');
    im.setAttribute('href', url);
    im.setAttribute('x', String(this.vb[0])); im.setAttribute('y', String(this.vb[1]));
    im.setAttribute('width', String(this.vb[2])); im.setAttribute('height', String(this.vb[3]));
    this.svg.insertBefore(im, this.svg.firstChild);
    this.photo = im;
    // It draws itself in like a sketch (owner 2026-12-05: "lines making drawing sketches"): its
    // edges first, traced by pencil strokes sweeping across, then the colours wash in.
    im.style.opacity = '0';
    this.sketchIn(url);
    // A tall picture would run off the board: narrower, so it is at most ~430 units high.
    this.widthU = Math.min(this.widthU, Math.round(430 * this.vb[2] / this.vb[3]));
    this.credit = String(credit || '').slice(0, 120);
    if (this.credit) {
      const c = document.createElement('div');
      c.className = 'pic-credit';
      c.textContent = this.credit;
      this.el.appendChild(c);
    }
    this.sizeCard();
    this.el.querySelector('.pic-wait')?.remove();
    this.wake();
  }
  sketchIn(url) {
    const img = new Image();
    const plain = () => { if (this.photo) this.photo.style.opacity = '1'; };
    img.onerror = plain;
    img.onload = () => {
      let edges = null;
      try { edges = edgeImage(img); } catch (e) { console.warn('photo: no sketch', e); }
      if (!edges || !this.photo) { plain(); return; }
      const [x0, y0, w, h] = this.vb;
      const id = `pic-sketch-${++sketchSeq}`;
      const mask = document.createElementNS(SVGNS, 'mask');
      mask.setAttribute('id', id);
      mask.setAttribute('maskUnits', 'userSpaceOnUse');
      // Rows of strokes, back and forth, like shading with a pencil.
      const rows = 7, rh = h / rows;
      let d = '';
      for (let r = 0; r < rows; r++) {
        const y = y0 + (r + 0.5) * rh, a = r % 2 ? x0 + w + rh : x0 - rh, b = r % 2 ? x0 - rh : x0 + w + rh;
        d += `${r ? 'L' : 'M'}${a.toFixed(0)},${(y - rh * 0.3).toFixed(0)} L${b.toFixed(0)},${(y + rh * 0.3).toFixed(0)} `;
      }
      const stroke = document.createElementNS(SVGNS, 'path');
      stroke.setAttribute('d', d);
      stroke.setAttribute('pathLength', '1');
      Object.entries({ fill: 'none', stroke: '#fff', 'stroke-width': (rh * 1.8).toFixed(0), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': '1 1', 'stroke-dashoffset': '1' }).forEach(([k, v]) => stroke.setAttribute(k, v));
      mask.appendChild(stroke);
      const lines = document.createElementNS(SVGNS, 'image');
      lines.setAttribute('href', edges);
      Object.entries({ x: x0, y: y0, width: w, height: h, mask: `url(#${id})` }).forEach(([k, v]) => lines.setAttribute(k, String(v)));
      lines.style.pointerEvents = 'none';
      this.svg.insertBefore(mask, this.photo);
      this.svg.insertBefore(lines, this.photo.nextSibling);
      const t0 = performance.now(), T = 2600;
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / T);
        stroke.setAttribute('stroke-dashoffset', String(1 - Math.min(1, k / 0.6)));
        if (this.photo) this.photo.style.opacity = String(Math.max(0, Math.min(1, (k - 0.45) / 0.45)));
        lines.style.opacity = String(1 - Math.max(0, Math.min(1, (k - 0.7) / 0.3)));
        if (k < 1 && this.el.isConnected) requestAnimationFrame(step);
        else { lines.remove(); mask.remove(); plain(); }
      };
      requestAnimationFrame(step);
    };
    img.src = url;
  }
  finish() { this.done = true; this.el.querySelector('.pic-wait')?.remove(); this.wake(); }

  // ---- flows on the picture (owner 2026-12-05: "show how things work in the images")
  // Something moving through the picture from part to part (blood through the heart, water up a
  // plant): a smooth line draws itself through the parts' middles, then glowing beads with
  // short tails glide along it for the rest of the lesson.
  partCenter(name) {
    const g = this.parts.get(name);
    if (!g) return null;
    // A part already shown: the browser measures it. One not shown yet (not in the picture, so
    // it has no size): from its shapes' own coordinates. A photo's part is its ring (a path)
    // and its name: the ring's middle is the part's.
    const shape = this.photo ? g.querySelector('path') : null;
    if (g.isConnected) {
      try { const b = (shape || g).getBBox(); if (b.width || b.height) return [b.x + b.width / 2, b.y + b.height / 2]; } catch { /* not rendered yet: no box, use the fallback below */ }
    }
    const xs = [], ys = [];
    const pair = (x, y) => { if (Number.isFinite(x) && Number.isFinite(y)) { xs.push(x); ys.push(y); } };
    for (const el of shape ? [shape] : g.querySelectorAll(DRAWN)) {
      if (el.localName === 'path') {
        // Every "x,y" or "x y" pair of plain numbers (M, L, C… coordinates; arcs come out roughly right).
        const nums = (el.getAttribute('d') || '').match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) || [];
        if (/[a-z]/.test((el.getAttribute('d') || '').replace(/e-?\d/gi, '').replace(/[MLCSQTZHV]/g, ''))) continue; // relative commands: skip
        for (let i = 0; i + 1 < nums.length; i += 2) pair(nums[i], nums[i + 1]);
      } else if (el.localName === 'circle' || el.localName === 'ellipse') {
        const cx = +el.getAttribute('cx'), cy = +el.getAttribute('cy'), rx = +(el.getAttribute('r') ?? el.getAttribute('rx')), ry = +(el.getAttribute('r') ?? el.getAttribute('ry'));
        pair(cx - rx, cy - ry); pair(cx + rx, cy + ry);
      } else if (el.localName === 'rect') {
        const x = +el.getAttribute('x') || 0, y = +el.getAttribute('y') || 0;
        pair(x, y); pair(x + (+el.getAttribute('width') || 0), y + (+el.getAttribute('height') || 0));
      } else {
        const nums = (el.getAttribute('points') || `${el.getAttribute('x1')},${el.getAttribute('y1')} ${el.getAttribute('x2')},${el.getAttribute('y2')}`).match(/-?\d*\.?\d+/g)?.map(Number) || [];
        for (let i = 0; i + 1 < nums.length; i += 2) pair(nums[i], nums[i + 1]);
      }
    }
    if (!xs.length) return null;
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  }
  async addFlow({ id, parts, color = '#e03131', label = '' }, clock) {
    // A part the picture does not have (the lungs on a heart diagram) breaks the line there instead
    // of joining its neighbours: right ventricle → [lungs] → left atrium drew a line straight
    // across the heart's wall (live heart lesson, 2026-12-05, I-89). The beads jump the gap.
    const runs = [[]];
    for (const n of parts) {
      const c = this.partCenter(this.resolvePart(n));
      if (c) runs[runs.length - 1].push(c);
      else if (runs[runs.length - 1].length) runs.push([]);
    }
    const lines = runs.filter((r) => r.length >= 2);
    if (!lines.length) return false;
    const pts = lines.reduce((a, r) => (r.length > a.length ? r : a)); // the label goes on the longest stretch
    const old = this.flows?.get(id);
    if (old) old.g.remove();
    // Earlier flows keep running, a little paler, but only the newest keeps its label: four
    // labelled flows on one heart photo put their words on top of each other (I-89).
    for (const f of this.flows?.values() || []) {
      if (f.id === id) continue;
      if (f.text) f.text.style.opacity = '0';
      f.g.style.opacity = '0.6';
    }
    const [, , w] = this.vb;
    const g = document.createElementNS(SVGNS, 'g');
    const d = lines.map((r) => smoothD(r)).join(' ');
    const mk = (attrs) => { const e = document.createElementNS(SVGNS, 'path'); e.setAttribute('d', d); e.setAttribute('pathLength', '1'); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); g.appendChild(e); return e; };
    const band = mk({ fill: 'none', stroke: color, 'stroke-opacity': 0.3, 'stroke-width': (w / 24).toFixed(1), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 });
    const core = mk({ fill: 'none', stroke: color, 'stroke-opacity': 0.9, 'stroke-width': (w / 150).toFixed(1), 'stroke-linecap': 'round', 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 });
    const beads = document.createElementNS(SVGNS, 'g');
    g.appendChild(beads);
    let text = null;
    if (label) {
      text = document.createElementNS(SVGNS, 'text');
      const mid = pts[Math.floor((pts.length - 1) / 2)], nxt = pts[Math.floor((pts.length - 1) / 2) + 1];
      const fs = Math.round(Math.max(16, Math.min(30, w / 30)));
      Object.entries({ x: ((mid[0] + nxt[0]) / 2).toFixed(0), y: ((mid[1] + nxt[1]) / 2 - fs * 0.8).toFixed(0), 'text-anchor': 'middle', 'font-family': 'Patrick Hand, Comic Sans MS, cursive', 'font-size': fs,
        fill: color, stroke: '#fff', 'stroke-width': (fs / 4).toFixed(1), 'paint-order': 'stroke', 'stroke-linejoin': 'round' }).forEach(([k, v]) => text.setAttribute(k, String(v)));
      text.textContent = String(label).slice(0, 30);
      text.style.opacity = '0';
      g.appendChild(text);
    }
    this.svg.appendChild(g);
    const len = core.getTotalLength();
    const flow = { id, g, core, beads, len, color, text, t0: performance.now(), n: Math.max(3, Math.round(len / (w / 8))), r: w / 70 };
    (this.flows ||= new Map()).set(id, flow);
    await clock.tween(Math.max(700, Math.min(1600, len * 2)), (k) => {
      band.setAttribute('stroke-dashoffset', String(1 - k));
      core.setAttribute('stroke-dashoffset', String(1 - k));
      if (text) text.style.opacity = String(Math.max(0, (k - 0.6) / 0.4));
    });
    for (const e of [band, core]) { e.removeAttribute('stroke-dasharray'); e.removeAttribute('stroke-dashoffset'); }
    this.startBeads();
    return true;
  }
  startBeads() {
    if (this.beading) return;
    this.beading = true;
    const tick = () => {
      if (!this.el.isConnected || !this.flows?.size) { this.beading = false; return; }
      const now = performance.now();
      for (const f of this.flows.values()) {
        if (!f.dots) {
          f.dots = [];
          for (let i = 0; i < f.n; i++) {
            const one = [];
            // A bead and its fading tail (3 smaller, paler circles behind it).
            for (let j = 0; j < 4; j++) {
              const c = document.createElementNS(SVGNS, 'circle');
              c.setAttribute('r', (f.r * (1 - j * 0.2)).toFixed(1));
              c.setAttribute('fill', j ? f.color : '#fff');
              c.setAttribute('fill-opacity', j ? String(0.55 - j * 0.14) : '0.95');
              if (!j) { c.setAttribute('stroke', f.color); c.setAttribute('stroke-width', (f.r * 0.55).toFixed(1)); }
              one.push(c);
            }
            for (const c of one.slice().reverse()) f.beads.appendChild(c);
            f.dots.push(one);
          }
        }
        const speed = Math.max(60, f.len / 3.2); // units per second: about 3 s end to end
        const gap = f.len / f.n;
        f.dots.forEach((one, i) => {
          const d0 = (((now - f.t0) / 1000) * speed + i * gap) % f.len;
          one.forEach((c, j) => {
            const d = d0 - j * f.r * 1.3;
            if (d < 0) { c.setAttribute('visibility', 'hidden'); return; }
            const p = f.core.getPointAtLength(d);
            c.setAttribute('visibility', 'visible');
            c.setAttribute('cx', p.x.toFixed(1)); c.setAttribute('cy', p.y.toFixed(1));
            // Fade in at the start and out at the end: it comes from somewhere and goes on.
            c.style.opacity = String(Math.min(1, d0 / (gap * 0.5), (f.len - d0) / (gap * 0.5)));
          });
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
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
      try { len = el.getTotalLength(); } catch { /* not a path element: length stays 0 */ }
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
  // Fades a shown part away (a photo's last ring); it can be shown again.
  hide(name, clock) {
    const g = this.parts.get(name);
    if (!g || !this.shown.has(name)) return;
    this.shown.delete(name);
    this.glow(name, false);
    clock.tween(350, (k) => { g.style.opacity = String(1 - k); }).then(() => { if (!this.shown.has(name)) { g.remove(); g.style.removeProperty('opacity'); } });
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
  #pics-under { position: fixed; left: 0; top: 0; width: 0; height: 0; pointer-events: none; z-index: -1; }
  .pic { position: fixed; left: 0; top: 0; transform-origin: 0 0; box-sizing: border-box; pointer-events: none;
    padding: ${PAD}px; padding-top: 0; background: #fffdf6; border: 2px solid #1f2328; border-radius: 14px 16px 13px 15px;
    box-shadow: 0 0 0 4px rgba(255,255,255,0.7), 0 6px 18px rgba(0,0,0,0.18); }
  .pic-title { height: ${TITLE_H}px; line-height: ${TITLE_H}px; text-align: center; color: #1f2328; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    font-family: 'Patrick Hand', 'Comic Sans MS', sans-serif; font-size: 21px; padding: 0 10px; }
  .pic-drawing { position: relative; }
  .pic-drawing svg { display: block; overflow: visible; }
  .pic-credit { height: ${CREDIT_H}px; line-height: ${CREDIT_H}px; text-align: right; color: #8c959f; font: 11px system-ui, sans-serif;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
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
// meaning needs a pointer and a sentence, not a drawing. The board opens only with the Whiteboard
// switch on (D-016: off = nothing opens; board things are skipped, the page itself is animated).
// Things that work without the board: the screen actions, speech, poses, moods, waits, notes.
//
// Quick answers (owner, 2026-12-01): every question now starts like that, circled or not
// (unless the ask box switch says Whiteboard). "Which TTS can I use?" gets a few bubbles and a
// note card next to the stickman, where it stands; a whiteboard lesson starts with `board`.
const OFF_BOARD_OK = new Set(['answer', 'mark', 'point', 'say', 'think', 'pose', 'mood', 'wait', 'face', 'highlight', 'underline', 'circle', 'board', 'clear', 'remove', 'walk', 'run', 'nod', 'shrug', 'cheer', 'anim', 'dance', 'celebrate', 'jump', 'shock', 'meta', 'learn', 'note', 'code',
  // A picture is a card beside the stickman on the page, not a reason to open a board (I-76).
  'picture', 'photo', 'show', 'reveal', 'flow',
  // So is a 3D card (D-019): "I saw a jet on a web page, show me it in 3D and inside".
  'model3d', 'part3d', 'molecule', 'glow', 'cut', 'explode', 'spin', 'view', 'angle']);
// Two screen maps (pxToScreen) that place the same picture at the same spot.
const sameMap = (a, b) => !!a && !!b && ['x', 'y', 'w', 'h', 'sentW', 'sentH'].every((k) => a[k] === b[k]);
const BOARD_LIMITS = { x0: 12, y0: 66, x1: 988, y1: 588 };
// What a kit lesson may still play in the drawing patch besides what works off the board.
const PATCH_OK = new Set(['kit', 'model3d', 'part3d', 'photo', 'picture', 'title']);
// Show all (notes panel): answer lines already in the panel, and section marks whose heading is
// already there. Symbols: a step's structuredClone (the lesson bar's record, for Replay) drops
// them, so a replay writes its notes again.
const SHOWN = Symbol('shown'), HEAD_DONE = Symbol('headDone');
// kit: the kit card draws over the board while the stickman is still running to it (D-032).
const WHILE_RUNNING = new Set(['board', 'title', 'say', 'think', 'mood', 'meta', 'learn', 'memo', 'answer', 'picture', 'photo', 'wait', 'kit']);
export class ScreenRunner extends Runner {
  constructor(stage, { picLayer, picUnder } = {}) {
    super(stage);
    this.picLayer = picLayer;
    this.picUnder = picUnder || picLayer; // pictures (under the canvas on the desktop, I-76)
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
    this.made3d = new Map();        // 3D models the AI is building for this lesson (D-019), by id
    this.skipped3d = new Set();     // made models a replay can't build: their lines are skipped
    this.kitCard = null;            // the lesson's kit card (D-032), made by its first kit step
    // The answer text (D-034): `answer` lines go into the answer card (chat.js hosts them).
    this.notes = new AnswerNotes({ onCopy: (t) => this.onCopy?.(t) });
    this.notes.onShowAll = () => this.showAllNotes();
    // Speech bubbles keep off the card (layout.js obstacles; it reads width/height, a DOMRect's names).
    // The answer card (chat.js gives width/height): its size was read as w/h and came out NaN, so
    // speech bubbles never kept off the card (owner 2026-12-11: "Sticky speaking behind the chat window").
    stage.notesWindow = () => { const r = this.notes.rect(); return r && { x: r.x, y: r.y, width: r.width ?? r.w, height: r.height ?? r.h }; };
    // Drawing on demand (docs/working/answer-card.md): a kit lesson draws in a patch beside the
    // answer card, with no whiteboard. patchHost({ big }) (app.js) → { rect, spot, side } in
    // screen px; patch is this lesson's, kitBig is ⤢ Bigger. Engine lessons keep their board.
    this.patchMode = true;
    this.patchHost = null;
    this.patch = null;
    this.kitBig = false;
    const f = stage.onFrame;
    let lastFrame = performance.now();
    stage.onFrame = () => {
      f?.();
      const now = performance.now();
      this.kitCard?.tick(Math.min(100, now - lastFrame));
      lastFrame = now;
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
    // Steps that may play while the stickman still runs to the board (see openBoard).
    if (this.boardRun && step && typeof step === 'object' && !WHILE_RUNNING.has(String(step.do))) { const run = this.boardRun; return run.then(() => this.exec(step)); }
    if (step && typeof step === 'object' && !step._sm) {
      step = { ...step, _sm: true };
      this.curStepText = [step.do, step.id ?? step.who ?? step.item ?? step.target ?? '', typeof step.text === 'string' ? `"${step.text.slice(0, 40)}"` : ''].filter(Boolean).join(' ');
      for (const k of ['at', 'to', 'from', 'target', 'near', 'right', 'left', 'above', 'below']) {
        if (this.parsePx(step[k])) step[k] = this.anchorFor(step[k]) || undefined;
      }
      const d = String(step.do || '').toLowerCase();
      // A kit step with no board up: the drawing patch opens (it needs no whiteboard, so the
      // Answers setting "Draw when I ask" does not skip it).
      if (d === 'kit' && this.kitLesson && this.patchMode && this.onScreen && this.patchHost) return this.openPatch().then(() => super.exec(step));
      // In the patch there is no board: its title goes to the kit card, other board things are skipped.
      if (this.patch && !this.inPart) {
        if (d === 'title') { this.patchTitle = String(step.text || ''); return Promise.resolve(); }
        if (!this.offBoardOk(step) && !PATCH_OK.has(d)) { console.warn('drawing patch: skipped', step.do); return Promise.resolve(); }
      }
      if (this.onScreen && !this.offBoardOk(step)) {
        // Whiteboard OFF (owner 2026-12-04, supersedes 2026-12-02's bare drawing area): nothing
        // opens; no board, no dimmed drawing area beside the circle. A board thing (icon, box,
        // row, title...) is skipped; the lesson goes on with what works on the page.
        if (!this.boardAllowed) { console.warn('whiteboard off: skipped', step.do); return Promise.resolve(); }
        return this.openBoard().then(() => super.exec(step));
      }
    }
    return super.exec(step);
  }
  // Tap a thing → Show me again / Explain this part (I-74) is for whiteboard lessons; on the page
  // the marks and the circle are not taps (clicks go through to the app).
  thingAt(sx, sy) { return this.onScreen ? null : super.thingAt(sx, sy); }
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
  // Where the stickman stands to explain a screen thing: beside it, so its arm points at it
  // (card-layout.js standSpot). null: no room round it, he stays where he is.
  standBeside(rect) {
    const st = this.stage, me = this.main;
    const spot = (r) => standSpot({ W: st.W, H: st.H, rect: r, me: [me.x * st.s + st.ox, me.y * st.s + st.oy], s: st.s });
    // A mark inside the circle: stand beside the circle (never on the words being explained).
    // Guidance (renderer/guide.js): the "circle" is the whole shared window, so the stickman
    // runs to the thing to tap instead, as a friend pointing at the screen would.
    let to = null;
    const circMark = st.props.get('circ');
    const circ = circMark?.guide ? null : circMark?.rect;
    if (circ && rect !== circ && rect.x >= circ.x - 4 && rect.y >= circ.y - 4 && rect.x + rect.w <= circ.x + circ.w + 4 && rect.y + rect.h <= circ.y + circ.h + 4) to = spot(circ);
    // No room beside the circle (it fills the screen): beside the mark itself.
    to ||= spot(rect);
    return to && st.toStage(...to);
  }
  // `board`: the whiteboard comes in (on the side away from the circle) and the stickman runs to it.
  async do_board() { return this.kitLesson && this.patchMode && this.patchHost ? this.openPatch() : this.openBoard(); } // a kit lesson draws in a patch
  // A kit step (D-032): the AI's animation code for one step plays in the sandboxed kit card that
  // lies over the board (renderer/engine/kitcard.js); this waits until that step's animation is
  // over. A step that fails or never ends is logged and the lesson goes on (forgiving scripts).
  // The caption shows in the kit's own caption bar, in the band the kit keeps free (a speech bubble
  // covered the drawing: live check 2026-12-09); the stickman explains with his hands meanwhile.
  // The next step waits for the animation and the words.
  // In a kit lesson a `photo` line only asks for a picture (the brain searches); it arrives as
  // pic events (app.js → kitPicture) and the kit's K.photo shows it in the card.
  kitPicture(ev) {
    const id = String(ev.pic || '');
    if (!id) return;
    // An SVG picture (the illustrator's, ev.svgPic): its events go to the card in order, as they
    // come; those before the card exists wait in a queue.
    if (ev.svgPic) {
      (this.kitSvgAll ||= []).push(ev); // Back rebuilds the card and sends them again (I-168)
      if (this.kitCard) this.kitCard.picture(id, ev);
      else (this.kitSvgQueue ||= []).push(ev);
      return;
    }
    const p = (this.kitPhotos ||= new Map()).get(id) || {};
    if (ev.head) Object.assign(p, { boxes: ev.boxes || {}, w: ev.w, h: ev.h });
    if (ev.photo) Object.assign(p, { src: ev.photo, credit: ev.credit });
    if (ev.done) p.settled = true;
    if (ev.done && !ev.ok && !p.src) p.failed = true;
    this.kitPhotos.set(id, p);
    if (p.settled && !p.sent && this.kitCard) { p.sent = true; this.kitCard.photo(id, p); }
  }
  // The brain's 'end': every picture of this lesson has come (or never will).
  kitPhotosDone() {
    this.kitPhotosEnded = true;
    for (const [id, p] of this.kitPhotos || []) if (!p.settled) { p.settled = true; p.failed = !p.src; }
    if (this.kitCard) { for (const [id, p] of this.kitPhotos || []) if (!p.sent) { p.sent = true; this.kitCard.photo(id, p); } this.kitCard.photosDone(); }
  }
  // What the kit asks of the app (K.model3d in kit.js): a 3D card made by a `model3d` line of this
  // lesson, laid over the kit's canvas where the kit keeps its place, then driven by the kit's code.
  // Only models of this lesson, only these verbs, values as short text.
  async kitHost(req) {
    // A maths formula (K.math): the app draws it as an SVG; the card only gets the picture.
    if (req.do === 'math') {
      if (!window.overlay?.mathSvg) return false;
      const r = await window.overlay.mathSvg(String(req.tex || '').slice(0, 400)).catch(() => null);
      return r && (r.svg || r.error) ? { svg: r.svg ? String(r.svg) : '', w: Number(r.w) || 0, h: Number(r.h) || 0, error: r.error ? String(r.error) : '' } : false;
    }
    // An icon the kit does not draw itself (K.icon, K.box's icon…): the same line-icon search as
    // engine lessons (Tabler, iconlib.js), sent as SVG path data. Line icons only, never the
    // colour pictures: the kit draws in ink on paper.
    if (req.do === 'icon') {
      const kind = String(req.kind || '').slice(0, 40);
      const hit = kind ? findIcon(specificKind(kind, String(req.label || '').slice(0, 80)), { lineOnly: true }) : null;
      return hit?.ds?.length ? { name: String(hit.name), ds: hit.ds.slice(0, 40).map(String) } : false;
    }
    const id = String(req.id || '').slice(0, 24);
    const spec = this.kitModels?.get(id);
    if (!spec || !this.kitCard) return false;
    // The kit does not wait for its place to be made before asking for more (ready, show…):
    // every other request waits for the card.
    this.kitMaking ||= new Map();
    if (req.do !== 'model3d') await this.kitMaking.get(id);
    else if (!this.kitMaking.has(id)) {
      const making = this.kitPlaceModel(id, spec, req);
      this.kitMaking.set(id, making.catch(() => false));
      return making;
    }
    const card = this.made3d.get(id);
    const live = card && this.stage.props.get(id) === card;
    const num = (v, d) => (Number.isFinite(+v) ? +v : d);
    if (req.do === 'model3d') { // a second place for the same model: it moves there
      if (!live) return false;
      const [cx, cy] = this.kitCard.kitToStage(num(req.x, 640), num(req.y, 360));
      card.x = cx; card.y = cy; card.alpha = 1;
      return true;
    }
    if (!live) return false;
    if (req.do === 'hide') { this.fadeRemove(card, 300); return true; }
    if (req.do === 'ready') {
      const until = performance.now() + Math.max(0, Math.min(60000, num(req.ms, 25000)));
      while (!card.model.parts.length && !card.done && performance.now() < until && !this.stopRequested) await new Promise((r) => setTimeout(r, 200));
      return card.model.parts.length > 0;
    }
    if (req.do === 'show') { await this.showMade(card, req.part == null ? null : String(req.part).slice(0, 40)); return true; }
    if (req.do === 'set') {
      const o = {};
      for (const key of ['view', 'spin', 'cut', 'explode', 'run', 'glow', 'labels', 'flow', 'stop']) {
        const v = req.opts?.[key];
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') o[key] = String(v).slice(0, 200);
      }
      if (Object.keys(o).length) await this.clock.wait(card.setOptions(o));
      return true;
    }
    if (req.do === 'at') {
      const p = card.model.parts.find((x) => x.id === madeName(String(req.part || '')));
      const at = p && card.partPoint(p.id);
      return at ? this.kitCard.stageToKit(at[0], at[1]) : false;
    }
    return false;
  }
  async kitPlaceModel(id, spec, req) {
    const num = (v, d) => (Number.isFinite(+v) ? +v : d);
    const kx = num(req.x, 640), ky = num(req.y, 360), kw = Math.max(100, num(req.w, 600)), kh = Math.max(80, num(req.h, 420));
    const k = this.kitCard.kitScale();
    const size = Math.max(0.4, Math.min(1.6, Math.min((kw * k) / 600, (kh * k) / 400)));
    await this.do_model3d({ ...spec, _kit: true, size });
    const made = this.made3d.get(id);
    if (!made || !this.kitCard) return false;
    const [cx, cy] = this.kitCard.kitToStage(kx, ky);
    made.x = cx; made.y = cy;
    return true;
  }
  openKitCard(title) {
    // captions: false: he says each step in his own speech bubble (owner, 2026-12-09), placed in the
    // card's bottom strip (layout.js obstacles keep it off the drawing), not in a caption bar.
    // A warning about a missing object or a broken line ("K: tween needs an object and props",
    // "step skipped: …") marks this step as bad: the lesson is not kept for reuse (R-3).
    const onWarn = (t) => { console.warn('[kit]', t); if (KIT_PROBLEM.test(t) && this.kitAt != null) (this.kitBad ||= new Set()).add(this.kitAt); };
    this.kitCard = new KitCard({ stage: this.stage, layer: this.picUnder, title, captions: false, style: this.ageStyle || null, onWarn, onHost: (req) => this.kitHost(req), onFocus: (x, y) => this.kitFocus(x, y), place: this.patch ? () => this.patch?.rect : null });
    for (const [id, p] of this.kitPhotos || []) if (p.settled && !p.sent) { p.sent = true; this.kitCard.photo(id, p); }
    for (const ev of (this.kitSvgQueue || []).splice(0)) this.kitCard.picture(String(ev.pic), ev);
    if (this.kitPhotosEnded) this.kitCard.photosDone();
    // Still running to the board: the caption bar waits until he is there (he covered it).
    const run = this.boardRun, card = this.kitCard;
    if (run) { card.holdCaption(true); run.then(() => card.holdCaption(false), () => card.holdCaption(false)); }
    this.onKitChange?.(); // the lesson controls show Back and Next
  }
  // The brain's 'kithead': the first kit step's caption line came, its code is still being
  // written (0.9-1.3 s on Sonnet, 2026-12-09). The card opens now with the lesson's title, so the
  // board shows the lesson starting a second sooner; do_kit then finds the card made.
  kitHead({ title } = {}) {
    if (!this.kitLesson || this.kitCard || this.kitFailed || this.onScreen) return;
    this.openKitCard(String(title || ''));
  }
  async do_kit(step) {
    if (this.kitFailed) return; // broken: the engine's lesson is on its way (onKitBroken)
    if (this.shotKitBreak && !this.kitRuns) step = { ...step, code: this.shotKitBreak === 'stuck' ? 'while (true) {}' : 'throw new Error(\'test break\')' }; // dev: SHOT_KIT_BREAK
    this.kitRuns = (this.kitRuns || 0) + 1;
    if (!this.kitCard) {
      const titles = (this.played || []).filter((s) => s?.do === 'title' && s.text);
      this.openKitCard(step.title || titles[titles.length - 1]?.text || this.patchTitle || '');
    }
    const caption = String(step.caption || '').trim();
    (this.kitSteps ||= []).push({ caption, code: String(step.code || '') });
    const r = await this.playKit(this.kitSteps.length - 1);
    if (r.ok) { this.kitOk = (this.kitOk || 0) + 1; this.kitFailsInRow = 0; await this.kitNav(); return; }
    console.warn('kit step failed:', r.error);
    this.kitFails = (this.kitFails || 0) + 1;
    if (this.stopRequested) return;
    this.kitFailsInRow = (this.kitFailsInRow || 0) + 1;
    const why = kitBroken({ card: !!r.card, ok: this.kitOk || 0, failsInRow: this.kitFailsInRow });
    if (why) this.breakKit(why);
  }
  // One kit step: the card plays its code while he says its caption. Next (kitNext) cuts both short.
  async playKit(i) {
    const st = this.kitSteps[i];
    this.kitAt = i;
    this.onKitChange?.();
    let skip;
    const skipped = new Promise((resolve) => { skip = resolve; this.kitSkipNow = resolve; });
    const t0 = performance.now();
    const [r] = await Promise.all([this.kitCard.step(st.caption, st.code), Promise.race([this.speakCaption(st.caption), skipped])]);
    this.kitCard?.setRate(1);
    // Time to look (I-234: a turtle lesson's steps drew in 2 to 4 s and the photo was gone before
    // it could be read). The step stays up until it has been on screen for kitHoldMs(); Next ends
    // the hold. With Settings → Answers → "Wait for me" it then waits for Next (or Back).
    if (r?.ok && this.kitCard && !this.stopRequested && this.kitBackTo == null) {
      const shown = (performance.now() - t0) * (this.clock.speed || 1);
      // A young child or an older adult gets more time to look at each step (brain/audience.js ageOf).
      const rest = kitHoldMs(st.code) * (AGE_HOLD[this.ageStyle] || 1) - shown;
      if (rest > 0) await Promise.race([this.clock.wait(rest), skipped]);
      if (this.waitSteps && this.kitBackTo == null && !this.stopRequested && this.kitCard) {
        this.kitWaiting = true;
        this.onKitChange?.();
        await skipped;
        this.kitWaiting = false;
        this.onKitChange?.();
      }
    }
    skip(); // nothing waits on it after this step
    if (this.kitSkipNow === skip) this.kitSkipNow = null;
    this.kitCard?.setRate(1);
    return r;
  }
  // Back and Next on the lesson controls (I-168). Next: the step playing now finishes at once
  // (its animations fast-forward, the speech stops) and the lesson goes on. Back: the same, then
  // the card is rebuilt up to the step before (earlier steps run fast and silent) and the lesson
  // plays again from there. Steps not written yet cannot be skipped to.
  kitCanNav() { return !!this.kitCard && this.kitAt != null && !this.kitFailed && !this.inPart && !this.stopRequested; }
  kitNext() {
    if (!this.kitCanNav()) return false;
    this.stage.clock.paused = false;
    this.kitCard.setRate(80);
    this.dropBubble();
    this.kitSkipNow?.();
    return true;
  }
  kitBack() {
    if (!this.kitCanNav()) return false;
    this.kitBackTo = Math.max(0, this.kitAt - 1);
    return this.kitNext();
  }
  async kitNav() {
    while (this.kitBackTo != null && !this.stopRequested && this.kitCard && !this.kitFailed) {
      const to = this.kitBackTo;
      this.kitBackTo = null;
      const title = this.kitCard.title || '';
      this.kitCard.remove();
      for (const p of (this.kitPhotos || new Map()).values()) p.sent = false;
      this.kitSvgQueue = (this.kitSvgAll || []).slice();
      this.openKitCard(title);
      const card = this.kitCard;
      card.setRate(400);
      card.holdCaption(true);
      for (let i = 0; i < to && !this.stopRequested; i++) await card.step(this.kitSteps[i].caption, this.kitSteps[i].code);
      card.setRate(1);
      card.holdCaption(false);
      for (let i = to; i < this.kitSteps.length && !this.stopRequested; i++) {
        await this.playKit(i);
        if (this.kitBackTo != null) break;
      }
    }
  }
  // The kit lesson is broken: no more kit steps; app.js asks for the engine's lesson instead.
  breakKit(why) {
    if (this.kitFailed) return;
    this.kitFailed = why;
    console.warn('kit lesson broken:', why);
    if (this.inPart) return; // a detour's answer broke: the lesson itself is fine (no engine redo)
    // A live lesson is asked again for the engine's version (app.js kitFallback). A replay or a
    // saved lesson has nothing to fall back to: the empty patch goes and he says so, instead of a
    // blank drawing area for the whole lesson and "Replay drawing" after it (UI review N-1).
    if (!this.onKitBroken?.(why)) this.giveUpDrawing();
  }
  giveUpDrawing() {
    this.drawingFailed = true;
    // The rest is a written answer (V-4): its lines all in the card, his says left out, a quick end.
    this.writtenAnswer = true;
    this.showAllNotes();
    const c = this.kitCard;
    this.kitCard = null;
    this.kitSteps = []; this.kitAt = null; this.kitBackTo = null;
    this.patch = null;
    this.kitBig = false;
    this.dropBubble();
    this.onKitChange?.();
    if (c) this.clock.tween(250, (k) => { c.fade = 1 - k; c.sync(); }).then(() => c.remove(), () => c.remove());
    const a = this.main;
    if (a && !this.stopRequested) {
      const text = "I couldn't draw this one.";
      const b = new Bubble(a, text);
      b.shown = text.length;
      this.showBubble(a, b);
    }
  }
  // A kit step's words: he says them in his speech bubble, long
  // enough to read. The step's drawing plays at the same time.
  async speakCaption(text) {
    const a = this.main;
    if (!a || !text) return;
    await this.boardRun; // still running to the board: he starts explaining once there
    if (this.stopRequested) return;
    // The bubble stays up until the next step's words replace it (the step's drawing may take
    // longer than reading them); the words type in quickly.
    this.dropBubble();
    // Captions are his own spoken narration of the drawing (owner 2026-12-11, D-040), not the card's
    // words, so the bubble shows even while the step's card line is highlighted. Only a caption that
    // just repeats that line (older saved lessons, UI review R-2) is left out; it keeps its reading time.
    const current = this.inPart ? null : this.notes.lines.find((l) => l.el?.classList?.contains('np-current'));
    const b = current && repeatsLine(text, current.el?.textContent) ? null : new Bubble(a, text);
    if (b) this.showBubble(a, b);
    const len = String(text).length;
    if (a.pose === 'stand' && !a.held) a.setPose('explain');
    a.talking = true;
    await this.clock.tween(len * 12, (k) => { if (b) b.shown = k * len; }, ease.linear);
    await this.clock.wait(800 + len * 40);
    a.talking = false;
    if (a.pose === 'explain') a.setPose('stand');
  }
  // In a kit lesson his bubble sits in the card's bottom strip (kept free of drawing), to the right
  // of him, bigger than a board bubble: it carries the step's words, as the caption bar did.
  showBubble(a, b) {
    const card = this.kitCard;
    if (!card || !this.playing || a !== this.main || this.inPart || !this.stage.s) return this.placeBubble(a, b);
    const r = card.rect(), st = this.stage;
    // At least 14 px on the screen (R-2: 21 stage units made ~8 px letters at 1280x800).
    const minSize = 14 / st.s;
    const x = (r.x - st.ox) / st.s, y = (r.y - st.oy) / st.s, w = r.w / st.s, h = r.h / st.s;
    // Sized to the card: in the small drawing patch a full-size bubble was taller than the free
    // strip and covered the drawing (tester, 2026-12-11).
    b.size = Math.max(minSize, 15, Math.min(21, 21 * r.h / 600));
    b.wrapW = Math.min(620, Math.max(240, w - 40));
    b.layout(this.stage.wrap);
    const strip = h * 92 / 720;
    const left = Math.min(x + w - b.bw - 10, Math.max(x + 14, a.headPoint()[0] + 36));
    const top = Math.min(y + h - b.bh - 6, y + h - strip / 2 - b.bh / 2);
    b.at = [left, top];
    b.placedAt = [a.x, a.y];
    a.bubble = b;
    st.bubbles.add(b);
  }
  // Beside the answer card (no board, no drawing, not a Circle) the only free spot for a bubble can
  // be far above his head, on a 300-400 px tail (UI review R-6). The card already holds the words,
  // so such a bubble is left out; a near one (a short tail) stays.
  placeBubble(a, b) {
    super.showBubble(a, b);
    const st = this.stage;
    const desk = !this.kitCard && !this.screenMap && !(st.backdrop.alpha > 0.5) && !st.bare;
    // On a screenshot he may point at the page, so a bubble there may sit higher, but not on a long
    // tail far from him (N-3: ~280 px up at the screen's top right).
    // Guidance has no card with the words, so its bubbles always show (I-252).
    const far = desk ? 60 : this.screenMap && !this.kitCard && !st.props.get('circ')?.guide ? 140 : Infinity;
    // How far it really is above its usual place: near the screen's top it is held down, whatever
    // the offset says, and a bubble right beside him was dropped (I-252).
    const r = b.rect(), up = a.headPoint()[1] - 34 - (r.y + r.h);
    if (this.playing && a === this.main && st.s && up * st.s > far) {
      st.bubbles.delete(b);
      if (a.bubble === b) a.bubble = null;
    }
  }
  // A written answer (R-5): once its lines are in the card, his says would only repeat them, one
  // by one, for half a minute: they are left out. One before the first line (an opener) still plays.
  async do_say(step = {}) {
    if (this.writtenAnswer && !this.kitCard && !this.patch && !this.inPart && !(this.stage.backdrop.alpha > 0.5) && this.notes.lines.length && (!step.who || step.who === 'me') && step.text !== this.queue?.error) return;
    return super.do_say(step);
  }
  // How long the finished lesson stays before it ends: a written answer has nothing to look at but
  // the card, so its chips come at once.
  endHold() { return this.writtenAnswer && !this.kitCard && !this.patch ? 150 : 2200; }
  // A written answer's new lines go into the card the moment they arrive (app.js, after each line).
  // He points at the newest line as a small flourish (no waiting: the text is not paced).
  flushNotes() {
    // A screenshot answer that marks the page, draws or opens the board: paced from here (N-3).
    if (this.screenAnswer && this.writtenAnswer && this.playing && (this.kitCard || this.stage.backdrop.alpha > 0.5
      || [this.heldItem, ...(this.queue?.items || [])].some((it) => pageStep(it?.step)))) {
      this.writtenAnswer = false;
      this.notesAll = false;
      this.onPaced?.();
      return;
    }
    if (!this.playing || !this.notesAll || !this.writtenAnswer || this.inPart) return;
    const n = this.notes.lines.length;
    this.showAllNotes();
    const me = this.main, st = this.stage, row = this.notes.lines.at(-1)?.el;
    if (this.notes.lines.length === n || !me || me.moving || me.held || !row) return;
    const p = this.notes.pointAt(row, me.x * st.s + st.ox);
    if (p) { const at = st.toStage(...p); me.face(at[0]); super.do_pose({ who: 'me', pose: 'point', at, ms: 1 }).catch(() => {}); }
  }
  onHeld() { this.flushNotes(); }
  // The card says where the step's change is (kit canvas px): he turns and points at it (the
  // teacher shows, not only talks).
  async kitFocus(kx, ky) {
    const a = this.main, card = this.kitCard;
    if (!a || !card || this.stopRequested || this.inPart || a.moving || a.held || this.kitPointing) return;
    this.kitPointing = true;
    try {
      const at = card.kitToStage(kx, ky);
      await this.do_pose({ who: a.id, pose: 'point', at, ms: 1 });
      // Only the arm points: a dashed line from his hand read as a stray arrow (judge, 2026-12-09).
      await this.clock.wait(1300);
      if (a.pose === 'point' && !this.stopRequested) { this.clearReach(a); a.setPose(a.talking ? 'explain' : 'stand'); }
    } finally {
      this.kitPointing = false;
    }
  }
  // The kept drawing (R-1) goes: the card was closed, or a new answer starts (beginLesson).
  async dropDrawing() {
    if (this.playing || !this.keptDrawing) return;
    this.keptDrawing = false;
    const c = this.kitCard;
    if (c) await this.clock.tween(250, (k) => { c.fade = 1 - k; c.sync(); });
    if (this.playing || this.kitCard !== c) return; // a new lesson took over meanwhile
    this.closeKit();
    this.patch = null;
    this.kitBig = false;
  }
  dropBubble() {
    const a = this.main;
    if (a?.bubble) { this.stage.bubbles.delete(a.bubble); a.bubble = null; }
  }
  closeKit() {
    this.kitOk = 0; this.kitFails = 0; this.kitFailsInRow = 0; this.kitRuns = 0; this.kitFailed = null;
    this.kitSteps = []; this.kitAt = null; this.kitBackTo = null; this.kitBad = new Set();
    if (this.kitCard) this.dropBubble();
    this.onKitChange?.();
    if (!this.kitCard) return;
    this.kitCard.remove();
    this.kitCard = null;
  }
  // Whiteboard off (`quick`, owner 2026-12-02: "Claude can draw diagrams, sketches, lines without a
  // whiteboard"): the same drawing area, but bare: no paper sheet, the screen dimmed behind it so the
  // ink reads on any background. The area is where the board would be (the user's size and place).
  async openBoard() {
    if (!this.onScreen || !this.boardAllowed) return; // Whiteboard off: never (owner 2026-12-04)
    if (this.boardOpening) return this.boardOpening;
    this.boardOpening = (async () => {
      const st = this.stage;
      const c = st.props.get('circ');
      const card = this.avoidRect?.();
      if (c?.rect) this.placeBoardBeside(c.rect);
      else if (card && !st.userBoard) this.placeBoardBeside(card);
      this.onScreen = false;
      Bubble.limits = null;
      setLayoutBounds(BOARD_LIMITS);
      // A note card from the quick start would sit on the board: it goes.
      for (const p of [...st.props.values()]) if (p.kind === 'note' && p.free) this.fadeRemove(p, 250);
      for (const b of st.bubbles) b.alpha = 0;
      st.bubbles.clear();
      if (this.main) this.main.bubble = null;
      const d0 = st.dim || 0;
      const bare = !this.boardAllowed;
      st.bare = bare;
      // The stickman runs to the board's corner (~3 s across a wide screen) while the lesson
      // goes on: the title types and the first sentence starts during the run (exec waits
      // for it only before steps that move or pose the stickman). It used to wait, and the
      // first sentence came ~7 s after the first line arrived (I-99).
      this.runToBoard();
      await (bare ? (this.dimLifted ? null : this.clock.tween(350, (t) => { st.dim = Math.max(d0, t); }))
        : this.clock.tween(350, (t) => { st.backdrop.alpha = t; st.dim = d0 * (1 - t); }));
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
    // Beside the circle down to 55% of its size (was 70%): a smaller board beats one over the very
    // diagram the learner asked about (tester run 4, 2026-12-09: Figure 6.1 under the board).
    if (best && best.s >= 0.55 * base) { st.setBoardPlace(best); return; }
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
    // "Animate this" (app.js animateNote): the notes stay, scrolled where they were; the lesson
    // only acts the line out, so any answer lines it writes are left out (do_answer).
    this.animOnly = !!this.nextKeepNotes;
    this.nextKeepNotes = false;
    if (!this.animOnly) this.notes.clear(); // the last answer's notes go when a new answer starts
    this.pendingHead = null;
    this.notesAll = false;
    this.heldItem = null;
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
    // A streamed lesson's picture parts may already be waiting (a cached lesson sends them all
    // at once, maybe while the last lesson was still ending): keep them (newPictureStream).
    if (!this.nextLive) this.earlyPics = {};
    this.picsLive = !!this.nextLive;
    this.nextLive = false;
    this.boardOpening = null;
    this.patch = null;
    this.patchOpening = null;
    this.patchTitle = '';
    this.kitBig = false;
    this.keptDrawing = false;
    this.drawingFailed = false;
    this.writtenAnswer = false;
    this.screenAnswer = false;
    this.closeKit();
    for (const p of this.pictures.values()) p.remove();
    this.pictures.clear();
    this.made3d.clear();
    this.skipped3d.clear();
    let circ = this.stage.props.get('circ');
    // Replay / Go deeper of a circle lesson: the circle and its map come back.
    // Only for that same picture: an ordinary screenshot question has a map and no circle, and took
    // over an earlier lesson's circle (I-251).
    if (!circ && sameMap(this.screenMap, this.lastScreen?.map) && this.lastScreen?.circ) circ = this.stage.addProp(new ScreenMark({ id: 'circ', stage: this.stage, ...this.lastScreen.circ, style: this.lastScreen.circ.style || 'loop' }));
    if (circ?.guide) this.lastScreen = null; // the whole shared window, not a circled part
    else if (this.screenMap && circ?.rect) this.lastScreen = { map: this.screenMap, circ: { rect: circ.rect, loop: circ.loop, style: circ.style } };
    else if (!this.screenMap) this.lastScreen = null;
    if (this.screenMap && circ?.rect) {
      // Circle lesson: dim the screen, run to the circle, explain there.
      const st = this.stage, me = this.main;
      this.onScreen = true;
      const sb = this.screenBounds(10);
      Bubble.limits = { x0: sb.x0, x1: sb.x1, y0: sb.y0 };
      setLayoutBounds({ x0: sb.x0, y0: sb.y0, x1: sb.x1, y1: sb.y1 });
      // Guidance: the part is the whole shared window, so nowhere is "beside it"; he waits for the
      // step's own thing (do_point) instead of running to the window's top right first (I-250).
      const to = circ.guide ? null : this.standBeside(circ.rect);
      // Nothing to keep off either: speech bubbles would be pushed out to the window's edge.
      if (!to) circ.noBlock = true;
      const dim = this.clock.tween(400, (k) => { if (!this.dimLifted) st.dim = Math.max(st.dim || 0, k); });
      // Guidance: the first step starts while the screen dims.
      await Promise.all([circ.guide ? null : dim, this.walkTo(me, to, { run: true })]);
      me.face(st.toStage(circ.rect.x + circ.rect.w / 2, 0)[0]);
      me.setPose('stand');
      // A Circle or screenshot answer is written like any other (UI review N-3): its lines go into
      // the card at once, with no step bar and no bubbles repeating them. If it marks the page
      // (a box, a point, an arrow on the screenshot) it turns into a paced lesson from there:
      // pointing at the page one part at a time is what makes Circle useful (flushNotes).
      if (!this.kitLesson) { this.writtenAnswer = true; this.notesAll = true; this.screenAnswer = true; }
      return;
    }
    if (mode !== 'board') return this.beginQuick();
    // A kit lesson draws in a patch beside the answer card, no whiteboard (answer-card.md).
    if (this.kitLesson && this.patchMode && this.patchHost) return this.beginPatch();
    // An engine lesson on the board: beside the answer card when there is room (as beside a circle).
    const card = this.avoidRect?.();
    if (card && !this.stage.userBoard) this.placeBoardBeside(card);
    // A board lesson: the same run as openBoard, not awaited (Runner.beginLesson awaits it, and
    // the title only typed once the stickman had crossed the screen, I-99). Only the backdrop fade
    // is waited for, so the first steps draw on a visible board.
    this.sceneNo = 0; this.joyScene = null;
    this.runToBoard();
    await this.clock.tween(350, (t) => { this.stage.backdrop.alpha = t; });
  }
  // ---- the drawing patch (answer-card.md): a kit lesson with no whiteboard
  layoutPatch() {
    const circ = this.stage.props.get('circ');
    this.patch = this.patchHost?.({ big: this.kitBig, avoid: circ?.rect && !circ.pic ? [circ.rect] : [] }) || null;
    return this.patch;
  }
  // Start of a kit lesson: the patch beside the card, the stickman runs between them.
  async beginPatch() {
    this.onScreen = false;
    this.patchTitle = '';
    const sb = this.screenBounds(10);
    Bubble.limits = { x0: sb.x0, x1: sb.x1, y0: sb.y0 };
    setLayoutBounds({ x0: sb.x0, y0: sb.y0, x1: sb.x1, y1: sb.y1 });
    if (!this.layoutPatch()) return;
    this.sceneNo = 0; this.joyScene = null;
    this.runToPatch();
  }
  // A kit step during an answer that started without drawing (or a Circle answer): the patch opens.
  openPatch() {
    if (this.patch) return Promise.resolve();
    if (this.patchOpening) return this.patchOpening;
    this.patchOpening = (async () => {
      this.onScreen = false;
      this.patchTitle ||= '';
      if (!this.layoutPatch()) return;
      for (const b of this.stage.bubbles) b.alpha = 0;
      this.stage.bubbles.clear();
      if (this.main) this.main.bubble = null;
      this.runToPatch();
    })();
    return this.patchOpening;
  }
  // The stickman runs to his place between the card and the patch, facing the drawing.
  runToPatch() {
    const me = this.main, p = this.patch;
    if (!me || !p) return null;
    const st = this.stage;
    const [x, y] = st.toStage(p.spot[0], p.spot[1]);
    const run = this.walkTo(me, [x, y], { run: true }).then(() => {
      if (this.boardRun === run) this.boardRun = null;
      me.face(st.toStage(p.rect.x + p.rect.w / 2, 0)[0]);
      if (!me.bubble) me.setPose('stand');
    });
    this.boardRun = run;
    return run;
  }
  // ⤢ Bigger / ⤡ smaller: the patch grows to the most the side allows, or back. The kit redraws
  // at the new size by itself (its canvas scales); its 3D models are moved to the same kit place.
  setKitBig(on) {
    if (!this.patch || !this.kitCard) return;
    const card = this.kitCard, old = card.rect();
    const kitPlaces = [...this.made3d.values()].filter((c) => this.stage.props.get(c.id) === c).map((c) => [c, card.stageToKit(c.x, c.y)]);
    this.kitBig = !!on;
    this.layoutPatch();
    const now = card.rect();
    for (const [c, k] of kitPlaces) { [c.x, c.y] = card.kitToStage(k.x, k.y); c.scale = (c.scale || 1) * now.w / old.w; }
    card.sync();
    this.dropBubble();
    const me = this.main;
    if (me && !this.stopRequested) this.runToPatch();
  }
  // The stickman runs to the board's corner while the lesson goes on. exec() waits for the run
  // only before steps outside WHILE_RUNNING (ones that move or pose the stickman).
  runToBoard() {
    const me = this.main;
    const run = this.walkTo(me, [90, 540], { run: true }).then(() => {
      if (this.boardRun === run) this.boardRun = null;
      me.face(me.x + 10);
      if (!me.bubble) me.setPose('stand');
    });
    this.boardRun = run;
    return run;
  }
  // No board yet: the stickman stays where it is and answers right there. Its bubbles and the
  // note card may go anywhere on the screen; `board` (or any board thing) brings the board in.
  async beginQuick() {
    const st = this.stage, me = this.main;
    this.onScreen = true;
    const sb = this.screenBounds(10);
    Bubble.limits = { x0: sb.x0, x1: sb.x1, y0: sb.y0 };
    setLayoutBounds({ x0: sb.x0, y0: sb.y0, x1: sb.x1, y1: sb.y1 });
    // A written answer (not a Circle, no drawing): its lines go into the card as fast as they come,
    // with no paced reveal and no lesson controls (UI review R-5, 2026-12-11: 11 lines that had
    // already arrived took 25 s). app.js flushes each new line (flushNotes).
    // A screenshot answer too (N-3); one that marks the page turns paced (flushNotes).
    this.writtenAnswer = !this.kitLesson || !this.screenMap;
    this.screenAnswer = !!this.screenMap && this.writtenAnswer;
    if (this.writtenAnswer) this.notesAll = true;
    const b = me.bounds();
    this.quickSide = (b.x - sb.x0) * st.s >= 360 || b.x - sb.x0 >= sb.x1 - (b.x + b.w) ? -1 : 1;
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
    this.pendingPart = null;
    // A kit step waits for the card's own "done", which clock.abort() does not reach: end it now,
    // or Stop would wait for the step's animation (it is called before super.stop sets
    // stopRequested synchronously, so no later step starts).
    if (this.playing) this.kitCard?.fail('lesson stopped');
    this.kitSkipNow?.(); // a step held for reading or waiting for Next (I-234) ends too
    return super.stop();
  }

  // ---- one part of the board, again (I-74) ----
  // The user tapped a thing on the board during a lesson and picked:
  //   'again'   → its steps play again, slower, with a close-up on it (no AI call), or
  //   'explain' → a short explanation of just that part streams in (`queue`, from app.js).
  // Either plays as a detour at the next step boundary: the board is put aside, the detour
  // plays on a clean board, then the board comes back exactly as it was and the lesson goes on.
  requestPart(kind, id, queue = null) {
    if (!this.playing) return false;
    this.pendingPart = { kind, id, queue };
    this.betweenSteps = this.afterSteps = () => this.runPendingPart();
    return true;
  }

  async runPendingPart() {
    // One detour at a time: a part asked for during a detour waits for the next step boundary.
    if (this.inPart) return;
    const part = this.pendingPart;
    this.pendingPart = null;
    if (!part || this.stopRequested) return;
    this.inPart = true;
    // Read the lesson's steps now: the detour sets the history aside while it plays.
    const steps = part.kind === 'again' ? this.partSteps(part.id) : null;
    try {
      await this.detourBoard(async () => {
        if (part.kind === 'again') await this.replayPart(part.id, steps);
        else await this.playPartQueue(part.queue);
      });
    } finally {
      this.inPart = false;
    }
  }

  // Replay the steps that made and used one thing, at 60% speed; the camera moves in on it
  // as soon as it is there. The replay is not recorded (it is not part of the lesson).
  async replayPart(id, steps) {
    if (!steps?.length) { await this.do_say({ who: 'me', text: "Hmm, I can't find how I made that.", ms: 1200 }); return; }
    const speed0 = this.clock.speed;
    this.clock.speed = speed0 * 0.6;
    let close = false;
    try {
      let group = [];
      for (const step of steps) {
        if (this.stopRequested) break;
        if (!step.parallel && group.length) {
          await Promise.all(group);
          group = [];
          if (!close && this.stage.get(id)) { close = true; await this.do_closeup({ target: id }); }
          await this.clock.wait(300);
        }
        group.push(this.exec(step));
      }
      await Promise.all(group);
      if (!close && this.stage.get(id) && !this.stopRequested) await this.do_closeup({ target: id });
      if (!this.stopRequested) await this.clock.wait(1200);
    } finally {
      this.clock.speed = speed0;
      if (close || this.stage.camOn) await this.wideShot();
    }
  }

  // An AI explanation of one part: same group / parallel rules as the lesson loop.
  async playPartQueue(queue) {
    if (!queue) return;
    const me = this.main;
    const thinking = this.showThinking(me);
    const mainQueue = this.queue;
    this.queue = queue; // stop() ends whatever queue is current
    let item = await queue.next();
    this.hideThinking(me, thinking);
    let group = [];
    try {
      while (item && !this.stopRequested) {
        if (!item.parallel && group.length) { await Promise.all(group); group = []; await this.clock.wait(350); }
        if (this.stopRequested) break;
        if (item.step?.do !== 'board') group.push(this.exec(item.step));
        item = await queue.next();
      }
      await Promise.all(group);
      if (queue.error && !this.stopRequested) await this.do_say({ who: 'me', text: queue.error, pose: 'shrug' });
      if (!this.stopRequested) await this.clock.wait(900);
    } finally {
      this.queue = mainQueue;
    }
  }

  // Put the board aside, run body() on a clean board, then bring the board back as it was.
  async detourBoard(body) {
    const { stage } = this;
    const me = this.main;
    const snap = {
      props: [...stage.props.values()],
      actors: [...stage.actors.values()].filter((a) => a !== me),
      holders: new Map([...stage.props.values()].map((p) => [p, p.holder])),
      held: new Map([...stage.actors.values()].map((a) => [a, a.held])),
      alpha: new Map([...stage.props.values(), ...stage.actors.values()].map((o) => [o, o.alpha])),
      titleProp: this.titleProp, lastPlaced: this.lastPlaced, zoomFrame: this.zoomFrame, inZoom: this.inZoom,
      offstage: new Map(this.offstage), rowIds: new Map(this.rowIds || []), played: this.played,
      cam: { ...stage.cam }, spot: [me.x, me.y], facing: me.facing,
    };
    await this.wideShot();
    // A kit lesson's card is set aside too, with its steps (I-155): a kit answer to the question
    // gets a card of its own, and Back and Next stay with the lesson.
    const kit = this.kitCard ? { card: this.kitCard, steps: this.kitSteps, at: this.kitAt, ok: this.kitOk, fails: this.kitFails, inRow: this.kitFailsInRow, runs: this.kitRuns, failed: this.kitFailed, bad: this.kitBad } : null;
    if (kit) { kit.card.setAway(true); this.kitCard = null; this.kitSteps = []; this.kitAt = null; this.kitOk = 0; this.kitFails = 0; this.kitFailsInRow = 0; this.kitRuns = 0; this.kitBad = new Set(); this.onKitChange?.(); }
    stage.bubbles.clear();
    me.bubble = null;
    for (const [a] of snap.held) a.held = null;
    for (const [p] of snap.holders) p.holder = null;
    this.clearReach(me);
    me.setPose('stand');
    const fading = [...snap.props, ...snap.actors];
    await this.clock.tween(260, (k) => { for (const o of fading) o.alpha = snap.alpha.get(o) * (1 - k); });
    for (const p of snap.props) if (stage.props.get(p.id) === p) stage.props.delete(p.id);
    for (const a of snap.actors) stage.actors.delete(a.id);
    this.titleProp = null; this.lastPlaced = null; this.zoomFrame = null; this.inZoom = false;
    this.offstage = new Map();
    this.played = null; // the detour's steps are not part of the lesson
    try {
      await body();
    } catch (err) {
      console.warn('part detour failed:', err?.message || err);
    }
    this.played = snap.played;
    if (kit) {
      this.kitCard?.remove(); // the detour's own card
      Object.assign(this, { kitFailed: kit.failed, kitCard: kit.card, kitSteps: kit.steps, kitAt: kit.at, kitOk: kit.ok, kitFails: kit.fails, kitFailsInRow: kit.inRow, kitRuns: kit.runs, kitBad: kit.bad });
      if (!this.stopRequested) kit.card.setAway(false);
      this.onKitChange?.();
    }
    if (this.stopRequested) return; // the lesson is ending: endLesson clears the stage
    // Clear the detour's things, then put the board back.
    stage.bubbles.clear();
    me.bubble = null;
    this.clearReach(me);
    await Promise.all([
      ...[...stage.props.values()].map((p) => this.fadeRemove(p, 250)),
      ...[...stage.actors.values()].filter((a) => a !== me).map((a) => this.do_despawn({ id: a.id })),
    ]);
    this.offstage = snap.offstage;
    this.rowIds = snap.rowIds;
    this.titleProp = snap.titleProp; this.lastPlaced = snap.lastPlaced; this.zoomFrame = snap.zoomFrame; this.inZoom = snap.inZoom;
    for (const p of snap.props) { p.alpha = 0; stage.addProp(p); }
    for (const a of snap.actors) { a.alpha = 0; stage.actors.set(a.id, a); }
    for (const [p, h] of snap.holders) p.holder = h;
    for (const [a, h] of snap.held) a.held = h;
    me.setPose('stand');
    await Promise.all([
      this.clock.tween(320, (k) => { for (const o of fading) o.alpha = snap.alpha.get(o) * k; }),
      this.walkTo(me, snap.spot, { run: true }),
    ]);
    me.facing = snap.facing;
  }
  async endLesson() {
    const st = this.stage;
    // A quick answer's note card stays up a little longer, so it can be read (Stop skips this).
    const note = [...st.props.values()].find((p) => p.kind === 'note' && p.alpha > 0.5);
    if (note && !this.stopRequested) await this.clock.wait(Math.min(9000, 2500 + note.text.length * 45));
    // Code cards stay up (the user types along): out of the stage, so they don't fade with it.
    for (const p of [...st.props.values()]) if (p.kind === 'code') { st.props.delete(p.id); this.pinned.push(p); }
    for (const c of [...this.codeCards]) if (!this.pinned.includes(c)) { c.remove(); this.codeCards.delete(c); }
    // A 3D model the AI built stays up too, whole, where it is on the screen: the learner turns
    // it, zooms and opens it after the lesson (owner 2026-12-05). × or the next lesson closes it.
    const keep3d = [...st.props.values()].filter((p) => p.kind === 'card3d' && p.made && p.alpha > 0.3 && p.model.parts.length && !this.stopRequested)
      .map((c) => { st.props.delete(c.id); c.revealAll(); return { c, at: [c.x * st.s + st.ox, c.y * st.s + st.oy], k: c.scale * st.s }; });
    const d0 = st.dim || 0;
    this.onScreen = false;
    this.notes.setPlaying(false);
    await Promise.all([super.endLesson(), d0 > 0 ? this.clock.tween(500, (k) => { st.dim = d0 * (1 - k); }) : null]);
    st.dim = 0;
    st.bare = false;
    Bubble.limits = null;
    setLayoutBounds(BOARD_LIMITS);
    st.setBoardLeft(false);
    if (st.boardPlace) st.setBoardPlace(null);
    st.boardOpaque = false;
    // For the kit library (brain kitOutcome): how its kit steps went. Set before closeKit resets them.
    if (this.lastOutcome && this.kitRuns) Object.assign(this.lastOutcome, { kitSteps: this.kitOk || 0, kitFails: this.kitFails || 0, kitWarned: this.kitBad?.size || 0, skipped: this.kitSkipped || 0 });
    // A finished drawing stays in its patch, still, until the card closes or something new is asked
    // (UI review R-1, 2026-12-11: it faded ~3 s after the last step and a child who asked "draw it"
    // lost the picture). A stopped or broken one goes as before.
    // A kit lesson that drew nothing at all (every step failed) is a failed drawing too (N-1).
    if (this.kitRuns && !this.kitOk && !this.stopRequested) this.drawingFailed = true;
    this.keptDrawing = !!(this.patch && this.kitCard && !this.stopRequested && !this.kitFailed && (this.kitOk || 0) > 0);
    if (this.keptDrawing) {
      this.kitAt = null;
      this.kitBackTo = null;
      this.onKitChange?.();
    } else {
      if (this.patch && this.kitCard && !this.stopRequested) { const c = this.kitCard; await this.clock.tween(300, (k) => { c.fade = 1 - k; c.sync(); }); }
      this.closeKit(); // it faded with the board (KitCard.sync follows the backdrop), or as a patch above
      this.patch = null;
      this.kitBig = false;
    }
    this.patchOpening = null;
    for (const p of this.pictures.values()) p.remove();
    this.pictures.clear();
    this.screenMap = null;
    this.picsLive = false;
    this.claimed?.clear(); // stop spots of cards a stopped lesson left half-way
    for (const { c, at, k } of keep3d) {
      c.userAt = null; // `at` is already where the learner put it (it was taken from c.x); the stage units change here
      [c.x, c.y] = st.toStage(...at);
      c.scale = k / st.s;
      c.pinned = true;
      c.glow = new Set();
      c.holder = null;
      st.addProp(c);
    }
  }
  // Screen marks and pictures stay across scenes (`title` clears only the board's drawings).
  // A 3D model the AI built is the lesson's centrepiece (D-019): it stays across scenes too, so
  // it never vanishes for a whole scene while its parts are being explained, and never comes
  // back somewhere else on top of the next scene's things (I-87).
  clearBoard(opts = {}) {
    const made = [...this.made3d.values()].filter((c) => this.stage.props.get(c.id) === c);
    const keep = [...(opts.keep || []), ...this.pictures.values(), ...made, ...[...this.stage.props.values()].filter((p) => p.kind === 'screenmark')];
    return super.clearBoard({ ...opts, keep });
  }

  // ---- screen actions
  // mark id box="x0,y0,x1,y1" [style] [label]  (screenshot px). Also accepts at=px:x,y + w/h.
  async do_mark(step) {
    const id = String(step.id || `m${this.autoId++}`);
    let b = step.box ?? step.rect ?? step.area ?? step.region;
    if (typeof b === 'string') b = b.split(/[\s,]+/).map(Number);
    let rect = null, sliver = false;
    if (Array.isArray(b) && b.length >= 4 && b.slice(0, 4).every(Number.isFinite)) {
      let [x0, y0, x1, y1] = b;
      if (x1 < x0) [x0, x1] = [x1, x0];
      if (y1 < y0) [y0, y1] = [y1, y0];
      const a = this.pxToScreen(x0, y0), c = this.pxToScreen(x1, y1);
      if (a && c) rect = { x: a[0], y: a[1], w: Math.max(6, c[0] - a[0]), h: Math.max(6, c[1] - a[1]) };
      // A box mostly outside the circled image is cut to a sliver at its edge (tester run 7: a box
      // 62 px tall reaching past a 210 px circle drew 10 px). It is kept as an unseen anchor, so a
      // point or an arrow at it still works, and not drawn.
      const m = this.screenMap;
      if (rect && m) {
        const inside = (lo, hi, max) => (hi > lo ? (Math.min(hi, max) - Math.max(lo, 0)) / (hi - lo) : 1);
        if (inside(x0, x1, m.sentW) < 0.4 || inside(y0, y1, m.sentH) < 0.4) sliver = true;
      }
    }
    if (!rect) {
      const t = step.target && this.thing(step.target);
      if (t?.kind === 'screenmark') { if (step.style && !t.pts) t.style = STYLE_WORDS[String(step.style).toLowerCase()] || t.style; if (step.color) { t.color = colorOf(step.color); t.colorSet = true; } t.glow(); return; }
      console.warn('mark: no box on the screen', step);
      return;
    }
    if (sliver) {
      console.warn('mark: box mostly outside the circled part, not drawn', id, step.box);
      this.stage.addProp(new ScreenMark({ id, stage: this.stage, rect, hidden: true }));
      return;
    }
    const style = STYLE_WORDS[String(step.style || 'box').toLowerCase()] || 'box';
    const st = this.stage;
    // A section's box (a box with a label, D-034): the boxes of the sections before it and their
    // row highlights fade, so the page does not end with every box lit (tester run 1). Its label
    // becomes the notes' heading when the next answer line is not one (do_answer).
    if (style === 'box' && step.label && this.screenMap) {
      const old = [...st.props.values()].filter((p) => p.kind === 'screenmark' && p.id !== 'circ' && !p.hidden && !p.pts && p.alpha > 0.45 && ((p.style === 'box' && p.label) || p.style === 'highlight'));
      if (old.length) {
        const a0 = new Map(old.map((p) => [p, p.alpha]));
        this.clock.tween(400, (k) => { for (const p of old) p.alpha = a0.get(p) + ((p.style === 'highlight' ? 0.25 : 0.4) - a0.get(p)) * k; });
      }
      if (!step[HEAD_DONE]) this.pendingHead = String(step.label);
    }
    const m = st.addProp(new ScreenMark({ id, stage: st, rect, style, label: step.label || '', color: colorOf(step.color), colorSet: !!step.color }));
    // Marked while the board covers that part of the screen: it stays under the board's sheet.
    if (st.boardOpaque && st.backdrop.alpha > 0.3) {
      const bx0 = st.bx - 30 * st.bs, by0 = st.by - 30 * st.bs, bx1 = st.bx + 1030 * st.bs, by1 = st.by + 630 * st.bs;
      if (rect.x < bx1 && rect.x + rect.w > bx0 && rect.y < by1 && rect.y + rect.h > by0) m.underBoard = true;
    }
    if (m.label) this.placeMarkLabel(m);
    // Going down a page row by row (D-034): the row being explained is the bright one; the rows
    // before it fade, so the eye finds the current row (owner: "highlighting too weak").
    if (style === 'highlight') {
      const old = [...st.props.values()].filter((p) => p !== m && p.kind === 'screenmark' && p.style === 'highlight' && p.alpha > 0.4);
      if (old.length) this.clock.tween(400, (k) => { for (const p of old) p.alpha = 1 - 0.65 * k; });
    }
    m.progress = 0;
    m.glow(1800);
    await this.clock.tween(520, (k) => { m.progress = k; }, ease.inOut);
  }
  // Where a mark's label chip goes (screen px). Candidates are scored, not taken first-free:
  //  - in the margin outside the user's circle, level with the mark; its leader runs along the gap
  //    just above the marked line (an elbow), so it does not strike through the words (I-77 and
  //    the 2026-12-06 visual test: margin leaders at mid-height read as strikethrough);
  //  - else right beside the mark (above, below, either side).
  // Hard: other chips, me and my bubble, cards, the mark itself. Soft: other marks, flows, arrows.
  placeMarkLabel(m) {
    const st = this.stage, W = st.W, H = st.H;
    const [w, h] = chipSize(m.label, LABEL_PX);
    const circ = st.props.get('circ')?.rect;
    const rectOf = (r) => ({ x: r.x, y: r.y, w: r.width, h: r.height });
    const hard = [...st.props.values()].filter((o) => o !== m && o.kind === 'screenmark' && o.labelRect).map((o) => o.labelRect);
    if (this.main) {
      const r = st.toScreenRect(this.main.bounds(), 8);
      hard.push(rectOf(r)); // not on me
      // Nor where my speech bubble goes (above my head, either side): a tag under it was hidden.
      hard.push({ x: r.x - 300, y: r.y - 150, w: r.width + 600, h: 150 });
    }
    for (const b of st.bubbles) hard.push(rectOf(st.toScreenRect(b.bounds(), 6)));
    // Nor under the answer card (a DOM box over the canvas: a chip there is hidden). Its whole
    // column: the card grows upward as lines come, over a chip placed beside its old top.
    const card = this.avoidRect?.() || this.notes.rect();
    if (card) hard.push({ x: card.x - 8, y: card.y - 8, w: card.w + 16, h: card.h + 16 });
    // Nor on a note, code or 3D card already up beside me (I-98).
    for (const c of st.props.values()) if (['note', 'code', 'card3d', 'picture'].includes(c.kind) && c.alpha > 0.05) hard.push(rectOf(st.toScreenRect(c.bounds(), 6)));
    // A flow's chip goes by the middle of its path (its box may be mostly empty page).
    const mr = m.pts ? ((p) => ({ x: p.x - 4, y: p.y - 4, w: 8, h: 8 }))(m.at(m.len / 2)) : m.rect;
    const ring = m.style === 'circle' || m.style === 'pulse' ? 14 : 8; // how far the drawn mark reaches out
    hard.push({ x: mr.x - ring, y: mr.y - ring, w: mr.w + 2 * ring, h: mr.h + 2 * ring });
    const inside = (a, b) => a.x >= b.x - 2 && a.y >= b.y - 2 && a.x + a.w <= b.x + b.w + 2 && a.y + a.h <= b.y + b.h + 2;
    const soft = [], boxes = []; // boxes: marks/outlines round this mark (a code block it sits in)
    for (const o of st.props.values()) {
      if (o === m || o.alpha <= 0.05 || o.id === 'circ') continue;
      if (o.kind === 'screenmark' && !o.hidden) {
        if (o.pts) for (const [x, y] of o.samples()) soft.push({ x: x - 10, y: y - 10, w: 20, h: 20 });
        else if (!inside(mr, o.rect)) soft.push({ x: o.rect.x - 8, y: o.rect.y - 8, w: o.rect.w + 16, h: o.rect.h + 16 });
        else boxes.push(o.rect);
      } else if (o.kind === 'arrow') {
        // The line itself, not its whole bounding box (a long curve's box is mostly empty page).
        for (const r of o.obstacleRects()) soft.push(rectOf(st.toScreenRect(r, 3)));
      } else if (o.kind === 'doodle') {
        const r = rectOf(st.toScreenRect(o.bounds(), 4));
        if (!inside(mr, r)) soft.push(r); else boxes.push(r);
      }
    }
    const area = (r, list) => list.reduce((t, o) => t + overlapArea(r, o), 0);
    const cy = mr.y + mr.h / 2;
    const cands = [];
    if (circ && m !== st.props.get('circ')) {
      // The margin on the mark's own side first: a short leader, not one across the whole
      // circled diagram (I-77). The other side if there is no room.
      const gapY = m.pts ? cy : mr.y - 5;
      const sides = circ.x + circ.w - (mr.x + mr.w) < mr.x - circ.x ? [1, -1] : [-1, 1];
      sides.forEach((side, si) => {
        const x = side > 0 ? circ.x + circ.w + 18 : circ.x - 18 - w;
        const edge = side > 0 ? x : x + w, end = side > 0 ? mr.x + mr.w + (m.pts ? 4 : 0) : mr.x - (m.pts ? 4 : 0);
        for (const dy of [0, -38, 38, -76, 76, -114, 114, -152, 152, -190, 190]) {
          const yc = gapY + dy;
          const knee = edge + side * 14;
          const lead = m.pts ? [[edge, yc], [end, cy]] : dy ? [[edge, yc], [knee, yc], [knee - side * 6, gapY], [end, gapY]] : [[edge, yc], [end, gapY]];
          cands.push({ x, y: yc - h / 2, w, h, lead, base: Math.abs(dy) * 2 + si * 120 });
        }
      });
    }
    // Right beside the mark (no leader: the chip touches what it names, like a sticky tab).
    const g = ring + 6;
    const near = [
      { x: mr.x, y: mr.y - g - h }, { x: mr.x + mr.w - w, y: mr.y - g - h },
      { x: mr.x, y: mr.y + mr.h + g }, { x: mr.x + mr.w - w, y: mr.y + mr.h + g },
      { x: mr.x + mr.w + g, y: cy - h / 2 }, { x: mr.x - g - w, y: cy - h / 2 },
      { x: mr.x + mr.w / 2 - w / 2, y: mr.y - g - h - 40 }, { x: mr.x + mr.w / 2 - w / 2, y: mr.y + mr.h + g + 40 },
    ];
    near.forEach((r, i) => cands.push({ ...r, w, h, base: 300 + i * 25 + (circ ? 0.3 * overlapArea({ ...r, w, h }, circ) : 0) }));
    // Inside an outlined block (code, a table) a chip beside the mark lies on the block's other
    // lines (re-test: "black mark" hid "def handle("): just outside the block, with a leader in.
    const mx = clamp(mr.x, 6, W - w - 6);
    for (const b of boxes) {
      cands.push({ x: mx, y: b.y - 12 - h, w, h, lead: [[mx + Math.min(w / 2, 30), b.y - 12], [mr.x + Math.min(mr.w / 2, 24), mr.y - 3]], base: 200 });
      cands.push({ x: mx, y: b.y + b.h + 12, w, h, lead: [[mx + Math.min(w / 2, 30), b.y + b.h + 12], [mr.x + Math.min(mr.w / 2, 24), mr.y + mr.h + 3]], base: 230 });
    }
    let best = null, bestS = Infinity;
    for (const c of cands) {
      if (c.x < 6 || c.x + c.w > W - 6 || c.y < 6 || c.y + c.h > H - 6) continue;
      const grown = { x: c.x - 5, y: c.y - 5, w: c.w + 10, h: c.h + 10 };
      const sc = c.base + 1000 * area(grown, hard) + 3 * area(grown, soft) + 2 * area(grown, boxes);
      if (sc < bestS) { bestS = sc; best = c; }
    }
    if (!best) best = { x: clamp(mr.x, 6, W - w - 6), y: clamp(mr.y - h - 10, 6, H - h - 6), w, h };
    delete best.base;
    m.labelRect = best;
  }
  // A flow or arrow added after a mark may run over that mark's chip (I-129): such chips move.
  replaceCrossedLabels(thing) {
    const st = this.stage;
    const rects = thing.pts && thing.kind === 'screenmark'
      ? thing.samples().map(([x, y]) => ({ x: x - 9, y: y - 9, w: 18, h: 18 }))
      : (thing.obstacleRects?.() || []).map((r) => { const q = st.toScreenRect(r, 2); return { x: q.x, y: q.y, w: q.width, h: q.height }; });
    for (const o of st.props.values()) {
      if (o === thing || o.kind !== 'screenmark' || !o.label || !o.labelRect) continue;
      if (rects.some((r) => overlapArea(r, o.labelRect) > 0)) this.placeMarkLabel(o);
    }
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
    // On a closed screenshot (I-243): nothing to point at on the real screen; no walk, no line.
    if (t.veiled) { await this.clock.wait(step.ms ?? 350); return; }
    t.glow?.(2600, true); // a dashed ring turns round it while me points (a spotlight)
    // No board: walk over beside the thing (the whole screen is the stage now).
    if (this.onScreen && t.rect && a === this.main) {
      const to = this.standBeside(t.rect);
      if (to && Math.hypot(to[0] - a.x, to[1] - a.y) > 30) await this.walkTo(a, to, { quick: true });
    }
    // Guidance can take its highlight away while the stickman walks (the page changed or the
    // next step is being worked out): then there is nothing left to point at.
    if (this.stage.props.get(t.id) !== t) return;
    await super.do_pose({ ...step, who: a.id, pose: 'point', at: t.id, ms: 1 });
    if (this.stage.props.get(t.id) !== t) return;
    const hand = a.skeleton().armA.hand;
    const end = this.edgePoint(t.id, hand, 6);
    if (Math.hypot(end[0] - hand[0], end[1] - hand[1]) * this.stage.s < 120) { await this.clock.wait(step.ms ?? 350); return; }
    const ar = new Arrow({ id: `_pt${this.autoId++}`, from: hand, to: end, dashed: true, bend: 0.08, color: t.ink?.() || MARK_COLOR, thin: true });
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
    // To or from a mark on a closed screenshot (I-243): it would cross the real screen. Skipped.
    if ([step.from, step.to].some((r) => { const t = this.thing(r); return t?.kind === 'screenmark' && t.veiled; })) return;
    const before = new Set(this.stage.props.keys());
    // An arrow to a mark on the screen takes that mark's colour (unless it has its own).
    if (!step.color) { const t = this.thing(step.to); if (t?.kind === 'screenmark' && t.ink) step = { ...step, color: t.ink() }; }
    if (step.bend == null) { const b = this.screenBend(step); if (b != null) step = { ...step, bend: b }; }
    await super.do_arrow(step);
    for (const [id, p] of this.stage.props) if (!before.has(id) && p.kind === 'arrow') { this.freeIfOutside(p); this.replaceCrossedLabels(p); }
  }
  // An arrow between two marks on the screen: which way it curves, and how far. The board's
  // layout cannot judge this (it scores against the board's own area, and flows do not count
  // there), so a long arrow cut through boxes and flows (re-test 2026-12-07). Here: a gentle
  // curve first (lift min(dist*0.2, 80) px, like a cursor's flight), then deeper ones, on the
  // side that crosses fewer marks, chips and flows on the page.
  screenBend(step) {
    const A = this.thing(step.from), B = this.thing(step.to);
    if (A?.kind !== 'screenmark' || B?.kind !== 'screenmark' || !A.rect || !B.rect) return null;
    const c = (r) => [r.x + r.w / 2, r.y + r.h / 2];
    const [x0, y0] = c(A.rect), [x1, y1] = c(B.rect);
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 60) return null;
    const obs = [];
    for (const o of this.stage.props.values()) {
      if (o === A || o === B || o.alpha <= 0.05 || o.id === 'circ' || o.kind !== 'screenmark' || o.hidden) continue;
      if (o.pts) for (const [x, y] of o.samples(14)) obs.push({ r: { x: x - 10, y: y - 10, w: 20, h: 20 }, k: 1.5 });
      else obs.push({ r: { x: o.rect.x - 6, y: o.rect.y - 6, w: o.rect.w + 12, h: o.rect.h + 12 }, k: 1 });
      if (o.label && o.labelRect) obs.push({ r: o.labelRect, k: 2 });
    }
    // Only the middle of the line counts: its ends sit on the two marks it joins.
    const inA = (x, y, r) => x > r.x - 14 && x < r.x + r.w + 14 && y > r.y - 14 && y < r.y + r.h + 14;
    const nx = -(y1 - y0) / len, ny = (x1 - x0) / len, L0 = Math.min(len * 0.2, 80);
    let best = null, bestS = Infinity;
    for (const lift of [L0, -L0, L0 * 1.8, -L0 * 1.8, L0 * 2.6, -L0 * 2.6]) {
      const cx = (x0 + x1) / 2 + nx * lift, cy = (y0 + y1) / 2 + ny * lift;
      let sc = Math.abs(lift) * 2;
      for (let i = 1; i < 24; i++) {
        const t = i / 24, x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1, y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1;
        if (inA(x, y, A.rect) || inA(x, y, B.rect)) continue;
        if (x < 4 || y < 4 || x > this.stage.W - 4 || y > this.stage.H - 4) sc += 400;
        const p = { x: x - 8, y: y - 8, w: 16, h: 16 };
        for (const o of obs) sc += overlapArea(p, o.r) * o.k;
      }
      if (sc < bestS) { bestS = sc; best = lift / len; }
    }
    return best;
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
  // flow id points="px:x,y px:x,y ..." [color] [label]   or   flow id from=<mark> to=<mark> [via="px:..."]
  // Something moving along a path on the real page: the track draws itself, then arrowheads keep
  // gliding along it (blood in a vessel, current in a wire, data along a diagram's line).
  async do_flow(step) {
    const id = String(step.id || `f${this.autoId++}`);
    const onPic = this.flowPicture(step);
    if (onPic) return this.flowOnPicture(onPic.pic, onPic.parts, id, step);
    // Through the parts of a 3D model (models write the picture form for models too).
    const onCard = this.flowCard3d(step);
    if (onCard) { await this.clock.wait(onCard.card.setOptions({ flow: onCard.parts.join(',') || 'on', colors: step.colors ?? step.color })); return; }
    const st = this.stage;
    const old = st.props.get(id);
    if (old?.pts) { if (step.color) old.color = colorOf(step.color); old.glow(2000); return; }
    let pts = [];
    if (typeof step.points === 'string' && /px:/i.test(step.points)) {
      pts = step.points.trim().split(/\s+(?=px:)|[;]+/).map((t) => this.parsePx(t.trim())).filter(Boolean).map((p) => this.pxToScreen(...p)).filter(Boolean);
    } else {
      // Between two marks (centre to centre), through via= points if given.
      const ends = [step.from, step.to].map((r) => this.thing(r)).map((t) => (t?.rect ? [t.rect.x + t.rect.w / 2, t.rect.y + t.rect.h / 2] : null));
      const via = typeof step.via === 'string' ? step.via.trim().split(/\s+(?=px:)|[;]+/).map((t) => this.parsePx(t.trim())).filter(Boolean).map((p) => this.pxToScreen(...p)).filter(Boolean) : [];
      if (ends[0] && ends[1]) pts = [ends[0], ...via, ends[1]];
    }
    if (pts.length < 2) { console.warn('flow: needs points="px:x,y px:x,y ..." or from= and to= marks', step); return; }
    const f = st.addProp(new ScreenFlow({ id, stage: st, pts, color: colorOf(step.color), label: step.label || '' }));
    this.replaceCrossedLabels(f);
    if (f.label) this.placeMarkLabel(f);
    f.progress = 0;
    await this.clock.tween(clamp(f.len * 2.2, 500, 1600), (k) => { f.progress = k; }, ease.inOut);
  }

  // flow id on=<picture> path="a,b,c" | from=<pic>.<part> to=<pic>.<part> [via=part]: on a photo
  // or drawn picture, through its parts. Returns { pic, parts } or null (a flow on the screen).
  flowPicture(step) {
    const named = step.on ?? step.in ?? step.picture ?? step.photo;
    let pic = named != null ? this.pictures.get(String(named)) : null;
    const ends = [step.from, step.via, step.to].filter((v) => v != null).map(String);
    if (!pic) for (const e of ends) { const dot = e.indexOf('.'); if (dot > 0 && this.pictures.has(e.slice(0, dot))) { pic = this.pictures.get(e.slice(0, dot)); break; } }
    if (!pic) return null;
    const strip = (t) => (t.startsWith(`${pic.id}.`) ? t.slice(pic.id.length + 1) : t);
    const list = step.path ?? step.through ?? step.parts;
    const parts = (typeof list === 'string' ? list.split(/[\s,;>]+|->|→/) : ends).map((t) => strip(String(t).trim())).filter(Boolean);
    return { pic, parts };
  }
  flowCard3d(step) {
    const list = step.path ?? step.through ?? step.parts;
    const names = (typeof list === 'string' ? list.split(/[\s,;>]+|->|→/) : [step.from, step.via, step.to].filter((v) => v != null).map(String)).map((t) => t.trim()).filter(Boolean);
    const named = step.on ?? step.in ?? step.card ?? step.model;
    const cards = [...this.stage.props.values()].filter((p) => p.kind === 'card3d' && p.alpha > 0.3);
    let card = named != null ? cards.find((c) => c.id === String(named)) : null;
    const strip = (c) => names.map((t) => (t.startsWith(`${c.id}.`) ? t.slice(c.id.length + 1) : t));
    // No card named (or a name that isn't one): the 3D card whose parts the path names.
    card ||= cards.find((c) => { const ps = strip(c); return ps.length >= 2 && ps.every((t) => c.partsFor(t).length); });
    if (!card && names.some((t) => t.includes('.'))) card = cards.find((c) => names.some((t) => t.startsWith(`${c.id}.`)));
    return card ? { card, parts: strip(card).map((t) => card.partsFor(t)[0]?.id).filter(Boolean) } : null;
  }
  async flowOnPicture(pic, parts, id, step) {
    if (pic.waiting) await this.bringPicture(pic);
    if (!pic.photo && !pic.parts.size && parts[0]) await pic.waitFor(pic.resolvePart(parts[0]), 20000);
    const ok = await pic.addFlow({ id, parts, color: colorOf(step.color || 'red'), label: step.label || '' }, this.clock);
    if (!ok) console.warn('flow: needs two parts of the picture', pic.id, parts);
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
  pinnedRects() { return [...this.pinned.map((c) => c.screenRect()), ...[...this.stage.props.values()].filter((c) => c.kind === 'card3d' && c.pinned).map((c) => this.stage.toScreenRect(c.drawnBounds(), 4))]; }
  pinnedContains(x, y) { return [...this.pinned, ...[...this.stage.props.values()].filter((p) => p.kind === 'code')].some((c) => { const r = c.screenRect(); return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height; }); }

  // ---- the answer text (D-034): answer text="..." [kind=head|item|row|tip]
  // Each line goes into the notes panel as it plays. On the screen (a quick answer or a Circle's
  // page part) the line gets time to be read; with no page to point at, the stickman points at
  // the line itself. In a board or kit lesson the lines come before the drawing and do not wait.
  async do_answer(step) {
    const text = String(step.text ?? step.line ?? '');
    const kind = String(step.kind || step.type || 'item');
    // box= (Circle): the row or line on the page this note is about, highlighted as the note
    // appears; the earlier highlights fade (do_mark). The box rides on the line itself, so it
    // cannot drift a line off or light up all rows at once (tester findings, 2026-12-09).
    if (this.animOnly) return; // the notes already say it
    const box = step.box ?? step.rect;
    if (box != null && this.screenMap) this.do_mark({ id: `_a${this.autoId++}`, box, style: step.style || 'highlight', color: step.color });
    if (step[SHOWN]) return; // already in the panel (Show all)
    const head = this.sectionHead(kind, text);
    if (head) this.notes.add({ text: head, kind: 'head' });
    const row = this.notes.add({ text, kind });
    if (!row) return;
    this.notes.setPlaying(this.playing);
    this.placeNotes();
    if (!this.onScreen || this.kitCard || this.notesAll) return;
    const lit = box != null && !!this.screenMap;
    // A kit Circle: the board waits behind the page part, so its notes go in with little pause
    // (a row whose box lights up gets a moment, so the eye can go from the page to the note).
    if (this.kitLesson && this.screenMap) { if (lit) await this.clock.wait(300); return; }
    const me = this.main, st = this.stage;
    if (me && !this.screenMap && !me.bubble) {
      const p = this.notes.pointAt(row, me.x * st.s + st.ox);
      if (p) { const at = st.toStage(...p); me.face(at[0]); await super.do_pose({ who: 'me', pose: 'point', at, ms: 1 }); }
    }
    // A short stagger so lines arrive one by one; the section's say is the real pause (owner,
    // 2026-12-09: "too slow"; it was up to 1.6 s a line).
    // A line whose box lights up on the page waits longer: the eye goes there and back.
    await this.clock.wait(lit ? 900 : kind === 'row' ? 150 : 250);
  }
  // A section's box label waiting to be the notes' heading: used when it is numbered, the next
  // answer line is not a heading itself and is not a point starting with the same word (a diagram part "1. Left side"
  // before "Left side: ..."). Without it, two sections' tables ran into one (tester run 1).
  sectionHead(kind, text) {
    const ph = this.pendingHead;
    this.pendingHead = null;
    // Only a numbered label ("3. Risks") names a section; a diagram part's ("CO2 in") does not, and
    // as a heading it cut one table of parts into many (live check 2026-12-09).
    if (!ph || kind === 'head' || !String(text).trim() || !/^\s*\d+[.)]\s/.test(ph)) return null;
    const first = (ph.replace(/^\s*\d+[.)]?\s*/, '').toLowerCase().match(/[a-z0-9]+/) || [''])[0].replace(/s$/, '');
    // (A table row always gets it: "Risk | Easy meaning" under "3. Risks" is a new table.)
    if (first && kind !== 'row' && String(text).toLowerCase().replace(/^[^a-z0-9]+/, '').startsWith(first)) return null;
    return ph;
  }
  // "Show all" on the notes panel: every answer line already written goes into the panel now
  // (with its section headings); the lesson goes on, its highlights and says as before, and the
  // lines written later come without a pause (tester finding 5: notes written in 10 s took 90 s).
  showAllNotes() {
    this.notesAll = true;
    const items = [this.heldItem, ...(this.queue?.items || [])];
    let pending = this.pendingHead;
    this.pendingHead = null;
    for (const it of items) {
      const st = it?.step;
      if (!st || st[SHOWN]) continue;
      const d = String(st.do || '').toLowerCase();
      if (d === 'mark' && st.label && this.screenMap && STYLE_WORDS[String(st.style || 'box').toLowerCase()] === 'box') { pending = String(st.label); st[HEAD_DONE] = true; continue; }
      if (d !== 'answer') continue;
      const text = String(st.text ?? st.line ?? ''), kind = String(st.kind || st.type || 'item');
      this.pendingHead = pending;
      pending = null;
      const head = this.sectionHead(kind, text);
      if (head) this.notes.add({ text: head, kind: 'head' });
      this.notes.add({ text, kind });
      st[SHOWN] = true;
    }
    this.pendingHead = pending;
    this.placeNotes();
  }
  // The answer card places itself (chat.js); a new line only makes it look again.
  placeNotes() { this.notes.place(); }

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
      // Its label tag too (screen px, often out in the margin beside the circle): a note card
      // landed on "3. left atrium: receives…" and cut it short (I-98).
      if (p.kind === 'screenmark' && p.label && p.labelRect) {
        const L = p.labelRect, [x0, y0] = st.toStage(L.x, L.y), [x1, y1] = st.toStage(L.x + L.w, L.y + L.h);
        blockers.push({ r: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, k: 4 });
      }
      else if (p.kind === 'note' || p.kind === 'code' || p.kind === 'picture') blockers.push({ r: p.bounds(), k: p.free || p.kind === 'picture' || !this.onScreen ? 4 : 1 });
    }
    for (const c of this.pinned) blockers.push({ r: c.bounds(), k: 4 });
    for (const bb of st.bubbles) blockers.push({ r: bb.bounds(), k: 2 });
    // The answer card (screen px): it is DOM above the canvas, so a 3D model or note placed under
    // it was hidden; "show me … in 3d" showed only "building the 3D model…" over the card (I-237).
    // The card is bottom-aligned and grows upward as the answer streams in (140 px tall when a
    // model3d first line came), so its whole column, up to the top of the screen, is kept free.
    const nw = st.notesWindow?.();
    if (nw && nw.width > 0 && nw.height > 0) {
      const [x0] = st.toStage(nw.x, nw.y), [x1, y1] = st.toStage(nw.x + nw.width, nw.y + nw.height);
      blockers.push({ r: { x: x0, y: sb.y0, w: x1 - x0, h: y1 - sb.y0 }, k: 6 });
    }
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
    // A picture glows its own parts (show); a flow is a line (a highlight bar on its box was noise).
    return t?.kind === 'note' || t?.kind === 'picture' || t?.pts ? null : t;
  }

  // ---- 3D models the AI built (D-019; brain/model3d.js writes the code, the sandbox runs it)
  // model3d id make="what to build" parts="a,b,c" [label] [view=…]: a card that fills in as the
  // parts are built; `show id part` reveals one part (it waits while that part is still being
  // built), glows it and points at it. Then the usual card options: cut, explode, spin, flow,
  // glow, view, and run=on (spinning parts spin and the first flow route runs).
  async do_model3d(step) {
    const id = String(step.id || '');
    const make = step.make ?? step.of ?? step.about;
    // A kit lesson: the line only asks for the model; the kit's K.model3d places it (kitHost).
    if (this.kitLesson && !step._kit) { if (id && make != null) (this.kitModels ||= new Map()).set(id, { ...step }); return; }
    if (this.skipped3d.has(id)) return;
    if (make == null || !id || this.thing(id)) return super.do_model3d(step);
    // A replay with no saved model (My lessons): nothing could fill the card.
    if (!this.picsLive && !this.earlyPics[id]) { this.skipped3d.add(id); console.warn('model3d: no model saved for this replay', id); return; }
    // On the board, with no place given: the right side, like a picture (I-91). The default
    // spot (top left, then the nearest free place) put the 600x400 card over me at 90,540
    // and under my bubbles; the prompt keeps the left side for the lesson's own things.
    const size = Math.max(0.6, Math.min(1.6, Number.parseFloat(step.size) || 1));
    const where = this.onScreen || step._kit || readPlacement(step).rel || step.at != null ? step : { ...step, at: [988 - 8 - 300 * size, 70 + 8 + 200 * size] };
    const card = await this.makeCard3d(id, where, { kind3d: 'made', model: { layout: 'free', parts: [] }, label: step.label || step.title || '' }, 450);
    card.stream = this.picStream;
    card.order = String(step.parts || '').split(/[,;|]/).map(madeName).filter(Boolean);
    card.common = '';
    card.jobs = Promise.resolve();
    card.verts = 0;
    card.wanted = new Set();
    this.made3d.set(id, card);
    for (const ev of this.earlyPics[id] || []) this.applyModel3d(card, ev);
    delete this.earlyPics[id];
    const opts = { ...step };
    delete opts.flow; // no route yet
    await this.clock.wait(card.setOptions(opts));
  }
  // `show jet fan`, `show id=jet part=fan` or `show jet.fan`: which made card and part, or null.
  madeTarget(step) {
    const ref = String(step.id ?? step.target ?? step.picture ?? '');
    let part = step.part ?? step.what ?? step.text ?? null;
    let card = this.made3d.get(ref);
    if (!card && ref.includes('.')) { card = this.made3d.get(ref.slice(0, ref.lastIndexOf('.'))); part = part ?? ref.slice(ref.lastIndexOf('.') + 1); }
    return card ? { card, part: part == null ? null : String(part) } : null;
  }
  applyModel3d(card, ev) {
    if (ev.head) {
      if (Array.isArray(ev.parts) && ev.parts.length && !card.order.length) card.order = ev.parts.map(madeName).filter(Boolean);
      if (ev.title && !card.label) card.label = String(ev.title).slice(0, 60);
      return;
    }
    if (typeof ev.common === 'string') { card.common = ev.common; return; }
    if (ev.part && typeof ev.code === 'string') { card.jobs = card.jobs.then(() => this.buildMadePart(card, ev)); return; }
    if (ev.path && typeof ev.code === 'string') {
      card.jobs = card.jobs.then(async () => {
        const r = await buildInSandbox('path', card.common, ev.code);
        if (r.ok) card.addMadePath(madeName(ev.path), r.points); else console.warn('model3d: path failed', ev.path, r.error);
      });
      return;
    }
    if (ev.done) {
      card.jobs = card.jobs.then(() => {
        card.done = true;
        if (!card.model.parts.length) card.status = 'could not build this model';
        card.wake();
        this.reportModel(card);
      });
    }
  }
  async buildMadePart(card, ev) {
    const name = madeName(ev.part);
    const r = await buildInSandbox('part', card.common, ev.code);
    if (!r.ok || card.verts + r.part.verts > SANDBOX_CAPS.vertsTotal) {
      console.warn('model3d: part not built', name, r.ok ? 'model too detailed' : r.error);
      // While its lesson is still live, the brain may ask the modeller for this part once more
      // (I-88); the fixed part arrives as another part event with the same name.
      if (!r.ok && !ev.repair && this.picsLive && card.stream === this.picStream) window.overlay?.modelPartFailed?.(card.id, name, r.error);
      card.failed.add(name);
      card.wake();
      return;
    }
    card.failed.delete(name);
    card.verts += r.part.verts;
    card.addMadePart(name, r.part, { label: ev.label, skin: !!ev.skin, spin: ev.spin });
    if (ev.repair && card.done) this.reportModel(card); // checked again with the fixed part
    // Shown before it was built, an extra part after the first show, or the whole card already
    // shown (it is working, or the lesson is over).
    const shownAll = card.model.parts.length > 1 && card.model.parts.every((p) => p.id === name || p.bornAt !== Infinity);
    if (card.wanted.has(name) || (card.firstShown && !card.order.includes(name)) || shownAll) card.reveal(name);
    card.wake();
  }
  // A finished model, checked for free (model3d-check.js): the brain asks the modeller to fix a
  // flagged part once, and keeps a model with no problems in its library (brain/modellib.js).
  // Only while its lesson is live: a replay has nothing to fix or keep.
  reportModel(card) {
    if (!this.picsLive || card.stream !== this.picStream || !card.model.parts.length) return;
    const problems = [...card.failed].map((part) => ({ part, why: 'it did not build' }));
    problems.push(...checkModel(card.model.parts.map((p) => ({ id: p.id, center: p.raw, size: p.size }))));
    window.overlay?.modelReport?.(card.id, problems);
  }
  async showMade(card, part) {
    // Cleared by `clear` or a zoom: `show` brings it back like any other use of its id (I-87).
    if (this.stage.props.get(card.id) !== card && !this.thing(card.id)) return;
    if (!card.firstShown) {
      card.firstShown = true;
      for (const p of card.model.parts) if (!card.order.includes(p.id)) card.reveal(p.id); // extras: the stand, the tail…
    }
    const name = part || card.order.find((n) => card.hasPart(n) && !card.shownPart(n));
    if (!name) return;
    const p = card.reveal(name);
    if (!p) { card.wanted.add(madeName(name)); return; }
    card.glow = new Set([p]);
    await this.clock.wait(450);
    const me = this.main, at = card.partPoint(p.id);
    if (me && at) await super.do_pose({ who: 'me', pose: 'point', at, ms: 1 });
  }
  // Off the board (Circle, quick answers) a 3D card is a card beside the stickman, like a note.
  async makeCard3d(id, step, spec, ms) {
    if (!this.onScreen) return super.makeCard3d(id, step, spec, ms);
    const size = Math.max(0.6, Math.min(1.6, Number.parseFloat(step.size) || 1));
    const card = new Card3D({ id, ...spec, size });
    card.free = true;
    this.placeCard(card);
    this.stage.addProp(card);
    this.lastPlaced = card;
    this.bubblesOff(card);
    card.progress = 0;
    await this.clock.tween(ms, (k) => { card.progress = k; }, ease.linear);
    return card;
  }
  // A 3D card left up after its lesson: its × closes it (app.js).
  closePinned3d(sx, sy) {
    const [x, y] = this.stage.toStage(sx, sy);
    for (const c of [...this.stage.props.values()]) {
      if (c.kind !== 'card3d' || !c.pinned) continue;
      const r = c.closeRect();
      if (x >= r.x - 4 && x <= r.x + r.w + 4 && y >= r.y - 4 && y <= r.y + r.h + 4) { this.fadeRemove(c, 250); return true; }
    }
    return false;
  }

  // ---- pictures (brain/picture.js)
  // A real picture from Wikimedia Commons (brain/photo.js): the same card, filled by the brain.
  // A written answer (no board) shows its photo in the answer card instead (app.js → chat.photo).
  async do_photo(step) { if (this.kitLesson || !this.boardAllowed) return; return this.do_picture({ ...step, photo: true }); } // kit lesson: K.photo shows it
  async do_picture(step) {
    if (this.kitLesson) return; // kit lesson: K.picture (or K.photo) shows it in the card
    const id = String(step.id || `pic${this.autoId++}`);
    if (this.pictures.has(id) || !this.picLayer) return;
    // Only while a Claude stream can still send its parts (a replay of My lessons can't).
    if (!this.picsLive && !this.earlyPics[id]) return;
    const pic = new BoardPicture({ id, stage: this.stage, layer: this.picUnder, title: step.title || step.label || '' });
    if (step.photo) { const w = pic.el.querySelector('.pic-wait'); if (w) w.textContent = '🔎 finding a picture…'; }
    pic.stream = this.picStream;
    for (const ev of this.earlyPics[id] || []) this.applyPic(pic, ev);
    delete this.earlyPics[id];
    this.pictures.set(id, pic);
    pic.x = 1000 - pic.w - 20;
    pic.y = 74;
    // On the real screen (no board): beside me, clear of the circle, marks and cards, and
    // smaller, so it doesn't cover the page being explained (I-76).
    if (this.onScreen) { pic.widthU = 340; pic.sizeCard(); this.placeCard(pic); pic.x -= pic.w / 2; pic.y -= pic.h / 2; }
    // On the board a picture waits off stage until its first `show` (or flow), then replaces
    // the one before (High model: all picture lines come first). Models write picture lines
    // early so the drawing starts in time, often scenes before its first show: an empty card
    // titled "drawing…" then sat on half the board for a minute (I-92).
    if (!this.onScreen || [...this.pictures.values()].some((p) => p !== pic && this.stage.props.get(p.id) === p)) { pic.waiting = true; return; }
    return this.bringPicture(pic);
  }
  async bringPicture(pic) {
    pic.waiting = false;
    for (const p of this.pictures.values()) {
      if (p !== pic && this.stage.props.get(p.id) === p) this.clock.tween(300, (k) => { p.alpha = 1 - k; }).then(() => { if (this.stage.props.get(p.id) === p) this.stage.props.delete(p.id); p.sync?.(); });
    }
    if (!this.onScreen) this.makeRoomForPicture(pic);
    this.stage.addProp(pic);
    pic.scale = 0.6; pic.alpha = 0;
    await this.clock.tween(380, (k) => { pic.scale = 0.6 + 0.4 * k; pic.alpha = k; }, ease.backOut);
  }
  // The picture (a DOM card under the canvas) takes the right side of the board. A 3D card
  // there would hide it (the canvas draws over it), so the 3D card moves to the left side and
  // shrinks to fit beside it, above me (I-91).
  // A picture or photo on the board is a tall block too (it fills the right half): rows grow beside it.
  tallBlocks() {
    const out = super.tallBlocks();
    for (const p of this.pictures.values()) if (!p.waiting && this.stage.props.get(p.id) === p) out.push(p.bounds());
    return out;
  }
  makeRoomForPicture(pic) {
    const r = pic.bounds();
    for (const c of this.stage.props.values()) {
      if (c.kind !== 'card3d' || c.alpha <= 0.05 || overlapArea(c.bounds(), r) <= 0) continue;
      const roomW = r.x - 12 - 16, roomH = 440 - 70; // me stands at the bottom left (head ~y 440)
      const k = Math.max(0.45, Math.min(c.scale, roomW / c.w, roomH / c.h));
      const to = [12 + 8 + (c.w * k) / 2, 70 + (c.h * k) / 2];
      // At once, not tweened: a + line playing alongside (an icon) is placed against where the
      // card WILL be; a sliding card was still on the right then and later covered the icon.
      [c.x, c.y] = to;
      c.scale = k;
      c.alpha = 0.2;
      this.clock.tween(350, (t) => { c.alpha = 0.2 + 0.8 * t; });
    }
  }
  // A new lesson stream starts (app.js, brain 'start'): its picture parts must not go to the
  // last lesson's picture of the same id (models nearly always say p1).
  newPictureStream() {
    this.earlyPics = {};
    this.picStream = (this.picStream || 0) + 1;
  }
  onPicture(ev) {
    if (ev.m3d || this.made3d.has(ev.pic)) {
      const card = this.made3d.get(ev.pic);
      if (!card || card.stream !== this.picStream) { (this.earlyPics[ev.pic] = this.earlyPics[ev.pic] || []).push(ev); return; }
      this.applyModel3d(card, ev);
      return;
    }
    let pic = this.pictures.get(ev.pic);
    if (pic && pic.stream !== this.picStream) pic = null;
    if (!pic) { (this.earlyPics[ev.pic] = this.earlyPics[ev.pic] || []).push(ev); return; }
    this.applyPic(pic, ev);
  }
  applyPic(pic, ev) {
    if (ev.head) pic.setHead(ev.head, ev.parts, ev.title);
    else if (ev.photo) pic.setPhoto(ev.photo, ev.credit);
    else if (ev.base) pic.addBase(ev.base);
    else if (ev.part) pic.addPart(ev.part, ev.svg);
    else if (ev.done) {
      pic.finish();
      // Nothing came (no picture found, or the drawing failed): the empty card goes.
      if (!pic.photo && !pic.parts.size) this.dropPicture(pic);
    }
  }
  dropPicture(pic) {
    this.pictures.delete(pic.id);
    if (this.stage.props.get(pic.id) !== pic) { pic.remove(); return; }
    this.clock.tween(300, (k) => { pic.alpha = 1 - k; }).then(() => { if (this.stage.props.get(pic.id) === pic) this.stage.props.delete(pic.id); pic.sync(); pic.remove(); });
  }
  async waitForPart(step) {
    if (step?.do !== 'show' && step?.do !== 'reveal') return;
    const made = this.madeTarget(step);
    if (made) {
      const { card, part } = made;
      if (!part || card.hasPart(part) || card.done) return;
      return this.waitWhile(() => card.hasPart(part), card.waitFor(part), 'Let me build it for you…');
    }
    const pic = this.pictures.get(String(step.id ?? step.picture ?? step.target ?? ''));
    if (!pic) return;
    const part = pic.resolvePart(step.part ?? step.what ?? step.text);
    if (pic.hasPart(part) || pic.done) return;
    return this.waitWhile(() => pic.hasPart(part), pic.waitFor(part), 'Let me draw it for you…');
  }
  // The stickman writes and thinks while a part is still coming; after 1.5 s it says so.
  async waitWhile(ready, until, words) {
    const me = this.main;
    me.setPose('write');
    me.setMood('think', 30);
    let b = null;
    const t = setTimeout(() => {
      if (ready() || this.stopRequested) return;
      b = this.do_say({ who: 'me', text: words, mood: 'think' });
    }, 1500);
    await until;
    clearTimeout(t);
    await b;
    me.setMood(null);
    if (me.pose === 'write') me.setPose('stand');
  }
  async do_show(step) {
    const made = this.madeTarget(step);
    if (made) return this.showMade(made.card, made.part);
    const pic = this.pictures.get(String(step.id ?? step.picture ?? step.target ?? ''));
    if (!pic) return;
    if (pic.waiting) await this.bringPicture(pic);
    let part = step.part ?? step.what ?? step.text;
    part = part ? pic.resolvePart(part) : pic.nextHidden();
    if (!part || !pic.hasPart(part)) return;
    if (pic.photo) {
      // A photo: only the part being talked about is ringed (in any order, again later too).
      for (const p of [...pic.shown]) if (p !== part) pic.hide(p, this.clock);
    } else {
      // A drawing builds up in order: the parts before it draw first.
      for (const p of pic.order) { if (p === part) break; if (pic.hasPart(p) && !pic.shown.has(p)) await pic.reveal(p, this.clock, 500); }
    }
    await pic.reveal(part, this.clock, step.ms ?? (pic.photo ? 900 : 1500));
    for (const p of pic.shown) pic.glow(p, false);
    pic.glow(part, true);
    const me = this.main;
    if (me) await super.do_pose({ who: 'me', pose: 'point', at: pic.partPoint(part), ms: 1 });
  }
}
