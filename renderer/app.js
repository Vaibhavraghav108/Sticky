// Wires the stage, the main stickman, mouse interaction, the AI brain, and menu commands.
//
//   left-click the stickman   → explain the selected text (Linux) / copied text (Mac, Windows)
//                               click again while it plays → stop
//   drop a file / link / text on the stickman → explain that
//   drag the stickman          → pick it up by the head and move it
//   right-click                → menu (explain a file, quality, demos, stop, speed, quit)
//   Ctrl+Alt+E                 → explain the selection without clicking
//   Ctrl+Alt+Q                 → quit

import { createChat, fillHistory } from './chat.js';
import { Stage } from './engine/stage.js';
import { Stickman } from './engine/stickman.js';
import { ScreenRunner, ScreenMark, PICTURE_CSS, CODE_CSS, mergeCodeBlocks } from './screen.js';
import { parseLine, StepQueue } from './engine/lineformat.js';
import { Voice } from './voice.js';
import { DEMOS, TEXT_DEMOS } from './demos.js';
import { setPictures } from './engine/iconlib.js';
import { createLessonControls } from './lesson-controls.js';
import { createSettings, applyTheme } from './settings.js';
import { createLessons } from './lessons.js';
import { Idle } from './idle.js';
import { loadMoves, findMove, playMove } from './engine/moves.js';
import { throwMe, releaseVelocity, isFlying, THROW_SPEED } from './throw.js';
import { createFriends } from './friends.js';
import { startOverlapCheck } from './overlapcheck.js';
import { createBoardHandles } from './boardhandles.js';
import { createPartMenu } from './partmenu.js';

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
if (params.get('debug') === '1') window.__sticky = { me, stage, get runner() { return runner; }, closeAsk: () => closeAsk(), chat: () => chat.debug(), state: () => ({ askOpen, askPending, askSource, askSelection, askTimes, chip: askChipText.textContent || '' }) };
me.facing = me.facingVis = -1;
// Pictures Claude draws itself live in a DOM layer over the canvas (renderer/screen.js).
const picStyle = document.createElement('style');
picStyle.textContent = PICTURE_CSS + CODE_CSS;
document.head.appendChild(picStyle);
const picLayer = document.createElement('div');
picLayer.id = 'pics';
document.body.appendChild(picLayer);
// Pictures go UNDER the canvas (I-76): notes, arrows, mark labels and speech bubbles must never
// hide behind a picture. The stage cuts a window in the dim and the board paper where a
// picture is (Stage.picWindows). Code cards stay above, in #pics: they have buttons.
const picUnder = document.createElement('div');
picUnder.id = 'pics-under';
document.body.appendChild(picUnder);
stage.picsUnder = true;
// The board runner plus screen mode (marks on the real screen) and Claude's own pictures.
const runner = new ScreenRunner(stage, { picLayer, picUnder });
stage.onReplay = () => runner.prepareReplay();
runner.onCopy = (text) => overlay.copyText?.(text); // a code card's Copy button
// The stickman's voice (setting `voice`, §3.8ad): each say/think line's audio is asked for
// the moment the line arrives, so it is ready by the time the stickman says it.
const voice = new Voice(overlay, stage.clock);
voice.setOn(params.get('voice') === '1');
voice.setMe(params.get('voicename') || 'af_heart');
runner.voice = voice;
window.voice = voice;
{
  const push = StepQueue.prototype.push;
  StepQueue.prototype.push = function (item) { if (!this.closed) voice.prefetch(item?.step); return push.call(this, item); };
  const stop = runner.stop.bind(runner);
  runner.stop = (...a) => { if (runner.playing) voice.stop(); return stop(...a); };
}
overlay.onVoiceStatus?.((st) => {
  if (st.state === 'error') console.warn('[voice] error:', st.message);
  else if (st.state === 'ready') console.log('[voice] ready');
});
// Test runs measure things covering each other (renderer/overlapcheck.js, tools/test-scenarios.js).
if (SHOT_MODE) startOverlapCheck({ stage, runner });
// Test runs: say who stopped a playing lesson (a stray real mouse/key, or the code), since a
// report with an unexplained STOPPED can't tell a bug from a person at the computer.
if (SHOT_MODE) {
  const stop = runner.stop.bind(runner);
  runner.stop = (...a) => {
    if (runner.playing) console.log(`[stop-by] ${(new Error().stack || '').split('\n').slice(2, 7).map((l) => l.trim().replace(/^at /, '').replace(/\(?\S*\/renderer\//, '(')).join(' < ')}`);
    return stop(...a);
  };
}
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
applyTheme(params.get('theme'));
const settingsPanel = createSettings({ overlay, stage, me, voice, isBusy: () => runner.playing || askUp() });
// Idle life (renderer/idle.js): small cute acts when nobody needs it, sleeps after a while.
// Dev: SHOT_IDLE=1 plays every act once; SHOT_HOUR=8 pretends it's 8 in the morning.
const idle = new Idle({
  stage, me, runner,
  mode: params.get('idle') || (SHOT_MODE ? 'still' : 'lively'), // captures: no surprise acts
  hour: params.get('hour') != null ? Number(params.get('hour')) : null,
  canAct: () => !runner.playing && !askUp() && !dragging && !press && !isFlying(me) && !settingsPanel.isOpen()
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

// Fun extras (settings panel → "Just for fun"): our colour, a friend, window climbing. All local, 0 tokens.
let fun = {};
try { fun = JSON.parse(params.get('fun') || '{}'); } catch { /* no or bad test value: defaults */ }
// When the user last used the stickman (tap, drag, ask box, lesson): a friend only visits ours
// when it has been alone a while, and runs off when the user is back (renderer/friends.js).
let lastUser = performance.now();
function userBack() { lastUser = performance.now(); friends.userBack(); }
const friends = createFriends({ stage, runner, me, borrowMe: (fn) => idle.borrow(fn),
  aloneFor: () => (runner.playing || idle.asleep || askUp() ? 0 : (performance.now() - lastUser) / 1000),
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
stage.capFps = () => (runner.playing || dragging || press || isFlying() || askUp() ? 0 : 30);

const lessonControls = createLessonControls({ runner, stage, overlay, stop: stopEverything });
// "My lessons": watch a past lesson again, free (renderer/lessons.js).
const boardHandles = createBoardHandles({ stage, runner, overlay }); // move / resize the whiteboard
const lessonsPanel = createLessons({ overlay, stage, me, isBusy: () => runner.playing || askUp(), play: (text) => { overlay.cancel(); chat.hide(); closeAsk(); activeId = null; runner.nextAnswer = 'auto'; return window.playText(text); } });

// The one chat surface: first ask, mid-lesson questions and follow-ups (renderer/chat.js, D-027).
// A question is being written (not just a finished answer's bar showing): the stickman stays put.
function askUp() { return askOpen || chat.composing(); }
const chat = createChat({
  overlay, runner, stage,
  askDetour: (q, extra) => askDetour(q, extra),
  circle: (q) => startCircle(q),
  newThread: async () => {
    await stopEverything();
    await overlay.threadNew?.();
  },
  askNew: (data) => {
    // Drop a detour still waiting or streaming, or it would play inside the next lesson.
    partQueue?.end();
    partQueue = null;
    runner.pendingPart = null;
    overlay.cancelPart?.();
    sendExplain(data);
  },
  stop: () => stopEverything(),
  // The stickman's small visual link to the composer (the old speech-bubble tail is gone):
  // a think-and-squish when it opens, a nod and a hop when it goes away.
  acknowledge: () => { me.setPose('think'); me.squish(0.5); },
  settle: () => {
    if (runner.playing) return;
    me.setPose('catch');
    setTimeout(() => {
      if (!runner.playing && me.pose === 'catch') {
        me.setPose('stand');
        stage.clock.tween(220, (k) => { me.yOff = -5 * Math.sin(k * Math.PI); }).then(() => { me.yOff = 0; });
      }
    }, 380);
  },
  dropCircle: () => { const c = stage.props.get('circ'); if (c && !runner.playing) runner.fadeRemove(c, 250); },
  openSettings: () => settingsPanel.toggle(), // same as menu → Settings…
  lessonBarShown: () => { const bar = document.getElementById('lesson-controls'); return !!bar && !bar.hidden && !bar.classList.contains('quiet'); },
});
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
  if (!runner.playing && !askUp() && !me.moving && Math.abs(pt[0] - me.x) > 70) me.face(pt[0]);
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
  // Screen mode: where the screenshot Claude sees sits on the overlay (sent just before 'start').
  if (ev.type === 'screenmap') { runner.nextScreenMap = ev.map; return; }
  // Circle it failed before a lesson started: say so and drop the glowing circle.
  if (ev.type === 'screen-error') { chat.failed(); const c = stage.props.get('circ'); if (c && !runner.playing) runner.fadeRemove(c, 250); runner.remark(ev.message || "I couldn't read that part of the screen."); return; }
  if (ev.type === 'memoryUndone') { markChipUndone(ev.id); return; }
  if (ev.type === 'thread') { threadInfo = ev.thread || null; chat.recorded(); return; }
  if (ev.type === 'start') {
    activeId = ev.id;
    chat.started();
    queue?.end();
    queue = new StepQueue();
    runner.nextLive = true; // picture parts may stream in for this lesson
    runner.newPictureStream();
    runner.nextAnswer = ev.answer || 'board'; // quick answer next to the stickman, or the whiteboard
    lessonControls.playStream(queue, { feedback: true });
    return;
  }
  // Dev (SHOT_PICS): pre-made picture events for the canned lesson about to play.
  if (ev.type === 'pic' && SHOT_MODE && ev.shot) { runner.nextLive = true; runner.onPicture(ev); return; }
  if (ev.type === 'pic') { if (ev.id === activeId) runner.onPicture(ev); return; }
  if (ev.id !== activeId || !queue) return;
  if (ev.type === 'recipes') { runner.addRecipes(ev.text); return; } // learned / just-defined moves
  if (ev.type === 'line') {
    const item = parseLine(ev.line);
    if (item) { chat.line(); queue.push(item); }
    else console.warn('skipped line:', ev.line);
  } else if (ev.type === 'end') {
    if (playingLesson?.id === ev.id) playingLesson.ended = true;
    chat.ended();
    queue.end();
  } else if (ev.type === 'error') {
    chat.failed();
    queue.end(ev.message || 'Something went wrong.');
  } else if (ev.type === 'empty') {
    chat.hide();
    queue.end();
    runner.stop().then(() => runner.remark(
      overlay.platform === 'win32'
        ? 'Copy some text (or drop a PDF/link on me), then tap me!'
        : 'Select or copy some text (or drop a PDF/link on me), then tap me!',
    ));
  }
});

// --- one part of the board (I-74) ----------------------------------------------------
// A tap on a thing on the board during a lesson pauses it and offers "Show me again" (its
// steps replay slower, no AI call) or "Explain this part" (a short explanation of that part
// only, from a separate brain in main.js so the lesson's own stream is not cancelled). Both
// play as a detour (ScreenRunner.requestPart) and the lesson goes on after.
let partQueue = null;
const partMenu = createPartMenu({ onPick: (kind, thing) => startPart(kind, thing) });
function partLabel(t) { return String(t.label || t.text || t.value || t.id || '').replace(/\s+/g, ' ').trim().slice(0, 60); }
function openPartMenu(thing, x, y) {
  stage.clock.paused = true;
  partMenu.open(thing, x, y, partLabel(thing));
}
function closePartMenu() {
  if (!partMenu.isOpen()) return;
  partMenu.close();
  if (!chat.holding()) stage.clock.paused = false;
}
function startPart(kind, thing) {
  if (chat.detouring()) return; // a typed question is already out
  if (!chat.holding()) stage.clock.paused = false;
  if (!runner.playing || !thing?.id) return;
  if (kind === 'again') { runner.requestPart('again', thing.id); return; }
  const steps = runner.partSteps(thing.id) || [];
  const lines = steps.map((st) => runner.constructor.stepToLine(st)).filter(Boolean).slice(-30);
  const titles = (runner.played || []).filter((st) => st.do === 'title' && st.text).map((st) => String(st.text));
  partQueue?.end();
  partQueue = new StepQueue();
  overlay.explainPart?.({ label: partLabel(thing), id: String(thing.id), scene: titles[titles.length - 1] || '', titles: titles.slice(-6), lines });
  runner.requestPart('explain', thing.id, partQueue);
}
overlay.onBrainPart?.((ev) => {
  if (ev.type === 'thread') { threadInfo = ev.thread || null; chat.recorded(); return; }
  if (!partQueue) return;
  if (ev.type === 'line') { const item = parseLine(ev.line); if (item) partQueue.push(item); }
  else if (ev.type === 'end') partQueue.end();
  else if (ev.type === 'error') partQueue.end(ev.message || 'Something went wrong.');
});
// A question typed while a lesson plays: it detours at the next step, then the lesson goes on.
function askDetour(question, extra = {}) {
  closePartMenu();
  partQueue?.end();
  const q = new StepQueue();
  const next = q.next.bind(q);
  q.next = () => { chat.detourStarted(); return next().then((item) => { if (!item) chat.detourEnded(); return item; }); };
  partQueue = q;
  overlay.explainAsk?.({ question, answer: runner.onScreen ? 'quick' : 'board', ...extra });
  runner.requestPart('explain', 'ask', q);
}
// Every new question goes through here, so the chat bar knows what it is answering.
function sendExplain(data) {
  chat.sent(data);
  overlay.explain(data);
}
// Test hook (SHOT_PART="again:fmap@9000"): pick a part at that time, as if tapped.
if (params.get('part')) {
  const m = params.get('part').match(/^(again|explain):([\w-]+)@(\d+)$/);
  if (m) setTimeout(() => { const t = stage.get(m[2]); console.log(`[part] ${m[1]} ${m[2]} ${t ? 'found' : 'missing'}`); if (t) startPart(m[1], t); }, Number(m[3]));
}

// Esc stops the lesson (main.js holds Esc as a global key only while one plays).
// Growth (brain/growth.js): tell the main process how each Claude lesson ended (watched to
// the end, or stopped and how far), so it can learn from it. Demos are not reported.
let playingLesson = null; // { id, ended } of the Claude lesson on stage
runner.onPlaying = (on) => {
  chat.playing(on);
  overlay.lessonPlaying(on);
  resize(on ? 1 : userSize); // lessons: normal size on the board (its layout is made for it)
  if (on) lastUser = performance.now();
  if (on) friends.hide(); else setTimeout(() => { if (!runner.playing) friends.show(); }, 1500);
  if (on) { idle.interrupt(); playingLesson = activeId != null ? { id: activeId, ended: false } : null; }
  if (!on && SHOT_MODE) console.log(`[lesson-end] ${JSON.stringify(runner.lastOutcome || {})}`);
  else if (on && SHOT_MODE) console.log('[lesson-start] {}');
  if (!on && playingLesson && runner.lastOutcome) {
    overlay.lessonOutcome?.({ id: playingLesson.id, ended: playingLesson.ended, ...runner.lastOutcome });
    playingLesson = null;
  }
  idle.poke();
};
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && partMenu.isOpen()) { e.preventDefault(); closePartMenu(); return; }
  if (e.key === 'Escape' && !askOpen && chat.escape()) { e.preventDefault(); return; }
  if (e.key === 'Escape' && runner.playing && !askOpen) { e.preventDefault(); stopEverything(); }
});

async function stopEverything() {
  chat.stopped();
  partMenu.close();
  partQueue?.end();
  partQueue = null;
  overlay.cancelPart?.();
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
  // Circle it: the screen is dimmed (on Linux the overlay takes all clicks then). A click on the
  // dimmed screen lifts the dim and the lesson goes on (owner, 2026-12-01: it used to stop the
  // lesson); after that, clicks reach the apps underneath. Esc or a tap on the stickman stops.
  // A tap on a board thing during a lesson: "show me again" / "explain this part" (I-74).
  if (partMenu.isOpen()) { closePartMenu(); return; }
  // A 3D card (a molecule): a drag turns it, during a lesson or after; a tap without moving is a
  // tap on a board thing as usual (part menu).
  if (runner.closePinned3d(e.clientX, e.clientY)) return; // × on a 3D model left up after its lesson
  const card3d = !stage.hitActor(me, e.clientX, e.clientY) && runner.card3dAt(e.clientX, e.clientY);
  if (card3d) {
    turning = { card: card3d, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
    card3d.dragging = true;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic test events have no real pointer */ }
    return;
  }
  if (runner.playing && !askOpen && !runner.inPart && !stage.hitActor(me, e.clientX, e.clientY)) {
    const t = runner.thingAt(e.clientX, e.clientY);
    if (t) { openPartMenu(t, e.clientX, e.clientY); return; }
  }
  if (stage.dim > 0.005 && runner.playing && !stage.hitActor(me, e.clientX, e.clientY)) { runner.liftDim(); return; }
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
// Turning a 3D card (see pointerdown).
let turning = null;
// A double tap opens the model (cuts its skin away, or pulls it apart); a single tap during a
// lesson is a tap on a board thing (part menu), so it waits a moment to see if a second comes.
let lastCardTap = null;
function endTurning(e) {
  if (!turning) return;
  const { card, x0, y0 } = turning;
  turning = null;
  card.dragging = false;
  const tap = e && Math.hypot(e.clientX - x0, e.clientY - y0) < 5;
  if (!tap) return;
  const now = performance.now();
  if (lastCardTap && lastCardTap.card === card && now - lastCardTap.at < 330) {
    clearTimeout(lastCardTap.timer);
    lastCardTap = null;
    card.toggleOpen?.();
    return;
  }
  const at = { x: e.clientX, y: e.clientY };
  const timer = setTimeout(() => {
    lastCardTap = null;
    if (runner.playing && !askOpen && !runner.inPart) openPartMenu(card, at.x, at.y);
  }, 330);
  lastCardTap = { card, at: now, timer };
}
// Scroll on a 3D model zooms in or out, toward the point under the cursor, and it stays zoomed
// until the learner zooms back out (D-021). Only over the model itself: it is the click region
// on Linux, so a wheel beside it scrolls the app underneath.
function wheelOn3d(e) {
  const card = runner.card3dAt(e.clientX, e.clientY);
  if (!card?.zoomAt) return false;
  const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
  card.zoomAt(dy, stage.toStage(e.clientX, e.clientY), () => {
    const [x0, y0] = stage.toStage(0, 0), [x1, y1] = stage.toStage(innerWidth, innerHeight);
    return { x0, y0, x1, y1 };
  });
  return card;
}
canvas.addEventListener('wheel', (e) => { if (wheelOn3d(e)) e.preventDefault(); }, { passive: false });
canvas.addEventListener('pointermove', (e) => {
  if (!turning) return;
  if (!(e.buttons & 1)) { endTurning(); return; }
  turning.card.turnBy(e.clientX - turning.x, e.clientY - turning.y);
  turning.x = e.clientX; turning.y = e.clientY;
}, true);
canvas.addEventListener('pointerup', endTurning);
canvas.addEventListener('pointercancel', () => endTurning());
canvas.addEventListener('lostpointercapture', () => { if (press) endPress(); });
// Moving with no button held while a press is still recorded = the release was lost.
canvas.addEventListener('pointermove', (e) => { if (press && !(e.buttons & 1)) endPress(); }, true);

canvas.addEventListener('pointerup', async () => {
  if (!press) return;
  if (endPress()) return;
  if (runner.playing && chat.holding()) chat.escape(); // tapped again: back to the lesson
  else if (runner.playing) chat.askDuringLesson();
  else if (settingsPanel.isOpen()) settingsPanel.close();
  else if (chat.isPending()) chat.cancelOpen(); // tapped again before the text was read: cancel quietly
  else if (chat.isOpen() && chat.composing()) chat.hide();
  else if (chat.isOpen()) chat.focus(); // a finished answer's bar: tap to follow up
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
let askArea = null;     // ✎ the part the user circled (overlay px); its screenshot is in main
let circling = null;    // drawing the loop right now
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

const ASK_IDLE_MS = 30000; // an empty box with no typing goes back into the stickman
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
    if (askOpen && !attaching && !askFile && !askArea && !askInput.value.trim() && askHistory.hidden) closeAsk();
  }, ASK_IDLE_MS);
}

function updateAskHint() {
  const q = askInput.value.trim();
  askSubmit.disabled = !q && !askSelection && !askFile && !askArea;
  askSubmit.innerHTML = !q && (askSelection || askFile || askArea) ? 'Explain <i>↵</i>' : 'Ask <i>↵</i>';
  askHint.textContent = !q && askArea ? 'Enter to explain the circled part · Esc to close' : !q && askFile ? 'Enter to explain the file · Esc to close' : !q && askSelection ? `Enter to explain the ${askSource} text · Esc to close` : 'Enter to ask · Esc to close';
}

function showAskChip() {
  const reading = askEl.classList.contains('reading');
  askChipText.textContent = reading ? 'reading the text you selected…'
    : askArea ? '✎ the part you circled' : askFile ? askFile.name : askSelection ? `with ${askSource} text: "${askSelection.replace(/\s+/g, ' ').slice(0, 60)}"` : '';
  askChip.classList.toggle('show', reading || !!askSelection || !!askFile || !!askArea);
  askPreview.textContent = askFile ? askFile.name : askSelection;
  if (!askSelection || askFile) { askPreview.hidden = true; askChipText.setAttribute('aria-expanded', 'false'); }
  document.getElementById('ask-chip-x').title = askFile ? 'Remove attached file' : `Don't use the ${askSource} text`;
  document.getElementById('ask-chip-x').setAttribute('aria-label', document.getElementById('ask-chip-x').title);
  updateAskHint();
  placeAsk();
}

// openAsk / closeAsk route to the one chat surface. The old big ask box below (openAskLegacy,
// closeAskLegacy and the handlers on #ask) is no longer reachable; phase 2 deletes it.
async function openAsk(opts = {}) {
  userBack();
  // The composer starts something new. During a lesson a tap goes to chat.askDuringLesson() instead.
  if (runner.playing) await stopEverything();
  lessonControls.hide();
  if (settingsPanel.isOpen()) settingsPanel.close();
  // Start Claude now: its ~1 s start-up overlaps the typing (costs nothing if unused).
  if (!SHOT_MODE || params.get('ask')) overlay.prewarm?.(opts.area ? 'screen' : '');
  // (Test mode never attaches the real selection, except SHOT_ASK=__open__ which only opens it.)
  return chat.open({ area: opts.area || null, question: opts.question || '', read: !(SHOT_MODE && params.get('ask') !== '__open__') && !opts.area });
}
function closeAsk({ keepFocus = false } = {}) { chat.hide(keepFocus); }

async function openAskLegacy(opts = {}) {
  userBack();
  // The big box starts something new. During a lesson the chat bar takes questions instead.
  if (runner.playing) await stopEverything();
  refreshThread();
  if (askOpen || askPending) return;
  lessonControls.hide();
  if (settingsPanel.isOpen()) settingsPanel.close();
  // Start Claude now: its ~1 s start-up overlaps the typing (costs nothing if unused).
  if (!SHOT_MODE || params.get('ask')) overlay.prewarm?.(opts.area ? 'screen' : '');
  const token = ++askToken;
  const t0 = performance.now();
  askSelection = '';
  askSource = 'selected';
  askArea = opts.area || null;
  if (opts.question) askInput.value = opts.question;
  askPreview.hidden = true;
  askChipText.setAttribute('aria-expanded', 'false');
  askAllow.classList.remove('show');
  askAllow.textContent = 'Allow reading selected text';
  // Instant feedback on the tap, while the text is read (on macOS that can take a moment).
  me.setPose('think');
  me.squish(0.5);
  // (Test mode never attaches the real selection, except SHOT_ASK=__open__ which only opens the box.)
  let read = null;
  if (!(SHOT_MODE && params.get('ask') !== '__open__') && !askArea) {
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
  if (askOpen && e.key === 'Escape' && !attaching && !e.defaultPrevented) { e.preventDefault(); escapeAsk(); }
});

askAllow.addEventListener('click', (e) => {
  e.preventDefault();
  overlay.requestAccessibility?.();
  askAllow.textContent = 'Switch it on in System Settings, then restart me';
});

// Closing: the box shrinks and flies into the stickman's head, which gives a little nod.
// keepFocus: handing over to another panel (Settings) that needs the window focused; blurring
// here made the window's blur event close that panel while it was still opening.
function closeAskLegacy({ keepFocus = false } = {}) {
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
  threadsList.hidden = true;
  showAskHistory(false);
  if (askArea) { const c = stage.props.get('circ'); if (c && !runner.playing) runner.fadeRemove(c, 250); overlay.dropScreen?.(); }
  askArea = null;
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
  if (!keepFocus) overlay.blurWindow?.();
}

function submitAsk() {
  const question = askInput.value.trim();
  if (askArea) return submitCircled(question);
  if (!question && !askSelection && !askFile) {
    askEl.classList.remove('shake');
    void askEl.offsetWidth;
    askEl.classList.add('shake');
    return;
  }
  sendExplain({ question, ...(askFile ? { file: askFile.path } : { text: askSelection || undefined }), ...(usingPrevCircle() ? { usePrevious: true } : {}) });
  askFile = null;
  overlay.selectionUsed?.();
  askInput.value = '';
  closeAsk();
}

askInput.addEventListener('keydown', (e) => {
  resetAskIdle();
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitAsk(); }
  else if (e.key === 'Escape') { e.preventDefault(); escapeAsk(); }
});
askInput.addEventListener('input', () => {
  resetAskIdle();
  askInput.style.height = 'auto';
  askInput.style.height = `${Math.min(120, askInput.scrollHeight)}px`;
  updateAskHint();
  placeAsk();
});
document.getElementById('ask-chip-x').addEventListener('click', () => {
  if (askArea) { const c = stage.props.get('circ'); if (c) runner.fadeRemove(c, 250); }
  askArea = null;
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
window.addEventListener('blur', () => { if (askOpen && !askReading && !attaching && !askFile && !askArea && !askInput.value.trim() && askHistory.hidden) closeAsk(); });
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
  if (circling) return [{ x: 0, y: 0, width: innerWidth, height: innerHeight }];
  const out = [...chat.rects(), ...partMenu.rects(), ...lessonControls.rects(), ...settingsPanel.rects(), ...lessonsPanel.rects(), ...memChipRects(), ...runner.pinnedRects(), ...boardHandles.rects()]; // settings panel + memory chips are clickable too
  if (askClosing) return [...out, askClosing.rect];
  if (!askOpen) return out;
  const r = askEl.getBoundingClientRect();
  return [...out, { x: r.left - 8, y: r.top - 8, width: r.width + 16, height: r.height + 24 }];
};

// --- Circle it: circle a part of the screen and ask about it ----------------------------
// The overlay hides itself for the screenshot (so Claude sees the screen, not us), main takes
// it (brain/screenshot.js, ~0.5 s on GNOME) and keeps it; only a JPEG of it goes to Claude.
async function grabScreen(fixture = null) {
  const root = document.documentElement;
  root.style.opacity = '0';
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await sleep(90);
  let r;
  try { r = await overlay.captureScreen?.(fixture); } catch (err) { r = { ok: false, error: err?.message }; }
  root.style.opacity = '';
  return r || { ok: false, error: 'no screenshot support' };
}

// Only the circled part goes to Claude (owner: "only the circle", never the whole screen).
function submitCircled(question) {
  const area = askArea;
  askArea = null; // keep the circle mark: the lesson points at it
  overlay.selectionUsed?.();
  askInput.value = '';
  closeAsk();
  sendExplain({ question, screen: { area } });
}
document.getElementById('ask-circle').addEventListener('click', () => startCircle());
document.getElementById('ask-gear').addEventListener('click', () => { closeAsk({ keepFocus: true }); settingsPanel.toggle(); }); // same as menu → Settings…

// Threads (brain/threads.js): the ask box shows which conversation the question joins. Follow-ups
// ("help me write the code") are answered with everything said in it so far; + New starts over,
// ▾ picks an earlier one. A conversation ends by itself after 30 minutes without a question;
// the box then offers to continue it with one tap.
let threadInfo = null;
const threadRow = document.getElementById('ask-thread');
const threadsList = document.getElementById('ask-threads');
const askHistory = document.getElementById('ask-history');
const rowButton = (t) => threadRow.querySelector(`[data-t="${t}"]`);
let lastThread = null; // the newest earlier conversation, offered when none is current
// "Previous circle" (I-36): the earlier circled picture goes along only when switched on, and
// only for the next question.
// Temporary chat: nothing is saved (main.js 'threads:temporary'); it stays on until switched off.
const askTemp = document.getElementById('ask-temp');
let tempOn = false;
function showTemp() {
  askTemp.setAttribute('aria-pressed', String(tempOn));
  askTemp.textContent = tempOn ? '🕶 Temporary: not saved' : '🕶 Temporary chat';
  askEl.classList.toggle('temp', tempOn);
}
askTemp.addEventListener('click', async () => {
  resetAskIdle();
  tempOn = !!(await overlay.setTemporary?.(!tempOn));
  showTemp();
  await refreshThread();
  askInput.focus();
});
const askPrev = document.getElementById('ask-prev');
function showPrevCircle() {
  const can = !!threadInfo?.crop && !askArea;
  askPrev.hidden = !can;
  if (!can) askPrev.setAttribute('aria-pressed', 'false');
}
const usingPrevCircle = () => !askPrev.hidden && askPrev.getAttribute('aria-pressed') === 'true';
askPrev.addEventListener('click', () => {
  askPrev.setAttribute('aria-pressed', String(!usingPrevCircle()));
  resetAskIdle();
  askInput.focus();
});
function showAskHistory(on) {
  askHistory.hidden = !on;
  rowButton('history').setAttribute('aria-expanded', String(on));
  if (on) fillHistory(askHistory, overlay).then(() => { if (askOpen) placeAsk(); });
  else if (askOpen) placeAsk();
}
// Esc closes the innermost thing first: history or the list, then the box.
function escapeAsk() {
  if (!askHistory.hidden) showAskHistory(false);
  else if (!threadsList.hidden) { threadsList.hidden = true; placeAsk(); }
  else closeAsk();
}
function showThread() {
  const t = threadInfo;
  showPrevCircle();
  const resume = !t && !threadRow.dataset.fresh ? lastThread : null;
  threadRow.hidden = !t && !resume && !threadRow.dataset.fresh && !tempOn;
  threadRow.querySelector('.t-name').textContent = t ? `${tempOn ? '🕶' : '🧵'} ${t.title} · ${t.n} ${t.n === 1 ? 'question' : 'questions'}` : tempOn ? '🕶 Temporary chat · not saved' : '✨ New conversation';
  rowButton('history').hidden = !t;
  rowButton('new').hidden = !t;
  rowButton('continue').hidden = !resume;
  rowButton('continue').textContent = resume ? `↩ Continue “${resume.title}”` : '';
  askInput.placeholder = t ? 'Ask a follow-up, or something new…' : 'e.g. how does a vaccine work?';
  if (askOpen) placeAsk();
}
async function refreshHeader() {
  try { threadInfo = await overlay.threadInfo?.() || null; } catch { threadInfo = null; }
  showThread();
}
async function refreshThread() {
  threadFind.value = '';
  try { threadInfo = await overlay.threadInfo?.() || null; } catch { threadInfo = null; }
  try { lastThread = threadInfo ? null : (await overlay.threadList?.())?.[0] || null; } catch { lastThread = null; }
  delete threadRow.dataset.fresh;
  askPrev.setAttribute('aria-pressed', 'false');
  // With no current conversation the row still shows when there are earlier ones (lastThread):
  // it offers to continue the newest, and is the way back to the others and to deleting them.
  threadsList.hidden = true;
  showAskHistory(false);
  showThread();
}
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
threadRow.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  resetAskIdle();
  if (b.dataset.t === 'history') { threadsList.hidden = true; showAskHistory(askHistory.hidden); askInput.focus(); }
  else if (b.dataset.t === 'continue' && lastThread) {
    threadInfo = await overlay.threadSelect?.(lastThread.id) || null;
    showThread();
    askInput.focus();
  } else if (b.dataset.t === 'new') {
    await overlay.threadNew?.();
    threadInfo = null;
    threadRow.dataset.fresh = '1';
    threadsList.hidden = true;
    showAskHistory(false);
    showThread();
    askInput.focus();
  } else if (b.dataset.t === 'list') {
    if (!threadsList.hidden) { threadsList.hidden = true; placeAsk(); return; }
    showAskHistory(false);
    await showThreadList();
  }
});
// The ▾ list: a search box on top, then the conversations (or what the search found).
threadsList.innerHTML = '<input class="t-find" type="search" placeholder="Search your conversations" aria-label="Search your conversations" maxlength="100"><div class="t-rows"></div>';
const threadFind = threadsList.querySelector('.t-find');
const threadRows = threadsList.querySelector('.t-rows');
threadFind.addEventListener('input', () => { resetAskIdle(); showThreadList(); });
threadFind.addEventListener('keydown', (e) => { if (e.key === 'Escape' && threadFind.value) { e.preventDefault(); e.stopPropagation(); threadFind.value = ''; showThreadList(); } });
async function showThreadList() {
  const q = threadFind.value.trim();
  const list = (q ? await overlay.threadFind?.(q) : await overlay.threadList?.()) || [];
  threadRows.replaceChildren(...(list.length ? list : [{ none: true, q }]).map((t) => {
    const el = document.createElement('button');
    if (t.none) { el.textContent = t.q ? 'Nothing found' : 'No earlier conversations yet'; el.disabled = true; return el; }
    el.dataset.id = t.id;
    el.className = t.current ? 'on' : '';
    el.innerHTML = '<span></span><small></small>';
    el.firstChild.textContent = t.title;
    el.lastChild.textContent = `${t.n} · ${ago(t.updated)}`;
    const del = document.createElement('button');
    del.className = 't-del';
    del.dataset.del = t.id;
    del.textContent = '🗑';
    del.title = 'Delete this conversation';
    del.setAttribute('aria-label', `Delete conversation: ${t.title}`);
    const edit = document.createElement('button');
    edit.className = 't-edit';
    edit.dataset.rename = t.id;
    edit.textContent = '✎';
    edit.title = 'Rename this conversation';
    edit.setAttribute('aria-label', `Rename conversation: ${t.title}`);
    const row = document.createElement('div');
    row.className = 't-row';
    row.append(el, edit, del);
    return row;
  }));
  threadsList.hidden = false;
  placeAsk();
}
threadsList.addEventListener('click', async (e) => {
  const edit = e.target.closest('button[data-rename]');
  if (edit) {
    resetAskIdle();
    const row = edit.closest('.t-row'), name = row.querySelector('button[data-id] span');
    const field = document.createElement('input');
    field.className = 't-rename';
    field.maxLength = 48;
    field.value = name.textContent;
    field.setAttribute('aria-label', 'New name');
    let finished = false;
    const done = async (save) => {
      if (finished) return;
      finished = true;
      const title = field.value.trim();
      if (save && title && title !== name.textContent) { const r = await overlay.threadRename?.(edit.dataset.rename, title); if (r) await refreshHeader(); }
      await showThreadList();
    };
    field.addEventListener('keydown', (k) => { if (k.key === 'Enter') { k.preventDefault(); done(true); } else if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); done(false); } });
    field.addEventListener('blur', () => done(true));
    row.replaceChildren(field);
    field.focus();
    field.select();
    return;
  }
  const del = e.target.closest('button[data-del]');
  if (del) {
    resetAskIdle();
    // Deleting cannot be undone: the first click only asks.
    if (!del.classList.contains('sure')) { del.classList.add('sure'); del.textContent = 'Delete?'; return; }
    await overlay.threadRemove?.(del.dataset.del);
    try { threadInfo = await overlay.threadInfo?.() || null; } catch { threadInfo = null; }
    try { lastThread = threadInfo ? null : (await overlay.threadList?.())?.[0] || null; } catch { lastThread = null; }
    showAskHistory(false);
    showThread();
    await showThreadList();
    askInput.focus();
    return;
  }
  const b = e.target.closest('button[data-id]');
  if (!b) return;
  await overlay.threadSelect?.(b.dataset.id);
  try { threadInfo = await overlay.threadInfo?.() || null; } catch { threadInfo = null; }
  threadsList.hidden = true;
  showThread();
  askInput.focus();
});

// Whiteboard banner (settings.answer: 'quick' = off, the stickman explains on the screen only;
// 'board' = a whiteboard lesson) and the model slider (settings.tier). Owner, 2026-12-02: the
// board comes only when this is on; Low/Medium/High = Haiku/Sonnet/Opus for everything.
const askBoard = document.getElementById('ask-board');
const askModel = document.getElementById('ask-model');
const MODEL_STOPS = [{ tier: 'fast', level: 'Low', name: 'Haiku' }, { tier: 'smart', level: 'Medium', name: 'Sonnet' }, { tier: 'best', level: 'High', name: 'Opus' }];
let answerMode = params.get('answer') === 'board' ? 'board' : 'quick';
let tierNow = 'fast';
let providerNow = 'claude'; // Codex has no Haiku/Sonnet/Opus: the slider names its effort instead
const CODEX_NAMES = { fast: 'Low effort', smart: 'Medium effort', best: 'High effort' };
function showAskOpts() {
  askBoard.setAttribute('aria-pressed', String(answerMode === 'board'));
  const i = Math.max(0, MODEL_STOPS.findIndex((m) => m.tier === tierNow));
  askModel.value = String(i);
  askModel.style.setProperty('--fill', `${i * 50}%`);
  document.getElementById('ask-model-level').textContent = MODEL_STOPS[i].level;
  document.getElementById('ask-model-name').textContent = providerNow === 'codex' ? CODEX_NAMES[MODEL_STOPS[i].tier] : MODEL_STOPS[i].name;
}
function takeSettings(s) {
  if (!s) return;
  if (s.answer) answerMode = s.answer === 'board' ? 'board' : 'quick';
  if (s.tier) tierNow = s.tier;
  if (s.provider) providerNow = s.provider;
  // The whiteboard's saved size and place (boardhandles.js); not while it is being dragged.
  if ('board' in s && !boardHandles.dragging() && JSON.stringify(s.board || null) !== JSON.stringify(stage.userBoard || null)) stage.setUserBoard(s.board);
  showAskOpts();
}
showAskOpts();
overlay.getSettings?.().then((st) => takeSettings(st?.settings)).catch(() => {});
overlay.onSettings?.((s) => takeSettings(s));
askBoard.addEventListener('click', () => {
  answerMode = answerMode === 'board' ? 'quick' : 'board';
  showAskOpts();
  overlay.setSetting?.('answer', answerMode);
  resetAskIdle();
  askInput.focus();
});
askModel.addEventListener('input', () => {
  tierNow = MODEL_STOPS[Number(askModel.value)]?.tier || 'fast';
  showAskOpts();
  resetAskIdle();
});
askModel.addEventListener('change', () => { overlay.setSetting?.('tier', tierNow); askInput.focus(); });

// ✎ Circle it: the screen is taken first (frozen as it is now), then the user draws a loop
// on a see-through layer over everything; that part of the screenshot goes with the question.
let grabbing = false;
async function startCircle(typed = '') {
  if (circling || grabbing) return;
  grabbing = true;
  try { await circleNow(typed); } finally { grabbing = false; }
}
async function circleNow(typed) {
  const question = typed || chat.draft();
  if (runner.playing) await stopEverything();
  chat.suspend(); // the composer steps aside for the capture and the drawing; the draft stays
  const old = stage.props.get('circ');
  if (old) stage.props.delete('circ');
  const r = await grabScreen();
  if (!r.ok) { chat.resume(); runner.remark(`I couldn't see your screen (${String(r.error || '').slice(0, 60)}).`); return; }
  // Linux: the click region updates every other frame; the layer must catch the first press.
  stage._lastHitKey = null;
  const layer = document.createElement('div');
  layer.id = 'circle-layer';
  layer.innerHTML = '<div class="circle-hint">Draw a circle around what you want explained · Esc to cancel</div><svg><path/></svg>';
  document.body.appendChild(layer);
  const path = layer.querySelector('path');
  circling = { pts: [], layer, question };
  overlay.focusWindow?.();
  overlay.setInteractive(true);
  lastInteractive = true;
  const done = (ok) => {
    const c = circling;
    if (!c) return;
    circling = null;
    layer.remove();
    window.removeEventListener('keydown', onKey, true);
    overlay.setInteractive(false);
    lastInteractive = false;
    if (!ok) { overlay.dropScreen?.(); chat.resume(); if (typed) chat.type(typed); return; }
    const xs = c.pts.map((p) => p[0]), ys = c.pts.map((p) => p[1]);
    const x0 = Math.max(0, Math.min(...xs) - 6), y0 = Math.max(0, Math.min(...ys) - 6);
    const rect = { x: x0, y: y0, w: Math.min(innerWidth, Math.max(...xs) + 6) - x0, h: Math.min(innerHeight, Math.max(...ys) + 6) - y0 };
    if (c.pts.length < 5 || rect.w < 24 || rect.h < 24) { overlay.dropScreen?.(); chat.resume(); runner.remark('Draw a bigger circle around it, then ask!'); return; }
    const m = stage.addProp(new ScreenMark({ id: 'circ', stage, rect, style: 'loop', loop: c.pts }));
    m.glow(3000);
    openAsk({ area: rect, question: c.question });
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } };
  window.addEventListener('keydown', onKey, true);
  let down = false;
  layer.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; down = true; circling.pts = [[e.clientX, e.clientY]]; try { layer.setPointerCapture(e.pointerId); } catch { /* synthetic test events have no real pointer */ } });
  layer.addEventListener('pointermove', (e) => {
    if (!down || !circling) return;
    const last = circling.pts[circling.pts.length - 1];
    if (Math.hypot(e.clientX - last[0], e.clientY - last[1]) < 4) return;
    circling.pts.push([e.clientX, e.clientY]);
    path.setAttribute('d', 'M' + circling.pts.map((p) => p.join(',')).join(' L'));
  });
  layer.addEventListener('pointerup', () => { if (down) { down = false; done(true); } });
  layer.addEventListener('contextmenu', (e) => { e.preventDefault(); done(false); });
}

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
    if (p) return sendExplain({ file: p });
  }
  const url = (e.dataTransfer.getData('text/uri-list') || '').split('\n').find((l) => l && !l.startsWith('#'));
  if (url) return sendExplain({ url: url.trim() });
  const text = e.dataTransfer.getData('text/plain');
  if (text) sendExplain({ text });
});

function isInteractive(x, y) {
  if (circling) return true;
  if (stage.dim > 0.005 && runner.playing) return true; // dimmed: a click lifts the dim
  if (press) return true; // mid-press/drag: keep getting mouse events, or the release is lost
  if (turning || runner.card3dAt(x, y)) return true; // 3D cards can be dragged round, lesson or not
  if (chat.contains(x, y)) return true;
  if (lessonControls.contains(x, y)) return true;
  if (partMenu.contains(x, y)) return true;
  if (runner.playing && !runner.inPart && runner.thingAt(x, y)) return true; // board things can be tapped (I-74)
  if (boardHandles.contains(x, y)) return true;
  if (runner.pinnedContains(x, y)) return true; // code cards: Copy, ×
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
  if (cmd === 'ask') { if (runner.playing) chat.askDuringLesson(); else if (chat.isOpen() && chat.composing()) chat.hide(); else openAsk(); }
  else if (cmd.startsWith('demo:')) { overlay.cancel(); chat.hide(); closeAsk(); activeId = null; playDemo(cmd.slice(5)); }
  else if (cmd === 'replay') lessonControls.replay();
  else if (cmd === 'lessons') lessonsPanel.toggle();
  else if (cmd === 'circle') startCircle();
  else if (cmd.startsWith('game:')) { if (!runner.playing) { closeAsk(); idle.interrupt(); friends.play(cmd.slice(5)); } }
  else if (cmd === 'stop') { if (!chat.escape()) stopEverything(); } // global Esc: close the chat's own layer first
  else if (cmd === 'wave') { // say hello (the About me window opened); never over a lesson
    if (runner.playing || dragging || askUp()) return;
    me.setPose('wave');
    me.setMood('happy', 1.5);
    hop();
    setTimeout(() => { if (me.pose === 'wave') me.setPose('stand'); }, 1500);
  } else if (cmd === 'aha') { // a good moment: face lights up (mood only while a lesson plays)
    me.setMood('aha', 1.8);
    hop();
  } else if (cmd.startsWith('speed:')) stage.clock.speed = Number(cmd.slice(6)) || 1;
  else if (cmd === 'settings') { chat.hide(); closeAsk({ keepFocus: true }); settingsPanel.toggle(); }
  else if (cmd.startsWith('pictures:')) setPictures(cmd === 'pictures:on');
  else if (cmd.startsWith('voice:')) voice.setOn(cmd === 'voice:on');
  else if (cmd.startsWith('voicename:')) voice.setMe(cmd.slice(10));
  else if (cmd.startsWith('idle:')) idle.setMode(cmd.slice(5));
  else if (cmd.startsWith('size:')) setSize(Number(cmd.slice(5)));
});

// Dev: SHOT_SCREEN="question" SHOT_CIRCLE="x,y,w,h" (overlay px) npm run shot → as if the user
// had circled that part of the real screen and asked (real tokens).
if (SHOT_MODE && params.has('screenask') && params.get('circle')) setTimeout(async () => {
  const q = params.get('screenask') || '';
  const c = params.get('circle')?.split(',').map(Number);
  const r = await grabScreen();
  console.log('screen capture', JSON.stringify(r));
  if (!r.ok) return;
  let area;
  if (c?.length === 4 && c.every(Number.isFinite)) {
    area = { x: c[0], y: c[1], w: c[2], h: c[3] };
    const n = 24, loop = Array.from({ length: n + 1 }, (_, i) => [area.x + area.w / 2 + Math.cos(i / n * 6.283) * area.w / 2, area.y + area.h / 2 + Math.sin(i / n * 6.283) * area.h / 2]);
    stage.addProp(new ScreenMark({ id: 'circ', stage, rect: area, style: 'loop', loop })).glow(3000);
  }
  sendExplain({ question: q, screen: { area } });
}, 1500);

// Test runs (tools/test-scenarios.js): SHOT_SEQ = a JSON list of steps played like a user would,
// one after another. Circles are fractions of the screen; `screen` names a fixture picture.
//   { "ask": "q", "circle": [fx, fy, fw, fh], "screen": "coding-problem" }   circle (optional), type, Enter
//   { "wait": "end" } | { "wait": ms }      until the lesson has played to the end / a pause
//   { "click": [fx, fy] }                   a click on the screen (not on the stickman)
//   { "tap": true }                         a tap on the stickman
//   { "key": "Escape" }
async function typeAndSubmit(q) {
  if (runner.playing) { chat.askDuringLesson(); await sleep(200); chat.type(q); await sleep(300); chat.submit(); return; }
  if (!chat.isOpen()) await openAsk();
  for (let i = 1; i <= q.length; i++) {
    chat.type(q.slice(0, i));
    await sleep(12);
  }
  await sleep(300);
  chat.submit();
}
async function waitLessonEnd() {
  const t0 = performance.now();
  while (!runner.playing && performance.now() - t0 < 60000) await sleep(200);
  while (runner.playing && performance.now() - t0 < 400000) await sleep(300);
  await sleep(1200);
}
function fakePointer(type, x, y) {
  canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, bubbles: true }));
}
async function runSeq(steps) {
  for (const [i, st] of steps.entries()) {
    console.log(`[seq] ${JSON.stringify({ i, ...st })}`);
    if (st.ask != null) {
      if (st.circle) {
        if (runner.playing) await stopEverything();
        const [fx, fy, fw, fh] = st.circle;
        const area = { x: fx * innerWidth, y: fy * innerHeight, w: fw * innerWidth, h: fh * innerHeight };
        const r = await grabScreen(st.screen || null);
        if (!r.ok) { console.log('[seq] screen failed', JSON.stringify(r)); continue; }
        const n = 28, loop = Array.from({ length: n + 1 }, (_, k) => [area.x + area.w / 2 + Math.cos(k / n * 6.283) * area.w / 2, area.y + area.h / 2 + Math.sin(k / n * 6.283) * area.h / 2]);
        stage.addProp(new ScreenMark({ id: 'circ', stage, rect: area, style: 'loop', loop })).glow(3000);
        await openAsk({ area });
      }
      await typeAndSubmit(st.ask);
    } else if (st.wait === 'end') await waitLessonEnd();
    else if (typeof st.wait === 'number') await sleep(st.wait);
    else if (st.click) {
      const x = st.click[0] * innerWidth, y = st.click[1] * innerHeight;
      fakePointer('pointerdown', x, y); await sleep(60); fakePointer('pointerup', x, y);
    } else if (st.tap) {
      const [hx, hy] = me.headPoint();
      const x = hx * stage.s + stage.ox, y = hy * stage.s + stage.oy + 20;
      fakePointer('pointerdown', x, y); await sleep(60); fakePointer('pointerup', x, y);
    } else if (st.key) window.dispatchEvent(new KeyboardEvent('keydown', { key: st.key }));
    await sleep(300);
  }
  console.log('[seq] done');
}
if (SHOT_MODE && params.get('seq')) setTimeout(() => {
  let steps = [];
  try { steps = JSON.parse(params.get('seq')); } catch (err) { console.log('[seq] bad JSON', err.message); }
  runSeq(steps);
}, 1500);

// Dev: SHOT_SETTINGS=1 npm run shot → opens the settings panel (for frame captures).
if (SHOT_MODE && params.get('settings') === 'gear') setTimeout(async () => { await openAsk(); setTimeout(() => document.querySelector('#chat [data-act="settings"]').click(), 900); }, 700); // SHOT_SETTINGS=gear: the real gear click from the chat
else if (SHOT_MODE && params.get('settings')) setTimeout(async () => { await settingsPanel.open(); if (params.get('settings') === 'fun') document.querySelector('#settings details.fun')?.setAttribute('open', ''); if (params.get('settings').startsWith('tab:')) document.querySelector(`#settings [data-tab="${params.get('settings').slice(4)}"]`)?.click(); if (params.get('settings') === 'voice') setTimeout(() => document.querySelector('#settings [data-val="am_puck"]')?.click(), 2500); }, 700); // SHOT_SETTINGS=1|fun|voice (voice: clicks Puck, hear the sample)
// SHOT_BOARD_MOVE=1: 9 s into the lesson, drag the board's handle up-left, then its bottom-right
// corner smaller, then press ↺ at 21 s (real pointer events on the handles).
if (SHOT_MODE && params.get('boardmove')) {
  const fire = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1 }));
  const drag = async (el, dx, dy) => {
    const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    fire(el, 'pointerdown', x, y);
    for (let i = 1; i <= 10; i++) { fire(el, 'pointermove', x + dx * i / 10, y + dy * i / 10); await sleep(40); }
    fire(el, 'pointerup', x + dx, y + dy);
  };
  setTimeout(async () => {
    const g = document.querySelector('.board-grip');
    console.log('[boardmove] before', JSON.stringify(stage.boardRect()), 'grip shown', !g.hidden, 'W', stage.W, 'H', stage.H, 'base', stage.baseBs, 'bs', stage.bs, 'user', JSON.stringify(stage.userBoard), 'place', JSON.stringify(stage.boardPlace), 'left', stage.boardLeft);
    await drag(g, -innerWidth * 0.35, -innerHeight * 0.25);
    console.log('[boardmove] moved', JSON.stringify(stage.boardRect()));
    await sleep(3000);
    await drag(document.querySelector('.board-corner.se'), -innerWidth * 0.15, -innerHeight * 0.1);
    console.log('[boardmove] resized', JSON.stringify(stage.boardRect()), JSON.stringify(stage.userBoard));
    await sleep(9000);
    document.querySelector('.board-grip .g-reset').click();
    console.log('[boardmove] reset', JSON.stringify(stage.boardRect()));
  }, 9000);
}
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
      chat.type(q.slice(0, i));
      await new Promise((r) => setTimeout(r, 35));
    }
    await new Promise((r) => setTimeout(r, 500));
    chat.submit();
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

if (SHOT_MODE && params.get('script')) setTimeout(() => {
  // SHOT_CIRCLE="x,y,w,h" with SHOT_SCRIPT: replay a circle lesson as if that part had been
  // circled (screenshot px = overlay px, no Claude call).
  const c = params.get('circle')?.split(',').map(Number);
  if (c?.length === 4 && c.every(Number.isFinite)) {
    const area = { x: c[0], y: c[1], w: c[2], h: c[3] };
    const n = 24, loop = Array.from({ length: n + 1 }, (_, i) => [area.x + area.w / 2 + Math.cos(i / n * 6.283) * area.w / 2, area.y + area.h / 2 + Math.sin(i / n * 6.283) * area.h / 2]);
    stage.addProp(new ScreenMark({ id: 'circ', stage, rect: area, style: 'loop', loop }));
    runner.nextScreenMap = { ...area, sentW: area.w, sentH: area.h };
  }
  runner.nextAnswer = params.get('answer') || 'auto'; // SHOT_ANSWER=board replays the old way
  window.playText(params.get('script'));
}, 600);

// Dev: SHOT_DRAG=turn3d with SHOT_SCRIPT (a lesson with a molecule): 9 s in, drag the first 3D card
// to the left and down, as a learner would to look at it from another side.
if (SHOT_MODE && params.get('drag') === 'turn3d') setTimeout(async () => {
  const card = [...stage.props.values()].find((p) => p.kind === 'card3d');
  if (!card) { console.warn('turn3d: no 3D card'); return; }
  const b = card.bounds();
  let x = (b.x + b.w / 2) * stage.s + stage.ox, y = (b.y + b.h / 2) * stage.s + stage.oy;
  const ev = (type) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, bubbles: true }));
  const before = card.yaw;
  ev('pointerdown');
  for (let i = 0; i < 30; i++) { x -= 6; y += 2; ev('pointermove'); await sleep(30); }
  ev('pointerup');
  console.log(`[turn3d] yaw ${before.toFixed(2)} -> ${card.yaw.toFixed(2)}, spin ${card.spin}, dragging ${card.dragging}`);
}, 9000);

// Dev: SHOT_DRAG=zoom3d with SHOT_SCRIPT (a lesson with a 3D model): 9 s in, eight wheel notches
// in over the first 3D model, a little right of and above its middle (as a learner zooming
// toward a part); then its zoom is logged every 4 s while the lesson goes on (shows, cut, run,
// view, explode, titles must not change it); after the lesson (the model left up) it is logged
// again, then eight notches out bring it back to 1. Lines: [zoom3d] … (D-021).
if (SHOT_MODE && params.get('drag') === 'zoom3d') setTimeout(async () => {
  const card = [...stage.props.values()].find((p) => p.kind === 'card3d');
  if (!card) { console.warn('zoom3d: no 3D card'); return; }
  const state = (tag) => console.log(`[zoom3d] ${tag}: mag ${card.mag.toFixed(2)} (to ${card.magTo.toFixed(2)}), view ${Math.round(card.vw)}x${Math.round(card.vh)} off ${card.viewOff.map((v) => Math.round(v)).join(',')}, pan ${card.pan.map((v) => v.toFixed(2)).join(',')}, cut ${card.cut}, explode ${card.explodeTo}, flow ${!!card.flow}, yaw ${card.yaw.toFixed(2)}, pinned ${card.pinned}, playing ${runner.playing}`);
  const wheel = async (dy) => {
    const b = card.drawnBounds();
    const x = (b.x + b.w * 0.62) * stage.s + stage.ox, y = (b.y + b.h * 0.42) * stage.s + stage.oy;
    for (let i = 0; i < 8; i++) { canvas.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: dy, deltaMode: 0, bubbles: true, cancelable: true })); await sleep(70); }
    await sleep(1200);
  };
  state('before');
  await wheel(-100);
  state('zoomed in');
  while (runner.playing) { await sleep(4000); state('during lesson'); }
  await sleep(3000);
  state('after lesson');
  await wheel(100);
  state('zoomed out');
}, 9000);

// Dev: SHOT_DRAG=1 npm run shot → drags the stickman, drops it, plays the DNS demo
// (it runs onto the board and back to the corner).
if (SHOT_MODE && params.get('drag') && !['turn3d', 'zoom3d'].includes(params.get('drag'))) {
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
    console.log('[place] dropped at', Math.round(me.x), Math.round(me.y), '- busy with:', idle.acting || 'nothing'); // 'friend' = a game with the friend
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

if (SHOT_MODE && !params.has('explain') && !params.has('ask') && !params.has('seq') && !params.has('screenask') && !params.has('script') && !params.has('drag') && !params.has('eyes') && !params.has('settings') && !params.has('lessons') && !params.has('idleshow') && !params.has('moves') && !params.has('games') && !params.has('windows')) {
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
  for (const l of mergeCodeBlocks(text.split('\n'))) { const it = parseLine(l); if (it) q.push(it); }
  q.end();
  return lessonControls.playStream(q);
};
