// Offline test (no Electron, no Claude calls): audience-aware prompts + Brain memory wiring.
// Run: node tools/test-memory-prompt.js
const path = require('path');
const os = require('os');
const fs = require('fs');
const assert = require('assert');
const root = path.join(__dirname, '..');

// 1) Prompts: assembled user messages and sizes.
const P = require(path.join(root, 'brain/prompt.js'));
const sizes = [['overlay', P.SYSTEM_PROMPT], ['reader', P.READER_PROMPT], ['chat', P.CHAT_PROMPT]];
for (const [n, p] of sizes) console.log(`system ${n}: ${p.length} chars ~${Math.round(p.length / 4)} tokens`);
for (const [n, p] of sizes) {
  assert(!/10-year-old|a child knows|simple words/.test(p), `${n}: child-only wording left`);
  assert(/meta domain=tech/.test(p) && /AUDIENCE \(/.test(p), `${n}: missing audience/meta`);
}
const aud = ['AUDIENCE: domain=law level=learning focus="contract law" about="2nd-year law student"', 'TOPICS: consideration=comfortable', 'KNOWS: offer | STRUGGLED: estoppel', 'NOTES: likes real case examples'];
console.log('\n--- overlay ---\n' + P.buildUserMessage({ kind: 'text', title: 'T', question: 'why?', depth: 'simple', text: 'body', audience: aud }));
console.log('\n--- reader (no audience: default) ---\n' + P.buildReaderUserMessage({ page: 2, text: 'page text', depth: 'deep' }));
console.log('\n--- chat ---\n' + P.buildChatUserMessage({ page: 2, text: 'page text', question: 'what is X?', depth: 'simple', topic: null, history: [{ role: 'user', text: 'hi' }], audience: aud }));
assert(P.buildUserMessage({ kind: 'text', depth: 'simple', text: 'b' }).split('\n')[1] === 'AUDIENCE: level=learning');

// Unknown domain: the rule is in every system prompt; the message carries the compact line as is.
for (const [n, p] of [...sizes, ['screen', P.SCREEN_PROMPT]]) assert(/domain=\?/.test(p), `${n}: missing domain=? rule`);
{
  const { Memory } = require(path.join(root, 'brain/memory.js'));
  const mm = new Memory(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mem-prompt-')), 'm.json'));
  mm.onboard({ picks: [{ domain: 'law', level: 'expert' }] });
  const sel = mm.select({ text: 'x = 1', question: 'what does this mean?' });
  assert(sel.unknown && /domain=\?.*law=expert/.test(sel.lines[0]));
  const um = P.buildUserMessage({ kind: 'text', depth: 'simple', text: 'b', audience: sel.lines });
  const sm = P.buildScreenMessage({ kind: 'screen', question: 'what does this mean?', depth: 'simple', screenshot: { w: 10, h: 10 }, audience: sel.lines });
  assert(um.includes(sel.lines[0]) && sm.includes(sel.lines[0]), 'unknown line reaches the overlay and screen messages');
  const known = mm.select({ text: 'court contract plaintiff' });
  assert(!known.unknown && !/domain=\?/.test(P.buildUserMessage({ kind: 'text', depth: 'simple', text: 'b', audience: known.lines })));
}

// 2) Brain interception with a fake runClaude and fake memory.
const claudePath = require.resolve(path.join(root, 'brain/claude.js'));
let script = [];
require.cache[claudePath] = { id: claudePath, filename: claudePath, loaded: true, exports: {
  startClaude: () => null, // no pre-warm in tests
  runClaude: ({ onText }) => ({ cancel() {}, done: Promise.resolve().then(() => { for (const l of script) onText(l + '\n'); return { ok: true, model: 'fake' }; }) }),
} };
// Use the real parser if brain/memory.js exists, else a tiny stand-in.
try { require(path.join(root, 'brain/memory.js')); } catch {
  const mp = path.join(root, 'brain/memory.js');
  require.cache[mp] = { id: mp, filename: mp, loaded: true, exports: { parseMemoryLine: (raw) => {
    const m = /^\+?\s*(meta|learn)\s+(.*)$/.exec(raw);
    if (!m) return null;
    const a = {}; for (const kv of m[2].matchAll(/(\w+)=("([^"]*)"|\S+)/g)) a[kv[1]] = kv[3] ?? kv[2];
    return { do: m[1], ...a };
  } } };
  Module = require('module'); const orig = Module._resolveFilename;
  Module._resolveFilename = function (r, ...x) { return r === './memory' ? mp : orig.call(this, r, ...x); };
}
const { Brain } = require(path.join(root, 'brain/index.js'));
const calls = [];
const memory = {
  select: (a) => { calls.push(['select', a]); return { domain: 'general', topics: ['t1'], lines: aud }; },
  beginReply: () => calls.push(['begin']),
  applyLine: (step, o) => { calls.push(['apply', step, o]); return step.do === 'learn' ? [{ id: 'c1', text: 'noted', at: 1 }] : []; },
};
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brain-test-'));
  const events = [];
  const brain = new Brain(dir, (e) => events.push(e), { memory });
  assert.strictEqual(brain.lastAudience, null);
  script = ['meta domain=law', 'title text="1. A"', 'say who=me text="hi"', 'learn term="estoppel" status=struggled', 'say who=me text="bye"'];
  await brain.explain({ text: 'The contract needs consideration. '.repeat(5) , kind: 'text' });
  const types = (evs) => evs.map((e) => e.type + (e.line ? ':' + e.line.split(' ')[0] : '')).join(' ');
  console.log('\nlive events:', types(events));
  assert(!events.some((e) => e.type === 'line' && /^(meta|learn)/.test(e.line)));
  assert(events.some((e) => e.type === 'memory' && e.change.id === 'c1'));
  assert.strictEqual(brain.lastAudience.domain, 'law');
  assert.strictEqual(calls.filter((c) => c[0] === 'begin').length, 1);
  assert.strictEqual(calls.find((c) => c[0] === 'select')[1].docKey.length, 16);
  assert.strictEqual(calls.find((c) => c[0] === 'apply')[2].cached, false);

  // Replay from cache: same input, same audience -> same key; meta/learn applied with cached:true, not emitted.
  events.length = 0; calls.length = 0; script = ['SHOULD NOT RUN'];
  await brain.explain({ text: 'The contract needs consideration. '.repeat(5), kind: 'text' });
  console.log('cached events:', types(events));
  assert(events.some((e) => e.type === 'end' && e.cached));
  assert(!events.some((e) => e.type === 'line' && /^(meta|learn)/.test(e.line)));
  assert(calls.filter((c) => c[0] === 'apply').every((c) => c[2].cached === true) && calls.some((c) => c[0] === 'apply'));

  // Different audience -> different cache key (new live call).
  events.length = 0; script = ['title text="x"', 'say who=me text="a"', 'say who=me text="b"'];
  memory.select = () => ({ domain: 'general', topics: [], lines: ['AUDIENCE: level=expert'] });
  await brain.explain({ text: 'The contract needs consideration. '.repeat(5), kind: 'text' });
  assert(events.some((e) => e.type === 'end' && e.cached === false), 'audience change must miss cache');

  // Chat: docKey from input.chat.docKey; userAsked true.
  calls.length = 0; events.length = 0; script = ['chat text="a"', 'back text="b"'];
  memory.select = (a) => { calls.push(['select', a]); return { domain: 'general', topics: [], lines: aud }; };
  await brain.explain({ chat: { page: 1, pageText: 'x'.repeat(50), question: 'why?', docKey: 'abc123' } });
  assert.strictEqual(calls.find((c) => c[0] === 'select')[1].docKey, 'abc123');

  // No memory: still works, meta line is dropped.
  const b2 = new Brain(fs.mkdtempSync(path.join(os.tmpdir(), 'brain-test-')), (e) => events.push(e));
  events.length = 0; script = ['meta domain=tech', 'title text="x"', 'say who=me text="a"', 'say who=me text="b"'];
  await b2.explain({ text: 'hello world, a plain text that is long enough', kind: 'text' });
  assert(!events.some((e) => e.type === 'line' && /^meta/.test(e.line)));
  console.log('\nall ok');
})().catch((e) => { console.error(e); process.exit(1); });
