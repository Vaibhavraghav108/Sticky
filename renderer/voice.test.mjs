// node --test renderer/voice.test.mjs
// The loudness track the stickman's mouth follows (renderer/voice.js envelope).
import test from 'node:test';
import assert from 'node:assert/strict';
import { envelope, ENV_RATE } from './voice.js';

test('the mouth opens on sound and shuts in the pause between words', () => {
  const sr = 24000;
  // 0.3 s of a tone, 0.3 s of silence, 0.3 s of tone
  const pcm = new Float32Array(Math.round(sr * 0.9));
  for (let i = 0; i < pcm.length; i++) if (i < sr * 0.3 || i >= sr * 0.6) pcm[i] = 0.3 * Math.sin(i * 0.05);
  const env = envelope(pcm, sr);
  assert.equal(env.length, Math.ceil(pcm.length / (sr / ENV_RATE)));
  const at = (s) => env[Math.floor(s * ENV_RATE)];
  assert.ok(at(0.15) > 0.8, `open while it sounds (${at(0.15)})`);
  assert.ok(at(0.5) < 0.05, `shut in the pause (${at(0.5)})`);
  assert.ok(at(0.75) > 0.8);
  assert.ok(env.every((v) => v >= 0 && v <= 1));
});

test('a quiet voice still opens the mouth', () => {
  const sr = 24000;
  const pcm = new Float32Array(sr / 2).map((_, i) => 0.02 * Math.sin(i * 0.05));
  const env = envelope(pcm, sr);
  assert.ok(env[15] > 0.8);
});

test('a *stressed* word gets a pause before it and a slower phrase; the stars are not spoken', async () => {
  const { phrases, STRESS_GAP } = await import('./voice.js');
  const p = phrases('And here is the trick... it keeps only the *biggest* number.');
  const hit = p.find((x) => x.slow);
  assert.equal(hit.text, 'biggest number.');
  assert.equal(hit.gap, STRESS_GAP);
  assert.ok(p.every((x) => !x.text.includes('*')));
  assert.ok(phrases('No stars here, just a plain line.').every((x) => !x.slow));
  // A one-word stressed phrase is not glued back onto the one before it.
  assert.deepEqual(phrases('So the air gets *squeezed*, then burned.').map((x) => x.text), ['So the air gets', 'squeezed,', 'then burned.']);
});
