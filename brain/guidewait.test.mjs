// node --test brain/guidewait.test.mjs — guidance: when the next step is asked, when the
// highlight goes. A fake clock; change events shaped like brain/windowcast.py's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { StepWatch, SETTLE_MS, TYPE_PAUSE_MS, MIN_GAP_MS } = createRequire(import.meta.url)('./guidewait.js');

function rig() {
  let t = 0;
  const timers = new Map();
  let id = 0;
  const log = [];
  const w = new StepWatch({
    now: () => t,
    setTimer: (fn, ms) => { timers.set(++id, { fn, at: t + ms }); return id; },
    clearTimer: (k) => timers.delete(k),
    onAsk: () => log.push(['ask', t]),
    onMoved: () => log.push(['moved', t]),
    onRestore: () => log.push(['restore', t]),
  });
  const advance = (ms) => {
    const end = t + ms;
    for (;;) {
      const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      timers.delete(next[0]);
      t = next[1].at;
      next[1].fn();
    }
    t = end;
  };
  return { w, log, advance, at: () => t };
}

const FIELD = [560, 290, 880, 328];
const KEY = (x) => ({ frac: 0.0003, act: [[x, 296, x + 16, 320, 6]], base: [[572, 296, x + 16, 320, 20]] });
const asks = (log) => log.filter((e) => e[0] === 'ask').map((e) => e[1]);

test('a tap: asked once the screen is quiet for SETTLE_MS', () => {
  const { w, log, advance } = rig();
  w.thinking(1920 * 1200); w.begin({ wait: 'tap', box: [100, 40, 300, 80] });
  advance(2000);
  w.change({ frac: 0.3, act: [[0, 0, 1920, 1100, 9000]], base: [[0, 0, 1920, 1100, 9000]] }); // new page
  advance(300);
  w.change({ frac: 0.05, act: [[0, 400, 1920, 900, 1500]], base: [[0, 0, 1920, 1100, 9000]] }); // images arrive
  advance(SETTLE_MS - 1);
  assert.deepEqual(asks(log), []);
  advance(1);
  assert.deepEqual(asks(log), [2300 + SETTLE_MS]);
  assert.ok(log.some((e) => e[0] === 'moved'), 'the highlight went with the new page');
});

test('typing a word in a type step: asked after the typing pause, not between letters', () => {
  const { w, log, advance, at } = rig();
  w.thinking(1920 * 1200); w.begin({ wait: 'type', box: FIELD });
  advance(1500);
  w.change({ frac: 0.002, act: [[560, 290, 880, 328, 80]], base: [[560, 290, 880, 328, 80]] }); // focus ring
  for (let i = 0; i < 5; i++) { advance(i === 2 ? 900 : 250); w.change(KEY(572 + i * 9)); } // a slow letter mid-word
  const last = at();
  advance(TYPE_PAUSE_MS - 1);
  assert.deepEqual(asks(log), []);
  advance(1);
  assert.deepEqual(asks(log), [last + TYPE_PAUSE_MS]);
  assert.deepEqual(log[0][0], 'moved', 'typing in the lit field takes the highlight away');
});

test('typing during a tap step waits for the pause too', () => {
  const { w, log, advance, at } = rig();
  w.thinking(1920 * 1200); w.begin({ wait: 'tap', box: FIELD });
  advance(1500);
  for (let i = 0; i < 4; i++) { w.change(KEY(572 + i * 9)); advance(i < 3 ? 400 : 0); }
  const last = at();
  advance(SETTLE_MS + 100);
  assert.deepEqual(asks(log), [], 'asked between letters');
  advance(TYPE_PAUSE_MS);
  assert.deepEqual(asks(log), [last + TYPE_PAUSE_MS]);
});

test('a hover that goes back is not progress, and the highlight comes back', () => {
  const { w, log, advance } = rig();
  w.thinking(1920 * 1200); w.begin({ wait: 'tap', box: [100, 40, 300, 80] });
  advance(2000);
  w.change({ frac: 0.001, act: [[110, 44, 290, 76, 40]], base: [[110, 44, 290, 76, 40]] }); // hover on the target
  advance(200);
  w.change({ frac: 0.001, act: [[110, 44, 290, 76, 40]], base: [] }); // pointer left
  advance(3000);
  assert.deepEqual(log.map((e) => e[0]), ['moved', 'restore']);
});

test('never sooner than MIN_GAP_MS after the step was shown', () => {
  const { w, log, advance } = rig();
  w.thinking(1920 * 1200); w.begin({ wait: 'tap', box: [100, 40, 300, 80] });
  advance(100);
  w.change({ frac: 0.3, act: [[0, 0, 1920, 1100, 9000]], base: [[0, 0, 1920, 1100, 9000]] });
  advance(5000);
  assert.deepEqual(asks(log), [Math.max(MIN_GAP_MS, 100 + SETTLE_MS)]);
});

test('private steps never ask by themselves', () => {
  const { w, log, advance } = rig();
  w.thinking(1920 * 1200); w.begin({ wait: 'done', box: null });
  for (let i = 0; i < 8; i++) { w.change(KEY(572 + i * 9)); advance(200); }
  advance(10000);
  assert.deepEqual(asks(log), []);
});

test('a carousel moving while the model thought is ignored for that step', () => {
  const { w, log, advance } = rig();
  const carousel = { frac: 0.08, act: [[200, 500, 1700, 900, 2800]], base: [[200, 500, 1700, 900, 2800]] };
  w.thinking(1920 * 1200);
  w.change(carousel);
  w.begin({ wait: 'tap', box: [100, 40, 300, 80] });
  assert.equal(w.touchedWhileThinking([100, 40, 300, 80]), false);
  for (let i = 0; i < 10; i++) { advance(700); w.change(carousel); }
  advance(3000);
  assert.deepEqual(log, [], 'the carousel took the highlight or asked a step');
  w.change({ frac: 0.3, act: [[0, 0, 1920, 1100, 9000]], base: [[0, 0, 1920, 1100, 9000]] }); // the user tapped
  advance(SETTLE_MS);
  assert.equal(asks(log).length, 1);
});

test('the user acting while the model thinks makes the answer stale', () => {
  const { w } = rig();
  w.thinking(1920 * 1200);
  w.change(KEY(580));
  assert.equal(w.touchedWhileThinking(FIELD), true, 'typed into the field the answer points at');
  assert.equal(w.touchedWhileThinking([1200, 40, 1300, 80]), false);
  w.change({ frac: 0.4, act: [[0, 0, 1920, 1150, 12000]], base: [] });
  assert.equal(w.touchedWhileThinking([1200, 40, 1300, 80]), true, 'scrolled');
});
