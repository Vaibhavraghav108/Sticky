// Grab and throw (owner liked Mascotte Stickman / Polytes): fling the stickman and it flies,
// tumbles, bounces off the screen edges and lands at the bottom of the screen, then gets up
// with the move library's own landing / getting-up moves (renderer/engine/moves.js). A slow
// drop still leaves it where it was put (the old behaviour). All local, 0 tokens.
//
// Units are stage units (the stage's scale), y down; the floor is the home spot's height
// (the bottom of the work area).

import { Dust, Sparkle } from './engine/props.js';
import { loadMoves, baseMove, playMove } from './engine/moves.js';

const GRAVITY = 2600;     // units/s²
const MAX_SPEED = 3600;
const WALL_BOUNCE = 0.6;
const FLOOR_BOUNCE = 0.38;
export const THROW_SPEED = 1100; // a release faster than this is a throw, slower is a drop

let flying = false;
export const isFlying = () => flying;

// Velocity of the drag from its last few samples ({ t ms, x, y } in stage units).
export function releaseVelocity(samples) {
  const now = performance.now();
  const recent = samples.filter((s) => now - s.t < 90);
  if (recent.length < 2) return [0, 0];
  const a = recent[0], b = recent[recent.length - 1];
  const dt = Math.max(0.016, (b.t - a.t) / 1000);
  return [(b.x - a.x) / dt, (b.y - a.y) / dt];
}

export async function throwMe({ stage, me, vx, vy }) {
  if (flying) return;
  flying = true;
  const sp = Math.hypot(vx, vy);
  if (sp > MAX_SPEED) { vx *= MAX_SPEED / sp; vy *= MAX_SPEED / sp; }
  loadMoves().catch(() => {}); // for the landing, while it flies
  const [left] = stage.toStage(24, 0), [right] = stage.toStage(window.innerWidth - 24, 0);
  const top = stage.toStage(0, 16)[1] + 105; // the feet; the head is ~105 above them
  const floor = stage.homePoint()[1];
  me.stopMove();
  me.tumble = true;
  me.bodyRot = 0;
  me.setPose('surprised');
  me.setMood('surprised', 6);
  me.face(me.x + (vx || 1));
  let omega = Math.max(-14, Math.min(14, vx / 150)); // spin: thrown sideways = tumbles forward
  let bounces = 0;
  stage.forceBusy = true;
  let last = performance.now();
  const t0 = last;
  try {
    for (;;) {
      await new Promise((r) => setTimeout(r, 14));
      const now = performance.now();
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      vy += GRAVITY * dt;
      vx *= 1 - 0.25 * dt; // a little air drag
      me.x += vx * dt;
      me.y += vy * dt;
      me.bodyRot += omega * dt;
      // Arms and legs flail with the spin (the springs do the rest).
      me.vel.aS += omega * 0.6; me.vel.bS -= omega * 0.5; me.vel.aH += omega * 0.3;
      const bump = (x, y, side) => { me.squish(0.22); stage.effects.push(new Dust(x, y, side, 5, 0.9)); };
      if (me.x < left) { me.x = left; vx = Math.abs(vx) * WALL_BOUNCE; omega = -omega * 0.7; bump(left, me.y - 50, 1); }
      if (me.x > right) { me.x = right; vx = -Math.abs(vx) * WALL_BOUNCE; omega = -omega * 0.7; bump(right, me.y - 50, -1); }
      if (me.y < top) { me.y = top; vy = Math.abs(vy) * 0.5; bump(me.x, top - 100, 0); }
      if (me.y >= floor) {
        me.y = floor;
        if (vy > 700 && bounces < 2) { // bounce once or twice
          vy = -vy * FLOOR_BOUNCE; vx *= 0.7; omega *= 0.6; bounces++;
          bump(me.x, floor, 0);
          continue;
        }
        break;
      }
      if (now - t0 > 6000) { me.y = floor; break; } // never fly forever
    }
    // Landed. On its feet (within ~55°): the landing move; otherwise it gets up, a bit dizzy.
    const rot = Math.atan2(Math.sin(me.bodyRot), Math.cos(me.bodyRot));
    me.bodyRot = rot;
    me.tumble = false;
    stage.effects.push(new Dust(me.x, floor, 0, 7, 1.1));
    me.squish(0.35);
    let lib = null;
    try { lib = await loadMoves(); } catch {}
    const upright = Math.abs(rot) < 0.95;
    const m = lib && baseMove(upright ? 'land' : 'getup');
    me.setPose('stand');
    if (m) {
      if (!upright) me.setMood('ouch', 2.2);
      await playMove(me, m, { loops: 1, mood: upright ? 'happy' : 'ouch' });
    } else me.bodyRot = 0;
    if (!upright) {
      // Dizzy: stars round the head for a moment.
      const [hx, hy] = me.headPoint();
      stage.effects.push(new Sparkle(hx, hy - 16, { r: 26, n: 5, color: '#d4a72c' }));
      me.setMood('confused', 1.6);
      me.setPose('scratch');
      await new Promise((r) => setTimeout(r, 900));
    }
    if (me.pose === 'scratch' || me.pose === 'surprised') me.setPose('stand');
  } finally {
    me.tumble = false;
    stage.forceBusy = false;
    flying = false;
  }
}
