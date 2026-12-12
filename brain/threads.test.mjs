// node brain/threads.test.mjs: threads (brain/threads.js, SQLite) and code blocks (brain/codeblock.js).
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const { Threads, summarizeScript, asksHistory } = require('./threads.js');
const { makeCodeCollector } = require('./codeblock.js');

let n = 0, failed = 0;
const ok = (cond, name) => { n++; if (!cond) { failed++; console.log('FAIL', name); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'threads-test-'));
const file = path.join(dir, 'history', 'history.sqlite');
let now = 1_000_000;
const t = new Threads(file, { now: () => now });

ok(t.current() === null && t.info() === null, 'no thread at first');
const a = t.prepare();
ok(a.id && a.lines.length === 0, 'first question: new thread, no context');
t.addTurn(a.id, { q: 'what is this problem asking?', kind: 'screen', memo: 'Number to Roman; to_roman(self, n)', said: 'Turn a number into Roman letters.', cards: '', board: false });
ok(t.info().n === 1 && /Number to Roman/.test(t.info().title), 'title from the memo');
ok(t.turns().turns.length === 1 && t.turns().turns[0].q.startsWith('what is'), 'history lists the turns');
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
ok(t.get(d.id).turns.length === 40, 'every turn is kept');
const long = 'z'.repeat(900);
t.addTurn(d.id, { q: 'long one', said: long, script: ['say text="hi"', long] });
const kept = t.get(d.id).turns.at(-1);
ok(kept.said === long && kept.script[1] === long && !t.prepare().lines.join('\n').includes(long), 'stored whole, sent clipped');
const re = new Threads(file, { now: () => now });
ok(re.current().id === d.id && re.current().turns.length === 41 && re.list().length === 2, 'saved and loaded');
if (process.platform !== 'win32') ok((fs.statSync(file).mode & 0o777) === 0o600 && (fs.statSync(path.dirname(file)).mode & 0o777) === 0o700, 'private file and folder');

// A turn exists from the moment it is asked, and ends once.
re.startNew();
const e = re.prepare();
const t1 = re.begin(e.id, { q: 'how does a vaccine work?' });
ok(re.get(e.id).turns[0].status === 'asked' && re.info().n === 1 && /vaccine/.test(re.info().title), 'saved at ask, titled by the question');
re.finish(t1, { status: 'stopped', said: 'A vaccine shows your body' });
ok(re.finish(t1, { status: 'answered', said: 'later' }) === null && re.get(e.id).turns[0].said === 'A vaccine shows your body', 'a turn ends only once');
ok(re.prepare().lines.some((l) => /stopped before the answer finished/.test(l) && /vaccine work/.test(l)), 'the next question hears it was stopped');
const t2 = re.begin(e.id, { q: 'again' });
re.finish(t2, { status: 'failed', error: 'no network' });
ok(re.prepare().lines.some((l) => /the answer failed/.test(l)), 'a failed turn is marked');

// I-108: finishing never changes the current thread.
const t3 = re.begin(e.id, { q: 'slow one' });
re.startNew();
re.finish(t3, { said: 'done late' });
ok(re.current() === null, '+ New stays after a late answer');
const f = re.prepare();
const t4 = re.begin(e.id, { q: 'another slow one' });
re.select(a.id);
re.finish(t4, { said: 'done late' });
ok(re.current().id === a.id && f.id !== e.id, 'a picked thread stays after a late answer');

// An empty question is forgotten; a quit mid-answer is 'stopped' at the next start.
const g = re.begin(a.id, { q: '' });
re.drop(g);
ok(re.get(a.id).turns.length === 2, 'dropped');
re.begin(a.id, { q: 'then the app quit' });
const after = new Threads(file, { now: () => now });
ok(after.get(a.id).turns.at(-1).status === 'stopped', 'unfinished turn marked stopped on start');
const fp = after.footprint(a.id);
ok(fp.id === a.id && fp.keys.includes('then the app quit') && fp.keys.every((k) => k === k.toLowerCase() && k.length <= 90), 'footprint lists the questions, tidied');
after.remove(a.id);
ok(!after.get(a.id) && after.current() === null && after.db.prepare('SELECT COUNT(*) AS n FROM turns WHERE thread_id = ?').get(a.id).n === 0, 'removing a thread removes its turns');

// Keep at most 30 threads.
for (let i = 0; i < 35; i++) { now += 1000; after.startNew(); const x = after.prepare(); after.addTurn(x.id, { q: `t${i}` }); }
ok(after.db.prepare('SELECT COUNT(*) AS n FROM threads').get().n === 30, '30 threads kept');

// Import of the earlier threads.json: once, ids and current kept, the old file untouched.
const old = path.join(dir, 'threads.json');
const oldText = JSON.stringify({ v: 1, current: 'aaaaaaaaaaaa', threads: [
  { id: 'aaaaaaaaaaaa', title: 'DNS', created: now, updated: now, turns: [{ at: now, q: 'what is DNS?', kind: 'question', memo: 'DNS page', said: 'Names to addresses.', cards: '', board: true }, { at: now, q: 'why?', said: 'Because.' }] },
  { id: 'bbbbbbbbbbbb', title: 'empty', created: now, updated: now, turns: [] },
] });
fs.writeFileSync(old, oldText);
const m = new Threads(path.join(dir, 'm.sqlite'), { now: () => now, legacy: old });
ok(m.current().id === 'aaaaaaaaaaaa' && m.current().turns.length === 2 && m.current().turns[0].legacy && m.current().turns[0].board, 'imported with ids, order and current');
ok(m.prepare().lines.some((l) => /DNS page/.test(l)) && m.list().length === 1, 'imported context');
m.remove('aaaaaaaaaaaa'); m.close();
const m2 = new Threads(path.join(dir, 'm.sqlite'), { now: () => now, legacy: old });
ok(m2.list().length === 0 && !fs.readFileSync(old, 'utf8').includes('what is DNS') && oldText.includes('what is DNS'), 'imported only once; the deleted one left the old file');
fs.writeFileSync(path.join(dir, 'bad.json'), '{ not json');
ok(new Threads(path.join(dir, 'n.sqlite'), { legacy: path.join(dir, 'bad.json') }).list().length === 0, 'unreadable old file: start fresh');
// Saved source text (M2).
{
  const src = path.join(dir, 's.sqlite');
  const old2 = path.join(dir, 'old2.json');
  fs.writeFileSync(old2, JSON.stringify({ current: 'cccccccccccc', threads: [{ id: 'cccccccccccc', title: 'x', created: now, updated: now, turns: [{ at: now, q: 'secret question' }] }, { id: 'dddddddddddd', title: 'y', created: now, updated: now, turns: [{ at: now, q: 'keep me' }] }] }));
  const s = new Threads(src, { now: () => now, legacy: old2 });
  const th = s.prepare();
  const tn = s.begin(th.id, { q: 'explain' });
  const code = 'def f(x):\n    return x + 1\n';
  const sid = s.addSource(th.id, tn, { kind: 'code', title: 'f.py', text: code });
  ok(s.addSource(th.id, tn, { kind: 'code', title: 'f.py', text: code }) === sid && s.sources(th.id).length === 1, 'the same text is stored once');
  ok(s.sources(th.id)[0].passages[0].text.includes('\n    return'), 'code keeps its indentation');
  s.addSource(th.id, tn, { kind: 'pdf', title: 'a.pdf', text: 'both pages', pages: ['Zebracorn limit is 3,200 entries.', 'तालिका में ५०० प्रविष्टियाँ हैं। कितनी बार?'], partial: true });
  ok(s.search(th.id, ['3200']).length === 1 && s.search(th.id, ['zebracorn']).length === 1, 'numbers found however they are written');
  ok(s.search(th.id, ['प्रविष्टियाँ']).length === 1 && s.search(th.id, ['कितने']).length === 0 && s.search(th.id, ['500']).length === 1, 'Hindi words whole, Devanagari digits');
  const other = (s.startNew(), s.prepare());
  s.begin(other.id, { q: 'other' });
  ok(s.search(other.id, ['zebracorn']).length === 0 && s.recall(other.id, 'zebracorn') === null, 'another thread never sees it');
  s.addSource(th.id, null, { kind: 'text', text: 'y'.repeat(250000) });
  ok(s.sources(th.id).some((x) => x.partial && x.passages.reduce((a, p) => a + p.text.length, 0) <= 200000), 'oversized text is cut and marked');
  s.remove(th.id);
  const left = (q) => s.db.prepare(q).get().n;
  ok(left('SELECT COUNT(*) AS n FROM passages') === 0 && left('SELECT COUNT(*) AS n FROM sources') === 0 && left("SELECT COUNT(*) AS n FROM passages_fts WHERE passages_fts MATCH 'zebracorn'") === 0, 'delete leaves no passage or search word');
  s.close();
  ok(!fs.readFileSync(src).includes('Zebracorn') && !fs.readFileSync(src).includes('zebracorn'), 'nor the bytes in the file');
  const s2 = new Threads(src, { now: () => now, legacy: old2 });
  s2.remove('cccccccccccc');
  const j = JSON.parse(fs.readFileSync(old2, 'utf8'));
  ok(!fs.readFileSync(old2, 'utf8').includes('secret question') && j.current === null && j.threads.length === 1, 'removed from the old threads.json too');
  s2.close();
  // A database written by the first version gets the new tables.
  const v1 = path.join(dir, 'v1.sqlite');
  const a1 = new Threads(v1, { now: () => now });
  const k = a1.prepare(); a1.addTurn(k.id, { q: 'before' });
  a1.db.exec('DROP TRIGGER passages_added; DROP TRIGGER passages_removed; DROP TABLE passages_fts; DROP TABLE passages; DROP TABLE turn_sources; DROP TABLE sources; PRAGMA user_version = 1');
  a1.close();
  const a2 = new Threads(v1, { now: () => now });
  ok(a2.current().turns[0].q === 'before' && a2.addSource(k.id, null, { kind: 'text', text: 'after upgrade' }) > 0, 'version 1 database upgraded');
  a2.close();
}
fs.writeFileSync(path.join(dir, 'broken.sqlite'), 'this is not a database, '.repeat(20));
ok(new Threads(path.join(dir, 'broken.sqlite'), { now: () => 7 }).list().length === 0 && fs.existsSync(path.join(dir, 'broken.sqlite.damaged-7')), 'damaged database set aside, not deleted');

// summarizeScript
const s = summarizeScript(['meta domain=tech', 'memo text="CodeDojo 27: Number to Roman"', 'say who=me text="Biggest value first."', '+note id=n1 title="Steps" items="List: pairs; Loop: subtract"', '{"do":"code","id":"c1","lang":"python","title":"Solution","code":"class Solution:\\n    pass"}', 'board']);
ok(s.memo === 'CodeDojo 27: Number to Roman', 'memo read');
ok(/Biggest value first/.test(s.said) && /Steps: List/.test(s.cards) && /class Solution/.test(s.cards) && s.board, 'said, cards, code, board');
// The answer text (D-034): its lines are what the turn said; the says only repeat them shorter.
const ans = summarizeScript(['meta domain=finance', 'answer kind=head text="Currency changes"', 'answer text="Appreciation: the currency gets stronger."', 'say who=me text="Stronger rupee!"']);
ok(ans.said === 'Currency changes: / Appreciation: the currency gets stronger.', 'answer lines are the said text');
// Other meanings (kind=alt, 2026-12-11) are kept, marked as such.
ok(summarizeScript(['answer text="Java: a coding language."', 'answer kind=alt text="Java island: in Indonesia."']).said === 'Java: a coding language. / (other meaning) Java island: in Indonesia.', 'alt lines marked');

// M4: a visible limit, search, rename, a temporary store and "what did we study" recall.
{
  const day = 86400000;
  let at = 5_000_000_000;
  const m4 = new Threads(path.join(dir, 'm4.sqlite'), { now: () => at, limit: 100 });
  ok(m4.limit === 100, 'limit chosen');
  for (const [q, memo] of [['how does DNS work?', 'DNS page'], ['what is a tide?', 'Tides and the moon'], ['why is the sky blue?', 'Blue sky']]) {
    const x = m4.prepare(); m4.addTurn(x.id, { q, memo, said: 'An answer about it.' }); m4.startNew(); at += 3 * day;
  }
  ok(m4.stored() === 3 && m4.list().length === 3, 'stored count');
  ok(m4.find('tide').map((x) => x.title).join() === 'Tides and the moon' && m4.find('zzzz').length === 0 && m4.find('').length === 3, 'search by words, empty search lists all');
  ok(m4.find('50% _ blue').length === 0 && m4.find('answer about').length === 3, 'search is safe with % and _ and also reads answers');
  const id = m4.list()[0].id;
  ok(m4.rename(id, '  My   sky notes  ').title === 'My sky notes' && m4.list()[0].title === 'My sky notes' && m4.rename(id, '   ') === null && m4.rename('nope', 'x') === null, 'rename');
  m4.setLimit(30);
  for (let i = 0; i < 32; i++) { const x = m4.prepare(); m4.addTurn(x.id, { q: `q${i}`, memo: `m${i}` }); m4.startNew(); at += 1000; }
  ok(m4.stored() === 30, 'the chosen limit keeps 30');
  m4.setLimit(7); ok(m4.limit === 30, 'a limit that is not offered is ignored');
  ok(asksHistory('what did we study last week?') && asksHistory('what did I ask about DNS before?') && !asksHistory('what is the history of Rome?') && !asksHistory('how do I learn python') && !asksHistory('explain this'), 'history questions are told apart');
  ok(asksHistory('What did I learn this week?') && asksHistory('what did I study today') && asksHistory('recap my week') && asksHistory('summarise what I learned so far') && !asksHistory('summarise this page') && !asksHistory('review my code') && !asksHistory('what will I learn this week in a CS course'), 'recap questions (release 0.2.0)');
  const e = new Threads(':memory:', { now: () => at });
  const x = e.prepare(); e.addTurn(x.id, { q: 'how does DNS work?', memo: 'DNS page' });
  e.startNew(); at += 2 * day;
  const y = e.prepare(); e.addTurn(y.id, { q: 'what is a tide?', memo: 'Tides' });
  e.startNew(); at += 10 * day;
  ok(e.episodes('what is DNS?') === '', 'no list for other questions');
  const week = e.episodes('what did we study last week?');
  ok(week === 'OTHER CONVERSATIONS: the user asks about their history, but nothing saved matches. Say so; never guess what they studied.', 'older than a week: says nothing matches');
  at -= 8 * day;
  const wk = e.episodes('what did we study last week?');
  ok(wk.includes('Tides') && wk.includes('DNS page') && wk.indexOf('Tides') < wk.indexOf('DNS page'), 'newest first');
  e.addTurn(y.id, { q: 'why two tides a day?', said: 'The moon pulls the sea on both sides of the earth.' });
  ok(/answered: The moon pulls/.test(e.episodes('What did I learn this week?')) && !/answered:/.test(e.episodes('what did we study last week?')), 'a recap also says what the answers said');
  ok(/DNS page/.test(e.episodes('what did I ask about DNS before?', { exclude: y.id })) && !/Tides/.test(e.episodes('what did I ask about DNS before?', { exclude: y.id })), 'topic words narrow it, the current chat is left out');
  ok(!fs.existsSync(':memory:'), 'the temporary store wrote no file');
  e.close(); m4.close();
}

// code blocks
const cc = makeCodeCollector();
const out = [...['say who=me text="x"', 'code id=c1 lang=python', '|     x = 1', '| y = "a; b"', 'end', '+say who=me text="y"', 'code id=c1 line=2', 'code id=c2', '| z'].flatMap(cc.push), ...cc.finish()];
const j = JSON.parse(out[1]);
ok(out.length === 5 && j.do === 'code' && j.code === '    x = 1\ny = "a; b"', 'code block → one JSON step, indentation kept');
ok(out[3] === 'code id=c1 line=2' && JSON.parse(out[4]).code === 'z', 'line= is a normal line; an unclosed block ends at the end');

{
  // A kit lesson (D-032) is summarised by its captions.
  const s = summarizeScript(['memo text="The heart"', JSON.stringify({ do: 'kit', caption: 'Blood comes in.', code: 'K.wait(1)' }), JSON.stringify({ do: 'kit', caption: 'The ventricles squeeze.', code: '' })]);
  ok(s.said === 'Blood comes in. / The ventricles squeeze.' && s.board === true && s.memo === 'The heart', 'kit captions are what was said');
}

// Windows will not delete a file the threads store still has open; leftovers in the temp folder are harmless.
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { if (process.platform !== 'win32') throw e; }
console.log(failed ? `${failed} of ${n} FAILED` : `${n} tests passed`);
process.exit(failed ? 1 : 0);

