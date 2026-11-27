// Runs a lesson script: a list of small action steps such as
//   { "do": "spawn", "id": "dns", "at": [800, 480], "label": "DNS" }
// Each action is an async function; `together` runs steps in parallel.
// Unknown actions or missing ids are skipped with a warning, so a slightly
// wrong script from the AI never crashes the show.

import { ease, lerp } from './clock.js';
import { Stickman, POSES } from './stickman.js';
import { Label, Box, Icon, Arrow, Mark, Bubble, Poof, Measure, Doodle, Flash, Projectile, Burst, Exclaim, ICON_KINDS } from './props.js';
import { findIcon, iconPolylines, FLAPPERS } from './iconlib.js';
import { ACCENTS, measure } from './sketch.js';

const NAMED_COLORS = {
  blue: ACCENTS[0], orange: ACCENTS[1], green: ACCENTS[2], purple: ACCENTS[3], red: ACCENTS[4], teal: ACCENTS[5],
};
const LESSON_START = [90, 540];
// Held objects that point along the arm (and how big they are in the hand).
const AIMED = new Set(['pistol', 'rifle', 'sword', 'knife', 'bow', 'wand', 'hammer', 'axe', 'flashlight', 'torch', 'pencil', 'pen', 'brush', 'arrow_projectile']);
const HOLD_SCALE = { rifle: 0.9, sword: 0.75, bow: 0.7 };
// `spawn` makes a stickman (a person). If Claude spawns an animal or object
// ("spawn id=bird"), make that object instead: a bird should look like a bird.
const NON_HUMAN = new Set(('bird eagle crow sparrow pigeon duck parrot hawk dove owl chicken hen rooster ' +
  'dog puppy cat kitten fish shark whale dolphin horse cow pig sheep goat deer rabbit mouse rat lion tiger bear wolf fox ' +
  'elephant monkey snake frog turtle butterfly bee bug insect spider ant animal pet ' +
  'car bus truck train plane airplane jet helicopter rocket ship boat bike bicycle motorcycle drone ball balloon ' +
  'tree flower plant house home building tower bridge sun moon star cloud rain storm fire rock stone apple').split(' '));
const SIZE_WORDS = { tiny: 0.5, small: 0.7, medium: 1, normal: 1, big: 1.35, large: 1.4, huge: 1.8 };

// Pose names Claude may invent → the closest real pose.
const POSE_ALIASES = {
  aim: 'point', aiming: 'point', look: 'point', show: 'point', present: 'explain', talk: 'explain', speak: 'explain',
  celebrate: 'cheer', happy: 'cheer', win: 'cheer', yay: 'cheer', sad: 'shrug', confused: 'shrug', unsure: 'shrug',
  idle: 'stand', rest: 'stand', normal: 'stand', scared: 'surprised', shocked: 'surprised', afraid: 'surprised',
  hello: 'wave', bye: 'wave', greet: 'wave', sit: 'crouch', kneel: 'crouch', duck: 'crouch', lie: 'down', lying: 'down', dead: 'down',
};
const clampPt = ([x, y]) => [Math.max(20, Math.min(980, Number(x) || 0)), Math.max(30, Math.min(575, Number(y) || 0))];

export class Runner {
  constructor(stage) {
    this.stage = stage;
    this.clock = stage.clock;
    this.playing = false;
    this.colorIdx = 0;
    this.autoId = 0;
    this.onMissing = null; // (type, name) → report things the engine lacks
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

  // Play steps while they are still arriving from the AI. The stickman walks
  // on stage and thinks while waiting, so there's never a dead pause.
  // Lines starting with "+" (parallel) start without waiting for the previous one.
  async playStream(queue) {
    if (this.playing) await this.stop();
    this.playing = true;
    this.stopRequested = false;
    this.queue = queue;
    const run = (async () => {
      const me = this.main;
      let thinking = null;
      try {
        const firstStep = queue.next();
        await this.beginLesson();
        thinking = this.showThinking(me);
        let item = await firstStep;
        this.hideThinking(me, thinking);
        thinking = null;
        let group = [];
        while (item && !this.stopRequested) {
          if (!item.parallel && group.length) {
            await Promise.all(group);
            group = [];
          }
          if (this.stopRequested) break;
          group.push(this.exec(item.step));
          item = await queue.next();
        }
        await Promise.all(group);
        if (queue.error && !this.stopRequested) await this.do_say({ who: 'me', text: queue.error, pose: 'shrug' });
        // Leave the finished picture up for a moment before cleaning up.
        if (!this.stopRequested) await this.clock.wait(queue.error ? 300 : 2200);
      } catch (err) {
        console.error('lesson failed:', err?.stack || err);
      }
      if (thinking) this.hideThinking(me, thinking);
      this.clock.reset();
      await this.endLesson();
      this.playing = false;
      this.queue = null;
    })();
    this.current = run;
    return run;
  }

  showThinking(a) {
    const b = new Bubble(a, 'Hmm, let me see...');
    b.layout(this.stage.wrap);
    b.shown = b.text.length;
    a.bubble = b;
    this.stage.bubbles.add(b);
    a.setPose('think');
    return b;
  }

  hideThinking(a, b) {
    this.stage.bubbles.delete(b);
    if (a.bubble === b) a.bubble = null;
    if (a.pose === 'think') a.setPose('stand');
  }

  // A quick remark without starting a lesson (e.g. "select some text first").
  async remark(text, pose = 'shrug') {
    if (this.playing) return;
    const me = this.main;
    const b = new Bubble(me, text);
    b.layout(this.stage.wrap);
    me.bubble = b;
    this.stage.bubbles.add(b);
    me.setPose(pose);
    const len = text.length;
    await this.clock.tween(len * 22, (t) => { b.shown = t * len; }, ease.linear);
    await this.clock.wait(1800 + len * 30);
    await this.clock.tween(160, (t) => { b.alpha = 1 - t; });
    this.stage.bubbles.delete(b);
    if (me.bubble === b) me.bubble = null;
    me.setPose('stand');
  }

  async stop() {
    if (!this.playing) return;
    this.stopRequested = true;
    this.queue?.end();
    this.clock.abort();
    await this.current;
  }

  async exec(step) {
    if (!step || typeof step !== 'object') return;
    const fn = this[`do_${step.do}`];
    if (!fn) {
      console.warn('unknown action', step.do);
      this.onMissing?.('action', step.do);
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
    if (Array.isArray(ref)) return clampPt(ref);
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
    if (Array.isArray(ref)) return clampPt(ref);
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
    else if (a.held.kind === 'icon') a.reach.a = null;
  }

  // A list of points: "x,y x,y ..." or ids, or an array of points.
  points(v) {
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'number') return [this.point(v)];
    if (Array.isArray(v)) return v.map((x) => this.point(x)).filter(Boolean);
    return String(v || '').split(/[\s;]+/).filter(Boolean).map((tok) => {
      const m = tok.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
      return m ? this.point([Number(m[1]), Number(m[2])]) : this.point(tok);
    }).filter(Boolean);
  }

  // Put an object in a stickman's hand (one-hand grip for icons).
  hold(a, it) {
    if (a.held && a.held !== it && a.held.aims) {
      // A weapon/tool gets slung on the back (hidden) so the hand is free;
      // shoot re-equips it.
      const w = a.held;
      w.holder = null;
      w.alpha = 0;
      a.stashed = w;
      a.held = null;
    }
    if (a.held && a.held !== it) {
      const old = a.held;
      old.holder = null;
      old.rot = 0; old.flipY = false;
      old.x = a.x + a.facing * 30; old.y = a.y - 12;
      old.scale = old.kind === 'icon' ? 0.6 : 1;
    }
    this.takeOut(it);
    it.holder = a;
    a.held = it;
    if (it.kind === 'icon') {
      it.aims = AIMED.has(it.icon);
      it.scale = HOLD_SCALE[it.icon] ?? 0.55;
    }
  }

  async rise(a) {
    if (!a.bodyRot) return;
    const r0 = a.bodyRot;
    a.setPose('crouch');
    await this.clock.tween(380, (t) => { a.bodyRot = r0 * (1 - t); }, ease.inOut);
    a.bodyRot = 0;
    a.setPose('stand');
    await this.clock.wait(120);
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
    me.bodyRot = 0;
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
    const noun = String(label || id).toLowerCase().replace(/[^a-z ]/g, '').trim().split(' ').pop();
    const nounS = noun.endsWith('s') ? noun.slice(0, -1) : noun;
    if (NON_HUMAN.has(noun) || NON_HUMAN.has(nounS)) {
      await this.do_icon({ id, kind: noun, at, label: label && label.toLowerCase() !== noun ? label : '', color });
      if (to) await this.do_fly({ id, path: [this.point(to)] });
      return;
    }
    let start = this.point(at) || [500, 500];
    const src = this.thing(at);
    if (src?.kind === 'actor') start = [src.x + src.facing * 30, src.y];
    else if (Array.isArray(at)) start = clampPt(at);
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
    await this.rise(a);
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
    pose = POSES[pose] ? pose : POSE_ALIASES[String(pose).toLowerCase()] || 'stand';
    if (pose !== 'down') await this.rise(a);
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

  // Any noun works: our own icons first, then the 4,600-icon library; if nothing
  // matches, a labelled box stands in (and the miss is logged so we can add it).
  async do_icon({ id, kind, at, label, who, color, holder, size }) {
    id = id || `i${this.autoId++}`;
    // An object placed *at* a stickman goes into their hand.
    if (!holder && typeof at === 'string' && this.stage.actors.has(at)) holder = at;
    if (typeof size === 'string') size = SIZE_WORDS[size.toLowerCase()] ?? (Number(size) || 1);
    size = Number(size) || 1;
    // Claude sometimes means pixels (size=60). Icons are ~80px at size 1.
    if (size > 4) size /= 80;
    size = Math.max(0.35, Math.min(2.2, size));
    const owner = holder && this.actor(holder);
    const p = owner ? [owner.x, owner.y - 60] : this.point(at) || [500, 300];
    const spec = { id, kind, x: p[0], y: p[1], label, size, color: color && this.color(color) };
    if (!ICON_KINDS.includes(kind)) {
      const found = findIcon(kind);
      if (found) Object.assign(spec, { polys: iconPolylines(found.name, found.ds), name: found.name });
      else {
        this.onMissing?.('icon', kind);
        const text = label || String(kind || '?');
        return this.do_box({ id, at: p, label: '', value: text, w: Math.max(80, measure(text, 24) + 30), h: 56, who, color });
      }
    }
    const ic = this.stage.addProp(new Icon(spec));
    // A bird (or butterfly…) placed in the sky stays alive: it flaps and bobs.
    if (FLAPPERS.has(ic.icon) && p[1] < 430 && !owner) ic.alive = true;
    if (owner) {
      this.hold(owner, ic);
      this.stage.effects.push(new Poof(ic.x, ic.y, owner.color, 14));
      return this.popIn(ic, 260);
    }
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

  // Action effects -----------------------------------------------------------

  async do_hold({ who, item }) { return this.do_pickup({ who, item }); }

  // Aim, flash, a projectile flies to the target, impact. with=bullet|arrow|stone|beam
  async do_shoot({ who, at, to, item, with: ammo }) {
    const a = this.actor(who);
    const ref = at ?? to;
    const tgt = this.thing(ref);
    const tp = this.point(ref);
    if (!a || !tp) return;
    await this.rise(a);
    if (item && this.thing(item)?.holder !== a) await this.do_pickup({ who, item });
    if ((!a.held || !a.held.aims) && a.stashed) {
      const w = a.stashed;
      a.stashed = null;
      this.hold(a, w);
      await this.clock.tween(200, (k) => { w.alpha = k; });
    }
    if (!a.held || a.held.kind !== 'icon') {
      await this.do_icon({ kind: ammo === 'arrow' ? 'bow' : 'pistol', holder: a.id });
    }
    const weapon = a.held;
    const style = ammo || (weapon.icon === 'bow' ? 'arrow' : weapon.icon === 'pistol' || weapon.icon === 'rifle' ? 'bullet' : 'stone');
    const aim = tgt?.kind === 'actor' ? [tgt.x, tgt.y - 70] : tp;
    a.face(aim[0]);
    a.setPose('point');
    const sh = a.skeleton().shoulder;
    let dx = aim[0] - sh[0], dy = aim[1] - sh[1];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    const aimPt = [sh[0] + dx * 39.5, sh[1] + dy * 39.5]; // ~full arm length: arm straight
    await this.reachTo(a, aimPt, 220);
    await this.clock.wait(260); // a beat of aiming reads as intent
    const muzzle = weapon.tip ? weapon.tip() : a.skeleton().armA.hand;
    const ang = Math.atan2(aim[1] - muzzle[1], aim[0] - muzzle[0]);
    if (style === 'bullet') { this.stage.effects.push(new Flash(muzzle[0], muzzle[1], ang)); this.stage.shake(140, 2.5); }
    const dist = Math.hypot(aim[0] - muzzle[0], aim[1] - muzzle[1]);
    const ms = style === 'bullet' ? Math.max(140, dist / 1.4) : style === 'beam' ? 260 : Math.max(260, dist / 0.7);
    this.stage.effects.push(new Projectile(muzzle, aim, ms, style, style === 'beam' ? a.color : undefined));
    // Recoil: the arm kicks up and settles.
    const kick = [aimPt[0], aimPt[1] - 10];
    this.clock.tween(80, (t) => { if (a.reach.a) a.reach.a.pt = [aimPt[0] + (kick[0] - aimPt[0]) * t, aimPt[1] + (kick[1] - aimPt[1]) * t]; })
      .then(() => this.clock.tween(180, (t) => { if (a.reach.a) a.reach.a.pt = [kick[0] + (aimPt[0] - kick[0]) * t, kick[1] + (aimPt[1] - kick[1]) * t]; }));
    await this.clock.wait(ms);
    this.stage.effects.push(new Burst(aim[0], aim[1], style === 'beam' ? a.color : '#d1242f'));
    if (tgt?.kind === 'actor') {
      tgt.setPose('hit');
      const x0 = tgt.x, push = Math.sign(tgt.x - a.x || 1) * 14;
      await this.clock.tween(160, (t) => { tgt.x = x0 + push * t; }, ease.out);
    } else if (tgt) {
      const r0 = tgt.rot || 0;
      await this.clock.tween(220, (t) => { tgt.rot = r0 + Math.sin(t * Math.PI * 3) * 0.2 * (1 - t); });
    }
    await this.clock.wait(250);
    this.clearReach(a);
    a.setPose('stand');
  }

  // A stickman falls over and lies down; an object drops to the ground.
  async do_fall({ who, id, to, side }) {
    const t = this.thing(who || id);
    if (!t) return;
    const dest = to ? this.point(to) : null;
    if (t.kind === 'actor') {
      const dir = side === 'forward' ? t.facing : side === 'back' ? -t.facing : -t.facing;
      t.reach.a = null; t.reach.b = null;
      if (t.held) { const it = t.held; t.held = null; it.holder = null; it.rot = 0; it.flipY = false; it.x = t.x + dir * 50; it.y = t.y - 10; }
      t.setPose('hit');
      await this.clock.wait(140);
      const [x0, y0] = [t.x, t.y];
      const [x1, y1] = dest ? [dest[0], Math.max(dest[1], y0 - 200)] : [x0 + dir * 24, y0];
      await this.clock.tween(480, (k) => {
        t.bodyRot = dir * (Math.PI / 2) * k;
        t.x = lerp(x0, x1, k); t.y = lerp(y0, y1, k);
      }, ease.in);
      this.stage.effects.push(new Poof(t.x + dir * 50, t.y, '#8c959f', 20));
      // small bounce on landing
      await this.clock.tween(160, (k) => { t.bodyRot = dir * (Math.PI / 2) * (1 - 0.06 * Math.sin(k * Math.PI)); });
      t.setPose('down');
      await this.clock.wait(250);
      return;
    }
    // Objects: drop with gravity, spin a little, bounce once.
    t.alive = false;
    t.flap = 0;
    if (t.holder) { t.holder.held = null; this.clearReach(t.holder); t.holder = null; }
    const [x0, y0] = [t.x, t.y];
    const [x1, y1] = dest || [x0 + 30, 545];
    const spin = (x1 >= x0 ? 1 : -1) * Math.PI * 0.9;
    const r0 = t.rot || 0;
    await this.clock.tween(Math.max(350, Math.sqrt(Math.abs(y1 - y0)) * 38), (k) => {
      t.x = lerp(x0, x1, k); t.y = lerp(y0, y1, k * k); t.rot = r0 + spin * k;
    }, ease.linear);
    this.stage.effects.push(new Poof(t.x, t.y + 10, '#8c959f', 16));
    const yb = t.y;
    await this.clock.tween(220, (k) => { t.y = yb - Math.sin(k * Math.PI) * 10; });
  }

  async do_rise({ who }) {
    const a = this.actor(who);
    if (a) await this.rise(a);
  }

  // Move anything along a smooth path. path="x,y x,y ..." (or to=). Birds flap.
  async do_fly({ id, who, path, to, ms }) {
    const t = this.thing(id || who);
    if (!t) return;
    const pts = [[t.x, t.kind === 'actor' ? t.y : t.y], ...this.points(path ?? to)];
    if (pts.length < 2) return;
    // Catmull-Rom spline through the points, sampled with arc length.
    const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
    const samples = [];
    for (let i = 0; i < pts.length - 1; i++) {
      for (let s = 0; s < 16; s++) {
        const u = s / 16, p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
        const f = (a0, a1, a2, a3) => 0.5 * (2 * a1 + (-a0 + a2) * u + (2 * a0 - 5 * a1 + 4 * a2 - a3) * u * u + (-a0 + 3 * a1 - 3 * a2 + a3) * u * u * u);
        samples.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    samples.push(pts[pts.length - 1]);
    const cum = [0];
    for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i][0] - samples[i - 1][0], samples[i][1] - samples[i - 1][1]));
    const L = cum[cum.length - 1] || 1;
    const isActor = t.kind === 'actor';
    const flaps = !isActor && FLAPPERS.has(t.icon);
    const wasAlive = t.alive;
    t.alive = false; // the path drives it while flying
    if (isActor) { await this.rise(t); t.setPose('fly'); }
    let lastX = t.x;
    await this.clock.tween(ms ?? (L / (isActor ? 320 : 280)) * 1000, (k) => {
      const target = k * L;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < target) i++;
      const f = (target - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      t.x = lerp(samples[i - 1][0], samples[i][0], f);
      t.y = lerp(samples[i - 1][1], samples[i][1], f);
      if (Math.abs(t.x - lastX) > 0.5) {
        if (isActor) t.facing = t.x < lastX ? -1 : 1;
        else t.flipX = t.x < lastX;
      }
      lastX = t.x;
      if (flaps) t.flap = 0.01 + k * L / 9;
    }, ease.inOut);
    if (flaps) t.flap = 0;
    if (flaps && t.y < 430) t.alive = true;
    else t.alive = wasAlive && t.y < 430;
    if (isActor) t.setPose('stand');
  }

  // Distance ruler between two things: measure from=A to=B text="about 5 m"
  async do_measure({ id, from, to, text, offset }) {
    const a = this.point(from), b = this.point(to);
    if (!a || !b) return;
    const fa = this.thing(from), fb = this.thing(to);
    const foot = (t, p) => (t?.kind === 'actor' ? [t.x, t.y + 6] : p);
    const m = this.stage.addProp(new Measure({ id: id || `r${this.autoId++}`, from: foot(fa, a), to: foot(fb, b), text, offset: offset ?? 22 }));
    m.progress = 0;
    await this.clock.tween(600, (k) => { m.progress = k; }, ease.out);
  }

  // Freehand doodle: draw id=nest points="x,y x,y ..." [closed=1] [label]
  async do_draw({ id, points, closed, label, color }) {
    const pts = this.points(points);
    if (pts.length < 2) return;
    const d = this.stage.addProp(new Doodle({ id: id || `d${this.autoId++}`, points: pts, closed: !!closed, label, color: color && this.color(color) }));
    d.progress = 0;
    await this.clock.tween(300 + pts.length * 60, (k) => { d.progress = k; }, ease.inOut);
  }

  // "!" over the head plus a little jump.
  async do_shock({ who, id, text }) {
    // A whole sentence isn't a shock mark: show "!" and say it instead.
    if (text && String(text).length > 6) {
      await this.do_shock({ who, id, text: '!' });
      const a = this.stage.actors.get(who || id);
      if (a) await this.do_say({ who: a.id, text });
      return;
    }
    const t = this.thing(who || id);
    if (t && t.kind !== 'actor') {
      // An object gets the "!" and a little shake.
      this.stage.effects.push(new Exclaim(t, text || '!'));
      const r0 = t.rot || 0;
      await this.clock.tween(300, (k) => { t.rot = r0 + Math.sin(k * Math.PI * 4) * 0.15 * (1 - k); });
      return;
    }
    const a = this.actor(who);
    if (!a) return;
    this.stage.effects.push(new Exclaim(a, text || '!'));
    const prev = a.pose;
    a.setPose('surprised');
    await this.clock.tween(260, (k) => { a.yOff = -14 * Math.sin(k * Math.PI); });
    a.yOff = 0;
    await this.clock.wait(300);
    if (a.pose === 'surprised') a.setPose(prev === 'surprised' ? 'stand' : prev);
  }

  async do_shake({ ms, amp }) {
    this.stage.shake(ms ?? 300, amp ?? 5);
    await this.clock.wait(Math.min(ms ?? 300, 300));
  }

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
    // A weapon/tool gets slung on the back (see hold()); anything else is put down first.
    if (a.held && !a.held.aims) await this.do_drop({ who, at: [a.x + a.facing * 40, a.y - 20] });
    const side = a.x <= it.x ? -1 : 1;
    const spot = [it.x + side * (it.w / 2 + 26), it.y + 70];
    if (Math.hypot(spot[0] - a.x, spot[1] - a.y) > 8) await this.walkTo(a, spot);
    a.face(it.x);
    a.setPose(it.y > a.y - 45 ? 'crouch' : 'catch');
    await this.reachTo(a, [it.x, it.y], 220);
    if (it.kind === 'icon') {
      this.hold(a, it);
      a.reach.a = null;
      a.setPose('stand');
      await this.clock.wait(200);
      return;
    }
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
