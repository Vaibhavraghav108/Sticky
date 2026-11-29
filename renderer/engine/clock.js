// Frame clock + tweens. Every animation in the engine is a tween that resolves a
// promise when done, so scripts can simply `await` each action.

export const ease = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  // Very smooth start and stop (smootherstep): for things gliding into place.
  smooth: (t) => t * t * t * (t * (t * 6 - 15) + 10),
  // A gentle overshoot: arrives, goes a touch past, settles back.
  softBack: (t) => {
    const c1 = 1.1, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  // Walking: speed ramps up over the first 15%, steady, ramps down over the last 15%.
  walk: (t) => {
    const a = 0.15, v = 1 / (1 - a);
    if (t < a) return (v * t * t) / (2 * a);
    if (t > 1 - a) return 1 - (v * (1 - t) * (1 - t)) / (2 * a);
    return v * (t - a / 2);
  },
  backOut: (t) => {
    const c1 = 1.9, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
};

export class Clock {
  constructor() {
    this.tweens = new Set();
    this.speed = 1;
    this.paused = false;
    this.aborted = false;
  }

  // Animate over `ms` milliseconds, calling fn(easedProgress) every frame.
  tween(ms, fn, e = ease.inOut) {
    if (this.aborted) {
      fn(e(1));
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.tweens.add({ t: 0, dur: Math.max(1, ms), fn, e, resolve });
      fn(e(0));
    });
  }

  wait(ms) {
    return this.tween(ms, () => {}, ease.linear);
  }

  update(dtMs) {
    if (this.paused) return;
    for (const tw of [...this.tweens]) {
      tw.t += dtMs * this.speed;
      const p = Math.min(1, tw.t / tw.dur);
      tw.fn(tw.e(p));
      if (p >= 1) {
        this.tweens.delete(tw);
        tw.resolve();
      }
    }
  }

  // Jump every running tween to its end; new tweens finish instantly until reset().
  abort() {
    this.paused = false;
    this.aborted = true;
    for (const tw of [...this.tweens]) {
      tw.fn(tw.e(1));
      tw.resolve();
    }
    this.tweens.clear();
  }

  reset() {
    this.paused = false;
    this.aborted = false;
  }
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
