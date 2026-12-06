// node --test brain/note.test.mjs: the THREAD SO FAR note and its budget (brain/note.js).
import { createRequire } from 'module';
import test from 'node:test';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { threadNote, freshMemos, NOTE_TOKENS } = require('./note.js');
const { tokens } = require('./retrieval.js');

const TOPICS = ['tides', 'vaccines', 'black holes', 'compilers', 'volcanoes', 'interest rates', 'photosynthesis', 'routers', 'glaciers', 'sorting', 'magnets', 'enzymes', 'eclipses', 'inflation', 'caching', 'monsoons', 'antibodies', 'bridges', 'orbits', 'ciphers'];
const turn = (name, i, extra = {}) => ({ q: `explain ${name} from page ${i + 1}`, kind: 'selected text', status: 'answered', board: false, memo: `Page about ${name}: key figure ${1000 + i} units; the ${name} chapter`, said: `${name} works in three steps / The ${name} number is ${500 + i} / ${'It is explained slowly with an everyday comparison. '.repeat(5)}`, cards: `Step one: look; Step two: wait ${70 + i} seconds; Step three: answer`, ...extra });
const twenty = TOPICS.map((n, i) => turn(n, i));
const size = (lines) => tokens(lines.join('\n'));

test('a short conversation goes in full', () => {
  const lines = threadNote(twenty.slice(0, 2));
  assert.equal(lines.length, 3);
  assert.doesNotMatch(lines.join('\n'), /EARLIER, IN SHORT/);
  assert.deepEqual(threadNote([]), []);
});

test('twenty questions: within budget, every topic listed, newest in full', () => {
  for (const q of ['what next?', 'summarise everything we studied']) {
    const text = threadNote(twenty, q).join('\n');
    assert.ok(tokens(text) <= NOTE_TOKENS + 60, `${q}: ${tokens(text)} tokens`);
    for (const n of TOPICS) assert.ok(text.includes(n.slice(0, 6)), `${q}: ${n} is missing`);
    assert.match(text, /LATEST, IN FULL:[\s\S]*you said: ciphers works/);
    assert.match(text, /\[1\] explain tides/);
  }
});

test('exact details of early turns survive', () => {
  const text = threadNote(twenty.slice(0, 14)).join('\n');
  assert.match(text, /EXACT DETAILS FROM EARLIER:.*\[1\] .*500/);
});

test('a figure already in the note is not written again', () => {
  const text = threadNote(twenty.slice(0, 14)).join('\n');
  const facts = text.split('\n').find((l) => l.startsWith('EXACT DETAILS'));
  assert.equal((facts.match(/\b500\b/g) || []).length, 1);
  assert.doesNotMatch(facts, /key figure 1000/); // already in turn 1's own line
});

test('a recap gives more room to the earlier turns', () => {
  const older = (q) => { const t = threadNote(twenty, q).join('\n'); return t.slice(0, t.indexOf('LATEST, IN FULL')).length; };
  assert.ok(older('summarise everything we studied') > older('why?'));
});

test('the same turns give the same note', () => {
  assert.deepEqual(threadNote(twenty, 'why?'), threadNote(JSON.parse(JSON.stringify(twenty)), 'why?'));
});

test('a hundred questions still fit and keep the first', () => {
  const many = Array.from({ length: 100 }, (_, i) => turn(`subject${i}`, i));
  const lines = threadNote(many, 'recap');
  assert.ok(size(lines) <= NOTE_TOKENS + 60, `${size(lines)} tokens`);
  assert.match(lines.join('\n'), /\[1\] explain subject0/);
  assert.match(lines.join('\n'), /other questions not listed/);
});

test('Hindi turns stay within the budget', () => {
  const hindi = Array.from({ length: 15 }, (_, i) => ({ q: `ज्वार भाटा समझाओ ${i}`, kind: 'question', status: 'answered', memo: 'चाँद का गुरुत्व पानी को खींचता है', said: 'पानी ऊपर उठता है और फिर नीचे जाता है। '.repeat(8), cards: '' }));
  const lines = threadNote(hindi);
  assert.ok(size(lines) <= NOTE_TOKENS + 450, `${size(lines)} tokens`); // the newest turn always goes in full
  assert.match(lines.join('\n'), /\[1\]/);
});

test('a memo repeated on every follow-up is written once; a new number keeps it (I-107)', () => {
  const memo = 'The Marlow resolver checks its local table, then the directory, then the zone keeper';
  const turns = [{ memo }, { memo: 'Marlow resolver checks local table, then directory, then zone keeper' }, { memo: `${memo}; it waits 4.7 seconds` }, { memo: 'A new page: volcanoes erupt when magma pressure rises' }];
  assert.deepEqual(freshMemos(turns).map(Boolean), [true, false, true, true]);
  const text = threadNote(turns.map((x, i) => ({ q: `q${i}`, status: 'answered', ...x }))).join('\n');
  assert.equal(text.match(/it showed:/g).length, 3);
});

test('an old turn without a memo is named by its answer', () => {
  const text = threadNote([{ q: 'explain this', status: 'answered', said: 'Tides follow the moon.' }, ...twenty.slice(1)]).join('\n');
  assert.match(text, /\[1\] explain this: Tides follow the moon/);
});

test('stopped turns stay marked when they get old', () => {
  const text = threadNote([turn('tides', 0, { status: 'stopped' }), ...twenty.slice(1)]).join('\n');
  assert.match(text, /\[1\] explain tides.*stopped before the answer finished/);
});
