// Code and kit blocks (brain/codeblock.js): a block of `| ` lines becomes one JSON step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { makeCodeCollector } = require('./codeblock.js');

const collect = (lines) => { const c = makeCodeCollector(); return [...lines.flatMap((l) => c.push(l)), ...c.finish()]; };

test('a kit block becomes one kit step with its caption, title and code (D-032)', () => {
  const out = collect(['kit caption="Blood comes in" title="The heart"', '| S.h = K.heart({ x: 640, y: 360 });', '|   await S.h.show();', 'end', 'say text="ok"']);
  assert.equal(out.length, 2);
  assert.deepEqual(JSON.parse(out[0]), { do: 'kit', caption: 'Blood comes in', code: 'S.h = K.heart({ x: 640, y: 360 });\n  await S.h.show();', title: 'The heart' });
  assert.equal(out[1], 'say text="ok"');
});

test('kit lines may be longer than code card lines; a block ends at the next ordinary line', () => {
  const long = `K.text('${'x'.repeat(300)}');`;
  const out = collect(['kit caption="a"', `| ${long}`, 'kit caption="b"', '| K.wait(1);']);
  assert.equal(out.length, 2);
  assert.equal(JSON.parse(out[0]).code, long);
  assert.equal(JSON.parse(out[1]).caption, 'b');
  assert.equal(JSON.parse(out[1]).title, undefined);
});

test('code blocks are unchanged', () => {
  const out = collect(['code id=c1 lang=js title="Hi"', '| x()', 'end', 'code id=c1 line=1']);
  assert.deepEqual(JSON.parse(out[0]), { do: 'code', id: 'c1', lang: 'js', title: 'Hi', code: 'x()' });
  assert.equal(out[1], 'code id=c1 line=1');
});
