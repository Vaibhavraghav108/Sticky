// The line-icon search (iconlib.js findIcon), which kit drawings also use since 2026-12-17
// (K.icon asks the app through ScreenRunner.kitHost).
import test from 'node:test';
import assert from 'node:assert/strict';
import { findIcon, specificKind } from './iconlib.js';

const name = (word) => findIcon(specificKind(word, ''), { lineOnly: true })?.name ?? null;

test('everyday words outside computers and science find a real icon', () => {
  assert.equal(name('castle'), 'building-castle');
  assert.equal(name('bread'), 'bread');
  assert.equal(name('bank'), 'building-bank');
  assert.equal(name('volcano'), 'volcano');
});

test('words the tag search got wrong go to the right icon', () => {
  assert.equal(name('scroll'), 'script'); // was the computer mouse
  assert.equal(name('vote'), 'checkbox'); // was a thumbs-down
  assert.equal(name('pan'), 'tools-kitchen-2'); // was a zoom tool
  assert.equal(name('ball'), 'ball-football'); // was yarn
  assert.equal(name('question'), 'question-mark'); // was a building
  assert.equal(name('lungs'), 'lungs');
  assert.equal(name('europe'), 'world'); // was the CE safety mark
  assert.equal(name('hive'), 'hexagons'); // was nothing
  assert.equal(name('rat'), 'paw');
  assert.equal(name('plague'), 'virus');
  assert.equal(name('mouse'), 'mouse'); // still the computer mouse
});

test('a word with no icon gives null, so the kit falls back to its own', () => {
  assert.equal(name('zzqx'), null);
  assert.equal(name(''), null);
});
