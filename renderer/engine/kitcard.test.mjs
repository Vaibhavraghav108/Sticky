// When a kit lesson is broken and the engine plays the question instead (D-032 step 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { kitBroken } from './kitcard.js';

test('a card that failed or got stuck breaks the lesson', () => {
  assert.equal(kitBroken({ card: true, ok: 4 }), 'card');
});

test('a failed first step breaks it; a later single failure does not', () => {
  assert.equal(kitBroken({ ok: 0, failsInRow: 1 }), 'first step');
  assert.equal(kitBroken({ ok: 2, failsInRow: 1 }), null);
});

test('two failures in a row break it', () => {
  assert.equal(kitBroken({ ok: 3, failsInRow: 2 }), 'two steps in a row');
  assert.equal(kitBroken({ ok: 3, failsInRow: 0 }), null);
  assert.equal(kitBroken(), null);
});
