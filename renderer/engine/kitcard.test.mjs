// When a kit drawing is given up (D-032 step 3; since I-238 no engine whiteboard takes over).
import test from 'node:test';
import assert from 'node:assert/strict';
import { kitBroken } from './kitcard.js';

test('a card that failed or got stuck breaks the lesson', () => {
  assert.equal(kitBroken({ card: true, ok: 4 }), 'card');
});

test('a failed first step is skipped; two with nothing drawn give the drawing up (I-238)', () => {
  assert.equal(kitBroken({ ok: 0, failsInRow: 1 }), null);
  assert.equal(kitBroken({ ok: 0, failsInRow: 2 }), 'first steps');
  assert.equal(kitBroken({ ok: 2, failsInRow: 1 }), null);
});

test('two failures in a row are skipped, three give the drawing up (I-238)', () => {
  assert.equal(kitBroken({ ok: 3, failsInRow: 2 }), null);
  assert.equal(kitBroken({ ok: 3, failsInRow: 3 }), 'three steps in a row');
  assert.equal(kitBroken({ ok: 3, failsInRow: 0 }), null);
  assert.equal(kitBroken(), null);
});
