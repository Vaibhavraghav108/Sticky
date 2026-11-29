// The runner in page mode (§3.8o): the same script language and every existing action,
// played on the web page itself instead of a whiteboard, plus three page verbs:
//
//   mark id text="words copied from the page" [in=<block>] [style=highlight|underline|circle|box]
//   pluck id from=<mark> [text="one word"] [to=me|<box>|<thing>]   a copy of the words lifts off
//   scroll to=<mark>|down|up|top                                    smooth scroll, the stickman rides along
//
// Coordinates: Claude still thinks in the 1000x600 picture. In page mode an x,y point
// means that spot of the VISIBLE window (x/1000 of its width, y/600 of its height); the
// engine converts it to page units once, when the line is played. Better: no numbers,
// things go next to marks (near=m1) and the layout keeps them off the page's text.

import { Runner } from '../shared/engine/runner.js';
import { Label, Arrow, Sparkle, Poof, SpeedTrail } from '../shared/engine/props.js';
import { readPlacement, polyRects, cost } from '../shared/engine/layout.js';
import { ease, lerp } from '../shared/engine/clock.js';
import { PageMark, MARK_STYLES } from './pagemark.js';

const POINT_KEYS = ['at', 'to', 'from', 'right', 'left', 'above', 'below', 'near', 'under', 'over', 'beside', 'next'];
const isPt = (v) => Array.isArray(v) && v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const STYLE_WORDS = { highlight: 'highlight', hl: 'highlight', marker: 'highlight', yellow: 'highlight', underline: 'underline', line: 'underline', circle: 'circle', ring: 'circle', box: 'box', frame: 'box', square: 'box' };

export class PageRunner extends Runner {
  constructor(stage, pageText) {
    super(stage);
    this.pageText = pageText;
    this.pageMarks = new Map(); // id → PageMark, kept across scenes (a mark is part of the page)
    this.selRange = null;       // the user's selection: mark "sel" on demand
  }

  // ---------------------------------------------------------------- coordinates
  exec(step) {
    if (step && typeof step === 'object' && !step._pm) step = this.mapStep(step);
    return super.exec(step);
  }

  // Claude's 1000x600 points → page units of the visible window. Once per line (_pm).
  mapStep(step) {
    const out = { ...step, _pm: true };
    for (const k of POINT_KEYS) if (isPt(out[k])) out[k] = this.v2s(out[k]);
    for (const k of ['path', 'points']) {
      if (typeof out[k] === 'string' && /\d/.test(out[k]) && !/[a-z]/i.test(out[k])) {
        out[k] = out[k].trim().split(/[\s;]+/).map((t) => t.split(',').map(Number)).filter(isPt).map((p) => this.v2s(p));
      } else if (Array.isArray(out[k]) && out[k].every(isPt)) out[k] = out[k].map((p) => this.v2s(p));
      else if (isPt(out[k])) out[k] = this.v2s(out[k]);
    }
    return out;
  }

  v2s([x, y]) {
    const v = this.stage.view();
    return [v.x + (clamp(x, 0, 1000) / 1000) * v.w, v.y + (clamp(y, 0, 600) / 600) * v.h];
  }

  clampPt([x, y]) {
    const v = this.stage.view();
    return [clamp(Number(x) || 0, v.x + 20, v.x + v.w - 20), clamp(Number(y) || 0, v.y + 30, v.y + v.h - 6)];
  }

  freeActorSpot([x, y]) {
    const v = this.stage.view();
    const others = [...this.stage.actors.values()];
    for (const dx of [0, 80, -80, 160, -160, 240, -240]) {
      const nx = clamp(x + dx, v.x + 40, v.x + v.w - 40);
      if (others.every((o) => Math.abs(o.x - nx) > 60 || Math.abs(o.y - y) > 50)) return [nx, y];
    }
    return [x, y];
  }

  // The reading column and the free margins beside it (stage units).
  margins() {
    const v = this.stage.view(), s = this.stage.ps;
    const col = this.pageText.column();
    const left = col ? (col.left + window.scrollX) / s : v.x + v.w * 0.2;
    const right = col ? (col.right + window.scrollX) / s : v.x + v.w * 0.8;
    return { v, left, right, roomL: left - v.x, roomR: v.x + v.w - right };
  }

  // Where new things flow when the script gives no position: the wider margin.
  freeArea() {
    const { v, left, right, roomL, roomR } = this.margins();
    const top = v.y + 70, h = v.h - 90;
    if (roomR >= 170 && roomR >= roomL) return { x: right + 8, y: top, w: v.x + v.w - right - 16, h };
    if (roomL >= 170) return { x: v.x + 8, y: top, w: left - v.x - 16, h };
    if (roomR >= 170) return { x: right + 8, y: top, w: v.x + v.w - right - 16, h };
    return { x: v.x + 20, y: top, w: v.w - 40, h };
  }

  place(p, step) {
    if (this.lastPlaced && !this.stage.inView(this.lastPlaced.bounds())) this.lastPlaced = null;
    const pl = readPlacement(step);
    if (!pl.rel && pl.at == null) {
      const saved = this.zoomFrame;
      this.zoomFrame = this.freeArea();
      try { return super.place(p, step); } finally { this.zoomFrame = saved; }
    }
    return super.place(p, step);
  }

  // A spot for the stickman's feet beside some words: in the margin, at the height
  // where its arm points level at them. Never on top of the words.
  markSpot(a, m) {
    const b = m.bounds();
    const { v, left, right, roomL, roomR } = this.margins();
    const shoulder = a.y - a.skeleton().shoulder[1];
    const y = clamp(b.y + b.h / 2 + shoulder - 6, v.y + 160, v.y + v.h - 8);
    const need = 64;
    if (roomL >= need || roomR >= need) {
      // Stay in the margin it is already in (no walking across the text), unless the
      // words are much nearer the other edge.
      const dl = b.x - left, dr = right - (b.x + b.w);
      const cur = a.x < left ? -1 : a.x > right ? 1 : 0;
      let side = roomR >= need && (roomL < need || dr <= dl) ? 1 : -1;
      if (cur && (cur > 0 ? roomR : roomL) >= need && (cur > 0 ? dr : dl) < (right - left) * 0.75) side = cur;
      const x = side > 0 ? right + Math.min(roomR / 2, 52) : left - Math.min(roomL / 2, 52);
      return [x, y];
    }
    // No margins (narrow window): stand at the bottom of the window, to one side.
    return [clamp(b.x - 60, v.x + 40, v.x + v.w - 40), v.y + v.h - 8];
  }

  standPoint(actor, ref) {
    const t = typeof ref === 'string' ? this.thing(ref) : null;
    if (t?.kind === 'pagemark') return this.markSpot(actor, t);
    return super.standPoint(actor, ref);
  }

  // Where the stickman waits: the bottom of the wider margin.
  restSpot() {
    const { v, left, right, roomL, roomR } = this.margins();
    const y = v.y + v.h - 10;
    if (roomR >= 90 && roomR >= roomL * 0.7) return [clamp(right + roomR * 0.5, v.x + 40, v.x + v.w - 50), y];
    if (roomL >= 90) return [clamp(left - roomL * 0.5, v.x + 40, v.x + v.w - 40), y];
    return [v.x + v.w - 60, y];
  }

  // ---------------------------------------------------------------- things
  thing(ref) {
    const t = super.thing(ref);
    if (t || typeof ref !== 'string') return t;
    // The user's selection is mark "sel" without anyone writing a mark line.
    if (ref === 'sel' && this.selRange) {
      const m = new PageMark({ id: 'sel', range: this.selRange, text: this.selRange.toString().replace(/\s+/g, ' ').trim(), stage: this.stage });
      this.pageMarks.set('sel', m);
      this.stage.addProp(m);
      m.progress = 0;
      this.clock.tween(500, (k) => { m.progress = k; }, ease.out);
      return m;
    }
    // A mark from an earlier scene: the words are still on the page, so it comes back.
    const m = this.pageMarks.get(ref);
    if (m) {
      m.alpha = 0;
      this.stage.addProp(m);
      this.clock.tween(250, (k) => { m.alpha = k; });
      return m;
    }
    return null;
  }

  // ---------------------------------------------------------------- lesson
  async beginLesson() {
    const { stage } = this;
    const me = this.main;
    me.rides = true;
    if (me.scale < 0.5) {
      [me.x, me.y] = stage.homePoint();
      stage.effects.push(new Poof(me.x, me.y - 58, me.color, 30));
      await this.clock.tween(300, (k) => { me.scale = k; me.alpha = 1; }, ease.backOut);
    }
    await this.walkTo(me, this.restSpot(), { run: true });
    me.face(me.x - 10);
    me.setPose('stand');
  }

  async endLesson() {
    const v = this.stage.view();
    this.stage.homeSide = this.main.x < v.x + v.w / 2 ? -1 : 1;
    await super.endLesson();
    this.pageMarks.clear();
    this.selRange = null;
  }

  // No camera and no whiteboard frame in page mode.
  async do_closeup({ target }) {
    const t = this.thing(target);
    if (t && !this.stage.inView(t.bounds(), -30)) await this.scrollToThing(t);
  }
  async do_wide() {}
  async do_zoom({ target, title, text }) {
    await this.do_title({ text: title || text || `Inside: ${this.thing(target)?.label || target}` });
  }

  // ---------------------------------------------------------------- page verbs
  // mark id text="exact words" [in=3] [style=…]   (also: mark target=sel style=circle)
  async do_mark(step) {
    const style = STYLE_WORDS[String(step.style || '').toLowerCase()] || 'highlight';
    const text = step.text ?? step.words ?? step.phrase;
    const ref = step.target ?? step.on ?? (text == null ? step.id : null);
    const old = typeof ref === 'string' ? this.thing(ref) : null;
    if (old?.kind === 'pagemark' && text == null) { // restyle an existing mark
      old.style = style;
      old.progress = 0;
      await this.clock.tween(500, (k) => { old.progress = k; }, ease.out);
      return;
    }
    if (text == null || !String(text).trim()) return;
    const id = step.id || `m${this.autoId++}`;
    let found = this.pageText.find(text, { block: step.in ?? step.block });
    if (!found) { this.pageText.scan({ all: true }); found = this.pageText.find(text, { block: step.in ?? step.block }); }
    if (!found) {
      console.warn('mark: not on the page:', text);
      this.onMissing?.('mark', String(text).slice(0, 60));
      return;
    }
    const m = new PageMark({ id, range: found.range, text: found.text, style, stage: this.stage, block: found.block, color: step.color && this.color(step.color) });
    this.pageMarks.set(id, m);
    if (!this.comfortable(m)) await this.scrollToThing(m);
    this.stage.addProp(m);
    m.progress = 0;
    await this.clock.tween(450 + Math.min(700, found.text.length * 14), (k) => { m.progress = k; }, ease.out);
  }
  do_underline(step) { return this.do_mark({ ...step, style: 'underline' }); }
  // highlight/circle/cross also accept page words: highlight text="…"
  do_highlight(step) { return this.pageWords(step, 'highlight') || super.do_highlight(step); }
  do_circle(step) { return this.pageWords(step, 'circle') || super.do_circle(step); }
  pageWords(step, style) {
    const t = typeof step.target === 'string' ? this.thing(step.target) : null;
    if (t?.kind === 'pagemark') return this.do_mark({ target: t.id, style });
    if (!t && step.text && !step.target) return this.do_mark({ ...step, style });
    return null;
  }

  // point who at=<mark>: walk beside the words and point at them; a dotted arrow from the
  // hand when they are far away, and the words glow.
  async do_point(step) {
    const t = typeof step.at === 'string' ? this.thing(step.at) : null;
    if (t?.kind !== 'pagemark') return super.do_point(step);
    const a = this.actor(step.who);
    if (!a) return;
    if (!this.comfortable(t)) await this.scrollToThing(t);
    this.clearReach(a);
    await this.rise(a);
    await this.walkTo(a, this.markSpot(a, t));
    this.clock.tween(1400, (k) => { t.flash = Math.sin(k * Math.PI); }, ease.linear).then(() => { t.flash = 0; });
    await super.do_pose({ ...step, pose: 'point', ms: 1 });
    const hand = a.skeleton().armA.hand;
    const c = this.point(t.id);
    if (Math.hypot(c[0] - hand[0], c[1] - hand[1]) > 110) {
      const end = this.edgePoint(t.id, hand, 6);
      const ar = this.stage.addProp(new Arrow({ id: `ptr${this.autoId++}`, from: [hand[0] + a.facing * 6, hand[1]], to: end, bend: 0.12 * a.facing, dashed: true, color: '#bf8700' }));
      ar.noBlock = true;
      ar.progress = 0;
      await this.clock.tween(320, (k) => { ar.progress = k; }, ease.out);
      this.clock.wait(1800).then(() => this.fadeRemove(ar, 300));
    }
    await this.clock.wait(step.ms ?? 450);
  }

  // Arrows that cut across the page's text fade back after a moment, so the page stays
  // readable (their label stays readable too).
  async do_arrow(step) {
    const before = new Set(this.stage.props.keys());
    await super.do_arrow(step);
    const ar = [...this.stage.props.values()].find((p) => p.kind === 'arrow' && !before.has(p.id));
    if (!ar?.pts) return;
    const text = this.stage.extraObstacles();
    const crossing = polyRects(ar.pts, 6).reduce((sum, r) => sum + cost(r, text, 0), 0);
    if (crossing > 300) {
      this.clock.wait(2600).then(() => {
        if (this.stage.props.get(ar.id) !== ar) return;
        const a0 = ar.alpha;
        this.clock.tween(500, (k) => { if (ar.alpha > 0.3) ar.alpha = a0 - (a0 - 0.3) * k; });
      });
    }
  }

  // pluck id from=<mark> [text] [to]: a copy of the words lifts off the page as a card.
  async do_pluck(step) {
    const srcRef = step.from ?? step.mark ?? step.target ?? step.at ?? step.of;
    const src = typeof srcRef === 'string' ? this.thing(srcRef) : null;
    if (!src) { console.warn('pluck: no such mark', srcRef); return; }
    if (src.kind === 'pagemark' && !this.stage.inView(src.bounds(), -10)) await this.scrollToThing(src);
    const id = step.id || `w${this.autoId++}`;
    // A card is a word or two: a long phrase would cover the page wherever it is carried.
    let text = String(step.text || src.text || src.label || id).replace(/\s+/g, ' ').trim();
    if (text.length > 26) {
      let cut = '';
      for (const w of text.split(' ')) { if ((cut + ' ' + w).trim().length > 22) break; cut = (cut + ' ' + w).trim(); }
      text = `${cut || text.slice(0, 22)}…`;
    }
    const b = src.bounds();
    const size0 = clamp((src.fontPx?.() || 18) / this.stage.ps, 12, 44);
    const card = new Label({ id, text, size: size0, chip: false, x: b.x + b.w / 2, y: b.y + b.h / 2 });
    card.chipT = 0;
    this.stage.addProp(card);
    if (src.kind === 'pagemark') src.lifted = true;
    this.stage.effects.push(new Sparkle(card.x, card.y, { r: Math.max(22, Math.min(80, b.w / 2)), n: 5 }));
    // 1. It peels off the page: rises, turns into a card, settles to card size.
    const [x0, y0] = [card.x, card.y];
    await this.clock.tween(560, (k) => {
      card.y = y0 - 38 * k;
      card.chipT = k;
      card.size = size0 + (22 - size0) * k;
      card.rot = -0.1 * Math.sin(k * Math.PI);
      card.scale = 1 + 0.12 * Math.sin(k * Math.PI);
    }, ease.out);
    card.rot = 0; card.scale = 1;
    // 2. Where it goes: someone's hand, a box, next to a thing, or beside the words.
    const to = step.to ?? step.into ?? step.holder;
    const target = typeof to === 'string' ? this.thing(to) : null;
    let dest;
    if (target?.kind === 'actor') dest = () => target.holdPoint(card.w * 0.85);
    else if (target?.kind === 'box') dest = () => [target.x, target.y];
    else {
      const [cx, cy] = [card.x, card.y];
      const want = to != null ? (target ? { near: target.id } : { at: to }) : { near: src.id };
      this.stage.textWeight = 3; // never on the words (see PageStage.extraObstacles)
      try { this.place(card, want); } finally { this.stage.textWeight = 0; }
      const spot = [card.x, card.y];
      card.x = cx; card.y = cy;
      dest = () => spot;
    }
    const [x1, y1] = [card.x, card.y];
    const d0 = dest();
    const dist = Math.hypot(d0[0] - x1, d0[1] - y1);
    if (target?.kind === 'actor') { target.face(x1); target.setPose('catch'); }
    this.stage.effects.push(new SpeedTrail(card, (420 + dist * 0.6) / this.clock.speed));
    await this.clock.tween(Math.max(380, 300 + dist * 0.7), (k) => {
      const [tx, ty] = dest();
      card.x = lerp(x1, tx, k);
      card.y = lerp(y1, ty, k) - Math.min(60, 20 + dist * 0.15) * 4 * k * (1 - k);
    }, ease.smooth);
    if (target?.kind === 'actor') {
      if (target.held && target.held !== card) { const old = target.held; old.holder = null; this.fadeRemove(old, 150); }
      target.held = card; card.holder = target; card.scale = 0.85;
      target.squish(0.15);
      target.setMood('happy', 1.2);
      target.setPose('stand');
    } else if (target?.kind === 'box') this.putInBox(target, card);
    else {
      this.pulse(card);
      this.stage.textWeight = 3;
      try { await this.settle(card); } finally { this.stage.textWeight = 0; }
    }
  }

  // scroll to=<mark|thing>|down|up|top|bottom|<block number>
  async do_scroll(step) {
    const to = step.to ?? step.at ?? step.target ?? step.dir ?? step.direction ?? 'down';
    const H = window.innerHeight;
    const max = Math.max(0, (document.scrollingElement || document.documentElement).scrollHeight - H);
    let y = null;
    const word = typeof to === 'string' ? to.toLowerCase() : '';
    if (/^(down|next|more|forward)$/.test(word)) y = window.scrollY + H * 0.65;
    else if (/^(up|back|previous|prev)$/.test(word)) y = window.scrollY - H * 0.65;
    else if (word === 'top') y = 0;
    else if (word === 'bottom' || word === 'end') y = max;
    else if (typeof to === 'number' || /^\d+$/.test(word)) {
      const b = this.pageText.blocks[Number(to) - 1];
      if (b) y = window.scrollY + b.el.getBoundingClientRect().top - H * 0.3;
    } else {
      const t = this.thing(to);
      if (t) return this.scrollToThing(t, step.ms);
    }
    if (y == null) { console.warn('scroll: where to?', to); return; }
    await this.scrollPage(clamp(y, 0, max), step.ms);
  }

  // Is this thing comfortably on screen: below the title strip and not in the bottom
  // quarter (things get placed under the words, and the user reads top-down)?
  comfortable(t) {
    const b = t.bounds(), s = this.stage.ps, H = window.innerHeight;
    const top = b.y * s - window.scrollY, bottom = (b.y + b.h) * s - window.scrollY;
    return top >= 64 && bottom <= H * 0.74;
  }

  async scrollToThing(t, ms) {
    const H = window.innerHeight, s = this.stage.ps;
    const b = t.bounds();
    const max = Math.max(0, (document.scrollingElement || document.documentElement).scrollHeight - H);
    await this.scrollPage(clamp((b.y + b.h / 2) * s - H * 0.42, 0, max), ms);
  }

  // Smooth scroll on our own clock (so stop/speed work); the stickman rides along (stage).
  async scrollPage(y1, ms) {
    const y0 = window.scrollY;
    const d = y1 - y0;
    if (Math.abs(d) < 4) return;
    const me = this.main;
    const prev = me.pose;
    if (!me.held) me.setPose('raise');
    await this.clock.tween(ms ?? clamp(500 + Math.abs(d) * 0.5, 650, 1500), (k) => {
      window.scrollTo({ top: y0 + d * k, behavior: 'instant' });
    }, ease.inOut);
    if (me.pose === 'raise') me.setPose(prev === 'raise' ? 'stand' : prev);
    await this.clock.wait(150);
  }
}

export { MARK_STYLES };
