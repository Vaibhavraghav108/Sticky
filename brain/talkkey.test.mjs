// The hold-to-talk key: raw portal/hook events become one down and one up (brain/talkkey.js).
// Run: node --test brain/talkkey.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { HoldKey, prettyTrigger } = createRequire(import.meta.url)('./talkkey.js');

// A fake clock: timers fire when time is advanced past them.
function rig(opts = {}) {
  let t = 0, nextId = 1;
  const timers = new Map();
  const log = [];
  const key = new HoldKey({
    onDown: () => log.push(['down', t]), onUp: () => log.push(['up', t]),
    now: () => t,
    setTimer: (fn, ms) => { const id = nextId++; timers.set(id, { fn, at: t + ms }); return id; },
    clearTimer: (id) => timers.delete(id),
    ...opts,
  });
  const advance = (ms) => {
    const end = t + ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      t = due[1].at;
      timers.delete(due[0]);
      due[1].fn();
    }
    t = end;
  };
  return { key, log, advance };
}

test('a hold with key repeat and a release gives one down and one up', () => {
  const { key, log, advance } = rig();
  key.down();
  advance(500);
  for (let i = 0; i < 20; i++) { key.down(); advance(30); }
  key.up();
  assert.deepEqual(log.map((e) => e[0]), ['down', 'up']);
  assert.equal(log[1][1], 1100);
});

test('a lost release after key repeat ends when the repeats stop', () => {
  const { key, log, advance } = rig();
  key.down();
  advance(500);
  for (let i = 0; i < 10; i++) { key.down(); advance(30); }
  advance(1000); // no Deactivated came (seen on GNOME 50)
  assert.deepEqual(log.map((e) => e[0]), ['down', 'up']);
  assert.ok(log[1][1] <= 500 + 10 * 30 + 300);
});

test('a short tap (no repeat) waits for the release, and a missing one ends at the limit', () => {
  const { key, log, advance } = rig({ maxMs: 30000 });
  key.down();
  advance(5000);
  assert.deepEqual(log.map((e) => e[0]), ['down']); // still held: no repeat clock yet
  advance(25000);
  assert.deepEqual(log.map((e) => e[0]), ['down', 'up']);
  assert.equal(log[1][1], 30000);
});

test('an up without a down, and a second up, do nothing', () => {
  const { key, log } = rig();
  key.up();
  key.down();
  key.up();
  key.up();
  assert.deepEqual(log.map((e) => e[0]), ['down', 'up']);
});

test('the portal trigger text reads like a shortcut', () => {
  assert.equal(prettyTrigger('Press <Control><Alt>v'), 'Ctrl+Alt+V');
  assert.equal(prettyTrigger('Press <Super>F8'), 'Super+F8');
  assert.equal(prettyTrigger(''), '');
});
