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

test('a long kit line is kept whole (a K.custom drawing on one line)', () => {
  const long = `S.x = K.custom((c) => { ${'c.lineTo(1, 2); '.repeat(60)}}, { x: 0, y: 0 });`;
  const out = collect(['kit caption="a"', `| ${long}`, 'end']);
  assert.equal(JSON.parse(out[0]).code, long);
});

test('a kit head glued onto a code line starts the next step', () => {
  const out = collect(['kit caption="one"', '| await K.wait(1500);kit caption="two" title="T"', '| S.b = K.box(\'b\');', 'end']);
  assert.equal(out.length, 2);
  assert.deepEqual(JSON.parse(out[0]), { do: 'kit', caption: 'one', code: 'await K.wait(1500);' });
  assert.deepEqual(JSON.parse(out[1]), { do: 'kit', caption: 'two', code: "S.b = K.box('b');", title: 'T' });
});

test('a kit head is announced before its code arrives (the card opens early)', () => {
  const heads = [];
  const c = makeCodeCollector({ onKitHead: (h) => heads.push(h) });
  assert.deepEqual(c.push('kit caption="Water boils" title="Steam"'), []);
  assert.deepEqual(heads, [{ caption: 'Water boils', title: 'Steam' }]);
  c.push('| S.a = K.box(\'a\');');
  c.push('end');
  c.push('code id=c1 lang=js');
  assert.equal(heads.length, 1); // code blocks are not announced
});

test('a stray title= line inside a kit block joins the head; the code after it stays in the step (UI review R-3)', () => {
  const out = collect(['kit caption="A cup and a straw."', 'title="How a Straw Works"', '| S.c = K.custom(() => {});', '| await K.wait(2500);', 'end', 'kit caption="Suck."', '| await K.tween(S.c, { a: 1 }, 100);', 'end']);
  assert.equal(out.length, 2);
  const first = JSON.parse(out[0]);
  assert.equal(first.caption, 'A cup and a straw.');
  assert.equal(first.title, 'How a Straw Works');
  assert.equal(first.code, 'S.c = K.custom(() => {});\nawait K.wait(2500);');
  assert.equal(JSON.parse(out[1]).caption, 'Suck.');
});

test('an ordinary line after a kit block still ends it; a code block ignores title= lines', () => {
  const out = collect(['kit caption="a"', '| K.wait(1);', 'say text="hi"']);
  assert.equal(out.length, 2);
  assert.equal(out[1], 'say text="hi"');
  const code = collect(['code id=c1', '| x()', 'title="nope"']);
  assert.equal(JSON.parse(code[0]).code, 'x()');
  assert.equal(code[1], 'title="nope"');
});

test('an old empty JSON kit step takes the code lines after it; a full JSON step passes through (UI review N-1)', () => {
  const out = collect(['{"do":"kit","caption":"A rectangle.","code":""}', 'title="Perimeter"', '| S.g = K.grid([[1]]);', 'end', '{"do":"kit","caption":"Walk.","code":"S.g.pulse();"}']);
  assert.equal(out.length, 2);
  assert.deepEqual(JSON.parse(out[0]), { do: 'kit', caption: 'A rectangle.', code: 'S.g = K.grid([[1]]);', title: 'Perimeter' });
  assert.equal(JSON.parse(out[1]).code, 'S.g.pulse();');
});
