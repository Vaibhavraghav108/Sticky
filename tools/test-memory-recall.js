// Short-term memory recall test (docs/working/short-term-memory.md, test T1).
//   node tools/test-memory-recall.js --live
// One page of made-up facts, eight follow-ups, then questions about exact numbers from the
// page. Shows what the "thread so far" note holds and what the model answers.
//   node tools/test-memory-recall.js --live --interrupt   (test T2, 2 calls)
// stops the first answer after its first spoken line, then asks "continue".
//   node tools/test-memory-recall.js --live --long   (test T8, 4 calls)
// buries the page deep in a long made-up document, so the first answer cannot see all of it.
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
let PAGE = fs.readFileSync(path.join(__dirname, 'fixtures', 'marlow-page.txt'), 'utf8').trim();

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

// T8: a long document, trimmed for the first answer; the numbers are asked for afterwards.
function longRun() {
  const filler = (word, n) => Array.from({ length: n }, (_, i) => `${word} ${i}\n\nThe orchard in ${word.toLowerCase()} ${i} grows ${i + 11} kinds of apple and ships ${i * 100 + 7} crates in ${(i % 9) + 1} weeks. Pickers rest often and talk about the weather, the soil and the price of baskets at the market.`).join('\n\n');
  PAGE = `${filler('Chapter', 40)}\n\n${PAGE}\n\n${filler('Annex', 20)}`;
  ASKS.splice(1, 9);
  ASKS.splice(1, 0, 'what is this document about?', 'how many seconds does the Marlow resolver wait for a reply?');
  for (const k of Object.keys(EXPECT)) delete EXPECT[k];
  Object.assign(EXPECT, { 2: /4\.7/, 3: /3,?200/ });
}
if (process.argv.includes('--long')) longRun();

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
