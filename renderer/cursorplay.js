// Playing with the mouse (idea from Mascotte Stickman), setting `mouse` (on by default):
//  - a fast cursor sweeping through a stickman (ours or a friend) knocks it over: it flies a
//    little as a ragdoll and gets up (renderer/throw.js);
//  - a cursor hovering close by now and then gets a playful punch or kick aimed at it.
// Never during a lesson, a drag or with a panel open. Cursor positions come from the main
// process (every 50 ms; on Linux Wayland only while over our window) and from pointer moves.

import { loadMoves, findMove, playMove } from './engine/moves.js';
import { throwMe, isFlying } from './throw.js';
import { sound } from './sounds.js';

const KNOCK_SPEED = 2200;  // px/s on screen
const rand = (a, b) => a + Math.random() * (b - a);

export function createCursorPlay({ stage, me, friends, idle, isBusy, enabled }) {
  let last = null;
  let nextFight = performance.now() + rand(15000, 30000);

  // Does the segment p→q pass through the actor's body box (screen px)?
  function hits(a, p, q) {
    const b = stage.toScreenRect(a.bounds(), 0);
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const x = p.x + (q.x - p.x) * (i / steps), y = p.y + (q.y - p.y) * (i / steps);
      if (x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height) return true;
    }
    return false;
  }

  function knock(a, vx, vy) {
    // Screen px/s → stage units/s, softened, and always a little up.
    const sx = Math.max(-1600, Math.min(1600, (vx / stage.s) * 0.35));
    const sy = Math.min(-350, (vy / stage.s) * 0.35 - 450);
    sound('coup');
    if (a === me) { idle.interrupt(); throwMe({ stage, me, vx: sx, vy: sy, gentle: true }).then(() => idle.poke()); }
    else friends.knock(a, sx, sy);
  }

  async function spar(cx) {
    await idle.borrow(async (alive) => {
      await loadMoves();
      if (!alive()) return;
      me.face(cx);
      const m = findMove(['punch', 'kick', 'uppercut', 'jab', 'boxer'][Math.floor(Math.random() * 5)]);
      if (!m || m.o) return;
      setTimeout(() => { if (alive()) sound('swish'); }, m.d * 400);
      await playMove(me, m, { loops: 1, mood: 'angry' });
    });
  }

  return {
    soon() { nextFight = 0; }, // tests
    feed(x, y) {
      const now = performance.now();
      const p = { x, y, t: now };
      const prev = last;
      last = p;
      if (!prev || now - prev.t > 200 || !enabled() || isBusy()) return;
      const dt = Math.max(0.008, (now - prev.t) / 1000);
      const vx = (x - prev.x) / dt, vy = (y - prev.y) / dt;
      const speed = Math.hypot(vx, vy);
      if (speed > KNOCK_SPEED) {
        for (const a of [me, ...friends.list()]) if (!isFlying(a) && !a.ragdoll && hits(a, prev, p)) knock(a, vx, vy);
        return;
      }
      // Slow and close (but not on it): sometimes it spars with the cursor.
      if (speed < 300 && now > nextFight && !idle.acting && !idle.asleep) {
        const [hx, hy] = me.headPoint();
        const d = Math.hypot(x - (hx * stage.s + stage.ox), y - (hy * stage.s + stage.oy));
        if (d > 70 && d < 230) {
          nextFight = now + rand(20000, 40000);
          spar(stage.toStage(x, y)[0]);
        }
      }
    },
  };
}
