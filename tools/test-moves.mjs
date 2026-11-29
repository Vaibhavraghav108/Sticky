// Checks the move player against the original skeleton formula (Mascotte Stickman,
// Dessin.Calculer in src/Stickman.cs, ported below): for every move and many frames, every bone
// of our stickman must point the same way as theirs (bone lengths differ, directions must not).
// Also checks that the lowest body point touches the ground. Run: node tools/test-moves.mjs

// sketch.js measures text with a canvas at load time: a stub is enough here.
globalThis.document = { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }), font: '' }) }) };

const { Stickman } = await import('../renderer/engine/stickman.js');
const { MOVES, DATA } = await import('../renderer/assets/moves.js');
const frames = new Int16Array(Buffer.from(DATA, 'base64').buffer.slice(0));

const rad = Math.PI / 180;
const down = (d) => [Math.sin(d * rad), Math.cos(d * rad)];
const up = (d) => [Math.sin(d * rad), -Math.cos(d * rad)];
const add = (p, v, l) => [p[0] + v[0] * l, p[1] + v[1] * l];
// Their skeleton (facing right, y down), joint positions only (lengths don't matter here).
function theirs(p) {
  const rot = p[2], dos = rot + p[3];
  const hip = [0, 0];
  const neck = add(hip, up(dos), 38);
  const head = add(neck, up(dos + p[4]), 14);
  let a = p[5] - rot; const c1 = add(neck, down(a), 19), m1 = add(c1, down(a + p[6]), 19);
  a = p[7] - rot; const c2 = add(neck, down(a), 19), m2 = add(c2, down(a + p[8]), 19);
  a = p[9] - rot; const g1 = add(hip, down(a), 22), p1 = add(g1, down(a + p[10]), 22);
  a = p[11] - rot; const g2 = add(hip, down(a), 22), p2 = add(g2, down(a + p[12]), 22);
  return { hip, neck, head, c1, m1, c2, m2, g1, p1, g2, p2 };
}
const angle = (a, b, mirror = 1) => Math.atan2((b[0] - a[0]) * mirror, b[1] - a[1]);
const diff = (x, y) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y)));

let checked = 0, worst = 0, worstAt = '', groundBad = 0;
for (const facing of [1, -1]) {
  for (const m of MOVES) {
    for (let i = 0; i < m.c; i += Math.max(1, Math.floor(m.c / 6))) {
      const me = new Stickman({ id: 't', x: 500, y: 500 });
      me.facing = facing; me.facingVis = facing;
      me.playMove(m, frames, { loops: 1 });
      // Jump to frame i with full weight (no blend): t in the middle of the move's cycle.
      me.act.t = (i / (m.c - 1)) * me.act.cyc - 1e-7;
      if (me.act.t < 0.2 || me.act.t >= me.act.dur - 0.2) continue; // blending in or out
      me.updateMove(1e-9);
      if (!me.act) continue;
      const p = Array.from(frames.subarray((m.s + i) * 13, (m.s + i) * 13 + 13));
      const T = theirs(p);
      const sk = me.skeleton();
      const pairs = [
        ['torso', angle(T.hip, T.neck), angle(sk.hip, sk.chest, facing)],
        ['front upper arm', angle(T.neck, T.c1), angle(sk.shoulder, sk.armA.elbow, facing)],
        ['front forearm', angle(T.c1, T.m1), angle(sk.armA.elbow, sk.armA.hand, facing)],
        ['back upper arm', angle(T.neck, T.c2), angle(sk.shoulder, sk.armB.elbow, facing)],
        ['back forearm', angle(T.c2, T.m2), angle(sk.armB.elbow, sk.armB.hand, facing)],
        ['front thigh', angle(T.hip, T.g1), angle(sk.hip, sk.legA.knee, facing)],
        ['front shin', angle(T.g1, T.p1), angle(sk.legA.knee, sk.legA.foot, facing)],
        ['back thigh', angle(T.hip, T.g2), angle(sk.hip, sk.legB.knee, facing)],
        ['back shin', angle(T.g2, T.p2), angle(sk.legB.knee, sk.legB.foot, facing)],
      ];
      if (m.h) pairs.splice(5); // upper-body moves leave the legs alone
      for (const [bone, a, b] of pairs) {
        const d = diff(a, b);
        checked++;
        if (d > worst) { worst = d; worstAt = `${m.n} frame ${i} facing ${facing}: ${bone} ${(a / rad).toFixed(1)}° vs ${(b / rad).toFixed(1)}°`; }
      }
      if (!m.h) {
        const pts = [sk.hip, sk.chest, sk.armA.hand, sk.armB.hand, sk.legA.foot, sk.legB.foot, sk.armA.elbow, sk.armB.elbow, sk.legA.knee, sk.legB.knee];
        const low = Math.max(sk.head[1] + 13.65, ...pts.map((q) => q[1]));
        if (Math.abs(low - (500 - me.actAir)) > 0.5) groundBad++;
      }
    }
  }
}
const ok = worst < 1 * rad && groundBad === 0;
console.log(`${checked} bone directions checked, worst difference ${(worst / rad).toFixed(3)}° (${worstAt || '-'}); off the ground: ${groundBad}`);
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
