import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { render } = createRequire(import.meta.url)('./mathsvg.js');

test('a formula becomes an SVG with its size in em', () => {
  const r = render('a^2 + b^2 = c^2');
  assert.ok(r.svg.startsWith('<svg'));
  assert.ok(r.w > 3 && r.w < 10 && r.h > 0.5 && r.h < 2, JSON.stringify([r.w, r.h]));
  assert.ok(!/style=/.test(r.svg.slice(0, 200)));
});

test('colour highlights and fractions work', () => {
  assert.ok(render('\\color{red}{b^2} + \\frac{1}{2}').svg);
});

test('bad TeX gives an error, not a picture', () => {
  assert.ok(render('\\frac{1}{0').error);
  assert.ok(render('\\nosuchcommand x').error);
  assert.ok(render('').error);
});
