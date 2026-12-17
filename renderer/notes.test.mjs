// The answer text's pure parts (D-034): when a table row starts a new table, Show me on one line,
// and the other-meaning chips (docs/working/answer-card.md). The DOM parts need the app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newTable, animatable, noteIdea, animateQuestion, altChip, showMeQuestion, pictureItQuestion } from './notes.js';

test('a row with another number of cells starts a new table', () => {
  assert.equal(newTable(3, 3), false);
  assert.equal(newTable(3, 2), true);   // "Type | Easy meaning" after a 3-column table
  assert.equal(newTable(2, 3), true);
  assert.equal(newTable(0, 2), false);  // no table yet: this row is its header
});

// "Animate this" (owner 2026-12-10): which lines get the button, and what one sends.
test('Animate this: points, tips and table rows, never headings or header rows', () => {
  assert.equal(animatable('item', 'Appreciation: the rupee gets stronger'), true);
  assert.equal(animatable('row', 'Appreciation | Rupee gets stronger | $1 = Rs 85 → Rs 80'), true);
  assert.equal(animatable('tip', 'Market moves it, or the government does'), true);
  assert.equal(animatable('head', '1. Currency value changes'), false);
  assert.equal(animatable('row', 'Term | Easy meaning | Example', true), false);
  assert.equal(animatable('item', 'Spot'), false);
});
test('Animate this sends the row with its column names and its heading', () => {
  const idea = noteIdea({ kind: 'row', text: 'Appreciation | Rupee gets stronger | $1 = Rs 85 → Rs 80', heading: '1. Currency value changes', columns: ['Term', 'Easy meaning', 'Example'] });
  assert.equal(idea.text, 'Term: Appreciation; Easy meaning: Rupee gets stronger; Example: $1 = Rs 85 → Rs 80');
  assert.equal(idea.heading, '1. Currency value changes');
  const q = animateQuestion(idea);
  assert.match(q, /\$1 = Rs 85 → Rs 80/);
  assert.match(q, /"1\. Currency value changes"/);
  assert.match(q, /stays the same/);
  assert.match(q, /no answer lines/);
  // A plain point with no heading: just its words.
  assert.equal(noteIdea({ kind: 'item', text: 'Xylem: tubes that carry water up' }).text, 'Xylem: tubes that carry water up');
  assert.doesNotMatch(animateQuestion({ text: 'Xylem: tubes that carry water up', heading: '' }), /from the part/);
});

test('an other-meaning line becomes a chip that asks "I meant …"', () => {
  assert.deepEqual(altChip('Python turtle: the drawing module in Python'), { label: 'Python turtle', question: 'I meant Python turtle' });
  assert.deepEqual(altChip('**Sea turtle**'), { label: 'Sea turtle', question: 'I meant Sea turtle' });
  assert.equal(altChip('  '), null);
});
test('Show me asks for the same question drawn, keeping the answer text', () => {
  const q = showMeQuestion('What is a turtle?', [{ kind: 'head', text: 'Turtle' }, { kind: 'item', text: 'Shell: a bony case' }]);
  assert.match(q, /What is a turtle\?/);
  assert.match(q, /Shell: a bony case/);
  assert.doesNotMatch(q, /- Turtle/);
  assert.match(q, /no answer lines/);
});
test('Picture it asks for the same answer again on one picture, keeping the answer text', () => {
  const q = pictureItQuestion('How does a fridge keep food cold?', [{ kind: 'head', text: 'Fridge' }, { kind: 'item', text: 'Compressor: squeezes the gas' }]);
  assert.match(q, /^Show me this as a picture: How does a fridge keep food cold\?/);
  assert.match(q, /Compressor: squeezes the gas/);
  assert.doesNotMatch(q, /- Fridge/);
  assert.match(q, /one picture of the real thing/);
  assert.match(q, /no answer lines/);
});

test('code in an answer line: backticks and code-like calls, not words in brackets (R-16)', async () => {
  const { codeSpans } = await import('./notes.js');
  assert.deepEqual(codeSpans('Use range(1, 5) to get 1 to 4.'), [{ text: 'Use ' }, { text: 'range(1, 5)', code: true }, { text: ' to get 1 to 4.' }]);
  assert.deepEqual(codeSpans('Call `len` first'), [{ text: 'Call ' }, { text: 'len', code: true }, { text: ' first' }]);
  assert.deepEqual(codeSpans('The pump(s) and f(x) stay words'), [{ text: 'The pump(s) and f(x) stay words' }]);
  assert.equal(codeSpans("print('hi') and len()").filter((p) => p.code).length, 2);
});

test('a heading run into its first step is split, and step numbers are read (I-239)', async () => {
  const { STEP_AFTER_TERM, stepNumber } = await import('./notes.js');
  const m = 'How a tornado forms: 1. Warm, moist air rises fast.'.match(STEP_AFTER_TERM);
  assert.equal(m[1], 'How a tornado forms');
  assert.equal(m[2], '1. Warm, moist air rises fast.');
  assert.equal('Tornado: a narrow funnel of air.'.match(STEP_AFTER_TERM), null);
  assert.deepEqual(stepNumber('2. Winds roll the air.'), { n: '2', rest: 'Winds roll the air.' });
  assert.deepEqual(stepNumber('Step 3: It touches down.'), { n: '3', rest: 'It touches down.' });
  assert.equal(stepNumber('Cyclone: huge storm'), null);
});
