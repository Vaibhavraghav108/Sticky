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

// The gate for M2 (test T1 without the AI): exact numbers from the first page are still in the
// request after eight follow-ups.
const FOLLOW = ['why does it look in memory first?', 'what does the directory server do?', 'why is the directory small?', 'what is the random tag for?', 'explain it like I am ten', 'what could go wrong with the local table?', 'give me a real life comparison', 'summarise that in a short note'];
const PAGE = fs.readFileSync(new URL('../tools/fixtures/marlow-page.txt', import.meta.url), 'utf8');
const ask = async (m, input) => {
  const n = runs.length;
  const p = m.brain.explain(input);
  await tick(n + 1);
  const { user } = runs[n];
  runs[n].write(say('Fine.'));
  runs[n].end();
  await p;
  return user;
};

for (const [name, page] of [
  ['short page', PAGE],
  // Long: far over the budget, with other numbers all around the two that matter.
  ['long page with distractors', Array.from({ length: 40 }, (_, i) => `Chapter ${i}\n\nThe orchard in chapter ${i} grows ${i + 11} kinds of apple and ships ${i * 100 + 7} crates in ${i % 9}.${i % 7} weeks. Pickers rest often and talk about the weather, the soil and the price of baskets at the market.`).join('\n\n') + `\n\n${PAGE}\n\n` + Array.from({ length: 20 }, (_, i) => `Annex ${i}\n\nThe mill grinds ${i + 3} sacks and counts ${i + 5000} grains of barley before the evening bell rings across the valley.`).join('\n\n')],
]) {
  test(`both numbers reach the model after eight follow-ups: ${name}`, async () => {
    const m = mk();
    const first = await ask(m, { question: 'explain this', text: page });
    assert.ok(!first.includes('SAVED SOURCE TEXT'), 'the first question carries its own content');
    const sent = [];
    for (const q of FOLLOW) sent.push(await ask(m, { question: q }));
    assert.ok(!sent[4].includes('SAVED SOURCE TEXT'), 'rewording sends no source');
    assert.ok(!sent[7].includes('SAVED SOURCE TEXT'), 'a short note of the answer sends no source');
    const a = await ask(m, { question: 'on the first page I showed you, how many seconds does the resolver wait for a reply?' });
    const b = await ask(m, { question: 'and how many entries can its local table hold?' });
    assert.match(a.split('SAVED SOURCE TEXT')[1], /4\.7 seconds/);
    assert.match(b.split('SAVED SOURCE TEXT')[1], /3,200 entries/);
    const block = b.split('SAVED SOURCE TEXT')[1];
    assert.ok(block.length < 6000, `within budget (${block.length})`);
    assert.equal(/only PARTS/.test(block), name !== 'short page');
    m.close();
  });
}

test('a recap takes something from every part; an unrelated question sends none and says so', async () => {
  const m = mk();
  const page = Array.from({ length: 30 }, (_, i) => `Section ${i}\n\nMARK${i} is the fact of section ${i}. ${'It goes on with ordinary detail about harbours and tides. '.repeat(6)}`).join('\n\n');
  await ask(m, { question: 'explain this', text: page });
  const recap = await ask(m, { question: 'summarise everything we studied' });
  for (const k of ['MARK0 ', 'MARK29 ']) assert.ok(recap.includes(k), k);
  assert.ok((recap.match(/MARK\d+ /g) || []).length >= 8);
  const off = await ask(m, { question: 'recommend a good pasta recipe tonight' });
  assert.match(off, /none of the text saved earlier in this conversation matches/);
  assert.ok(!off.includes('MARK'));
  m.close();
});

test('Hinglish about a number finds the English passage; a new conversation sees nothing', async () => {
  const m = mk();
  await ask(m, { question: 'explain this', text: PAGE });
  assert.match(await ask(m, { question: 'table mein kitni entries aa sakti hain?' }), /3,200 entries/);
  m.threads.startNew();
  assert.ok(!(await ask(m, { question: 'how many entries can the table hold now?' })).includes('3,200'));
  m.close();
});

test('an attached file is saved whole, with its indentation', async () => {
  const m = mk();
  const file = path.join(m.dir, 'tool.py');
  fs.writeFileSync(file, 'def add(a, b):\n    return a + b\n\nif __name__ == "__main__":\n    print(add(1, 2))\n');
  await ask(m, { question: 'explain this', file });
  assert.match(await ask(m, { question: 'what does add return?' }), /\n    return a \+ b/);
  m.close();
});

const png = Buffer.from('not really a picture').toString('base64');
const circle = { data: png, mediaType: 'image/png', w: 300, h: 200, area: true };
const answer = async (m, input, text = 'Done.') => {
  const n = runs.length;
  const p = m.brain.explain(input);
  await tick(n + 1);
  runs[n].write(say(text));
  runs[n].end();
  await p;
  return runs[n].user;
};

test('the circled picture goes again only when asked for (I-36)', async () => {
  const m = mk();
  const images = [];
  const run = ai.runModel;
  ai.runModel = (o) => { images.push(o.images?.length || 0); return run(o); };
  const { Brain: B } = (delete require.cache[require.resolve('./index.js')], require('./index.js'));
  const brain = new B(m.dir, () => {}, { threads: m.threads });
  const w = { ...m, brain };
  await answer(w, { question: 'what is this code?', screenshot: circle });
  const id = m.threads.current().id;
  assert.equal(brain.hasCrop(id), true);
  const without = await answer(w, { question: 'give me a short note' });
  assert.match(without, /EARLIER CIRCLED PART: not attached/);
  const withIt = await answer(w, { question: 'what is on the second line?', usePrevious: true });
  assert.match(withIt, /EARLIER CIRCLED PART: attached/);
  assert.deepEqual(images, [1, 0, 1]);
  m.threads.startNew();
  const other = await answer(w, { question: 'what is a tide?', usePrevious: true });
  assert.doesNotMatch(other, /CIRCLED/);
  // A mid-lesson question runs on a second Brain (main.js explain-ask).
  m.threads.select(id);
  const side = new B(m.dir, () => {}, { threads: m.threads });
  side.shareCrop(brain);
  assert.match(await answer({ ...m, brain: side }, { question: 'and the third line?', usePrevious: true }), /EARLIER CIRCLED PART: attached/);
  assert.equal(images.at(-1), 1);
  brain.forgetCrop(id);
  assert.equal(brain.hasCrop(id), false);
  side.shareCrop(brain);
  assert.equal(side.hasCrop(id), false);
  side.dispose();
  ai.runModel = run;
  brain.dispose();
  m.close();
});

test('deleting a conversation removes the lessons made for it (I-110)', async () => {
  const m = mk();
  await answer(m, { question: 'how do tides work?' });
  const a = m.threads.current().id;
  const files = () => fs.readdirSync(path.join(m.dir, 'cache')).filter((f) => f.endsWith('.json'));
  assert.equal(files().length, 0, 'a one-line answer is not cached');
  const lesson = (name, extra) => fs.writeFileSync(path.join(m.dir, 'cache', name + '.json'), JSON.stringify({ v: 'v1', lines: ['say text="x"'], q: 'how do tides work?', ...extra }));
  const mine = 'a'.repeat(32), shared = 'b'.repeat(32), other = 'c'.repeat(32), old = 'd'.repeat(32), unrelated = 'e'.repeat(32);
  lesson(mine, { threads: [a] });
  lesson(shared, { threads: [a, 'ffffffffffff'] });
  lesson(other, { q: 'what is a tide?', threads: ['ffffffffffff'] });
  lesson(old, {}); // saved before lessons were tagged: matched on its question
  lesson(unrelated, { q: 'something else' });
  const fp = m.threads.footprint(a);
  assert.equal(m.brain.purgeThread(fp), 2);
  assert.deepEqual(files().sort(), [shared, other, unrelated].map((f) => f + '.json').sort());
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(m.dir, 'cache', shared + '.json'), 'utf8')).threads, ['ffffffffffff']);
  m.close();
});

test('a question about past chats gets the list, others do not (M4)', async () => {
  const m = mk();
  await answer(m, { question: 'how do tides work?' });
  m.threads.startNew();
  const asked = await answer(m, { question: 'what did we study before about tides?' });
  assert.match(asked, /OTHER CONVERSATIONS \(the user asked about their own history/);
  assert.match(asked, /how do tides work\?/);
  m.threads.startNew();
  assert.doesNotMatch(await answer(m, { question: 'explain gravity' }), /OTHER CONVERSATIONS/);
  m.close();
});

test('a temporary conversation writes nothing and the real history comes back (M4)', async () => {
  const m = mk();
  const { Threads: T } = require('./threads.js');
  await answer(m, { question: 'a real question' });
  const real = m.threads.stored();
  const temp = new T(':memory:');
  m.brain.setTemporary(temp);
  const first = await answer(m, { question: 'a private question' });
  assert.doesNotMatch(first, /real question/);
  const second = await answer(m, { question: 'and a follow-up' });
  assert.match(second, /private question/, 'the follow-up knows the temporary chat');
  assert.equal(temp.stored(), 1);
  assert.equal(m.threads.stored(), 1, 'the brain now uses the temporary store');
  m.brain.setTemporary(null);
  temp.close();
  const real2 = new T(path.join(m.dir, 'history.sqlite'));
  assert.equal(real2.stored(), real, 'the real history has no trace of it');
  assert.equal(JSON.stringify(real2.list()).includes('private'), false);
  assert.equal(fs.existsSync(path.join(m.dir, 'cache')) ? fs.readdirSync(path.join(m.dir, 'cache')).length : 0, 0, 'no lesson saved');
  real2.close();
  assert.match(await answer(m, { question: 'back to normal' }), /real question/);
  m.close();
});

test('trimmed code is labelled as an excerpt; whole code is not', async () => {
  const m = mk();
  const big = Array.from({ length: 300 }, (_, i) => `def step_${i}(value):\n    return value + ${i}`).join('\n\n');
  assert.match(await answer(m, { question: 'explain', text: big }), /CONTENT \(AN EXCERPT/);
  assert.match(await answer(m, { question: 'explain', text: 'def add(a, b):\n    return a + b' }), /\nCONTENT:\n/);
  m.close();
});

test('"shorter" asks for less than last time, only on a follow-up (I-111)', async () => {
  const m = mk();
  assert.doesNotMatch(await answer(m, { question: 'explain tides briefly', answer: 'quick' }), /SHORTER/);
  assert.match(await answer(m, { question: 'shorter', answer: 'quick' }), /SHORTER: give your LAST answer again/);
  assert.doesNotMatch(await answer(m, { question: 'why?', answer: 'quick' }), /SHORTER/);
  // Always draw: a kit lesson, on every tier since 2026-12-11 (kitTier).
  assert.match(await answer(m, { question: 'make it shorter', answer: 'board' }), /SHORTER than your last answer: at most half as many answer lines and kit steps/);
  // A form, or a recap, is not "less than before".
  for (const q of ['give me a short note', 'summarise everything we studied in a short note', 'explain the moon briefly', 'make a shorter summary of everything']) assert.doesNotMatch(await answer(m, { question: q, answer: 'quick' }), /SHORTER/, q);
  m.close();
});

test('after twenty pages, a recap still hears of the first one; the same history gives the same request', async () => {
  const ask = async () => {
    const m = mk();
    const names = ['tides', 'vaccines', 'volcanoes', 'compilers', 'routers', 'glaciers', 'enzymes', 'magnets', 'eclipses', 'inflation', 'caching', 'monsoons', 'bridges', 'orbits', 'ciphers', 'sorting', 'lenses', 'batteries', 'pumps', 'looms'];
    for (const [i, n] of names.entries()) await answer(m, { question: 'explain this', text: `${n} chapter\n\nThis page is about ${n}. Its marker value is ${900 + i}. `.concat(`More about ${n} follows in plain words. `.repeat(12)) }, `${n} in one line. ${'A slow everyday comparison goes here. '.repeat(10)}`);
    const user = await answer(m, { question: 'summarise everything we studied' });
    m.close();
    return user;
  };
  const a = await ask();
  assert.match(a, /EARLIER, IN SHORT[\s\S]*\[1\] explain this: tides[\s\S]*LATEST, IN FULL/);
  assert.match(a, /SAVED SOURCE TEXT[\s\S]*tides/);
  assert.match(a, /looms/);
  assert.equal(a, await ask());
});
