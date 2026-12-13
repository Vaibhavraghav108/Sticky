// Wires the stage, the main stickman, mouse interaction, the AI brain, and menu commands.
//
//   left-click the stickman   → explain the selected text (Linux) / copied text (Mac, Windows)
//                               click again while it plays → stop
//   drop a file / link / text on the stickman → explain that
//   drag the stickman          → pick it up by the head and move it
//   right-click                → menu (explain a file, quality, demos, stop, speed, quit)
//   Ctrl+Alt+E                 → explain the selection without clicking
//   Ctrl+Alt+Q                 → quit

import { createChat } from './chat.js';
import { createPins } from './pins.js';
import { Stage } from './engine/stage.js';
import { Stickman } from './engine/stickman.js';
import { ScreenRunner, ScreenMark, PICTURE_CSS, CODE_CSS, mergeCodeBlocks } from './screen.js';
import { animateQuestion, showMeQuestion } from './notes.js';
import { patchLayout, patchGain, GAP } from './card-layout.js';
import { PictureCard, PIC_CARD_CSS } from './picture-card.js';
import { parseLine, StepQueue } from './engine/lineformat.js';
import { DEMOS, TEXT_DEMOS } from './demos.js';
import { setPictures } from './engine/iconlib.js';
import { createLessonControls } from './lesson-controls.js';
import { createSettings, applyTheme } from './settings.js';
import { createLessons } from './lessons.js';
import { Idle } from './idle.js';
import { loadMoves, findMove, playMove } from './engine/moves.js';
import { throwMe, releaseVelocity, isFlying, THROW_SPEED } from './throw.js';
import { startOverlapCheck } from './overlapcheck.js';
import { createBoardHandles } from './boardhandles.js';
import { createPartMenu } from './partmenu.js';
import { createTalk } from './talk.js';
import { createGlide } from './glide.js';
import { createGuide, wantsGuide, guideCommand, vagueGuide } from './guide.js';

const overlay = window.overlay || {
  setHitRects() {}, setInteractive() {}, holdPointer() {}, showMenu() {}, onCommand() {}, explain() {}, cancel() {}, onBrain() {},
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
if (params.get('debug') === '1') window.__sticky = { me, stage, get runner() { return runner; }, closeAsk: () => closeAsk(), chat: () => chat.debug(),
  // tools/test-stickman-place.js: start a guide, or an unseen circled part, without the mouse.
  get guide() { return guide; }, interactive: (x, y) => isInteractive(x, y), circ: (rect) => { stage.addProp(new ScreenMark({ id: 'circ', stage, rect, style: 'glide' })); },
  // The old ask box's test hook, answered from the chat (tools/test-ui-scenarios.js, test-mac-selection.js).
  state: () => { const d = chat.debug(); return { askOpen: chat.isOpen(), askPending: !!d.pending, askSelection: d.selection || '', askSource: /^with copied/.test(d.source) ? 'copied' : 'selected', askTimes: {}, chip: d.source || '' }; } };
me.facing = me.facingVis = -1;
// Pictures Claude draws itself live in a DOM layer over the canvas (renderer/screen.js).
const picStyle = document.createElement('style');
picStyle.textContent = PICTURE_CSS + CODE_CSS + PIC_CARD_CSS;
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
const settingsPanel = createSettings({ overlay, stage, me, isBusy: () => runner.playing || askUp() });
// Hold-to-talk (setting `talk`, renderer/talk.js): a question asked out loud. With the chat
// open for writing the words go into it (to edit or send); during a lesson they are answered as a detour and
// the lesson goes on (askAside); otherwise they are asked like a typed question.
// Glide to ask (renderer/glide.js, docs/working/glide-ask.md): moving the cursor while the key is
// held draws a glowing trail; on release the glided part of the screen goes with the question,
// like a Circle crop, and no outline is left on screen. Registered before createTalk so it sees
// whether this press starts listening (listeners run in the order they were added).
// Guidance (renderer/guide.js, D-030): "how do I…" one step at a time in one shared window.
const guide = createGuide({ overlay, stage, runner, me, ScreenMark, parseLine, StepQueue, onEnd: () => { stage.props.delete('circ'); } });
const glide = createGlide({ overlay });
let glidePending = null; // { area, trail, at, shot: Promise } from the key going up until the question is known
overlay.onTalk?.((what) => {
  if (what === 'down') { if (talk.canListen()) glide.start(); return; }
  const g = glide.stop();
  if (!g) return;
  if (glidePending) overlay.dropScreen?.();
  // The screen is taken now, after the glide: the overlay hides for it (grabScreen), so neither
  // the stickman nor the trail is in the picture.
  glidePending = { ...g, at: Date.now(), shot: grabScreen() };
  if (!SHOT_MODE) overlay.prewarm?.('screen'); // start Claude while the words are worked out
});
// During a guide clicks go through him, his bubbles and the light to the app being used: he stands
// right by the thing to tap (I-257). The answer card and the guide's badge still take theirs.
stage.clickThrough = () => guide.active();
const talk = createTalk({ overlay, stage, me, shouldPause: () => runner.playing && !guide.active(), onHeard: heardQuestion, onMiss: glideMiss });
talk.setOn(params.get('talk') === '1');
overlay.getSettings?.().then((s) => talk.setStatus(s?.talkStatus)).catch(() => {});
// Idle life (renderer/idle.js): small cute acts when nobody needs it, sleeps after a while.
// Dev: SHOT_IDLE=1 plays every act once; SHOT_HOUR=8 pretends it's 8 in the morning.
const idle = new Idle({
  stage, me, runner,
  mode: params.get('idle') || (SHOT_MODE ? 'still' : 'lively'), // captures: no surprise acts
  hour: params.get('hour') != null ? Number(params.get('hour')) : null,
  canAct: () => !runner.playing && !askUp() && !dragging && !press && !isFlying(me) && !settingsPanel.isOpen()
    && !lessonsPanel.isOpen() && !memChips.size
    && !me.bubble && (!me.moving || !!idle.acting),
});
window.idle = idle; // DevTools

// Size (Settings → Size): the stickman, outside lessons. Grows/shrinks smoothly.
let userSize = Number(params.get('size')) || 1;
function resize(z) {
  const from = me.size;
  if (Math.abs(from - z) < 0.001) return;
  stage.clock.tween(350, (k) => { me.size = from + (z - from) * k; }).then(() => { me.size = z; });
}
function setSize(z) { if (z > 0) { userSize = z; if (!runner.playing) resize(z); } }

// Fun extras (settings panel → "Just for fun"): our colour. All local, 0 tokens.
let fun = {};
try { fun = JSON.parse(params.get('fun') || '{}'); } catch { /* no or bad test value: defaults */ }
function applyFun(s) {
  fun = { ...fun, ...s };
  if (fun.color) me.color = fun.color;
}
me.size = userSize;
applyFun({});
overlay.onSettings?.((s) => applyFun(s));
// 30 fps outside lessons and drags (idle moves look fine; half the CPU).
stage.capFps = () => (runner.playing || dragging || press || isFlying() || askUp() ? 0 : 30);

// The lesson controls are the answer card's step bar (lesson-controls.js binds to #chat).
const lessonControls = createLessonControls({ runner, stage, overlay, stop: stopEverything, notes: runner.notes, onChange: () => chat?.refresh(),
  quiet: () => !!chat?.statusOnly(), // thinking or a drawing being prepared: the card's status row, no step bar (R-4)
  wantLevel: () => (runner.notes.lines.length !== 1) }); // no "right level?" under a one-line answer (R-8)
// "My lessons": watch a past lesson again, free (renderer/lessons.js).
const boardHandles = createBoardHandles({ stage, runner, overlay }); // move / resize the whiteboard
const lessonsPanel = createLessons({ overlay, stage, me, isBusy: () => runner.playing || askUp(), play: (text) => { overlay.cancel(); chat.hide(); closeAsk(); activeId = null; runner.nextAnswer = 'auto'; return window.playText(text); } });

// The one chat surface: first ask, mid-lesson questions and follow-ups (renderer/chat.js, D-027).
// A question is being written (not just a finished answer's bar showing): the stickman stays put.
function askUp() { return chat.composing(); }
// Guidance needs one shared window, built so far only for Linux (the ScreenCast portal,
// brain/windowcast.js); main.js passes guidesupport. Defined before the chat, which shows Guide.
const canGuide = params.get('guidesupport') === '1' || SHOT_MODE;
let chat = null; // made below; the lesson controls ask it to re-render
const pins = createPins(); // Pin it: sticky notes on the desktop (renderer/pins.js)
chat = createChat({
  overlay, runner, stage, canGuide,
  pin: (text, from) => { pins.add(text, { from }); hop(); },
  // "guide me…" typed while (or right after) a lesson plays is guidance too, not a detour.
  askDetour: (q, extra = {}) => {
    if (canGuide && wantsGuide(q) && !extra.screen && !extra.file && !extra.text && !extra.picture) { startGuide(q); return; }
    askDetour(q, extra);
  },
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
    // Guidance: the card's Guide button was on, or an explicit "guide me…" with nothing attached
    // (a screenshot, file or circle means the question is about that, I-244).
    const q = String(data?.question || '');
    if (canGuide && data?.guide) { startGuide(q || 'guide me'); return; }
    if (q && canGuide && wantsGuide(q) && !data.screen && !data.file && !data.text && !data.picture && !data.usePrevious) {
      startGuide(q);
      return;
    }
    sendExplain(data);
  },
  stop: () => stopEverything(),
  // The stickman's small visual link to the composer (the old speech-bubble tail is gone):
  // a think-and-squish when it opens, a nod and a hop when it goes away.
  acknowledge: () => { me.setPose('think'); me.squish(0.5); },
  settle: () => {
    syncEsc(); // the card closed: Esc goes back to the other apps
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
  dropDrawing: () => runner.dropDrawing(), // the card closed: the finished drawing goes too (R-1)
  openSettings: () => settingsPanel.toggle(), // same as menu → Settings…
  // While guiding, what is typed goes to the guide (answered in context), not to a new lesson.
  guiding: () => guide?.goal?.() || '',
  intercept: (q) => {
    if (!guide.active()) return false;
    const cmd = guideCommand(q);
    if (cmd === 'stop') guide.stop();
    else if (cmd === 'next' && q.trim().split(/\s+/).length <= 2) guide.next(); // a bare "done"
    else guide.tell(q);
    return true;
  },
  // Show me (the chip after an answer): the same question drawn; the card keeps its answer text.
  showMe: (q, lines) => {
    if (runner.playing || chat.preparing() || animating) return;
    runner.nextKeepNotes = true;
    console.log(`[showme] ${JSON.stringify(String(q).slice(0, 80))}`);
    sendExplain({ question: showMeQuestion(q, lines), animate: true, shown: q });
  },
  // The learner dragged the card: the stickman runs to its edge (the side with more room) and
  // stays there. Not during a lesson: it has its own places then.
  moved: (r) => {
    if (runner.playing || dragging) return;
    const right = innerWidth - (r.x + r.w) >= r.x;
    const x = right ? r.x + r.w + GAP + 30 : r.x - GAP - 30, y = Math.min(innerHeight - 16, r.y + r.h);
    const to = stage.toStage(Math.max(30, Math.min(innerWidth - 30, x)), y);
    stage.restSpot = to;
    runner.walkTo(me, to, { run: true }).then(() => { me.face(stage.toStage(r.x + r.w / 2, 0)[0]); me.setPose('stand'); });
  },
  picture: {
    active: () => picCard.open,
    rect: () => picCard.rect(),
    thumb: () => picCard.info?.url || '',
    name: () => picCard.name,
    shown: () => picCard.shown,
    toggle: () => { picCard.toggle(); picFrame(); },
    drop: () => dropPicture(),
    fromData: async (url) => showPicture(await overlay.pictureFromData?.(url)),
    fromFile: async (p) => showPicture(await overlay.pictureFromFile?.(p)),
  },
});

chat.setControls(lessonControls);
chat.attachNotes(runner.notes);

// ---- "Show me" on one note (owner 2026-12-10, was "Animate this") ---------------------------------
// A note line's button asks for a short whiteboard lesson about just that idea. Only its words go
// (with its heading and column names): never the screenshot, which stays on this computer. The
// notes and the picture stay as they are; the lesson leaves its answer lines out (screen.js
// animOnly); at the end, on Stop, or on a failure the keyboard goes back to that line's button.
// The buttons show only when no lesson plays (np-playing hides them), so nothing is interrupted.
let animating = null; // { row, t0 }
function animateNote(idea, row) {
  if (animating || runner.playing || chat.preparing()) return; // one at a time
  animating = { row, t0: Date.now() };
  runner.notes.setAnimating(row);
  runner.nextKeepNotes = true;
  const q = animateQuestion(idea);
  console.log(`[animate] ${JSON.stringify(idea).slice(0, 160)}`);
  sendExplain({ question: q, animate: true, shown: `Show me: “${idea.text.slice(0, 60)}${idea.text.length > 60 ? '…' : ''}”` });
}
runner.notes.onAnimate = (idea, row) => animateNote(idea, row);
// Test hook: SHOT_ANIM_CLICK="2@40000,2@41000" focuses the 3rd Animate button at 40 s and presses
// it (the second press checks that repeated clicks start one request). Logs [animate].
if (SHOT_MODE && params.get('animclick')) {
  for (const part of params.get('animclick').split(',')) {
    const [n, at] = part.split('@').map(Number);
    setTimeout(() => {
      const b = document.querySelectorAll('#chat .np-anim')[n];
      console.log(`[animate] press ${n}: ${b ? JSON.stringify(b.closest('tr,p')?.textContent.slice(0, 70)) : 'no button'} playing=${runner.playing} busy=${!!animating}`);
      b?.focus();
      b?.click();
    }, at);
  }
}
setInterval(() => { if (SHOT_MODE && params.get('animclick')) { const f = document.activeElement; if (f?.classList?.contains('np-anim') && f.dataset.logged !== '1') { f.dataset.logged = '1'; console.log(`[animate] focus on ${JSON.stringify(f.closest('tr,p')?.textContent.slice(0, 50))}, scrollTop=${runner.notes.body?.scrollTop}`); } } }, 500);
setInterval(() => {
  if (!animating || Date.now() - animating.t0 < 800) return;
  if (runner.playing || chat.preparing()) return;
  runner.nextKeepNotes = false; // a request that failed before its lesson started
  runner.notes.setAnimating(null);
  animating = null;
}, 300);

// ---- The user's screenshot (picture-card.js, main.js setPicture) -------------------------------
// Held as a thumbnail in the answer card; the full view opens beside the card only when the
// thumbnail is clicked. It used to open by itself when the answer marked it, but over a busy
// screen it looked like a broken copy of the screen (I-243, owner 2026-12-12). Its marks are kept
// and drawn only while it is open (ScreenMark.veiled). While it is shown, an invisible 'circ' mark ('glide' style is never
// drawn) sits at its place, so bubbles and the board keep off it as off a circled part.
const picCard = new PictureCard({ onHide: () => { if (stage.props.get('circ')?.pic) stage.props.delete('circ'); }, cardRect: () => chat.rect() });
setInterval(() => picCard.setAway(stage.backdrop.alpha > 0.05), 200);
// Is this lesson's screen map the screenshot (not a circled part of the real screen)?
function picLesson() {
  const m = runner.screenMap, r = picCard.open ? picCard.rect() : null;
  return !!(m && r && Math.abs(m.x - r.x) < 1 && Math.abs(m.y - r.y) < 1 && Math.abs(m.w - r.w) < 1);
}
stage.onPicture = picLesson;
// Test hook (SHOT_PIC_OPEN=ms): click the card's screenshot thumbnail then, as the learner would.
if (SHOT_MODE && params.get('picopen')) setTimeout(() => { const b = document.querySelector('#chat [data-act="picture"]'); console.log(`[picopen] ${b && !b.hidden ? 'clicked' : 'no thumbnail'}`); b?.click(); }, Number(params.get('picopen')));
stage.pictureClosed = () => !picCard.visibleRect();
function picFrame() {
  const r = picCard.visibleRect();
  const c = stage.props.get('circ');
  if (!r) { if (c?.pic) stage.props.delete('circ'); return; }
  if (c?.pic && c.rect.x === r.x && c.rect.y === r.y && c.rect.w === r.w) return;
  stage.props.delete('circ');
  stage.addProp(new ScreenMark({ id: 'circ', stage, rect: r, style: 'glide' })).pic = true;
}
function showPicture(info) {
  if (!info) { runner.remark("I couldn't open that picture."); return; }
  picCard.show(info);
  picFrame();
}
function dropPicture() {
  picCard.hide();
  overlay.dropPicture?.();
  if (stage.props.get('circ')?.pic) stage.props.delete('circ');
}
// A new screenshot in the Screenshots folder: hold it in the card and open the card to ask about it.
overlay.onPicture?.(async (info) => {
  if (glide.busy() || circling) return;
  if (runner.playing) await stopEverything(); // a new screenshot means a new question
  showPicture(info); // before opening: the card then reads no selected text, the picture is the source
  await openAsk({ picture: true });
});
// Drawing on demand (answer-card.md): a kit lesson's patch beside the card, the board beside it.
runner.patchHost = ({ big = false, avoid = [] } = {}) => patchLayout({ W: innerWidth, H: innerHeight, card: chat.rect(), big, avoid: [...avoid, picCard.visibleRect()].filter(Boolean) });
// ⤢ Bigger is offered only when it grows the patch by 20 % or more (R-9).
runner.patchGrows = () => patchGain({ W: innerWidth, H: innerHeight, card: chat.rect(), avoid: [picCard.visibleRect()].filter(Boolean) }) >= 1.2;
// The board keeps off the card's whole column: the card grows upward as the answer comes in.
runner.avoidRect = () => { const r = chat.rect(); return { x: r.x - 8, y: 0, w: r.w + 16, h: innerHeight }; };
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
// Kit lessons (D-032 step 3): a broken one (ScreenRunner.breakKit) or one with no kit steps at
// all is played again by the engine: main.js drops it from the cache and asks the same question
// with noKit. Once per lesson.
let lessonKit = false, lessonQuick = false, kitLines = 0, fellBackFor = null, replacedByFallback = false;
function kitFallback(why) {
  // A kit drawing that breaks is no longer redone as an engine lesson on the big whiteboard
  // (owner 2026-12-11, I-238: "smaller one is ok"): the runner gives the drawing up and the
  // written answer stays. Only the Low trial's silent start (STICKY_KIT_LOW, I-159) still falls back.
  if (why !== 'slow start') return false;
  if (!lessonKit || fellBackFor === activeId) return false; // nothing to fall back to: the runner gives the drawing up (N-1)
  fellBackFor = activeId;
  replacedByFallback = runner.playing; // its end must not mark the engine's lesson as stopped
  console.warn('[kit] fallback to the engine:', why);
  overlay.kitFailed?.({ id: activeId, why: String(why).slice(0, 80) });
  return true;
}
runner.onKitBroken = (why) => kitFallback(why);
if (SHOT_MODE && params.get('kitbreak')) runner.shotKitBreak = params.get('kitbreak'); // SHOT_KIT_BREAK=stuck|error
// Dev: a SHOT_SCRIPT with kit blocks replays as a kit lesson: its SHOT_PICS pictures (sent at
// page load, before the script starts) go to K.photo, not to engine picture cards.
if (SHOT_MODE && /^\s*(kit\b|\{"do":"kit")/m.test(params.get('script') || '')) { runner.kitLesson = true; runner.kitPhotos = new Map(); runner.kitPhotosEnded = false; }
overlay.onBrain((ev) => {
  if (ev.type === 'memory') { showMemoryChip(ev.change); return; }
  // Screen mode: where the screenshot Claude sees sits on the overlay (sent just before 'start').
  if (ev.type === 'screenmap') { runner.nextScreenMap = ev.map; return; }
  // Circle it failed before a lesson started: say so and drop the glowing circle.
  if (ev.type === 'screen-error') { chat.failed(); syncEsc(); const c = stage.props.get('circ'); if (c && !runner.playing) runner.fadeRemove(c, 250); runner.remark(ev.message || "I couldn't read that part of the screen."); return; }
  if (ev.type === 'memoryUndone') { markChipUndone(ev.id); return; }
  if (ev.type === 'thread') { chat.recorded(); return; }
  if (ev.type === 'start') {
    activeId = ev.id;
    lessonKit = !!ev.kit;
    lessonQuick = ev.answer === 'quick';
    kitLines = 0;
    runner.kitSkipped = 0;
    runner.kitLesson = lessonKit;
    runner.kitPhotos = new Map(); // here, not at the lesson's start: a cached lesson's pictures come at once
    runner.kitSvgAll = []; // the illustrator's parts, kept for Back's rebuild (I-168)
    runner.kitPhotosEnded = false;
    runner.kitSvgQueue = [];
    runner.kitModels = new Map();
    runner.kitMaking = new Map();
    chat.started({ kit: lessonKit, qtype: ev.qtype });
    queue?.end();
    queue = new StepQueue();
    runner.nextLive = true; // picture parts may stream in for this lesson
    runner.newPictureStream();
    runner.nextAnswer = ev.answer || 'board'; // quick answer next to the stickman, or the whiteboard
    lessonControls.playStream(queue, { feedback: true });
    return;
  }
  // Dev (SHOT_PICS): pre-made picture events for the canned lesson about to play.
  if (ev.type === 'pic' && SHOT_MODE && ev.shot) { if (runner.kitLesson && !ev.m3d) { runner.kitPicture(ev); return; } if (params.get('answer') === 'quick' && !ev.m3d) { if (ev.photo) chat.photo({ src: ev.photo, credit: ev.credit }); return; } runner.nextLive = true; runner.onPicture(ev); return; }
  // A written answer's real photo (brain/photo.js) goes in the answer card, above the answer.
  // A written answer's photo goes into the card; its 3D model's parts (ev.m3d) still go to the 3D
  // card beside the stickman: they were dropped here, so a quick 3D answer never showed its model (I-237).
  if (ev.type === 'pic') { if (ev.id === activeId) { if (lessonKit && !ev.m3d) runner.kitPicture(ev); else if (lessonQuick && !ev.m3d) { if (ev.photo) chat.photo({ src: ev.photo, credit: ev.credit }); } else runner.onPicture(ev); } return; }
  if (ev.id !== activeId || !queue) return;
  if (ev.type === 'recipes') { runner.addRecipes(ev.text); return; } // a move Claude defined in this lesson
  if (ev.type === 'kithead') { if (lessonKit) runner.kitHead(ev); return; } // open the kit card early
  if (ev.type === 'kitslow') { if (lessonKit && !kitLines) kitFallback('slow start'); return; } // Low kit lesson still silent (I-159)
  if (ev.type === 'line') {
    const item = parseLine(ev.line);
    if (item) { chat.line(); queue.push(item); if (item.step?.do === 'kit') kitLines++; runner.flushNotes?.(); }
    else { console.warn('skipped line:', ev.line); if (lessonKit) runner.kitSkipped = (runner.kitSkipped || 0) + 1; } // a kit lesson that lost lines is not kept (R-3)
  } else if (ev.type === 'end') {
    if (lessonKit && !kitLines) kitFallback('no kit steps'); // Claude wrote none it could use
    if (lessonKit) runner.kitPhotosDone();
    if (playingLesson?.id === ev.id) playingLesson.ended = true;
    chat.ended();
    queue.end();
  } else if (ev.type === 'error') {
    chat.failed(ev.message);
    syncEsc();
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
  if (ev.type === 'thread') { chat.recorded(); return; }
  if (!partQueue) return;
  if (ev.type === 'line') { const item = parseLine(ev.line); if (item) partQueue.push(item); }
  else if (ev.type === 'end') partQueue.end();
  else if (ev.type === 'error') partQueue.end(ev.message || 'Something went wrong.');
});
// A question typed while a lesson plays: it detours at the next step, then the lesson goes on.
function askDetour(question, extra = {}) {
  if (question && !vagueGuide(question)) lastAsked = String(question);
  closePartMenu();
  partQueue?.end();
  const q = new StepQueue();
  const next = q.next.bind(q);
  q.next = () => { chat.detourStarted(); return next().then((item) => { if (!item) chat.detourEnded(); return item; }); };
  partQueue = q;
  // Owner, 2026-12-09: a small question gets a short written answer (a sticky note, from Haiku);
  // one that asks to be shown ("show me how", "how does", "draw") gets a short lesson on the board.
  // Either way the lesson goes on from where it was.
  const answer = runner.onScreen ? 'quick' : extra.answer || (SHOW_WORDS.test(String(question || '')) ? 'board' : 'quick');
  overlay.explainAsk?.({ question, ...extra, answer });
  runner.requestPart('explain', 'ask', q);
}
const SHOW_WORDS = /\b(show( me)?|draw|sketch|visuali[sz]e|diagram|picture|animate|demonstrate|walk me through|step[- ]by[- ]step|how (does|do|is|are|would|can|could)|explain (it|this|that) again|don'?t (get|understand)|not clear)\b/i;
// "Didn't get it" on the lesson controls: the step on screen again, simpler, as a short detour.
window.addEventListener('sticky:didnt-get-it', () => {
  const st = runner.kitSteps?.[runner.kitAt];
  if (!runner.playing || !st) return;
  askDetour(`I did not understand this step of the lesson: "${st.caption}". Explain just that step again, more simply, with one small concrete example, then lead back to the lesson.`, { answer: 'board' });
});
// Every new question goes through here, so the chat bar knows what it is answering.
// The last thing asked, so a bare "guide me" after it guides toward it.
let lastAsked = '';
function sendExplain(data) {
  if (data?.question && !vagueGuide(data.question)) lastAsked = String(data.question);
  chat.sent(data);
  syncEsc();
  runner.nextScreenMap = null; // one left by a request that failed; this one sends its own, if any
  overlay.explain(data);
}
// Esc is a global key only while something of ours is under way: a lesson playing, or an answer
// still being written (the stickman "starting the lesson"). Before, it was armed only once the
// lesson played, so Esc during the wait did nothing (owner, 2026-12-07). The rest of the time Esc
// belongs to the user's other apps.
// Since I-235 it also stays armed for ESC_GRACE_MS after the answer ends while the card is still
// open, so one Esc closes a finished answer too (the overlay rarely has the keyboard; before, Esc
// after the lesson did nothing). Not longer: a card left open must not take Esc from other apps.
const ESC_GRACE_MS = 60000;
let escArmed = false, escWasBusy = false, escGraceUntil = 0, escGraceTimer = 0;
function syncEsc() {
  const busy = !!(runner.playing || chat.preparing());
  if (escWasBusy && !busy) escGraceUntil = Date.now() + ESC_GRACE_MS;
  escWasBusy = busy;
  const grace = !busy && chat.isOpen() && Date.now() < escGraceUntil;
  const on = busy || grace;
  if (on !== escArmed) { escArmed = on; overlay.lessonPlaying(on); }
  clearTimeout(escGraceTimer);
  if (grace) escGraceTimer = setTimeout(syncEsc, escGraceUntil - Date.now() + 50);
}
// Esc closes one layer per press (owner 2026-12-12, I-241; was one press for all, I-235):
//   1. a small layer on top (the part menu, the history drawer);
//   2. what plays: the answer being written, the drawing or board, the guidance (stopped; the card
//      stays with the written answer), or a finished drawing kept in its patch;
//   3. the card.
// The second press reaches Sticky because the global Esc stays armed while the card is open after
// an answer (syncEsc's grace); I-235's old fault was that it was released when the lesson stopped.
// The same press can arrive twice (the window's keydown and the global key or portal): presses
// closer than ESC_SAME_MS count once, or one press would close two layers.
const ESC_SAME_MS = 250;
let lastEscAt = 0;
async function escapeAll() {
  if (Date.now() - lastEscAt < ESC_SAME_MS) return;
  lastEscAt = Date.now();
  if (partMenu.isOpen()) { closePartMenu(); return; }
  if (chat.closeLayer()) return;
  if (busyForEsc() || guide.active()) { await stopEverything(); return; }
  if (runner.keptDrawing) { await runner.dropDrawing(); syncEsc(); return; }
  if (chat.isOpen()) chat.hide(false, { clear: true });
  escGraceUntil = 0;
  syncEsc();
}
const busyForEsc = () => runner.playing || chat.preparing();
// Test hook (SHOT_PART="again:fmap@9000"): pick a part at that time, as if tapped.
if (params.get('part')) {
  const m = params.get('part').match(/^(again|explain):([\w-]+)@(\d+)$/);
  if (m) setTimeout(() => { const t = stage.get(m[2]); console.log(`[part] ${m[1]} ${m[2]} ${t ? 'found' : 'missing'}`); if (t) startPart(m[1], t); }, Number(m[3]));
}

// --- a question asked out loud (hold-to-talk) ------------------------------------------
let asideQuestion = null; // the spoken question whose detour is waiting to play
function heardQuestion(text) {
  // While guiding: "done"/"next" moves on, "stop" ends it, anything else ends it and is asked.
  // While guiding, everything said goes to the guide ("okay I typed it, now what?"), answered
  // in context where the stickman is; only "stop" ends it (owner, 2026-12-07).
  if (guide.active()) {
    takeGlide();
    const cmd = guideCommand(text);
    if (cmd === 'stop') { guide.stop(); return; }
    if (cmd === 'next' && text.trim().split(/\s+/).length <= 2) { guide.next(); return; } // a bare "done"
    guide.tell(text);
    return;
  }
  const g = takeGlide();
  if (canGuide && wantsGuide(text)) { startGuide(text, g); return; }
  if (g) { askGlide(g, text); return; }
  // The chat is open for writing: the words go into it, to edit or send.
  if (chat.composing()) {
    const draft = chat.draft();
    chat.type(draft ? `${draft} ${text}` : text);
    return;
  }
  idle.interrupt();
  if (runner.playing && askAside(text)) return;
  // Take the keyboard, as askGlide does: with another app focused, Esc never reached the lesson
  // on GNOME Wayland (I-14).
  overlay.focusWindow?.();
  sendExplain({ question: text }); // through the chat, so its bar knows what it is answering
}
// "How do I…": guide in the window the user shares. A glide's screenshot (taken on release) is
// reused to find that window; otherwise one is taken now (the overlay hides for it).
// Guidance needs one shared window, built so far only for Linux (the ScreenCast portal,
// brain/windowcast.js). Elsewhere (macOS, Windows) a "how do I…" is answered as an ordinary
// question, as before, instead of failing (main.js passes guidesupport).
async function startGuide(goal, g = null) {
  // A bare "guide me" guides toward what was asked just before ("how do I search on Instagram",
  // then "guide me"); with nothing before it, the guide's first reply asks what they want.
  if (vagueGuide(goal) && lastAsked) goal = `${lastAsked} (they said: ${goal})`;
  else lastAsked = String(goal);
  idle.interrupt();
  if (runner.playing) await stopEverything();
  chat.hide?.();
  const r = g ? await g.shot : await grabScreen();
  if (!r?.ok) { runner.remark(`I couldn't see your screen (${String(r?.error || '').slice(0, 60)}).`); return; }
  overlay.focusWindow?.(); // Esc reaches the overlay only while it has the keyboard (I-14, I-142)
  console.log(`[guide] goal ${JSON.stringify(goal)}`);
  guide.start(goal);
}
// A glide waiting for its question (a stale one, from a hold whose words never came, is dropped).
function takeGlide() {
  const g = glidePending;
  glidePending = null;
  if (g && Date.now() - g.at < 45000) return g;
  if (g) overlay.dropScreen?.();
  return null;
}
// Nothing was said (or it was not understood) but the cursor glided: explain the glided part.
function glideMiss() {
  const g = takeGlide();
  if (!g) return false;
  askGlide(g, '');
  return true;
}
async function askGlide(g, text) {
  const r = await g.shot;
  if (!r?.ok) { runner.remark(`I couldn't see your screen (${String(r?.error || '').slice(0, 60)}).`); return; }
  idle.interrupt();
  if (runner.playing) await stopEverything();
  closePartMenu();
  partQueue?.end();
  partQueue = null;
  runner.pendingPart = null;
  overlay.cancelPart?.();
  // The lesson places itself round this invisible mark as round a drawn circle (screen.js 'glide').
  stage.props.delete('circ');
  stage.addProp(new ScreenMark({ id: 'circ', stage, rect: g.area, style: 'glide' }));
  // Take the keyboard, as Circle does when the loop is drawn: with the glided app still focused,
  // Esc never reached the lesson on GNOME Wayland (I-14) and the chat bar took no typing
  // (owner, 2026-12-07).
  overlay.focusWindow?.();
  console.log(`[glide] ask ${JSON.stringify({ area: g.area, words: !!text })}`);
  sendExplain({ question: text, screen: { area: g.area } });
}
// The question plays as a detour at the next step boundary (like "Explain this part"): the
// stickman finishes the sentence it was on while the answer is being written, answers, and the
// lesson goes on where it was.
function askAside(text) {
  closePartMenu();
  const titles = (runner.played || []).filter((st) => st.do === 'title' && st.text).map((st) => String(st.text));
  const lines = (runner.played || []).slice(-20).map((st) => runner.constructor.stepToLine(st)).filter(Boolean);
  partQueue?.end();
  partQueue = new StepQueue();
  if (!runner.requestPart('explain', null, partQueue)) { partQueue = null; return false; }
  asideQuestion = text;
  overlay.askAside?.({ question: text, titles: titles.slice(-6), lines });
  return true;
}

// Esc stops the lesson (main.js holds Esc as a global key only while one plays).
// Tell the main process how each Claude lesson ended (watched to the end, or stopped and how
// far): a kit lesson watched to the end joins the kit library, and a lesson stopped early does
// not count as understood for memory. Demos are not reported.
let playingLesson = null; // { id, ended } of the Claude lesson on stage
runner.onPlaying = (on) => {
  // The broken kit lesson's end (D-032 step 3) comes after the engine's lesson has started
  // streaming: it would set the chat's status to Stopped for the lesson that replaced it.
  if (!on && replacedByFallback) replacedByFallback = false;
  else chat.playing(on);
  syncEsc();
  resize(on ? 1 : userSize); // lessons: normal size on the board (its layout is made for it)
  if (on) { idle.interrupt(); playingLesson = activeId != null ? { id: activeId, ended: false } : null; }
  if (!on && SHOT_MODE) console.log(`[lesson-end] ${JSON.stringify(runner.lastOutcome || {})}`);
  else if (on && SHOT_MODE) console.log('[lesson-start] {}');
  // A question asked in the lesson's last moments, after its last chance to play as a detour:
  // it is asked on its own instead of being lost.
  if (!on && asideQuestion && runner.pendingPart && !runner.lastOutcome?.stopped) {
    const q = asideQuestion;
    runner.pendingPart = null;
    overlay.cancelPart?.();
    partQueue?.end();
    partQueue = null;
    setTimeout(() => overlay.explain({ question: q }), 0);
  }
  if (!on) asideQuestion = null;
  if (!on && playingLesson && runner.lastOutcome) {
    overlay.lessonOutcome?.({ id: playingLesson.id, ended: playingLesson.ended, ...runner.lastOutcome });
    playingLesson = null;
  }
  idle.poke();
};
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!partMenu.isOpen() && !chat.isOpen() && !busyForEsc() && !guide.active()) return;
  e.preventDefault();
  escapeAll();
});

async function stopEverything() {
  if (guide.active()) guide.stop();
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
  syncEsc();
}

// --- mouse --------------------------------------------------------------------
let press = null;
let dragging = false;
let dragTrail = []; // last positions while dragging: a fast release throws it (renderer/throw.js)
let lastWave = 0;
let lastInteractive = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || isFlying() || guide.active()) return; // guiding: the canvas takes no clicks (I-257)
  // Circle it: the screen is dimmed. On macOS/Windows a click on the dimmed screen lifts the dim
  // and the lesson goes on (owner, 2026-12-01: it used to stop the lesson); after that, clicks
  // reach the apps underneath. On Linux clicks off Sticky's things go straight through, dim or
  // not (I-136, main.js), so none arrives here. Esc or a tap on the stickman stops.
  // A tap on a board thing during a lesson: "show me again" / "explain this part" (I-74).
  if (partMenu.isOpen()) { closePartMenu(); return; }
  // A 3D card (a molecule): a drag turns it, during a lesson or after; a tap without moving is a
  // tap on a board thing as usual (part menu).
  if (runner.closePinned3d(e.clientX, e.clientY)) return; // × on a 3D model left up after its lesson
  // Its name pill or the grip beside it: a drag moves the whole model (I-137).
  const grip = !stage.hitActor(me, e.clientX, e.clientY) && runner.card3dGripAt(e.clientX, e.clientY);
  if (grip) {
    const [sx, sy] = stage.toStage(e.clientX, e.clientY);
    moving3d = { card: grip, dx: grip.x - sx, dy: grip.y - sy };
    grip.moving = true;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic test events have no real pointer */ }
    return;
  }
  const card3d = !stage.hitActor(me, e.clientX, e.clientY) && runner.card3dAt(e.clientX, e.clientY);
  if (card3d) {
    turning = { card: card3d, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
    card3d.dragging = true;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic test events have no real pointer */ }
    return;
  }
  if (runner.playing && !runner.inPart && !stage.hitActor(me, e.clientX, e.clientY)) {
    const t = runner.thingAt(e.clientX, e.clientY);
    if (t) { openPartMenu(t, e.clientX, e.clientY); return; }
  }
  if (stage.dim > 0.005 && runner.playing && !stage.hitActor(me, e.clientX, e.clientY)) { runner.liftDim(); return; }
  if (!stage.hitActor(me, e.clientX, e.clientY)) return;
  press = { x: e.clientX, y: e.clientY };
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
      askHint('hover');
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
    // A slow drop: it stands where it was let go, and that's its spot from now on; the card
    // goes back beside it.
    stage.restSpot = [me.x, me.y];
    chat.unpin();
    me.setPose('crouch');
    setTimeout(() => { if (me.pose === 'crouch') me.setPose('stand'); }, 180);
  }
  return wasDrag;
}
canvas.addEventListener('pointercancel', endPress);
// Turning a 3D card (see pointerdown).
let turning = null;
// Moving a 3D model by its name (see pointerdown): where it may go. With the whiteboard up, on
// the board (it is drawn clipped to it); on the bare desktop, anywhere on the screen.
let moving3d = null;
function moveModel(e) {
  const { card, dx, dy } = moving3d;
  const [sx, sy] = stage.toStage(e.clientX, e.clientY);
  let x0, y0, x1, y1;
  if (stage.backdrop.alpha > 0.01) [x0, y0, x1, y1] = [-20, -20, 1020, 620]; // the board clips at -30..1030 x -30..630
  else {
    const m = 8 / stage.s;
    [x0, y0] = stage.toStage(0, 0); [x1, y1] = stage.toStage(innerWidth, innerHeight);
    x0 += m; y0 += m; x1 -= m; y1 -= m;
  }
  // All of what it draws (the model, its part names, its name) stays inside: a name pushed past
  // the board's edge was cut in half.
  const d = card.drawnBounds(), l = card.x - d.x, r = d.x + d.w - card.x, t = card.y - d.y, b = d.y + d.h - card.y;
  const fit = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  card.moveTo(fit(sx + dx, x0 + l, x1 - r), fit(sy + dy, y0 + t, y1 - b));
}
function endMoving() { if (moving3d) { moving3d.card.moving = false; moving3d = null; } }
canvas.addEventListener('pointermove', (e) => {
  if (moving3d) { if (e.buttons & 1) moveModel(e); else endMoving(); return; }
  // A move cursor over the grip and name (the window gets moves there: they are in its click region).
  if (!press && !turning) {
    const want = runner.card3dGripAt(e.clientX, e.clientY) ? 'move' : '';
    if (canvas.style.cursor !== want) canvas.style.cursor = want;
  }
}, true);
canvas.addEventListener('pointerup', endMoving);
canvas.addEventListener('pointercancel', endMoving);
// Linux, dimmed screen: the window takes the mouse only over Sticky's own things (main.js). Any
// press keeps it until the button is up, so a drag that runs off them is not cut short.
let holding = false;
const hold = (on) => { if (on !== holding) { holding = on; overlay.holdPointer(on); } };
window.addEventListener('pointerdown', () => hold(true), true);
window.addEventListener('pointerup', () => hold(false), true);
window.addEventListener('pointercancel', () => hold(false), true);
window.addEventListener('pointermove', (e) => { if (holding && !e.buttons) hold(false); }, true);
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
    if (runner.playing && !runner.inPart) openPartMenu(card, at.x, at.y);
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

// --- Opening and closing the chat (the old ask box was removed in phase 2, D-027) -----
// openAsk / closeAsk route to the one chat surface (renderer/chat.js).
async function openAsk(opts = {}) {
  // The composer starts something new. During a lesson a tap goes to chat.askDuringLesson() instead.
  if (runner.playing) await stopEverything();
  if (settingsPanel.isOpen()) settingsPanel.close();
  // Start Claude now: its ~1 s start-up overlaps the typing (costs nothing if unused).
  if (!SHOT_MODE || params.get('ask')) overlay.prewarm?.(opts.area || opts.picture || picCard.open ? 'screen' : '');
  // (Test mode never attaches the real selection, except SHOT_ASK=__open__ which only opens it.)
  const opened = chat.open({ area: opts.area || null, question: opts.question || '', read: opts.read !== false && !(SHOT_MODE && params.get('ask') !== '__open__') && !opts.area });
  return opened;
}
// The card stands beside the stickman's resting spot (card-layout.js cardSpot), so he goes back
// to that spot whenever the card opens, and again when a lesson ends with the card open (he walks
// about the screen to point at things during it). Owner 2026-12-11: "the chat window should stay
// beside Sticky".
let cardWasOpen = false, wasPlaying = false;
setInterval(() => {
  const open = !!chat.isOpen(), playing = !!runner.playing;
  if (open && (!cardWasOpen || (wasPlaying && !playing))) setTimeout(stepToCard, 250);
  cardWasOpen = open; wasPlaying = playing;
}, 200);
function stepToCard() {
  if (runner.playing || dragging || me.moving || !chat.isOpen()) return;
  const r = chat.rect?.();
  if (!r || !r.w) return;
  const to = stage.restPoint();
  if (Math.hypot((me.x - to[0]) * stage.s, (me.y - to[1]) * stage.s) < 40) return;
  runner.walkTo(me, to, { quick: true }).then(() => { if (!runner.playing) { me.face(stage.toStage(r.x + r.w / 2, 0)[0]); me.setPose('stand'); } });
}
function closeAsk({ keepFocus = false } = {}) { chat.hide(keepFocus); }

let circling = null;    // drawing the loop right now

// The chat, menus and panels are HTML on top of the canvas, so they are part of the click region too.
stage.extraScreenRects = () => {
  if (circling || glide.busy()) return [{ x: 0, y: 0, width: innerWidth, height: innerHeight }];
  return [...chat.rects(), ...pins.rects(), ...picCard.rects(), ...partMenu.rects(), ...settingsPanel.rects(), ...lessonsPanel.rects(), ...memChipRects(), ...runner.pinnedRects(), ...boardHandles.rects(), ...talk.rects(), ...guide.rects()]; // settings panel + memory chips are clickable too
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

// The whiteboard's saved size and place (boardhandles.js); not while it is being dragged. The chat
// reads the other settings (answer mode, model) itself.
function takeSettings(s) {
  if (!s) return;
  runner.waitSteps = s.waitSteps === true; // Settings → Answers → Wait for me (I-234)
  if ('board' in s && !boardHandles.dragging() && JSON.stringify(s.board || null) !== JSON.stringify(stage.userBoard || null)) stage.setUserBoard(s.board);
}
overlay.getSettings?.().then((st) => takeSettings(st?.settings)).catch(() => {});
overlay.onSettings?.((s) => takeSettings(s));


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

// The stack sits above the stickman's head, right-aligned with it (the answer card is beside it).
function placeMem() {
  // Above its head: the answer card stands beside it now.
  const [hx, hy] = me.headPoint();
  const sx = hx * stage.s + stage.ox, sy = hy * stage.s + stage.oy;
  memEl.style.right = `${Math.max(12, window.innerWidth - sx - 40)}px`;
  memEl.style.bottom = `${Math.max(12, window.innerHeight - sy + 36)}px`;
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
  const through = guide.active(); // guiding: only HTML (card, badge, panels) takes clicks (I-257)
  if (!through && stage.dim > 0.005 && runner.playing) return true; // dimmed: a click lifts the dim
  if (press) return true; // mid-press/drag: keep getting mouse events, or the release is lost
  if (moving3d || turning || runner.card3dAt(x, y) || runner.card3dGripAt(x, y)) return true; // 3D cards can be dragged round, lesson or not
  if (chat.contains(x, y)) return true;
  if (pins.contains(x, y)) return true; // Pin it notes: drag, ×
  const pb = document.getElementById('patch-bigger'); // ⤢ in the drawing patch's corner (V-1)
  if (pb && !pb.hidden) { const r = pb.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true; }
  if (partMenu.contains(x, y)) return true;
  if (!through && runner.playing && !runner.inPart && runner.thingAt(x, y)) return true; // board things can be tapped (I-74)
  if (boardHandles.contains(x, y)) return true;
  if (runner.pinnedContains(x, y)) return true; // code cards: Copy, ×
  if (lessonsPanel.contains(x, y)) return true;
  if (settingsPanel.contains(x, y)) return true;
  for (const c of memChips.values()) {
    const r = c.el.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
  }
  if (guide.rects().some((r) => x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height)) return true;
  return !through && (stage.hitActor(me, x, y) || stage.backdrop.alpha > 0.01);
}

// --- menu commands -----------------------------------------------------------
overlay.onCommand(async (cmd) => {
  if (cmd === 'ask') { if (runner.playing) chat.askDuringLesson(); else if (chat.isOpen() && chat.composing()) chat.hide(); else openAsk(); }
  else if (cmd.startsWith('demo:')) { overlay.cancel(); chat.hide(); closeAsk(); activeId = null; playDemo(cmd.slice(5)); }
  else if (cmd === 'replay') lessonControls.replay();
  // Recap (release 0.2.0): asks the question as if typed; the brain adds the week's saved chats.
  else if (cmd === 'recap') { await openAsk({ question: 'What did I learn this week?', read: false }); chat.submitNow(); } // read: false: not about selected text
  else if (cmd === 'lessons') lessonsPanel.toggle();
  else if (cmd === 'circle') startCircle();
  else if (cmd === 'stop') escapeAll(); // global Esc (I-241: one layer per press)
  else if (cmd === 'wave') { // say hello (the About me window opened); never over a lesson
    if (runner.playing || dragging || askUp()) return;
    me.setPose('wave');
    me.setMood('happy', 1.5);
    hop();
    setTimeout(() => { if (me.pose === 'wave') me.setPose('stand'); }, 1500);
  } else if (cmd === 'welcome') welcome(); // onboarding is done: say once how to ask (R-13)
  else if (cmd === 'setup-ai') setupAi(); // no AI can answer yet: Settings → AI (I-248, main.js checkAiSetup)
  // A new version (D-042, main.js initUpdater): said once per version, never over a lesson.
  else if (cmd.startsWith('update-ready:')) runner.remark(`A new version of me (${cmd.slice(13)}) is ready! It installs when you quit.`, 'cheer').catch(() => {});
  else if (cmd.startsWith('whats-new:')) whatsNew(cmd.slice(10)); // first start of a new version (main.js tellWhatsNew)
  else if (cmd.startsWith('update-available:')) runner.remark(`Sticky ${cmd.slice(17)} is out! Get it from my menu.`, 'cheer').catch(() => {});
  else if (cmd === 'aha') { // a good moment: face lights up (mood only while a lesson plays)
    me.setMood('aha', 1.8);
    hop();
  } else if (cmd.startsWith('speed:')) stage.clock.speed = Number(cmd.slice(6)) || 1;
  else if (cmd === 'settings') { chat.hide(); closeAsk({ keepFocus: true }); settingsPanel.toggle(); }
  else if (cmd.startsWith('pictures:')) setPictures(cmd === 'pictures:on');
  else if (cmd.startsWith('talk:')) talk.setOn(cmd === 'talk:on');
  else if (SHOT_MODE && cmd.startsWith('talkpcm:')) { // test runs (SHOT_TALK, main.js): a recording fed in as if heard
    const bytes = Uint8Array.from(atob(cmd.slice(8)), (c) => c.charCodeAt(0));
    const pcm = new Float32Array(bytes.buffer, 0, bytes.length >> 2);
    console.log(`[talk] test: feeding ${(pcm.length / 16000).toFixed(1)} s, lesson ${runner.playing ? 'playing' : 'not playing'}`);
    talk.feed(pcm);
  }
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
else if (SHOT_MODE && params.get('settings')) setTimeout(async () => { await settingsPanel.open(); if (params.get('settings') === 'fun') document.querySelector('#settings details.fun')?.setAttribute('open', ''); if (params.get('settings').startsWith('tab:')) settingsPanel.showTab(params.get('settings').slice(4)); }, 700); // SHOT_SETTINGS=1|fun|tab:<name>
// SHOT_CONTROL="pause@9000,pause@15000,stop@22000": click the lesson bar's real buttons at those
// times (ms after start; Pause toggles Pause/Resume). Logs [control] with the step playing.
if (SHOT_MODE && params.get('control')) {
  for (const part of params.get('control').split(',')) {
    const [act, at] = part.trim().split('@');
    setTimeout(() => {
      const b = document.querySelector(`[data-act="${act}"]`);
      console.log('[control]', act, b && !b.hidden ? 'clicked' : 'no button', 'playing', runner.playing, 'paused', !!stage.clock.paused, 'kit', !!runner.kitCard);
      b?.click();
      setTimeout(() => console.log('[control] after', act, 'playing', runner.playing, 'paused', !!stage.clock.paused, 'kit', !!runner.kitCard), 1500);
    }, Number(at) || 0);
  }
}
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
if (SHOT_MODE && params.get('ask') && params.get('ask') !== '__welcome__') {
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

// First launch, after onboarding (R-13): the empty card opens once with a line on how to ask, and
// the stickman points at it. Never over a lesson or a question being written. SHOT_ASK=__welcome__
// shows it in a capture.
function welcome() {
  if (runner.playing || chat.isOpen() || dragging) return;
  if (!chat.welcome()) return;
  const r = chat.rect();
  const at = stage.toStage(r.x + (r.x > me.x * stage.s + stage.ox ? 0 : r.w), r.y + 40);
  me.face(at[0]);
  runner.do_pose({ who: 'me', pose: 'point', at, ms: 1 }).catch(() => {});
  setTimeout(() => { if (me.pose === 'point' && !runner.playing) { runner.clearReach?.(me); me.setPose('stand'); } }, 3000);
}
if (SHOT_MODE && params.get('ask') === '__welcome__') setTimeout(welcome, 900);

// Quiz me (chat.js): a right answer gets a hop and a happy face.
window.addEventListener('sticky-quiz', (e) => { if (e.detail?.right && !runner.playing) { hop(); me.setMood?.('happy', 1.2); } });
// What's new: the new version's lines one after another, the first with a hop. Skipped if a
// lesson or answer is playing (remark does nothing then); it is said once per version anyway.
async function whatsNew(json) {
  let lines = [];
  try { lines = JSON.parse(json); } catch {}
  for (const [i, line] of lines.entries()) {
    if (runner.playing) return;
    if (i === 0) hop();
    await runner.remark(String(line), i === 0 ? 'cheer' : 'explain').catch(() => {});
  }
}
// No AI is installed and logged in (I-248): open Settings on its AI tab, where Install and Log in
// are, and say why. Not over a lesson (there is none without an AI, but a replay could play).
// The panel says what to do ("Let's get Sticky thinking…"); a bubble would sit under the panel.
async function setupAi() {
  if (runner.playing || dragging) return;
  chat.hide();
  if (idle.acting) idle.interrupt();
  await settingsPanel.open({ keep: true });
  settingsPanel.showTab('ai');
  me.setPose('wave');
  setTimeout(() => { if (me.pose === 'wave') me.setPose('explain'); }, 1500);
  if (SHOT_MODE) console.log('[setup-ai] Settings → AI opened');
}

// "Tap me to ask": a small bubble that says he can be tapped (UI review R-13: the idle stickman
// gave no cue). Only on the first launches: once a few seconds after start, and when the cursor
// comes over him (with his wave), at most HINT_MAX times in all. Never during a lesson, with the
// card open or while he acts on his own; written only (no voice, D-035).
const HINT_KEY = 'sticky.askHints', LAUNCH_KEY = 'sticky.launches', HINT_MAX = 6, HINT_LAUNCHES = 3;
let launches = 0;
try { launches = Number(localStorage.getItem(LAUNCH_KEY) || 0) + 1; localStorage.setItem(LAUNCH_KEY, String(launches)); } catch { /* private storage off */ }
function askHint(why) {
  let n = 0;
  try { n = Number(localStorage.getItem(HINT_KEY) || 0); } catch { /* */ }
  if (n >= HINT_MAX || launches > HINT_LAUNCHES || runner.playing || chat.isOpen() || settingsPanel.isOpen() || dragging || me.bubble || isFlying()) return;
  try { localStorage.setItem(HINT_KEY, String(n + 1)); } catch { /* */ }
  if (idle.acting) idle.interrupt(); // a stretch or a look around gives way to the hint
  if (SHOT_MODE) console.log(`[ask-hint] ${why}`);
  runner.remark('Tap me to ask!', 'wave').catch(() => {});
}
setTimeout(() => askHint('start'), SHOT_MODE ? 2500 : 6000);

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
// Test runs: SHOT_GUIDE=<file of reply lines> (main.js fakeGuide) with SHOT_SCREENSHOT: a guide
// asked 1.5 s in; the lines play as steps over the whole screen (no window sharing, no AI call).
if (SHOT_MODE && params.get('guide')) setTimeout(() => startGuide('how do I find the server part?'), 1500);
// Test runs: a glide over r (overlay px) without a key or a mouse. The points stay PAD (48) inside
// r, so the padded box glide.js returns is r itself. → the area, or null.
async function fakeGlide(r) {
  const PAD = 48, N = 60;
  glide.start();
  for (let i = 0; i <= N; i++) {
    const k = i / N;
    glide.feed({ x: r.x + PAD + (r.w - 2 * PAD) * (0.5 - 0.5 * Math.cos(k * Math.PI * 3)), y: r.y + PAD + (r.h - 2 * PAD) * k });
    await sleep(25);
  }
  return glide.stop()?.area || null;
}
window.playMove = async (name) => { await loadMoves(); const m = findMove(name); if (m) await playMove(me, m); return m?.n; }; // DevTools

if (SHOT_MODE && params.get('script')) setTimeout(async () => {
  // SHOT_CIRCLE="x,y,w,h" with SHOT_SCRIPT: replay a circle lesson as if that part had been
  // circled (screenshot px = overlay px, no Claude call).
  // SHOT_GLIDE="x,y,w,h" instead: a glide zigzags over that part for 1.5 s (the trail drawn as if the
  // key were held), then the lesson plays on the glided part (renderer/glide.js, no outline).
  const c = params.get('circle')?.split(',').map(Number);
  const gl = params.get('glide')?.split(',').map(Number);
  // SHOT_PICTURE=<fixture>: the script plays on that picture, shown as a just-taken screenshot
  // (its px are in the size the AI would get, info.sent).
  if (params.get('picture')) {
    while (!picCard.open) await sleep(100);
    await sleep(1500); // the card is seen open first
    const s = picCard.info.sent;
    runner.nextScreenMap = { ...picCard.rect(), sentW: s.w, sentH: s.h };
  } else if (gl?.length === 4 && gl.every(Number.isFinite)) {
    const area = await fakeGlide({ x: gl[0], y: gl[1], w: gl[2], h: gl[3] });
    console.log(`[glide] test area ${JSON.stringify(area)}`);
    if (area) {
      stage.addProp(new ScreenMark({ id: 'circ', stage, rect: area, style: 'glide' }));
      runner.nextScreenMap = { ...area, sentW: area.w, sentH: area.h };
    }
  } else if (c?.length === 4 && c.every(Number.isFinite)) {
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

// Dev: SHOT_DRAG=spin3d with SHOT_SCRIPT (a lesson with a 3D model): once the model shows four
// parts (or 20 s in), a slow drag turns it about a full turn over 8 s, then lets go; frames taken
// meanwhile (use a short SHOT_EVERY) show how the part names follow the parts while it turns.
if (SHOT_MODE && params.get('drag') === 'spin3d') setTimeout(async () => {
  const t0 = performance.now();
  let card = null;
  while (performance.now() - t0 < 20000) {
    card = [...stage.props.values()].find((p) => p.kind === 'card3d');
    if (card && card.model.parts.filter((p) => p.bornAt !== Infinity).length >= 4) break;
    await sleep(250);
  }
  if (!card) { console.warn('spin3d: no 3D card'); return; }
  const b = card.bounds();
  let x = (b.x + b.w / 2) * stage.s + stage.ox, y = (b.y + b.h / 2) * stage.s + stage.oy;
  const ev = (type) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, bubbles: true }));
  const before = card.yaw;
  ev('pointerdown');
  for (let i = 0; i < 240; i++) { x += 2.2; y += Math.sin(i / 20) * 0.6; ev('pointermove'); await sleep(33); }
  ev('pointerup');
  console.log(`[spin3d] yaw ${before.toFixed(2)} -> ${card.yaw.toFixed(2)}`);
}, 6000);

// Dev: SHOT_DRAG=move3d with SHOT_SCRIPT (a lesson with a 3D model): once the model shows four
// parts (or 20 s), it is dragged by its name pill to the other side (left 45 % of the screen, or
// of the board) in ~1.5 s; 6 s later its spot is logged again, to show it stays there while the
// lesson goes on. Lines: [move3d] … (I-137).
if (SHOT_MODE && params.get('drag') === 'move3d') setTimeout(async () => {
  const t0 = performance.now();
  let card = null;
  while (performance.now() - t0 < 20000) {
    card = [...stage.props.values()].find((p) => p.kind === 'card3d');
    if (card?.grip && card.model.parts.filter((p) => p.bornAt !== Infinity).length >= 4) break;
    await sleep(250);
  }
  if (!card?.grip) { console.warn('move3d: no 3D card with a name grip'); return; }
  const at = () => `${Math.round(card.x)},${Math.round(card.y)} (screen ${Math.round(card.x * stage.s + stage.ox)},${Math.round(card.y * stage.s + stage.oy)})`;
  const g = card.grip, k = card.scale || 1;
  let x = (card.x + ((g.x0 + 11) * k)) * stage.s + stage.ox, y = (card.y + ((g.y0 + g.y1) / 2) * k) * stage.s + stage.oy;
  const over = runner.card3dGripAt(x, y) === card;
  const ev = (type) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, bubbles: true }));
  const yaw = card.yaw, before = at();
  ev('pointermove');
  console.log(`[move3d] grip hit ${over}, cursor ${canvas.style.cursor || 'default'}, at ${before}`);
  const dx = -0.45 * (stage.backdrop.alpha > 0.01 ? 1000 * stage.s : innerWidth) / 45, dy = -2;
  ev('pointerdown');
  for (let i = 0; i < 45; i++) { x += dx; y += dy; ev('pointermove'); await sleep(33); }
  ev('pointerup');
  console.log(`[move3d] moved ${before} -> ${at()}, yaw ${yaw.toFixed(2)} -> ${card.yaw.toFixed(2)} (unchanged = not turned)`);
  await sleep(6000);
  console.log(`[move3d] 6 s later: ${at()}, pinned ${card.pinned}, playing ${runner.playing}`);
}, 6000);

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
if (SHOT_MODE && params.get('drag') && !['turn3d', 'zoom3d', 'spin3d', 'move3d'].includes(params.get('drag'))) {
  // SHOT_DRAG=ask: open the ask box first, drag (the box must follow), then leave it
  // empty so it vanishes into the stickman after ASK_IDLE_MS. No demo.
  const withAsk = params.get('drag') === 'ask';
  // SHOT_DRAG=throw: two throws (up-left, then hard to the right into the wall).
  // SHOT_DRAG=place: drag it slowly along the floor to the left (SHOT_DRAG=high: up and to the
  // left, high up the screen), drop it, leave the cursor resting on it (no mouse fight); ours
  // must stay where it was dropped.
  if (params.get('drag') === 'place' || params.get('drag') === 'high') setTimeout(async () => {
    const dy = params.get('drag') === 'high' ? -9 : 0;
    const [hx, hy] = me.headPoint();
    let x = hx * stage.s + stage.ox, y = hy * stage.s + stage.oy + 6;
    const ev = (type) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, bubbles: true }));
    ev('pointerdown');
    for (let i = 0; i < 50; i++) { x -= 10; y += dy; ev('pointermove'); await sleep(40); }
    ev('pointerup');
    for (let i = 0; i < 20; i++) { window.lookAtScreen(x + Math.sin(i) * 3, y + 30); await sleep(100); } // cursor rests on it
    console.log('[place] dropped at', Math.round(me.x), Math.round(me.y), '- busy with:', idle.acting || 'nothing');
    await sleep(2500);
    console.log('[place] later ours is at', Math.round(me.x), Math.round(me.y), 'rest spot', stage.restPoint().map(Math.round).join(','));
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

if (SHOT_MODE && !params.has('explain') && !params.has('ask') && !params.has('seq') && !params.has('screenask') && !params.has('script') && !params.has('drag') && !params.has('eyes') && !params.has('settings') && !params.has('lessons') && !params.has('idleshow') && !params.has('moves') && !params.has('guide')) {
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
