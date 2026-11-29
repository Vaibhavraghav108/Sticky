// Grab and throw (owner liked Mascotte Stickman / Polytes): fling the stickman and it flies as a
// ragdoll (engine/ragdoll.js), bounces off the screen edges and lands at the bottom, then gets up
// with the move library's own landing / getting-up moves (renderer/engine/moves.js). A slow
// drop still leaves it where it was put (the old behaviour). All local, 0 tokens.
//
// Units are stage units (the stage's scale), y down; the floor is the home spot's height
// (the bottom of the work area).

import { Dust, Sparkle } from './engine/props.js';
import { loadMoves, baseMove, playMove } from './engine/moves.js';
import { sound } from './sounds.js';

const MAX_SPEED = 3600;
export const THROW_SPEED = 1100; // a release faster than this is a throw, slower is a drop

const flying = new Set(); // stickmen in the air right now (ours, or a friend knocked over)
export const isFlying = (a) => (a ? flying.has(a) : flying.size > 0);

// Velocity of the drag from its last few samples ({ t ms, x, y } in stage units).
export function releaseVelocity(samples) {
  const now = performance.now();
  const recent = samples.filter((s) => now - s.t < 90);
  if (recent.length < 2) return [0, 0];
  const a = recent[0], b = recent[recent.length - 1];
  const dt = Math.max(0.016, (b.t - a.t) / 1000);
  return [(b.x - a.x) / dt, (b.y - a.y) / dt];
}

export async function throwMe({ stage, me, vx, vy, gentle = false }) {
  if (flying.has(me)) return;
  flying.add(me);
  const sp = Math.hypot(vx, vy);
  if (sp > MAX_SPEED) { vx *= MAX_SPEED / sp; vy *= MAX_SPEED / sp; }
  loadMoves().catch(() => {}); // for the landing, while it flies
  const [x0] = stage.toStage(24, 0), [x1] = stage.toStage(window.innerWidth - 24, 0);
  const y0 = stage.toStage(0, 16)[1];
  const floor = stage.homePoint()[1];
  // The whole body flies as a ragdoll (engine/ragdoll.js): limbs flop, it bounces off the
  // screen edges and crumples on the floor, then gets up from however it landed.
  const rd = me.startRagdoll();
  rd.pin = null;
  rd.box = { x0, x1, y0, floor };
  rd.launch(vx, vy);
  me.setMood('surprised', 6);
  me.face(me.x + (vx || 1));
  stage.forceBusy = true;
  sound(gentle ? 'boing' : 'whoosh');
  const t0 = performance.now();
  let lastBump = 0, landed = false;
  try {
    while (performance.now() - t0 < 6000) {
      await new Promise((r) => setTimeout(r, 30));
      if (!me.ragdoll) return; // picked up again mid-flight
      const now = performance.now();
      if (rd.bounced && now - lastBump > 180) {
        lastBump = now;
        sound(landed ? 'atterrit' : 'boing');
        const h = rd.p.hip;
        stage.effects.push(new Dust(h.x, Math.min(floor, h.y + 40), 0, 4, 0.8));
      }
      if (!landed && Math.max(rd.p.fA.y, rd.p.fB.y, rd.p.hip.y, rd.p.head.y) >= floor - rd.headR - 1) landed = true;
      if (landed && rd.restT > 0.35) break;
    }
    // At rest. On its feet (head well above the hips): the landing move; otherwise it gets up
    // from the pose it lies in, then looks dizzy for a moment.
    const P = rd.p;
    const upright = P.head.y < P.hip.y - 25 && P.hip.y < Math.max(P.fA.y, P.fB.y) - 15;
    stage.effects.push(new Dust(P.hip.x, floor, 0, 7, 1.1));
    me.fromRagdoll();
    me.y = floor;
    me.squish(0.3);
    let lib = null;
    try { lib = await loadMoves(); } catch {}
    const m = lib && baseMove(upright ? 'land' : 'getup');
    me.setPose('stand');
    if (m) await playMove(me, m, { loops: 1, mood: upright ? 'happy' : 'ouch' });
    if (!upright) {
      const [hx, hy] = me.headPoint();
      stage.effects.push(new Sparkle(hx, hy - 16, { r: 26, n: 5, color: '#d4a72c' }));
      me.setMood('confused', 1.6);
      me.setPose('scratch');
      await new Promise((r) => setTimeout(r, 900));
    }
    if (me.pose === 'scratch' || me.pose === 'surprised') me.setPose('stand');
  } finally {
    if (me.ragdoll === rd) me.fromRagdoll();
    me.tumble = false;
    flying.delete(me);
    if (!flying.size) stage.forceBusy = false;
  }
}
