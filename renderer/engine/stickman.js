// The stickman: a little skeleton made of lines.
//
// Angles (radians) are measured from "straight down": 0 = down, +π/2 = forward
// (the way it faces), π = up. Elbow/knee angles are relative to the parent bone.
// Every joint is driven by a spring toward the current pose, which gives the
// movement a bit of follow-through and overshoot for free.

import { INK, HALO, drawText, wrap } from './sketch.js';
import { clamp } from './clock.js';
import { drawMoveProp as drawPropOf, FAR_PROPS, PROP_REACH } from './moveprops.js';

export const SIZE = 1.3; // overall stickman size
const BONE = Object.fromEntries(Object.entries({ spine: 30, neck: 5, head: 10.5, upper: 16, fore: 15, thigh: 19, shin: 19 }).map(([k, v]) => [k, v * SIZE]));
// A slightly big head reads as cuter and gives the face room. The face was drawn
// for a head of 8.5; FACE_K scales it to the real size.
const FACE_K = 10.5 / 8.5;
// Their pixels (torso 38 px) to ours (spine + neck, ×SIZE): for a move's sideways step and air.
const MOVE_SYMBOLS = new Set(['note', 'exclam', 'question', 'heart', 'zzz']);
const MOVE_K = ((30 + 5) * SIZE) / 38;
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
  // Gestures (session 4). Arm angles: 0 = down, π/2 = forward, π = up; elbows relative.
  // Lying on its back, legs out along the floor (after a throw: then sit → crouch → stand).
  lieback: { lean: -1.5, tilt: 0.12, aS: 1.35, aE: 0.1, bS: 1.25, bE: 0.15, aH: 1.5,  aK: -0.05, bH: 1.45, bK: -0.1 },
  sit:     { lean: -0.06, tilt: 0.05, aS: 0.55, aE: 0.55, bS: 0.35, bE: 0.6,  aH: 1.5,  aK: -0.12, bH: 1.35, bK: -0.3 },
  big:     { lean: 0,    tilt: -0.08, aS: 1.65, aE: -0.12, bS: -1.65, bE: 0.12, aH: 0.12, aK: -0.04, bH: -0.12, bK: -0.04 },
  stop:    { lean: -0.05, tilt: -0.04, aS: 1.5, aE: 0.95, bS: -0.1,  bE: 0.2,  aH: 0.06, aK: -0.04, bH: -0.1, bK: -0.06 },
  scratch: { lean: 0,    tilt: 0.3,  aS: 2.55, aE: 1.95, bS: -0.1,  bE: 0.25, aH: 0.06, aK: -0.04, bH: -0.06, bK: -0.04 },
  type:    { lean: 0.14, tilt: 0.2,  aS: 1.1,  aE: 0.7,  bS: 0.95,  bE: 0.85, aH: 0.06, aK: -0.04, bH: -0.06, bK: -0.04 },
  thumbsup:{ lean: -0.02, tilt: -0.08, aS: 1.15, aE: 1.25, bS: -0.12, bE: 0.2, aH: 0.06, aK: -0.04, bH: -0.06, bK: -0.04 },
  nod:     { lean: 0.03, tilt: 0.05, aS: 0.15, aE: 0.25, bS: -0.12, bE: 0.2,  aH: 0.06, aK: -0.04, bH: -0.06, bK: -0.04 },
  raise:   { lean: -0.03, tilt: -0.1, aS: 2.85, aE: 0.12, bS: -0.1,  bE: 0.2,  aH: 0.06, aK: -0.04, bH: -0.06, bK: -0.04 },
  // Anticipation before moving off: knees bend, body leans back, arms swing back.
  ready:   { lean: -0.12, tilt: -0.06, aS: -0.4, aE: 0.5, bS: 0.35, bE: 0.45, aH: 0.35, aK: -0.7, bH: 0.15, bK: -0.55 },
  // Idle life (renderer/idle.js): what it does when nobody needs it.
  stretch: { lean: -0.14, tilt: -0.3, aS: 2.95, aE: 0.1, bS: -2.95, bE: -0.1, aH: 0.04, aK: -0.02, bH: -0.04, bK: -0.02 },
  yawn:    { lean: -0.08, tilt: -0.35, aS: 2.35, aE: 1.75, bS: -0.5, bE: 0.4, aH: 0.06, aK: -0.04, bH: -0.06, bK: -0.04 },
  read:    { lean: 0.06, tilt: 0.42, aS: 0.75, aE: 0.95, bS: 0.55, bE: 1.15, aH: 1.5, aK: -0.12, bH: 1.35, bK: -0.3 },
  sip:     { lean: -0.04, tilt: -0.12, aS: 2.05, aE: 1.75, bS: -0.12, bE: 0.2, aH: 0.06, aK: -0.04, bH: -0.06, bK: -0.04 },
  // Sitting on an edge (the top of a window, macOS climbing): legs hang down over it.
  perch:   { lean: 0.02, tilt: 0.06, aS: 0.45, aE: 0.55, bS: 0.3, bE: 0.6, aH: 1.45, aK: -1.45, bH: 1.3, bK: -1.32 },
  juggle:  { lean: 0, tilt: -0.22, aS: 1.0, aE: 0.6, bS: 1.0, bE: 0.6, aH: 0.08, aK: -0.04, bH: -0.08, bK: -0.04 },
};

// Faces. The mood follows the pose unless something sets one on purpose
// (setMood, or mood= on say/pose).
export const MOODS = new Set(['neutral', 'happy', 'surprised', 'confused', 'think', 'aha', 'ouch', 'sad', 'curious', 'angry', 'sleepy', 'sleep', 'yawn']);
const POSE_MOOD = { stretch: 'happy', yawn: 'yawn', read: 'curious', sip: 'happy', juggle: 'happy', thumbsup: 'happy', nod: 'happy', big: 'happy', scratch: 'confused', raise: 'curious', cheer: 'happy', wave: 'happy', surprised: 'surprised', think: 'think', shrug: 'confused', hit: 'ouch', down: 'ouch', catch: 'surprised', fly: 'happy' };

// How each mood moves (the research behind step 4: emotion reads from motion quality, not only
// from the face). Spring stiffness k and damping c for the joints while standing: happy is
// bouncy (light damping overshoots), surprised snaps fast, sad and sleepy move slowly and
// settle without a bounce. Damping ratio = c / (2 * sqrt(k)); neutral is the old 170 / 15.
// Walking and running keep their own (320 / 30), and imported moves are not affected.
const MOOD_SPRING = {
  happy: [240, 12], aha: [300, 15], surprised: [420, 21], curious: [190, 15], think: [120, 16],
  confused: [150, 15], sad: [80, 17], sleepy: [60, 15], sleep: [60, 15], yawn: [90, 16], angry: [360, 28], ouch: [380, 22],
};

// Posture for each feeling, added to standing and explaining poses when no move is playing:
// open and leaning back a little when happy or surprised, leaning in when curious, head and
// arms heavy when sad (open, forward bodies read as higher energy and mood, closed slumped
// ones as lower). lean + = forward, tilt + = head down, aS + / bS - = arms out and up.
const POSTURE = {
  happy: { lean: -0.03, tilt: -0.08, aS: 0.12, bS: -0.12 },
  aha: { lean: -0.05, tilt: -0.12, aS: 0.15, bS: -0.15 },
  surprised: { lean: -0.08, tilt: -0.12, aS: 0.25, bS: -0.25, aE: 0.2, bE: -0.2 },
  curious: { lean: 0.07 },
  think: { lean: -0.02, tilt: 0.06 },
  sad: { aE: -0.15, bE: -0.12 },
  angry: { lean: 0.06, tilt: 0.06, aE: 0.25, bE: 0.25 },
  sleepy: { lean: 0.05, tilt: 0.22, aS: -0.05, bS: 0.05 },
};
const POSTURE_POSES = new Set(['stand', 'explain', 'nod', 'point']);

// Smooth 1D noise (two octaves of value noise, -1 to 1): idle and talking motion that never
// visibly repeats, where the old sine waves looped every second or two (as in Perlin's Improv).
const hashN = (i, seed) => { const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
function noise1(x, seed = 0) {
  const n = (v) => { const i = Math.floor(v), f = v - i, u = f * f * (3 - 2 * f); return hashN(i, seed) * (1 - u) + hashN(i + 1, seed) * u; };
  return (n(x) + 0.5 * n(x * 2.1 + 17)) / 1.5;
}

// Poses that move the holding arm on purpose. In every other pose, a held
// one-hand object (gun, phone…) stays carried forward instead of, say, a rifle
// swinging over the head when the stickman is surprised.
const FREE_ARM_POSES = new Set(['sip', 'down', 'fly', 'float', 'hit', 'dangle', 'crouch', 'windup', 'release', 'point']);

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
    this.seed = Math.random() * 100; // its own noise, so two stickmen never move alike
    this.beatT = 0;                   // seconds until the next talking beat may come
    this.lastLevel = 0;               // voice loudness last frame (beats land on loud onsets)
    // Being alive: face, blinking, glances, squash & stretch.
    this.mood = null;        // set on purpose; null = follow the pose
    this.moodT = 0;          // seconds left for a set mood (Infinity = until changed)
    this.talking = false;    // mouth moves while a bubble types out
    this.blinkT = 0;
    this.nextBlink = 1 + Math.random() * 3;
    this.look = [0, 0];      // eye direction (-1..1), smoothed
    this.lookGoal = [0, 0];
    this.nextGlance = 3 + Math.random() * 4;
    this.glanceT = 0;
    this.squash = 0;         // + = squashed (wide, short), - = stretched (tall, thin)
    this.squashV = 0;
    this.tapFoot = false;    // impatient foot tap (while Claude is thinking)
    this.wasMoving = false;
    this.watch = null;       // a point (stage units) to keep the eyes on, e.g. the mouse
    this.watchUntil = 0;     // time (this.time) the watch expires
    // Idle life (renderer/idle.js). calm = a slow pose (sitting, reading, dozing): the
    // stage may draw it at the idle frame rate instead of 60 fps.
    this.kick = false;       // sitting: legs kick happily
    this.doze = false;       // asleep: head droops, slow deep breaths
    this.calm = false;
    // A ready-made body animation playing now (renderer/engine/moves.js, playMove).
    this.act = null;
    this.actGround = 0;  // 0..1: keep the lowest body point on the ground (fades out after a move)
    this.actRotEase = false; // after a flip: ease the left-over body rotation back to 0
    this.actDx = 0; this.actAir = 0;
    this.tumble = false; // thrown and spinning in the air (renderer/throw.js): rotate around the hip
    this.size = 1;       // the user's size setting (Settings → Size): drawn and measured scaled
  }

  // Jump straight to a pose (no springing), e.g. lying on the floor after a throw.
  snapPose(name) {
    const P = POSES[name];
    if (!P) return;
    this.setPose(name);
    for (const k of KEYS) { this.cur[k] = P[k]; this.vel[k] = 0; }
  }

  /**
   * Play a ready-made body animation. frames: Int16Array, 13 numbers per frame (see
   * tools/build-moves.js): x, air, rotation, torso, head, front arm (shoulder, elbow), back arm,
   * front leg (hip, knee), back leg, in degrees; the same joint convention as ours.
   * Returns a promise that resolves when it ends (or stopMove() is called).
   */
  playMove(move, frames, { loops = move.t || 1, speed = 1, mood = null, prop = null } = {}) {
    this.stopMove();
    return new Promise((resolve) => {
      this.act = { rot0: Math.atan2(Math.sin(this.bodyRot), Math.cos(this.bodyRot)), move, frames, n: move.c, t: 0, dur: (move.d * loops) / Math.max(0.2, speed), cyc: move.d / Math.max(0.2, speed), upper: !!move.h, resolve, prop, sym: MOVE_SYMBOLS.has(move.o) ? move.o : null, obj: move.o && !MOVE_SYMBOLS.has(move.o) ? move.o : null, symT: 0 };
      this.actRotEase = false;
      if (mood) this.setMood(mood, this.act.dur + 0.3);
    });
  }

  stopMove() {
    const a = this.act;
    if (!a) return;
    this.act = null;
    // A flip ends upright or nearly: take the shortest way back.
    this.bodyRot = Math.atan2(Math.sin(this.bodyRot), Math.cos(this.bodyRot));
    this.actRotEase = true;
    a.resolve();
  }

  // Sample the current frame of the move into this.cur (called after the springs).
  updateMove(dt) {
    const a = this.act;
    a.t += dt;
    if (a.t >= a.dur) { this.stopMove(); return; }
    const ph = ((a.t / a.cyc) % 1) * (a.n - 1);
    const i = Math.floor(ph), k = ph - i;
    const f0 = (a.move.s + i) * 13, f1 = (a.move.s + Math.min(a.n - 1, i + 1)) * 13;
    const v = (j) => (a.frames[f0 + j] + (a.frames[f1 + j] - a.frames[f0 + j]) * k);
    const rad = Math.PI / 180;
    // Blend in over 0.2 s and out over the last 0.2 s, so it starts and ends smoothly.
    const w = Math.min(1, a.t / 0.2, (a.dur - a.t) / 0.2 + (a.dur < 0.5 ? 1 : 0));
    const set = (key, val) => { this.cur[key] += (val - this.cur[key]) * w; this.vel[key] = 0; };
    set('lean', v(3) * rad); set('tilt', v(4) * rad);
    set('aS', v(5) * rad); set('aE', v(6) * rad); set('bS', v(7) * rad); set('bE', v(8) * rad);
    if (!a.upper) {
      set('aH', v(9) * rad); set('aK', v(10) * rad); set('bH', v(11) * rad); set('bK', v(12) * rad);
      // Rotation blends in from wherever the body is (a get-up starts from lying down) and
      // out toward the move's own last frame.
      const win = Math.min(1, a.t / 0.2);
      // Always the short way round: a flip's 360° is upright, not a spin back through 180°.
      const target = v(2) * rad * this.facing;
      const rot = a.rot0 + Math.atan2(Math.sin(target - a.rot0), Math.cos(target - a.rot0)) * win;
      const r = Math.atan2(Math.sin(rot), Math.cos(rot));
      this.bodyRot = r * (a.dur - a.t < 0.2 && a.dur >= 0.5 ? (a.dur - a.t) / 0.2 : 1);
      this.actDx = v(0) * MOVE_K * this.facing * w;
      this.actAir = v(1) * MOVE_K * w;
      this.actGround = 1;
    }
    a.symT += dt;
  }

  // Keep the eyes on a point for a few seconds (the mouse cursor, a thing being explained).
  watchPoint(pt, seconds = 4) {
    this.watch = pt;
    this.watchUntil = this.time + seconds;
  }

  // A jelly-like push: positive squashes, negative stretches; a spring wobbles it back.
  squish(amount) { this.squashV += amount * 16; }

  setMood(name, seconds = 2.5) {
    if (!MOODS.has(name)) return;
    this.mood = name;
    this.moodT = seconds;
  }

  faceMood() {
    if (this.mood) return this.mood;
    return POSE_MOOD[this.pose] || 'neutral';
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

    // Idle breathing so it never looks frozen (breathing is a rhythm, so it stays a wave, but its
    // depth wanders), and the head drifts on noise instead of a looping sine.
    tgt.lean += Math.sin(t * 2.1) * 0.015 * (1 + 0.4 * noise1(t * 0.3, this.seed));
    tgt.tilt += noise1(t * 0.45, this.seed + 1) * 0.05;

    if (this.pose === 'wave') tgt.aE = 0.5 + Math.sin(t * 11) * 0.55;
    if (this.pose === 'write') { tgt.aE += Math.sin(t * 19) * 0.22; tgt.aS += Math.sin(t * 8) * 0.08; }
    if (this.pose === 'explain') { tgt.aE += Math.sin(t * 3.3) * 0.25; tgt.bE += Math.sin(t * 2.7 + 1) * 0.2; }
    // Gesture animation.
    if (this.pose === 'scratch') tgt.aE += Math.sin(t * 15) * 0.18;
    if (this.pose === 'type') { tgt.aE += Math.sin(t * 21) * 0.13; tgt.bE += Math.sin(t * 21 + 1.7) * 0.13; }
    if (this.pose === 'nod') tgt.tilt += 0.32 * Math.max(0, Math.sin(t * 7));
    if (this.pose === 'big') { tgt.aS += Math.sin(t * 3) * 0.05; tgt.bS -= Math.sin(t * 3) * 0.05; }
    // Secondary motion from the mood: head tilts on a question, droops when sad.
    const mood = this.faceMood();
    if (mood === 'curious') tgt.tilt += 0.22;
    if (mood === 'confused') { tgt.tilt += 0.3; tgt.lean -= 0.03; }
    if (mood === 'sad') { tgt.tilt += 0.38; tgt.lean += 0.06; tgt.aS *= 0.5; tgt.bS *= 0.5; }
    if (POSTURE[mood] && POSTURE_POSES.has(this.pose) && !this.moving && !this.act) for (const [k, v] of Object.entries(POSTURE[mood])) tgt[k] += v;
    // Talking: a small wandering sway, and beats (below) instead of a constant bob.
    if (this.talking) { tgt.lean += noise1(t * 1.3, this.seed + 2) * 0.025; tgt.tilt += noise1(t * 1.7, this.seed + 3) * 0.05; }
    this.talkBeats(dt);
    // Impatient foot tap while waiting for Claude.
    if (this.tapFoot && !this.moving) { const tap = Math.max(0, Math.sin(t * 8)); tgt.aH += 0.22 * tap; tgt.aK -= 0.45 * tap; }
    // Idle life: kicking legs while sitting, juggling hands, dozing off.
    if (this.kick && (this.pose === 'sit' || this.pose === 'perch')) { tgt.aK += 0.3 * Math.sin(t * 5); tgt.bK += 0.3 * Math.sin(t * 5 + 2.2); }
    if (this.pose === 'juggle') { tgt.aS += 0.35 * Math.sin(t * 7); tgt.bS -= 0.35 * Math.sin(t * 7); }
    if (this.pose === 'read') tgt.tilt += 0.06 * Math.sin(t * 0.7);
    if (this.doze) { tgt.tilt = 0.75 + Math.sin(t * 1.3) * 0.08; tgt.lean = 0.12 + Math.sin(t * 1.3) * 0.03; }
    if (this.pose === 'dangle') { const s = Math.sin(t * 3.2) * 0.25; tgt.aH += s; tgt.bH += s; tgt.aS += s; tgt.bS += s; }
    // Flying: legs flutter in the wind. Floating: slow bob and lazy legs.
    if (this.pose === 'fly') { tgt.aK += Math.sin(t * 9) * 0.25; tgt.bK += Math.sin(t * 9 + 1.3) * 0.25; tgt.aS += Math.sin(t * 5) * 0.06; }
    if (this.pose === 'float') { tgt.aH += Math.sin(t * 1.7) * 0.12; tgt.bH += Math.sin(t * 1.7 + 2) * 0.12; tgt.aE += Math.sin(t * 2.2) * 0.15; }
    // Floating bobs; a happy stickman standing around does a tiny bounce.
    const bobTarget = this.pose === 'float' ? Math.sin(t * 2.1) * 5
      : mood === 'happy' && !this.moving && !this.held ? -Math.abs(Math.sin(t * 5)) * 2.2 : 0;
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

    // Follow-through: starting to move, the body lags back; stopping, it tips
    // forward and the head nods, then the springs settle it.
    if (this.moving !== this.wasMoving) {
      if (this.moving) this.vel.lean -= 1.4;
      else { this.vel.lean += 2.4; this.vel.tilt += 1.3; }
      this.wasMoving = this.moving;
    }
    // Spring every joint toward its target, with the mood's springiness when standing.
    const [k, c] = this.moving ? [320, 30] : this.act ? [170, 15] : MOOD_SPRING[mood] || [170, 15];
    // Implicit (backward Euler) velocity: stable at any frame time, so a stiff mood spring stays
    // steady at the overlay's ~20 fps idle rate, where the explicit step could start to ring.
    const kd = 1 + c * dt + k * dt * dt;
    for (const key of KEYS) {
      this.vel[key] = (this.vel[key] + k * (tgt[key] - this.cur[key]) * dt) / kd;
      this.cur[key] += this.vel[key] * dt;
    }
    if (this.act) this.updateMove(dt);
    else if (this.actGround > 0 || this.actRotEase) {
      this.bodyRot *= Math.max(0, 1 - dt * 10);
      this.actDx *= Math.max(0, 1 - dt * 10); this.actAir *= Math.max(0, 1 - dt * 10);
      this.actGround = Math.max(0, this.actGround - dt * 3);
      if (Math.abs(this.bodyRot) < 0.002 && this.actGround === 0) { this.bodyRot = 0; this.actRotEase = false; this.actDx = 0; this.actAir = 0; }
    }

    // Turning around squashes through zero width, like a quick spin.
    this.facingVis += (this.facing - this.facingVis) * Math.min(1, dt * 16);

    // Squash & stretch spring (stiff, a little bouncy).
    this.squashV += (-260 * this.squash - 13 * this.squashV) * dt;
    this.squash += this.squashV * dt;
    if (Math.abs(this.squash) < 1e-4 && Math.abs(this.squashV) < 1e-3) { this.squash = 0; this.squashV = 0; }

    // Blink every few seconds (sometimes twice).
    if (this.blinkT > 0) this.blinkT -= dt;
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blinkT = 0.13;
      this.nextBlink = Math.random() < 0.2 ? 0.25 : 2.2 + Math.random() * 3.5;
    }
    // Idle glances: when standing around, look somewhere else for a moment.
    const idle = !this.moving && this.pose === 'stand' && !this.bubble && !this.held;
    if (this.glanceT > 0) {
      this.glanceT -= dt;
      if (this.glanceT <= 0) this.lookGoal = [0, 0];
    } else if (idle) {
      this.nextGlance -= dt;
      if (this.nextGlance <= 0) {
        this.lookGoal = [Math.random() * 2 - 1, Math.random() * 1.2 - 0.7];
        this.glanceT = 0.9 + Math.random() * 0.8;
        this.nextGlance = 3.5 + Math.random() * 5;
      }
    } else this.lookGoal = [0, 0];
    let goal = this.lookGoal;
    if (this.watch && this.time < this.watchUntil) {
      // Eyes point at the watched spot: x relative to the way it faces, y up/down.
      const [hx, hy] = this.headPoint();
      const dx = (this.watch[0] - hx) * this.facing, dy = this.watch[1] - hy;
      const d = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, d / 60); // close by: eyes move less
      goal = [clamp((dx / d) * reach * 1.2, -1, 1), clamp((dy / d) * reach * 1.2, -1, 1)];
    }
    if (this.faceMood() === 'think') goal = [0.4, -1];
    this.look[0] += (goal[0] - this.look[0]) * Math.min(1, dt * 12);
    this.look[1] += (goal[1] - this.look[1]) * Math.min(1, dt * 12);
    if (this.mood && this.moodT !== Infinity) { this.moodT -= dt; if (this.moodT <= 0) this.mood = null; }

    if (this.bubble) this.bubble.update?.(dt);
  }

  // World positions of every joint, at the user's size (scaled around the feet). Everything
  // outside the stickman (bubbles, held things, hit tests, the ask box) uses this.
  skeleton() {
    const sk = this.rawSkeleton();
    const Z = this.size;
    if (Z === 1) return sk;
    const fx = this.x, fy = this.y;
    const m = ([x, y]) => [fx + (x - fx) * Z, fy + (y - fy) * Z];
    for (const k of ['hip', 'chest', 'neckTop', 'head', 'shoulder']) sk[k] = m(sk[k]);
    for (const k of ['armA', 'armB']) { sk[k].elbow = m(sk[k].elbow); sk[k].hand = m(sk[k].hand); }
    for (const k of ['legA', 'legB']) { sk[k].knee = m(sk[k].knee); sk[k].foot = m(sk[k].foot); }
    return sk;
  }

  // The same at size 1: draw() scales the canvas instead (line widths and the head grow too).
  rawSkeleton() {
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
        // The target is in world (sized) units; the bones here are at size 1.
        const pt = this.size === 1 ? r.pt : [this.x + (r.pt[0] - this.x) / this.size, this.y + (r.pt[1] - this.y) / this.size];
        const goal = [fkHand[0] + (pt[0] - fkHand[0]) * r.w, fkHand[1] + (pt[1] - fkHand[1]) * r.w];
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
    const moving = this.act || this.actGround > 0;
    if (!this.bodyRot && !moving && !this.tumble) return sk;
    // Falling over: rotate every joint around the feet. A ready-made move (a flip, a cartwheel)
    // rotates around the hip, like the program the moves come from.
    const cs = Math.cos(this.bodyRot), sn = Math.sin(this.bodyRot);
    const [px, py] = moving || this.tumble ? hip : [this.x, this.y];
    const map = (fn) => {
      for (const k of ['hip', 'chest', 'neckTop', 'head', 'shoulder']) sk[k] = fn(sk[k]);
      for (const k of ['armA', 'armB']) { sk[k].elbow = fn(sk[k].elbow); sk[k].hand = fn(sk[k].hand); }
      for (const k of ['legA', 'legB']) { sk[k].knee = fn(sk[k].knee); sk[k].foot = fn(sk[k].foot); }
    };
    if (this.bodyRot) map(([x, y]) => [px + (x - px) * cs - (y - py) * sn, py + (x - px) * sn + (y - py) * cs]);
    if (moving && !this.tumble) {
      // The lowest point of the body touches the ground (hands in a handstand, the back when
      // lying down), lifted by the move's air; plus its sideways step.
      let low = sk.head[1] + BONE.head;
      for (const p of [sk.hip, sk.chest, sk.neckTop, sk.armA.elbow, sk.armA.hand, sk.armB.elbow, sk.armB.hand, sk.legA.knee, sk.legA.foot, sk.legB.knee, sk.legB.foot]) low = Math.max(low, p[1]);
      const dy = (this.y + this.yOff + this.bob - this.actAir - low) * this.actGround;
      const dx = this.actDx;
      if (dx || dy) map(([x, y]) => [x + dx, y + dy]);
    }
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
    const sk = this.rawSkeleton();
    const pts = [sk.head, sk.hip, sk.armA.hand, sk.armB.hand, sk.legA.foot, sk.legB.foot, sk.armA.elbow, sk.armB.elbow];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    y0 -= BONE.head;
    x0 -= BONE.head; x1 += BONE.head;
    // A move's floating symbols (♪, Zzz) and held thing count too (Linux clips drawing to these).
    if (this.act?.sym) { y0 -= 70; x0 -= 40; x1 += 40; }
    if (this.act?.obj) {
      x0 -= 50; x1 += 50; y0 -= 60; // held things reach past the hands
      // A kicked ball, an arrow, a beam: far out in front (Linux clips drawing to the bounds).
      if (FAR_PROPS.has(this.act.obj)) { if (this.facing > 0) x1 += PROP_REACH; else x0 -= PROP_REACH; y0 -= 160; }
    }
    if (this.label) y1 += 18 * this.labelLines().length;
    // Drawn scaled around the feet (pop-in, a giant, a tiny one): the box scales the same way.
    if (this.scale * this.size !== 1 && this.scale > 0) {
      const S = this.scale * this.size, fx = this.x, fy = this.y;
      x0 = fx + (x0 - fx) * S; x1 = fx + (x1 - fx) * S; y0 = fy + (y0 - fy) * S; y1 = fy + (y1 - fy) * S;
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  draw(ctx) {
    if (this.alpha <= 0 || this.scale <= 0.01) return;
    const sk = this.rawSkeleton();
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    // Scale around the feet (pop-in / pop-out).
    ctx.translate(this.x, this.y);
    ctx.scale(this.scale * this.size, this.scale * this.size);
    // Squash & stretch around the feet (volume roughly kept: wider when shorter).
    const sq = clamp(this.squash, -0.35, 0.35);
    if (sq) ctx.scale(1 + sq * 0.6, 1 - sq);
    ctx.translate(-this.x, -this.y);

    // Running fast: a few motion lines streak behind the body.
    if (this.moving && this.gait === 'run') {
      ctx.save();
      ctx.strokeStyle = this.color;
      ctx.globalAlpha *= 0.35;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const back = -this.facing;
      [[sk.chest, 22], [sk.hip, 30], [sk.legA.knee, 16]].forEach(([p, len], i) => {
        const wob = Math.sin(this.phase * 2 + i * 1.7) * 4;
        const x0 = p[0] + back * 12, y0 = p[1] + i * 3 - 4;
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + back * (len + wob), y0);
      });
      ctx.stroke();
      ctx.restore();
    }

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

    if (this.act?.obj) drawPropOf(ctx, this, sk, this.act.obj, (this.act.t / this.act.cyc) % 1);
    // The face turns with the head (upside down in a flip, sideways when lying down).
    const headRot = this.act || this.actGround > 0 || this.tumble ? Math.atan2(sk.head[0] - sk.neckTop[0], sk.neckTop[1] - sk.head[1]) : 0;
    if (headRot) { ctx.save(); ctx.translate(sk.head[0], sk.head[1]); ctx.rotate(headRot); ctx.translate(-sk.head[0], -sk.head[1]); }
    this.drawFace(ctx, sk.head);
    if (headRot) ctx.restore();
    if (this.act?.sym) this.drawMoveSymbol(ctx, sk);

    // Long labels wrap onto two lines so neighbours' names don't run into each other.
    this.labelLines().forEach((l, i) => drawText(ctx, l, this.x, this.y + 12 + i * 15, { size: 15, color: this.color }));
    ctx.restore();
  }

  // Little symbols some moves come with: notes for a dance, "!", "?", a heart, "Zzz".
  drawMoveSymbol(ctx, sk) {
    const a = this.act;
    const [x, y] = sk.head;
    const t = a.symT;
    if (a.sym === 'note' || a.sym === 'heart' || a.sym === 'zzz') {
      const glyph = a.sym === 'note' ? ['♪', '♫'] : a.sym === 'heart' ? ['♥', '♥'] : ['z', 'Z'];
      const color = a.sym === 'heart' ? '#c62f4a' : a.sym === 'note' ? '#8250df' : '#57606a';
      for (let i = 0; i < 2; i++) {
        const k = ((t / 1.6) + i / 2) % 1;
        drawText(ctx, glyph[i], x + this.facing * (14 + k * 16) + Math.sin(k * 6 + i) * 5, y - 16 - k * 44, { size: 15 + k * 6, color, alpha: Math.sin(k * Math.PI) });
      }
    } else {
      const glyph = a.sym === 'exclam' ? '!' : '?';
      const pop = Math.min(1, t / 0.25);
      drawText(ctx, glyph, x + this.facing * 6, y - 26 - pop * 4, { size: 22 * (0.6 + 0.4 * pop), color: a.sym === 'exclam' ? '#cf222e' : '#0969da', alpha: Math.min(1, (a.dur - a.t) / 0.3) });
    }
  }

  labelLines() {
    if (!this.label) return [];
    if (this._lblKey !== this.label) {
      const lines = wrap(this.label, 15, 96);
      this._lbl = lines.length > 2 ? [lines[0], `${lines.slice(1).join(' ').slice(0, 16)}…`] : lines;
      this._lblKey = this.label;
    }
    return this._lbl;
  }

  // Beat gestures while talking (as teachers do on stressed words, BEAT): a quick nod and a flick
  // of the explaining forearm, as a kick to the joint springs so they move and settle naturally.
  // With the voice on they land where the audio gets loud after a quiet moment (a word
  // stressed or starting a phrase); with no audio, every 0.5 to 1.2 s while the bubble types.
  // Not while walking or playing a move; pointing keeps its arm still and only nods.
  talkBeats(dt) {
    this.beatT -= dt;
    const lv = this.talking ? this.voiceLevel?.() : null;
    const onset = lv != null && this.lastLevel < 0.35 && lv >= 0.6;
    this.lastLevel = lv ?? 0;
    if (!this.talking || this.moving || this.act || this.beatT > 0) return;
    if (lv != null ? !onset : Math.random() > dt * 2.5) return;
    this.beatT = lv != null ? 0.35 : 0.5 + Math.random() * 0.7;
    this.vel.tilt += 1.1 + Math.random() * 0.5;
    if (this.pose !== 'point' && !(this.held?.kind === 'icon')) this.vel.aE += (Math.random() < 0.5 ? 1 : -1) * (2 + Math.random());
    else if (this.pose === 'point') return;
    this.vel.bE += (Math.random() < 0.5 ? 1 : -1) * 1.2;
  }

  // A four-point star (the aha moment), drawn in the face's scaled space.
  drawSparkle(ctx, x, y, r) {
    ctx.save();
    ctx.fillStyle = '#f2b705';
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, d = i % 2 ? r * 0.32 : r;
      ctx[i ? 'lineTo' : 'moveTo'](x + Math.sin(a) * d, y - Math.cos(a) * d);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // A tiny face on the side it is looking at: two eyes and a mouth that show the mood.
  drawFace(ctx, head) {
    const f = this.facingVis;
    const mood = this.faceMood();
    const R = BONE.head / FACE_K;
    const cx = head[0] + f * R * 0.3 + this.look[0] * f * 1.9;
    const ey = head[1] - R * 0.12 + this.look[1] * 1.7;
    const gap = 2.9 * Math.max(0.25, Math.abs(f)); // eyes close up while turning
    const eyes = [[cx - gap, ey], [cx + gap, ey]];
    // A blink closes through half-shut and opens the same way (0.13 s: half, shut, half).
    const bt = this.blinkT > 0 ? 1 - this.blinkT / 0.13 : -1;
    const open = bt < 0 ? 1 : bt < 0.3 || bt > 0.7 ? 0.5 : 0.12;
    const ink = this.color;
    ctx.save();
    ctx.translate(head[0], head[1]);
    ctx.scale(FACE_K, FACE_K);
    ctx.translate(-head[0], -head[1]);
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.4;
    const dot = (x, y, r, ry = r) => { ctx.beginPath(); ctx.ellipse(x, y, r, Math.max(0.3, ry), 0, 0, Math.PI * 2); ctx.fill(); };
    const path = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };

    // Eyes
    if (mood === 'happy') {
      for (const [x, y] of eyes) { ctx.beginPath(); ctx.arc(x, y + 0.9, 1.7, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); } // ^ ^
    } else if (mood === 'ouch') {
      const [[x1, y1], [x2, y2]] = eyes;
      path([[x1 - 1.5, y1 - 1.4], [x1 + 1.2, y1], [x1 - 1.5, y1 + 1.4]]); // > <
      path([[x2 + 1.5, y2 - 1.4], [x2 - 1.2, y2], [x2 + 1.5, y2 + 1.4]]);
    } else if (mood === 'sleep' || mood === 'yawn') {
      for (const [x, y] of eyes) { ctx.beginPath(); ctx.arc(x, y - 0.6, 1.6, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke(); } // closed: ‿ ‿
    } else if (mood === 'sleepy') {
      for (const [x, y] of eyes) { dot(x, y + 0.5, 1.2, 0.7 * open); path([[x - 1.7, y - 0.4], [x + 1.7, y - 0.4]]); } // heavy lids
    } else if (mood === 'surprised' || mood === 'aha') {
      for (const [x, y] of eyes) dot(x, y, 1.75, 1.95 * open);
    } else {
      for (const [x, y] of eyes) dot(x, y, 1.2, 1.6 * open);
    }
    // Brows: at this size they say more than the eyes do, so every feeling has its own.
    if (mood === 'confused') { path([[eyes[1][0] - 1.6, ey - 4.2], [eyes[1][0] + 1.8, ey - 5.3]]); path([[eyes[0][0] - 1.4, ey - 3.4], [eyes[0][0] + 1.4, ey - 3.4]]); }
    if (mood === 'curious') { path([[eyes[0][0] - 1.4, ey - 3.8], [eyes[0][0] + 1.4, ey - 4.0]]); path([[eyes[1][0] - 1.4, ey - 4.8], [eyes[1][0] + 1.4, ey - 5.1]]); } // one up: "hm?"
    if (mood === 'surprised' || mood === 'aha') for (const [x] of eyes) path([[x - 1.4, ey - 4.9], [x, ey - 5.5], [x + 1.4, ey - 4.9]]); // arched high
    if (mood === 'happy') for (const [x] of eyes) path([[x - 1.3, ey - 3.6], [x, ey - 4.1], [x + 1.3, ey - 3.6]]);
    if (mood === 'think') { path([[eyes[0][0] - 1.4, ey - 3.3], [eyes[0][0] + 1.4, ey - 3.0]]); path([[eyes[1][0] - 1.4, ey - 4.3], [eyes[1][0] + 1.4, ey - 4.6]]); }
    if (mood === 'ouch') { path([[eyes[0][0] - 1.6, ey - 3.0], [eyes[0][0] + 1.3, ey - 3.9]]); path([[eyes[1][0] - 1.3, ey - 3.9], [eyes[1][0] + 1.6, ey - 3.0]]); } // squeezed up in the middle
    if (mood === 'sad') { path([[eyes[0][0] - 1.6, ey - 3.6], [eyes[0][0] + 1.4, ey - 4.6]]); path([[eyes[1][0] - 1.4, ey - 4.6], [eyes[1][0] + 1.6, ey - 3.6]]); }
    if (mood === 'angry') { path([[eyes[0][0] - 1.7, ey - 4.6], [eyes[0][0] + 1.5, ey - 3.2]]); path([[eyes[1][0] - 1.5, ey - 3.2], [eyes[1][0] + 1.7, ey - 4.6]]); } // brows down in the middle

    // Mouth
    const mx = cx + f * 0.6, my = head[1] + R * 0.42;
    if (mood === 'yawn') {
      ctx.beginPath(); ctx.ellipse(mx, my + 0.6, 2.2, 3.0, 0, 0, Math.PI * 2); ctx.fillStyle = ink; ctx.fill(); // big O
    } else if (mood === 'sleep') {
      ctx.beginPath(); ctx.ellipse(mx, my + 0.4, 0.9, 1.0 + 0.4 * Math.sin(this.time * 1.3), 0, 0, Math.PI * 2); ctx.stroke(); // tiny snore
    } else if (this.talking && mood !== 'ouch') {
      // With the voice on, the mouth opens as loud as the audio is (renderer/voice.js level);
      // otherwise (typing only, or audio not ready) the old flap.
      const lv = this.voiceLevel?.();
      const o = lv == null ? 0.35 + 0.65 * Math.abs(Math.sin(this.time * 17)) : lv;
      ctx.beginPath(); ctx.ellipse(mx, my, 2.1, 1.7 * o + 0.3, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (mood === 'happy' || mood === 'aha') {
      ctx.beginPath(); ctx.arc(mx, my - 1.4, 3.3, Math.PI * 0.12, Math.PI * 0.88); ctx.closePath();
      ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); // open grin
    } else if (mood === 'surprised') {
      ctx.beginPath(); ctx.ellipse(mx, my + 0.4, 1.5, 1.9, 0, 0, Math.PI * 2); ctx.stroke(); // o
    } else if (mood === 'confused' || mood === 'ouch') {
      path([[mx - 2.8, my + 0.4], [mx - 1, my - 0.6], [mx + 0.8, my + 0.6], [mx + 2.6, my - 0.4]]); // wavy
    } else if (mood === 'think') {
      path([[mx - 0.6 * f, my + 0.3], [mx + 2.4 * f, my - 0.5]]); // small sideways mouth
    } else if (mood === 'angry') {
      path([[mx - 2.4, my + 0.6], [mx + 2.4, my + 0.6]]); // tight flat mouth
    } else if (mood === 'sad') {
      ctx.beginPath(); ctx.arc(mx, my + 2.6, 2.6, Math.PI * 1.18, Math.PI * 1.82); ctx.stroke();
    } else if (mood === 'curious') {
      ctx.beginPath(); ctx.ellipse(mx, my + 0.3, 1.1, 1.2, 0, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(mx, my - 1.2, 2.5, Math.PI * 0.18, Math.PI * 0.82); ctx.stroke(); // calm smile
    }
    // Aha: a sparkle by the head that pulses, talking or not (surprised has none, so the two no
    // longer look alike).
    if (mood === 'aha') this.drawSparkle(ctx, head[0] + f * R * 1.25, head[1] - R * 0.95, 3.4 + 0.7 * Math.sin(this.time * 7));
    ctx.restore();
  }
}
