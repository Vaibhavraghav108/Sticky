// Reader window: a PDF on the left, a whiteboard on the right, and the stickman
// who reads the page with you. Wires the toolbar, the PDF, the engine and the brain.
//
//   Explain this page → main process → Claude → script lines →
//   StepQueue → ReaderRunner (board verbs + reader verbs that act on the page).
//   A doubt typed in the chat → queued in the runner → at the next step boundary the lesson
//   pauses, the ask goes to Claude (second brain), the answer plays as a detour, the lesson resumes.

import { ReaderStage, view, setSplit } from './readerstage.js';
import { Stickman } from '../renderer/engine/stickman.js';
import { parseLine, StepQueue } from '../renderer/engine/lineformat.js';
import { ease } from '../renderer/engine/clock.js';
import { PdfDoc } from './doc.js';
import { Marks } from './marks.js';
import { ReaderRunner } from './readerrunner.js';
import { Chat } from './chat.js';

const api = window.reader || {
  init: async () => ({ name: 'none', bytes: null }), explain() {}, cancel() {}, onBrain() {}, close() {}, reportMissing() {},
};
// Chat bridge (api.ask / cancelAsk / onChat) may be missing: always called with ?.
const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const say = (t) => { statusEl.textContent = t; statusEl.classList.toggle('hidden', !t); };

await document.fonts.load('20px "Patrick Hand"').catch(() => {});

// --- engine -------------------------------------------------------------------------
const stage = new ReaderStage($('stage'));
stage.backdrop.alpha = 1; // the whiteboard is always there in the reader
const [hx, hy] = stage.homePoint();
const me = stage.addActor(new Stickman({ id: 'me', x: hx, y: hy, main: true }));
me.facing = me.facingVis = 1;

// --- document ----------------------------------------------------------------------
// Scrolling and mark drawing run on the engine clock, so Stop and speed apply to them too.
const doc = new PdfDoc($('pdfpane'), $('pages'), { tween: (ms, fn) => stage.clock.tween(ms, fn, ease.linear) });
const marks = new Marks(doc);
const runner = new ReaderRunner(stage, doc, marks);
runner.onMissing = (type, name) => api.reportMissing?.(type, name);
window.__reader = { stage, doc, marks, runner, me }; // for DevTools

const init = await api.init();
$('fname').textContent = init.name || '';
$('fname').title = init.name || '';
try {
  if (!init.bytes) throw new Error('no file');
  await doc.open(init.bytes);
  say('');
} catch (err) {
  console.error('could not open the PDF:', err);
  say("I couldn't open that PDF.");
}

// --- toolbar ------------------------------------------------------------------------
const pageInfo = $('pageinfo');
const showPage = (n) => { pageInfo.textContent = `Page ${n || doc.currentPage()}/${doc.pageCount || 1}`; };
doc.onPage = showPage;
showPage(1);
$('prev').onclick = () => doc.scrollToPage(doc.currentPage() - 1);
$('next').onclick = () => doc.scrollToPage(doc.currentPage() + 1);

let queue = null;
let activeId = null;

async function stopEverything() {
  api.cancel();
  api.cancelAsk?.();
  queue?.end();
  queue = null;
  chatQueue?.end();
  chatQueue = null;
  chatId = null;
  feedbackDue = false;
  chat.setThinking(false);
  await runner.stop(); // also drops the doubts still waiting
}

async function explainPage(question = '') {
  if (!doc.pageCount) return;
  await stopEverything();
  const page = doc.currentPage();
  runner.lessonPage = page;
  const pageText = await doc.pageText(page);
  api.explain({ file: init.name, page, pageCount: doc.pageCount, pageText, question: question.trim(), depth: $('depth').value });
}

$('explain').onclick = () => explainPage();
$('stop').onclick = () => stopEverything();
$('close').onclick = () => api.close();
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (document.activeElement === chatIn && chatIn.value) { chatIn.value = ''; return; } // first Esc only clears the box
  api.close();
});

// --- zoom and the splitter ----------------------------------------------------------------
// Marks are in page px: a zoom or a split change redraws the pages and drops the marks
// (like a window resize); the next lesson draws new ones.
const zlabel = $('zlabel');
const showZoom = () => { zlabel.textContent = `${Math.round(doc.userZoom * 100)}%`; };
function relayout() { marks.clear(); doc.layout(); showPage(); showZoom(); }
function zoomTo(z) { doc.setUserZoom(z); relayout(); }
$('zin').onclick = () => zoomTo(doc.userZoom * 1.2);
$('zout').onclick = () => zoomTo(doc.userZoom / 1.2);
$('zfit').onclick = () => zoomTo(1);
window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomTo(doc.userZoom * 1.2); }
  else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomTo(doc.userZoom / 1.2); }
  else if (e.key === '0') { e.preventDefault(); zoomTo(1); }
});
showZoom();

const splitter = $('splitter');
splitter.addEventListener('pointerdown', (e) => {
  splitter.setPointerCapture(e.pointerId);
  document.body.classList.add('dragging');
  e.preventDefault();
});
splitter.addEventListener('pointermove', (e) => {
  if (!splitter.hasPointerCapture(e.pointerId)) return;
  setSplit(e.clientX / window.innerWidth);
  stage.resize(); // the board follows live; the PDF pages are re-laid-out on release
});
const endDrag = (e) => {
  if (!splitter.hasPointerCapture(e.pointerId)) return;
  splitter.releasePointerCapture(e.pointerId);
  document.body.classList.remove('dragging');
  setSplit(view.split, { save: true });
  relayout();
};
splitter.addEventListener('pointerup', endDrag);
splitter.addEventListener('pointercancel', endDrag);
splitter.addEventListener('dblclick', () => { setSplit(0.5, { save: true }); stage.resize(); relayout(); });

// --- chat -------------------------------------------------------------------------------
const chatIn = $('chatin');
let chatQueue = null; // StepQueue of the doubt that is being answered
let chatId = null;    // id of the newest 'start' for it

const chat = new Chat({ list: $('msgs'), input: chatIn, sendBtn: $('chatsend'), status: $('chatstatus'), onSend: (text, turn) => sendDoubt(text, turn) });
runner.onChat = (t) => chat.addMe(t);
runner.onLine = (t) => chat.addLine(t);
runner.onDivider = (t, kind) => chat.addDivider(t, kind);
runner.onQueue = (n) => chat.setQueued(n);

// The main lesson as the model needs to see it (null when none ran).
function topicForAsk() {
  const t = runner.topic;
  if (!t) return null;
  return {
    page: t.page, titles: t.titles.slice(-12).map((x) => x.slice(0, 80)), current: (t.current || '').slice(0, 80),
    said: t.said.slice(-3).map((x) => x.slice(0, 120)), done: !!t.done,
  };
}

function queueFromText(text) {
  const q = new StepQueue();
  for (const line of String(text).split('\n')) {
    const item = parseLine(line);
    if (item) q.push(item);
  }
  q.end();
  return q;
}

// Queue a doubt. Typing never pauses the lesson; sending does (at the next boundary).
// `canned`: dev hook, play this script instead of calling Claude.
function sendDoubt(text, turn, canned = null) {
  runner.ask({
    question: text,
    async start() {
      if (turn) turn.pending = false;
      if (canned != null) return queueFromText(canned);
      const q = new StepQueue();
      if (!api.ask) { q.end('Chat is not available here.'); return q; }
      chatQueue = q;
      chatId = null; // ignore leftovers of an older ask until our 'start' arrives
      chat.setThinking(true);
      const page = doc.currentPage();
      const pageText = await doc.pageText(page);
      api.ask({
        file: init.name, page, pageCount: doc.pageCount, pageText, question: text.slice(0, 500), depth: $('depth').value,
        topic: topicForAsk(), history: chat.history(turn),
      });
      return q;
    },
  });
}

// Memory chips (Undo → main reverts one change) and the quick `aha` on the board stickman.
function onMemoryEvent(ev) {
  if (ev.type === 'memory') {
    chat.addMemory(ev.change, (id) => api.undoMemory?.(id));
    if (!runner.playing) me.setMood?.('aha', 1.6); // only when no lesson is running
    return true;
  }
  if (ev.type === 'memoryUndone') { chat.markUndone(ev.id); return true; }
  return false;
}
// "How was that?" row after a lesson / an answer finished playing; not after a Stop.
// A lesson/answer stream that ended fine marks feedback as due; the row appears once the runner
// is idle (the stream ends before the stickman finishes playing it). Stop clears it.
let feedbackDue = false;
setInterval(() => {
  if (!feedbackDue || runner.playing || runner.doubts.length || runner.draining) return;
  feedbackDue = false;
  chat.addFeedback((kind) => api.feedback?.(kind));
}, 400);

api.onChat?.((ev) => {
  if (onMemoryEvent(ev)) return;
  if (ev.type === 'start') { chatId = ev.id; return; }
  if (ev.id !== chatId || !chatQueue) return;
  const q = chatQueue;
  if (ev.type === 'line') {
    chat.setThinking(false);
    const item = parseLine(ev.line);
    if (item) q.push(item);
    else console.warn('skipped chat line:', ev.line);
  } else if (ev.type === 'end' || ev.type === 'empty') {
    chat.setThinking(false);
    q.end();
    if (ev.type === 'end') feedbackDue = true;
  } else if (ev.type === 'error') {
    chat.setThinking(false);
    chat.addError(ev.message || 'Something went wrong.');
    q.end();
  }
});

// --- brain events (same protocol as the overlay) --------------------------------------
api.onBrain((ev) => {
  if (onMemoryEvent(ev)) return;
  if (ev.type === 'start') {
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
  } else if (ev.type === 'end') { queue.end(); feedbackDue = true; }
  else if (ev.type === 'error') queue.end(ev.message || 'Something went wrong.');
  else if (ev.type === 'empty') queue.end();
});

// --- window size ---------------------------------------------------------------------
let rz = 0;
window.addEventListener('resize', () => {
  clearTimeout(rz);
  rz = setTimeout(relayout, 150); // marks are in page px: redraw is up to the next lesson
});

// --- dev: play a script file with no Claude call (SHOT_READER_SCRIPT) -----------------------
window.playText = (text) => {
  const q = new StepQueue();
  for (const line of String(text).split('\n')) {
    const item = parseLine(line);
    if (item) q.push(item);
  }
  q.end();
  runner.lessonPage = doc.currentPage();
  feedbackDue = true; // dev: show the feedback row after the canned lesson too
  return runner.playStream(q);
};
if (init.script) setTimeout(() => window.playText(init.script), 1200);
if (typeof init.explain === 'string') setTimeout(() => explainPage(init.explain), 1500); // SHOT_READER_EXPLAIN
// SHOT_READER_CHAT / SHOT_READER_ASK: a doubt ~7 s after the main lesson starts (or after open).
{
  const mainAt = init.script ? 1200 : typeof init.explain === 'string' ? 1500 : 0;
  if (init.chatScript) {
    setTimeout(() => {
      const q = init.askQuestion || '(test) what does this mean?';
      sendDoubt(q, chat.addUser(q), init.chatScript);
    }, mainAt + 7000);
  } else if (init.ask) {
    setTimeout(() => sendDoubt(init.ask, chat.addUser(init.ask)), mainAt + 7000);
  }
}
