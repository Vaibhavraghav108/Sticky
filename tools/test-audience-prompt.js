// Offline test (no Electron, no Claude calls): audience-aware prompts and the brain's meta lines.
// Run: node tools/test-audience-prompt.js
const path = require('path');
const os = require('os');
const fs = require('fs');
const assert = require('assert');
const root = path.join(__dirname, '..');

// 1) Prompts: assembled user messages and sizes.
const P = require(path.join(root, 'brain/prompt.js'));
const sizes = [['overlay', P.SYSTEM_PROMPT]];
for (const [n, p] of sizes) console.log(`system ${n}: ${p.length} chars ~${Math.round(p.length / 4)} tokens`);
for (const [n, p] of sizes) {
  assert(!/10-year-old|a child knows|simple words/.test(p), `${n}: child-only wording left`);
  assert(/meta domain=tech/.test(p) && /AUDIENCE \(/.test(p), `${n}: missing audience/meta`);
}
const aud = ['AUDIENCE: domain=law level=learning'];
console.log('\n--- overlay ---\n' + P.buildUserMessage({ kind: 'text', title: 'T', question: 'why?', depth: 'simple', text: 'body', audience: aud }));
assert(P.buildUserMessage({ kind: 'text', depth: 'simple', text: 'b' }).split('\n')[1] === 'AUDIENCE: level=learning');

// 2) The brain with a fake runClaude: the AUDIENCE line goes out, meta/learn lines never reach the stage.
const claudePath = require.resolve(path.join(root, 'brain/claude.js'));
let script = [], users = [];
require.cache[claudePath] = { id: claudePath, filename: claudePath, loaded: true, exports: {
  startClaude: () => null, // no pre-warm in tests
  runClaude: ({ onText, user }) => { users.push(user); return { cancel() {}, done: Promise.resolve().then(() => { for (const l of script) onText(l + '\n'); return { ok: true, model: 'fake' }; }) }; },
} };
const { Brain } = require(path.join(root, 'brain/index.js'));
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brain-test-'));
  const events = [];
  const brain = new Brain(dir, (e) => events.push(e));
  const text = 'The contract needs consideration, says the court. '.repeat(5);
  script = ['meta domain=law', 'title text="1. A"', 'say who=me text="hi"', 'learn term="estoppel" status=struggled', 'say who=me text="bye"'];
  await brain.explain({ text, kind: 'text' });
  assert.match(users[0], /AUDIENCE: domain=law level=learning/);
  assert(events.some((e) => e.type === 'line'), 'the lesson came through');
  assert(!events.some((e) => e.type === 'line' && /^(meta|learn)/.test(e.line)));
  assert(!events.some((e) => e.type === 'memory'));
  // Replay from cache: same input, same key, nothing sent.
  events.length = 0; script = ['SHOULD NOT RUN'];
  await brain.explain({ text, kind: 'text' });
  assert(events.some((e) => e.type === 'end' && e.cached));
  assert(!events.some((e) => e.type === 'line' && /^(meta|learn)/.test(e.line)));
  assert.equal(users.length, 1);
  // Another level asked for in the question: a new answer, not the cached one.
  events.length = 0; script = ['title text="x"', 'say who=me text="a"', 'say who=me text="b"'];
  await brain.explain({ text, question: 'explain it like im 5', kind: 'text' });
  assert.match(users[1], /level=new/);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nall ok');
})().catch((e) => { console.error(e); process.exit(1); });
