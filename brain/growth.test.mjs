// Tests for brain/growth.js. Run: node brain/growth.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const { Growth, parseBlock, similar } = createRequire(import.meta.url)('./growth.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-growth-'));
let n = 0;
const file = () => path.join(dir, `g${++n}`, 'growth.json');
let clock = 1_000_000_000_000;
const DAY = 86400000;
const mk = (f = file()) => new Growth(f, { now: () => clock });

const QUEUE = `recipe queue_served who=people n=3 server=desk
| people wait in a line and are served one by one
group id={who} n={n} at=300,540 label="waiting"
icon id={server} kind=desk at=760,500 label="served here"
walk who={who}1 to={server}
end`;

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok  ' + name); };

test('parseBlock: a good move', () => {
  const r = parseBlock(QUEUE);
  assert.equal(r.name, 'queue_served');
  assert.equal(r.params, 'who=people n=3 server=desk');
  assert.equal(r.desc, 'people wait in a line and are served one by one');
  assert.equal(r.lines.length, 3);
  assert.ok(r.text.startsWith('recipe queue_served who=people'));
});

test('parseBlock: refuses reserved names, scenes, too short', () => {
  assert.equal(parseBlock('recipe walk a\n| x\nsay who=me text=hi\nwalk who=me to=1,1\nend'), null);
  assert.equal(parseBlock('recipe my_scene a\n| x\ntitle text="1. hi"\nsay who=me text=hi\nend'), null);
  assert.equal(parseBlock('recipe talky a\n| x\nsay who=me text="Next!"\nwalk who={a} to=1,1\nend'), null, 'no speech in a move');
  assert.equal(parseBlock('recipe tiny a\n| x\nsay who=me text=hi\nend'), null);
  assert.equal(parseBlock('recipe bare_words person desk\n| x\nwalk {person} to {desk}\nremove id={person}\nend'), null, 'bare words would not play');
  assert.equal(parseBlock('recipe example_move a\n| x\nsay who=me text=hi\nwalk who=me to=1,1\nend'), null);
});

test('similar questions', () => {
  assert.ok(similar('how does DNS work?', 'how does dns work') >= 0.99);
  assert.ok(similar('how do vaccines work', 'how does a vaccine work') >= 0.7);
  assert.ok(similar('how does DNS work', 'what is photosynthesis') < 0.3);
  assert.ok(similar('how does a queue at the bank work, with people waiting to be served one by one?', 'how does a queue at the bank work?') >= 0.7);
  assert.ok(similar('how does a bank loan work', 'how does a queue at the bank work') < 0.7);
});

test('a move is kept only when the lesson was watched to the end', () => {
  const g = mk();
  const a = g.prepare({ question: 'how does a bank queue work' });
  g.define(a.id, QUEUE);
  let ch = g.finish(a.id, { stopped: true, played: 0.3 });
  assert.equal(Object.keys(g.s.recipes).length, 0);
  assert.equal(ch.length, 0);
  const b = g.prepare({ question: 'how does a bank queue work again' });
  g.define(b.id, QUEUE);
  assert.equal(g.finish(g.prepare({ question: 'unused' }).id, {}).length, 0);
  g.noteLine(b.id, 'queue_served who=people');
  ch = g.finish(b.id, { stopped: false, played: 1 });
  assert.ok(g.s.recipes.queue_served);
  assert.match(ch[0].text, /Learned a new move: queue served/);
  // and it survives a reload
  assert.ok(new Growth(g.file).s.recipes.queue_served);
});

test('learned moves are offered when the words match, and uses count up', () => {
  const g = mk();
  const a = g.prepare({ question: 'how does a bank queue work' });
  g.define(a.id, QUEUE);
  g.noteLine(a.id, 'queue_served');
  g.finish(a.id, {});
  const b = g.prepare({ question: 'how does a supermarket checkout queue work' });
  assert.ok(b.lines.some((l) => l.startsWith('YOUR RECIPES')));
  assert.ok(b.lines.some((l) => l.startsWith('queue_served who=people')));
  assert.ok(b.recipesText.includes('recipe queue_served'));
  g.noteLine(b.id, '+queue_served who=shoppers server=till');
  g.finish(b.id, {});
  assert.equal(g.s.recipes.queue_served.uses, 2);
  const c = g.prepare({ question: 'what is photosynthesis' });
  assert.ok(!c.lines.some((l) => l.startsWith('YOUR RECIPES')));
});

test('asked before → a different explanation (not for Go deeper)', () => {
  const g = mk();
  g.finish(g.prepare({ question: 'how does DNS work?' }).id, {});
  clock += 3 * DAY;
  const again = g.prepare({ question: 'how does dns work' });
  assert.ok(again.lines[0].startsWith('ASKED BEFORE: "how does DNS work?" 3 days ago'));
  assert.equal(again.changes.length, 1);
  assert.ok(again.changes[0].noUndo);
  const deeper = g.prepare({ question: 'how does dns work', deeper: true });
  assert.ok(!deeper.lines.some((l) => l.startsWith('ASKED BEFORE')));
});

test('stopping long lessons early → shorter lessons; watching whole ones → back', () => {
  const g = mk();
  const run = (o) => g.finish(g.prepare({ question: `topic ${Math.random()}` }).id, o);
  run({ stopped: true, played: 0.2 });
  let ch = run({ stopped: true, played: 0.4 });
  assert.equal(g.s.prefs.pace, 'short');
  assert.match(ch[0].text, /keep them shorter/);
  assert.equal(g.prepare({ question: 'x' }).pace, 'short');
  run({}); run({});
  ch = run({});
  assert.equal(g.s.prefs.pace, null);
  assert.match(ch[0].text, /back to full length/);
});

test('Go deeper twice in a field → deeper there; undo sticks', () => {
  const g = mk();
  const deep = () => { const L = g.prepare({ question: `q${Math.random()}`, deeper: true }); g.setDomain(L.id, 'tech'); return g.finish(L.id, {}); };
  deep();
  const ch = deep();
  assert.equal(g.s.prefs.deep.tech, true);
  assert.ok(g.prepare({ question: 'y', domain: 'tech' }).lines.some((l) => l.startsWith('PREFERS: deep')));
  assert.ok(g.undo(ch[0].id));
  assert.ok(!g.s.prefs.deep.tech);
  deep(); deep();
  assert.ok(!g.s.prefs.deep.tech, 'the user said no: it does not come back');
});

test('undo a learned move', () => {
  const g = mk();
  const a = g.prepare({ question: 'bank queue' });
  g.define(a.id, QUEUE);
  g.noteLine(a.id, 'queue_served');
  const [c] = g.finish(a.id, {});
  assert.ok(g.undo(c.id));
  assert.equal(g.s.recipes.queue_served, undefined);
  assert.equal(g.undo(c.id), false);
});

test('tidy drops old unused moves and merges duplicates', () => {
  const g = mk();
  const a = g.prepare({ question: 'bank queue' });
  g.define(a.id, QUEUE);
  g.define(a.id, QUEUE.replace('queue_served', 'line_up'));
  g.noteLine(a.id, 'queue_served'); g.noteLine(a.id, 'line_up');
  g.finish(a.id, {});
  assert.equal(Object.keys(g.s.recipes).length, 1, 'same lines under another name: not added twice');
  // An older file may still hold duplicates: tidy merges them.
  g.s.recipes.line_up = { ...g.s.recipes.queue_served, text: g.s.recipes.queue_served.text.replace('queue_served', 'line_up') };
  assert.equal(g.tidy(), 1); // same lines under two names
  assert.equal(Object.keys(g.s.recipes).length, 1);
  clock += 61 * DAY;
  assert.equal(g.tidy(), 0, 'uses=2 after the merge: kept');
  const b = g.prepare({ question: 'filters' });
  g.define(b.id, QUEUE.replace('queue_served', 'old_move').replace('walk who={who}1', 'walk who={who}2'));
  g.noteLine(b.id, 'old_move');
  g.finish(b.id, {});
  clock += 61 * DAY;
  assert.equal(g.tidy(), 1);
  assert.equal(g.s.recipes.old_move, undefined);
});

test('learn(): a move from the separate call, only for a watched lesson', () => {
  const g = mk();
  g.finish(g.prepare({ question: 'how does a bank queue work' }).id, { stopped: true, played: 0.2 });
  assert.deepEqual(g.learn(QUEUE), [], 'stopped early: nothing learned');
  g.finish(g.prepare({ question: 'how does a bank queue work' }).id, {});
  const [c] = g.learn(QUEUE);
  assert.match(c.text, /queue served/);
  assert.deepEqual(g.learn('none'), []);
  assert.ok(g.takenNames().includes('queue_served'));
});

test('moves: one call per 3 watched lessons, `from N` picks the lesson', () => {
  const g = mk();
  const lines = Array.from({ length: 10 }, (_, i) => `walk who=a${i} to=b`);
  assert.equal(g.queueForMove({ lines: lines.slice(0, 5), q: 'too short' }), false);
  g.queueForMove({ lines: ['meta domain=tech', ...lines], q: 'how does a printer work', domain: 'tech' });
  g.queueForMove({ lines, q: 'how does a bank queue work', domain: 'business' });
  assert.equal(g.batchReady(), false);
  g.queueForMove({ lines, q: 'what is rain' });
  assert.equal(g.batchReady(), true);
  const batch = g.takeBatch();
  assert.equal(batch.length, 3);
  assert.ok(!batch[0].lines.some((l) => l.startsWith('meta')));
  assert.equal(g.batchReady(), false);
  const [c] = g.learnFromBatch(`from 2\n${QUEUE}`, batch);
  assert.match(c.text, /queue served/);
  assert.equal(g.s.recipes.queue_served.domain, 'business');
  assert.ok(g.s.recipes.queue_served.words.includes('bank'));
  assert.deepEqual(g.learnFromBatch('none', batch), []);
  // no `from`: the lesson sharing words with the move
  const g2 = mk();
  g2.learnFromBatch(QUEUE.replace('people wait', 'bank customers wait'), batch);
  assert.equal(g2.s.recipes.queue_served.domain, 'business');
});

test('offers only clear matches: 2 shared words or a word of the move name, never the field alone', () => {
  const g = mk();
  g.learnFromBatch(QUEUE, [{ q: 'how does a bank queue work', domain: 'business' }]);
  const has = (q, domain) => g.prepare({ question: q, domain }).lines.some((l) => l.startsWith('YOUR RECIPES'));
  assert.ok(has('supermarket queue'), 'word of the name');
  assert.ok(has('how is a bank line served'), 'two shared words');
  assert.ok(!has('what is a bank'), 'one plain shared word');
  assert.ok(!has('how do stocks work', 'business'), 'same field only');
});

test('a move with no {param} is rejected (it would replay one lesson)', () => {
  assert.equal(parseBlock('recipe serve_people q=c1\n| x\nspawn id=c4 at=200,540\nwalk who=c1 to=760,540\nend'), null);
  assert.ok(parseBlock(QUEUE));
});

test('journal keeps facts only and stays small', () => {
  const g = mk();
  for (let i = 0; i < 230; i++) g.finish(g.prepare({ question: `q ${i} `.repeat(30) }).id, {});
  assert.equal(g.s.lessons.length, 200);
  assert.ok(g.s.lessons.every((l) => l.q.length <= 80));
});

test('bad-shape growth.json does not crash and falls back per part', () => {
  const f = file();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ v: 1, lessons: 'x', recipes: [], prefs: { pace: 'short', deep: 5 }, overrides: null, log: 7 }));
  const g = mk(f);
  assert.deepEqual(g.s.lessons, []);
  assert.deepEqual(g.s.recipes, {});
  assert.deepEqual(g.s.log, []);
  assert.deepEqual(g.s.prefs.deep, {});
  assert.deepEqual(g.s.overrides, { pace: false, deep: {} });
  assert.equal(g.s.prefs.pace, 'short'); // the good part is kept
  const p = g.prepare({ question: 'how do tides work' });
  g.finish(p.id, {});
  assert.equal(g.s.lessons.length, 1);
});

console.log(`\n${passed} tests passed`);
fs.rmSync(dir, { recursive: true, force: true });
