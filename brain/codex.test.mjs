import assert from 'node:assert/strict';
import { test } from 'node:test';
import codexServer from './codex-server.js';

const { streamTurn } = codexServer;

function fixture() {
  let notify;
  let close;
  const calls = [];
  const output = [];
  const server = {
    listen(event, closed) { notify = event; close = closed; },
    async call(method, params) { calls.push({ method, params }); },
  };
  const input = [{ type: 'text', text: 'Explain rain.' }];
  const done = streamTurn(server, 'lesson', input, 'low', (text) => output.push(text));
  const emit = (method, params, threadId = 'lesson') => notify(method, { threadId, ...params });
  const item = (method, id, text, phase = 'final_answer') =>
    emit(method, { item: { id, type: 'agentMessage', text, phase } });
  return { calls, input, output, done, emit, item, close };
}

test('forwards partial answers immediately and does not replay the completed message', async () => {
  const { calls, input, output, done, emit, item } = fixture();
  assert.deepEqual(calls, [{
    method: 'turn/start',
    params: { threadId: 'lesson', input, effort: 'low', serviceTierForTurn: 'default' },
  }]);
  item('item/started', 'progress', '', 'commentary');
  emit('item/agentMessage/delta', { itemId: 'progress', delta: 'Working on it.\n' });
  item('item/completed', 'progress', 'Working on it.', 'commentary');
  emit('item/agentMessage/delta', { itemId: 'foreign', delta: 'Another request.\n' }, 'picture');
  item('item/started', 'answer', '');
  emit('item/agentMessage/delta', { itemId: 'answer', delta: 'say text="Café."\n' });
  assert.deepEqual(output, ['say text="Café."\n']);
  item('item/completed', 'answer', 'say text="Café."\nsay text="Clouds."');
  assert.equal(output.join(''), 'say text="Café."\nsay text="Clouds."\n');
  emit('thread/tokenUsage/updated', {
    tokenUsage: { total: { inputTokens: 20, outputTokens: 8, cachedInputTokens: 4, cacheWriteInputTokens: 2 } },
  });
  emit('turn/completed', { turn: { status: 'completed' } });
  assert.deepEqual(await done, {
    ok: true, cancelled: false, error: undefined,
    usage: { input_tokens: 20, output_tokens: 8, cache_read_input_tokens: 4, cache_creation_input_tokens: 2 },
  });
});

test('forwards a complete answer when the server sends no deltas', async () => {
  const { output, done, emit, item } = fixture();
  item('item/completed', 'answer', 'say text="Rain."');
  item('item/completed', 'next', 'say text="Clouds."');
  emit('turn/completed', { turn: { status: 'completed' } });
  assert.equal((await done).ok, true);
  assert.equal(output.join(''), 'say text="Rain."\nsay text="Clouds."\n');
});

test('carries provider errors and settles if the server closes during a turn', async () => {
  const failed = fixture();
  failed.emit('turn/completed', { turn: { status: 'failed', error: { message: 'Rate limit' } } });
  assert.deepEqual(await failed.done, { ok: false, cancelled: false, error: 'Rate limit', usage: undefined });

  const closed = fixture();
  closed.close(new Error('Connection closed'));
  await assert.rejects(closed.done, /Connection closed/);
});
