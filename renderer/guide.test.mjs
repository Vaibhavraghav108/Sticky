// node --test renderer/guide.test.mjs — guidance on the overlay: which words start a guide, and
// the spoken commands while guiding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wantsGuide, guideCommand } from './guide.js';

test('guidance words', () => {
  for (const q of ['How do I order biryani on Swiggy?', 'guide me to change my address', 'where do I click to log out', 'how to add a filter', 'biryani kaise order karu', 'ये कैसे करें', 'order kaise karna hai']) assert.ok(wantsGuide(q), q);
  for (const q of ['what is this?', 'explain this code', 'why does this work', 'how does HTTPS work', 'ye kaise kaam karta hai', 'यह कैसे काम करता है']) assert.ok(!wantsGuide(q), q);
});

test('spoken commands while guiding', () => {
  for (const q of ['Done.', 'next', 'okay', 'ho gaya', 'हो गया']) assert.equal(guideCommand(q), 'next', q);
  for (const q of ['stop', 'Stop it', 'ruko', 'bas']) assert.equal(guideCommand(q), 'stop', q);
  for (const q of ['how do I pay with UPI?', 'what is this button']) assert.equal(guideCommand(q), null, q);
});
