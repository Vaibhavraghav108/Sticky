// Reader window: a PDF on the left, a whiteboard on the right, and the stickman
// who reads the page with you. Wires the toolbar, the PDF, the engine and the brain.
//
//   Explain this page / Enter in the box → main process → Claude → script lines →
//   StepQueue → ReaderRunner (board verbs + reader verbs that act on the page).

import { ReaderStage } from './readerstage.js';
import { Stickman } from '../renderer/engine/stickman.js';
import { parseLine, StepQueue } from '../renderer/engine/lineformat.js';
import { ease } from '../renderer/engine/clock.js';
import { PdfDoc } from './doc.js';
import { Marks } from './marks.js';
import { ReaderRunner } from './readerrunner.js';

const api = window.reader || {
  init: async () => ({ name: 'none', bytes: null }), explain() {}, cancel() {}, onBrain() {}, close() {}, reportMissing() {},
};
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
  queue?.end();
  queue = null;
  await runner.stop();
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
const askBox = $('ask');
askBox.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) { const q = askBox.value; askBox.value = ''; explainPage(q); }
});
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (document.activeElement === askBox && askBox.value) { askBox.value = ''; return; } // first Esc only clears the box
  api.close();
});

// --- brain events (same protocol as the overlay) --------------------------------------
api.onBrain((ev) => {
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
  } else if (ev.type === 'end') queue.end();
  else if (ev.type === 'error') queue.end(ev.message || 'Something went wrong.');
  else if (ev.type === 'empty') queue.end();
});

// --- window size ---------------------------------------------------------------------
let rz = 0;
window.addEventListener('resize', () => {
  clearTimeout(rz);
  rz = setTimeout(() => { marks.clear(); doc.layout(); showPage(); }, 150); // marks are in page px: redraw is up to the next lesson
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
  return runner.playStream(q);
};
if (init.script) setTimeout(() => window.playText(init.script), 1200);
if (typeof init.explain === 'string') setTimeout(() => explainPage(init.explain), 1500); // SHOT_READER_EXPLAIN
