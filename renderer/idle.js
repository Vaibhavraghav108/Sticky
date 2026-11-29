// Idle life: what the stickman does when nobody needs it (owner: "it should not stay idle,
// do some cute animation"). All local, 0 tokens, never watches the screen.
//
// The longer it is left alone, the more relaxed it gets:
//   ~20 s   small things: stretch, look around, scratch its head (and get an idea), yawn
//   ~1 min  a little act: sit and kick its legs, read a tiny book, doodle a heart in the air,
//           juggle, follow a butterfly, (mornings) a cup of coffee
//   ~5 min  yawns, sits down and falls asleep with a "Zzz" (sooner late at night)
// The mouse coming close wakes it up (surprised hop, then a wave).
//
// Rules: one short act at a time with rests in between; it stays at its home corner; nothing
// plays during a lesson, with the ask box or settings open, or while it's dragged. Any of those
// stops an act at once and cleans up its props. Mode (setting `idle`): lively | calm | still.

import { Sparkle, Poof } from './engine/props.js';
import { sketchPath, drawPaths, drawText, ACCENTS, INK } from './engine/sketch.js';
import { ease } from './engine/clock.js';
import { loadMoves, pickMove, playMove, findMove, pickKind } from './engine/moves.js';
import { Stickman } from './engine/stickman.js';
import { Dust } from './engine/props.js';
import { sound } from './sounds.js';
import { Campfire, House, Garden } from './scenery.js';
import { throwMe } from './throw.js';

const MODES = {
  // seconds: first small act, rest between acts, when bigger acts start, when it falls asleep
  lively: { first: 20, rest: [10, 22], medium: 60, sleep: 300, nightSleep: 150 },
  calm: { first: 45, rest: [35, 70], medium: 150, sleep: 420, nightSleep: 240 },
  still: null,
};
export const IDLE_MODES = Object.keys(MODES);

const ABORT = Symbol('idle-abort');
// Speed that fits a move's cycle (seconds) to a whole number of beats (1, 2, 4 or 8).
export const beatSpeed = (cycle, beat) => {
  const n = [1, 2, 4, 8].reduce((b, k) => (Math.abs(cycle / (k * beat) - 1) < Math.abs(cycle / (b * beat) - 1) ? k : b), 1);
  return Math.max(0.6, Math.min(1.6, cycle / (n * beat)));
};
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (weighted) => {
  const total = weighted.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [v, w] of weighted) { if ((r -= w) <= 0) return v; }
  return weighted[weighted.length - 1][0];
};

// --- little effects (stage.effects: update/draw/bounds/done) -------------------------------

// "z Z z" rising from a sleeping head. Slow enough for the idle frame rate (lowFps).
class Zzz {
  constructor(actor) { Object.assign(this, { a: actor, t: 0, done: false, lowFps: true, idle: true }); }
  update(dt) { this.t += dt; }
  head() { const [x, y] = this.a.headPoint(); return [x - this.a.facing * 6, y - 14]; }
  bounds() { const [x, y] = this.head(); return { x: x - 40, y: y - 80, w: 80, h: 92 }; }
  draw(ctx) {
    const [x, y] = this.head();
    for (let i = 0; i < 3; i++) {
      const k = ((this.t / 2.4) + i / 3) % 1; // each z rises and fades, one after another
      const size = 11 + k * 12;
      drawText(ctx, i % 2 ? 'Z' : 'z', x + Math.sin(k * 5 + i) * 6 - this.a.facing * k * 18, y - k * 62, { size, color: '#57606a', alpha: Math.sin(k * Math.PI) });
    }
  }
}

// Three coloured balls going round from hand to hand.
class Juggle {
  constructor(actor) { Object.assign(this, { a: actor, t: 0, done: false, idle: true, drop: 0 }); }
  update(dt) { this.t += dt; }
  balls() {
    const sk = this.a.skeleton();
    // Throw from just outside one hand to the other, so the balls make a real arc
    // (the hands are close together; straight hand to hand looked like a column).
    const mx = (sk.armA.hand[0] + sk.armB.hand[0]) / 2, my = (sk.armA.hand[1] + sk.armB.hand[1]) / 2;
    const h1 = [mx - 24, my], h2 = [mx + 24, my];
    return [0, 1, 2].map((i) => {
      const k = (this.t * 0.9 + i / 3) % 1;
      const fwd = Math.floor(this.t * 0.9 + i / 3) % 2 === 0; // the cascade alternates hands
      const [p, q] = fwd ? [h1, h2] : [h2, h1];
      const x = p[0] + (q[0] - p[0]) * k, y = p[1] + (q[1] - p[1]) * k - Math.sin(k * Math.PI) * 62;
      return [x, y, ACCENTS[i]];
    });
  }
  bounds() { const [x, y] = this.a.headPoint(); return { x: x - 60, y: y - 70, w: 120, h: 120 }; }
  draw(ctx) {
    for (const [x, y, c] of this.balls()) {
      ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = c; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.5;
      ctx.stroke(); ctx.fill();
    }
  }
}

// A heart (or star) drawn in the air with a finger; it fades when done.
const HEART = Array.from({ length: 40 }, (_, i) => {
  const t = (i / 39) * Math.PI * 2;
  return [16 * Math.sin(t) ** 3 * 1.5, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 1.5];
});
const STAR = Array.from({ length: 11 }, (_, i) => {
  const a = -Math.PI / 2 + (i / 10) * Math.PI * 2, r = i % 2 ? 11 : 26;
  return [Math.cos(a) * r, Math.sin(a) * r];
});
class AirDoodle {
  constructor(x, y, shape) {
    const raw = shape === 'star' ? STAR : HEART;
    this.raw = raw.map(([px, py]) => [x + px, y + py]);
    this.path = sketchPath(this.raw, 7, { wobble: 0.8, step: 6, closed: false });
    Object.assign(this, { x, y, progress: 0, alpha: 1, done: false, idle: true, color: shape === 'star' ? '#d4a72c' : '#c62f4a' });
  }
  update() {}
  tip() { const i = Math.min(this.raw.length - 1, Math.floor(this.progress * (this.raw.length - 1))); return this.raw[i]; }
  bounds() { return { x: this.x - 34, y: this.y - 34, w: 68, h: 66 }; }
  draw(ctx) {
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    drawPaths(ctx, [this.path], this.progress, { color: this.color, width: 2.6 });
    ctx.restore();
  }
}

// Steam curling up from a cup.
class Steam {
  constructor(cup) { Object.assign(this, { cup, t: 0, done: false, idle: true }); }
  update(dt) { this.t += dt; }
  bounds() { return { x: this.cup.x - 20, y: this.cup.y - 70, w: 40, h: 50 }; }
  draw(ctx) {
    ctx.save();
    ctx.strokeStyle = '#8c959f';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const k = ((this.t * 0.7) + i / 2) % 1;
      ctx.globalAlpha = Math.sin(k * Math.PI) * 0.8;
      ctx.beginPath();
      const x0 = this.cup.x - 5 + i * 9, y0 = this.cup.y - 28 - k * 16;
      for (let j = 0; j <= 8; j++) ctx.lineTo(x0 + Math.sin(j * 0.9 + this.t * 3 + i) * 3, y0 - j * 2.6);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// --- the controller --------------------------------------------------------------------------

export class Idle {
  // canAct(): true when nothing else needs the stickman (no lesson, ask box, drag…).
  constructor({ stage, me, runner, canAct, mode = 'lively', hour = null }) {
    Object.assign(this, { stage, me, runner, canAct, clock: stage.clock });
    this.mode = MODES[mode] !== undefined ? mode : 'lively';
    this.forcedHour = hour;
    this.tok = 0;          // bumps on every interrupt: an act with an old token stops
    this.acting = null;    // name of the act playing now
    this.asleep = false;
    this.lastPoke = performance.now();
    this.nextAt = 0;
    this.coffeeDay = null; // the morning coffee happens once per day
    this.timer = setInterval(() => this.tick(), 500);
  }

  setMode(mode) {
    if (MODES[mode] === undefined) return;
    this.mode = mode;
    if (mode === 'still') this.interrupt({ wake: true });
  }

  hour() { return this.forcedHour ?? new Date().getHours(); }
  get morning() { const h = this.hour(); return h >= 5 && h < 11; }
  get night() { const h = this.hour(); return h >= 22 || h < 5; }

  // Someone used the stickman (tap, ask, lesson, drag): start the idle clock again.
  poke() {
    this.lastPoke = performance.now();
    this.nextAt = 0;
  }

  // The mouse came close: a sleeping stickman wakes up.
  near() {
    this.lastPoke = performance.now();
    if (this.asleep) this.wake();
  }

  tick() {
    const cfg = MODES[this.mode];
    if (!cfg) return;
    if (!this.canAct()) {
      if (this.acting || this.asleep) this.interrupt();
      this.lastPoke = performance.now(); // the idle clock starts when it's free again
      return;
    }
    if (this.acting) return;
    // Music is playing (setting `music`): it dances, in time (act_music).
    if (this.music?.playing && !this.asleep) { this.run('music'); return; }
    const now = performance.now();
    const idleS = (now - this.lastPoke) / 1000;
    if (idleS < cfg.first || now < this.nextAt) return;
    const sleepAt = this.night ? cfg.nightSleep : cfg.sleep;
    if (idleS >= sleepAt) { this.run('sleep'); return; }
    this.run(this.choose(idleS >= cfg.medium));
  }

  choose(medium) {
    const day = new Date().toDateString();
    if (medium && this.morning && this.coffeeDay !== day) { this.coffeeDay = day; return 'coffee'; }
    // 'gesture' / 'move' = one of ~2,300 ready-made moves (renderer/engine/moves.js), so it
    // almost never does the same thing twice; our own acts stay in the mix.
    const small = [['stretch', 3], ['lookAround', 3], ['idea', 2], ['yawn', this.night ? 4 : 1], ['gesture', 6]];
    if (!medium) return pick(small);
    const idleMin = (performance.now() - this.lastPoke) / 60000;
    const bored = idleMin >= 2 ? 3 : 1;
    // Special tricks (setting `tricks`): rare, and never at night or in calm mode.
    const tricks = this.tricks && this.mode === 'lively' && !this.night ? 0.8 : 0;
    return pick([...small.map(([n, w]) => [n, w * 0.5]), ['sit', 3], ['read', 3], ['doodle', 2], ['juggle', 2], ['butterfly', 2], ['coffee', this.morning ? 2 : 0], ['move', 10],
      ['giant', tricks], ['rainbow', tricks], ['split', tricks], ['shrink', tricks],
      // Scenery (setting `scenery`): more likely the longer it's been left alone ("bored").
      ...(this.scenery ? [['campfire', bored], ['house', bored], ['garden', bored]] : []),
      // macOS: climbs onto a window (setting `climb`; the main process sends where windows are).
      ['climb', this.climb && this.windows?.length ? 4 : 0]]);
  }

  // Play one act. Returns when it finishes or is interrupted.
  async run(name) {
    const act = name.startsWith('kind:') ? (tok) => this.act_kind(name.slice(5), tok) : this[`act_${name}`];
    if (!act || this.acting) return;
    const tok = ++this.tok;
    this.acting = name;
    try {
      await act.call(this, tok);
    } catch (e) {
      if (e !== ABORT) console.warn('idle act failed:', name, e?.message || e);
    } finally {
      // An interrupted act may still have added a prop after the clean-up ran.
      if (tok !== this.tok) this.cleanProps();
      if (tok === this.tok) {
        this.acting = null;
        const cfg = MODES[this.mode];
        if (cfg) this.nextAt = performance.now() + rand(...cfg.rest) * 1000;
      }
    }
  }

  // Stop whatever is playing right now and put everything back.
  interrupt({ wake = false } = {}) {
    if (!this.acting && !this.asleep) return;
    this.tok++;
    this.acting = null;
    this.asleep = false;
    this.wakeUp?.(); // a sleeping act ends (its step sees the new token)
    this.cleanProps();
    const me = this.me;
    me.stopMove?.();
    me.alpha = 1; // inside the little house
    // A trick in progress: back to normal size and colour at once.
    me.scale = 1;
    if (this.baseColor) { me.color = this.baseColor; this.baseColor = null; }
    me.kick = me.doze = me.calm = false;
    if (me.pose === 'perch') me.y = this.stage.homePoint()[1]; // was sitting on a window: back on the floor
    if (me.mood === 'sleep' || me.mood === 'sleepy' || me.mood === 'yawn') me.mood = null;
    if (!this.runner.playing) {
      this.runner.clearReach(me);
      me.yOff = 0;
      if (me.pose !== 'dangle' && me.pose !== 'think') me.setPose('stand');
    }
    if (wake) this.poke();
  }

  cleanProps() {
    const { stage, me } = this;
    for (const [id, p] of [...stage.props]) {
      if (!id.startsWith('idle-')) continue;
      if (p.holder) { p.holder.held = null; this.runner.clearReach(p.holder); p.holder = null; }
      stage.props.delete(id);
      this.runner.offstage?.delete(id);
    }
    if (me.held?.id?.startsWith?.('idle-')) me.held = null;
    for (const id of [...stage.actors.keys()]) if (id.startsWith('idle-')) stage.actors.delete(id); // split-in-three clones
    for (const e of stage.effects) if (e.idle) e.done = true;
  }

  // --- helpers for acts: every await checks the token, so an interrupt stops the act -------
  async step(p, tok) { const r = await p; if (tok !== this.tok) throw ABORT; return r; }
  wait(ms, tok) { return this.step(this.clock.wait(ms), tok); }
  tween(ms, fn, e, tok) { return this.step(this.clock.tween(ms, (k) => { if (tok === this.tok) fn(k); }, e), tok); }
  hop(tok, h = 10) { return this.tween(280, (k) => { this.me.yOff = -h * Math.sin(k * Math.PI); }, ease.linear, tok).then(() => { this.me.yOff = 0; }); }
  home() { return this.stage.homePoint(); }
  async goHome(tok) {
    const [hx, hy] = this.home();
    if (Math.hypot(this.me.x - hx, this.me.y - hy) > 4) await this.step(this.runner.walkTo(this.me, [hx, hy]), tok);
    this.me.face(this.me.x - 10);
  }
  async holdIcon(id, kind, tok) {
    await this.step(this.runner.do_icon({ id, kind, holder: 'me', size: kind === 'book' ? 0.42 : 0.55 }), tok);
    return this.stage.props.get(id);
  }
  async dropIcon(id, tok) {
    const p = this.stage.props.get(id);
    if (!p) return;
    if (p.holder) { p.holder.held = null; this.runner.clearReach(p.holder); p.holder = null; }
    this.stage.effects.push(new Poof(p.x, p.y, '#8c959f', 12));
    await this.step(this.runner.fadeRemove(p, 220), tok);
  }

  // A friend (renderer/friends.js) wants ours for a two-player move. Runs fn(alive) like an act:
  // only when ours is free, and anything that interrupts an act interrupts this too (alive()
  // turns false, its move stops). Returns false if ours wasn't free.
  async borrow(fn) {
    if (this.acting || this.asleep || !this.canAct()) return false;
    const tok = ++this.tok;
    this.acting = 'friend';
    try { await fn(() => tok === this.tok); } catch (e) { if (e !== ABORT) console.warn('friend duo failed:', e?.message || e); }
    finally {
      if (tok === this.tok) {
        this.acting = null;
        const cfg = MODES[this.mode];
        if (cfg) this.nextAt = performance.now() + rand(...cfg.rest) * 1000;
        this.goHome(tok).catch(() => {});
      }
    }
    return true;
  }

  // --- ready-made moves -----------------------------------------------------------------------
  // A small one (a gesture or a feeling) after ~20 s; later anything: dances, acrobatics, sport,
  // daily life, a bit of shadow boxing. Calm mode and late nights: no big acrobatics or dances.
  async playReady(weights, tok, kinds = null) {
    await this.step(loadMoves(), tok);
    this.recent ||= [];
    let m = null;
    // Sometimes one with a prop (sword, ball, laser, bow, rope…): they're the most fun to watch,
    // and among 1,400 dances they'd hardly ever come up by chance.
    const pickOne = () => (kinds && Math.random() < 0.4 ? pickKind(kinds[Math.floor(Math.random() * kinds.length)], { exclude: this.recent }) : pickMove(weights, { maxSeconds: 8 }));
    for (let i = 0; i < 6 && (!m || this.recent.includes(m.n)); i++) m = pickOne();
    if (!m) return;
    this.recent = [m.n, ...this.recent].slice(0, 40);
    // Face the screen, not the edge: lying-down and acrobatic moves reach out in front.
    this.me.face(this.me.x - 10);
    if (this.me.pose !== 'stand') this.me.setPose('stand');
    await this.step(playMove(this.me, m, { loops: Math.min(m.t || 1, Math.max(1, Math.round(5 / m.d))) }), tok);
    await this.wait(300, tok);
  }
  act_gesture(tok) { return this.playReady({ gesture: 3, emotion: 2 }, tok); }
  act_move(tok) {
    const quiet = this.mode === 'calm' || this.night;
    return this.playReady({ dance: quiet ? 0.5 : 2.5, acrobatic: quiet ? 0.3 : 1.5, sport: 1, daily: 2, gesture: 1.5, emotion: 1.5, fight: quiet ? 0 : 0.5 }, tok,
      quiet ? ['ball', 'sports'] : ['sword', 'ball', 'laser', 'archery', 'sports', 'martial']);
  }

  // --- special tricks (setting `tricks`, ideas from Mascotte Stickman) ------------------------
  // Turns giant and stomps across the screen (friends run away), then shrinks back.
  async act_giant(tok) {
    const me = this.me;
    me.face(me.x - 10);
    me.setMood('happy', 3);
    sound('grow');
    await this.tween(900, (k) => { me.scale = 1 + 2.1 * k; }, ease.softBack, tok);
    this.onGiant?.(me.x);
    for (let i = 0; i < 3; i++) {
      await this.step(this.runner.walkTo(me, [me.x - 70, me.y]), tok);
      this.stage.shake(220, 5);
      this.stage.effects.push(new Dust(me.x, me.y, 0, 6, 1.6));
      sound('coup');
      await this.wait(250, tok);
    }
    me.setPose('cheer');
    await this.wait(800, tok);
    me.setPose('stand');
    sound('shrink');
    await this.tween(700, (k) => { me.scale = 3.1 - 2.1 * k; }, ease.smooth, tok);
    me.scale = 1;
    await this.goHome(tok);
  }

  // Shrinks and scurries about, then pops back to its size.
  async act_shrink(tok) {
    const me = this.me;
    sound('shrink');
    await this.tween(500, (k) => { me.scale = 1 - 0.65 * k; }, ease.smooth, tok);
    me.setMood('happy', 4);
    for (const dx of [-90, 60, -40, 70]) await this.step(this.runner.walkTo(me, [me.x + dx, me.y], { run: true }), tok);
    sound('grow');
    await this.tween(400, (k) => { me.scale = 0.35 + 0.65 * k; }, ease.softBack, tok);
    me.scale = 1;
    await this.goHome(tok);
  }

  // Rainbow: its colour cycles for a few seconds while it does a happy move.
  async act_rainbow(tok) {
    const me = this.me;
    this.baseColor = me.color;
    sound('tada');
    await this.step(loadMoves(), tok);
    const m = findMove('joy') || pickMove({ dance: 1 });
    const t = this.tween(5000, (k) => { me.color = `hsl(${Math.round(k * 720) % 360}, 80%, 45%)`; }, ease.linear, tok);
    if (m) playMove(me, m, { loops: 2 });
    await t;
    me.color = this.baseColor;
    this.baseColor = null;
    me.stopMove();
  }

  // Splits into three: two copies pop out beside it, all three dance the same dance, then
  // the copies run back into it.
  async act_split(tok) {
    const me = this.me, { stage } = this;
    await this.step(loadMoves(), tok);
    const m = pickMove({ dance: 1 }, { maxSeconds: 5 });
    if (!m) return;
    sound('poof');
    const clones = [-70, 70].map((dx, i) => {
      const c = new Stickman({ id: `idle-clone${i}`, x: me.x, y: me.y, color: me.color });
      c.alpha = 0.85;
      c.facing = c.facingVis = me.facing;
      stage.addActor(c);
      return [c, dx];
    });
    me.squish(0.3);
    await Promise.all(clones.map(([c, dx]) => this.step(this.runner.walkTo(c, [me.x + dx, me.y], { run: true }), tok)));
    await this.step(Promise.all([me, ...clones.map(([c]) => c)].map((a) => playMove(a, m, { loops: Math.max(1, Math.round(3 / m.d)) }))), tok);
    await Promise.all(clones.map(([c]) => this.step(this.runner.walkTo(c, [me.x, me.y], { run: true }), tok)));
    for (const [c] of clones) stage.actors.delete(c.id);
    sound('poof');
    me.squish(0.3);
  }

  // Right-click → "Show me something fun" → a category: three moves of it in a row.
  showKind(kind) {
    this.interrupt();
    return this.run(`kind:${kind}`);
  }

  async act_kind(kind, tok) {
    const me = this.me;
    await this.step(loadMoves(), tok);
    me.face(me.x - 10);
    const done = [];
    for (let i = 0; i < 3; i++) {
      const m = pickKind(kind, { exclude: done });
      if (!m) break;
      done.push(m.n);
      sound(m.o === 'rayon' || m.o === 'boule' ? 'zap' : m.f === 'fight' || m.o === 'epee' ? 'swish' : 'pop');
      await this.step(playMove(me, m, { loops: Math.min(m.t || 1, Math.max(1, Math.round(3 / m.d))) }), tok);
      await this.wait(250, tok);
    }
    await this.goHome(tok);
  }

  // --- climbing windows (macOS) -------------------------------------------------------------
  // The visible stretches of a window's top edge (windows are listed front to back; a window in
  // front that crosses the edge hides that part). Screen px of the overlay window.
  edgeSpans(i) {
    const W = this.windows || [], w = W[i];
    if (!w || w.y < 110 || w.y > window.innerHeight - 60) return [];
    let spans = [[Math.max(w.x + 20, 20), Math.min(w.x + w.w - 20, window.innerWidth - 20)]];
    for (let j = 0; j < i; j++) {
      const o = W[j];
      if (o.y > w.y - 2 || o.y + o.h < w.y) continue;
      spans = spans.flatMap(([a, b]) => [[a, Math.min(b, o.x)], [Math.max(a, o.x + o.w), b]]).filter(([a, b]) => b - a > 1);
    }
    return spans.filter(([a, b]) => b - a >= 70);
  }
  async act_climb(tok) {
    const me = this.me, { stage } = this;
    const options = (this.windows || []).flatMap((w, i) => this.edgeSpans(i).map((sp) => ({ w, sp })));
    if (!options.length) return;
    const { w, sp } = options[Math.floor(Math.random() * options.length)];
    const sx = sp[0] + (sp[1] - sp[0]) * (0.3 + Math.random() * 0.4);
    const [x, top] = stage.toStage(sx, w.y);
    const floor = stage.homePoint()[1];
    const LEG = 28; // sitting: the feet hang this far below the hips (the edge)
    await this.step(this.runner.walkTo(me, [x, floor], { run: Math.abs(me.x - x) > 260 }), tok);
    me.setPose('jump');
    me.squish(0.3);
    sound('saut');
    const y0 = me.y, y1 = top + LEG;
    await this.tween(650, (k) => { me.y = y0 + (y1 - y0) * k - Math.sin(k * Math.PI) * 60; }, ease.smooth, tok);
    me.setPose('perch');
    me.face(x < stage.toStage(window.innerWidth / 2, 0)[0] ? x + 10 : x - 10);
    me.setMood('happy', 2);
    me.calm = true;
    // Sits there a while: legs kick now and then; rides along when the window moves; falls
    // off (ragdoll) when the window closes, gets covered or leaves the screen.
    const id = w.id;
    let last = { ...w };
    for (let t = 0; t < 30000; t += 300) {
      await this.wait(300, tok);
      const i = (this.windows || []).findIndex((o) => o.id === id);
      const cur = this.windows?.[i];
      const [mx] = [me.x * stage.s + stage.ox];
      const onEdge = cur && this.edgeSpans(i).some(([a, b]) => mx >= a - 10 && mx <= b + 10);
      if (!onEdge) {
        me.calm = false;
        me.setPose('surprised');
        await this.step(throwMe({ stage, me, vx: 0, vy: -150, gentle: true }), tok);
        return;
      }
      if (cur.x !== last.x || cur.y !== last.y) {
        me.x += (cur.x - last.x) / stage.s;
        me.y = stage.toStage(0, cur.y)[1] + LEG;
        last = { ...cur };
      }
      me.kick = (t % 6000) < 2400;
    }
    me.kick = false;
    me.calm = false;
    // Hop down and go home.
    me.setPose('jump');
    sound('saut');
    const ya = me.y;
    await this.tween(500, (k) => { me.y = ya + (floor - ya) * k * k; }, ease.linear, tok);
    me.y = floor;
    me.squish(0.3);
    me.setPose('stand');
    await this.goHome(tok);
  }

  // --- dancing to music (brain/music.js finds the beat) ---------------------------------------
  // A dance's cycle is stretched to 1, 2, 4 or 8 beats, so the moves land on the beat.
  async act_music(tok) {
    const me = this.me;
    await this.step(loadMoves(), tok);
    me.face(me.x - 10);
    me.setMood('happy', 60);
    while (this.music?.playing) {
      const m = pickMove({ dance: 1 }, { maxSeconds: 6 });
      if (!m) break;
      const speed = beatSpeed(m.d, this.music.beat);
      await this.step(playMove(me, m, { speed, loops: Math.max(1, Math.round(8 / (m.d / speed))) }), tok);
    }
    me.setMood('happy', 2);
  }

  // --- scenery for when you're bored (renderer/scenery.js) ---------------------------------
  // A campfire: it sits beside it and roasts a marshmallow.
  async act_campfire(tok) {
    const me = this.me;
    const fire = new Campfire(me.x - 70, me.y);
    this.stage.effects.push(fire);
    await this.tween(500, (k) => { fire.alpha = k; }, ease.smooth, tok);
    sound('poof');
    me.face(fire.x);
    me.setPose('sit');
    me.calm = true;
    me.setMood('happy', 14);
    fire.roast = me;
    fire.roastT = 0;
    for (let i = 0; i < 24; i++) { await this.wait(500, tok); fire.roastT += 0.5; }
    fire.roast = null;
    me.calm = false;
    me.setPose('stand');
    await this.tween(600, (k) => { fire.alpha = 1 - k; }, ease.smooth, tok);
    fire.done = true;
  }

  // A little house draws itself; it goes inside (the window lights up), comes out, waves.
  async act_house(tok) {
    const me = this.me;
    const house = new House(me.x - 150, me.y);
    this.stage.effects.push(house);
    await this.tween(1600, (k) => { house.progress = k; }, ease.smooth, tok);
    await this.step(this.runner.walkTo(me, house.door()), tok);
    await this.tween(300, (k) => { me.alpha = 1 - k; }, ease.smooth, tok);
    house.inside = true;
    await this.wait(5000, tok);
    house.inside = false;
    await this.tween(300, (k) => { me.alpha = k; }, ease.smooth, tok);
    me.setPose('wave');
    await this.wait(900, tok);
    me.setPose('stand');
    await this.goHome(tok);
    await this.tween(900, (k) => { house.progress = 1 - k; }, ease.smooth, tok);
    house.done = true;
  }

  // A hill, a tree growing, flowers popping up; it watches, pleased, then it fades.
  async act_garden(tok) {
    const me = this.me;
    const g = new Garden(me.x - 190, me.y);
    this.stage.effects.push(g);
    me.face(g.x);
    await this.tween(1200, (k) => { g.progress = k; }, ease.smooth, tok);
    me.setPose('explain');
    sound('grow');
    await this.tween(3000, (k) => { g.grow = k * 1.3; }, ease.smooth, tok);
    me.setPose('stand');
    me.setMood('happy', 3);
    await this.wait(15000, tok);
    await this.tween(1000, (k) => { g.alpha = 1 - k; }, ease.smooth, tok);
    g.done = true;
  }

  // --- small acts (~20 s) ---------------------------------------------------------------------
  async act_stretch(tok) {
    const me = this.me;
    me.setPose('ready'); me.squish(0.3);
    await this.wait(260, tok);
    me.setPose('stretch'); me.squish(-0.55);
    await this.wait(1500, tok);
    me.setPose('stand'); me.squish(0.35); me.setMood('happy', 1.4);
    await this.wait(900, tok);
  }

  async act_lookAround(tok) {
    const me = this.me;
    const [hx, hy] = me.headPoint();
    me.face(me.x - 10); me.watchPoint([hx - 300, hy - 40], 1.3); me.setMood('curious', 1.2);
    await this.wait(1300, tok);
    me.face(me.x + 10); me.watchPoint([hx + 300, hy - 20], 1.2);
    await this.wait(1200, tok);
    me.face(me.x - 10); me.watchPoint([hx - 40, hy + 200], 1); // and at its feet
    await this.wait(900, tok);
  }

  async act_idea(tok) {
    const me = this.me;
    me.setPose('scratch');
    await this.wait(1500, tok);
    me.setPose('think');
    await this.wait(1300, tok);
    me.setPose('raise'); me.setMood('aha', 1.6); me.squish(-0.4);
    const [hx, hy] = me.headPoint();
    this.stage.effects.push(Object.assign(new Sparkle(hx, hy - 34, { n: 5, r: 18 }), { idle: true }));
    await this.hop(tok);
    await this.wait(700, tok);
    me.setPose('stand');
  }

  async act_yawn(tok) {
    const me = this.me;
    me.setPose('yawn'); me.squish(-0.3);
    await this.wait(1700, tok);
    me.setPose('stand'); me.setMood('sleepy', 2.2); me.squish(0.2);
    await this.wait(2200, tok);
  }

  // --- medium acts (~1 min) -------------------------------------------------------------------
  async act_sit(tok) {
    const me = this.me;
    me.setPose('crouch');
    await this.wait(250, tok);
    me.setPose('sit'); me.calm = true; me.squish(0.3);
    await this.wait(600, tok);
    me.kick = true; me.setMood('happy', 6);
    await this.wait(rand(5000, 7000), tok);
    me.kick = false; me.calm = false;
    me.setPose('crouch');
    await this.wait(250, tok);
    me.setPose('stand'); me.squish(-0.3);
    await this.wait(500, tok);
  }

  async act_read(tok) {
    const me = this.me;
    me.setPose('crouch');
    await this.wait(250, tok);
    me.setPose('read'); me.calm = true;
    const book = await this.holdIcon('idle-book', 'book', tok);
    me.setMood('curious', 9);
    for (let i = 0; i < 3; i++) {
      await this.wait(2400, tok);
      // turn a page: the book gives a little flip
      if (book) await this.tween(260, (k) => { book.scale = 1 - 0.25 * Math.sin(k * Math.PI); }, ease.linear, tok);
    }
    me.setMood('happy', 1.5);
    await this.dropIcon('idle-book', tok);
    me.calm = false;
    me.setPose('stand'); me.squish(-0.3);
    await this.wait(500, tok);
  }

  async act_doodle(tok) {
    const me = this.me;
    const shape = Math.random() < 0.6 ? 'heart' : 'star';
    const [hx, hy] = me.headPoint();
    const d = new AirDoodle(hx + me.facing * 62, hy - 6, shape);
    this.stage.effects.push(d);
    me.setPose('point');
    await this.tween(2200, (k) => {
      d.progress = k;
      me.reach.a = { pt: d.tip(), w: Math.min(1, k * 6) };
    }, ease.inOut, tok);
    this.runner.clearReach(me);
    me.setPose('thumbsup'); me.setMood('happy', 1.6); me.squish(0.3);
    await this.wait(1400, tok);
    await this.tween(500, (k) => { d.alpha = 1 - k; }, ease.linear, tok);
    d.done = true;
    me.setPose('stand');
  }

  async act_juggle(tok) {
    const me = this.me;
    me.setPose('juggle');
    const j = new Juggle(me);
    this.stage.effects.push(j);
    await this.wait(rand(3800, 5000), tok);
    j.done = true;
    me.setPose('catch'); me.squish(0.3);
    await this.wait(400, tok);
    me.setPose('cheer'); me.setMood('happy', 1.4);
    const [hx, hy] = me.headPoint();
    this.stage.effects.push(Object.assign(new Sparkle(hx, hy - 20, { n: 5, r: 24 }), { idle: true }));
    await this.wait(900, tok);
    me.setPose('stand');
  }

  async act_butterfly(tok) {
    const me = this.me;
    const [hx, hy] = me.headPoint();
    const start = [hx - 260, hy - 120];
    await this.step(this.runner.do_icon({ id: 'idle-bfly', kind: 'butterfly', at: start, size: 0.45, noPlace: true }), tok);
    const b = this.stage.props.get('idle-bfly');
    if (!b) return;
    b.alive = false;
    me.setMood('surprised', 1); me.setPose('surprised');
    // It flutters in toward the stickman's head…
    let last = b.x;
    const path = (k, from, to, wig) => {
      b.x = from[0] + (to[0] - from[0]) * k;
      b.y = from[1] + (to[1] - from[1]) * k + Math.sin(k * Math.PI * 4) * wig;
      b.flipX = b.x < last; last = b.x;
      b.flap = 0.01 + k * 40;
      me.watchPoint([b.x, b.y], 1);
    };
    const near = [hx - 30, hy - 34];
    await this.tween(2200, (k) => path(k, start, near, 18), ease.inOut, tok);
    me.setPose('stand'); me.setMood('happy', 3);
    await this.wait(700, tok);
    // …then it flies off to the left and the stickman follows a few steps.
    const away = [hx - 340, hy - 150];
    const chase = this.runner.walkTo(me, [me.x - 90, me.y]);
    await this.tween(2600, (k) => path(k, near, away, 24), ease.inOut, tok);
    await this.step(chase, tok);
    me.setPose('wave');
    await this.tween(400, (k) => { b.alpha = 1 - k; }, ease.linear, tok);
    this.stage.props.delete('idle-bfly');
    await this.wait(700, tok);
    me.setPose('stand');
    await this.goHome(tok);
  }

  async act_coffee(tok) {
    const me = this.me;
    const cup = await this.holdIcon('idle-cup', 'coffee', tok);
    const steam = cup && new Steam(cup);
    if (steam) this.stage.effects.push(steam);
    me.setMood('happy', 1);
    await this.wait(900, tok);
    for (let i = 0; i < 2; i++) {
      me.setPose('sip'); me.setMood('sleep', 1.2); // eyes closed while sipping
      await this.wait(1200, tok);
      me.setPose('stand'); me.setMood('happy', 1.4); me.squish(-0.25);
      await this.wait(1100, tok);
    }
    const [hx, hy] = me.headPoint();
    this.stage.effects.push(Object.assign(new Sparkle(hx, hy - 24, { n: 4, r: 18 }), { idle: true }));
    await this.hop(tok, 7);
    if (steam) steam.done = true;
    await this.dropIcon('idle-cup', tok);
  }

  // --- sleep (~5 min, sooner at night) --------------------------------------------------------
  async act_sleep(tok) {
    const me = this.me;
    me.setPose('yawn'); me.squish(-0.3);
    await this.wait(1600, tok);
    me.setPose('crouch');
    await this.wait(250, tok);
    me.setPose('sit'); me.calm = true; me.setMood('sleepy', 3);
    await this.wait(2200, tok);
    me.doze = true; me.setMood('sleep', Infinity);
    this.asleep = true;
    this.stage.effects.push(new Zzz(me));
    // Sleeps until woken (near() / an interrupt bumps the token and ends this await).
    await this.step(new Promise((resolve) => { this.wakeUp = resolve; }), tok);
  }

  // The mouse came close (or the user tapped): wake up with a little start, then wave.
  async wake() {
    if (!this.asleep) return;
    this.asleep = false;
    const tok = ++this.tok;
    this.wakeUp?.();
    this.cleanProps();
    const me = this.me;
    me.doze = false; me.calm = false; me.kick = false;
    this.acting = 'wake';
    try {
      me.setPose('surprised'); me.setMood('surprised', 1); me.squish(-0.5);
      await this.hop(tok, 14);
      me.setPose('wave'); me.setMood('happy', 1.6);
      await this.wait(1200, tok);
      me.setPose('stand');
    } catch (e) {
      if (e !== ABORT) console.warn('wake failed:', e?.message || e);
    } finally {
      if (tok === this.tok) { this.acting = null; this.poke(); }
    }
  }

  // Dev: play acts one after another (frame captures), ending asleep and then woken.
  async showcase(names = ['stretch', 'lookAround', 'idea', 'yawn', 'gesture', 'sit', 'read', 'doodle', 'juggle', 'butterfly', 'coffee', 'move', 'move']) {
    const saved = this.mode;
    this.mode = 'still'; // no timer acts while the showcase runs
    for (const n of names) {
      console.log(`[idle] act: ${n}`);
      await this.run(n);
      await this.clock.wait(600);
    }
    console.log('[idle] act: sleep');
    this.run('sleep');
    await this.clock.wait(9000);
    console.log('[idle] mouse comes near: wake');
    this.near();
    await this.clock.wait(2500);
    this.mode = saved;
    console.log('[idle] showcase done');
  }
}
