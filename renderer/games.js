// Two-player games between our stickman and its friend (owner: "the two stickmen can fight each
// other, play with each other: swords, balls, football, badminton, aura…"). Built only from the
// ready-made moves (renderer/engine/moves.js) played facing each other, timed so a hit lands when
// the other one is ready for it, plus a ball or shuttlecock that really travels between them.
// All local, 0 tokens. Runs inside Idle.borrow (renderer/idle.js), so a tap, a drag or a lesson
// stops a game at once: every wait checks alive().

import { Burst, Sparkle, Exclaim } from './engine/props.js';
import { INK, HALO } from './engine/sketch.js';
import { ease } from './engine/clock.js';
import { loadMoves } from './engine/moves.js';

const K = ((30 + 5) * 1.3) / 38; // the move library's pixels → ours
const STOPPED = Symbol('game-stopped');
const rand = (a, b) => a + Math.random() * (b - a);
const any = (list) => list[Math.floor(Math.random() * list.length)];

// A ball or a shuttlecock flying between the players. It is an idle effect, so cleaning up after
// an interrupted act removes it (Idle.cleanProps).
class Flier {
  constructor(kind, x, y, size = 1) { Object.assign(this, { kind, x, y, size, ang: 0, spin: 0, alpha: 1, done: false, idle: true }); }
  update() {}
  bounds() { const r = 16 * this.size; return { x: this.x - r, y: this.y - r, w: r * 2, h: r * 2 }; }
  draw(ctx) {
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    ctx.translate(this.x, this.y);
    ctx.scale(this.size, this.size);
    ctx.lineCap = ctx.lineJoin = 'round';
    const both = (path, w) => { for (const [c, lw] of [[HALO, w + 3.5], [INK, w]]) { ctx.beginPath(); path(); ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.stroke(); } };
    if (this.kind === 'shuttle') {
      // Cork first, in the direction it flies; the feathers open out behind it.
      ctx.rotate(this.ang);
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fillStyle = '#fffdf6'; ctx.fill();
      both(() => ctx.arc(0, 0, 4, 0, Math.PI * 2), 1.5);
      both(() => { ctx.moveTo(-3, -3); ctx.lineTo(-16, -8); ctx.moveTo(-3, 3); ctx.lineTo(-16, 8); ctx.moveTo(-16, -8); ctx.lineTo(-16, 8); ctx.moveTo(-3, 0); ctx.lineTo(-16, 0); }, 1.4);
    } else {
      ctx.rotate(this.spin);
      ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fillStyle = '#fffdf6'; ctx.fill();
      both(() => ctx.arc(0, 0, 8, 0, Math.PI * 2), 1.6);
      // A football's patch: a small pentagon, turning with the spin.
      ctx.beginPath();
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 3.2, Math.sin(a) * 3.2); }
      ctx.closePath(); ctx.fillStyle = INK; ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Play one game. a = the friend, b = ours (either may win). Returns when it ends.
 * ctx: { stage, runner, floor(), clampX(x), say(actor, text), knock(actor, vx, vy) → promise,
 *        alive() }
 */
export async function playGame(name, a, b, ctx) {
  const game = GAMES[name];
  if (!game) return;
  const { stage } = ctx;
  const lib = await loadMoves();
  const byName = new Map(lib.moves.map((m) => [m.n, m]));
  const g = {
    ...ctx, a, b,
    move: (n) => byName.get(n) || null,
    bare: (n) => { const m = byName.get(n); return m && { ...m, o: undefined }; }, // without its own ball
    check() { if (!ctx.alive()) throw STOPPED; },
    async wait(ms) { this.check(); await stage.clock.wait(ms); this.check(); },
    play(actor, m, opts = {}) { if (!m) return Promise.resolve(); return actor.playMove(m, lib.frames, opts); },
    // Plays m and resolves at its contact moment (a fraction of its length), not at its end.
    async strike(actor, m, frac = 0.5, opts = {}) { this.play(actor, m, opts); await this.wait(m ? m.d * frac * 1000 : 0); },
    fliers: [],
    flier(kind, x, y) { const f = new Flier(kind, x, y, b.size); stage.effects.push(f); this.fliers.push(f); return f; },
    // Fly from p to q in ms with an arc of height h; follow(q) can be a function (a moving hand).
    fly(f, p, q, ms, h, e = ease.linear) {
      let last = p;
      return stage.clock.tween(ms, (k) => {
        const to = typeof q === 'function' ? q() : q;
        const x = p[0] + (to[0] - p[0]) * k, y = p[1] + (to[1] - p[1]) * k - h * 4 * k * (1 - k);
        f.ang = Math.atan2(y - last[1], x - last[0]);
        f.spin += (to[0] > p[0] ? 1 : -1) * 0.35;
        f.x = x; f.y = y; last = [x, y];
      }, e);
    },
    spark(x, y, color = '#d4a72c') { stage.effects.push(new Burst(x, y, color)); },
    cheer(actor) { this.play(actor, this.move(any(['Victory', 'Jumps for joy, arms in a V', 'Joy', 'V for victory'])), { mood: 'happy' }); stage.effects.push(new Sparkle(actor.x, actor.y - 120)); },
    sulk(actor) { this.play(actor, this.move('Sadness'), { mood: 'sad' }); },
    h: (n) => n * b.size, // a height above the feet, at the stickmen's size
    // Before every exchange: they look at each other (a move may have turned one round).
    faceOff() { a.face(b.x); b.face(a.x); },
    // Weapons meet: a spark between them at chest height.
    clash(A, B, color = '#d4a72c') { this.spark((A.x + B.x) / 2, A.y - this.h(85), color); },
    // A blow lands on B: it flinches back with an "ouch", a spark on its body, then recovers.
    hit(B, A, color = '#d1242f') {
      B.stopMove();
      B.setPose('hit'); B.setMood('ouch', 1.2); B.squish(0.2);
      const sk = B.skeleton();
      this.spark(sk.chest[0], sk.chest[1], color);
      const dir = Math.sign(B.x - A.x) || 1, x0 = B.x;
      stage.clock.tween(130, (k) => { B.x = x0 + dir * this.h(10) * k; })
        .then(() => stage.clock.tween(260, (k) => { B.x = x0 + dir * this.h(10) * (1 - k); }))
        .then(() => { B.x = x0; if (B.pose === 'hit') B.setPose('stand'); });
    },
    // One exchange: A attacks with move m (contact at frac of it); B answers with `answer`:
    // { move, start (fraction of m when B starts), block: true (a spark between them) } or null
    // (it doesn't get out of the way: the blow lands).
    async exchange(A, B, m, frac, answer, opts = {}) {
      this.faceOff();
      this.play(A, m, { mood: 'angry', ...opts });
      const t0 = m.d * 1000;
      if (answer?.move) {
        const st = Math.min(answer.start ?? frac * 0.5, frac);
        await this.wait(t0 * st);
        this.play(B, answer.move);
        await this.wait(t0 * (frac - st));
      } else await this.wait(t0 * frac);
      if (!answer) this.hit(B, A);
      else if (answer.block) this.clash(A, B, answer.color);
      await this.wait(t0 * (1 - frac) + 150);
    },
    // A random move whose name matches (and not the excluded words), at most maxS seconds.
    pool(re, not, maxS = 1.6, prop = undefined) {
      return lib.moves.filter((m) => re.test(m.n) && !(not && not.test(m.n)) && !m.m && m.d * (m.t || 1) <= maxS && (prop === undefined || m.o === prop));
    },
  };
  try {
    // Line up: the friend walks to the right distance on ours's side that has room.
    const D = game.dist * K * b.size; // b = ours; both are the same size
    let x = a.x < b.x ? b.x - D : b.x + D;
    if (ctx.clampX(x) !== x) x = a.x < b.x ? b.x + D : b.x - D;
    await ctx.approach(x); // walks over (and jumps up, if ours stands high up the screen)
    g.check();
    a.face(b.x); b.face(a.x);
    if (game.say) { ctx.say(a, game.say[0]); await g.wait(700); ctx.say(b, game.say[1]); await g.wait(700); }
    await game.run(g, ...(Math.random() < 0.5 ? [a, b] : [b, a]));
  } catch (e) {
    if (e !== STOPPED) throw e;
    a.stopMove();
  } finally {
    for (const f of g.fliers) f.done = true;
  }
}

// The two hit each other in turn; the last blow knocks the loser over (it flies a little and
// gets up, renderer/throw.js).
async function knockOut(g, winner, loser) {
  if (loser === g.b && g.oursInAir) [winner, loser] = [loser, winner]; // ours stays on its spot
  const dir = Math.sign(loser.x - winner.x) || 1;
  loser.stopMove();
  loser.setMood('ouch', 2);
  const sk = loser.skeleton();
  g.spark(sk.chest[0], sk.chest[1], '#d1242f');
  const fall = g.knock(loser, dir * rand(70, 120), -rand(300, 360)); // a short tumble, not across the screen
  if (loser === g.b) return; // ours is now flying: the game ends here (its act was interrupted)
  await g.wait(300);
  g.cheer(winner);
  await fall;
}

export const GAMES = {
  // Football: passes back and forth, then a penalty: saved or a goal.
  football: {
    dist: 230, say: ['Football?', 'Kick off!'],
    async run(g, p, q) {
      const foot = (s, dx = 18) => [s.x + s.facing * dx * s.size, g.floor() - 7 * s.size];
      const ball = g.flier('ball', ...foot(p));
      let [K1, K2] = [p, q];
      for (let i = 0, n = Math.round(rand(3, 6)); i < n; i++) {
        await g.strike(K1, g.bare(any(['Shot on goal', 'Penalty kick'])), 0.45);
        await g.fly(ball, [ball.x, ball.y], () => foot(K2), 700, 22);
        // Trapped: a little dribble with the ball at its foot.
        K2.squish(0.2);
        const m = g.bare('Foot dribble');
        g.play(K2, m, { loops: 2 });
        await g.stage.clock.tween(m.d * 2000, () => { const sk = K2.skeleton(); ball.x = sk.legA.foot[0] + K2.facing * 8; ball.y = Math.min(g.floor() - 7, sk.legA.foot[1] - 4); });
        g.check();
        [K1, K2] = [K2, K1];
      }
      // Penalty: K1 shoots, K2 dives.
      const save = Math.random() < 0.45;
      g.say(K2, 'Try to score!');
      await g.wait(500);
      await g.strike(K1, g.bare('Penalty kick'), 0.45);
      const dive = g.move('Goalkeeper dive');
      g.play(K2, dive);
      if (save) {
        await g.fly(ball, [ball.x, ball.y], () => K2.skeleton().armA.hand, 550, 30);
        await g.stage.clock.tween(900, () => { const h = K2.skeleton().armA.hand; ball.x = h[0]; ball.y = h[1]; });
        g.check();
        await g.fly(ball, [ball.x, ball.y], [ball.x + K2.facing * 30, g.floor() - 7], 400, 10);
        g.say(K2, 'Saved!');
        await g.wait(900);
        g.cheer(K2);
      } else {
        const past = [K2.x + K1.facing * 220, g.floor() - 30]; // past the keeper
        await g.fly(ball, [ball.x, ball.y], past, 800, 45);
        await g.stage.clock.tween(300, (k) => { ball.alpha = 1 - k; });
        g.say(K1, 'Goal!');
        g.cheer(K1);
        await g.wait(600);
        g.sulk(K2);
      }
      await g.wait(1800);
    },
  },

  // Badminton: a rally with the shuttlecock high in the air, until one smash isn't returned.
  badminton: {
    dist: 260, say: ['Badminton?', "I'll serve!"],
    async run(g, p, q) {
      const shots = [['Badminton smash', 0.55], ['Tennis backhand', 0.5], ['Tennis serve', 0.6]];
      const hand = (s) => { const h = s.skeleton().armA.hand; return [h[0] + s.facing * 12 * s.size, h[1] - 26 * s.size]; };
      const ready = (s) => [s.x + s.facing * 22 * s.size, g.floor() - 125 * s.size];
      const FLY = 1050;
      let [H, R] = [p, q];
      let [n0, f0] = shots[2];
      let m = g.move(n0);
      g.play(H, m);
      await g.wait(m.d * f0 * 1000);
      const sh = g.flier('shuttle', ...hand(H));
      for (let i = 0, n = Math.round(rand(4, 8)); i < n; i++) {
        const [n1, f1] = any(shots.slice(0, 2));
        const m2 = g.move(n1);
        const lead = m2.d * f1 * 1000;
        const flight = g.fly(sh, [sh.x, sh.y], ready(R), FLY, 130);
        await g.wait(FLY - lead);
        g.play(R, m2);
        await flight;
        g.check();
        [H, R] = [R, H];
      }
      // The winning smash: fast and low, it lands at the other's feet.
      const fast = g.fly(sh, [sh.x, sh.y], [R.x + R.facing * 45, g.floor() - 4], 520, 18, ease.smooth);
      await g.wait(250);
      R.setMood('surprised', 1.5);
      g.stage.effects.push(new Exclaim(R));
      await fast;
      sh.ang = R.facing > 0 ? 0.2 : Math.PI - 0.2;
      g.check();
      g.cheer(H);
      await g.wait(900);
      g.sulk(R);
      await g.wait(1600);
    },
  },

  // Sword fight: guard, four exchanges (mostly parried: blades clash; sometimes one lands), then
  // a riposte knocks the loser over.
  swords: {
    dist: 100, say: ['En garde!', 'Bring it on!'],
    async run(g, p, q) {
      const guard = g.move('Sword guard');
      await Promise.all([g.play(p, guard), g.play(q, guard)]);
      g.check();
      const attacks = g.pool(/^Sword: (high slash|rising slash|thrust|double slash|flourish)$/);
      let [A, B] = [p, q];
      for (let i = 0; i < 5; i++) {
        const m = any(attacks);
        const parry = Math.random() < 0.72;
        await g.exchange(A, B, m, 0.55, parry ? { move: g.move('Sword: parry'), start: 0.25, block: true } : null);
        [A, B] = [B, A];
      }
      await g.exchange(A, B, g.move('Sword: parry and riposte'), 0.65, { move: g.move('Sword: parry'), start: 0.1, block: true });
      await g.strike(A, g.move('Sword: thrust'), 0.55, { mood: 'angry' });
      await knockOut(g, A, B);
    },
  },

  // Energy battle: both gather an aura, energy attacks blocked or dodged, then beams clash.
  energy: {
    dist: 330, say: ['Power up!', 'Show me!'],
    async run(g, p, q) {
      const gather = g.move('Gathers his energy');
      await Promise.all([g.play(p, gather, { loops: 8, mood: 'angry' }), g.play(q, gather, { loops: 8, mood: 'angry' })]);
      g.check();
      let [A, B] = [p, q];
      for (let i = 0; i < 2; i++) {
        const [atk, frac] = any([['Energy ball', 0.65], ['Shockwave', 0.6]]);
        const r = Math.random();
        await g.exchange(A, B, g.move(atk), frac, r < 0.5 ? { move: g.move('Shield'), start: 0.4, block: true, color: '#2f6fdb' }
          : r < 0.8 ? { move: g.move(any(['Duck', 'Back dodge', 'Dodge roll'])), start: 0.45 } : null);
        [A, B] = [B, A];
      }
      // Beam against beam: sparks where they meet.
      g.faceOff();
      const beam = g.move('Fires a beam from both hands');
      g.play(p, beam); g.play(q, beam);
      const mid = (p.x + q.x) / 2;
      for (let t = 0; t < beam.d * 1000 * 0.8; t += 220) { await g.wait(220); if (t > 300) g.spark(mid + rand(-12, 12), p.y - g.h(rand(70, 95)), any(['#2f6fdb', '#d4a72c', '#b23ad6'])); }
      await g.wait(200);
      const [W, L] = Math.random() < 0.5 ? [p, q] : [q, p];
      await knockOut(g, W, L);
    },
  },

  // Boxing: guards up, punches and kicks in turn: dodged, blocked or landing; a big final blow.
  boxing: {
    dist: 85, say: ['Sparring?', 'Gloves on!'],
    async run(g, p, q) {
      const bounce = g.move('Bounces on guard');
      await Promise.all([g.play(p, bounce, { loops: 3 }), g.play(q, bounce, { loops: 3 })]);
      g.check();
      const attacks = g.pool(/punch|kick|hook|uppercut|combo|knee|elbow|jab|palm strike|headbutt/i, /slow motion|guard|dodge|board|shuriken|throw|charge|crane|backing|flurry|\+.*\+/i, 1.2, undefined).filter((m) => m.f === 'fight' && !m.o);
      const dodges = ['Back dodge', 'Duck', 'Pivot dodge', 'Leans back to dodge'].map(g.move).filter(Boolean);
      const blocks = ['High guard', 'High then low block', 'Block and counter'].map(g.move).filter(Boolean);
      let [A, B] = [p, q];
      for (let i = 0; i < 6; i++) {
        const r = Math.random();
        await g.exchange(A, B, any(attacks), 0.5, r < 0.4 ? { move: any(dodges), start: 0.2 }
          : r < 0.7 ? { move: any(blocks), start: 0.15, block: true, color: '#8c959f' } : null);
        [A, B] = [B, A];
      }
      g.faceOff();
      await g.strike(A, g.move(any(['Dragon punch', 'Jumping uppercut', 'Roundhouse kick', 'Flash kick'])), 0.55, { mood: 'angry' });
      await knockOut(g, A, B);
    },
  },

  // Archery duel: bows and shurikens from far apart; shields, dodges, the odd hit.
  archery: {
    dist: 380, say: ['Archery duel?', 'Aim well!'],
    async run(g, p, q) {
      let [A, B] = [p, q];
      for (let i = 0; i < 4; i++) {
        const [atk, frac] = any([['Archery', 0.75], ['Archery', 0.75], ['Throws a shuriken', 0.7]]);
        const r = Math.random();
        await g.exchange(A, B, g.move(atk), frac, r < 0.4 ? { move: g.move('Shield'), start: 0.5, block: true, color: '#8c959f' }
          : r < 0.75 ? { move: g.move(any(['Duck', 'Back dodge', 'Dodge roll'])), start: 0.55 } : null);
        [A, B] = [B, A];
      }
      await g.strike(A, g.move('Archery'), 0.75, { mood: 'angry' });
      await knockOut(g, A, B);
    },
  },

  // Staff fight: staffs, nunchaku and a giant hammer against shields and dodges.
  staff: {
    dist: 115, say: ['Staff fight?', 'Bring your stick!'],
    async run(g, p, q) {
      const attacks = ['Staff: whirlwind', 'Spinning attack', 'Nunchaku', 'Staff: ground strike', 'Giant hammer'].map(g.move).filter(Boolean);
      let [A, B] = [p, q];
      for (let i = 0; i < 5; i++) {
        const r = Math.random();
        await g.exchange(A, B, any(attacks), 0.55, r < 0.45 ? { move: g.move('Shield'), start: 0.25, block: true, color: '#8c959f' }
          : r < 0.75 ? { move: g.move(any(['Duck', 'Back dodge', 'Pivot dodge'])), start: 0.25 } : null);
        [A, B] = [B, A];
      }
      await g.strike(A, g.move('Giant hammer') || g.move('Staff: ground strike'), 0.6, { mood: 'angry' });
      await knockOut(g, A, B);
    },
  },

  // Catch: a ball thrown high back and forth, caught in the hands.
  catch: {
    dist: 220, say: ['Catch!', 'Ready!'],
    async run(g, p, q) {
      const hands = (s) => s.skeleton().armA.hand;
      const ball = g.flier('ball', ...hands(p));
      let [T, C] = [p, q];
      for (let i = 0, n = Math.round(rand(4, 7)); i < n; i++) {
        const m = g.bare(any(['Throw', 'Free throws', 'Jump shot']));
        g.play(T, m);
        await g.stage.clock.tween(m.d * 550, () => { const h = hands(T); ball.x = h[0]; ball.y = h[1]; });
        g.check();
        await g.fly(ball, [ball.x, ball.y], () => { const h = hands(C); return [h[0], h[1]]; }, 850, 110);
        g.check();
        C.setPose('catch'); C.squish(0.25);
        await g.stage.clock.tween(450, () => { const h = hands(C); ball.x = h[0]; ball.y = h[1]; });
        g.check();
        C.setPose('stand');
        [T, C] = [C, T];
      }
      ball.done = true;
      g.cheer(p); g.cheer(q);
      await g.wait(1500);
    },
  },
};
export const GAME_NAMES = Object.keys(GAMES);
