// node --test renderer/guide.test.mjs — guidance on the overlay: which words start a guide, and
// the spoken commands while guiding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wantsGuide, guideCommand, vagueGuide } from './guide.js';

test('guidance words', () => {
  for (const q of ['guide me to change my address', 'guide me', 'Guide me.', 'take me to my orders', 'walk me through ordering on Swiggy', 'navigate to settings']) assert.ok(wantsGuide(q), q);
  // Ordinary questions are answered; guidance for these is the card's Guide button (I-244).
  for (const q of ['what is this?', 'explain this code', 'why does this work', 'how does HTTPS work', 'how can i solve it can you solve it ?', 'How do I order biryani on Swiggy?', 'how to add a filter', 'where do I click to log out', 'can you show me how to open chrome']) assert.ok(!wantsGuide(q), q);
});

test('spoken commands while guiding', () => {
  for (const q of ['Done.', 'next', 'okay', 'did it']) assert.equal(guideCommand(q), 'next', q);
  for (const q of ['stop', 'Stop it', 'cancel']) assert.equal(guideCommand(q), 'stop', q);
  for (const q of ['how do I pay with UPI?', 'what is this button']) assert.equal(guideCommand(q), null, q);
});

test('a bare "guide me" is vague; one with a goal is not', () => {
  for (const q of ['guide me', 'Guide me.', 'can you guide me please', 'show me how', 'okay show me', 'how do I do that?', 'walk me through it']) assert.ok(vagueGuide(q), q);
  for (const q of ['guide me to order pizza', 'show me how to search instagram', 'how do I do a pivot table']) assert.ok(!vagueGuide(q), q);
});
