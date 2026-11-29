// Friends: up to 2 more stickmen (owner: "two is enough"; 5 cost 3x the CPU of 2) living along the bottom of the screen, each in
// its own colour (idea from Mascotte Stickman). They potter about on their own: wander, play a
// ready-made move, and, with "Two-player moves" on, go and meet each other (or ours, when it's
// free) for one of the 32 two-player moves: high five, hug, rock paper scissors, a duel…
// Settings: `friends` (0-2, default 0 = off), `duos` (on). They step off stage during lessons.
// All local, 0 tokens. Cost: CPU while they move (the stage runs at 30 fps outside lessons).

import { Stickman } from './engine/stickman.js';
import { Bubble, Poof, Dust } from './engine/props.js';
import { ACCENTS, INK } from './engine/sketch.js';
import { loadMoves, pickMove, playMove, duoList, duoSide } from './engine/moves.js';
import { sound } from './sounds.js';
import { throwMe } from './throw.js';
import { beatSpeed } from './idle.js';

const K = ((30 + 5) * 1.3) / 38; // their pixels → ours
const rand = (a, b) => a + Math.random() * (b - a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createFriends({ stage, runner, me, borrowMe }) {
  const pals = []; // { a, busy, next }
  let want = 0, duosOn = true, hidden = false, mainColor = INK, music = null;

  const floor = () => stage.homePoint()[1];
  const range = () => [stage.toStage(70, 0)[0], stage.homePoint()[0] - 80];
  const colours = () => ACCENTS.filter((c) => c.toLowerCase() !== String(mainColor).toLowerCase());

  function add(i) {
    const [l, r] = range();
    const x = Math.max(l, r - 120 * (i + 1) - rand(0, 40));
    const a = new Stickman({ id: `pal${i + 1}`, x, y: floor(), color: colours()[i % colours().length] });
    a.friend = true;
    a.face(me.x);
    stage.addActor(a);
    stage.effects.push(new Poof(a.x, a.y - 50, a.color, 22));
    sound('poof');
    pals.push({ a, busy: false, next: performance.now() + rand(2000, 7000) });
  }
  function remove(p) {
    p.a.stopMove();
    if (p.a.bubble) { stage.bubbles.delete(p.a.bubble); p.a.bubble = null; }
    stage.effects.push(new Poof(p.a.x, p.a.y - 50, p.a.color, 22));
    stage.actors.delete(p.a.id);
  }
  function sync() {
    while (pals.length < want) add(pals.length);
    while (pals.length > want) remove(pals.pop());
  }

  // A short speech bubble over any stickman.
  async function say(a, text, ms = 1400) {
    if (!text || !stage.actors.has(a.id)) return;
    if (a.bubble) stage.bubbles.delete(a.bubble);
    const b = new Bubble(a, text);
    // Friends live across the whole bottom of the screen, not on the board: their bubbles may
    // go anywhere on screen (the default limits are the board's, which pulled them sideways).
    const [x0, y0] = stage.toStage(8, 8), [x1] = stage.toStage(window.innerWidth - 8, 0);
    b.limits = { x0, x1, y0 };
    runner.showBubble(a, b);
    b.shown = text.length;
    sleep(ms + text.length * 30).then(() => { stage.bubbles.delete(b); if (a.bubble === b) a.bubble = null; });
  }

  const freePals = (except) => pals.filter((p) => !p.busy && p.a !== except);
  const clampX = (x) => { const [l, r] = range(); return Math.max(l, Math.min(r + 60, x)); };

  async function walk(a, x) {
    if (Math.abs(a.x - x) < 6) return;
    await runner.walkTo(a, [x, floor()]);
  }

  // One of the two-player moves between a and b (b may be ours; alive() says if it's still ours).
  async function duo(a, b, alive = () => true) {
    const lib = await loadMoves();
    const all = duoList();
    if (!all.length) return;
    const d = all[Math.floor(Math.random() * all.length)];
    const D = d.dist * K;
    // a walks over to b's side, a duo-distance away (the other side if that is off screen).
    let x = a.x < b.x ? b.x - D : b.x + D;
    if (clampX(x) !== x) x = a.x < b.x ? b.x + D : b.x - D;
    await walk(a, x);
    if (!alive()) return;
    a.face(b.x); b.face(a.x);
    say(a, d.say[0]);
    await sleep(800);
    if (!alive()) return;
    say(b, d.say[1]);
    await sleep(800);
    if (!alive()) return;
    // A game of chance (rock paper scissors…): side A is the winner, picked at random.
    const [A, B] = d.random && Math.random() < 0.5 ? [b, a] : [a, b];
    if (d.dance) {
      const m = pickMove({ dance: 1 }, { maxSeconds: 6 });
      if (m) { sound('note'); await Promise.all([playMove(A, m), playMove(B, m)]); }
    } else {
      for (const [name, at] of d.sounds || []) setTimeout(() => sound(name), at * d.a.d * 1000 / Math.max(0.2, stage.clock.speed));
      await Promise.all([A.playMove(duoSide(d, 'a'), lib.frames), B.playMove(duoSide(d, 'b'), lib.frames)]);
    }
    if (!alive()) return;
    if (d.end[0]) say(A, d.end[0]);
    if (d.end[1]) setTimeout(() => say(B, d.end[1]), 500);
    await sleep(1200);
  }

  async function act(p) {
    const a = p.a, r = Math.random();
    // Music playing: they dance too, in time, each its own dance.
    if (music?.playing) {
      await loadMoves();
      const m = pickMove({ dance: 1 }, { maxSeconds: 6 });
      if (m) { const speed = beatSpeed(m.d, music.beat); await playMove(a, m, { speed, loops: Math.max(1, Math.round(8 / (m.d / speed))) }); }
      return;
    }
    if (duosOn && r < 0.35) {
      const others = freePals(a);
      // Sometimes ours joins in (only when it's free: no lesson, ask box, drag…).
      if (Math.random() < 0.4 && borrowMe) {
        const ok = await borrowMe((alive) => duo(a, me, alive));
        if (ok) return;
      }
      if (others.length) {
        const q = others[Math.floor(Math.random() * others.length)];
        q.busy = true;
        try { await duo(a, q.a); } finally { q.busy = false; q.next = performance.now() + rand(6000, 14000); }
        return;
      }
    }
    if (r < 0.6) {
      // Wander a little along the bottom, not on top of someone.
      const [l, rr] = range();
      let x = 0;
      for (let i = 0; i < 6; i++) {
        x = rand(l, rr);
        if ([...stage.actors.values()].every((o) => o === a || Math.abs(o.x - x) > 70)) break;
      }
      await walk(a, x);
      return;
    }
    await loadMoves();
    const m = pickMove({ gesture: 2, emotion: 1.5, dance: 2, daily: 1.5, sport: 1, acrobatic: 1, fight: 0.3 }, { maxSeconds: 7 });
    if (m) await playMove(a, m, { loops: Math.min(m.t || 1, Math.max(1, Math.round(4 / m.d))) });
  }

  const timer = setInterval(() => {
    if (hidden || !pals.length) return;
    const now = performance.now();
    for (const p of pals) {
      if (p.busy || now < p.next) continue;
      p.busy = true;
      act(p).catch((e) => console.warn('friend act failed:', e?.message || e))
        .finally(() => { p.busy = false; p.next = performance.now() + rand(5000, 15000); });
    }
  }, 400);

  return {
    setCount(n) { want = Math.max(0, Math.min(2, Math.round(Number(n) || 0))); if (!hidden) sync(); },
    setDuos(v) { duosOn = !!v; },
    setMusic(m) { music = m; if (m?.playing) for (const p of pals) p.next = Math.min(p.next, performance.now() + 300); },
    setMainColor(c) { mainColor = c || INK; pals.forEach((p, i) => { p.a.color = colours()[i % colours().length]; }); },
    // Lessons: they step off stage, and come back after.
    hide() { if (hidden) return; hidden = true; for (const p of pals) remove(p); pals.length = 0; },
    show() { if (!hidden) return; hidden = false; sync(); },
    list: () => pals.map((p) => p.a),
    // Tapped a friend: it hops and waves.
    tap(a) { a.squish(0.3); stage.effects.push(new Dust(a.x, a.y, 0, 4, 0.7)); a.setPose('wave'); a.setMood('happy', 1.5); setTimeout(() => { if (a.pose === 'wave') a.setPose('stand'); }, 1100); },
    // Ours turned giant (idle trick): everyone runs away from it.
    flee(fromX) {
      for (const p of pals) {
        if (p.busy) continue;
        p.busy = true;
        p.a.setMood('surprised', 2);
        const [l] = range();
        const x = Math.max(l, p.a.x - 220 - Math.random() * 120);
        runner.walkTo(p.a, [x, floor()], { run: true }).finally(() => { p.busy = false; p.next = performance.now() + 4000; });
      }
    },
    // Knocked over by a fast mouse (renderer/cursorplay.js): it flies a little and gets up.
    knock(a, vx, vy) {
      const p = pals.find((x) => x.a === a);
      if (!p) return;
      p.busy = true;
      a.stopMove();
      throwMe({ stage, me: a, vx, vy, gentle: true }).finally(() => { p.busy = false; p.next = performance.now() + rand(3000, 8000); });
    },
    dispose() { clearInterval(timer); },
  };
}
