// node --test brain/hear-language.test.mjs   (no model: fake logits)
// Hold-to-talk picks English or Hindi at Whisper's first decoder step (I-123).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLanguagePicker } from './hear-language.mjs';

// Whisper small's ids (generation_config.json): <|en|> 50259, <|hi|> 50276, <|ur|> 50290.
const CFG = { lang_to_id: { '<|en|>': 50259, '<|hi|>': 50276, '<|ur|>': 50290 }, task_to_id: { transcribe: 50359, translate: 50358 }, no_timestamps_token_id: 50363 };
const VOCAB = 51865;
class Base { constructor() { const f = (...a) => f._call(...a); return Object.setPrototypeOf(f, new.target.prototype); } }
const step = (picker, n, set = {}) => {
  const data = new Float32Array(VOCAB).fill(-5);
  for (const [id, v] of Object.entries(set)) data[id] = v;
  picker(Array.from({ length: 1 }, () => Array(n).fill(0n)), [{ data }]);
  return data;
};
const kept = (data) => [...data.keys()].filter((i) => data[i] > -Infinity);

test('Hindi wins when its token scores higher; only that token is left', () => {
  const p = makeLanguagePicker(Base, CFG);
  const d = step(p, 1, { 50259: 2, 50276: 3.5, 50290: 9 }); // Urdu scores highest but is not allowed
  assert.equal(p.picked, 'hi');
  assert.deepEqual(kept(d), [50276]);
});

test('English wins otherwise', () => {
  const p = makeLanguagePicker(Base, CFG);
  step(p, 1, { 50259: 4, 50276: 1 });
  assert.equal(p.picked, 'en');
});

test('then <|transcribe|> and <|notimestamps|> are forced, and later steps are left alone', () => {
  const p = makeLanguagePicker(Base, CFG);
  step(p, 1, { 50276: 1 });
  assert.deepEqual(kept(step(p, 2, { 50358: 9 })), [50359]); // never translate
  assert.deepEqual(kept(step(p, 3)), [50363]);
  assert.equal(kept(step(p, 4)).length, VOCAB);
  assert.equal(p.picked, 'hi');
});

test('a model without the language tokens fails loudly', () => {
  assert.throws(() => makeLanguagePicker(Base, { lang_to_id: { '<|en|>': 1 } }), /no language token/);
});
