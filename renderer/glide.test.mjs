// node --test renderer/glide.test.mjs — glide to ask: when a held key counts as a glide, and the box sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glideArea } from './glide.js';

const loop = (cx, cy, rx, ry, frac = 1, n = 60) => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * frac * 2 * Math.PI; return [Math.round(cx + rx * Math.cos(t)), Math.round(cy + ry * Math.sin(t))]; });

test('a still cursor or a small nudge is not a glide', () => {
  assert.equal(glideArea([], 1000, 800), null);
  assert.equal(glideArea([[100, 100]], 1000, 800), null);
  assert.equal(glideArea([[100, 100], [130, 110]], 1000, 800), null); // ~32 px travelled
  // Long path, tiny box (jiggling on the spot): still not a glide.
  const jiggle = Array.from({ length: 40 }, (_, i) => [100 + (i % 2) * 20, 100 + (i % 3) * 10]);
  assert.equal(glideArea(jiggle, 1000, 800), null);
});

test('a press-and-drag along one line gets 48 px padding on every side', () => {
  assert.deepEqual(glideArea([[200, 300], [500, 304]], 1000, 800), { x: 152, y: 252, w: 396, h: 100 });
});

test('a loop round something is a glide too', () => {
  assert.deepEqual(glideArea(loop(350, 300, 150, 40), 1000, 800), { x: 152, y: 212, w: 396, h: 176 });
});

test('the box is clamped to the overlay', () => {
  assert.deepEqual(glideArea(loop(500, 405, 490, 385), 1000, 800), { x: 0, y: 0, w: 1000, h: 800 });
});

