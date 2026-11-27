// Runs a lesson script: a list of small action steps such as
//   { "do": "spawn", "id": "dns", "at": [800, 480], "label": "DNS" }
// Each action is an async function; `together` runs steps in parallel.
// Unknown actions or missing ids are skipped with a warning, so a slightly
// wrong script from the AI never crashes the show.

import { ease, lerp } from './clock.js';
import { Stickman } from './stickman.js';
import { Label, Box, Icon, Arrow, Mark, Bubble, Poof } from './props.js';
import { ACCENTS, measure } from './sketch.js';

const NAMED_COLORS = {
  blue: ACCENTS[0], orange: ACCENTS[1], green: ACCENTS[2], purple: ACCENTS[3], red: ACCENTS[4], teal: ACCENTS[5],
};
const LESSON_START = [90, 540];

export class Runner {
  constructor(stage) {
    this.stage = stage;
    this.clock = stage.clock;
    this.playing = false;
    this.colorIdx = 0;
    this.autoId = 0;
  }

  get main() { return this.stage.actors.get('me'); }

  // ------------------------------------------------------------------ control
  async play(script) {
    if (this.playing) await this.stop();
    this.playing = true;
    this.stopRequested = false;
    const run = (async () => {
      try {
        await this.beginLesson();
        for (const step of script) {
          if (this.stopRequested) break;
          await this.exec(step);
        }
        if (!this.stopRequested) await this.clock.wait(600);
      } catch (err) {
        console.error('lesson failed:', err?.stack || err);
      }
      this.clock.reset();
      await this.endLesson();
      this.playing = false;
    })();
    this.current = run;
    return run;
  }

  async stop() {
    if (!this.playing) return;
    this.stopRequested = true;
    this.clock.abort();
    await this.current;
  }

  async exec(step) {
    if (!step || typeof step !== 'object') return;
    const fn = this[`do_${step.do}`];
    if (!fn) {
      console.warn('unknown action', step.do);
      return;
    }
    try {
      await fn.call(this, step);
    } catch (err) {
      console.warn(`action "${step.do}" failed:`, err?.message || err);
    }
  }

  // ------------------------------------------------------------------ helpers
  actor(id) {
    const a = this.stage.actors.get(id || 'me');
    if (!a) console.warn('no actor', id);
    return a;
  }

  thing(ref) {
    return typeof ref === 'string' ? this.stage.get(ref) : null;
  }

  // Centre of a thing, or a literal [x, y].
  point(ref) {
    if (Array.isArray(ref)) return [Number(ref[0]), Number(ref[1])];
    const t = this.thing(ref);
    if (!t) return null;
    if (t.kind === 'actor') return [t.x, t.y - 58];
    const b = t.bounds();
    return [b.x + b.w / 2, b.y + b.h / 2];
  }

  // Point on a thing's edge facing `toward` (for arrow endpoints).
  edgePoint(ref, toward, gap = 8) {
    const c = this.point(ref);
    const t = this.thing(ref);
    if (!t) return c;
    const b = t.bounds();
    const dx = toward[0] - c[0], dy = toward[1] - c[1];
    const sx = dx ? (b.w / 2 + gap) / Math.abs(dx) : Infinity;
    const sy = dy ? (b.h / 2 + gap) / Math.abs(dy) : Infinity;
    const k = Math.min(sx, sy, 1);
    return [c[0] + dx * k, c[1] + dy * k];
  }

  // Where an actor should stand to be next to a thing (feet position).
  standPoint(actor, ref) {
    if (Array.isArray(ref)) return [Number(ref[0]), Number(ref[1])];
    const t = this.thing(ref);
    if (!t) return null;
    if (t.kind === 'actor') {
      const side = actor.x <= t.x ? -1 : 1;
      return [t.x + side * 75, t.y];
    }
    const b = t.bounds();
    const side = actor.x <= b.x + b.w / 2 ? -1 : 1;
    return [side < 0 ? b.x - 24 : b.x + b.w + 24, b.y + b.h + 4];
  }

  color(c) {
    if (!c) return ACCENTS[this.colorIdx++ % ACCENTS.length];
    return NAMED_COLORS[c] || c;
  }

  popIn(p, ms = 320) {
    return this.clock.tween(ms, (t) => { p.scale = 0.4 + 0.6 * t; p.alpha = Math.min(1, t * 2); }, ease.backOut);
  }

  async walkTo(a, dest, { run = false } = {}) {
    if (!dest) return;
    const [x0, y0] = [a.x, a.y];
    const dist = Math.hypot(dest[0] - x0, dest[1] - y0);
    if (dist < 3) return;
    a.face(dest[0]);
    a.gait = run || dist > 260 ? 'run' : 'walk';
    const speed = a.gait === 'run' ? 380 : 175;
    const stride = a.gait === 'run' ? 30 : 21;
    let px = x0, py = y0;
    a.moving = true;
    await this.clock.tween((dist / speed) * 1000, (t) => {
      a.x = lerp(x0, dest[0], t);
      a.y = lerp(y0, dest[1], t);
      a.phase += Math.hypot(a.x - px, a.y - py) / stride;
      px = a.x; py = a.y;
    }, ease.linear);
    a.moving = false;
  }

  async reachTo(a, pt, ms = 220) {
    a.reach.a = { pt, w: 0 };
    await this.clock.tween(ms, (t) => { if (a.reach.a) a.reach.a.w = t; });
  }

  clearReach(a) {
    if (!a.held) { a.reach.a = null; a.reach.b = null; }
  }

  async fadeRemove(p, ms = 260) {
    await this.clock.tween(ms, (t) => { p.alpha = 1 - t; });
    if (this.stage.props.get(p.id) === p) this.stage.props.delete(p.id);
  }

  // ------------------------------------------------------------------ lesson
  async beginLesson() {
    const { stage } = this;
    const me = this.main;
    await Promise.all([
      this.clock.tween(350, (t) => { stage.backdrop.alpha = t; }),
      this.walkTo(me, LESSON_START, { run: true }),
    ]);
    me.face(me.x + 10);
    me.setPose('stand');
  }

  async endLesson() {
    const { stage } = this;
    const me = this.main;
    for (const b of stage.bubbles) b.alpha = 0;
    stage.bubbles.clear();
    for (const a of stage.actors.values()) a.held = null;
    for (const p of stage.props.values()) p.holder = null;
    me.bubble = null;
    this.clearReach(me);
    me.setPose('stand');
    await Promise.all([
      ...[...stage.props.values()].map((p) => this.fadeRemove(p, 300)),
      ...[...stage.actors.values()].filter((a) => a !== me).map((a) => this.do_despawn({ id: a.id })),
    ]);
    me.yOff = 0;
    await Promise.all([
      this.clock.tween(400, (t) => { stage.backdrop.alpha = 1 - t; }),
      this.walkTo(me, stage.homePoint(), { run: true }),
    ]);
    me.face(me.x - 10);
  }

  // ================================================================= ACTIONS
  // Actors -----------------------------------------------------------------

  async do_spawn({ id, at, to, color, label }) {
    if (!id || this.stage.actors.has(id)) return;
    let start = this.point(at) || [500, 500];
    const src = this.thing(at);
    if (src?.kind === 'actor') start = [src.x + src.facing * 30, src.y];
    else if (Array.isArray(at)) start = [Number(at[0]), Number(at[1])];
    const a = new Stickman({ id, x: start[0], y: start[1], color: this.color(color), label: label || '' });
    a.scale = 0;
    this.stage.addActor(a);
    this.stage.effects.push(new Poof(a.x, a.y - 58, a.color, 30));
    await this.clock.tween(380, (t) => { a.scale = t; }, ease.backOut);
    if (to) await this.walkTo(a, this.standPoint(a, to));
  }

  async do_despawn({ id }) {
    const a = this.stage.actors.get(id);
    if (!a || a === this.main) return;
    if (a.bubble) { this.stage.bubbles.delete(a.bubble); a.bubble = null; }
    if (a.held) { const it = a.held; a.held = null; it.holder = null; this.fadeRemove(it, 200); }
    this.stage.effects.push(new Poof(a.x, a.y - 58, a.color, 30));
    await this.clock.tween(240, (t) => { a.scale = 1 - t; a.alpha = 1 - t; }, ease.in);
    this.stage.actors.delete(id);
  }

  async do_walk({ who, to, run }) {
    const a = this.actor(who);
    if (!a) return;
    this.clearReach(a);
    await this.walkTo(a, this.standPoint(a, to), { run });
    const tp = this.point(to);
    if (tp && !Array.isArray(to)) a.face(tp[0]);
  }

  async do_run(step) { return this.do_walk({ ...step, run: true }); }

  async do_jump({ who, to }) {
    const a = this.actor(who);
    if (!a) return;
    const dest = this.standPoint(a, to) || [a.x, a.y];
    const [x0, y0] = [a.x, a.y];
    const dist = Math.hypot(dest[0] - x0, dest[1] - y0);
    a.face(dest[0]);
    a.setPose('crouch');
    await this.clock.wait(150);
    a.setPose('jump');
    const h = 70 + dist * 0.25;
    await this.clock.tween(420 + dist * 0.6, (t) => {
      a.x = lerp(x0, dest[0], t);
      a.y = lerp(y0, dest[1], t);
      a.yOff = -h * 4 * t * (1 - t);
    }, ease.linear);
    a.yOff = 0;
    a.setPose('crouch');
    await this.clock.wait(130);
    a.setPose('stand');
  }

  async do_face({ who, at }) {
    const a = this.actor(who);
    const p = this.point(at);
    if (a && p) a.face(p[0]);
  }

  async do_pose({ who, pose, at, ms }) {
    const a = this.actor(who);
    if (!a) return;
    this.clearReach(a);
    a.setPose(pose);
    const p = at && this.point(at);
    if (p) {
      a.face(p[0]);
      if (pose === 'point') {
        // Aim the arm along the line to the target.
        const sk = a.skeleton();
        const dx = p[0] - sk.shoulder[0], dy = p[1] - sk.shoulder[1];
        const d = Math.hypot(dx, dy) || 1;
        await this.reachTo(a, [sk.shoulder[0] + (dx / d) * 34, sk.shoulder[1] + (dy / d) * 34]);
      }
    }
    await this.clock.wait(ms ?? 450);
  }

  async do_point(step) { return this.do_pose({ ...step, pose: 'point' }); }

  // Speech bubble. Typing speed + a reading pause scale with the text length.
  async do_say({ who, text, ms, pose }) {
    const a = this.actor(who);
    if (!a || !text) return;
    if (a.bubble) this.stage.bubbles.delete(a.bubble);
    const b = new Bubble(a, text);
    b.layout(this.stage.wrap);
    a.bubble = b;
    this.stage.bubbles.add(b);
    const prevPose = a.pose;
    const autoPose = pose || (a.pose === 'stand' && !a.held ? 'explain' : null);
    if (autoPose) { this.clearReach(a); a.setPose(autoPose); }
    const len = String(text).length;
    await this.clock.tween(len * 26, (t) => { b.shown = t * len; }, ease.linear);
    await this.clock.wait(ms ?? 650 + len * 32);
    await this.clock.tween(160, (t) => { b.alpha = 1 - t; });
    this.stage.bubbles.delete(b);
    if (a.bubble === b) a.bubble = null;
    if (autoPose && a.pose === autoPose) a.setPose(prevPose === autoPose ? 'stand' : prevPose);
  }

  async do_think(step) { return this.do_say({ ...step, pose: 'think' }); }

  // Props -------------------------------------------------------------------

  // Write text on stage letter by letter; if `who` is given, the stickman
  // walks over and its hand follows the pen.
  async do_write({ who, id, text, at, size, color }) {
    id = id || `t${this.autoId++}`;
    const p = this.point(at) || [500, 300];
    const lbl = new Label({ id, text, x: p[0], y: p[1], size, color: color && this.color(color) });
    lbl.shown = 0;
    const a = who ? this.actor(who) : null;
    if (a) {
      const w = measure(lbl.text, lbl.size);
      await this.walkTo(a, [p[0] - w / 2 - 36, p[1] + 80]);
      a.face(p[0] + 1000);
      a.setPose('write');
    }
    this.stage.addProp(lbl);
    const len = lbl.text.length;
    await this.clock.tween(len * 55 + 150, (t) => {
      lbl.shown = t * len;
      if (a) {
        const vis = lbl.text.slice(0, Math.floor(lbl.shown));
        const x = lbl.x - measure(lbl.text, lbl.size) / 2 + measure(vis, lbl.size);
        a.reach.a = { pt: [x, lbl.y + lbl.size * 0.35], w: Math.min(1, t * 6) };
      }
    }, ease.linear);
    if (a) { a.reach.a = null; a.setPose('stand'); }
  }

  async do_text({ id, text, at, size, color }) {
    const p = this.point(at) || [500, 300];
    const lbl = this.stage.addProp(new Label({ id: id || `t${this.autoId++}`, text, x: p[0], y: p[1], size, color: color && this.color(color) }));
    await this.popIn(lbl);
  }

  // A value card. `holder` puts it straight into someone's hands; `in` drops it in a box.
  async do_token({ id, text, at, holder, in: inBox, color }) {
    id = id || `k${this.autoId++}`;
    const p = this.point(at || holder || inBox) || [500, 300];
    const tok = this.stage.addProp(new Label({ id, text, x: p[0], y: p[1], chip: true, color: color && this.color(color) }));
    const a = holder && this.actor(holder);
    if (a) {
      if (a.held) a.held.holder = null;
      a.held = tok; tok.holder = a; tok.scale = 0.85;
      this.stage.effects.push(new Poof(p[0], p[1], a.color, 16));
      return;
    }
    const box = inBox && this.thing(inBox);
    if (box?.kind === 'box') this.putInBox(box, tok);
    await this.popIn(tok);
  }

  async do_box({ id, at, w, h, label, value, who, color }) {
    const p = this.point(at) || [500, 300];
    const box = this.stage.addProp(new Box({ id: id || `b${this.autoId++}`, x: p[0], y: p[1], w, h, label, value, color: color && this.color(color) }));
    box.progress = 0;
    const a = who && this.actor(who);
    if (a) { a.setPose('point'); a.face(p[0]); await this.reachTo(a, p, 150); }
    await this.clock.tween(550, (t) => { box.progress = t; }, ease.out);
    if (a) { this.clearReach(a); a.setPose('stand'); }
  }

  async do_icon({ id, kind, at, label, who, color }) {
    const p = this.point(at) || [500, 300];
    const ic = this.stage.addProp(new Icon({ id: id || `i${this.autoId++}`, kind, x: p[0], y: p[1], label, color: color && this.color(color) }));
    ic.progress = 0;
    const a = who && this.actor(who);
    if (a) { a.setPose('point'); a.face(p[0]); await this.reachTo(a, p, 150); }
    await this.clock.tween(800, (t) => { ic.progress = t; }, ease.inOut);
    if (a) { this.clearReach(a); a.setPose('stand'); }
  }

  async do_arrow({ id, from, to, label, bend, dashed, color }) {
    const c0 = this.point(from), c1 = this.point(to);
    if (!c0 || !c1) return;
    const p0 = this.edgePoint(from, c1), p1 = this.edgePoint(to, c0);
    const ar = this.stage.addProp(new Arrow({ id: id || `a${this.autoId++}`, from: p0, to: p1, label, bend, dashed, color: color && this.color(color) }));
    ar.progress = 0;
    await this.clock.tween(300 + Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * 0.9, (t) => { ar.progress = t; }, ease.inOut);
  }

  async mark(style, { id, target, color }) {
    const t = this.thing(target);
    if (!t) return;
    const m = this.stage.addProp(new Mark({ id: id || `m${this.autoId++}`, target: t.bounds(), style, color }));
    m.progress = 0;
    await this.clock.tween(450, (k) => { m.progress = k; }, ease.out);
  }
  do_highlight(step) { return this.mark('highlight', step); }
  do_cross(step) { return this.mark('cross', step); }
  do_circle(step) { return this.mark('circle', step); }

  // Change a box's value or a label's text in place.
  async do_set({ id, text, value }) {
    const t = this.thing(id);
    if (!t) return;
    await this.clock.tween(140, (k) => { t.alpha = 1 - k * 0.7; });
    if (t.kind === 'box') t.value = value ?? text ?? '';
    else if ('text' in t) { t.text = String(text ?? value ?? ''); t.shown = t.text.length; }
    await this.clock.tween(180, (k) => { t.alpha = 0.3 + 0.7 * k; });
  }

  // Magically move any prop.
  async do_move({ id, to, ms }) {
    const t = this.thing(id);
    const p = this.point(to);
    if (!t || !p || t.kind === 'actor') return;
    const [x0, y0] = [t.x, t.y];
    await this.clock.tween(ms ?? 500, (k) => { t.x = lerp(x0, p[0], k); t.y = lerp(y0, p[1], k); });
  }

  async do_remove({ id, ids }) {
    const list = ids || [id];
    await Promise.all(list.map((i) => {
      if (this.stage.actors.has(i)) return this.do_despawn({ id: i });
      const p = this.stage.props.get(i);
      if (!p) return null;
      if (p.holder) { p.holder.held = null; this.clearReach(p.holder); p.holder = null; }
      for (const b of this.stage.props.values()) if (b.content === p) b.content = null;
      return this.fadeRemove(p);
    }));
  }

  async do_clear() {
    const me = this.main;
    me.held = null;
    this.clearReach(me);
    await Promise.all([
      ...[...this.stage.props.values()].map((p) => this.fadeRemove(p)),
      ...[...this.stage.actors.values()].filter((a) => a !== me).map((a) => this.do_despawn({ id: a.id })),
    ]);
  }

  async do_wait({ ms }) { await this.clock.wait(ms ?? 500); }

  async do_together({ steps }) {
    await Promise.all((steps || []).map((s) => this.exec(s)));
  }

  // Interaction ---------------------------------------------------------------

  putInBox(box, item) {
    if (box.content && box.content !== item) this.fadeRemove(box.content, 200);
    box.content = item;
    item.x = box.x; item.y = box.y;
  }

  // Taking a value out of a box leaves its answer written there (like a
  // returned value staying in the call's frame).
  takeOut(item) {
    for (const b of this.stage.props.values()) {
      if (b.content === item) { b.content = null; if (item.text != null) b.value = item.text; }
    }
    if (item.holder) { item.holder.held = null; this.clearReach(item.holder); }
  }

  async do_pickup({ who, item }) {
    const a = this.actor(who);
    const it = this.thing(item);
    if (!a || !it || it.kind === 'actor' || it.holder === a) return;
    if (a.held) await this.do_drop({ who, at: [a.x + a.facing * 40, a.y - 20] });
    const side = a.x <= it.x ? -1 : 1;
    const spot = [it.x + side * (it.w / 2 + 26), it.y + 70];
    if (Math.hypot(spot[0] - a.x, spot[1] - a.y) > 8) await this.walkTo(a, spot);
    a.face(it.x);
    a.setPose(it.y > a.y - 45 ? 'crouch' : 'catch');
    await this.reachTo(a, [it.x, it.y], 220);
    this.takeOut(it);
    it.holder = a;
    a.held = it;
    await this.clock.tween(200, (t) => { it.chipT = Math.max(it.chipT ?? 0, t); it.scale = 1 - 0.15 * t; });
    a.setPose('stand');
    await this.clock.wait(150);
  }

  async do_drop({ who, into, at }) {
    const a = this.actor(who);
    const it = a?.held;
    if (!a || !it) return;
    const box = into && this.thing(into);
    let dest = box ? [box.x, box.y] : this.point(at) || [a.x + a.facing * 50, a.y - 30];
    if (box) await this.walkTo(a, this.standPoint(a, into));
    else if (Math.hypot(dest[0] - a.x, dest[1] - a.y) > 160) await this.walkTo(a, [dest[0] - a.facing * 55, dest[1] + 65]);
    a.face(dest[0]);
    a.held = null;
    it.holder = null;
    this.clearReach(a);
    a.setPose('point');
    const [x0, y0] = [it.x, it.y];
    await this.clock.tween(380, (t) => {
      it.x = lerp(x0, dest[0], t);
      it.y = lerp(y0, dest[1], t) - 40 * 4 * t * (1 - t);
    }, ease.inOut);
    if (box?.kind === 'box') this.putInBox(box, it);
    a.setPose('stand');
  }

  // Throw a carried item to another actor (they catch it), into a box, or at a point.
  async do_throw({ who, item, to }) {
    const a = this.actor(who);
    if (!a) return;
    if (item && this.thing(item)?.holder !== a) await this.do_pickup({ who, item });
    const it = a.held;
    if (!it) return;
    const target = this.thing(to);
    const dest = target?.kind === 'actor' ? target.holdPoint(it.w * it.scale) : this.point(to);
    if (!dest) return;
    a.face(dest[0]);
    if (target?.kind === 'actor') { target.face(a.x); target.setPose('catch'); }

    a.setPose('windup');
    await this.clock.wait(260);
    a.setPose('release');
    a.held = null;
    it.holder = null;
    this.clearReach(a);
    const [x0, y0] = [it.x, it.y];
    const dist = Math.hypot(dest[0] - x0, dest[1] - y0);
    const arc = 60 + dist * 0.22;
    const spin = (dest[0] > x0 ? 1 : -1) * Math.PI * 2;
    await this.clock.tween(350 + dist * 0.75, (t) => {
      const end = target?.kind === 'actor' ? target.holdPoint(it.w * it.scale) : dest;
      it.x = lerp(x0, end[0], t);
      it.y = lerp(y0, end[1], t) - arc * 4 * t * (1 - t);
      it.rot = spin * t;
    }, ease.linear);
    it.rot = 0;
    if (target?.kind === 'actor') {
      if (target.held) { target.held.holder = null; this.fadeRemove(target.held, 150); }
      target.held = it;
      it.holder = target;
      target.setPose('stand');
    } else if (target?.kind === 'box') {
      this.putInBox(target, it);
    }
    a.setPose('stand');
  }
}
