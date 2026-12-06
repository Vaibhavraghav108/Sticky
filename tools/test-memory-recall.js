// Short-term memory recall test (docs/working/short-term-memory.md, test T1).
//   node tools/test-memory-recall.js --live
// One page of made-up facts, eight follow-ups, then questions about exact numbers from the
// page. Shows what the "thread so far" note holds and what the model answers.
//   node tools/test-memory-recall.js --live --interrupt   (test T2, 2 calls)
// stops the first answer after its first spoken line, then asks "continue".
//   node tools/test-memory-recall.js --live --long   (test T8, 4 calls)
// buries the page deep in a long made-up document, so the first answer cannot see all of it.
//   node tools/test-memory-recall.js --live --recap   (test T3, 12 calls)
// five made-up pages with a follow-up each, then "summarise everything we studied".
//   node tools/test-memory-recall.js --live --circle   (test T4, 4 calls)
// asks about a made-up screen fixture (first run: npx electron tools/render-fixtures.js), then
// follows up without and with "Previous circle", then "shorter".
//   node tools/test-memory-recall.js --live --shorter   (test T9, 6 calls)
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

function tempBrain() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-recall-'));
  const threads = new Threads(path.join(dir, 'history.sqlite'));
  const lines = [];
  const brain = new Brain(dir, (ev) => { if (ev.type === 'line') lines.push(ev.line); if (ev.type === 'error') lines.push(`ERROR ${ev.message}`); }, { threads });
  const ask = async (input) => {
    lines.length = 0;
    await brain.explain({ answer: 'quick', ...input }, { tier: 'fast' });
    const answer = lines.join('\n');
    console.log(`\n> ${input.question}${input.usePrevious ? ' [previous circle]' : ''}\n${answer}`);
    if (/^ERROR/m.test(answer)) throw new Error(answer);
    return answer;
  };
  const done = (results) => {
    const usage = fs.readFileSync(path.join(dir, 'usage.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    for (const [name, ok] of results) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
    console.log(`calls: ${usage.length}, estimated cost: $${usage.reduce((a, u) => a + (u.costUsd || 0), 0).toFixed(4)}\nreport folder: ${dir}`);
    brain.dispose();
  };
  return { ask, done, threads };
}

// T3: after several pages, does a recap still know the first one?
async function recap() {
  const pages = [
    ['The Kessa lighthouse', 'Its lamp turns once every 14 seconds and can be seen 31 kilometres out. A keeper winds the clockwork each evening.'],
    ['The Orvan beehive', 'One Orvan hive holds about 52000 bees. Scouts dance to show where flowers are, and guards check every bee at the door.'],
    ['The Telm water mill', 'The wheel at Telm grinds 90 kilograms of wheat an hour. A wooden gate raises or lowers the stream to set the speed.'],
    ['The Brisk postal tube', 'Capsules in the Brisk tube travel at 11 metres a second, pushed by air. A switch box sends each one down the right branch.'],
    ['The Nalo seed vault', 'The Nalo vault keeps seeds at minus 18 degrees. Each box is opened and tested every 7 years.'],
  ];
  const b = tempBrain();
  for (const [title, text] of pages) {
    await b.ask({ question: 'explain this', text: `${title}\n\n${text}` });
    await b.ask({ question: 'give me a real life comparison for it' });
  }
  const all = await b.ask({ question: 'summarise everything we studied in a short note' });
  const first = await b.ask({ question: 'on the very first page, how often does the lamp turn?' });
  const note = b.threads.contextLines(b.threads.current()).join('\n');
  console.log(`\n${note}\n`);
  const named = [/kessa|lighthouse/i, /orvan|bee/i, /telm|mill/i, /brisk|tube|capsule/i, /nalo|seed/i].filter((re) => re.test(all)).length;
  b.done([[`recap names ${named} of 5 pages`, named === 5], ['first page exact value', /\b14\b/.test(first)], ['older turns were shortened', /EARLIER, IN SHORT/.test(note)]]);
}

// T4: a circle, then follow-ups without and with its picture.
async function circled() {
  const png = fs.readFileSync(path.join(__dirname, '..', 'shots', 'fixtures', 'coding-problem.png'));
  const screenshot = { data: png.toString('base64'), mediaType: 'image/png', w: png.readUInt32BE(16), h: png.readUInt32BE(20), area: true };
  const b = tempBrain();
  const first = await b.ask({ question: 'what is this problem asking?', screenshot });
  const without = await b.ask({ question: 'write the code for it in Python' });
  const withIt = await b.ask({ question: 'what example inputs are shown on it?', usePrevious: true });
  const short = await b.ask({ question: 'shorter' });
  b.done([['circle answered', !!first], ['code written from the note alone', /def |class |"do": ?"code"/.test(without)], ['previous circle answered', !!withIt], [`shorter is shorter (${short.length} < ${withIt.length})`, short.length < withIt.length * 0.8]]);
}

// T9: is "shorter" really shorter? Words shown on screen, for two how questions.
async function shorter() {
  const words = (a) => (a.match(/(?:text|items)="[^"]*"/g) || []).join(' ').split(/\s+/).length;
  const results = [];
  for (const question of ['how does the resolver find an address?', 'what could go wrong with the local table?']) {
    const b = tempBrain();
    await b.ask({ question: 'explain this', text: PAGE });
    const long = words(await b.ask({ question }));
    const short = words(await b.ask({ question: 'shorter' }));
    results.push([`shorter: ${long} -> ${short} words`, short < long * 0.7]);
    b.done([results.at(-1)]);
  }
}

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
else if (process.argv.includes('--recap')) recap();
else if (process.argv.includes('--circle')) circled();
else if (process.argv.includes('--shorter')) shorter();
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
