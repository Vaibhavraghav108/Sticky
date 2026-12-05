// node --test renderer/engine/model3d-check.test.mjs
// Free checks on a built 3D model (model3d-check.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkModel } from './model3d-check.js';

const part = (id, center, size) => ({ id, center, size });

test('a model whose parts touch passes', () => {
  assert.deepEqual(checkModel([part('body', [0, 0, 0], [4, 1, 1]), part('wing', [0, 0, 1.2], [1, 0.1, 1.5]), part('fin', [-1.8, 0.8, 0], [0.4, 0.8, 0.05])]), []);
});

test('a floating part and a tiny part are flagged', () => {
  const out = checkModel([part('body', [0, 0, 0], [4, 1, 1]), part('wing', [0, 0, 1.2], [1, 0.1, 1.5]), part('engine', [0, 3, 0], [0.5, 0.5, 0.5]), part('rivet', [0, 0.5, 0], [0.01, 0.01, 0.01])]);
  assert.deepEqual(out.map((p) => p.part), ['engine', 'rivet']);
  assert.match(out[0].why, /floats/);
  assert.match(out[1].why, /tiny/);
});

test('two parts may stand apart', () => {
  assert.deepEqual(checkModel([part('a', [0, 0, 0], [1, 1, 1]), part('b', [3, 0, 0], [1, 1, 1])]), []);
});
