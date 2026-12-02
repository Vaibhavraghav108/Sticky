// node brain/threads.test.mjs: threads (brain/threads.js) and code blocks (brain/codeblock.js).
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const { Threads, summarizeScript } = require('./threads.js');
const { makeCodeCollector } = require('./codeblock.js');

let n = 0, failed = 0;
const ok = (cond, name) => { n++; if (!cond) { failed++; console.log('FAIL', name); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'threads-test-'));
const file = path.join(dir, 'threads.json');
let now = 1_000_000;
const t = new Threads(file, { now: () => now });

ok(t.current() === null && t.info() === null, 'no thread at first');
const a = t.prepare();
ok(a.id && a.lines.length === 0, 'first question: new thread, no context');
t.addTurn(a.id, { q: 'what is this problem asking?', kind: 'screen', memo: 'Number to Roman; to_roman(self, n)', said: 'Turn a number into Roman letters.', cards: '', board: false });
ok(t.info().n === 1 && /Number to Roman/.test(t.info().title), 'title from the memo');
now += 5 * 60 * 1000;
const b = t.prepare();
ok(b.id === a.id, 'a follow-up joins the same thread');
ok(b.lines.some((l) => /to_roman/.test(l)) && /THREAD SO FAR/.test(b.lines[0]), 'context has the memo');
t.addTurn(b.id, { q: 'help me write the code', kind: 'question', said: 'Here is the code.', cards: 'code python: class Solution:' });
now += 31 * 60 * 1000;
ok(t.current() === null, 'after 30 minutes idle the thread ends');
const c = t.prepare();
ok(c.id !== a.id && c.lines.length === 0, 'next question starts a new thread');
ok(t.select(a.id).n === 2 && t.current().id === a.id, 'picking an old thread makes it current');
t.startNew();
ok(t.current() === null, '+ New');
ok(t.list().length === 1 && t.list()[0].id === a.id, 'empty threads are not listed');
// Budget: many long turns stay under ~5000 chars, newest kept in full.
const d = t.prepare();
for (let i = 0; i < 40; i++) t.addTurn(d.id, { q: `question ${i}`, kind: 'question', said: 'x'.repeat(400), cards: 'y'.repeat(400), memo: `page ${i}` });
const lines = t.prepare().lines;
const size = lines.join('\n').length;
ok(size < 5600, `context within budget (${size})`);
ok(lines.some((l) => /question 39/.test(l)) && lines.join('\n').includes('x'.repeat(400)), 'newest turns kept in full');
ok(new Threads(file, { now: () => now }).data.threads.length >= 2, 'saved and loaded');

// summarizeScript
const s = summarizeScript(['meta domain=tech', 'memo text="CodeDojo 27: Number to Roman"', 'say who=me text="Biggest value first."', '+note id=n1 title="Steps" items="List: pairs; Loop: subtract"', '{"do":"code","id":"c1","lang":"python","title":"Solution","code":"class Solution:\\n    pass"}', 'board']);
ok(s.memo === 'CodeDojo 27: Number to Roman', 'memo read');
ok(/Biggest value first/.test(s.said) && /Steps: List/.test(s.cards) && /class Solution/.test(s.cards) && s.board, 'said, cards, code, board');

// code blocks
const cc = makeCodeCollector();
const out = [...['say who=me text="x"', 'code id=c1 lang=python', '|     x = 1', '| y = "a; b"', 'end', '+say who=me text="y"', 'code id=c1 line=2', 'code id=c2', '| z'].flatMap(cc.push), ...cc.finish()];
const j = JSON.parse(out[1]);
ok(out.length === 5 && j.do === 'code' && j.code === '    x = 1\ny = "a; b"', 'code block → one JSON step, indentation kept');
ok(out[3] === 'code id=c1 line=2' && JSON.parse(out[4]).code === 'z', 'line= is a normal line; an unclosed block ends at the end');

// bad shapes: turns null / threads of junk must not crash
{
  const f2 = path.join(dir, 'bad.json');
  fs.writeFileSync(f2, JSON.stringify({ v: 1, current: 'a', threads: [{ id: 'a', turns: null, title: 'x', updated: 1 }, null, 5, { id: 'b', turns: [null, { q: 'hi' }], title: 7 }] }));
  const tb = new Threads(f2, { now: () => now });
  ok(tb.list().length === 1 && tb.list()[0].id === 'b' && tb.list()[0].n === 1, 'bad shapes: junk dropped, good turns kept');
  let threw = false;
  try { tb.prepare(); tb.info(); tb.contextLines(tb.get('b')); } catch { threw = true; }
  ok(!threw, 'bad shapes: no crash');
}
// header count: all shown = old wording; dropped turns are said
{
  const f3 = path.join(dir, 'long.json');
  const tl = new Threads(f3, { now: () => now });
  const p1 = tl.prepare();
  for (let i = 0; i < 3; i++) tl.addTurn(p1.id, { q: `q${i}`, kind: 'question', said: 'x' });
  ok(/^THREAD SO FAR \(this conversation, oldest first; 3 earlier questions\):/.test(tl.prepare().lines[0]), 'header unchanged when every turn is shown');
  for (let i = 0; i < 12; i++) tl.addTurn(p1.id, { q: `question number ${i}`, kind: 'question', memo: 'm'.repeat(250), said: 's'.repeat(400), cards: 'c'.repeat(400) });
  const lines = tl.prepare().lines;
  const shown = lines.length - 1;
  ok(shown < 15 && lines[0].includes(`15 earlier questions, ${shown} shown`), 'header says how many were dropped');
}
// empty threads are not kept and cannot evict real ones
{
  const f4 = path.join(dir, 'empty.json');
  const te = new Threads(f4, { now: () => now });
  const real = te.prepare();
  te.addTurn(real.id, { q: 'real one', kind: 'question' });
  for (let i = 0; i < 35; i++) { te.startNew(); te.prepare(); }
  ok(te.get(real.id) !== null, 'real thread survives 35 empty starts');
  ok(te.data.threads.filter((x) => !x.turns.length).length <= 1, 'at most the current thread is empty');
  te.startNew();
  ok(te.data.threads.every((x) => x.turns.length), '+ New drops empties');
  fs.writeFileSync(f4, JSON.stringify({ v: 1, current: null, threads: Array.from({ length: 5 }, (_, i) => ({ id: 'e' + i, turns: [], title: '', updated: 1 })) }));
  ok(new Threads(f4).data.threads.length === 0, 'empties are dropped on load');
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} of ${n} FAILED` : `${n} tests passed`);
process.exit(failed ? 1 : 0);
