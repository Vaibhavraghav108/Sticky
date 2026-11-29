// Offline check of the main.js memory wiring (no Electron, no Claude calls):
// select -> applyLine -> signal -> undo on a temp file, and that main.js's chat docKey
// formula equals Brain's reader docKey. Run: node tools/test-memory-wiring.js
const path = require('path');
const os = require('os');
const fs = require('fs');
const crypto = require('crypto');
const assert = require('assert');
const root = path.join(__dirname, '..');

const claudePath = require.resolve(path.join(root, 'brain/claude.js'));
require.cache[claudePath] = { id: claudePath, filename: claudePath, loaded: true, exports: {
  startClaude: () => null, // no pre-warm in tests
  runClaude: ({ onText }) => ({ cancel() {}, done: Promise.resolve().then(() => { onText('say hi\n'); return { ok: true, model: 'fake' }; }) }),
} };
const { Memory } = require(path.join(root, 'brain/memory.js'));
const { Brain } = require(path.join(root, 'brain'));

const checks = [];
const check = (name, fn) => { try { fn(); checks.push([name, true]); } catch (e) { checks.push([name, false, e.message]); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-wiring-'));
const m = new Memory(path.join(dir, 'memory.json'));

check('select returns a domain', () => assert(typeof m.select({ text: 'a contract needs an offer and acceptance', question: '' }).domain === 'string'));
check('applyLine ignores bad input', () => assert.deepStrictEqual(m.applyLine(null), []));
let changes = [];
check('signal tooSimple gives an undoable change', () => {
  changes = m.signal('tooSimple', { domain: 'law', topic: '' });
  assert(changes.length === 1 && changes[0].id && changes[0].text);
});
check('undo works once', () => { assert(m.undo(changes[0].id) === true); assert(m.undo(changes[0].id) === false); });
check('onboard marks onboarded', () => { m.onboard({ picks: [{ domain: 'law', level: 'expert', focus: 'x' }], about: 'lawyer' }); assert(m.onboarded); });

// docKey: main.js formula vs Brain's
const file = '/Users/someone/Documents/Contract Law.pdf';
const mainKey = crypto.createHash('sha256').update(String(file).slice(0, 200)).digest('hex').slice(0, 16);
check('main.js source uses the same formula', () => {
  const src = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  assert(src.includes("crypto.createHash('sha256').update(file).digest('hex').slice(0, 16)"));
});
const b = new Brain(dir, () => {}, { memory: m });
b.explain({ reader: { file, page: 1, pageText: 'some page text long enough to explain here', question: '' }, depth: 'simple' }, { tier: 'fast' });
setTimeout(() => {
  check('Brain reader docKey equals main chat docKey', () => assert.strictEqual(b.lastAudience && b.lastAudience.docKey, mainKey));
  let bad = 0;
  for (const [n, ok, msg] of checks) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : msg); if (!ok) bad++; }
  console.log(bad ? 'FAIL' : 'PASS');
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
}, 500);
