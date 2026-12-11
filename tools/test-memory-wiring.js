// Offline check of the main.js memory wiring (no Electron, no Claude calls):
// select -> applyLine -> signal -> undo on a temp file. Run: node tools/test-memory-wiring.js
const path = require('path');
const os = require('os');
const fs = require('fs');
const assert = require('assert');
const root = path.join(__dirname, '..');

const { Memory } = require(path.join(root, 'brain/memory.js'));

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

let bad = 0;
for (const [n, ok, msg] of checks) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : msg); if (!ok) bad++; }
console.log(bad ? 'FAIL' : 'PASS');
fs.rmSync(dir, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
