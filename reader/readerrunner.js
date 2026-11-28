// The engine Runner plus the verbs that act on the PDF page. Every normal board verb
// (title, icon, arrow, box, say, send, table, lookup...) is inherited unchanged.
//
// Reader verbs (quote= is text copied from the page; it is found with reader/quote.js):
//   page n                           scroll to page n
//   scroll quote="..."               bring that sentence into view
//   point who=me quote="..."         scroll if needed, walk to the margin, point at it
//   highlight|underline|circle quote="..."     mark it on the page
//   note quote="..." text="..."      sticky note in the margin
//   pluck quote="..." id=w1 [placing]   lift the sentence off the page onto the board as a card
// `highlight`/`circle` without a quote still mark board things (target=).
// A quote that is not on the page is skipped with a warning and logged as missing.

import { Runner } from '../renderer/engine/runner.js';
import { POSES } from '../renderer/engine/stickman.js';
import { Label, Poof } from '../renderer/engine/props.js';
import { ease, lerp } from '../renderer/engine/clock.js';
import { unionRect } from './quote.js';

// Pulling the page along: leaning in, both hands reaching forward and down.
if (!POSES.pull) POSES.pull = { lean: 0.2, tilt: 0.1, aS: 1.35, aE: 0.55, bS: 1.15, bE: 0.7, aH: 0.2, aK: -0.35, bH: -0.15, bK: -0.3 };

const short = (s, max = 30) => {
  s = String(s || '').replace(/\s+/g, ' ').trim().replace(/^["'“]+|["'”.]+$/g, '');
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return `${cut.slice(0, Math.max(10, cut.lastIndexOf(' ')))}…`;
};

export class ReaderRunner extends Runner {
  /**
   * @param {import('./readerstage.js').ReaderStage} stage
   * @param {import('./doc.js').PdfDoc} doc
   * @param {import('./marks.js').Marks} marks
   */
  constructor(stage, doc, marks) {
    super(stage);
    this.doc = doc;
    this.marks = marks;
    this.lessonPage = 0;           // quotes are searched from this page outward
    this._docQ = Promise.resolve(); // reader verbs run one at a time, even after a "+" line
  }

  // The board is drawn small in the reader window, so walk faster in stage units.
  get speedK() { return 1 / this.stage.bs; }

  withDoc(fn) {
    const run = this._docQ.then(fn, fn);
    this._docQ = run.catch(() => {});
    return run;
  }

  // ------------------------------------------------------------------ lesson edges
  // No backdrop fade and no running off to a screen corner: the board is always there.
  async beginLesson() {
    this.marks.clear();
    const me = this.main;
    await this.wideShot();
    this.clearReach(me);
    await this.walkTo(me, this.stage.homePoint(), { run: true });
    me.face(me.x + 10);
    me.setPose('stand');
  }

  async endLesson() {
    const { stage } = this;
    const me = this.main;
    this.lastPlaced = null;
    this.titleProp = null;
    this.zoomFrame = null;
    this.offstage.clear();
    this.marks.clearPointer();
    for (const b of stage.bubbles) b.alpha = 0;
    stage.bubbles.clear();
    for (const a of stage.actors.values()) a.held = null;
    for (const p of stage.props.values()) p.holder = null;
    me.bubble = null;
    this.clearReach(me);
    me.setPose('stand');
    await Promise.all([
      stage.camHome(450),
      ...[...stage.props.values()].map((p) => this.fadeRemove(p, 300)),
      ...[...stage.actors.values()].filter((a) => a !== me).map((a) => this.do_despawn({ id: a.id })),
    ]);
    me.yOff = 0; me.bodyRot = 0; me.mood = null; me.talking = false; me.tapFoot = false;
    await this.walkTo(me, stage.homePoint(), { run: true });
    me.face(me.x + 10);
    me.setPose('stand');
  }

  // Bubbles may sit anywhere in the window (the stickman can be over the PDF pane).
  // The board's auto-layout only knows the board, so beside the PDF we just put the
  // bubble above the head.
  showBubble(a, b) {
    const st = this.stage;
    b.limits = { x0: -st.ox / st.s + 4, x1: (st.W - st.ox) / st.s - 4, y0: -st.oy / st.s + 4 };
    if (a.x >= 0 && a.x <= 1000) return super.showBubble(a, b);
    b.layout(st.wrap);
    b.offset = [0, 0];
    a.bubble = b;
    st.bubbles.add(b);
  }

  // ------------------------------------------------------------------ helpers
  quoteOf(step) {
    if (typeof step.quote === 'string' && step.quote.trim()) return step.quote;
    // `highlight "some words from the page"` (bare words land in `target`): not a board thing
    const t = step.target;
    if (typeof t === 'string' && /\s/.test(t.trim()) && !this.thing(t)) return t;
    return null;
  }

  async locate(step) {
    const quote = this.quoteOf(step);
    if (!quote) { console.warn(`${step.do}: needs quote="..."`); this.onMissing?.('quote', '(empty)'); return null; }
    const hit = await this.doc.findQuote(quote, { page: Number(step.page) || this.lessonPage || undefined });
    if (!hit) {
      console.warn(`${step.do}: quote not found on the page: "${quote}"`);
      this.onMissing?.('quote', quote.slice(0, 60));
      return null;
    }
    hit.union = unionRect(hit.rects);
    hit.quote = quote;
    return hit;
  }

  // Scroll so the sentence is on screen; the stickman pulls the page along.
  async reveal(hit) {
    await this.wideShot(); // stage<->window conversion needs the camera at home
    if (this.doc.isVisible(hit.page, hit.union)) return;
    const me = this.main;
    this.clearReach(me);
    me.setPose('pull');
    await this.doc.scrollToRect(hit.page, hit.union);
    if (me.pose === 'pull') me.setPose('stand');
  }

  // Stage position (feet) for standing in the margin beside a line, and the line's
  // start in stage units. Everything is computed from where the line is ON SCREEN now.
  spotFor(hit) {
    const r0 = hit.rects[0];
    const line = this.doc.rectOnScreen(hit.page, r0);
    const colLeft = this.doc.rectOnScreen(hit.page, { x: this.doc.textLeft(hit.page), y: r0.y, w: 0, h: r0.h }).x; // window px
    const feetPx = [Math.max(26, colLeft - 38), line.y + line.h * 0.85];
    return {
      feet: this.stage.fromWindow(...feetPx),
      lineStart: this.stage.fromWindow(line.x, line.y + line.h / 2),
    };
  }

  // Walk to the margin by the line. `onlyIfFar`: marks don't need a walk when already close.
  async standBy(me, hit, { onlyIfFar = false } = {}) {
    const { feet } = this.spotFor(hit);
    const far = Math.hypot(me.x - feet[0], me.y - feet[1]) * this.stage.s > 150;
    if (onlyIfFar && !far) return;
    this.clearReach(me);
    await this.rise(me);
    await this.walkTo(me, feet);
    me.face(this.spotFor(hit).lineStart[0]);
    me.setPose('stand');
  }

  // Arm toward the start of the line (same trick as `pose point`: aim along the line to it)
  // and, with arrow, a hand-drawn arrow on the page from the margin to the first word.
  async pointAt(me, hit, { arrow = true, ms = 800 } = {}) {
    const { lineStart } = this.spotFor(hit);
    me.face(lineStart[0]);
    me.setPose('point');
    const sk = me.skeleton();
    const dx = lineStart[0] - sk.shoulder[0], dy = lineStart[1] - sk.shoulder[1];
    const dist = Math.hypot(dx, dy) || 1;
    await Promise.all([
      this.reachTo(me, [sk.shoulder[0] + (dx / dist) * 34, sk.shoulder[1] + (dy / dist) * 34], 220),
      arrow ? this.marks.pointer(hit.page, hit.rects[0], this.doc.textLeft(hit.page) - 24) : null, // page px
    ]);
    if (ms) await this.clock.wait(ms);
  }

  // ------------------------------------------------------------------ verbs
  do_page(step) {
    return this.withDoc(async () => {
      const n = Number(step.n ?? step.page ?? step.to ?? step.at);
      if (!Number.isFinite(n)) { console.warn('page: needs n=<number>'); return; }
      await this.wideShot();
      const me = this.main;
      this.clearReach(me);
      me.setPose('pull');
      await this.doc.scrollToPage(n);
      this.lessonPage = Math.max(1, Math.min(this.doc.pageCount, Math.round(n)));
      if (me.pose === 'pull') me.setPose('stand');
    });
  }

  do_scroll(step) {
    return this.withDoc(async () => {
      const hit = await this.locate(step);
      if (hit) await this.reveal(hit);
    });
  }

  do_point(step) {
    if (!this.quoteOf(step)) return super.do_point(step);
    return this.withDoc(async () => {
      const hit = await this.locate(step);
      if (!hit) return;
      const me = this.actor(step.who);
      if (!me) return;
      await this.reveal(hit);
      await this.standBy(me, hit);
      await this.pointAt(me, hit, { ms: step.ms ?? 700 });
    });
  }

  // highlight / underline / circle / note: scroll, step over if far, reach, draw.
  markOnPage(step, draw) {
    return this.withDoc(async () => {
      const hit = await this.locate(step);
      if (!hit) return;
      await this.reveal(hit);
      const me = this.actor(step.who);
      if (me) {
        await this.standBy(me, hit, { onlyIfFar: true });
        await this.pointAt(me, hit, { arrow: false, ms: 0 });
      }
      await draw(hit);
    });
  }

  do_highlight(step) {
    if (!this.quoteOf(step)) return super.do_highlight(step);
    return this.markOnPage(step, (h) => this.marks.highlight(h.page, h.rects));
  }

  do_circle(step) {
    if (!this.quoteOf(step)) return super.do_circle(step);
    return this.markOnPage(step, (h) => this.marks.circle(h.page, h.rects));
  }

  do_underline(step) {
    return this.markOnPage(step, (h) => this.marks.underline(h.page, h.rects));
  }

  do_note(step) {
    if (!step.text) { console.warn('note: needs text="..."'); return Promise.resolve(); }
    return this.markOnPage(step, (h) => this.marks.note(h.page, h.rects, step.text));
  }

  // Lift a sentence off the page: it is highlighted, the stickman takes it as a card,
  // carries it over to the board and puts it down. Then `id` works like any board thing.
  do_pluck(step) {
    return this.withDoc(async () => {
      const hit = await this.locate(step);
      if (!hit) return;
      const me = this.actor(step.who);
      if (!me) return;
      const id = step.id || `w${this.autoId++}`;
      await this.reveal(hit);
      await this.standBy(me, hit);
      await Promise.all([this.pointAt(me, hit, { arrow: false, ms: 0 }), this.marks.highlight(hit.page, hit.rects)]);

      // Decide the board spot first (auto-layout), while the card is still a loose prop.
      const card = new Label({ id, text: short(step.text || hit.quote), x: me.x, y: me.y - 60, chip: true });
      const spot = this.place(card, step);
      this.stage.addProp(card);
      card.alpha = 0;
      this.hold(me, card);              // held items are drawn above everything and never clipped
      card.scale = 0.85;
      await this.clock.tween(200, (k) => { card.alpha = k; });
      me.setPose('stand');

      // Carry it to the board (held items follow the hands each frame).
      await this.walkTo(me, [Math.max(60, spot[0] - 70), Math.min(570, spot[1] + 70)], { run: true });
      me.face(spot[0]);
      me.squish(0.1);
      const [x0, y0] = [card.x, card.y];
      me.held = null;
      card.holder = null;
      this.clearReach(me);
      await this.clock.tween(320, (k) => {
        const e = ease.out(k);
        card.x = lerp(x0, spot[0], e);
        card.y = lerp(y0, spot[1], e);
        card.scale = lerp(0.85, 1, e);
      });
      this.stage.effects.push(new Poof(spot[0], spot[1], me.color, 16));
      await this.settle(card);
    });
  }

  // A new scene starts on the board: come back from the page first.
  async do_title(step) {
    const me = this.main;
    const back = me.x < 0 || me.x > 1000 ? (this.clearReach(me), this.walkTo(me, this.stage.homePoint(), { run: true })) : null;
    await Promise.all([super.do_title(step), back]);
  }
}
