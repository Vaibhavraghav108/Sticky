// node --test tools/bench-render.test.mjs — the rendered bench's pure parts: reading the app's
// test logs and the judge's reply (no app, no AI).
import test from 'node:test';
import assert from 'node:assert/strict';
import bench from './bench-render.js';
const { parseJudge, tagged, JUDGE_PROMPT } = bench;

test('reads a tagged JSON log line from the renderer console', () => {
  const line = '[renderer:info] [overlap-summary] {"pairs":3,"text":1,"object":2,"actor":0,"list":[]} (overlapcheck.js:76)';
  assert.deepEqual(tagged(line, 'overlap-summary'), { pairs: 3, text: 1, object: 2, actor: 0, list: [] });
  assert.deepEqual(tagged('[renderer:info] [lesson-end] {"stopped":false} (app.js:518)', 'lesson-end'), { stopped: false });
  assert.equal(tagged('[renderer:info] [lesson-end] not json (app.js:518)', 'lesson-end'), null);
  assert.equal(tagged('[renderer:info] something else', 'lesson-end'), null);
});

test('a judge reply is read with all seven scores, problems and fixes', () => {
  const reply = 'Here you go:\n{"understand":6,"visual":5,"readable":4,"layout":3,"motion":5,"correct":8,"overall":4,"problems":["frame 3 is empty","icons tiny","a","b"],"fixes":["fill the board"]}';
  const j = parseJudge(reply);
  assert.equal(j.overall, 4);
  assert.equal(j.layout, 3);
  assert.deepEqual(j.problems, ['frame 3 is empty', 'icons tiny', 'a']);
  assert.deepEqual(j.fixes, ['fill the board']);
});

test('a judge reply with a missing or out-of-range score is rejected', () => {
  assert.equal(parseJudge('{"understand":6,"visual":5}'), null);
  assert.equal(parseJudge('{"understand":11,"visual":5,"readable":4,"layout":3,"motion":5,"correct":8,"overall":4}'), null);
  assert.equal(parseJudge('no json here'), null);
});

test('the rubric names every score the parser needs', () => {
  for (const k of ['understand', 'visual', 'readable', 'layout', 'motion', 'correct', 'overall']) assert.match(JUDGE_PROMPT, new RegExp(`"${k}":n`));
});

test('a judge reply with a correction after its JSON is read from the first object (I-160)', () => {
  const first = '{"understand":6,"visual":7,"readable":3,"layout":4,"motion":5,"correct":6,"overall":5,"problems":["a {brace} in text"],"fixes":[]}';
  const j = parseJudge(`${first}\n\nCorrection, strictly: {"overall":4}`);
  assert.equal(j.overall, 5);
  assert.deepEqual(j.problems, ['a {brace} in text']);
});
