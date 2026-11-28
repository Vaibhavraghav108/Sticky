// Wires the stage, the main stickman, mouse interaction, the AI brain, and menu commands.
//
//   left-click the stickman   → explain the selected text (Linux) / copied text (Mac, Windows)
//                               click again while it plays → stop
//   drop a file / link / text on the stickman → explain that
//   drag the stickman          → it flies along with the cursor; when you let go it
//                                does a little landing and stands there. That spot is its
//                                home: it flies back there after every lesson
//   right-click                → menu (explain a file, quality, demos, stop, speed, quit)
//   Ctrl+Alt+E                 → explain the selection without clicking
//   Ctrl+Alt+Q                 → quit

import { Stage } from './engine/stage.js';
import { Stickman } from './engine/stickman.js';
import { Runner } from './engine/runner.js';
import { parseLine, StepQueue } from './engine/lineformat.js';
import { DEMOS, TEXT_DEMOS } from './demos.js';

const overlay = window.overlay || {
  setHitRects() {}, setInteractive() {}, showMenu() {}, onCommand() {}, explain() {}, cancel() {}, onBrain() {},
  pathForFile: () => '', platform: 'web',
};
const params = new URLSearchParams(location.search);
const SHOT_MODE = params.get('shot') === '1';

await document.fonts.load('20px "Patrick Hand"').catch(() => {});

const canvas = document.getElementById('stage');
const stage = new Stage(canvas, { onHitRects: (r) => overlay.setHitRects(r) });
stage.clock.speed = Number(params.get('speed')) || 1;
// --- home: the spot the user dragged the stickman to ---------------------------
// Saved in screen pixels (the stage scale changes with the window), per machine.
// Only a convenience, so storage failures just fall back to the corner.
const HOME_KEY = 'stickman.home';
let savedHome = null;
// Test runs (npm run shot) never read or write the user's saved home.
if (!SHOT_MODE) try { savedHome = JSON.parse(localStorage.getItem(HOME_KEY) || 'null'); } catch {}
function homeSpot() {
  if (!savedHome || typeof savedHome.x !== 'number') return { pt: stage.homePoint(), air: false };
  const x = Math.max(40, Math.min(window.innerWidth - 40, savedHome.x));
  const y = Math.max(150, Math.min(window.innerHeight - 16, savedHome.y));
  // Always lands and stands at home (owner: floating there all the time felt wrong).
  return { pt: stage.toStage(x, y), air: false };
}
function saveHome(sx, sy) {
  savedHome = { x: Math.round(sx), y: Math.round(sy) };
  if (!SHOT_MODE) try { localStorage.setItem(HOME_KEY, JSON.stringify(savedHome)); } catch {}
}

const start = homeSpot();
const me = stage.addActor(new Stickman({ id: 'me', x: start.pt[0], y: start.pt[1], main: true }));
// Test hook (tools/test-mac-selection.js): lets the e2e test find the stickman on screen.
if (params.get('debug') === '1') window.__sticky = { me, stage, closeAsk: () => closeAsk(), state: () => ({ askOpen, askSource, askSelection, chip: askChipText.textContent || '' }) };
me.facing = me.facingVis = -1;
const runner = new Runner(stage);
runner.homeSpot = homeSpot;
me.setPose(runner.restPose());
// Screen size changed: stay at the same spot on screen.
window.addEventListener('resize', () => {
  if (runner.playing || dragging) return;
  [me.x, me.y] = homeSpot().pt;
});
runner.onMissing = (type, name) => overlay.reportMissing?.(type, name);

function playDemo(name) {
  if (TEXT_DEMOS[name]) return window.playText(TEXT_DEMOS[name]);
  return runner.play(DEMOS[name] || DEMOS.dns);
}

// --- AI brain events ---------------------------------------------------------------
// The main process streams script lines; we start acting before the script is done.
let queue = null;
let activeId = null;
overlay.onBrain((ev) => {
  if (ev.type === 'start') {
    closeAsk();
    activeId = ev.id;
    queue?.end();
    queue = new StepQueue();
    runner.playStream(queue);
    return;
  }
  if (ev.id !== activeId || !queue) return;
  if (ev.type === 'line') {
    const item = parseLine(ev.line);
    if (item) queue.push(item);
    else console.warn('skipped line:', ev.line);
  } else if (ev.type === 'end') {
    queue.end();
  } else if (ev.type === 'error') {
    queue.end(ev.message || 'Something went wrong.');
  } else if (ev.type === 'empty') {
    queue.end();
    runner.stop().then(() => runner.remark(
      overlay.platform === 'win32'
        ? 'Copy some text (or drop a PDF/link on me), then tap me!'
        : 'Select or copy some text (or drop a PDF/link on me), then tap me!',
    ));
  }
});

function explainSelection() {
  overlay.explain({ source: 'selection' });
}

async function stopEverything() {
  overlay.cancel();
  queue?.end();
  await runner.stop();
}

// --- mouse --------------------------------------------------------------------
let press = null;
let dragging = false;
let lastWave = 0;

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (!stage.hitActor(me, e.clientX, e.clientY)) return;
  const [sx, sy] = stage.toStage(e.clientX, e.clientY);
  // Keep the grab point under the cursor (no jump), and track speed for the fly pose.
  press = { x: e.clientX, y: e.clientY, dx: me.x - sx, dy: me.y - sy, t: performance.now(), lastFast: 0 };
  try { canvas.setPointerCapture(e.pointerId); } catch {} // synthetic test events have no real pointer
});

canvas.addEventListener('pointermove', (e) => {
  if (overlay.platform !== 'linux') overlay.setInteractive(isInteractive(e.clientX, e.clientY));
  if (!press) {
    // Say hi when the cursor comes close (not more than every few seconds).
    if (!runner.playing && stage.hitActor(me, e.clientX, e.clientY) && performance.now() - lastWave > 6000) {
      lastWave = performance.now();
      me.setPose('wave');
      setTimeout(() => { if (me.pose === 'wave') me.setPose(runner.restPose()); }, 1100);
    }
    return;
  }
  if (!dragging && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6 && !runner.playing) {
    dragging = true;
    me.setPose('float');
  }
  if (dragging) {
    // It flies with the cursor: superman pose when moved fast, floating when slow.
    const [sx, sy] = stage.toStage(e.clientX, e.clientY);
    const now = performance.now();
    const dt = Math.max(1, now - press.t) / 1000;
    const nx = sx + press.dx, ny = sy + press.dy;
    const speed = Math.hypot(nx - me.x, ny - me.y) / dt;
    if (Math.abs(nx - me.x) > 1.5) me.face(nx > me.x ? me.x + 10 : me.x - 10);
    if (speed > 260) press.lastFast = now;
    me.setPose(now - press.lastFast < 220 ? 'fly' : 'float');
    me.x = nx;
    me.y = ny;
    press.t = now;
  }
});

canvas.addEventListener('pointerup', async () => {
  if (!press) return;
  const wasDrag = dragging;
  press = null;
  dragging = false;
  if (wasDrag) {
    // Dropped: this spot is its new home (near the bottom edge it snaps onto the edge).
    // A cute landing: a short drop, knees bend, a little bounce, then it stands.
    const footY = me.y * stage.s + stage.oy;
    const footX = me.x * stage.s + stage.ox;
    saveHome(footX, footY > window.innerHeight - 60 ? window.innerHeight - 16 : footY);
    const [hx, hy] = homeSpot().pt;
    const [x0, y0] = [me.x, me.y];
    me.setPose('float');
    const c = stage.clock;
    // A little float up and settle down onto the spot.
    await c.tween(300, (k) => { me.x = x0 + (hx - x0) * k; me.y = y0 + (hy - y0) * k - 16 * Math.sin(k * Math.PI); });
    me.setPose('crouch');
    await c.wait(130);
    me.setPose('stand');
    await c.tween(260, (k) => { me.yOff = -9 * Math.sin(k * Math.PI); });
    me.yOff = 0;
    return;
  }
  if (runner.playing) await stopEverything();
  else if (askOpen) closeAsk();
  else openAsk();
});

// --- Ask box: type a question (optionally about the selected text) ------------------
const askEl = document.getElementById('ask');
const askInput = document.getElementById('ask-input');
const askChip = document.getElementById('ask-chip');
const askChipText = document.getElementById('ask-chip-text');
const askHint = document.getElementById('ask-hint');
let askOpen = false;
let askSelection = '';
let askSource = 'selected'; // where askSelection came from: 'selected' | 'copied'
let askReading = false; // main process is reading the selection (it may activate another app)
let askToken = 0; // guards the async fill against a closed/reopened box
const askAllow = document.getElementById('ask-allow');

function placeAsk() {
  const [hx, hy] = me.headPoint();
  const sx = hx * stage.s + stage.ox, sy = hy * stage.s + stage.oy;
  const w = askEl.offsetWidth || 360, h = askEl.offsetHeight || 120;
  const left = Math.max(12, Math.min(window.innerWidth - w - 12, sx - w + 70));
  const top = Math.max(12, sy - h - 34);
  askEl.style.left = `${left}px`;
  askEl.style.top = `${top}px`;
  askEl.style.setProperty('--tail', `${Math.max(16, Math.min(w - 34, sx - left - 9))}px`);
}

function updateAskHint() {
  const q = askInput.value.trim();
  askHint.textContent = !q && askSelection ? `Enter to explain the ${askSource} text · Esc to close` : 'Enter to ask · Esc to close';
}

function showAskChip() {
  askChipText.textContent = askSelection ? `with ${askSource} text: "${askSelection.replace(/\s+/g, ' ').slice(0, 60)}"` : '';
  askChip.classList.toggle('show', !!askSelection);
  document.getElementById('ask-chip-x').title = `Don't use the ${askSource} text`;
  updateAskHint();
  placeAsk();
}

async function openAsk() {
  if (runner.playing) await stopEverything();
  const token = ++askToken;
  askSelection = '';
  askSource = 'selected';
  askAllow.classList.remove('show');
  askAllow.textContent = 'Allow reading selected text';
  showAskChip();
  // Open at once; the chip fills in when the main process has read the text
  // (on macOS that can take a moment). Keyboard focus follows the read so the
  // text is read from the app the user was in, not from our own box.
  askOpen = true;
  askEl.classList.add('open');
  placeAsk();
  updateAskHint();
  me.setPose('think');
  // (Test mode never attaches the real selection, except SHOT_ASK=__open__ which only opens the box.)
  if (!(SHOT_MODE && params.get('ask') !== '__open__')) {
    askReading = true;
    try {
      const r = (await overlay.peekSelection?.()) || {};
      if (token === askToken && askOpen) {
        askSelection = String(r.text || '');
        askSource = r.source === 'copied' ? 'copied' : 'selected';
        askAllow.classList.toggle('show', !!r.needsAccess);
        showAskChip();
      }
    } catch (err) {
      console.warn('could not read selection:', err?.message || err);
    } finally {
      if (token === askToken) askReading = false;
    }
  }
  if (token !== askToken || !askOpen) return;
  overlay.focusWindow?.();
  setTimeout(() => askInput.focus(), 40);
}

askAllow.addEventListener('click', (e) => {
  e.preventDefault();
  overlay.requestAccessibility?.();
  askAllow.textContent = 'Switch it on in System Settings, then restart me';
});

function closeAsk() {
  if (!askOpen) return;
  askOpen = false;
  askReading = false;
  askToken++;
  askEl.classList.remove('open');
  askInput.blur();
  if (me.pose === 'think') me.setPose(runner.restPose());
  overlay.blurWindow?.();
}

function submitAsk() {
  const question = askInput.value.trim();
  if (!question && !askSelection) {
    askEl.classList.remove('shake');
    void askEl.offsetWidth;
    askEl.classList.add('shake');
    return;
  }
  overlay.explain({ question, text: askSelection || undefined });
  overlay.selectionUsed?.();
  askInput.value = '';
  closeAsk();
}

askInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitAsk(); }
  else if (e.key === 'Escape') { e.preventDefault(); closeAsk(); }
});
askInput.addEventListener('input', () => {
  askInput.style.height = 'auto';
  askInput.style.height = `${Math.min(120, askInput.scrollHeight)}px`;
  updateAskHint();
  placeAsk();
});
document.getElementById('ask-chip-x').addEventListener('click', () => {
  askSelection = '';
  overlay.selectionUsed?.(); // don't offer this one again
  askChip.classList.remove('show');
  updateAskHint();
  askInput.focus();
});
// Not while the selection is being read: on macOS the Cmd+C fallback briefly activates the
// other app (so we blur), and closing here would throw the text away.
window.addEventListener('blur', () => { if (askOpen && !askReading && !askInput.value.trim()) closeAsk(); });
// The box is HTML on top of the canvas, so it must be part of the click region too.
stage.extraScreenRects = () => {
  if (!askOpen) return [];
  const r = askEl.getBoundingClientRect();
  return [{ x: r.left - 8, y: r.top - 8, width: r.width + 16, height: r.height + 24 }];
};

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  overlay.showMenu();
});

// Drop a PDF, code file, link or text onto the stickman.
canvas.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  if (!runner.playing && me.pose !== 'catch') me.setPose('catch');
});
canvas.addEventListener('dragleave', () => { if (me.pose === 'catch') me.setPose(runner.restPose()); });
canvas.addEventListener('drop', (e) => {
  e.preventDefault();
  me.setPose(runner.restPose());
  const file = e.dataTransfer.files?.[0];
  if (file) {
    const p = overlay.pathForFile(file);
    if (p) return overlay.explain({ file: p });
  }
  const url = (e.dataTransfer.getData('text/uri-list') || '').split('\n').find((l) => l && !l.startsWith('#'));
  if (url) return overlay.explain({ url: url.trim() });
  const text = e.dataTransfer.getData('text/plain');
  if (text) overlay.explain({ text });
});

function isInteractive(x, y) {
  if (askOpen) {
    const r = askEl.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
  }
  return stage.hitActor(me, x, y) || stage.backdrop.alpha > 0.01;
}

// --- menu commands -----------------------------------------------------------
overlay.onCommand(async (cmd) => {
  if (cmd === 'ask') { if (askOpen) closeAsk(); else openAsk(); }
  else if (cmd.startsWith('demo:')) { overlay.cancel(); closeAsk(); playDemo(cmd.slice(5)); }
  else if (cmd === 'stop') stopEverything();
  else if (cmd.startsWith('speed:')) stage.clock.speed = Number(cmd.slice(6)) || 1;
});

// Dev: `npm run shot` plays both demos automatically while frames are captured
// (unless SHOT_EXPLAIN is set, in which case the main process starts an explanation).
// Dev: SHOT_ASK="question" npm run shot → opens the box, types the question, submits.
if (SHOT_MODE && params.get('ask')) {
  setTimeout(async () => {
    await openAsk();
    if (params.get('ask') === '__open__') return; // just show the box
    const q = params.get('ask');
    for (let i = 1; i <= q.length; i++) {
      askInput.value = q.slice(0, i);
      askInput.dispatchEvent(new Event('input'));
      await new Promise((r) => setTimeout(r, 35));
    }
    await new Promise((r) => setTimeout(r, 500));
    submitAsk();
  }, 700);
}

if (SHOT_MODE && params.get('script')) setTimeout(() => window.playText(params.get('script')), 600);

// Dev: SHOT_DRAG=1 npm run shot → drags the stickman up into the air (fast, then
// slow), drops it, plays the DNS demo, and it should fly back to that spot.
if (SHOT_MODE && params.get('drag')) {
  setTimeout(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const [hx, hy] = me.headPoint();
    let x = hx * stage.s + stage.ox, y = hy * stage.s + stage.oy + 30;
    const ev = (type) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true }));
    ev('pointerdown');
    for (let i = 0; i < 40; i++) { x -= 22; y -= 12; ev('pointermove'); await sleep(16); } // fast: superman
    for (let i = 0; i < 40; i++) { x -= 2; y -= 1; ev('pointermove'); await sleep(40); } // slow: floating
    ev('pointerup');
    await sleep(2500);
    playDemo('dns');
  }, 800);
}

if (SHOT_MODE && !params.has('explain') && !params.has('ask') && !params.has('script') && !params.has('drag')) {
  setTimeout(async () => {
    if (runner.playing) return;
    if (params.get('demo')) return playDemo(params.get('demo'));
    await playDemo('dns');
    if (!runner.playing) await playDemo('recursion');
  }, 600);
}

// Handy from DevTools: play([...steps]) or playText(`say who=me text="hi"`)
window.play = (script) => runner.play(script);
window.playText = (text) => {
  const q = new StepQueue();
  for (const l of text.split('\n')) { const it = parseLine(l); if (it) q.push(it); }
  q.end();
  return runner.playStream(q);
};
