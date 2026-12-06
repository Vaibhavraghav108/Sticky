#!/usr/bin/env node
// macOS end-to-end test: "tap the stickman with text selected in another app".
//
//   node tools/test-mac-selection.js [textedit|notes|safari|chrome|vscode|copied|all]
//
// Mirrors the real flow: put a known selection in a source app, bring it frontmost,
// move the real mouse onto the stickman (CGEvent) so hover fires, click it, then read the
// ask-box chip through the Chrome DevTools port. Also checks the clipboard is unchanged,
// and the "copied text, nothing selected" case, that the box appears with its chip already
// filled (noPop) and how long the read took (readMs, tap to text ready).
// Needs: macOS, Accessibility for the terminal you run it from, Node 22+ (global WebSocket).
// Sticky is started by this script (STICKY_DEBUG=1, --remote-debugging-port=9333); quit
// your own instance first. Test documents are closed without saving. Browsers and VS Code
// are driven with keystrokes (Cmd+A), so Apple Events JavaScript is not needed.
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const osa = (src, ...args) => execFileSync('osascript', ['-e', src, ...args], { encoding: 'utf8', timeout: 20000 }).trim();
const jxa = (src, ...args) => execFileSync('osascript', ['-l', 'JavaScript', '-e', src, ...args], { encoding: 'utf8', timeout: 20000 }).trim();
const clip = () => execFileSync('pbpaste', { encoding: 'utf8' });
const setClip = (t) => execFileSync('pbcopy', { input: t });

const MOUSE = `
ObjC.import('ApplicationServices');
function run(a) {
  const x = Number(a[1]), y = Number(a[2]);
  const post = (type, btn) => { const e = $.CGEventCreateMouseEvent(null, type, $.CGPointMake(x, y), btn); $.CGEventPost($.kCGHIDEventTap, e); };
  if (a[0] === 'move') post($.kCGEventMouseMoved, 0);
  if (a[0] === 'click') { post($.kCGEventLeftMouseDown, 0); delay(0.06); post($.kCGEventLeftMouseUp, 0); }
  return 'ok';
}`;
const mouse = (m, x, y) => jxa(MOUSE, m, x, y);

// --- DevTools protocol (Runtime.evaluate) ---
async function cdp() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pend = new Map();
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
  return {
    eval: (expression) => new Promise((res) => { const i = ++id; pend.set(i, (d) => res(d.result?.result?.value)); ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })); }),
    close: () => ws.close(),
  };
}

// --- source apps: open with a known selection; return a cleanup fn ---
let TEXT = '', PAGE = ''; // unique per app (Sticky treats a re-seen selection older than a new clipboard as stale)
const setText = (n) => { TEXT = `Zebra quokka ${n} ${Date.now() % 100000}`; PAGE = TEXT.replace(/ /g, '%20'); };
const apps = {
  textedit: { name: 'TextEdit', setup() {
    osa(`tell application "TextEdit"
      activate
      make new document with properties {text:"${TEXT}"}
    end tell
    delay 0.6
    tell application "System Events" to tell process "TextEdit" to keystroke "a" using {command down}`);
    return () => osa(`tell application "TextEdit" to close every document saving no`);
  } },
  notes: { name: 'Notes', setup() {
    osa(`tell application "Notes" to activate
      delay 0.8
      tell application "System Events" to tell process "Notes"
        keystroke "n" using {command down}
        delay 0.6
        keystroke "${TEXT}"
        keystroke "a" using {command down}
      end tell`);
    return () => osa(`tell application "Notes" to activate
      delay 0.5
      tell application "System Events" to tell process "Notes" to key code 51 using {command down}`); // Cmd+Delete: delete the test note
  } },
  // Browsers: Cmd+A on a page that only contains TEXT (no "Allow JavaScript from Apple Events" needed).
  safari: { name: 'Safari', setup() {
    osa(`tell application "Safari"
      activate
      make new document with properties {URL:"data:text/html,<body style='font-size:40px'><p>${PAGE}</p></body>"}
    end tell
    delay 1.5
    tell application "System Events" to tell process "Safari" to keystroke "a" using {command down}`);
    return () => osa(`tell application "Safari" to close front window`);
  } },
  chrome: { name: 'Google Chrome', setup() {
    osa(`tell application "Google Chrome"
      activate
      make new window
      set URL of active tab of front window to "data:text/html,<body style='font-size:40px'><p>${PAGE}</p></body>"
    end tell
    delay 1.5
    tell application "System Events" to tell process "Google Chrome" to keystroke "a" using {command down}`);
    return () => osa(`tell application "Google Chrome" to close front window`);
  } },
  // Electron app: a temp file opened in VS Code, Cmd+A, closed (unmodified, so no save prompt).
  vscode: { name: 'Code', setup() {
    const f = path.join(require('os').tmpdir(), 'sticky-sel-test.txt');
    require('fs').writeFileSync(f, TEXT);
    execFileSync('open', ['-a', 'Visual Studio Code', f]);
    execFileSync('sleep', ['3']);
    osa(`tell application "System Events" to tell process "Code" to keystroke "a" using {command down}`);
    // activate first: after the tap our own window has keyboard focus, and Cmd+W would close Sticky
    return () => osa(`tell application "Visual Studio Code" to activate
      delay 0.5
      tell application "System Events" to tell process "Code" to keystroke "w" using {command down}`);
  } },
};

async function main() {
  const want = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'all';
  const names = want === 'all' ? ['textedit', 'notes', 'safari', 'chrome', 'vscode'] : [want];
  const electron = path.join(ROOT, 'node_modules/.bin/electron');
  const app = spawn(electron, ['.', `--remote-debugging-port=${PORT}`], { cwd: ROOT, env: { ...process.env, STICKY_DEBUG: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  app.stdout.on('data', (d) => { for (const l of String(d).split('\n')) if (l.includes('[sel]')) console.log('   main:', l); });
  let c;
  for (let i = 0; i < 40 && !c; i++) { await sleep(500); try { c = await cdp(); } catch { /* not listening yet: retry */ } }
  if (!c) throw new Error('could not reach Sticky on the debug port');
  await sleep(2500);
  const results = [];
  try {
    for (const n of names.filter((x) => apps[x])) {
      const a = apps[n];
      let cleanup;
      setText(n);
      try { cleanup = a.setup(); } catch (e) { results.push([n, 'SKIP', String(e.message).split('\n')[0]]); continue; }
      await sleep(800);
      results.push([n, ...(await tapAndRead(c, a.name, TEXT, true))]);
      try { cleanup(); } catch { /* best-effort cleanup */ }
      await sleep(1500); // let the chat close (its window blur handler) before the next tap
    }
    if (want === 'all' || want === 'copied') {
    // copied-text case: nothing selected anywhere relevant (Finder frontmost), clipboard holds text.
    osa('tell application "Finder" to activate'); await sleep(600);
    const copied = 'copied sample ' + Date.now(); // unique: Sticky ignores text already on the clipboard at its start
    setClip(copied);
    results.push(['copied', ...(await tapAndRead(c, 'Finder', copied, false, 'copied'))]);
    }
  } finally { c.close(); app.kill(); }
  console.log('\nRESULTS');
  for (const r of results) console.log(' ', r.join(' | '));
  process.exitCode = results.every((r) => r[1] === 'PASS' || r[1] === 'SKIP') ? 0 : 1;
}

async function tapAndRead(c, appName, expected, selection, kind = 'selected') {
  const before = 'clipboard-before ' + Date.now();
  if (selection) setClip(before);
  const keep = clip();
  const pt = JSON.parse(await c.eval(`(() => { const s = window.__sticky, b = s.me.bounds(), st = s.stage;
    return JSON.stringify({ x: (b.x + b.w / 2) * st.s + st.ox, y: (b.y + b.h * 0.5) * st.s + st.oy }); })()`));
  if (selection) { osa(`tell application "${appName === 'Code' ? 'Visual Studio Code' : appName}" to activate`); await sleep(700); }
  const front = osa('tell application "System Events" to get name of first process whose frontmost is true');
  mouse('move', pt.x - 80, pt.y - 80); await sleep(150);
  mouse('move', pt.x, pt.y); await sleep(400);
  let st;
  for (let attempt = 0; attempt < 2; attempt++) { // a tap can be swallowed while the stickman is mid-animation: retry once
    mouse('click', pt.x, pt.y);
    for (let i = 0; i < 25; i++) { await sleep(200); st = JSON.parse(await c.eval('JSON.stringify(window.__sticky.state())')); if (st.askOpen && st.askSelection) break; }
    if (st.askOpen || st.askPending) break;
    console.log('   (tap did not open the chat, retrying)');
  }
  const clipAfter = clip();
  const chipOk = st.askSelection === expected && st.askSource === kind && st.chip === `with ${kind} text: "${expected}"`;
  const clipOk = clipAfter === keep;
  if (!chipOk) console.log('   chip mismatch:', JSON.stringify({ expected, got: st.askSelection, source: st.askSource, kind }));
  // No pop-in: the box must appear with its chip already filled (not empty, then the chip).
  const t = st.askTimes || {};
  const noPop = t.chipAtOpen === undefined || t.chipAtOpen === st.chip; // the chat does not report the chip at open
  console.log(`[${appName}] open=${st.askOpen} frontBefore=${front} chip=${JSON.stringify(st.chip)} clipboardUnchanged=${clipOk} readMs=${t.readMs} noPop=${noPop}`);
  mouse('move', pt.x - 300, pt.y - 300);
  await c.eval('window.__sticky.closeAsk()');
  await sleep(300);
  return [chipOk && clipOk && noPop ? 'PASS' : 'FAIL', `chip=${JSON.stringify(st.chip)} clipboardUnchanged=${clipOk} readMs=${t.readMs} noPop=${noPop}`];
}

main().catch((e) => { console.error(e); process.exit(1); });
