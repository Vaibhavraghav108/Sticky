// Grab and throw (owner liked Mascotte Stickman / Polytes): fling the stickman and it flies,
// tumbles, bounces off the screen edges and lands at the bottom of the screen. The body stays in
// one piece while it flies (owner: no floppy ragdoll) but wobbles like jelly: arms and legs swing
// with the spin, and every bounce squashes it and jolts its limbs, which spring back (the joint
// springs in stickman.js do the settling). If it lands on its feet it just crouches;
// if it lands on its back it lies there a moment, sits up, then gets up properly (owner: not via
// a push-up). A slow drop still leaves it where it was put. All local, 0 tokens.
//
// Units are stage units (the stage's scale), y down; the floor is the home spot's height
// (the bottom of the work area).

import { Dust, Sparkle } from './engine/props.js';

const GRAVITY = 2600;     // units/s²
const MAX_SPEED = 3600;
const WALL_BOUNCE = 0.6;
const FLOOR_BOUNCE = 0.38;
export const THROW_SPEED = 1100; // a release faster than this is a throw, slower is a drop

const flying = new Set(); // stickmen in the air right now (ours, or the friend knocked over)
export const isFlying = (a) => (a ? flying.has(a) : flying.size > 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A jolt to the joints' spring velocities: limbs fling out and wobble back. power ~ impact speed.
function wobble(me, power, dir = 1) {
  const p = Math.min(1.6, power);
  const r = () => (Math.random() - 0.5) * 2;
  me.vel.aS += (9 + r() * 4) * p * dir; me.vel.bS -= (8 + r() * 4) * p * dir;
  me.vel.aE += r() * 10 * p; me.vel.bE += r() * 10 * p;
  me.vel.aH -= (5 + r() * 3) * p * dir; me.vel.bH += (5 + r() * 3) * p * dir;
  me.vel.aK -= 6 * p; me.vel.bK -= 6 * p;
  me.vel.tilt += r() * 6 * p; me.vel.lean += r() * 3 * p;
  me.squish(Math.min(0.35, 0.12 + 0.18 * p));
}

// Velocity of the drag from its last few samples ({ t ms, x, y } in stage units).
export function releaseVelocity(samples) {
  const now = performance.now();
  const recent = samples.filter((s) => now - s.t < 90);
  if (recent.length < 2) return [0, 0];
  const a = recent[0], b = recent[recent.length - 1];
  const dt = Math.max(0.016, (b.t - a.t) / 1000);
  return [(b.x - a.x) / dt, (b.y - a.y) / dt];
}

// gentle: knocked over (a game, a mouse swipe): spins less and bounces at most once.
export async function throwMe({ stage, me, vx, vy, gentle = false }) {
  if (flying.has(me)) return;
  flying.add(me);
  const sp = Math.hypot(vx, vy);
  if (sp > MAX_SPEED) { vx *= MAX_SPEED / sp; vy *= MAX_SPEED / sp; }
  const [left] = stage.toStage(24, 0), [right] = stage.toStage(window.innerWidth - 24, 0);
  const top = stage.toStage(0, 16)[1] + 105 * me.size; // the feet; the head is ~105 above them
  const floor = stage.homePoint()[1];
  me.stopMove();
  me.tumble = true;
  me.bodyRot = 0;
  me.setPose('surprised');
  me.setMood('surprised', 6);
  me.face(me.x + (vx || 1));
  let omega = Math.max(-14, Math.min(14, vx / 150)) * (gentle ? 0.6 : 1); // thrown sideways = tumbles
  let bounces = 0;
  stage.forceBusy = true;
  let last = performance.now();
  const t0 = last;
  try {
    for (;;) {
      await sleep(14);
      const now = performance.now();
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      vy += GRAVITY * dt;
      vx *= 1 - 0.25 * dt; // a little air drag
      me.x += vx * dt;
      me.y += vy * dt;
      me.bodyRot += omega * dt;
      // In the air: arms and legs swing with the spin (the springs pull them back).
      me.vel.aS += omega * 0.5; me.vel.bS -= omega * 0.45; me.vel.aH += omega * 0.25; me.vel.bH -= omega * 0.2;
      const bump = (x, y, side, speed) => { wobble(me, speed / 1200, side || 1); stage.effects.push(new Dust(x, y, side, 5, 0.9)); };
      if (me.x < left) { bump(left, me.y - 50, 1, Math.abs(vx)); me.x = left; vx = Math.abs(vx) * WALL_BOUNCE; omega = -omega * 0.7; }
      if (me.x > right) { bump(right, me.y - 50, -1, Math.abs(vx)); me.x = right; vx = -Math.abs(vx) * WALL_BOUNCE; omega = -omega * 0.7; }
      if (me.y < top) { bump(me.x, top - 100, 0, Math.abs(vy)); me.y = top; vy = Math.abs(vy) * 0.5; }
      if (me.y >= floor) {
        me.y = floor;
        if (vy > 700 && bounces < (gentle ? 1 : 2)) { // bounce once or twice
          bump(me.x, floor, 0, vy);
          vy = -vy * FLOOR_BOUNCE; vx *= 0.7; omega *= 0.6; bounces++;
          continue;
        }
        break;
      }
      if (now - t0 > 6000) { me.y = floor; break; } // never fly forever
    }
    const rot = Math.atan2(Math.sin(me.bodyRot), Math.cos(me.bodyRot));
    me.tumble = false;
    me.bodyRot = 0;
    stage.effects.push(new Dust(me.x, floor, 0, 7, 1.1));
    const landSpeed = Math.max(400, Math.abs(vy));
    if (Math.abs(rot) < 0.95) {
      // On its feet (within ~55°): a crouch to soak up the landing (wobbling), then stand.
      me.snapPose('crouch');
      wobble(me, landSpeed / 1500);
      me.setMood('happy', 1.5);
      await sleep(260);
      me.setPose('stand');
      return;
    }
    // On its back, head the way it was pointing when it landed; a moment to get its breath.
    const headSide = Math.sign(Math.sin(rot)) || 1; // +1: the head lies to the right
    me.facing = me.facingVis = -headSide;            // legs point away from the head
    me.snapPose('lieback');
    wobble(me, landSpeed / 1800); // the limbs bounce on the floor and settle
    me.setMood('ouch', 1.6);
    await sleep(650);
    const [hx, hy] = me.headPoint();
    stage.effects.push(new Sparkle(hx, hy - 16, { r: 26, n: 5, color: '#d4a72c' }));
    // Sits up…
    me.setPose('sit');
    me.setMood('confused', 1.4);
    await sleep(750);
    // …then gets up: a crouch, and up onto its feet.
    me.setPose('crouch');
    await sleep(380);
    me.setPose('stand');
    me.squish(0.15);
    await sleep(300);
    me.setPose('scratch');
    await sleep(700);
    if (me.pose === 'scratch') me.setPose('stand');
  } finally {
    me.tumble = false;
    flying.delete(me);
    if (!flying.size) stage.forceBusy = false;
  }
}
