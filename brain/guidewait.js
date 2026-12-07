// Guidance (D-030): when to ask for the next step, and when the highlight must go. Fed by the
// change events of brain/windowcast.py (brain/changegrid.py: never a blinking caret). Kept apart
// from brain/guidance.js (which needs Electron) so the timing can be tested with a fake clock.
//
//   tap step   a real change, then quiet for SETTLE_MS → ask the next step
//   type step  keystrokes, then a pause of TYPE_PAUSE_MS → ask (Next / "done" still work)
//   typing seen during a tap step (the model asked to tap a field and the user typed on)
//              → also wait for the typing pause, not for the first quiet moment
//   private    never automatic: the user says done. A picture taken while a password or a PIN
//              is being typed is exactly what "private" must never send.
//
// Only a change that is still there when it goes quiet counts: a hover that lit a menu and went
// back when the pointer moved on is not progress (the highlight comes back too).
// Page animations (a carousel, a ticker, a spinner) are learned while the model is thinking —
// the user is waiting then, so whatever moves is the page itself — and ignored for that step.

// Shortened 2026-12-07 (owner: "I want snappy"): was 800 / 1500 / 1200.
const SETTLE_MS = 500;        // tap: quiet this long after the last change → the new screen is drawn
const TYPE_PAUSE_MS = 1000;   // typing: a pause this long → the word is finished
const MIN_GAP_MS = 700;       // never ask sooner than this after a step was shown
const MOVED_MIN = 0.02;       // share of grid cells changing at once: a scroll or a new page
const NEAR_PX = 24;           // a change this close to the highlighted thing takes the highlight
const SMALL_FRAC = 0.01;      // a change smaller than this is keystroke-sized
const TYPING_HITS = 3;        // this many small changes…
const TYPING_SPAN_MS = 2500;  // …within this long: the user is typing
const AMBIENT_PAD = 8;

const WHOLE = 0.5;            // a change box over half the window: the page itself moved (scroll)

const pad = (b, p) => [b[0] - p, b[1] - p, b[2] + p, b[3] + p];
const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const meets = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];

class StepWatch {
  constructor({ now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout, onAsk = () => {}, onMoved = () => {}, onRestore = () => {} } = {}) {
    Object.assign(this, { now, setTimer, clearTimer, onAsk, onMoved, onRestore });
    this.mode = 'idle';
    this.busyActs = [];
    this.ambient = [];
    this.timer = null;
    this.reset();
  }

  reset() {
    this.clearTimer(this.timer);
    this.timer = null;
    this.wait = null;
    this.box = null;
    this.changed = false;
    this.moved = false;
    this.lastBase = [];
    this.small = [];
  }

  // A step is being asked: whatever moves now is the page itself (or the user acting early).
  // winArea: the shared window's w × h in px.
  thinking(winArea = Infinity) {
    this.reset();
    this.mode = 'think';
    this.winArea = winArea;
    this.busyActs = [];
  }

  // Did the user act while the model was thinking, on this box (typed into the field, tapped it)
  // or on the whole page (scrolled, a new page)? Then the answer was written for a screen that
  // is already gone.
  touchedWhileThinking(box) {
    return this.busyActs.some((b) => area(b) > WHOLE * this.winArea || (box && meets(b, pad(box, NEAR_PX))));
  }

  // A step is on screen. wait: 'tap' | 'type' | 'done' (manual) | null; box in window px.
  begin({ wait = null, box = null } = {}) {
    this.reset();
    this.wait = wait;
    this.box = box;
    this.shownAt = this.now();
    // What moved while the model thought, away from the new target, is the page animating.
    // A box over half the window (the user scrolled) is not an animation and would hide everything.
    this.ambient = this.busyActs.filter((b) => area(b) <= WHOLE * this.winArea && (!box || !meets(b, pad(box, NEAR_PX)))).map((b) => pad(b, AMBIENT_PAD)).slice(0, 16);
    this.busyActs = [];
    this.mode = 'wait';
  }

  change({ frac = 0, act = [], base = [] } = {}) {
    if (this.mode === 'think') { for (const b of act) if (this.busyActs.length < 32) this.busyActs.push(b); return; }
    if (this.mode !== 'wait') return;
    const own = (b) => !this.ambient.some((a) => inside(b, a));
    const acts = act.filter(own);
    if (!acts.length) return; // only the page's own animation
    // frac counts the animation's cells too: keep only this change's share (box[4] = its cells).
    const cells = (bs) => bs.reduce((n, b) => n + (Number(b[4]) || 0), 0);
    const all = cells(act);
    frac = all ? frac * cells(acts) / all : frac;
    if (!this.moved && (frac >= MOVED_MIN || (this.box && acts.some((b) => meets(b, pad(this.box, NEAR_PX)))))) {
      this.moved = true;
      this.onMoved();
    }
    if (this.wait !== 'tap' && this.wait !== 'type') return;
    this.changed = true;
    this.lastBase = base.filter(own);
    const t = this.now();
    if (frac < SMALL_FRAC) this.small.push(t);
    this.small = this.small.filter((s) => t - s <= TYPING_SPAN_MS);
    const typing = this.wait === 'type' || this.small.length >= TYPING_HITS;
    const due = Math.max(typing ? TYPE_PAUSE_MS : SETTLE_MS, MIN_GAP_MS - (t - this.shownAt));
    this.clearTimer(this.timer);
    this.timer = this.setTimer(() => this.quiet(), due);
  }

  quiet() {
    this.timer = null;
    if (this.mode !== 'wait') return;
    if (!this.lastBase.length) {
      // Everything went back (a hover, a menu that closed): no progress. Show the light again.
      this.changed = false;
      this.small = [];
      if (this.moved) { this.moved = false; this.onRestore(); }
      return;
    }
    this.mode = 'idle';
    this.onAsk();
  }

  stop() { this.reset(); this.mode = 'idle'; }
}

module.exports = { StepWatch, SETTLE_MS, TYPE_PAUSE_MS, MIN_GAP_MS, MOVED_MIN };
