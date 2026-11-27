// The stickman: a little skeleton made of lines.
//
// Angles (radians) are measured from "straight down": 0 = down, +π/2 = forward
// (the way it faces), π = up. Elbow/knee angles are relative to the parent bone.
// Every joint is driven by a spring toward the current pose, which gives the
// movement a bit of follow-through and overshoot for free.

import { INK, HALO, drawText } from './sketch.js';
import { clamp } from './clock.js';

export const SIZE = 1.3; // overall stickman size
const BONE = Object.fromEntries(Object.entries({ spine: 30, neck: 5, head: 8.5, upper: 16, fore: 15, thigh: 19, shin: 19 }).map(([k, v]) => [k, v * SIZE]));
const KEYS = ['lean', 'tilt', 'aS', 'aE', 'bS', 'bE', 'aH', 'aK', 'bH', 'bK'];

// a* = front arm/leg, b* = back arm/leg. S/E = shoulder/elbow, H/K = hip/knee.
export const POSES = {
  stand:   { lean: 0.03, tilt: 0,    aS: 0.15, aE: 0.25, bS: -0.12, bE: 0.2,  aH: 0.06, aK: -0.04, bH: -0.06, bK: -0.04 },
  explain: { lean: 0.05, tilt: 0.1,  aS: 1.05, aE: 0.9,  bS: 0.55,  bE: 1.1,  aH: 0.06, aK: -0.04, bH: -0.06, bK: -0.04 },
  point:   { lean: 0.06, tilt: 0.05, aS: 1.55, aE: 0.05, bS: -0.1,  bE: 0.2,  aH: 0.1,  aK: -0.05, bH: -0.1,  bK: -0.05 },
  think:   { lean: -0.04, tilt: 0.28, aS: 0.45, aE: 2.55, bS: 0.35, bE: 1.4,  aH: 0.04, aK: -0.04, bH: -0.08, bK: -0.06 },
  cheer:   { lean: -0.02, tilt: -0.15, aS: 2.7, aE: 0.25, bS: -2.7, bE: -0.25, aH: 0.15, aK: -0.05, bH: -0.15, bK: -0.05 },
  shrug:   { lean: 0,    tilt: 0.22, aS: 0.5,  aE: 1.9,  bS: -0.5,  bE: -1.9, aH: 0.06, aK: -0.04, bH: -0.06, bK: -0.04 },
  crouch:  { lean: 0.45, tilt: 0.1,  aS: 0.75, aE: 0.2,  bS: 0.5,   bE: 0.3,  aH: 1.3,  aK: -2.3,  bH: 1.0,  bK: -1.9 },
  write:   { lean: 0.12, tilt: 0.18, aS: 1.0,  aE: 0.8,  bS: 0.1,   bE: 0.3,  aH: 0.08, aK: -0.04, bH: -0.08, bK: -0.04 },
  catch:   { lean: -0.06, tilt: 0,   aS: 1.35, aE: 0.25, bS: 1.2,   bE: 0.35, aH: 0.1,  aK: -0.1,  bH: -0.1, bK: -0.1 },
  windup:  { lean: -0.2, tilt: -0.1, aS: -2.3, aE: -0.6, bS: 0.9,   bE: 0.3,  aH: 0.28, aK: -0.1,  bH: -0.22, bK: -0.2 },
  release: { lean: 0.28, tilt: 0.1,  aS: 1.75, aE: 0.1,  bS: -0.7,  bE: 0.2,  aH: -0.2, aK: -0.05, bH: 0.38, bK: -0.3 },
  jump:    { lean: 0.05, tilt: -0.1, aS: 2.5,  aE: 0.3,  bS: -2.4,  bE: -0.3, aH: 0.9,  aK: -1.6,  bH: 0.5,  bK: -1.2 },
  wave:    { lean: 0,    tilt: 0.12, aS: 2.6,  aE: 0.4,  bS: -0.1,  bE: 0.2,  aH: 0.06, aK: -0.04, bH: -0.06, bK: -0.04 },
  dangle:  { lean: 0,    tilt: 0.3,  aS: 0.35, aE: 0.1,  bS: -0.35, bE: 0.1,  aH: 0.12, aK: -0.25, bH: -0.15, bK: -0.1 },
  // Superman: body level, arms reaching ahead, legs trailing behind. (Limb angles are
  // absolute: 0 = down, +π/2 = forward; knees/elbows are relative to their parent bone.)
  fly:     { lean: 1.4,  tilt: -0.55, aS: 1.98, aE: 0.05, bS: 1.8,   bE: 0.12, aH: -1.38, aK: 0.22,  bH: -1.22, bK: 0.32 },
  // Hovering in mid-air (idle at a home the user dragged it to): legs dangle, arms out for balance.
  float:   { lean: 0.06, tilt: 0.08, aS: 1.25, aE: -0.35, bS: -1.1, bE: 0.35, aH: 0.3,  aK: -0.55, bH: -0.12, bK: -0.3 },
  hit:     { lean: -0.38, tilt: -0.35, aS: 1.3, aE: 0.7, bS: -1.0,  bE: 0.5,  aH: -0.25, aK: -0.1, bH: 0.35, bK: -0.35 },
  surprised: { lean: -0.12, tilt: -0.2, aS: 2.2, aE: 1.2, bS: -2.2, bE: -1.2, aH: 0.1,  aK: -0.05, bH: -0.1, bK: -0.05 },
  down:    { lean: 0,    tilt: 0.15, aS: 0.9,  aE: 0.35, bS: -0.8,  bE: 0.45, aH: 0.15, aK: -0.25, bH: -0.2, bK: -0.35 },
};

// Poses that move the holding arm on purpose. In every other pose, a held
// one-hand object (gun, phone…) stays carried forward instead of, say, a rifle
// swinging over the head when the stickman is surprised.
const FREE_ARM_POSES = new Set(['down', 'fly', 'float', 'hit', 'dangle', 'crouch', 'windup', 'release', 'point']);

const dir = (a, f) => [Math.sin(a) * f, Math.cos(a)];
const add = (p, l, d) => [p[0] + l * d[0], p[1] + l * d[1]];

// Two-bone inverse kinematics: where should the elbow be so the hand reaches t?
function ik(s, t, l1, l2) {
  let dx = t[0] - s[0], dy = t[1] - s[1];
  const d = Math.hypot(dx, dy) || 1e-3;
  dx /= d; dy /= d;
  const dc = clamp(d, Math.abs(l1 - l2) + 0.5, l1 + l2 - 0.05);
  const a = (l1 * l1 + dc * dc - l2 * l2) / (2 * dc);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const bx = s[0] + dx * a, by = s[1] + dy * a;
  const e1 = [bx - dy * h, by + dx * h], e2 = [bx + dy * h, by - dx * h];
  return { elbow: e1[1] > e2[1] ? e1 : e2, hand: [s[0] + dx * dc, s[1] + dy * dc] };
}

export class Stickman {
  constructor({ id, x, y, color = INK, label = '', main = false }) {
    Object.assign(this, { id, x, y, color, label, main });
    this.kind = 'actor';
    this.facing = 1;
    this.facingVis = 1;
    this.pose = 'stand';
    this.cur = { ...POSES.stand };
    this.vel = Object.fromEntries(KEYS.map((k) => [k, 0]));
    this.moving = false;
    this.gait = 'walk';
    this.phase = 0;
    this.yOff = 0; // negative while in the air
    this.alpha = 1;
    this.scale = 1;
    this.held = null; // prop being carried
    this.reach = { a: null, b: null }; // { pt:[x,y], w:0..1 } hand IK targets
    this.bubble = null;
    this.bodyRot = 0; // whole-body rotation around the feet (falling over / lying down)
    this.bob = 0; // gentle up/down while hovering
    this.time = Math.random() * 10;
  }

  setPose(name) {
    if (POSES[name]) this.pose = name;
  }

  face(x) {
    if (Math.abs(x - this.x) > 2) this.facing = x < this.x ? -1 : 1;
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    const tgt = { ...POSES[this.pose] };

    // Idle breathing so it never looks frozen.
    tgt.lean += Math.sin(t * 2.1) * 0.015;
    tgt.tilt += Math.sin(t * 0.9) * 0.04;

    if (this.pose === 'wave') tgt.aE = 0.5 + Math.sin(t * 11) * 0.55;
    if (this.pose === 'write') { tgt.aE += Math.sin(t * 19) * 0.22; tgt.aS += Math.sin(t * 8) * 0.08; }
    if (this.pose === 'explain') { tgt.aE += Math.sin(t * 3.3) * 0.25; tgt.bE += Math.sin(t * 2.7 + 1) * 0.2; }
    if (this.pose === 'dangle') { const s = Math.sin(t * 3.2) * 0.25; tgt.aH += s; tgt.bH += s; tgt.aS += s; tgt.bS += s; }
    // Flying: legs flutter in the wind. Floating: slow bob and lazy legs.
    if (this.pose === 'fly') { tgt.aK += Math.sin(t * 9) * 0.25; tgt.bK += Math.sin(t * 9 + 1.3) * 0.25; tgt.aS += Math.sin(t * 5) * 0.06; }
    if (this.pose === 'float') { tgt.aH += Math.sin(t * 1.7) * 0.12; tgt.bH += Math.sin(t * 1.7 + 2) * 0.12; tgt.aE += Math.sin(t * 2.2) * 0.15; }
    const bobTarget = this.pose === 'float' ? Math.sin(t * 2.1) * 5 : 0;
    this.bob += (bobTarget - this.bob) * Math.min(1, dt * 6);

    if (this.moving) {
      const run = this.gait === 'run';
      const p = this.phase;
      const amp = run ? 0.85 : 0.5;
      tgt.lean = run ? 0.32 : 0.08;
      tgt.aH = amp * Math.sin(p);
      tgt.bH = -amp * Math.sin(p);
      tgt.aK = -0.12 - (run ? 1.6 : 0.85) * Math.max(0, Math.cos(p));
      tgt.bK = -0.12 - (run ? 1.6 : 0.85) * Math.max(0, -Math.cos(p));
      tgt.aS = -amp * 0.9 * Math.sin(p) + (run ? 0.3 : 0);
      tgt.bS = amp * 0.9 * Math.sin(p) + (run ? 0.3 : 0);
      tgt.aE = run ? 1.5 : 0.35;
      tgt.bE = run ? 1.5 : 0.35;
    }

    // Holding a one-hand object: keep that arm forward, like carrying it.
    if (this.held?.kind === 'icon' && (!FREE_ARM_POSES.has(this.pose) || this.moving) && !this.reach.a) {
      tgt.aS = 0.75;
      tgt.aE = 0.55;
    }

    // Spring every joint toward its target.
    const k = this.moving ? 320 : 170, c = this.moving ? 30 : 15;
    for (const key of KEYS) {
      this.vel[key] += (k * (tgt[key] - this.cur[key]) - c * this.vel[key]) * dt;
      this.cur[key] += this.vel[key] * dt;
    }
    // Turning around squashes through zero width, like a quick spin.
    this.facingVis += (this.facing - this.facingVis) * Math.min(1, dt * 16);

    if (this.bubble) this.bubble.update?.(dt);
  }

  // World positions of every joint.
  skeleton() {
    const c = this.cur;
    const f = this.facingVis;
    const legA = BONE.thigh * Math.cos(c.aH) + BONE.shin * Math.cos(c.aH + c.aK);
    const legB = BONE.thigh * Math.cos(c.bH) + BONE.shin * Math.cos(c.bH + c.bK);
    const hip = [this.x, this.y - Math.max(legA, legB) + this.yOff + this.bob];
    const spineA = Math.PI - c.lean;
    const chest = add(hip, BONE.spine, dir(spineA, f));
    const neckTop = add(chest, BONE.neck, dir(spineA - c.tilt * 0.5, f));
    const head = add(neckTop, BONE.head, dir(spineA - c.tilt, f));
    const shoulder = add(chest, -2, dir(spineA, f));

    const arm = (S, E, r) => {
      if (r && r.w > 0) {
        const fkElbow = add(shoulder, BONE.upper, dir(S, f));
        const fkHand = add(fkElbow, BONE.fore, dir(S + E, f));
        const goal = [fkHand[0] + (r.pt[0] - fkHand[0]) * r.w, fkHand[1] + (r.pt[1] - fkHand[1]) * r.w];
        return ik(shoulder, goal, BONE.upper, BONE.fore);
      }
      const elbow = add(shoulder, BONE.upper, dir(S, f));
      return { elbow, hand: add(elbow, BONE.fore, dir(S + E, f)) };
    };
    const leg = (H, K) => {
      const knee = add(hip, BONE.thigh, dir(H, f));
      return { knee, foot: add(knee, BONE.shin, dir(H + K, f)) };
    };
    const sk = {
      hip, chest, neckTop, head, shoulder,
      armA: arm(c.aS, c.aE, this.reach.a),
      armB: arm(c.bS, c.bE, this.reach.b),
      legA: leg(c.aH, c.aK),
      legB: leg(c.bH, c.bK),
    };
    if (!this.bodyRot) return sk;
    // Falling over: rotate every joint around the feet.
    const cs = Math.cos(this.bodyRot), sn = Math.sin(this.bodyRot);
    const px = this.x, py = this.y;
    const r = ([x, y]) => [px + (x - px) * cs - (y - py) * sn, py + (x - px) * sn + (y - py) * cs];
    for (const k of ['hip', 'chest', 'neckTop', 'head', 'shoulder']) sk[k] = r(sk[k]);
    for (const k of ['armA', 'armB']) { sk[k].elbow = r(sk[k].elbow); sk[k].hand = r(sk[k].hand); }
    for (const k of ['legA', 'legB']) { sk[k].knee = r(sk[k].knee); sk[k].foot = r(sk[k].foot); }
    return sk;
  }

  // Where a carried item sits: in front of the chest.
  holdPoint(itemW = 30) {
    const sk = this.skeleton();
    return [sk.shoulder[0] + this.facing * (itemW / 2 + 8), sk.shoulder[1] + 20];
  }

  // Head position, used for speech bubbles and catching.
  headPoint() {
    return this.skeleton().head;
  }

  bounds() {
    const sk = this.skeleton();
    const pts = [sk.head, sk.hip, sk.armA.hand, sk.armB.hand, sk.legA.foot, sk.legB.foot, sk.armA.elbow, sk.armB.elbow];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    y0 -= BONE.head;
    x0 -= BONE.head; x1 += BONE.head;
    if (this.label) y1 += 18;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  draw(ctx) {
    if (this.alpha <= 0 || this.scale <= 0.01) return;
    const sk = this.skeleton();
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    // Scale around the feet (pop-in / pop-out).
    ctx.translate(this.x, this.y);
    ctx.scale(this.scale, this.scale);
    ctx.translate(-this.x, -this.y);

    const lines = [
      [sk.hip, sk.chest], [sk.chest, sk.neckTop],
      [sk.shoulder, sk.armB.elbow], [sk.armB.elbow, sk.armB.hand],
      [sk.hip, sk.legB.knee], [sk.legB.knee, sk.legB.foot],
      [sk.hip, sk.legA.knee], [sk.legA.knee, sk.legA.foot],
      [sk.shoulder, sk.armA.elbow], [sk.armA.elbow, sk.armA.hand],
    ];
    const stroke = (style, w) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const [a, b] of lines) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sk.head[0], sk.head[1], BONE.head, 0, Math.PI * 2);
      ctx.stroke();
    };
    stroke(HALO, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(sk.head[0], sk.head[1], BONE.head, 0, Math.PI * 2);
    ctx.fill();
    stroke(this.color, 2.4);

    // Tiny eye so you can tell which way it's looking.
    const f = this.facingVis;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(sk.head[0] + 3.6 * f, sk.head[1] - 1.5, 1.3, 0, Math.PI * 2);
    ctx.fill();

    if (this.label) drawText(ctx, this.label, this.x, this.y + 12, { size: 15, color: this.color });
    ctx.restore();
  }
}
