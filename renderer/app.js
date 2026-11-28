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
me.facing = me.facingVis = -1;
const runner = new Runner(stage);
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
      overlay.platform === 'linux'
        ? 'Select some text (or drop a PDF/link on me), then tap me!'
        : 'Copy some text (or drop a PDF/link on me), then tap me!',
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
  press = { x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (overlay.platform !== 'linux') overlay.setInteractive(isInteractive(e.clientX, e.clientY));
  if (!press) {
    // Say hi when the cursor comes close (not more than every few seconds).
    if (!runner.playing && stage.hitActor(me, e.clientX, e.clientY) && performance.now() - lastWave > 6000) {
      lastWave = performance.now();
      me.setPose('wave');
      setTimeout(() => { if (me.pose === 'wave') me.setPose('stand'); }, 1100);
    }
    return;
  }
  if (!dragging && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6 && !runner.playing) {
    dragging = true;
    me.setPose('dangle');
  }
  if (dragging) {
    // Hold it by the head: the head follows the cursor.
    const [sx, sy] = stage.toStage(e.clientX, e.clientY);
    me.x = sx;
    me.y = sy + 105;
  }
});

canvas.addEventListener('pointerup', async () => {
  if (!press) return;
  const wasDrag = dragging;
  press = null;
  dragging = false;
  if (wasDrag) {
    me.setPose('crouch');
    setTimeout(() => me.setPose('stand'), 180);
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
  askHint.textContent = !q && askSelection ? 'Enter to explain the selected text · Esc to close' : 'Enter to ask · Esc to close';
}

async function openAsk() {
  if (runner.playing) await stopEverything();
  try {
    // (Test mode never attaches the real selection, except SHOT_ASK=__open__ which only opens the box.)
    askSelection = SHOT_MODE && params.get('ask') !== '__open__' ? '' : String((await overlay.peekSelection?.()) || '');
  } catch (err) {
    console.warn('could not read selection:', err?.message || err);
    askSelection = '';
  }
  askChipText.textContent = askSelection ? `with selected text: "${askSelection.replace(/\s+/g, ' ').slice(0, 60)}"` : '';
  askChip.classList.toggle('show', !!askSelection);
  askOpen = true;
  askEl.classList.add('open');
  placeAsk();
  updateAskHint();
  me.setPose('think');
  overlay.focusWindow?.();
  setTimeout(() => askInput.focus(), 40);
}

function closeAsk() {
  if (!askOpen) return;
  askOpen = false;
  askEl.classList.remove('open');
  askInput.blur();
  if (me.pose === 'think') me.setPose('stand');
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
window.addEventListener('blur', () => { if (askOpen && !askInput.value.trim()) closeAsk(); });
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

if (SHOT_MODE && !params.has('explain') && !params.has('ask') && !params.has('script')) {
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
