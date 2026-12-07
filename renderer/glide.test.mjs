// node --test renderer/glide.test.mjs — glide to ask: when a held key counts as a glide, and the box sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glideArea } from './glide.js';

test('a still cursor or a small nudge is not a glide', () => {
  assert.equal(glideArea([], 1000, 800), null);
  assert.equal(glideArea([[100, 100]], 1000, 800), null);
  assert.equal(glideArea([[100, 100], [130, 110]], 1000, 800), null); // ~32 px travelled
  // Long path, tiny box (jiggling on the spot): still not a glide.
  const jiggle = Array.from({ length: 40 }, (_, i) => [100 + (i % 2) * 20, 100 + (i % 3) * 10]);
  assert.equal(glideArea(jiggle, 1000, 800), null);
});

test('a glide along one line gets 48 px padding on every side', () => {
  assert.deepEqual(glideArea([[200, 300], [500, 304]], 1000, 800), { x: 152, y: 252, w: 396, h: 100 });
});

test('the box is clamped to the overlay', () => {
  assert.deepEqual(glideArea([[10, 20], [990, 790]], 1000, 800), { x: 0, y: 0, w: 1000, h: 800 });
});
