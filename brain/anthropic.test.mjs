// node --test brain/anthropic.test.mjs   (no AI calls: the API key provider's local parts, D-044)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('./anthropic.js');
const P = require('./prompt.js');
const ai = require('./ai.js');
const providers = require('./providers.js');

test('the cache line splits the system prompt into two cached blocks', () => {
  const sys = P.systemFor({ answer: 'quick' }).text;
  const blocks = A.systemBlocks(sys, '5m');
  assert.equal(blocks.length, 2);
  assert.ok(blocks.every((b) => b.type === 'text' && b.cache_control.type === 'ephemeral' && !b.cache_control.ttl));
  assert.ok(!blocks.some((b) => b.text.includes(P.CACHE_BOUNDARY)));
  assert.ok(blocks[0].text.startsWith('WHO YOU ARE'));
  assert.equal(A.systemBlocks('plain prompt', '1h')[0].cache_control.ttl, '1h');
});

test('cost from usage: Haiku 5.5 list prices, cache write and read', () => {
  const c = A.costOf('claude-haiku-5-5', { input_tokens: 1e6, output_tokens: 1e6, cache_creation_input_tokens: 1e6, cache_read_input_tokens: 1e6 }, '5m');
  assert.ok(Math.abs(c - (0.1 + 0.5 + 0.125 + 0.01)) < 1e-9, String(c));
  assert.equal(A.costOf('unknown-model', { input_tokens: 5 }), undefined);
});

test('key shape check', () => {
  assert.ok(A.looksLikeKey('sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123'));
  assert.ok(!A.looksLikeKey('hello'));
  assert.ok(!A.looksLikeKey('sk-proj-abcdefghijklmnopqrstuvwxyz'));
});

test('without a key the provider says so instead of calling the API', async () => {
  A.setKey('');
  ai.setProvider('api');
  assert.equal(ai.getProvider(), 'api');
  assert.equal(ai.startModel({ system: 'x', tier: 'fast' }), null);
  const r = await ai.runModel({ system: 'x', user: 'hi', tier: 'fast' }).done;
  assert.equal(r.ok, false);
  assert.match(r.error, /No Anthropic API key/);
  const st = await providers.status('api');
  assert.equal(st.installed, true);
  assert.equal(st.loggedIn, false);
  A.setKey('sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123');
  assert.equal((await providers.status('api')).loggedIn, true);
  A.setKey('');
  ai.setProvider('claude');
});

test('OpenAI and Gemini keys: usage in Anthropic field names, cost, no-key message', async () => {
  const O = require('./openai-api.js');
  const G = require('./gemini-api.js');
  const ou = O.usageOf({ input_tokens: 1000, output_tokens: 200, input_tokens_details: { cached_tokens: 600 } });
  assert.deepEqual(ou, { input_tokens: 400, cache_read_input_tokens: 600, cache_creation_input_tokens: 0, output_tokens: 200 });
  assert.ok(Math.abs(O.costOf('gpt-6-luna', { input_tokens: 1e6, cache_read_input_tokens: 1e6, output_tokens: 1e6 }) - 0.61) < 1e-9);
  const gu = G.usageOf({ promptTokenCount: 1000, cachedContentTokenCount: 100, candidatesTokenCount: 50, thoughtsTokenCount: 30 });
  assert.deepEqual(gu, { input_tokens: 900, cache_read_input_tokens: 100, cache_creation_input_tokens: 0, output_tokens: 80 });
  assert.ok(O.looksLikeKey('sk-proj-abcdefghijklmnopqrstuvwxyz') && !O.looksLikeKey('nope'));
  assert.ok(G.looksLikeKey('AIzaSyabcdefghijklmnopqrstuvwxyz0123456') && !G.looksLikeKey('short'));
  for (const id of ['openai', 'gemini']) {
    ai.setProvider(id);
    assert.equal(ai.getProvider(), id);
    assert.equal(ai.startModel({ system: 'x' }), null);
    const r = await ai.runModel({ system: 'x', user: 'hi', tier: 'fast' }).done;
    assert.equal(r.ok, false);
    assert.match(r.error, /No (OpenAI|Gemini) API key/);
    assert.equal((await providers.status(id)).loggedIn, false);
    ai.setApiKey(id, id === 'openai' ? 'sk-proj-abcdefghijklmnopqrstuvwxyz' : 'AIzaSyabcdefghijklmnopqrstuvwxyz0123456');
    assert.equal((await providers.status(id)).loggedIn, true);
    ai.setApiKey(id, '');
  }
  ai.setProvider('claude');
  assert.deepEqual(providers.ids(), ['claude', 'codex', 'api', 'openai', 'gemini']);
});
