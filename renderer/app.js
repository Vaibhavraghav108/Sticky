// Wires the stage, the main stickman, mouse interaction, the AI brain, and menu commands.
//
//   left-click the stickman   → explain the selected text (Linux) / copied text (Mac, Windows)
//                               click again while it plays → stop
//   drop a file / link / text on the stickman → explain that
//   drag the stickman          → pick it up by the head and move it
//   right-click                → menu (explain a file, quality, demos, stop, speed, quit)
//   Ctrl+Alt+E                 → explain the selection without clicking
//   Ctrl+Alt+Q                 → quit

import { Stage } from './engine/stage.js';
import { Stickman } from './engine/stickman.js';
import { Runner } from './engine/runner.js';
import { parseLine, StepQueue } from './engine/lineformat.js';
import { DEMOS, TEXT_DEMOS } from './demos.js';
import { setPictures } from './engine/iconlib.js';
import { createLessonControls } from './lesson-controls.js';
import { createSettings } from './settings.js';
import { createLessons } from './lessons.js';
import { Idle } from './idle.js';
import { loadMoves, findMove, playMove } from './engine/moves.js';
import { throwMe, releaseVelocity, isFlying, THROW_SPEED } from './throw.js';
import { createFriends } from './friends.js';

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
const [hx, hy] = stage.homePoint();
const me = stage.addActor(new Stickman({ id: 'me', x: hx, y: hy, main: true }));
// Test hook (tools/test-mac-selection.js): lets the e2e test find the stickman on screen.
if (params.get('debug') === '1') window.__sticky = { me, stage, closeAsk: () => closeAsk(), state: () => ({ askOpen, askPending, askSource, askSelection, askTimes, chip: askChipText.textContent || '' }) };
me.facing = me.facingVis = -1;
const runner = new Runner(stage);
// Screen size changed: back to the corner.
window.addEventListener('resize', () => {
  if (runner.playing || dragging) return;
  stage.restSpot = null;
  [me.x, me.y] = stage.homePoint();
});
runner.onMissing = (type, name) => overlay.reportMissing?.(type, name);
runner.setRecipes(params.get('recipes') || '');
// Colour pictures are a beta setting (off = line icons, the default).
setPictures(params.get('pictures') === '1');
const settingsPanel = createSettings({ overlay, stage, me, isBusy: () => runner.playing || askOpen });
// Idle life (renderer/idle.js): small cute acts when nobody needs it, sleeps after a while.
// Dev: SHOT_IDLE=1 plays every act once; SHOT_HOUR=8 pretends it's 8 in the morning.
const idle = new Idle({
  stage, me, runner,
  mode: params.get('idle') || (SHOT_MODE ? 'still' : 'lively'), // captures: no surprise acts
  hour: params.get('hour') != null ? Number(params.get('hour')) : null,
  canAct: () => !runner.playing && !askOpen && !askPending && !dragging && !press && !isFlying(me) && !settingsPanel.isOpen()
    && !lessonsPanel.isOpen() && !memChips.size
    // Ours talks in games with the friend ("Kick off!"): its bubble must not cancel the game (it
    // did in Lively mode: the idle timer saw "not free" and stopped it right after the talking).
    && (!me.bubble || idle.acting === 'friend') && (!me.moving || !!idle.acting),
});
window.idle = idle; // DevTools

// Size (Settings → Size): ours and the friend, outside lessons. Grows/shrinks smoothly.
let userSize = Number(params.get('size')) || 1;
function resize(z) {
  const all = () => [me, ...friends.list()];
  const from = me.size;
  if (Math.abs(from - z) < 0.001) return;
  stage.clock.tween(350, (k) => { for (const a of all()) a.size = from + (z - from) * k; }).then(() => { for (const a of all()) a.size = z; });
}
function setSize(z) { if (z > 0) { userSize = z; if (!runner.playing) resize(z); } }

// Fun extras (settings panel → "Just for fun"): our colour, a friend, mouse play. All local, 0 tokens.
let fun = {};
try { fun = JSON.parse(params.get('fun') || '{}'); } catch {}
// When the user last used the stickman (tap, drag, ask box, lesson): a friend only visits ours
// when it has been alone a while, and runs off when the user is back (renderer/friends.js).
let lastUser = performance.now();
function userBack() { lastUser = performance.now(); friends.userBack(); }
const friends = createFriends({ stage, runner, me, borrowMe: (fn) => idle.borrow(fn),
  aloneFor: () => (runner.playing || idle.asleep || askOpen || askPending ? 0 : (performance.now() - lastUser) / 1000),
  // Ours lost a game (sword fight, boxing…): it's knocked over, flies a little and gets up.
  knockMe: (vx, vy) => { idle.interrupt(); return throwMe({ stage, me, vx, vy, gentle: true }).then(() => idle.poke()); } });
window.friends = friends; // DevTools: friends.play('football')
function applyFun(s) {
  fun = { ...fun, ...s };
  if (fun.color) { me.color = fun.color; friends.setMainColor(fun.color); }
  friends.setCount(fun.friends || 0);
  idle.climb = fun.climb !== false && (overlay.platform === 'darwin' || !!params.get('windows'));
}
me.size = userSize; // before applyFun: a friend takes ours's size when it appears
applyFun({});
overlay.onSettings?.((s) => applyFun(s));
// macOS: where the other windows are (front to back), for climbing onto them.
overlay.onWindows?.((list) => { idle.windows = Array.isArray(list) ? list : []; });
// 30 fps outside lessons and drags (friends and idle moves look fine; half the CPU).
stage.capFps = () => (runner.playing || dragging || press || isFlying() || askOpen ? 0 : 30);

const lessonControls = createLessonControls({ runner, stage, overlay, stop: stopEverything });
// "My lessons": watch a past lesson again, free (renderer/lessons.js).
const lessonsPanel = createLessons({ overlay, stage, me, isBusy: () => runner.playing || askOpen, play: (text) => { overlay.cancel(); closeAsk(); activeId = null; return window.playText(text); } });

// Eyes follow the mouse anywhere on screen (the main process sends the cursor).
// Not while dragging (it's hanging from the cursor) or mid-lesson thinking.
function lookAtScreen(x, y) {
  if (dragging) return;
  const pt = stage.toStage(x, y);
  // The mouse comes close (about 150 px on screen): a sleeping stickman wakes up.
  const [hx0, hy0] = me.headPoint();
  if (Math.hypot(x - (hx0 * stage.s + stage.ox), y - (hy0 * stage.s + stage.oy)) < 150) idle.near();
  if (idle.asleep) return; // asleep: eyes closed, it doesn't turn to look
  me.watchPoint(pt, 4);
  // Idle and the mouse goes behind it: it turns around to look.
  if (!runner.playing && !askOpen && !me.moving && Math.abs(pt[0] - me.x) > 70) me.face(pt[0]);
}
window.lookAtScreen = lookAtScreen; // DevTools / tests
overlay.onCursor?.((p) => lookAtScreen(p.x, p.y));

function playDemo(name) {
  if (TEXT_DEMOS[name]) return window.playText(TEXT_DEMOS[name]);
  if (DEMOS[name]) return lessonControls.play(DEMOS[name]);
  return window.playText(TEXT_DEMOS.dns);
}

// --- AI brain events ---------------------------------------------------------------
// The main process streams script lines; we start acting before the script is done.
let queue = null;
let activeId = null;
overlay.onBrain((ev) => {
  if (ev.type === 'memory') { showMemoryChip(ev.change); return; }
  if (ev.type === 'memoryUndone') { markChipUndone(ev.id); return; }
  if (ev.type === 'start') {
    closeAsk();
    activeId = ev.id;
    queue?.end();
    queue = new StepQueue();
    lessonControls.playStream(queue, { feedback: true });
    return;
  }
  if (ev.id !== activeId || !queue) return;
  if (ev.type === 'recipes') { runner.addRecipes(ev.text); return; } // learned / just-defined moves
  if (ev.type === 'line') {
    const item = parseLine(ev.line);
    if (item) queue.push(item);
    else console.warn('skipped line:', ev.line);
  } else if (ev.type === 'end') {
    if (playingLesson?.id === ev.id) playingLesson.ended = true;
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

// Esc stops the lesson (main.js holds Esc as a global key only while one plays).
// Growth (brain/growth.js): tell the main process how each Claude lesson ended (watched to
// the end, or stopped and how far), so it can learn from it. Demos are not reported.
let playingLesson = null; // { id, ended } of the Claude lesson on stage
runner.onPlaying = (on) => {
  overlay.lessonPlaying(on);
  resize(on ? 1 : userSize); // lessons: normal size on the board (its layout is made for it)
  if (on) lastUser = performance.now();
  if (on) friends.hide(); else setTimeout(() => { if (!runner.playing) friends.show(); }, 1500);
  if (on) { idle.interrupt(); playingLesson = activeId != null ? { id: activeId, ended: false } : null; }
  else if (playingLesson && runner.lastOutcome) {
    overlay.lessonOutcome?.({ id: playingLesson.id, ended: playingLesson.ended, ...runner.lastOutcome });
    playingLesson = null;
  }
  idle.poke();
};
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && runner.playing && !askOpen) { e.preventDefault(); stopEverything(); }
});

async function stopEverything() {
  lessonControls.cancel();
  overlay.cancel();
  queue?.end();
  activeId = null;
  await runner.stop();
}

// --- mouse --------------------------------------------------------------------
let press = null;
let dragging = false;
let dragTrail = []; // last positions while dragging: a fast release throws it (renderer/throw.js)
let lastWave = 0;
let lastInteractive = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || isFlying()) return;
  const pal = friends.list().find((a) => stage.hitActor(a, e.clientX, e.clientY));
  if (pal && !stage.hitActor(me, e.clientX, e.clientY)) { friends.tap(pal); return; }
  if (!stage.hitActor(me, e.clientX, e.clientY)) return;
  press = { x: e.clientX, y: e.clientY };
  userBack();
  idle.interrupt();
  idle.poke();
  try { canvas.setPointerCapture(e.pointerId); } catch {} // synthetic test events have no real pointer
});

// Cursor left the window (e.g. straight into the menu bar): no longer over the stickman.
document.addEventListener('mouseleave', () => {
  if (overlay.platform !== 'linux' && lastInteractive) { lastInteractive = false; overlay.setInteractive(false); }
});

// On the whole window, not the canvas: moves over the ask box (HTML on top of the canvas)
// never reached a canvas listener, so coming back from another app onto the box left the
// window click-through and the click went to the app behind (test scenario D).
window.addEventListener('pointermove', (e) => {
  if (overlay.platform === 'linux') return;
  // Only on change: each message toggles mouse events in the main process, and on macOS
  // entering also starts the selection read-ahead (an osascript spawn).
  const on = isInteractive(e.clientX, e.clientY);
  if (on !== lastInteractive) { lastInteractive = on; overlay.setInteractive(on); }
});

canvas.addEventListener('pointermove', (e) => {
  if (!press) {
    // Say hi when the cursor comes close (not more than every few seconds).
    if (stage.hitActor(me, e.clientX, e.clientY)) idle.near();
    if (!runner.playing && !idle.acting && stage.hitActor(me, e.clientX, e.clientY) && performance.now() - lastWave > 6000) {
      lastWave = performance.now();
      me.setPose('wave');
      setTimeout(() => { if (me.pose === 'wave') me.setPose('stand'); }, 1100);
    }
    return;
  }
  if (!dragging && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6 && !runner.playing) {
    dragging = true;
    dragTrail = [];
    me.stopMove();
    me.setPose('dangle'); // held by the head
  }
  if (dragging) {
    // Hold it by the head: the head follows the cursor. Kept fully on screen: dropped
    // past the edge it was gone and looked frozen (found by tools/test-ui-scenarios.js).
    const cx = Math.max(30, Math.min(window.innerWidth - 30, e.clientX));
    const cy = Math.max(30, Math.min(window.innerHeight - 105 * me.size * stage.s - 6, e.clientY));
    const [sx, sy] = stage.toStage(cx, cy);
    me.x = sx; me.y = sy + 105 * me.size;
    dragTrail.push({ t: performance.now(), x: sx, y: sy });
    if (dragTrail.length > 8) dragTrail.shift();
  }
});

// A press that ends without a pointerup (cancelled, capture lost, window lost the mouse)
// must not leave the stickman stuck following the cursor in the dangle pose.
function endPress() {
  if (!press) return false;
  const wasDrag = dragging;
  press = null;
  dragging = false;
  if (wasDrag) {
    const [vx, vy] = releaseVelocity(dragTrail);
    dragTrail = [];
    if (Math.hypot(vx, vy) > THROW_SPEED) {
      // It stays where it lands (lessons and idle acts come back to that spot).
      throwMe({ stage, me, vx, vy }).then(() => { stage.restSpot = [me.x, me.y]; idle.poke(); });
      return wasDrag;
    }
    // A slow drop: it stands where it was let go, and that's its spot from now on.
    stage.restSpot = [me.x, me.y];
    me.setPose('crouch');
    setTimeout(() => { if (me.pose === 'crouch') me.setPose('stand'); }, 180);
  }
  return wasDrag;
}
canvas.addEventListener('pointercancel', endPress);
canvas.addEventListener('lostpointercapture', () => { if (press) endPress(); });
// Moving with no button held while a press is still recorded = the release was lost.
canvas.addEventListener('pointermove', (e) => { if (press && !(e.buttons & 1)) endPress(); }, true);

canvas.addEventListener('pointerup', async () => {
  if (!press) return;
  if (endPress()) return;
  if (runner.playing) await stopEverything();
  else if (settingsPanel.isOpen()) settingsPanel.close();
  else if (askOpen || askPending) closeAsk();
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
let askFile = null;
let attaching = false;
const askPreview = document.getElementById('ask-preview');
const askSubmit = document.getElementById('ask-submit');
let askSource = 'selected'; // where askSelection came from: 'selected' | 'copied'
let askReading = false; // main process is reading the selection (it may activate another app)
let askToken = 0; // guards the async fill against a closed/reopened box
let askPending = false; // tapped: reading the selection before the box appears
let askTimes = { readMs: 0, late: false }; // last open: how long the read took (test hook)
// The box waits this long for the selected text, so it appears complete instead of
// opening empty and then growing a chip. A slower read opens it with "reading…".
const ASK_WAIT_MS = 900;
const askAllow = document.getElementById('ask-allow');

const ASK_IDLE_MS = 9000; // an empty box with no typing goes back into the stickman
let askIdleTimer = 0;
let askClosing = null; // { rect } while the vanish animation plays
let askFollow = 0;

// The box sits above the stickman's head (or below its feet if there's no room above).
function placeAsk() {
  const [hx, hy] = me.headPoint();
  const sx = hx * stage.s + stage.ox, sy = hy * stage.s + stage.oy;
  const feetY = me.y * stage.s + stage.oy;
  const w = askEl.offsetWidth || 360, h = askEl.offsetHeight || 120;
  const left = Math.max(12, Math.min(window.innerWidth - w - 12, sx - w + 70));
  const below = sy - h - 34 < 12;
  const top = Math.max(12, Math.min(window.innerHeight - h - 12, below ? feetY + 24 : sy - h - 34));
  askEl.classList.toggle('below', below);
  askEl.style.left = `${left}px`;
  askEl.style.top = `${top}px`;
  askEl.style.setProperty('--tail', `${Math.max(16, Math.min(w - 34, sx - left - 9))}px`);
}

window.addEventListener('resize', () => { if (askOpen) placeAsk(); });

// Keep the box glued to the stickman while it's dragged or lands (every frame while open).
function followAsk() {
  cancelAnimationFrame(askFollow);
  const tick = () => {
    if (!askOpen) return;
    placeAsk();
    askFollow = requestAnimationFrame(tick);
  };
  askFollow = requestAnimationFrame(tick);
}

function resetAskIdle() {
  clearTimeout(askIdleTimer);
  askIdleTimer = setTimeout(() => {
    // Only when nothing is typed: never throw away a half-written question.
    if (askOpen && !attaching && !askFile && !askInput.value.trim()) closeAsk();
  }, ASK_IDLE_MS);
}

function updateAskHint() {
  const q = askInput.value.trim();
  askSubmit.disabled = !q && !askSelection && !askFile;
  askSubmit.textContent = !q && (askSelection || askFile) ? 'Explain →' : 'Ask →';
  askHint.textContent = !q && askFile ? 'Enter to explain the file · Esc to close' : !q && askSelection ? `Enter to explain the ${askSource} text · Esc to close` : 'Enter to ask · Esc to close';
}

function showAskChip() {
  const reading = askEl.classList.contains('reading');
  askChipText.textContent = reading ? 'reading the text you selected…'
    : askFile ? askFile.name : askSelection ? `with ${askSource} text: "${askSelection.replace(/\s+/g, ' ').slice(0, 60)}"` : '';
  askChip.classList.toggle('show', reading || !!askSelection || !!askFile);
  askPreview.textContent = askFile ? askFile.name : askSelection;
  if (!askSelection || askFile) { askPreview.hidden = true; askChipText.setAttribute('aria-expanded', 'false'); }
  document.getElementById('ask-chip-x').title = askFile ? 'Remove attached file' : `Don't use the ${askSource} text`;
  document.getElementById('ask-chip-x').setAttribute('aria-label', document.getElementById('ask-chip-x').title);
  updateAskHint();
  placeAsk();
}

async function openAsk() {
  userBack();
  if (runner.playing) await stopEverything();
  if (askOpen || askPending) return;
  lessonControls.hide();
  if (settingsPanel.isOpen()) settingsPanel.close();
  // Start Claude now: its ~1 s start-up overlaps the typing (costs nothing if unused).
  if (!SHOT_MODE || params.get('ask')) overlay.prewarm?.();
  const token = ++askToken;
  const t0 = performance.now();
  askSelection = '';
  askSource = 'selected';
  askPreview.hidden = true;
  askChipText.setAttribute('aria-expanded', 'false');
  askAllow.classList.remove('show');
  askAllow.textContent = 'Allow reading selected text';
  // Instant feedback on the tap, while the text is read (on macOS that can take a moment).
  me.setPose('think');
  me.squish(0.5);
  // (Test mode never attaches the real selection, except SHOT_ASK=__open__ which only opens the box.)
  let read = null;
  if (!(SHOT_MODE && params.get('ask') !== '__open__')) {
    askReading = true;
    askPending = true;
    read = Promise.resolve(overlay.peekSelection?.()).catch((err) => {
      console.warn('could not read selection:', err?.message || err);
      return null;
    });
  }
  const LATE = Symbol('late');
  const first = read ? await Promise.race([read, sleep(ASK_WAIT_MS).then(() => LATE)]) : null;
  if (token !== askToken) return; // tapped again / closed while reading
  askPending = false;
  const late = first === LATE;
  askTimes = { readMs: late ? -1 : Math.round(performance.now() - t0), late };
  const apply = (r) => {
    askSelection = String(r?.text || '');
    askSource = r?.source === 'copied' ? 'copied' : 'selected';
    askAllow.classList.toggle('show', !!r?.needsAccess);
  };
  if (!late) apply(first);
  askEl.classList.toggle('reading', late);
  showAskChip();
  askTimes.chipAtOpen = askChipText.textContent || '';
  askOpen = true;
  askClosing = null;
  askEl.classList.remove('closing');
  askEl.classList.add('open');
  placeAsk();
  followAsk();
  resetAskIdle();
  if (late) {
    // Keyboard focus follows the read so the text is read from the app the user was in.
    const r = await read;
    if (token !== askToken || !askOpen) return;
    askTimes.readMs = Math.round(performance.now() - t0);
    askEl.classList.remove('reading');
    apply(r);
    showAskChip();
  }
  askReading = false;
  if (token !== askToken || !askOpen) return;
  overlay.focusWindow?.();
  setTimeout(() => askInput.focus(), 40);
}

document.getElementById('ask-submit').addEventListener('click', submitAsk);
askChipText.addEventListener('click', () => {
  if (!askSelection || askFile) return;
  askPreview.hidden = !askPreview.hidden;
  askChipText.setAttribute('aria-expanded', String(!askPreview.hidden));
  resetAskIdle();
});
document.getElementById('ask-attach').addEventListener('click', async () => {
  if (attaching) return;
  attaching = true;
  clearTimeout(askIdleTimer);
  const token = askToken;
  try {
    const file = await overlay.attachFile?.();
    if (file && token === askToken && askOpen) {
      askFile = file;
      askSelection = '';
      showAskChip();
    }
  } finally {
    attaching = false;
    if (askOpen) { resetAskIdle(); overlay.focusWindow?.(); askInput.focus(); }
  }
});
document.addEventListener('keydown', (e) => {
  if (askOpen && e.key === 'Escape' && !attaching) { e.preventDefault(); closeAsk(); }
});

askAllow.addEventListener('click', (e) => {
  e.preventDefault();
  overlay.requestAccessibility?.();
  askAllow.textContent = 'Switch it on in System Settings, then restart me';
});

// Closing: the box shrinks and flies into the stickman's head, which gives a little nod.
function closeAsk() {
  if (!askOpen) {
    if (askPending) { // tapped again before the box appeared: cancel quietly
      askPending = false;
      askReading = false;
      askToken++;
      if (me.pose === 'think') me.setPose('stand');
    }
    return;
  }
  askOpen = false;
  askReading = false;
  askToken++;
  clearTimeout(askIdleTimer);
  cancelAnimationFrame(askFollow);
  askInput.blur();
  const r = askEl.getBoundingClientRect();
  const [hx, hy] = me.headPoint();
  const sx = hx * stage.s + stage.ox, sy = hy * stage.s + stage.oy;
  askEl.style.setProperty('--dx', `${sx - (r.left + r.width / 2)}px`);
  askEl.style.setProperty('--dy', `${sy - (r.top + r.height / 2)}px`);
  // Keep the whole path inside the click/draw region until it's gone (Linux clips
  // drawing to that region).
  askClosing = { rect: { x: Math.min(r.left, sx) - 8, y: Math.min(r.top, sy) - 8,
    width: Math.max(r.right, sx) - Math.min(r.left, sx) + 16,
    height: Math.max(r.bottom, sy) - Math.min(r.top, sy) + 24 } };
  const mine = askClosing;
  askEl.classList.add('closing');
  me.setPose('catch');
  setTimeout(() => {
    if (askClosing !== mine) return; // reopened meanwhile
    askClosing = null;
    askEl.classList.remove('open', 'closing');
    if (!runner.playing && me.pose === 'catch') {
      me.setPose('stand');
      stage.clock.tween(220, (k) => { me.yOff = -5 * Math.sin(k * Math.PI); }).then(() => { me.yOff = 0; });
    }
  }, 380);
  overlay.blurWindow?.();
}

function submitAsk() {
  const question = askInput.value.trim();
  if (!question && !askSelection && !askFile) {
    askEl.classList.remove('shake');
    void askEl.offsetWidth;
    askEl.classList.add('shake');
    return;
  }
  overlay.explain({ question, ...(askFile ? { file: askFile.path } : { text: askSelection || undefined }) });
  askFile = null;
  overlay.selectionUsed?.();
  askInput.value = '';
  closeAsk();
}

askInput.addEventListener('keydown', (e) => {
  resetAskIdle();
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitAsk(); }
  else if (e.key === 'Escape') { e.preventDefault(); closeAsk(); }
});
askInput.addEventListener('input', () => {
  resetAskIdle();
  askInput.style.height = 'auto';
  askInput.style.height = `${Math.min(120, askInput.scrollHeight)}px`;
  updateAskHint();
  placeAsk();
});
document.getElementById('ask-chip-x').addEventListener('click', () => {
  askSelection = '';
  askFile = null;
  askPreview.hidden = true;
  askChipText.setAttribute('aria-expanded', 'false');
  overlay.selectionUsed?.(); // don't offer this one again
  askChip.classList.remove('show');
  updateAskHint();
  askInput.focus();
});
// Not while the selection is being read: on macOS the Cmd+C fallback briefly activates the
// other app (so we blur), and closing here would throw the text away.
window.addEventListener('blur', () => { if (askOpen && !askReading && !attaching && !askFile && !askInput.value.trim()) closeAsk(); });
// Clicking back into the box after using another app: the click reaches our window, but
// on macOS (no Dock icon, accessory app) that doesn't make it key again, so the textarea
// looks focused and typing goes nowhere (found by tools/test-ui-scenarios.js, scenario D).
// Ask the main process to take focus, then put the caret back.
askEl.addEventListener('pointerdown', (e) => {
  if (!askOpen) return;
  resetAskIdle();
  if (!document.hasFocus() || document.activeElement !== askInput) {
    overlay.focusWindow?.();
    if (e.target !== askInput && !e.target.closest('button, a')) e.preventDefault();
    if (!e.target.closest('button, a')) setTimeout(() => { if (askOpen && document.activeElement !== askInput) askInput.focus(); }, 30);
  }
});
window.addEventListener('focus', () => { if (askOpen && !askReading) setTimeout(() => askOpen && askInput.focus(), 0); });
// The box is HTML on top of the canvas, so it must be part of the click region too.
askEl.addEventListener('pointermove', () => { if (askOpen) resetAskIdle(); });
stage.extraScreenRects = () => {
  const out = [...lessonControls.rects(), ...settingsPanel.rects(), ...lessonsPanel.rects(), ...memChipRects()]; // settings panel + memory chips are clickable too
  if (askClosing) return [...out, askClosing.rect];
  if (!askOpen) return out;
  const r = askEl.getBoundingClientRect();
  return [...out, { x: r.left - 8, y: r.top - 8, width: r.width + 16, height: r.height + 24 }];
};

// --- Memory chips: "🧠 Memory updated: … · Undo" next to the stickman -------------------
// Several stack (newest on top, max 3). Hidden after a few seconds (paused while hovered).
// Each chip's rect goes into the hit rects (see extraScreenRects), or clicks would fall through.
const MEM_MAX = 3;
const MEM_SHOW_MS = 6000;
const memEl = document.createElement('div');
memEl.id = 'mem';
document.body.append(memEl);
const memChips = new Map(); // change id -> { el, label, undo, timer }
let memFollow = 0;

function memChipRects() {
  const rects = [];
  for (const c of memChips.values()) {
    const r = c.el.getBoundingClientRect();
    rects.push({ x: r.left - 6, y: r.top - 6, width: r.width + 12, height: r.height + 12 });
  }
  return rects;
}

// The stack sits left of the stickman's body (the ask box is above its head), bottom-aligned.
function placeMem() {
  const [hx] = me.headPoint();
  const sx = hx * stage.s + stage.ox, feetY = me.y * stage.s + stage.oy;
  memEl.style.right = `${Math.max(12, window.innerWidth - sx + 44)}px`;
  memEl.style.bottom = `${Math.max(12, window.innerHeight - feetY + 14)}px`;
}
function followMem() {
  cancelAnimationFrame(memFollow);
  const tick = () => {
    if (!memChips.size) return;
    placeMem();
    memFollow = requestAnimationFrame(tick);
  };
  memFollow = requestAnimationFrame(tick);
}

function hideMemChip(id) {
  const c = memChips.get(id);
  if (!c) return;
  memChips.delete(id);
  clearTimeout(c.timer);
  c.el.classList.add('out');
  setTimeout(() => c.el.remove(), 220);
}
function armMemChip(id, ms = MEM_SHOW_MS) {
  const c = memChips.get(id);
  if (!c) return;
  clearTimeout(c.timer);
  c.timer = setTimeout(() => hideMemChip(id), ms);
}

// A little hop (like the ask box closing); never while a lesson plays.
function hop() {
  if (runner.playing || dragging) return;
  stage.clock.tween(260, (k) => { me.yOff = -9 * Math.sin(k * Math.PI); }).then(() => { me.yOff = 0; });
}

function showMemoryChip(change) {
  const id = change && change.id;
  if (id == null || memChips.has(id)) return;
  const el = document.createElement('div');
  el.className = 'memchip';
  const label = document.createElement('span');
  label.textContent = String(change.text || '🧠 Memory updated').slice(0, 120); // textContent only
  const undo = document.createElement('a');
  undo.href = '#';
  undo.textContent = 'Undo';
  undo.addEventListener('click', (e) => {
    e.preventDefault();
    overlay.undoMemory?.(id);
    undo.style.display = 'none'; // one click; the result arrives as 'memoryUndone'
  });
  if (change.noUndo) undo.style.display = 'none'; // a note, nothing to undo
  el.append(label, undo);
  // Hover pauses the timer.
  el.addEventListener('pointerenter', () => clearTimeout(memChips.get(id)?.timer));
  el.addEventListener('pointerleave', () => armMemChip(id, 2500));
  memEl.prepend(el); // newest on top
  memChips.set(id, { el, label, undo, timer: 0 });
  while (memChips.size > MEM_MAX) hideMemChip(memChips.keys().next().value); // oldest goes
  armMemChip(id);
  placeMem();
  followMem();
  if (!runner.playing && !dragging) { me.setMood('aha', 1.6); hop(); }
}

function markChipUndone(id) {
  const c = memChips.get(id);
  if (!c) return;
  c.label.textContent = '↩ Undone';
  c.undo.style.display = 'none';
  c.el.classList.add('undone');
  armMemChip(id, 1500);
}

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
canvas.addEventListener('dragleave', () => { if (me.pose === 'catch') me.setPose('stand'); });
canvas.addEventListener('drop', (e) => {
  e.preventDefault();
  me.setPose('stand');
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
  if (press) return true; // mid-press/drag: keep getting mouse events, or the release is lost
  if (lessonControls.contains(x, y)) return true;
  if (lessonsPanel.contains(x, y)) return true;
  if (settingsPanel.contains(x, y)) return true;
  if (askOpen) {
    const r = askEl.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
  }
  for (const c of memChips.values()) {
    const r = c.el.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
  }
  return stage.hitActor(me, x, y) || stage.backdrop.alpha > 0.01;
}

// --- menu commands -----------------------------------------------------------
overlay.onCommand(async (cmd) => {
  if (cmd === 'ask') { if (askOpen) closeAsk(); else openAsk(); }
  else if (cmd.startsWith('demo:')) { overlay.cancel(); closeAsk(); activeId = null; playDemo(cmd.slice(5)); }
  else if (cmd === 'replay') lessonControls.replay();
  else if (cmd === 'lessons') lessonsPanel.toggle();
  else if (cmd.startsWith('game:')) { if (!runner.playing) { closeAsk(); idle.interrupt(); friends.play(cmd.slice(5)); } }
  else if (cmd === 'stop') stopEverything();
  else if (cmd === 'wave') { // say hello (the About me window opened); never over a lesson
    if (runner.playing || dragging || askOpen) return;
    me.setPose('wave');
    me.setMood('happy', 1.5);
    hop();
    setTimeout(() => { if (me.pose === 'wave') me.setPose('stand'); }, 1500);
  } else if (cmd === 'aha') { // a good moment: face lights up (mood only while a lesson plays)
    me.setMood('aha', 1.8);
    hop();
  } else if (cmd.startsWith('speed:')) stage.clock.speed = Number(cmd.slice(6)) || 1;
  else if (cmd === 'settings') { closeAsk(); settingsPanel.toggle(); }
  else if (cmd.startsWith('pictures:')) setPictures(cmd === 'pictures:on');
  else if (cmd.startsWith('idle:')) idle.setMode(cmd.slice(5));
  else if (cmd.startsWith('size:')) setSize(Number(cmd.slice(5)));
});

// Dev: SHOT_SETTINGS=1 npm run shot → opens the settings panel (for frame captures).
if (SHOT_MODE && params.get('settings')) setTimeout(async () => { await settingsPanel.open(); if (params.get('settings') === 'fun') document.querySelector('#settings details.fun')?.setAttribute('open', ''); }, 700); // SHOT_SETTINGS=1|fun
// SHOT_LESSONS=1 opens "My lessons"; SHOT_LESSONS=play also presses the first ▶.
if (SHOT_MODE && params.get('lessons')) setTimeout(async () => {
  await lessonsPanel.open();
  if (params.get('lessons') === 'play') { await sleep(1500); document.querySelector('#lessons .row')?.click(); }
}, 700);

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

// Dev: SHOT_EYES=1 npm run shot → moves a fake cursor in a circle around the stickman.
if (SHOT_MODE && params.get('eyes')) {
  setTimeout(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const [hx, hy] = me.headPoint();
    const cx = hx * stage.s + stage.ox, cy = hy * stage.s + stage.oy;
    for (let i = 0; i <= 80; i++) {
      const a = (i / 80) * Math.PI * 2;
      lookAtScreen(cx + Math.cos(a) * 260, cy + Math.sin(a) * 200);
      await sleep(120);
    }
  }, 800);
}

// Dev: SHOT_IDLE=1 npm run shot → plays every idle act, falls asleep, a fake cursor wakes it.
if (SHOT_MODE && params.get('idleshow')) setTimeout(() => idle.showcase(), 800);
// SHOT_WINDOWS='[{"id":1,"x":300,"y":420,"w":620,"h":380}]': pretend windows (drawn as outlines);
// it climbs one; 6 s later that window moves right, at 12 s it closes (it falls off).
if (SHOT_MODE && params.get('windows')) {
  let wins = JSON.parse(params.get('windows'));
  const outline = { done: false, update() {}, draw(ctx) {
    const d = window.devicePixelRatio || 1;
    ctx.save(); ctx.setTransform(d, 0, 0, d, 0, 0); ctx.strokeStyle = '#8250df'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    for (const w of wins) ctx.strokeRect(w.x, w.y, w.w, w.h);
    ctx.restore(); },
    bounds() { // in stage units, so Linux draws them (it clips drawing to the click region)
      const xs = wins.flatMap((w) => [w.x, w.x + w.w]), ys = wins.flatMap((w) => [w.y, w.y + w.h]);
      if (!xs.length) return { x: 0, y: 0, w: 0, h: 0 };
      const [x0, y0] = stage.toStage(Math.min(...xs) - 4, Math.min(...ys) - 4), [x1, y1] = stage.toStage(Math.max(...xs) + 4, Math.max(...ys) + 4);
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    } };
  stage.effects.push(outline);
  const send = () => { idle.windows = wins.map((w) => ({ ...w })); };
  send();
  setTimeout(() => idle.showcase(['climb']), 800);
  setTimeout(() => { wins = wins.map((w, i) => (i === 0 ? { ...w, x: w.x + 160 } : w)); send(); }, 7000);
  setTimeout(() => { wins = wins.slice(1); send(); }, 12000);
}
// SHOT_GAMES="football;badminton;swords;energy;boxing;catch": games with the friend, in turn
// (pair with SHOT_FUN='{"friends":1}').
if (SHOT_MODE && params.get('games')) setTimeout(async () => {
  console.log('[game] friend at start-up:', friends.list().length ? 'YES (wrong)' : 'none');
  for (const g of params.get('games').split(';')) {
    await sleep(2500);
    console.log('[game]', g, await friends.play(g.trim()) ? 'played' : 'NOT played');
    await sleep(1500);
  }
}, 1500);
// SHOT_MOVES="backflip;wave;happy dance": play ready-made moves by name (renderer/engine/moves.js).
if (SHOT_MODE && params.get('moves')) setTimeout(async () => {
  await loadMoves();
  for (const name of params.get('moves').split(';')) {
    const m = findMove(name.trim());
    console.log('[moves]', name, '→', m ? `${m.n} (${m.f}, ${(m.d * (m.t || 1)).toFixed(1)} s)` : 'none');
    if (m) await playMove(me, m);
    await stage.clock.wait(500);
  }
}, 800);
window.playMove = async (name) => { await loadMoves(); const m = findMove(name); if (m) await playMove(me, m); return m?.n; }; // DevTools

if (SHOT_MODE && params.get('script')) setTimeout(() => window.playText(params.get('script')), 600);

// Dev: SHOT_DRAG=1 npm run shot → drags the stickman, drops it, plays the DNS demo
// (it runs onto the board and back to the corner).
if (SHOT_MODE && params.get('drag')) {
  // SHOT_DRAG=ask: open the ask box first, drag (the box must follow), then leave it
  // empty so it vanishes into the stickman after ASK_IDLE_MS. No demo.
  const withAsk = params.get('drag') === 'ask';
  // SHOT_DRAG=throw: two throws (up-left, then hard to the right into the wall).
  // SHOT_DRAG=place: drag it slowly along the floor to the left (SHOT_DRAG=high: up and to the
  // left, high up the screen), drop it, leave the cursor resting on it (no mouse fight), then the
  // friend comes over (jumping up to it) for a sword fight; ours must stay there.
  if (params.get('drag') === 'place' || params.get('drag') === 'high') setTimeout(async () => {
    const dy = params.get('drag') === 'high' ? -9 : 0;
    const [hx, hy] = me.headPoint();
    let x = hx * stage.s + stage.ox, y = hy * stage.s + stage.oy + 6;
    const ev = (type) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, bubbles: true }));
    ev('pointerdown');
    for (let i = 0; i < 50; i++) { x -= 10; y += dy; ev('pointermove'); await sleep(40); }
    ev('pointerup');
    for (let i = 0; i < 20; i++) { window.lookAtScreen(x + Math.sin(i) * 3, y + 30); await sleep(100); } // cursor rests on it
    console.log('[place] dropped at', Math.round(me.x), Math.round(me.y), '- busy with:', idle.acting || 'nothing'); // 'friend' = a game or a mouse fight
    await sleep(1500);
    idle.interrupt();
    console.log('[place] game:', await friends.play('swords') ? 'played' : 'NOT played');
    await sleep(2500);
    console.log('[place] after the game ours is at', Math.round(me.x), Math.round(me.y), 'rest spot', stage.restPoint().map(Math.round).join(','));
  }, 800);
  else if (params.get('drag') === 'throw') setTimeout(async () => {
    const fling = async (dx, dy) => {
      const [hx, hy] = me.headPoint();
      let x = hx * stage.s + stage.ox, y = hy * stage.s + stage.oy + 6;
      const ev = (type) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, bubbles: true }));
      ev('pointerdown');
      for (let i = 0; i < 12; i++) { x += dx * 0.15; y += dy * 0.15; ev('pointermove'); await sleep(30); } // pick up
      for (let i = 0; i < 6; i++) { x += dx; y += dy; ev('pointermove'); await sleep(16); } // flick
      ev('pointerup');
      while (isFlying()) await sleep(100);
      await sleep(1800);
    };
    await fling(-38, -30);
    await fling(70, -14);
  }, 800);
  else setTimeout(async () => {
    if (withAsk) { await openAsk(); await sleep(900); }
    const [hx, hy] = me.headPoint();
    let x = hx * stage.s + stage.ox, y = hy * stage.s + stage.oy + 30;
    const ev = (type) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, bubbles: true }));
    ev('pointerdown');
    for (let i = 0; i < 40; i++) { x -= 22; y -= 12; ev('pointermove'); await sleep(16); } // fast: superman
    for (let i = 0; i < 40; i++) { x -= 2; y -= 1; ev('pointermove'); await sleep(40); } // slow: floating
    ev('pointerup');
    if (withAsk) return;
    await sleep(2500);
    playDemo('dns');
  }, 800);
}

if (SHOT_MODE && !params.has('explain') && !params.has('ask') && !params.has('script') && !params.has('drag') && !params.has('eyes') && !params.has('settings') && !params.has('lessons') && !params.has('idleshow') && !params.has('moves') && !params.has('games') && !params.has('windows')) {
  setTimeout(async () => {
    if (runner.playing) return;
    if (params.get('demo')) return playDemo(params.get('demo'));
    await playDemo('dns');
    if (!runner.playing) await playDemo('recursion');
  }, 600);
}

// Handy from DevTools: play([...steps]) or playText(`say who=me text="hi"`)
window.play = (script) => lessonControls.play(script);
window.playText = (text) => {
  const q = new StepQueue();
  for (const l of text.split('\n')) { const it = parseLine(l); if (it) q.push(it); }
  q.end();
  return lessonControls.playStream(q);
};
