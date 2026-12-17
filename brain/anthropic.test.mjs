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
  assert.deepEqual(providers.ids(), ['claude', 'codex', 'api', 'openai', 'gemini', 'custom']);
});

test('custom OpenAI-compatible endpoint: config parsing, status, no-endpoint message', async () => {
  const C = require('./custom-api.js');
  assert.deepEqual(C.parse('{"baseURL":" http://localhost:20128/v1/ ","model":"free","key":""}'), { service: 'other', baseURL: 'http://localhost:20128/v1', model: 'free', key: '' });
  assert.equal(C.parse({ service: 'omniroute', key: 'k' }).baseURL, 'http://localhost:20128/v1');
  assert.equal(C.parse({ key: 'sk-or-v1-abc' }).baseURL, 'https://openrouter.ai/api/v1'); // an OpenRouter key names its service
  assert.equal(C.parse('{"baseURL":"ftp://x","model":"m"}').baseURL, '');
  assert.equal(C.parse('not json').baseURL, '');
  assert.ok(C.looksLikeKey('{"baseURL":"https://x.example/v1","model":"m"}') && !C.looksLikeKey('{"baseURL":"https://x.example/v1"}'));
  assert.deepEqual(C.usageOf({ prompt_tokens: 100, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 30 } }), { input_tokens: 70, cache_read_input_tokens: 30, cache_creation_input_tokens: 0, output_tokens: 20 });
  ai.setProvider('custom');
  const r = await ai.runModel({ system: 'x', user: 'hi' }).done;
  assert.match(r.error, /No endpoint set/);
  assert.equal((await providers.status('custom')).loggedIn, false);
  ai.setApiKey('custom', JSON.stringify({ baseURL: 'http://localhost:20128/v1', model: 'my-combo', key: 'secret' }));
  const st = await providers.status('custom');
  assert.equal(st.loggedIn, true);
  assert.deepEqual(st.endpoint, { service: 'Other', baseURL: 'http://localhost:20128/v1', model: 'my-combo' });
  assert.ok(!JSON.stringify(st).includes('secret'));
  assert.equal(st.tierLabels.best, 'my-combo');
  ai.setApiKey('custom', '');
  ai.setProvider('claude');
  // Nothing listening: a clear message, not a crash.
  const chk = await C.checkKey(JSON.stringify({ baseURL: 'http://127.0.0.1:9/v1', model: 'x' }));
  assert.equal(chk.ok, false);
  assert.match(chk.error, /Nothing answered|Could not reach/);
});

test('custom endpoint: a pasted full request URL is trimmed back to the base', () => {
  const C = require('./custom-api.js');
  const base = (u) => C.parse({ baseURL: u, model: 'm' }).baseURL;
  assert.equal(base('https://api.example.com/v1/chat/completions'), 'https://api.example.com/v1');
  assert.equal(base('https://api.example.com/v1/chat/completions/'), 'https://api.example.com/v1');
  assert.equal(base('http://localhost:20128/v1/models'), 'http://localhost:20128/v1');
  assert.equal(base('https://openrouter.ai/api/v1/Chat/Completions'), 'https://openrouter.ai/api/v1');
  assert.equal(base('https://api.example.com/v1'), 'https://api.example.com/v1'); // a plain base is unchanged
  assert.equal(base('https://models.example.com/v1'), 'https://models.example.com/v1'); // only a trailing path is cut
});

test('custom endpoint: a wrong model gives separate sentences, with the offered models', async () => {
  const C = require('./custom-api.js');
  const http = await import('node:http');
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    res.setHeader('content-type', 'application/json');
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ object: 'list', data: [{ id: 'a' }, { id: 'b' }] }));
    res.statusCode = 400;
    res.end(JSON.stringify({ error: { message: 'bad model' } }));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const url = `http://127.0.0.1:${server.address().port}/v1/chat/completions`; // pasted in full
    const chk = await C.checkKey(JSON.stringify({ service: 'other', baseURL: url, model: 'zzz' }));
    assert.equal(chk.ok, false);
    assert.match(chk.error, /^Model "zzz": .*bad model\. It offers: a, b$/);
    assert.deepEqual(chk.models, ['a', 'b']);
    assert.deepEqual(seen, ['GET /v1/models', 'POST /v1/chat/completions']); // the trimmed base, not .../chat/completions/models
  } finally {
    server.close();
  }
});
