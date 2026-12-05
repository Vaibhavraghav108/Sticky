// Short-term memory recall test (docs/working/short-term-memory.md, test T1).
//   node tools/test-memory-recall.js --live
// One page of made-up facts, eight follow-ups, then questions about exact numbers from the
// page. Shows what the "thread so far" note holds and what the model answers.
//   node tools/test-memory-recall.js --live --interrupt   (test T2, 2 calls)
// stops the first answer after its first spoken line, then asks "continue".
// REAL AI calls (11, Low tier) on the signed-in CLI. All state goes to a new temp folder:
// no real threads, memory, cache or usage files are touched.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { Brain } = require('../brain');
const { Threads } = require('../brain/threads');

if (!process.argv.includes('--live')) {
  console.log('This makes 11 real AI calls. Run: node tools/test-memory-recall.js --live');
  process.exit(1);
}

// Invented system, so a right answer can only come from the page or the note.
const PAGE = `How the Marlow resolver finds an address

The Marlow resolver turns a service name into an address. A program asks it for a name, and the resolver answers from its own memory when it can. When it cannot, it asks a directory server, which points it to the zone keeper that owns the name.

Looking in memory first
Every answer the resolver learns is kept in a local table. The table holds at most 3,200 entries. When it is full, the entry that has gone unused the longest is thrown out. Each entry also carries a lifetime, and an entry past its lifetime is never served.

Asking the directory
The directory server does not know addresses. It only knows which zone keeper is responsible for which ending of a name. This keeps the directory small, because thousands of names share one ending.

Waiting and retrying
Networks lose messages. After sending a question, the resolver waits 4.7 seconds for a reply. If nothing comes back, it tries the next zone keeper in its list. It makes 6 attempts in total before it reports a failure to the program.

Remembering failures
A failure is remembered too, for 45 seconds, so that a broken name does not flood the zone keeper with the same question again and again.

Safety
Each question carries a random tag. A reply with the wrong tag is dropped, which makes forged replies much harder.`;

const ASKS = [
  'explain this',
  'why does it look in memory first?',
  'what does the directory server do?',
  'why is the directory small?',
  'what is the random tag for?',
  'explain it like I am ten',
  'what could go wrong with the local table?',
  'give me a real life comparison',
  'summarise that in a short note',
  // Recall: exact numbers that were on the first page only.
  'on the first page I showed you, how many seconds does the resolver wait for a reply?',
  'and how many entries can its local table hold?',
];
const EXPECT = { 9: /4\.7/, 10: /3,?200/ };
const FACTS = { '4.7 s wait': /4\.7/, '3,200 entries': /3,?200/, '6 attempts': /\b6 attempts|six attempts/i, '45 s failure memory': /\b45\b/ };

// T2: is a stopped answer remembered?
async function interrupt() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-recall-'));
  const threads = new Threads(path.join(dir, 'history.sqlite'));
  let lines = [];
  let stop = true;
  const brain = new Brain(dir, (ev) => {
    if (ev.type !== 'line') return;
    lines.push(ev.line);
    if (stop && /^\+?\s*say\b/.test(ev.line)) { stop = false; setImmediate(() => brain.cancel()); }
  }, { threads });
  // cancel() ends the call without resolving explain(), so wait for the turn to be recorded.
  brain.explain({ question: 'explain this', text: PAGE }, { tier: 'fast' });
  const status = () => threads.current()?.turns[0]?.status;
  for (let i = 0; i < 600 && status() === 'asked'; i++) await new Promise((r) => setTimeout(r, 100));
  const first = threads.current().turns[0];
  const note = threads.contextLines(threads.current()).join('\n');
  console.log(`first turn: ${first.status}, ${first.script.length} lines kept\n\n${note}\n`);
  stop = false;
  lines = [];
  await brain.explain({ question: 'continue' }, { tier: 'fast' });
  const answer = lines.join('\n');
  console.log(answer);
  const pass = first.status === 'stopped' && /resolver|directory|zone keeper/i.test(answer);
  console.log(`\n${pass ? 'PASS' : 'FAIL'} (the follow-up stayed on the page's subject)\nreport folder: ${dir}`);
  brain.dispose();
}

if (process.argv.includes('--interrupt')) interrupt();
else (async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-recall-'));
  const threads = new Threads(path.join(dir, 'history.sqlite'));
  let lines = [];
  let error = '';
  const brain = new Brain(dir, (ev) => {
    if (ev.type === 'line') lines.push(ev.line);
    if (ev.type === 'error') error = ev.message;
  }, { threads });

  const turns = [];
  for (let i = 0; i < ASKS.length; i++) {
    const t = threads.current();
    const note = t ? threads.contextLines(t).join('\n') : '';
    lines = [];
    error = '';
    await brain.explain({ question: ASKS[i], ...(i === 0 ? { text: PAGE } : {}) }, { tier: 'fast' });
    const answer = lines.join('\n');
    const inNote = Object.entries(FACTS).filter(([, re]) => re.test(note)).map(([k]) => k);
    const pass = EXPECT[i] ? EXPECT[i].test(answer) : null;
    turns.push({ n: i + 1, q: ASKS[i], noteChars: note.length, factsInNote: inNote, pass, error, answer, note });
    console.log(`\n[${i + 1}] ${ASKS[i]}\n    note: ${note.length} chars, facts in note: ${inNote.join(', ') || 'none'}${error ? `\n    ERROR: ${error}` : ''}`);
    if (EXPECT[i]) console.log(`    ${pass ? 'PASS' : 'FAIL'}\n${answer}`);
    if (error) break; // e.g. not signed in: do not spend ten more calls
  }

  const saved = threads.current();
  const usage = fs.existsSync(path.join(dir, 'usage.jsonl'))
    ? fs.readFileSync(path.join(dir, 'usage.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
  const cost = usage.reduce((a, u) => a + (u.costUsd || 0), 0);
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify({ turns, thread: saved, cost }, null, 2));
  console.log(`\ncalls: ${usage.length}, estimated cost: $${cost.toFixed(4)}\nreport: ${path.join(dir, 'report.json')}`);
  brain.dispose();
})();
