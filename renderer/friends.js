// A friend who visits (owner: "the friend is just for fun for the alone stickman"; "it should
// not respawn with his friend when I open the app"). Never there at start-up: when ours has been
// left alone for a while (VISIT_AFTER), a friend in its own colour walks in from the screen edge,
// says hi, plays two or three things with ours (a game from renderer/games.js: football,
// badminton, sword fight, energy battle, boxing, catch, archery, staff fight; or one of the 32
// two-player moves), says bye and walks off. It leaves at once when the user comes back (tap,
// drag, ask box, lesson). Setting `friends` (0 or 1, "A friend visits", default off).
// All local, 0 tokens; a little CPU only while it's here.

import { Stickman } from './engine/stickman.js';
import { Bubble, Dust } from './engine/props.js';
import { ACCENTS, INK } from './engine/sketch.js';
import { ease } from './engine/clock.js';
import { loadMoves, pickMove, playMove, duoList, duoSide } from './engine/moves.js';
import { playGame, GAME_NAMES } from './games.js';
import { throwMe } from './throw.js';

const K = ((30 + 5) * 1.3) / 38; // their pixels → ours
const rand = (a, b) => a + Math.random() * (b - a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const VISIT_AFTER = 40;          // seconds ours has been alone before a friend may drop by
const VISIT_GAP = [180, 360];     // seconds between visits (after the friend left)

export function createFriends({ stage, runner, me, borrowMe, knockMe, aloneFor = () => 0 }) {
  let pal = null; // { a, busy } while a friend is here
  let enabled = false, hidden = false, mainColor = INK, visiting = false, leaving = false;
  let nextVisitAt = 0;

  const floor = () => stage.homePoint()[1];
  const range = () => [stage.toStage(70, 0)[0], stage.homePoint()[0] - 80];
  const edges = () => [stage.toStage(-60, 0)[0], stage.toStage(window.innerWidth + 60, 0)[0]];
  const colour = () => ACCENTS.filter((c) => c.toLowerCase() !== String(mainColor).toLowerCase())[0];

  // Walks in from the screen edge farther from ours, stops a little way off and says hi.
  async function arrive() {
    const [L, R] = edges();
    const fromLeft = me.x > (L + R) / 2;
    const a = new Stickman({ id: 'pal1', x: fromLeft ? L : R, y: floor(), color: colour() });
    a.friend = true;
    a.size = me.size; // same size as ours (Settings → Size)
    a.face(me.x);
    stage.addActor(a);
    pal = { a, busy: true };
    const x = clampX(me.x + (fromLeft ? -1 : 1) * 170 * me.size);
    await runner.walkTo(a, [x, floor()], { run: true });
    if (!pal || pal.a !== a) return;
    a.face(me.x);
    say(a, ['Hi!', 'Wanna play?', 'Hey, buddy!', 'Bored? Me too!'][Math.floor(Math.random() * 4)]);
    a.setPose('wave');
    await sleep(1300);
    if (a.pose === 'wave') a.setPose('stand');
  }
  // Says bye and walks off the screen edge on its side (fast: the user is back, it just runs off).
  async function depart(fast) {
    if (!pal) return;
    const a = pal.a;
    await comeDown(a);
    if (!fast) { a.face(me.x); say(a, ['Bye!', 'See you!', 'That was fun!'][Math.floor(Math.random() * 3)]); a.setPose('wave'); await sleep(1200); }
    const [L, R] = edges();
    const out = a.x < me.x ? L : R; // the way it came: away from ours, never through it
    if (pal?.a === a) await runner.walkTo(a, [out, floor()], { run: true });
    vanish();
  }
  function vanish() {
    if (!pal) return;
    const a = pal.a;
    pal = null;
    a.stopMove();
    if (a.bubble) { stage.bubbles.delete(a.bubble); a.bubble = null; }
    stage.actors.delete(a.id);
  }

  // One visit: arrive, two or three games or two-player moves with ours, leave.
  async function visit(first = null) {
    if (visiting || hidden || !borrowMe) return false;
    visiting = true; leaving = false;
    let played = false;
    try {
      await arrive();
      const n = first ? 1 : 2 + (Math.random() < 0.5 ? 1 : 0);
      for (let i = 0; i < n && !leaving && !hidden && pal; i++) {
        let ok = false;
        // Ours may be busy for a moment (an idle act finishing): wait and ask again.
        for (let t = 0; t < 6 && !ok && !leaving && !hidden && pal; t++) {
          const a = pal.a;
          ok = await borrowMe((alive) => (i === 0 && first ? game(a, first, alive)
            : Math.random() < 0.8 ? game(a, nextGame(), alive) : playDuo(a, alive)));
          if (!ok) await sleep(2000);
        }
        if (!ok) break;
        played = true;
        await sleep(rand(1000, 2200));
      }
    } catch (e) {
      console.warn('friend visit failed:', e?.message || e);
    } finally {
      if (pal && !hidden) await depart(leaving).catch(() => vanish());
      else vanish();
      visiting = false; leaving = false;
      nextVisitAt = performance.now() + rand(...VISIT_GAP) * 1000;
    }
    return played;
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

  const clampX = (x) => { const [l, r] = range(); return Math.max(l, Math.min(r + 60, x)); };

  async function walk(a, x) {
    if (Math.abs(a.x - x) < 6) return;
    await runner.walkTo(a, [x, floor()]);
  }

  // Go to spot x next to ours, at ours's height. Ours may stand anywhere the user put it, even
  // high up the screen (owner: "his friend is not going towards the main stickman"): the friend
  // walks along the floor until it's below that spot, then takes a big jump up to it.
  const inAir = (a) => Math.abs(a.y - floor()) > 12;
  async function approach(a, x, level) {
    await walk(a, x);
    if (Math.abs(level - a.y) < 6) return;
    const x0 = a.x, y0 = a.y, h = Math.abs(level - y0);
    a.setPose('crouch'); a.squish(0.3);
    await sleep(220);
    a.setPose('jump');
    stage.effects.push(new Dust(x0, y0, 0, 5, 0.9));
    const up = level < y0;
    await stage.clock.tween(Math.min(1300, 420 + h * 0.9), (k) => {
      a.x = x0 + (x - x0) * k;
      a.y = y0 + (level - y0) * k - (up ? 60 : 20) * Math.sin(k * Math.PI); // a little arc over it
    }, ease.smooth);
    a.y = level;
    a.squish(0.3);
    a.setPose('stand');
  }
  // Back down to the floor after playing up there: it hops off and lands.
  async function comeDown(a) {
    if (!inAir(a) || !stage.actors.has(a.id)) return;
    a.stopMove();
    a.setPose('jump');
    const y0 = a.y, fl = floor(), h = fl - y0;
    await stage.clock.tween(Math.min(1100, 300 + Math.sqrt(Math.abs(h)) * 30), (k) => {
      a.y = y0 + h * k * k - 30 * Math.sin(k * Math.PI);
    }, ease.linear);
    a.y = fl;
    a.setPose('crouch'); a.squish(0.35);
    stage.effects.push(new Dust(a.x, fl, 0, 6, 1));
    await sleep(250);
    a.setPose('stand');
  }

  // One of the two-player moves between a and b (b may be ours; alive() says if it's still ours).
  async function duo(a, b, alive = () => true) {
    const lib = await loadMoves();
    const all = duoList();
    if (!all.length) return;
    const d = all[Math.floor(Math.random() * all.length)];
    const D = d.dist * K * me.size;
    // a walks over to b's side, a duo-distance away (the other side if that is off screen).
    let x = a.x < b.x ? b.x - D : b.x + D;
    if (clampX(x) !== x) x = a.x < b.x ? b.x + D : b.x - D;
    await approach(a, x, b.y);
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
      if (m) await Promise.all([playMove(A, m), playMove(B, m)]);
    } else {
      await Promise.all([A.playMove(duoSide(d, 'a'), lib.frames), B.playMove(duoSide(d, 'b'), lib.frames)]);
    }
    if (!alive()) return;
    if (d.end[0]) say(A, d.end[0]);
    if (d.end[1]) setTimeout(() => say(B, d.end[1]), 500);
    await sleep(1200);
  }

  // A game with ours (renderer/games.js). Only when ours is free; returns false if it wasn't.
  // Played at ours's height (the floor, or wherever the user put ours); then back down.
  async function game(a, name, alive) {
    const level = me.y;
    try {
      await playGame(name, a, me, { stage, runner, floor: () => level, clampX, alive, say,
        approach: (x) => approach(a, x, level),
        // Up in the air ours can't be knocked off its spot: the friend takes the fall instead.
        oursInAir: inAir(me),
        knock: (s, vx, vy) => (s === me ? knockMe(vx, vy) : knock(s, vx, vy)) });
    } finally { await comeDown(a); }
  }
  async function playDuo(a, alive) { try { await duo(a, me, alive); } finally { await comeDown(a); } }
  let lastGame = null;
  const nextGame = () => { const g = GAME_NAMES.filter((n) => n !== lastGame); return (lastGame = g[Math.floor(Math.random() * g.length)]); };

  // Knocked over in a game: flies a little, tumbling, and gets up.
  function knock(a, vx, vy) {
    if (!pal || pal.a !== a) return Promise.resolve();
    a.stopMove();
    return throwMe({ stage, me: a, vx, vy, gentle: true });
  }

  // Time for a visit? Ours alone long enough, free, and not asleep.
  const timer = setInterval(() => {
    if (!enabled || hidden || visiting || performance.now() < nextVisitAt) return;
    if (aloneFor() < VISIT_AFTER) return;
    visit();
  }, 1000);

  return {
    // Setting "A friend visits" (0/1). Turning it off sends a visiting friend home.
    setCount(n) { enabled = Number(n) > 0; if (!enabled && pal) { leaving = true; if (!visiting) depart(true); } },
    setMainColor(c) { mainColor = c || INK; if (pal) pal.a.color = colour(); },
    // The user is back (tap, drag, ask box): a visiting friend runs off.
    userBack() { if (pal) leaving = true; },
    // Lessons: gone at once; no new visit while one plays.
    hide() { hidden = true; leaving = true; vanish(); },
    show() { hidden = false; },
    list: () => (pal ? [pal.a] : []),
    // Tapped the friend: it hops and waves.
    tap(a) { a.squish(0.3); stage.effects.push(new Dust(a.x, a.y, 0, 4, 0.7)); a.setPose('wave'); a.setMood('happy', 1.5); setTimeout(() => { if (a.pose === 'wave') a.setPose('stand'); }, 1100); },
    // Right-click → "Play with my friend" → a game, now: the friend comes over for it.
    async play(name) {
      if (visiting) return false;
      return visit(GAME_NAMES.includes(name) ? name : nextGame());
    },
    knock,
    dispose() { clearInterval(timer); },
  };
}
