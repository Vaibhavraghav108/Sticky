// Quiz me: the reply is read forgivingly and only well-formed questions are kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { parseQuiz } = createRequire(import.meta.url)('./quiz.js');

test('three questions, stray text and fences ignored', () => {
  const text = [
    'Here is your quiz:', '```json',
    '{"q":"What does DNS do?","options":["Turns names into addresses","Stores web pages","Encrypts mail"],"right":0,"why":"It looks up the address for a name."},',
    '{"q":"Who asks other servers?","options":["The browser","The resolver"],"right":1,"why":"The resolver does the asking."}',
    '{"q":"Bad, right out of range","options":["a","b"],"right":5}',
    '{"q":"Third","options":["x","y","z"],"right":2,"why":"z."}',
    '{"q":"Fourth","options":["x","y","z"],"right":0,"why":"x."}', '```',
  ].join('\n');
  const qs = parseQuiz(text);
  assert.equal(qs.length, 3);
  assert.equal(qs[0].options[0], 'Turns names into addresses');
  assert.equal(qs[1].right, 1);
  assert.equal(qs[2].q, 'Third');
});

test('nothing usable gives an empty quiz', () => {
  assert.deepEqual(parseQuiz('Sorry, I cannot.'), []);
  assert.deepEqual(parseQuiz('{"q":"one option","options":["a"],"right":0}'), []);
});
