#!/usr/bin/env node
// macOS desktop regression test for the ask box and the stickman's mouse handling.
//
//   node tools/test-ui-scenarios.js [all|A|B1|B2|C|D|E|F|G|H]   (a comma list works too: D,E)
//
// The desktop is driven for real: CGEvent mouse (move / click / drag) and System Events
// keystrokes (the real OS keyboard path). Chrome DevTools (CDP) is only used to OBSERVE the
// renderer (focus, ask state, stickman pose / position) and to reset between cases.
// Needs: macOS, Accessibility for the terminal you run it from, Node 22+ (global WebSocket),
// TextEdit, and Google Chrome (scenarios E and G). Quit your own Sticky first; this script
// starts its own with STICKY_DEBUG=1 and --remote-debugging-port=9334.
//
// Scenarios
//   A  tap opens the box; a 40-char sentence typed at 1 char / 150 ms all lands
//   B1 text typed, 11 s idle: box stays open, text kept
//   B2 empty box, no input: closes by itself after ~9 s (expected)
//   C  type while the real mouse moves over stickman / box / desktop / a TextEdit window
//   D  box with text -> click inside TextEdit -> click the textarea again -> type (owner bug)
//   E  rapid taps: double, triple, tap while the selection is being read, tap mid-close
//   F  drags: 3 px press, fast far drag, drop over a window, no-button moves, screen corners
//   G  text selected in TextEdit, then in Chrome; tap: chip has the text, typing lands
//   H  tap the stickman during a lesson: the lesson stops, the next tap opens the box
//
// Safety rules baked in:
//  * Before EVERY key the renderer must have focus on #chat-input; otherwise typing stops
//    (so keys never leak into another app) and the case FAILs.
//  * "Focus" means keys land in #chat-input. The frontmost app is printed as info only
//    (Sticky is an accessory app; System Events never reports it as frontmost).
//  * TextEdit documents are created BEFORE activating TextEdit (an empty TextEdit shows an
//    Open panel that swallows everything) and closed unsaved in a finally. Chrome test
//    windows are closed by id in a finally.
//  * Every FAIL is re-run twice more, to tell flaky from deterministic.
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const PORT = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const osa = (src) => {
  try { return execFileSync('osascript', ['-e', src], { encoding: 'utf8', timeout: 15000 }).trim(); }
  catch (e) { throw Error(`osascript failed (${e.code || e.signal || 'error'}): ${src.replace(/\s+/g, ' ').slice(0, 90)}`); }
};
const jxa = (src, ...args) => execFileSync('osascript', ['-l', 'JavaScript', '-e', src, ...args.map(String)], { encoding: 'utf8', timeout: 30000 }).trim();

// ---------------------------------------------------------------------------------------
// Real mouse (CGEvent). Coordinates are SCREEN points.
//   move x y | click x y n gapMs | drag x y dx dy steps stepMs
// ---------------------------------------------------------------------------------------
const MOUSE_JXA = `
ObjC.import('ApplicationServices');
function run(a) {
  const post = (type, x, y) => $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, type, $.CGPointMake(x, y), 0));
  const n = (i) => Number(a[i]);
  if (a[0] === 'move') post($.kCGEventMouseMoved, n(1), n(2));
  if (a[0] === 'click') {
    for (let i = 0; i < n(3); i++) {
      post($.kCGEventLeftMouseDown, n(1), n(2)); delay(0.05); post($.kCGEventLeftMouseUp, n(1), n(2));
      if (i < n(3) - 1) delay(n(4) / 1000);
    }
  }
  if (a[0] === 'drag') {
    const x = n(1), y = n(2), dx = n(3), dy = n(4), steps = n(5);
    post($.kCGEventLeftMouseDown, x, y); delay(0.05);
    for (let i = 1; i <= steps; i++) { post($.kCGEventLeftMouseDragged, x + dx * i / steps, y + dy * i / steps); delay(n(6) / 1000); }
    post($.kCGEventLeftMouseUp, x + dx, y + dy);
  }
  return 'ok';
}`;
const move = (p) => jxa(MOUSE_JXA, 'move', p.x, p.y);
// A human-like move: several steps instead of one teleport (a hand never jumps, and the
// overlay switches click-through on from the moves it sees on the way).
let lastPos = null;
async function glide(p, steps = 6) {
  const from = lastPos || p;
  for (let i = 1; i <= steps; i++) {
    move({ x: from.x + ((p.x - from.x) * i) / steps, y: from.y + ((p.y - from.y) * i) / steps });
    await new Promise((r) => setTimeout(r, 25));
  }
  lastPos = p;
}
const click = (p, n = 1, gap = 0) => jxa(MOUSE_JXA, 'click', p.x, p.y, n, gap);
const drag = (p, dx, dy, steps = 6, stepMs = 30) => jxa(MOUSE_JXA, 'drag', p.x, p.y, dx, dy, steps, stepMs);

// Real keyboard: one keystroke through System Events to whatever app is key.
function key(ch) {
  if (!/^[a-z0-9 ]$/i.test(ch)) throw Error(`unsupported test character: ${ch}`);
  osa(`tell application "System Events" to keystroke "${ch}"`);
}
const frontApp = () => osa('tell application "System Events" to get name of first process whose frontmost is true');

// ---------------------------------------------------------------------------------------
// Source apps. Everything created here is removed again in cleanupApps().
// ---------------------------------------------------------------------------------------
const textEdit = { text: '', open: false };
const chromeIds = new Set();

function dismissOpenPanel() { // TextEdit with no document shows an Open panel; Cancel it
  try { osa('tell application "System Events" to tell process "TextEdit" to if exists (button "Cancel" of window 1) then click button "Cancel" of window 1'); } catch { /* no dialog open */ }
}
// The document is made first, then TextEdit is activated and given a known window rectangle.
function openTextEdit(text, bounds = [60, 120, 560, 460]) {
  osa(`tell application "TextEdit" to make new document with properties {text:"${text}"}`);
  dismissOpenPanel();
  osa(`tell application "TextEdit"
    activate
    set bounds of window 1 to {${bounds.join(', ')}}
  end tell`);
  textEdit.open = true; textEdit.text = text;
}
const textEditText = () => osa('tell application "TextEdit" to get text of document 1');
function textEditCenter() {
  const b = osa('tell application "TextEdit" to get bounds of window 1').split(',').map((s) => Number(s.trim()));
  // upper-left quarter of the window: far from the stickman and the ask box
  return { x: b[0] + (b[2] - b[0]) * 0.4, y: b[1] + (b[3] - b[1]) * 0.4 };
}
function closeTextEdit() {
  if (!textEdit.open) return;
  osa('tell application "TextEdit" to close every document saving no');
  textEdit.open = false;
}
// Select everything in a source app (Cmd+A), but only if that app really is frontmost.
function selectAllIn(appName) {
  if (frontApp() !== appName) throw Error(`expected ${appName} frontmost, got ${frontApp()}`);
  osa('tell application "System Events" to keystroke "a" using {command down}');
}
function openChrome(text) {
  const id = Number(osa('tell application "Google Chrome" to get id of (make new window)'));
  chromeIds.add(id);
  osa(`tell application "Google Chrome"
    activate
    set URL of active tab of window id ${id} to "data:text/html,<body style='font-size:40px'><p>${text.replace(/ /g, '%20')}</p></body>"
  end tell`);
  return id;
}
function closeChrome(id) {
  try { osa(`tell application "Google Chrome" to close window id ${id}`); } catch { /* window already closed */ }
  chromeIds.delete(id);
}
function cleanupApps() {
  try { closeTextEdit(); } catch (e) { console.error('TextEdit cleanup:', e.message); }
  for (const id of [...chromeIds]) closeChrome(id);
}

// ---------------------------------------------------------------------------------------
// DevTools protocol: observe the renderer
// ---------------------------------------------------------------------------------------
async function connectCdp() {
  for (let i = 0; i < 40; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = pages.find((p) => p.type === 'page');
      if (!page) throw Error('no page yet');
      const ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((ok, bad) => { ws.addEventListener('open', ok, { once: true }); ws.addEventListener('error', bad, { once: true }); });
      let id = 0; const pending = new Map();
      ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
      return {
        close: () => ws.close(),
        eval: (expression) => new Promise((resolve, reject) => {
          const n = ++id;
          pending.set(n, (d) => (d.error || d.result?.exceptionDetails ? reject(Error(JSON.stringify(d.error || d.result.exceptionDetails))) : resolve(d.result.result.value)));
          ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
        }),
      };
    } catch { await sleep(500); }
  }
  throw Error('could not reach Sticky on the debug port');
}

// ---------------------------------------------------------------------------------------
async function main() {
  delete process.env.ELECTRON_RUN_AS_NODE;
  const t0 = Date.now();
  const app = spawn(path.join(ROOT, 'node_modules/.bin/electron'), ['.', `--remote-debugging-port=${PORT}`], { cwd: ROOT, env: { ...process.env, STICKY_DEBUG: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  app.stderr.on('data', (d) => { if (/error/i.test(String(d))) process.stderr.write(d); });
  let c;
  const rows = [];
  try {
    c = await connectCdp();
    await sleep(2500);
    const ev = (e) => c.eval(e);

    // One snapshot of everything we judge on.
    const snap = async () => ({
      ...(await ev(`(() => { const s = window.__sticky, t = s.stage, b = s.me.bounds(), i = document.getElementById('chat-input');
        return { ...s.state(), active: document.activeElement?.id || null, hasFocus: document.hasFocus(), value: i.value,
          pose: s.me.pose, x: s.me.x, y: s.me.y, closing: document.getElementById('chat').classList.contains('closing'),
          backdrop: t.backdrop.alpha, winX: window.screenX, winY: window.screenY, iw: innerWidth, ih: innerHeight,
          l: b.x * t.s + t.ox, t: b.y * t.s + t.oy, r: (b.x + b.w) * t.s + t.ox, bt: (b.y + b.h) * t.s + t.oy }; })()`)),
      front: frontApp(),
    });
    // Screen point of the stickman's body centre / of the textarea.
    const stickPoint = async () => { const s = await snap(); return { x: s.winX + (s.l + s.r) / 2, y: s.winY + (s.t + s.bt) / 2 }; };
    const inputPoint = () => ev(`(() => { const r = document.getElementById('chat-input').getBoundingClientRect(); return { x: window.screenX + r.left + r.width / 2, y: window.screenY + r.top + r.height / 2 }; })()`);
    const screen = async () => { const s = await snap(); return { w: s.iw, h: s.ih, x0: s.winX, y0: s.winY }; };
    const focusOk = (s) => s.askOpen && s.active === 'chat-input' && s.hasFocus;
    const away = async () => { const sc = await screen(); move({ x: sc.x0 + sc.w * 0.5, y: sc.y0 + sc.h * 0.3 }); };

    const home = await snap();
    const START = { x: home.x, y: home.y };
    const resetStick = () => ev(`(() => { const s = window.__sticky; s.me.x = ${START.x}; s.me.y = ${START.y}; s.me.setPose('stand'); })()`);
    // Back to a clean starting state: box closed, input empty, stickman at its start spot.
    async function reset() {
      await ev(`(() => { window.__sticky.closeAsk(); document.getElementById('chat-input').value = ''; })()`);
      await resetStick();
      await away();
      await sleep(900);
    }
    // A real tap: approach (so hover / read-ahead fire), rest on it, click.
    async function tap(hover = 450) {
      const p = await stickPoint();
      move({ x: p.x - 80, y: p.y - 80 }); await sleep(100);
      move(p); await sleep(hover);
      click(p);
      return p;
    }
    async function waitFor(pred, ms, step = 100) {
      const start = Date.now(); let s;
      while (Date.now() - start < ms) { s = await snap(); if (pred(s)) return { s, ms: Date.now() - start, ok: true }; await sleep(step); }
      return { s, ms: Date.now() - start, ok: false };
    }
    // Tap and wait for the box (open + textarea focused).
    async function openBox() { await tap(); return (await waitFor(focusOk, 2500)).s; }

    // Type with the gate: stop before any key if the textarea isn't focused.
    async function typeText(text, delay = 150) {
      const start = await snap();
      let landed = 0, stopped = null;
      for (const ch of text) {
        const s = await snap();
        if (!focusOk(s)) { stopped = { at: landed, open: s.askOpen, active: s.active, hasFocus: s.hasFocus, front: s.front }; break; }
        key(ch); landed++;
        await sleep(delay);
      }
      await sleep(200);
      const end = await snap();
      const want = start.value + text.slice(0, landed);
      return { sent: landed, of: text.length, stopped, value: end.value, ok: !stopped && end.value === want && end.value.length === start.value.length + text.length, end };
    }
    const unchanged = () => !textEdit.open || textEditText() === textEdit.text;

    // ------------------------------------------------------------------ scenarios
    // Each returns { checks: [[label, boolean, detail?]], facts: {...} }
    const SCEN = {
      async A() {
        const s0 = await openBox();
        const text = 'sticky slow typing test one two three go'.slice(0, 40);
        const t = await typeText(text, 150);
        return { checks: [['box open + textarea focused', focusOk(s0), JSON.stringify({ open: s0.askOpen, active: s0.active, hasFocus: s0.hasFocus })], [`all ${text.length} chars landed`, t.ok, JSON.stringify({ sent: t.sent, value: t.value, stopped: t.stopped })]], facts: { frontInfo: s0.front, chars: t.sent } };
      },
      async B1() {
        await openBox();
        const t = await typeText('hello', 150);
        await sleep(11000);
        const s = await snap();
        return { checks: [['typed ok', t.ok], ['box open after 11 s', s.askOpen], ['text kept', s.value === 'hello', s.value]], facts: { afterMs: 11000 } };
      },
      async B2() {
        const s0 = await openBox();
        const t0 = Date.now();
        const r = await waitFor((s) => !s.askOpen, 13000, 250);
        const ms = Date.now() - t0;
        return { checks: [['opened', focusOk(s0)], ['closed by itself in 7-11 s (expected ~9 s)', r.ok && ms >= 7000 && ms <= 11000, `${ms} ms`]], facts: { closedAfterMs: ms } };
      },
      async C() {
        openTextEdit('test window c');
        await sleep(500);
        await reset();
        const s0 = await openBox();
        const sc = await screen();
        const targets = [
          ['stickman', await stickPoint()],
          ['box', await inputPoint()],
          ['desktop', { x: sc.x0 + sc.w * 0.55, y: sc.y0 + 90 }],
          ['TextEdit window', textEditCenter()],
        ];
        const checks = [['box open + focused', focusOk(s0)]];
        for (const [name, p] of targets) {
          move(p); await sleep(250);
          const t = await typeText('abc', 150);
          const s = await snap();
          checks.push([`type 3 chars with mouse over ${name}`, t.ok && s.askOpen, JSON.stringify({ sent: t.sent, value: t.value, stopped: t.stopped, open: s.askOpen })]);
        }
        checks.push(['TextEdit document unchanged', unchanged()]);
        closeTextEdit();
        return { checks, facts: {} };
      },
      async D() {
        openTextEdit('test window d');
        await sleep(500);
        const tp = textEditCenter();
        const checks = [];
        // Part 1 (run first, from a clean state): empty box + click away closes (expected).
        await reset();
        const o2 = await openBox();
        lastPos = await inputPoint(); await glide(tp); await sleep(200); click(tp);
        const closed = await waitFor((s) => !s.askOpen, 1500, 100);
        checks.push(['empty box + click away closes (expected)', closed.ok, `${closed.ms} ms; focused before: ${focusOk(o2)}; after: ${JSON.stringify({ open: closed.s.askOpen, hasFocus: closed.s.hasFocus })}`]);
        // Part 2 (owner bug): text in the box, click into another app's window, click back, type.
        await reset();
        await openBox();
        const t1 = await typeText('hello', 150);
        lastPos = await inputPoint(); await glide(tp); await sleep(200); click(tp); await sleep(500);
        const awayS = await snap();
        const bp = await inputPoint();
        move(bp); await sleep(300); click(bp); await sleep(600);
        const back = await snap();
        const t2 = await typeText('xyz', 150);
        checks.push(
          ['typed hello before leaving', t1.ok],
          ['box stays open (with text) after click in TextEdit', awayS.askOpen, JSON.stringify({ open: awayS.askOpen, hasFocus: awayS.hasFocus, active: awayS.active })],
          ['textarea focused again after clicking it', focusOk(back), JSON.stringify({ open: back.askOpen, hasFocus: back.hasFocus, active: back.active, front: back.front })],
          ['typed xyz lands: value helloxyz', t2.ok && t2.value === 'helloxyz', JSON.stringify({ sent: t2.sent, value: t2.value, stopped: t2.stopped })],
          ['TextEdit document unchanged', unchanged()],
        );
        closeTextEdit();
        return { checks, facts: { afterAwayFocus: awayS.hasFocus, afterBackFocus: back.hasFocus } };
      },
      async E() {
        const checks = [];
        const facts = {};
        const modes = ['double', 'triple', 'pending', 'closing'];
        for (const mode of modes) {
          await reset();
          let chrome = null;
          try {
            let p;
            if (mode === 'pending') {
              // Chrome selection: reading it takes a Cmd+C round trip, so askPending is true for a while.
              chrome = openChrome(`Pending selection ${Date.now()}`);
              await sleep(1500);
              selectAllIn('Google Chrome');
              await sleep(300);
              p = await stickPoint();
              move({ x: p.x - 80, y: p.y - 80 }); await sleep(100); move(p); await sleep(450);
              click(p);
              const seen = await waitFor((s) => s.askPending, 1200, 20);
              facts.pendingObservedAfterMs = seen.ok ? seen.ms : null;
              if (seen.ok) click(p);
              checks.push(['pending: saw askPending after first click', seen.ok]);
            } else if (mode === 'closing') {
              p = await tap();
              await waitFor((s) => s.askOpen, 2500);
              await sleep(500);
              await ev('window.__sticky.closeAsk()');
              await sleep(200);
              click(p);
            } else {
              p = await stickPoint();
              move({ x: p.x - 80, y: p.y - 80 }); await sleep(100); move(p); await sleep(450);
              click(p, mode === 'double' ? 2 : 3, 120);
            }
            await sleep(1500);
            const after = await snap();
            facts[`${mode}.after`] = `${after.askOpen ? 'open' : after.askPending ? 'pending' : 'closed'}/${after.pose}`;
            // Pose may legitimately be think while the box is open; stuck means closed but still posed.
            const idleLike = after.askOpen || after.askPending || !['dangle', 'think', 'catch'].includes(after.pose);
            checks.push([`${mode}: pose not stuck (dangle/think/catch) once closed`, idleLike, `${after.pose}`]);
            if (after.askOpen || after.askPending) { // a tap on an open box closes it (expected)
              await tap(); await sleep(900);
            }
            const o = await openBox();
            const t = await typeText('z', 150);
            checks.push([`${mode}: normal tap then opens box, typing lands`, focusOk(o) && t.ok, JSON.stringify({ open: o.askOpen, active: o.active, hasFocus: o.hasFocus, stopped: t.stopped, value: t.value })]);
          } finally { if (chrome) closeChrome(chrome); }
        }
        return { checks, facts };
      },
      async F() {
        openTextEdit('drag target');
        await sleep(500);
        const checks = [];
        const facts = {};
        const sc = await screen();
        const winCenter = textEditCenter();
        const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
        const cases = [
          ['3px press-release', 3, 0],
          ['fast 400px drag, far release', -400, -100],
          ['release over TextEdit window', null, null],
        ];
        for (const [name, dx0, dy0] of cases) {
          await reset();
          const p = await stickPoint();
          move({ x: p.x - 60, y: p.y - 60 }); await sleep(100); move(p); await sleep(450);
          const before = await snap();
          const dx = dx0 ?? winCenter.x - p.x, dy = dy0 ?? winCenter.y - p.y;
          if (dx0 === 3) drag(p, 3, 0, 1, 20); else drag(p, dx, dy, 6, 25);
          await sleep(1000);
          const dropped = await snap();
          if (dx0 === 3) {
            // acts as a tap (expected): box opens, stickman not moved
            const opened = await waitFor((s) => s.askOpen, 2000);
            checks.push([`${name}: acts as tap, box opens; stickman unmoved`, opened.ok && dist(dropped, before) < 5, JSON.stringify({ open: opened.ok, moved: Math.round(dist(dropped, before)) })]);
            continue;
          }
          const moved = dist(dropped, before);
          checks.push([`${name}: stickman moved with the drag`, moved > 80, `moved ${Math.round(moved)} units`]);
          checks.push([`${name}: not stuck in dangle after release`, dropped.pose !== 'dangle', dropped.pose]);
          // now hover with NO button: it must not follow
          const here = { x: dropped.x, y: dropped.y };
          for (const q of [{ x: sc.x0 + 300, y: sc.y0 + 300 }, { x: sc.x0 + 700, y: sc.y0 + 200 }, { x: sc.x0 + 400, y: sc.y0 + 600 }, { x: sc.x0 + 200, y: sc.y0 + 150 }]) { move(q); await sleep(150); }
          const hov = await snap();
          checks.push([`${name}: no-button moves do not drag it`, dist(hov, here) < 5, `drift ${Math.round(dist(hov, here))}`]);
          const st = await waitFor((s) => s.pose === 'stand', 1000, 100);
          checks.push([`${name}: pose back to stand within 1 s`, st.ok, st.s.pose]);
          const o = await openBox();
          checks.push([`${name}: next tap opens box`, focusOk(o), JSON.stringify({ open: o.askOpen, active: o.active, hasFocus: o.hasFocus })]);
        }
        // corners and edges: whole stickman must stay on screen
        const inset = 6; // not 0: the screen corners can be hot corners
        const spots = [[inset, 400], [sc.w - inset, 400], [500, inset], [500, sc.h - inset], [inset, inset], [sc.w - inset, inset], [inset, sc.h - inset], [sc.w - inset, sc.h - inset]];
        const bad = [];
        for (const [tx, ty] of spots) {
          await reset();
          const p = await stickPoint();
          move({ x: p.x - 60, y: p.y - 60 }); await sleep(100); move(p); await sleep(450);
          drag(p, sc.x0 + tx - p.x, sc.y0 + ty - p.y, 8, 25);
          await sleep(700);
          const s = await snap();
          const on = s.l >= -1 && s.t >= -1 && s.r <= s.iw + 1 && s.bt <= s.ih + 1;
          if (!on) bad.push(`(${tx},${ty}) -> ${Math.round(s.l)},${Math.round(s.t)},${Math.round(s.r)},${Math.round(s.bt)} in ${s.iw}x${s.ih}`);
        }
        checks.push([`drag to 8 edges/corners keeps stickman on screen`, bad.length === 0, bad.join('; ') || 'all within viewport']);
        checks.push(['TextEdit document unchanged', unchanged()]);
        await resetStick();
        closeTextEdit();
        return { checks, facts };
      },
      async G() {
        const checks = [];
        const facts = {};
        for (const source of ['TextEdit', 'Chrome']) {
          await reset();
          const text = `Zebra quokka ${source} ${Date.now() % 100000}`;
          let chrome = null;
          try {
            if (source === 'TextEdit') { openTextEdit(text); await sleep(700); selectAllIn('TextEdit'); }
            else { chrome = openChrome(text); await sleep(1500); selectAllIn('Google Chrome'); }
            await sleep(400);
            const o = await openBox();
            const t = await typeText('z', 150);
            await sleep(5000);
            const end = await snap();
            checks.push([`${source}: chip has the selected text`, o.askSelection === text && o.askSource === 'selected', JSON.stringify({ got: o.askSelection, src: o.askSource })]);
            checks.push([`${source}: typing lands`, focusOk(o) && t.ok, JSON.stringify({ stopped: t.stopped, value: t.value })]);
            checks.push([`${source}: box open after 5 s`, end.askOpen && end.value === 'z']);
            if (source === 'TextEdit') checks.push(['TextEdit document unchanged', unchanged()]);
            facts[`${source}.readMs`] = o.askTimes?.readMs;
          } finally { if (chrome) closeChrome(chrome); closeTextEdit(); }
        }
        return { checks, facts };
      },
      async H() {
        await ev(`window.__pd = 0; window.play([{ do: 'wait', ms: 20000 }]).then(() => { window.__pd = 1; }); 'started'`);
        const running = await waitFor((s) => s.backdrop > 0.5, 6000, 200);
        // It must have finished running onto the board (a tap at a stale spot just misses it).
        const landed = await waitFor((s) => Math.abs(s.x - 90) < 1 && Math.abs(s.y - 540) < 1 && s.pose === 'stand', 8000, 200);
        await sleep(500);
        const p = await stickPoint();
        move({ x: p.x - 60, y: p.y - 60 }); await sleep(100); move(p); await sleep(450);
        click(p);
        const stopped = await waitFor((s) => s.backdrop < 0.02, 6000, 150);
        await sleep(2500); // it runs back to the corner; play() resolves when the exit animation ends
        const pd = await ev('window.__pd');
        const o = await openBox();
        const t = await typeText('z', 150);
        return { checks: [
          ['lesson was running (backdrop up), stickman on the board', running.ok && landed.ok],
          ['tap stops the lesson (play() resolved, backdrop gone)', pd === 1 && stopped.ok, `playDone=${pd} backdropGone=${stopped.ok} in ${stopped.ms} ms`],
          ['next tap opens the box, typing lands', focusOk(o) && t.ok, JSON.stringify({ open: o.askOpen, active: o.active, hasFocus: o.hasFocus, stopped: t.stopped })],
        ], facts: {} };
      },
    };

    // ------------------------------------------------------------------ runner
    // Sanity first: the real keyboard path reaches TextEdit at all.
    const arg = process.argv[2] || 'all';
    const names = arg === 'all' ? Object.keys(SCEN) : arg.split(',');
    for (const n of names) if (!SCEN[n]) throw Error(`unknown scenario ${n}`);
    if (arg === 'all' || process.argv[3] === 'sanity') {
      try {
        openTextEdit('', [60, 120, 560, 460]);
        await sleep(600);
        for (const ch of 'abc') { key(ch); await sleep(120); }
        await sleep(200);
        // TextEdit shows an inline-prediction popup ("Abc x") after typing; while it is up TextEdit
        // stops answering Apple events (they time out). Escape dismisses it.
        osa('tell application "System Events" to key code 53');
        await sleep(300);
        const got = textEditText();
        rows.push(['SANITY', got === 'abc' ? 'PASS' : 'FAIL', `System Events keystrokes into TextEdit -> ${JSON.stringify(got)}`]);
      } catch (e) { rows.push(['SANITY', 'FAIL', String(e.message)]); }
      finally { try { closeTextEdit(); } catch { /* best-effort cleanup */ } await sleep(2000); } // macOS re-activates another app after the last window closes
    }

    for (const name of names) {
      let fails = 0, last = null, firstFail = null;
      const maxRuns = 3;
      for (let attempt = 1; attempt <= maxRuns; attempt++) {
        try { cleanupApps(); } catch { /* best-effort cleanup */ }
        await reset();
        let res;
        try { res = await SCEN[name](); } catch (e) { res = { checks: [['scenario threw', false, String(e.stack || e).split('\n').slice(0, 3).join(' ')]], facts: {} }; }
        cleanupApps();
        const failed = res.checks.filter((k) => !k[1]);
        last = res;
        console.log(`${name} run ${attempt}: ${failed.length ? 'FAIL' : 'PASS'}`);
        for (const k of res.checks) console.log(`    ${k[1] ? 'ok  ' : 'FAIL'} ${k[0]}${k[2] ? '  [' + k[2] + ']' : ''}`);
        if (failed.length) { fails++; firstFail = firstFail || failed; }
        else if (attempt === 1) break; // passed first time: no reruns needed
      }
      const status = fails === 0 ? 'PASS' : `FAIL (${fails}/${fails === 0 ? 1 : 3} runs failed${fails === 3 ? ', deterministic' : ', flaky'})`;
      const detail = fails ? firstFail.map((k) => `${k[0]}${k[2] ? ' [' + k[2] + ']' : ''}`).join(' | ') : Object.entries(last.facts).map(([k, v]) => `${k}=${v}`).join(' ') || last.checks.map((k) => k[0]).slice(0, 2).join(' | ');
      rows.push([name, status, detail]);
    }
  } finally {
    try { cleanupApps(); } catch (e) { console.error('cleanup:', e.message); }
    try { c?.close(); } catch { /* already closed */ }
    try { app.kill(); } catch { /* already exited */ }
    console.log('\nRESULTS');
    for (const r of rows) console.log(`${r[0]} | ${r[1]} | ${r[2]}`);
    console.log(`\nruntime ${Math.round((Date.now() - t0) / 1000)} s`);
    try { console.log('TextEdit docs left:', osa('tell application "TextEdit" to get count of documents')); } catch { /* TextEdit not running */ }
    try { console.log('Chrome test windows left:', chromeIds.size); } catch { /* report only */ }
    process.exitCode = rows.every((r) => r[1] === 'PASS') ? 0 : 1;
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
