// node brain/history-wiring.test.mjs: the Brain saves each question when asked and records how
// it ended. A fake provider stands in for the CLI: no AI calls.
import { createRequire } from 'module';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const ai = require('./ai.js');

// Each run waits until the test writes text and ends it.
const runs = [];
ai.startModel = () => null;
ai.runModel = ({ user, onText }) => {
  let end;
  const done = new Promise((r) => { end = r; });
  runs.push({ user, write: onText, end: (ok = true, error) => end({ ok, error, model: 'fake' }) });
  return { done, cancel: () => end({ ok: false, error: 'cancelled' }) };
};
const { Brain } = require('./index.js');
const { Threads } = require('./threads.js');

const tick = async (n) => { for (let i = 0; i < 200 && runs.length < n; i++) await new Promise((r) => setTimeout(r, 5)); assert.equal(runs.length, n, 'provider called'); };
function mk() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'history-wiring-'));
  const threads = new Threads(path.join(dir, 'history.sqlite'));
  const events = [];
  const brain = new Brain(dir, (e) => events.push(e), { threads });
  runs.length = 0;
  const turns = () => threads.get(threads.db.prepare('SELECT id FROM threads ORDER BY rowid LIMIT 1').get().id).turns;
  const close = () => { brain.dispose(); threads.close(); fs.rmSync(dir, { recursive: true, force: true }); };
  return { brain, threads, events, turns, close, dir };
}
const say = (text) => `say who=me text="${text}"\n`;

test('saved when asked, answered with the whole script', async () => {
  const m = mk();
  const p = m.brain.explain({ question: 'how does DNS work?' });
  assert.equal(m.turns()[0].status, 'asked');
  await tick(1);
  runs[0].write(say('Names become addresses.') + say('In steps.'));
  runs[0].end();
  await p;
  const t = m.turns()[0];
  assert.equal(t.status, 'answered');
  assert.equal(t.script.length, 2);
  assert.match(t.said, /Names become addresses/);
  m.close();
});

test('stopped midway: question and partial answer kept, and the follow-up knows', async () => {
  const m = mk();
  const p = m.brain.explain({ question: 'explain vaccines' });
  await tick(1);
  runs[0].write(say('A vaccine is a practice run.'));
  m.brain.cancel();
  await p;
  assert.equal(m.turns()[0].status, 'stopped');
  assert.match(m.turns()[0].said, /practice run/);
  const q = m.brain.explain({ question: 'continue' });
  await tick(2);
  assert.match(runs[1].user, /explain vaccines/);
  assert.match(runs[1].user, /stopped before the answer finished/);
  runs[1].end();
  await q;
  assert.deepEqual(m.turns().map((t) => t.status), ['stopped', 'answered']);
  m.close();
});

test('stopped while the content is still being read', async () => {
  const m = mk();
  const p = m.brain.explain({ question: 'explain this', text: 'A page about tides and the moon.' });
  m.brain.cancel();
  await p;
  assert.equal(m.turns()[0].status, 'stopped');
  m.close();
});

test('a provider failure and an unreadable file are recorded as failed', async () => {
  const m = mk();
  const p = m.brain.explain({ question: 'why is the sky blue?' });
  await tick(1);
  runs[0].end(false, 'no network');
  await p;
  await m.brain.explain({ question: 'explain', file: path.join(m.dir, 'missing.txt') });
  assert.deepEqual(m.turns().map((t) => t.status), ['failed', 'failed']);
  assert.match(m.turns()[0].error, /no network/);
  m.close();
});

test('nothing to explain leaves no turn', async () => {
  const m = mk();
  await m.brain.explain({});
  assert.equal(m.threads.list().length, 0);
  assert.equal(m.events.at(-1).type, 'empty');
  m.close();
});

test('a repeat served from the cache is recorded too', async () => {
  const m = mk();
  const p = m.brain.explain({ question: 'what is a tide?' });
  await tick(1);
  runs[0].write(say('Water pulled by the moon.') + say('Twice a day.') + say('Mostly.'));
  runs[0].end();
  await p;
  m.threads.startNew();
  await m.brain.explain({ question: 'what is a tide?' });
  assert.equal(runs.length, 1, 'no second provider call');
  const last = m.threads.current().turns;
  assert.equal(last.length, 1);
  assert.equal(last[0].status, 'answered');
  assert.equal(last[0].script.length, 3);
  m.close();
});

test('I-108: + New while an answer is being written stays new', async () => {
  const m = mk();
  const p = m.brain.explain({ question: 'first' });
  await tick(1);
  m.threads.startNew();
  runs[0].end();
  await p;
  assert.equal(m.threads.current(), null);
  assert.equal(m.turns()[0].status, 'answered');
  assert.equal(m.events.filter((e) => e.type === 'thread').at(-1).thread, null, 'the ask box is told there is no current thread');
  m.close();
});
