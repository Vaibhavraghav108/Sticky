// Runs a lesson script: a list of small action steps such as
//   { "do": "spawn", "id": "dns", "at": [800, 480], "label": "DNS" }
// Each action is an async function; `together` runs steps in parallel.
// Unknown actions or missing ids are skipped with a warning, so a slightly
// wrong script from the AI never crashes the show.

import { ease, lerp } from './clock.js';
import { Stickman, POSES, MOODS } from './stickman.js';
import { Dust, Sparkle, SpeedTrail, Label, Title, Table, Box, Icon, Arrow, Mark, Bubble, Poof, Measure, Doodle, Flash, Projectile, Burst, Exclaim, ICON_KINDS } from './props.js';
import { findIcon, iconPolylines, FLAPPERS } from './iconlib.js';
import { ACCENTS, measure } from './sketch.js';
import { obstacles, findSpot, besidePoint, readPlacement, bubbleOffset, polyRects, cost } from './layout.js';

const NAMED_COLORS = {
  blue: ACCENTS[0], orange: ACCENTS[1], green: ACCENTS[2], purple: ACCENTS[3], red: ACCENTS[4], teal: ACCENTS[5],
};
const LESSON_START = [90, 540];
// Pacing (owner: "a little fast, the user can't keep up"): a short beat between
// steps and a pause after each scene title, so each change can sink in.
const STEP_GAP = 350;
const TITLE_PAUSE = 700;
// Held objects that point along the arm (and how big they are in the hand).
const AIMED = new Set(['pistol', 'rifle', 'sword', 'knife', 'bow', 'wand', 'hammer', 'axe', 'flashlight', 'torch', 'pencil', 'pen', 'brush', 'arrow_projectile']);
const HOLD_SCALE = { rifle: 0.9, sword: 0.75, bow: 0.7 };
// `spawn` makes a stickman (a person). If Claude spawns an animal or object
// ("spawn id=bird"), make that object instead: a bird should look like a bird.
// The opposite mistake: an icon of a person. People are stickmen, so they can act
// (think, cheer, walk). Prompt v10 runs showed Haiku writing `icon kind=person`.
const HUMAN = new Set(('person people man woman boy girl kid child baby student teacher doctor nurse ' +
  'patient user friend mom dad mother father farmer worker hunter police officer chef customer').split(' '));
const NON_HUMAN = new Set(('bird eagle crow sparrow pigeon duck parrot hawk dove owl chicken hen rooster ' +
  'dog puppy cat kitten fish shark whale dolphin horse cow pig sheep goat deer rabbit mouse rat lion tiger bear wolf fox ' +
  'elephant monkey snake frog turtle butterfly bee bug insect spider ant animal pet ' +
  'car bus truck train plane airplane jet helicopter rocket ship boat bike bicycle motorcycle drone ball balloon ' +
  'tree flower plant house home building tower bridge sun moon star cloud rain storm fire rock stone apple').split(' '));
const SIZE_WORDS = { tiny: 0.5, small: 0.7, medium: 1, normal: 1, big: 1.35, large: 1.4, huge: 1.8 };
// Short ids Claude uses for data cards it forgot to create (fly id=pk1) → readable text.
const CARD_WORDS = { pk: 'packet', pkt: 'packet', msg: 'message', req: 'request', res: 'response', resp: 'response', ans: 'answer', val: 'value', sig: 'signal', tok: 'token' };
const cardText = (id) => {
  const m = String(id || 'data').match(/^([a-z]+)[_-]?(\d*)$/i);
  if (!m) return String(id).replace(/[_-]+/g, ' ');
  const word = CARD_WORDS[m[1].toLowerCase()] || m[1];
  return m[2] ? `${word} ${m[2]}` : word;
};
// A list of ids or points: "a,b,c" | "a b c" | "x,y x,y" | ["a","b"].
const refList = (v) => {
  if (v == null || v === '') return [];
  if (Array.isArray(v)) return typeof v[0] === 'number' ? [v] : v;
  const s = String(v).trim();
  if (/[a-z]/i.test(s)) return s.split(/[\s,;]+/).filter(Boolean);
  return s.split(/[\s;]+/).filter(Boolean).map((t) => t.split(',').map(Number));
};

// Pose names Claude may invent → the closest real pose.
const POSE_ALIASES = {
  aim: 'point', aiming: 'point', look: 'point', show: 'point', present: 'explain', talk: 'explain', speak: 'explain',
  celebrate: 'cheer', happy: 'cheer', win: 'cheer', yay: 'cheer', sad: 'shrug', confused: 'shrug', unsure: 'shrug',
  idle: 'stand', rest: 'stand', normal: 'stand', scared: 'surprised', shocked: 'surprised', afraid: 'surprised',
  hello: 'wave', bye: 'wave', greet: 'wave', sit: 'crouch', kneel: 'crouch', duck: 'crouch', lie: 'down', lying: 'down', dead: 'down',
};
// "a=1; b=2" | "a:1, b:2" | "a -> 1 | b -> 2" | [[a,1],...] | [{key,value}]  →  [[a,1],[b,2]]
function parseRows(v) {
  if (Array.isArray(v)) return v.map((r) => Array.isArray(r) ? [r[0], r[1]] : [r?.key ?? r?.name ?? '', r?.value ?? '']);
  if (typeof v !== 'string' || !v.trim()) return [];
  let parts = v.split(/\s*[;|\n]\s*/).filter(Boolean);
  if (parts.length === 1 && (v.match(/=|:|->/g) || []).length > 1) parts = v.split(/\s*,\s*/).filter(Boolean);
  return parts.slice(0, 12).map((p) => {
    const m = p.match(/^(.*?)\s*(?:->|=>|=|:)\s*(.*)$/);
    return m ? [m[1].trim(), m[2].trim()] : [p.trim(), ''];
  });
}

const clampPt = ([x, y]) => [Math.max(20, Math.min(980, Number(x) || 0)), Math.max(30, Math.min(575, Number(y) || 0))];

export class Runner {
  constructor(stage) {
    this.stage = stage;
    this.clock = stage.clock;
    this.playing = false;
    this.colorIdx = 0;
    this.autoId = 0;
    this.onMissing = null; // (type, name) → report things the engine lacks
    // Scene memory: things cleared off the board, by id. If a later scene refers to
    // one, it pops back in, so scripts that assume an old scene is still there work.
    this.offstage = new Map();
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
          await this.clock.wait(STEP_GAP);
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
            if (this.betweenSteps) await this.betweenSteps(); // reader: doubts play here (never set by the overlay)
            await this.clock.wait(STEP_GAP);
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
    this.showBubble(a, b);
    b.shown = b.text.length;
    a.setPose('think');
    a.tapFoot = true;
    return b;
  }

  hideThinking(a, b) {
    this.stage.bubbles.delete(b);
    if (a.bubble === b) a.bubble = null;
    a.tapFoot = false;
    if (a.pose === 'think') a.setPose('stand');
  }

  // A quick remark without starting a lesson (e.g. "select some text first").
  async remark(text, pose = 'shrug') {
    if (this.playing) return;
    const me = this.main;
    const b = new Bubble(me, text);
    this.showBubble(me, b);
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
    const a = this.stage.actors.get(id || 'me') || this.revive(id);
    if (!a || a.kind !== 'actor') { console.warn('no actor', id); return null; }
    return a;
  }

  thing(ref) {
    if (typeof ref !== 'string') return null;
    return this.stage.get(ref) || this.revive(ref);
  }

  // Bring back something from an earlier scene (see `offstage`).
  revive(id) {
    const t = id && this.offstage.get(id);
    if (!t) return null;
    this.offstage.delete(id);
    if (t.kind === 'actor') {
      t.alpha = 1; t.scale = 0; t.held = null; t.bubble = null;
      t.reach.a = null; t.reach.b = null;
      [t.x, t.y] = this.freeActorSpot([t.x, t.y]);
      this.stage.addActor(t);
      this.stage.effects.push(new Poof(t.x, t.y - 58, t.color, 30));
      this.clock.tween(320, (k) => { t.scale = k; }, ease.backOut);
      return t;
    }
    t.holder = null; t.alpha = 0; t.progress = 1; t.alive = false;
    if (t.kind === 'icon') t.scale = 1;
    if (t.kind === 'box') t.items = [];
    this.place(t, { at: [t.x, t.y] });
    this.stage.addProp(t);
    this.clock.tween(250, (k) => { t.alpha = k; });
    return t;
  }

  // Clear the board but remember the things (icons, boxes, cards, helpers) so a
  // later scene can bring them back by id. Arrows, marks and titles just go.
  async clearBoard({ keep = [] } = {}) {
    const me = this.main;
    const keepSet = new Set(keep);
    this.lastPlaced = null;
    this.titleProp = null;
    this.zoomFrame = null;
    if (!keepSet.has(me.held)) me.held = null;
    this.clearReach(me);
    const props = [...this.stage.props.values()].filter((p) => !keepSet.has(p));
    const actors = [...this.stage.actors.values()].filter((a) => a !== me && !keepSet.has(a));
    for (const p of props) {
      if (['icon', 'box', 'label'].includes(p.kind) && !p.noBlock && p.id) this.offstage.set(p.id, p);
    }
    for (const a of actors) this.offstage.set(a.id, a);
    await Promise.all([
      ...props.map((p) => this.fadeRemove(p)),
      ...actors.map((a) => this.do_despawn({ id: a.id })),
    ]);
    for (const p of props) { p.holder = null; p.alpha = 1; }
  }

  // Centre of a thing, or a literal [x, y].
  point(ref) {
    if (Array.isArray(ref)) return clampPt(ref);
    const t = this.thing(ref);
    if (!t) return null;
    if (t.kind === 'actor') return [t.x, t.y - 58];
    const b = t.bodyBounds ? t.bodyBounds() : t.bounds();
    return [b.x + b.w / 2, b.y + b.h / 2];
  }

  // Point on a thing's edge facing `toward` (for arrow endpoints).
  edgePoint(ref, toward, gap = 8) {
    const c = this.point(ref);
    const t = this.thing(ref);
    if (!t) return c;
    const b = t.bodyBounds ? t.bodyBounds() : t.bounds();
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

  // ---- auto-layout (see layout.js) ----
  // Put a new prop where the step wants it (at=x,y | at=id | right=id | above=id
  // | near=id ...) or, with no position, after the last placed thing; then move it
  // to the nearest spot where it doesn't overlap anything already on stage.
  place(p, step) {
    const pl = readPlacement(step);
    const s0 = p.scale;
    p.scale = 1;
    p.x = 0; p.y = 0;
    const b = p.bounds();
    p.scale = s0;
    const off = [b.x + b.w / 2, b.y + b.h / 2]; // bounds centre relative to (x, y)
    let want = null, bias = null;
    if (pl.rel) {
      const ref = this.thing(pl.ref);
      if (ref) ({ pt: want, bias } = besidePoint(ref.bounds(), pl.rel, b.w, b.h));
      else console.warn('place: no such thing', pl.ref);
    } else if (pl.at != null) {
      const c = this.point(pl.at);
      if (c) want = Array.isArray(pl.at) ? [c[0] + off[0], c[1] + off[1]] : c;
    }
    if (!want) {
      // Flow: to the right of the last thing placed, else top-left of the board.
      const last = this.lastPlaced && this.stage.props.get(this.lastPlaced.id) === this.lastPlaced ? this.lastPlaced : null;
      if (last) {
        const lb = last.bounds();
        ({ pt: want, bias } = besidePoint(lb, 'right', b.w, b.h));
        // No room on the right: wrap to a new row, like text (inside the zoom frame if any).
        const zf = this.zoomFrame;
        const right = zf ? zf.x + zf.w - 15 : 970, left = zf ? zf.x + 30 : 80;
        if (want[0] + b.w / 2 > right) { want = [left + b.w / 2, lb.y + lb.h + 40 + b.h / 2]; bias = [1, 0]; }
      } else if (this.zoomFrame) want = [this.zoomFrame.x + 40 + b.w / 2, this.zoomFrame.y + 45 + b.h / 2];
      else want = [300, 150];
    }
    const c = findSpot(want, b.w, b.h, obstacles(this.stage, { exclude: [p, p.id] }), { bias });
    p.x = c[0] - off[0];
    p.y = c[1] - off[1];
    this.lastPlaced = p;
    return [p.x, p.y];
  }

  // Show a bubble where it covers the least (props, other actors, other bubbles).
  showBubble(a, b) {
    b.layout(this.stage.wrap);
    const obs = obstacles(this.stage, { exclude: [a, b, a.bubble], bubbles: true });
    b.offset = bubbleOffset(b.bw, b.bh, (off) => { b.offset = off; return b.bounds(); }, obs);
    a.bubble = b;
    this.stage.bubbles.add(b);
  }

  // A floor spot for a new stickman that isn't on top of another one.
  freeActorSpot([x, y]) {
    const others = [...this.stage.actors.values()];
    for (const dx of [0, 80, -80, 160, -160, 240, -240]) {
      const nx = Math.max(40, Math.min(960, x + dx));
      if (others.every((o) => Math.abs(o.x - nx) > 60 || Math.abs(o.y - y) > 50)) return [nx, y];
    }
    return [x, y];
  }

  // A loose card that came to rest on top of something slides to the nearest free spot,
  // so cards that land in the same place (three packets at a server) spread out.
  async settle(p) {
    if (!p || p.kind !== 'label' || p.holder || this.stage.props.get(p.id) !== p) return;
    for (const b of this.stage.props.values()) if (b.items?.includes(p)) return;
    const b = p.bounds();
    const obs = obstacles(this.stage, { exclude: [p, p.id] });
    if (!cost(b, obs, 6)) return;
    const c = findSpot([b.x + b.w / 2, b.y + b.h / 2], b.w, b.h, obs, { maxR: 200 });
    const [x0, y0] = [p.x, p.y], dx = c[0] - (b.x + b.w / 2), dy = c[1] - (b.y + b.h / 2);
    await this.clock.tween(220, (k) => { p.x = x0 + dx * k; p.y = y0 + dy * k; }, ease.out);
  }

  // A quick "bump" on something data passes through, so the eye follows the flow.
  pulse(t) {
    if (!t) return null;
    if (t.kind === 'actor') return this.clock.tween(240, (k) => { t.yOff = -10 * Math.sin(k * Math.PI); });
    const s0 = t.scale || 1;
    return this.clock.tween(280, (k) => { t.scale = s0 * (1 + 0.14 * Math.sin(k * Math.PI)); });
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
    const speed = (a.gait === 'run' ? 380 : 175) * (this.speedK || 1); // speedK: the reader's board is drawn small, so walk faster in stage units
    const stride = a.gait === 'run' ? 30 : 21;
    let px = x0, py = y0;
    // Anticipation: a tiny wind-up (lean back, knees bend) before moving off.
    if (dist > 40 && !a.held) {
      const prev = a.pose;
      a.setPose('ready');
      a.squish(0.08);
      await this.clock.wait(a.gait === 'run' ? 140 : 100);
      a.setPose(prev === 'ready' ? 'stand' : prev);
    }
    a.squish(-0.1); // stretch as it pushes off
    if (a.gait === 'run') this.stage.effects.push(new Dust(a.x, a.y, -a.facing, 3, 0.8));
    a.moving = true;
    await this.clock.tween((dist / speed) * 1000, (t) => {
      a.x = lerp(x0, dest[0], t);
      a.y = lerp(y0, dest[1], t);
      a.phase += Math.hypot(a.x - px, a.y - py) / stride;
      px = a.x; py = a.y;
    }, ease.linear);
    a.moving = false;
    // Arriving: a little squash (a skid and dust when running).
    a.squish(a.gait === 'run' ? 0.2 : 0.07);
    if (a.gait === 'run') this.stage.effects.push(new Dust(a.x + a.facing * 6, a.y, a.facing, 4, 0.8));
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
    a.mood = null;
    a.squish(0.15);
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
    this.lastPlaced = null;
    this.titleProp = null;
    this.zoomFrame = null;
    this.offstage.clear();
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
    me.yOff = 0;
    me.bodyRot = 0;
    me.mood = null;
    me.talking = false;
    me.tapFoot = false;
    await Promise.all([
      this.clock.tween(400, (t) => { stage.backdrop.alpha = 1 - t; }),
      this.walkTo(me, stage.homePoint(), { run: true }),
    ]);
    me.face(me.x - 10);
    me.setPose('stand');
  }

  // ================================================================= ACTIONS
  // Actors -----------------------------------------------------------------

  async do_spawn(step) {
    const { id, at, to, color, label } = step;
    if (!id || this.stage.actors.has(id)) return;
    this.offstage.delete(id);
    const noun = String(label || id).toLowerCase().replace(/[^a-z ]/g, '').trim().split(' ').pop();
    const nounS = noun.endsWith('s') ? noun.slice(0, -1) : noun;
    if (NON_HUMAN.has(noun) || NON_HUMAN.has(nounS)) {
      await this.do_icon({ ...step, id, kind: noun, label: label && label.toLowerCase() !== noun ? label : '', color });
      if (to) await this.do_fly({ id, path: [this.point(to)] });
      return;
    }
    let start = this.point(at) || [500, 500];
    const src = this.thing(at);
    if (src?.kind === 'actor') start = [src.x + src.facing * 30, src.y];
    else if (Array.isArray(at)) start = this.freeActorSpot(clampPt(at));
    const a = new Stickman({ id, x: start[0], y: start[1], color: this.color(color), label: label || '' });
    a.scale = 0;
    this.stage.addActor(a);
    this.stage.effects.push(new Poof(a.x, a.y - 58, a.color, 30));
    await this.clock.tween(380, (t) => { a.scale = t; }, ease.backOut);
    a.squish(0.25);
    this.stage.effects.push(new Dust(a.x, a.y, 0, 4, 0.7));
    a.setMood('happy', 1.2);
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
    a.squish(0.22);
    await this.clock.wait(150);
    a.setPose('jump');
    a.squish(-0.35); // stretch on take-off
    this.stage.effects.push(new Dust(a.x, a.y, 0, 4, 0.7));
    const h = 70 + dist * 0.25;
    await this.clock.tween(420 + dist * 0.6, (t) => {
      a.x = lerp(x0, dest[0], t);
      a.y = lerp(y0, dest[1], t);
      a.yOff = -h * 4 * t * (1 - t);
    }, ease.linear);
    a.yOff = 0;
    a.setPose('crouch');
    a.squish(0.4); // squash on landing
    this.stage.effects.push(new Dust(a.x, a.y, 0, 6, 1));
    await this.clock.wait(130);
    a.setPose('stand');
  }

  async do_face({ who, at }) {
    const a = this.actor(who);
    const p = this.point(at);
    if (a && p) a.face(p[0]);
  }

  async do_pose({ who, pose, at, ms, mood }) {
    const a = this.actor(who);
    if (!a) return;
    this.clearReach(a);
    // A mood word used as a pose ("pose=happy") sets the face instead.
    if (!POSES[pose] && MOODS.has(String(pose).toLowerCase())) { mood = String(pose).toLowerCase(); pose = a.pose; }
    pose = POSES[pose] ? pose : POSE_ALIASES[String(pose).toLowerCase()] || 'stand';
    if (pose !== 'down') await this.rise(a);
    a.setPose(pose);
    if (MOODS.has(mood)) a.setMood(mood, 3);
    if (pose === 'cheer') {
      a.squish(-0.25); // jump for joy
      const [hx, hy] = a.headPoint();
      this.stage.effects.push(new Sparkle(hx, hy - 10, { r: 40, n: 6 }));
    }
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
  async do_say({ who, text, ms, pose, mood }) {
    const a = this.actor(who);
    if (!a || !text) return;
    // The face matches the sentence: given mood=, or guessed from the punctuation.
    const t = String(text).trim();
    const m = MOODS.has(mood) ? mood : /!$/.test(t) ? 'happy' : /\?$/.test(t) ? 'curious' : null;
    if (m) a.setMood(m, Infinity);
    if (a.bubble) this.stage.bubbles.delete(a.bubble);
    const b = new Bubble(a, text);
    this.showBubble(a, b);
    const prevPose = a.pose;
    const autoPose = pose || (a.pose === 'stand' && !a.held ? 'explain' : null);
    if (autoPose) { this.clearReach(a); a.setPose(autoPose); }
    const len = String(text).length;
    a.talking = true;
    await this.clock.tween(len * 30, (t) => { b.shown = t * len; }, ease.linear);
    a.talking = false;
    // Long enough to read it twice at a child's pace.
    await this.clock.wait(ms ?? 1100 + len * 55);
    await this.clock.tween(160, (t) => { b.alpha = 1 - t; });
    this.stage.bubbles.delete(b);
    if (a.bubble === b) a.bubble = null;
    if (m && a.mood === m) a.setMood(m, 0.6); // let the look fade out shortly after
    if (autoPose && a.pose === autoPose) a.setPose(prevPose === autoPose ? 'stand' : prevPose);
  }

  async do_think(step) { return this.do_say({ ...step, pose: 'think' }); }

  // Props -------------------------------------------------------------------

  // Write text on stage letter by letter; if `who` is given, the stickman
  // walks over and its hand follows the pen.
  async do_write(step) {
    const { who, text, size, color } = step;
    const id = step.id || `t${this.autoId++}`;
    const lbl = new Label({ id, text, size, color: color && this.color(color) });
    const p = this.place(lbl, step);
    lbl.shown = 0;
    // Added now (not drawn yet) so the spot is reserved while the writer walks over.
    lbl.pending = true;
    this.stage.addProp(lbl);
    const a = who ? this.actor(who) : null;
    if (a) {
      const w = measure(lbl.text, lbl.size);
      await this.walkTo(a, [p[0] - w / 2 - 36, p[1] + 80]);
      a.face(p[0] + 1000);
      a.setPose('write');
    }
    lbl.pending = false;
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

  async do_text(step) {
    const { id, text, size, color } = step;
    const lbl = new Label({ id: id || `t${this.autoId++}`, text, size, color: color && this.color(color) });
    this.place(lbl, step);
    this.stage.addProp(lbl);
    await this.popIn(lbl);
  }

  // A value card. `holder` puts it straight into someone's hands; `in` drops it in a box.
  async do_token(step) {
    const { text, holder, in: inBox, color } = step;
    const id = step.id || `k${this.autoId++}`;
    // holder= a thing that isn't a person (holder=laptop): put the card next to it.
    if (holder && !this.stage.actors.has(holder) && this.thing(holder)) step = { ...step, near: holder, holder: undefined };
    const p = this.point(step.holder || inBox) || [500, 300];
    const tok = new Label({ id, text, x: p[0], y: p[1], chip: true, color: color && this.color(color) });
    const a = step.holder && this.actor(step.holder);
    const box = inBox && this.thing(inBox);
    if (!a && box?.kind !== 'box') this.place(tok, step);
    this.stage.addProp(tok);
    if (a) {
      // A new card replaces the one in hand (the question is used up, the answer appears).
      if (a.held && !a.held.aims) { const old = a.held; old.holder = null; this.fadeRemove(old, 180); }
      a.held = tok; tok.holder = a; tok.scale = 0.85;
      this.stage.effects.push(new Poof(p[0], p[1], a.color, 16));
      return;
    }
    if (box?.kind === 'box') this.putInBox(box, tok);
    await this.popIn(tok);
    if (box?.kind === 'box') this.arrangeBox(box); // popIn reset the card's size
  }

  async do_box(step) {
    const { id, w, h, label, value, who, color } = step;
    const box = new Box({ id: id || `b${this.autoId++}`, w, h, label, value, color: color && this.color(color) });
    const p = this.place(box, step);
    this.stage.addProp(box);
    box.progress = 0;
    const a = who && this.actor(who);
    if (a) { a.setPose('point'); a.face(p[0]); await this.reachTo(a, p, 150); }
    await this.clock.tween(550, (t) => { box.progress = t; }, ease.out);
    if (a) { this.clearReach(a); a.setPose('stand'); }
  }

  // Any noun works: our own icons first, then the 4,600-icon library; if nothing
  // matches, a labelled box stands in (and the miss is logged so we can add it).
  async do_icon(step) {
    let { id, kind, at, label, who, color, holder, size } = step;
    id = id || `i${this.autoId++}`;
    if (!holder && HUMAN.has(String(kind || '').toLowerCase().trim()) && !this.stage.actors.has(id)) {
      // Icon points are centres; a stickman's y is its feet.
      const pt = Array.isArray(at) ? [at[0], Math.min(560, at[1] + 55)] : (this.point(at) || undefined);
      return this.do_spawn({ id, at: pt, label: label || kind, color });
    }
    // An object placed *at* a stickman goes into their hand.
    if (!holder && typeof at === 'string' && this.stage.actors.has(at)) holder = at;
    if (typeof size === 'string') size = SIZE_WORDS[size.toLowerCase()] ?? (Number(size) || 1);
    size = Number(size) || 1;
    // Claude sometimes means pixels (size=60). Icons are ~80px at size 1.
    if (size > 4) size /= 80;
    size = Math.max(0.35, Math.min(2.2, size));
    const owner = holder && this.actor(holder);
    let p = owner ? [owner.x, owner.y - 60] : [500, 300];
    const spec = { id, kind, x: p[0], y: p[1], label, size, color: color && this.color(color) };
    if (!ICON_KINDS.includes(kind)) {
      const found = findIcon(kind);
      if (found) Object.assign(spec, { polys: iconPolylines(found.name, found.ds), name: found.name });
      else {
        this.onMissing?.('icon', kind);
        const text = label || String(kind || '?');
        return this.do_box({ ...step, id, label: '', value: text, w: Math.max(80, measure(text, 24) + 30), h: 56 });
      }
    }
    const ic = new Icon(spec);
    if (!owner) p = this.place(ic, step);
    this.stage.addProp(ic);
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
    this.stage.effects.push(new Poof(ic.x, ic.y, '#8c959f', 16 * (ic.scale || 1)));
    await this.clock.tween(800, (t) => { ic.progress = t; }, ease.inOut);
    if (a) { this.clearReach(a); a.setPose('stand'); }
  }

  async do_arrow({ id, from, to, label, bend, dashed, color }) {
    const c0 = this.point(from), c1 = this.point(to);
    if (!c0 || !c1) return;
    const p0 = this.edgePoint(from, c1), p1 = this.edgePoint(to, c0);
    id = id || `a${this.autoId++}`;
    const make = (b) => new Arrow({ id, from: p0, to: p1, label, bend: b, dashed, color: color && this.color(color) });
    // Auto-layout: bend the side that crosses fewer things, and put the label
    // in a free spot along the line.
    const obs = obstacles(this.stage, { exclude: [id, from, to] });
    const crossing = (a) => polyRects(a.pts.slice(3, -3), 6).reduce((s, r) => s + cost(r, obs, 2), 0);
    let ar;
    if (bend != null) ar = make(Math.max(-0.7, Math.min(0.7, Number(bend) || 0)));
    else {
      const opts = [0.15, -0.15, 0.3, -0.3, 0.5, -0.5, 0.7, -0.7].map((b) => {
        const a = make(b);
        return { a, c: crossing(a) + Math.abs(b) * 400 };
      });
      ar = opts.reduce((m, o) => (o.c < m.c ? o : m)).a;
    }
    if (label) {
      const [w, h] = ar.labelSize();
      const own = polyRects(ar.pts, 7).map((r) => ({ rect: r, weight: 1 }));
      let best = null, bestS = Infinity;
      for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78]) {
        const { p, n } = ar.at(t);
        const d = Math.abs(n[0]) * (w / 2) + Math.abs(n[1]) * (h / 2) + 5;
        for (const side of [1, -1]) {
          const c = [p[0] + n[0] * d * side, p[1] + n[1] * d * side];
          const s = cost(ar.labelRect(c), [...obs, ...own], 3) * 4 + Math.abs(t - 0.5) * 120 + (side < 0 ? 6 : 0);
          if (s < bestS) { bestS = s; best = c; }
        }
      }
      ar.labelPos = best;
    }
    this.stage.addProp(ar);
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
    this.stage.effects.push(new Sparkle(t.x, t.y, { r: 26, n: 4 }));
    await this.clock.tween(180, (k) => { t.alpha = 0.3 + 0.7 * k; });
  }

  // Magically move any prop.
  async do_move({ id, to, ms }) {
    const t = this.thing(id);
    const p = this.point(to);
    if (!t || !p || t.kind === 'actor') return;
    const [x0, y0] = [t.x, t.y];
    await this.clock.tween(ms ?? 500, (k) => { t.x = lerp(x0, p[0], k); t.y = lerp(y0, p[1], k); });
    await this.settle(t);
  }

  async do_remove({ id, ids }) {
    const list = ids || [id];
    await Promise.all(list.map((i) => {
      if (this.stage.actors.has(i)) return this.do_despawn({ id: i });
      const p = this.stage.props.get(i);
      if (!p) return null;
      if (p.holder) { p.holder.held = null; this.clearReach(p.holder); p.holder = null; }
      for (const b of this.stage.props.values()) if (b.items?.includes(p)) { b.items = b.items.filter((x) => x !== p); this.arrangeBox(b); }
      return this.fadeRemove(p);
    }));
  }

  async do_clear() {
    await this.wideShot();
    await this.clearBoard();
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
      t.setMood('ouch', Infinity);
      await this.clock.wait(140);
      const [x0, y0] = [t.x, t.y];
      const [x1, y1] = dest ? [dest[0], Math.max(dest[1], y0 - 200)] : [x0 + dir * 24, y0];
      await this.clock.tween(480, (k) => {
        t.bodyRot = dir * (Math.PI / 2) * k;
        t.x = lerp(x0, x1, k); t.y = lerp(y0, y1, k);
      }, ease.in);
      this.stage.effects.push(new Dust(t.x + dir * 50, t.y, 0, 6, 1));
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
  async do_fly({ id, who, path, to, ms, text }) {
    let t = this.thing(id || who);
    let route = this.points(path ?? to);
    if (!t && id && route.length) {
      // Claude flew something it never created (fly id=pk1): make a card for it.
      t = this.stage.addProp(new Label({ id, text: text || cardText(id), x: route[0][0], y: route[0][1], chip: true }));
      await this.popIn(t, 220);
      route = route.slice(1);
    }
    if (!t) return;
    const pts = [[t.x, t.y], ...route];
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
    else await this.settle(t);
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
    a.setMood('surprised', 1.5);
    a.squish(-0.3);
    await this.clock.tween(260, (k) => { a.yOff = -14 * Math.sin(k * Math.PI); });
    a.yOff = 0;
    await this.clock.wait(300);
    if (a.pose === 'surprised') a.setPose(prev === 'surprised' ? 'stand' : prev);
  }

  async do_shake({ ms, amp }) {
    this.stage.shake(ms ?? 300, amp ?? 5);
    await this.clock.wait(Math.min(ms ?? 300, 300));
  }

  // Scenes -------------------------------------------------------------------

  // Scene heading at the top: title text="1. Find the address". Replaces the last one.
  // table id rows="google.com=142.250.1.1; youtube.com=208.65.153.238" [head="name,number"] [from=book] [label]
  // A list to look things up in. With from=<thing> it opens out of that thing
  // (the phonebook opens and its pages become the table).
  async do_table(step) {
    const { label, from, color } = step;
    const rows = parseRows(step.rows ?? step.text);
    const head = typeof step.head === 'string' ? step.head.split(/\s*[,|/]\s*/).slice(0, 2) : null;
    const t = new Table({ id: step.id || `t${this.autoId++}`, rows, label, head: head?.length === 2 ? head : null, color: color && this.color(color) });
    const src = from && this.thing(from);
    if (src && !readPlacement(step).rel && step.at == null) step = { ...step, right: from };
    this.place(t, step);
    t.fromId = src ? src.id : null;
    this.stage.addProp(t);
    t.progress = 0;
    t.rowsShown = 0;
    if (src) {
      const [sx, sy] = this.point(from);
      const [tx, ty] = [t.x, t.y];
      this.pulse(src); // the book "opens"
      await this.clock.tween(550, (k) => { t.x = lerp(sx, tx, k); t.y = lerp(sy, ty, k); t.scale = 0.12 + 0.88 * k; t.progress = k; }, ease.out);
      t.x = tx; t.y = ty; t.scale = 1;
    } else {
      await this.clock.tween(500, (k) => { t.progress = k; }, ease.out);
    }
    await this.clock.tween(Math.max(200, rows.length * 220), (k) => { t.rowsShown = k * rows.length; }, ease.linear);
    t.rowsShown = rows.length;
  }

  // lookup who in=<table or the thing it came from> key=<what to find> [id=<card for the answer>] [value]
  // The finder walks over, points at each row in turn (misses fade), the match
  // lights up, and the answer appears as a card in their hand.
  async do_lookup(step) {
    const { who, key, value } = step;
    const ref = step.in || step.table || step.target || step.at;
    let t = this.thing(ref);
    if (t && t.kind !== 'table') {
      // lookup in=book with no table yet: open one out of the book.
      const opened = [...this.stage.props.values()].find((p) => p.kind === 'table' && p.fromId === t.id);
      if (opened) t = opened;
      else {
        await this.do_table({ id: `${t.id}_pages`, from: t.id, rows: [[key, value ?? '?']] });
        t = this.thing(`${t.id}_pages`);
      }
    }
    if (!t || t.kind !== 'table' || key == null) { console.warn('lookup: no table or key', ref, key); return; }
    const a = who && this.actor(who);
    if (a) {
      await this.walkTo(a, this.standPoint(a, t.id));
      a.face(t.x);
      a.setPose('point');
    }
    const norm = (x) => String(x).toLowerCase().replace(/\s+/g, ' ').trim();
    let hit = t.rows.findIndex((r) => norm(r[0]) === norm(key));
    if (hit < 0) hit = t.rows.findIndex((r) => norm(r[0]).includes(norm(key)) || norm(key).includes(norm(r[0])));
    if (hit < 0 && value != null) { t.addRow(key, value); t.rowsShown = t.rows.length; hit = t.rows.length - 1; }
    t.state = [];
    const last = hit < 0 ? t.rows.length - 1 : hit;
    const side = a && a.x < t.x ? -1 : 1;
    for (let i = 0; i <= last && !this.stopRequested; i++) {
      t.scan = i;
      if (a) await this.reachTo(a, t.rowPoint(i, side), 160);
      await this.clock.wait(i === hit ? 350 : 480);
      if (i !== hit) t.state[i] = 'miss';
    }
    t.scan = -1;
    if (a) this.clearReach(a);
    if (hit < 0) {
      if (a) await this.do_say({ who: a.id, text: `${key}? Not in here!`, pose: 'shrug' });
      return;
    }
    t.state[hit] = 'hit';
    const [hx, hy] = t.rowPoint(hit, 0);
    this.stage.effects.push(new Sparkle(hx, hy, { color: '#2da44e', r: t.w / 2 * t.scale, n: 6 }));
    if (a) { a.setMood('aha', 2.5); a.squish(-0.2); a.setPose('cheer'); await this.clock.wait(350); a.setPose('stand'); }
    const answer = t.rows[hit][1];
    if (answer && answer !== '?') {
      await this.do_token({ id: step.id || `${t.id}_answer`, text: answer, ...(a ? { holder: a.id } : { right: t.id }) });
    }
    await this.clock.wait(400);
  }

  async do_title({ text, id }) {
    if (!text) return;
    await this.wideShot();
    // A new title starts a new scene on a fresh board, even if the script forgot
    // to clear (Haiku never does). Things it needs again come back by id (revive).
    const old = this.titleProp && this.stage.props.get(this.titleProp.id) === this.titleProp ? this.titleProp : null;
    const used = [...this.stage.props.values()].some((p) => p !== old && p.alpha > 0.05)
      || [...this.stage.actors.values()].some((a) => a !== this.main);
    if (used && !this.inZoom) await this.clearBoard();
    else if (old) await this.fadeRemove(old, 200);
    const t = new Title({ id: id || `title${this.autoId++}`, text, x: 500, y: 40 });
    t.shown = 0;
    this.stage.addProp(t);
    this.titleProp = t;
    const len = t.text.length;
    await this.clock.tween(250 + len * 28, (k) => { t.shown = k * len; }, ease.linear);
    await this.clock.tween(300, (k) => { t.underT = k; }, ease.out);
    await this.clock.wait(TITLE_PAUSE);
  }

  // Camera: only when the script asks for it (owner: no automatic zooming).
  // closeup target [ids=a,b] [ms]  zoom in on a part to show it clearly; it stays
  // until `wide`, the next scene, or after ms.
  async do_closeup({ target, ids, ms }) {
    const { stage } = this;
    const list = [target, ...(typeof ids === 'string' ? ids.split(/[\s,]+/) : Array.isArray(ids) ? ids : [])];
    stage.focus.clear();
    stage.focusOn(list.filter((x) => typeof x === 'string' && this.thing(x)), 1e9);
    if (!stage.focus.size) return;
    stage.camGoal = null;
    stage.camOn = true;
    await this.clock.wait(1000); // the camera eases in
    if (ms) { await this.clock.wait(Number(ms) || 0); await this.wideShot(); }
  }

  async do_wide() { await this.wideShot(); }

  // mood who=me mood=happy|sad|surprised|confused|think|aha|ouch|curious  (face only)
  async do_mood({ who, mood, text, ms }) {
    const a = this.actor(who);
    const m = String(mood || text || '').toLowerCase();
    if (!a || !MOODS.has(m)) return;
    a.setMood(m, ms ? ms / 1000 : 3);
    if (m === 'aha') { const [hx, hy] = a.headPoint(); this.stage.effects.push(new Sparkle(hx, hy - 12, { r: 30 })); }
    if (m === 'surprised' || m === 'aha') a.squish(-0.18);
    await this.clock.wait(250);
  }

  async wideShot() {
    if (this.stage.camOn || !this.stage.camIdentity()) await this.stage.camHome(600);
  }

  // Data travelling through a chain: send item=pkt from=laptop via=router,isp to=server text="packet"
  // The card hops stop to stop; each stop bumps as it passes. If the item doesn't
  // exist yet it is created as a card (text= or a word made from its id).
  async do_send(step) {
    const { from, to, via, text, ms } = step;
    const itemId = step.item || step.id || `k${this.autoId++}`;
    let it = this.thing(itemId);
    const stops = [...refList(from), ...refList(via), ...refList(to)];
    const pts = stops.map((s) => this.point(s));
    if (pts.some((p) => !p)) console.warn('send: unknown stop in', stops.join(' '));
    const hops = stops.map((s, i) => ({ ref: s, pt: pts[i] })).filter((h) => h.pt);
    if (!hops.length) return;
    if (!it) {
      const start = from != null ? hops.shift().pt : (() => { const m = this.main; return [m.x + m.facing * 30, m.y - 70]; })();
      it = this.stage.addProp(new Label({ id: itemId, text: text || cardText(itemId), x: start[0], y: start[1], chip: true }));
      await this.popIn(it, 220);
    } else {
      if (text) it.text = String(text);
      this.takeOut(it);
      it.holder = null;
      if (from != null && hops.length > 1 && Math.hypot(it.x - hops[0].pt[0], it.y - hops[0].pt[1]) < 40) hops.shift();
    }
    it.scale = 1;
    it.chipT = 1;
    const speed = 380;
    for (let i = 0; i < hops.length; i++) {
      const h = hops[i];
      const last = i === hops.length - 1;
      const thing = this.thing(h.ref);
      const dest = last && thing?.kind === 'actor' ? thing.holdPoint(it.w) : h.pt;
      const [x0, y0] = [it.x, it.y];
      const d = Math.hypot(dest[0] - x0, dest[1] - y0);
      await this.clock.tween(ms ? ms / hops.length : Math.max(320, (d / speed) * 1000), (k) => {
        it.x = lerp(x0, dest[0], k);
        it.y = lerp(y0, dest[1], k) - Math.min(40, d * 0.12) * 4 * k * (1 - k);
      }, ease.inOut);
      this.pulse(thing);
      if (!last) await this.clock.wait(140);
    }
    const end = this.thing(hops[hops.length - 1].ref);
    if (end?.kind === 'actor') {
      if (end.held && end.held !== it) { const old = end.held; old.holder = null; this.fadeRemove(old, 150); }
      end.held = it;
      it.holder = end;
      it.scale = 0.85;
    } else if (end?.kind === 'box') {
      this.putInBox(end, it);
    } else {
      // Rest just below the last stop, not on top of it.
      const b = end ? end.bounds() : null;
      if (b) {
        const y1 = b.y + b.h + it.h / 2 + 6, [x0, y0] = [it.x, it.y];
        await this.clock.tween(200, (k) => { it.x = lerp(x0, b.x + b.w / 2, k); it.y = lerp(y0, y1, k); }, ease.out);
      }
      await this.settle(it);
    }
  }

  // Open up a component to show what's inside: zoom target=router [title="Inside the router"]
  // Everything else is cleared; the component shrinks to the top-left corner and a big
  // dashed frame (with magnifier lines) becomes the new board. Place the inner parts after it.
  async do_zoom({ target, title, text }) {
    const t = this.thing(target);
    if (!t) return;
    const name = title || text || `Inside: ${t.label || cardText(target)}`;
    const me = this.main;
    await this.wideShot();
    await this.clearBoard({ keep: [t, t.held] });
    if (me !== t) {
      me.held = null;
      this.clearReach(me);
      this.walkTo(me, LESSON_START).then(() => me.face(me.x + 10)); // out of the way of the frame
    }
    this.titleProp = null;
    this.lastPlaced = null;
    const frame = { x: 200, y: 140, w: 770, h: 390 };
    let corner;
    if (t.kind === 'actor') {
      await this.walkTo(t, [110, 300]);
      t.face(600);
      const b = t.bounds();
      corner = [b.x + b.w, b.y + 10, b.y + b.h - 10];
    } else {
      t.holder = null;
      const [x0, y0, s0] = [t.x, t.y, t.scale];
      const dest = [95, 230];
      await this.clock.tween(500, (k) => { t.x = lerp(x0, dest[0], k); t.y = lerp(y0, dest[1], k); t.scale = lerp(s0, 1.1, k); }, ease.inOut);
      const b = t.bounds();
      corner = [b.x + b.w, b.y + 6, b.y + b.h - 6];
    }
    const box = this.stage.addProp(new Box({ id: `zoom${this.autoId++}`, x: frame.x + frame.w / 2, y: frame.y + frame.h / 2, w: frame.w, h: frame.h, dashed: true, noBlock: true, color: '#8c959f' }));
    const l1 = this.stage.addProp(new Doodle({ id: `zl${this.autoId++}`, points: [[corner[0] + 4, corner[1]], [frame.x, frame.y]], dashed: true, noBlock: true, color: '#8c959f' }));
    const l2 = this.stage.addProp(new Doodle({ id: `zl${this.autoId++}`, points: [[corner[0] + 4, corner[2]], [frame.x, frame.y + frame.h]], dashed: true, noBlock: true, color: '#8c959f' }));
    box.progress = 0; l1.progress = 0; l2.progress = 0;
    await Promise.all([
      this.clock.tween(600, (k) => { box.progress = k; }, ease.out),
      this.clock.tween(400, (k) => { l1.progress = k; l2.progress = k; }, ease.out),
      (async () => { this.inZoom = true; await this.do_title({ text: name }); this.inZoom = false; })(),
    ]);
    // New things flow from the frame's top-left corner.
    this.zoomFrame = frame;
  }

  async do_together({ steps }) {
    await Promise.all((steps || []).map((s) => this.exec(s)));
  }

  // Interaction ---------------------------------------------------------------

  putInBox(box, item) {
    box.items = box.items.filter((x) => x !== item);
    // A box showing a value is a variable: a new value replaces the old one.
    // A plain container keeps everything (three packets in "your message").
    if (box.value !== '' && box.value != null) {
      for (const old of box.items) this.fadeRemove(old, 200);
      box.items = [];
    }
    box.items.push(item);
    if (!this.arrangeBox(box)) {
      const old = box.items.shift();
      this.fadeRemove(old, 200);
      this.arrangeBox(box);
    }
  }

  // Lay out the cards inside a box in rows, shrinking them to fit. Returns false
  // if they can't fit even when small.
  arrangeBox(box) {
    const items = box.items;
    if (!items.length) return true;
    const pad = 8, gap = 6, W = box.bw - pad * 2, H = box.bh - pad * 2;
    const rowsFor = (s) => {
      const rows = [[]];
      let x = 0;
      for (const it of items) {
        const w = it.w * s;
        if (x && x + w > W) { rows.push([]); x = 0; }
        rows[rows.length - 1].push(it);
        x += w + gap;
      }
      return rows;
    };
    let s = 1, rows = rowsFor(1);
    const height = (rs, k) => rs.reduce((h, r) => h + Math.max(...r.map((it) => it.h * k)), 0) + gap * (rs.length - 1);
    while ((height(rows, s) > H || rows.some((r) => r.reduce((w, it) => w + it.w * s, 0) + gap * (r.length - 1) > W)) && s > 0.5) {
      s -= 0.05;
      rows = rowsFor(s);
    }
    const fits = height(rows, s) <= H + 1;
    let y = box.y - height(rows, s) / 2;
    for (const r of rows) {
      const rh = Math.max(...r.map((it) => it.h * s));
      let x = box.x - (r.reduce((w, it) => w + it.w * s, 0) + gap * (r.length - 1)) / 2;
      for (const it of r) {
        it.scale = s;
        it.x = x + (it.w * s) / 2;
        it.y = y + rh / 2;
        x += it.w * s + gap;
      }
      y += rh + gap;
    }
    return fits;
  }

  // Taking a value out of a box leaves its answer written there (like a
  // returned value staying in the call's frame).
  takeOut(item) {
    for (const b of this.stage.props.values()) {
      if (b.items?.includes(item)) {
        b.items = b.items.filter((x) => x !== item);
        if (item.text != null && b.value !== '' && b.value != null) b.value = item.text;
        this.arrangeBox(b);
      }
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
    else await this.settle(it);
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
    a.squish(-0.15);
    a.held = null;
    it.holder = null;
    this.clearReach(a);
    const [x0, y0] = [it.x, it.y];
    const dist = Math.hypot(dest[0] - x0, dest[1] - y0);
    this.stage.effects.push(new SpeedTrail(it, (350 + dist * 0.75) / this.clock.speed));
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
      target.squish(0.2); // caught it!
      target.setMood('happy', 1.2);
      target.setPose('stand');
    } else if (target?.kind === 'box') {
      this.putInBox(target, it);
    } else {
      await this.settle(it);
    }
    a.setPose('stand');
  }
}
