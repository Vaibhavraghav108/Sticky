// What's new: said once, to upgraders only, for the version that has notes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { whatsNew, readNotes, newer } = createRequire(import.meta.url)('./whatsnew.js');
const notes = { '0.2.0': ['a', 'b', ' ', 'c', 'd'] };

test('an upgrade hears up to three lines', () => {
  assert.deepEqual(whatsNew({ current: '0.2.0', last: '0.1.1', notes }), ['a', 'b', 'c']);
});
test('a user from before saved versions counts as an upgrade', () => {
  assert.deepEqual(whatsNew({ current: '0.2.0', last: undefined, notes }), ['a', 'b', 'c']);
});
test('a new user, the same version, a downgrade or no notes: nothing', () => {
  assert.deepEqual(whatsNew({ current: '0.2.0', last: undefined, newUser: true, notes }), []);
  assert.deepEqual(whatsNew({ current: '0.2.0', last: '0.2.0', notes }), []);
  assert.deepEqual(whatsNew({ current: '0.1.1', last: '0.2.0', notes }), []);
  assert.deepEqual(whatsNew({ current: '0.2.1', last: '0.2.0', notes }), []);
});
test('versions compare by number, not text', () => {
  assert.equal(newer('0.10.0', '0.9.9'), true);
  assert.equal(newer('0.2.0', '0.2.0'), false);
});
test('the shipped notes file reads and every entry is short lines', () => {
  const n = readNotes();
  for (const [v, lines] of Object.entries(n)) if (!v.startsWith('_')) for (const l of lines) assert.ok(l.length <= 80, `${v}: "${l}" is too long for a bubble`);
});
