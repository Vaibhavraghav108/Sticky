// The app's shortcuts and Esc through the desktop portal: raw events become one press each.
// Run: node --test brain/portalkeys.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { pressFilter } = createRequire(import.meta.url)('./portalkeys.js');

function rig() {
  let t = 1000;
  const got = [];
  const f = pressFilter((id) => got.push(id), () => t);
  return { got, down: (id) => f({ type: 'down', id }), up: (id) => f({ type: 'up', id }), wait: (ms) => { t += ms; } };
}

test('a held key is one press, though it repeats', () => {
  const r = rig();
  r.down('stop'); r.wait(500);
  for (let i = 0; i < 60; i++) { r.down('stop'); r.wait(30); }
  assert.deepEqual(r.got, ['stop']);
});

test('a second press works at once, and also when the release never came (I-254)', () => {
  const r = rig();
  r.down('stop'); r.wait(60); r.up('stop'); r.wait(100); r.down('stop');
  assert.equal(r.got.length, 2);
  r.wait(900); r.down('stop'); // no up before it
  assert.equal(r.got.length, 3);
});

test('each key is counted by itself', () => {
  const r = rig();
  r.down('ask'); r.down('circle');
  assert.deepEqual(r.got, ['ask', 'circle']);
});
