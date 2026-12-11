// node brain/answermode.test.mjs: when an answer is drawn (brain/index.js answerMode) and on which
// tier a kit drawing runs (kitTier). Settings → Answers: 'quick' = "Draw when I ask" (explicit
// words or Show me; local, never Claude guessing; D-039), 'board' = "Always draw".
import { createRequire } from 'module';
import test from 'node:test';
import assert from 'node:assert/strict';
const { answerMode, kitTier, kitLessonFor } = createRequire(import.meta.url)('./index.js');

const mode = (question, extra = {}) => answerMode({ answer: 'quick', question, ...extra });

test('explicit asks draw when the setting is Draw when I ask', () => {
  for (const q of ['draw it for me', 'animate how the heart pumps', 'explain this on the whiteboard', 'visualise this', 'show me with an animation', 'act it out',
    'draw a plant cell', 'explain mitosis with a diagram', 'show me a black hole', 'make a diagram of the water cycle'])
    assert.equal(mode(q), 'board', q);
});

test('how/why questions and comparisons are written first (Show me draws them, D-039)', () => {
  for (const q of ['how does DNS work?', 'why does ice float', 'what happens when I type google.com', 'TCP vs UDP', 'difference between TCP and UDP'])
    assert.equal(mode(q), 'quick', q);
});

test('definitions, sums, plain mentions and other questions stay written', () => {
  for (const q of ['explain this diagram', 'what is a drawing account', 'what is CSS animation', 'explain backprop', 'solve 2x + 3 = 7', 'what is a turtle?',
    'what is the meaning of serendipity', 'how many planets are there', 'how do I export in figma', 'show me how to export in figma'])
    assert.equal(mode(q), 'quick', q);
});

test('a screenshot, selection or file: written unless explicit words', () => {
  const shot = { screenshot: { data: 'x', w: 10, h: 10 } };
  assert.equal(mode('explain this page', shot), 'quick');
  assert.equal(mode('', shot), 'quick');
  assert.equal(mode('what is the meaning of this', shot), 'quick');
  assert.equal(mode('how does this work', shot), 'quick');
  assert.equal(mode('draw it', shot), 'board');
  assert.equal(mode('summarise this', { text: 'some selected text' }), 'quick');
  assert.equal(mode('explain this', { file: '/tmp/a.pdf' }), 'quick');
  assert.equal(mode('compare these two methods', { file: '/tmp/a.pdf' }), 'quick');
});

test('Animate this always draws; written asides never do', () => {
  assert.equal(mode('what is a turtle?', { animate: true }), 'board');
  assert.equal(mode('how does DNS work?', { written: true }), 'quick');
  assert.equal(answerMode({ answer: 'board', question: 'how does DNS work?', written: true }), 'quick');
});

test('Always draw makes every answer a drawing', () => {
  for (const q of ['what is this', 'what is a turtle?', 'solve 2x+3=7', ''])
    assert.equal(answerMode({ answer: 'board', question: q }), 'board', q);
});

test('the question type alone never draws (D-039)', () => {
  assert.equal(mode('tell me', { qtype: 'compare' }), 'quick');
  assert.equal(mode('how does DNS work?', { qtype: 'define' }), 'quick');
});

test('auto (test runs) keeps its old rules', () => {
  assert.equal(answerMode({ answer: 'auto', question: 'what is this' }), 'quick');
  assert.equal(answerMode({ answer: 'auto', question: 'teach me DNS' }), 'board');
  assert.equal(answerMode({ answer: 'auto', question: 'how does DNS work' }), 'auto');
});

test('kit drawings run on at least Medium; STICKY_KIT_LOW=1 keeps Haiku', () => {
  const saved = process.env.STICKY_KIT_LOW;
  try {
    delete process.env.STICKY_KIT_LOW;
    assert.equal(kitTier('fast'), 'smart');
    assert.equal(kitTier('smart'), 'smart');
    assert.equal(kitTier('best'), 'best');
    process.env.STICKY_KIT_LOW = '1';
    assert.equal(kitTier('fast'), 'fast');
  } finally {
    if (saved === undefined) delete process.env.STICKY_KIT_LOW; else process.env.STICKY_KIT_LOW = saved;
  }
});

test('every drawn answer is a kit lesson (any tier) unless the kit is switched off', () => {
  const saved = { k: process.env.STICKY_KIT, c: process.env.STICKY_KIT_CIRCLE };
  try {
    delete process.env.STICKY_KIT; delete process.env.STICKY_KIT_CIRCLE;
    assert.equal(kitLessonFor({ answer: 'board', screen: false }), true);
    assert.equal(kitLessonFor({ answer: 'board', screen: true }), true);
    assert.equal(kitLessonFor({ answer: 'quick', screen: false }), false);
    process.env.STICKY_KIT_CIRCLE = '0';
    assert.equal(kitLessonFor({ answer: 'board', screen: true }), false);
    assert.equal(kitLessonFor({ answer: 'board', screen: false }), true);
    process.env.STICKY_KIT = '0';
    assert.equal(kitLessonFor({ answer: 'board', screen: false }), false);
  } finally {
    for (const [k, v] of [['STICKY_KIT', saved.k], ['STICKY_KIT_CIRCLE', saved.c]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

test('written instructions override drawing defaults; Show me can still illustrate the same answer', () => {
  for (const question of ['How does DNS work? Text only, please.', 'Please do not draw a diagram. What is DNS?', 'Why is ice slippery? In one sentence.']) {
    assert.equal(mode(question), 'quick');
    assert.equal(mode(question, { answer: 'board' }), 'quick');
    assert.equal(mode(question, { animate: true }), 'board');
  }
  assert.equal(mode('What is a whiteboard?'), 'quick');
});

// I-237: a typed 3D ask is a quick answer (the model on the desktop), never a kit drawing.
assert.equal(mode('show me in 3d'), 'quick');
assert.equal(mode('working principle of a cyclone separator in 3D'), 'quick');
assert.equal(answerMode({ answer: 'board', question: 'show me a jet engine in 3D' }), 'quick');
assert.equal(answerMode({ answer: 'quick', animate: true, question: 'show me in 3d' }), 'board'); // Show me tapped: still drawn
console.log('answermode 3D: ok');
