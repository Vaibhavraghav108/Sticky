// The kit lesson library (brain/kitlib.js, D-032 step 4).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const { KitLibrary, wordsOf } = createRequire(import.meta.url)('./kitlib.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kitlib-test-'));
const LINES = ['{"do":"kit","caption":"a","code":""}'];

test('content words: question words and articles dropped, plurals folded', () => {
  assert.equal(wordsOf('How does the heart pump blood?'), 'blood heart pump');
  assert.equal(wordsOf('how do fridges keep food cold'), 'cold food fridge keep');
  assert.equal(wordsOf('Explain DNS'), 'dns');
  assert.equal(wordsOf('how does it work?'), '');
});

test('a reworded question finds the stored lesson; a new word or another subject does not', () => {
  const lib = new KitLibrary(tmp(), 'v1');
  lib.add({ question: 'How does a fridge keep food cold?', depth: 'simple', level: 'learning', lines: LINES });
  lib.add({ question: 'How does the heart pump blood?', depth: 'simple', level: 'learning', lines: LINES });
  const at = { depth: 'simple', level: 'learning' };
  assert.equal(lib.find({ question: 'how do fridges keep food cold', ...at })?.lesson.q, 'How does a fridge keep food cold?');
  assert.equal(lib.find({ question: 'Explain how the heart pumps blood', ...at })?.lesson.q, 'How does the heart pump blood?');
  assert.equal(lib.find({ question: 'Why does the heart pump blood fast?', ...at }), null); // "fast" was not covered
  assert.equal(lib.find({ question: 'How does a refrigerator work?', ...at }), null);
  assert.equal(lib.find({ question: 'How does the heart pump blood?', depth: 'deep', level: 'learning' }), null);
  assert.equal(lib.find({ question: 'How does the heart pump blood?', depth: 'simple', level: 'expert' }), null);
});

test('stored on disk, for one kit version; a broken lesson is removed', () => {
  const dir = tmp();
  const lib = new KitLibrary(dir, 'v1');
  const l = lib.add({ question: 'How does DNS work?', depth: 'simple', level: 'learning', lines: LINES });
  const q = { question: 'explain dns', depth: 'simple', level: 'learning' };
  assert.equal(new KitLibrary(dir, 'v1').find(q)?.lesson.id, l.id);
  assert.equal(new KitLibrary(dir, 'v2').find(q), null); // another kit: not offered
  const again = new KitLibrary(dir, 'v1');
  again.remove(l.id);
  assert.equal(new KitLibrary(dir, 'v1').find(q), null);
});

test('the same subject is stored once (the newer wins)', () => {
  const lib = new KitLibrary(tmp(), 'v1');
  lib.add({ question: 'How does DNS work?', depth: 'simple', level: 'learning', lines: ['old'] });
  lib.add({ question: 'how does dns work', depth: 'simple', level: 'learning', lines: ['new'] });
  assert.equal(lib.load().length, 1);
  assert.deepEqual(lib.load()[0].lines, ['new']);
});

test('clear empties the library (Settings: Clear saved explanations)', () => {
  const dir = tmp();
  const lib = new KitLibrary(dir, 'v1');
  lib.add({ question: 'How does DNS work?', depth: 'simple', level: 'learning', lines: LINES });
  lib.clear();
  assert.equal(new KitLibrary(dir, 'v1').find({ question: 'dns', depth: 'simple', level: 'learning' }), null);
  assert.equal(fs.existsSync(path.join(dir, 'kit-library.json')), false);
});

test('only a clean kit lesson is kept: no failed step, no missing-object warning, no skipped line (UI review R-3)', async () => {
  const { kitKeepable } = createRequire(import.meta.url)('./kitlib.js');
  const ok = { ended: true, kitSteps: 4, kitFails: 0 };
  assert.equal(kitKeepable(ok), true);
  assert.equal(kitKeepable({ ...ok, kitWarned: 2 }), false); // "K: tween needs an object and props"
  assert.equal(kitKeepable({ ...ok, skipped: 3 }), false);   // code lines the parser dropped
  assert.equal(kitKeepable({ ...ok, kitFails: 1 }), false);
  assert.equal(kitKeepable({ ...ok, stopped: true }), false);
  assert.equal(kitKeepable({ ...ok, ended: false }), false);
  assert.equal(kitKeepable({ ...ok, kitSteps: 2 }), false);
  assert.equal(kitKeepable(null), false);
});
