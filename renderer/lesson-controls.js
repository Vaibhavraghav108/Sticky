import { StepQueue } from './engine/lineformat.js';
import { stepLine } from './card-layout.js';

// Playback owns its controls and replay buffer; replays never call the brain. The controls are
// the answer card's step bar and its after-answer row (index.html #chat .ac-steps, .ac-actions;
// docs/working/answer-card.md): the card shows them, this module says which apply and acts.
//   step bar (while a drawing plays; one row, UI review R-7): ◀ Back, ❚❚ Pause/▶ Resume, ▶ Next,
//   the step dots and "Step x of n", I don't get it, ■ Stop. ⤢ Bigger (only when it grows the patch
//   20 %) sits in the drawing patch's corner (V-1). Back, Next, I don't get it, the dots and
//   Bigger: kit lessons only. The speed is in Settings → Answers (it was a menu here); while paused
//   a Slower toggle takes I don't get it's place (N-7, V-1, V-3).
//   after it: Replay drawing (free; only after a drawing), Too simple / Too hard (an AI lesson's
//   level feedback, asked every third answer).
// A written answer (runner.writtenAnswer) has no step bar: its text comes as fast as it is written
// (R-5) and the card's status row has its one Stop. quiet(): the status row owns the card now
// (thinking, or a drawing still being prepared), so the step bar stays hidden (R-4).
export function createLessonControls({ runner, stage, overlay, stop, root = document.getElementById('chat'), notes = null, onChange = () => {}, quiet = () => false, wantLevel = () => true }) {
  const $ = (s) => root.querySelector(s);
  // ⤢ Bigger lives in the drawing patch's corner, outside the card (V-1).
  const patchBig = document.getElementById('patch-bigger');
  const button = (name) => (name === 'bigger' ? patchBig : $(`[data-act="${name}"]`));
  const bar = $('.ac-steps'), dots = $('.ac-dots'), stepNo = $('.ac-stepno'), level = $('.ac-level');
  let current = null, saved = null, serial = 0, lastState = '', drawn = false, lastAt = null, stream = null, failed = false;
  let answers = 0; // AI answers this run: the level question comes with every third one
  const set = (el, prop, v) => { if (el && el[prop] !== v) el[prop] = v; };
  const attr = (el, k, v) => { if (el && el.getAttribute(k) !== v) el.setAttribute(k, v); };
  // A kit card opened, or the step changed: Back and Next, the dots, and the answer line of
  // this step (the brain numbers a "how" answer's items "1. ", "2. "…, one kit step each).
  runner.onKitChange = () => {
    if (runner.kitCard) drawn = true;
    if (notes && runner.kitAt !== lastAt) { lastAt = runner.kitAt; notes.setCurrent(runner.kitCard && !runner.inPart ? stepLine(notes.lines, runner.kitAt) : -1); }
    render();
    onChange();
  };
  function render() {
    const running = !!current;
    if (current && (stage.backdrop.alpha > 0.5 || stage.bare || runner.kitCard)) { current.board = true; drawn = true; }
    set(bar, 'hidden', !running || written() || quiet());
    const paused = !!stage.clock.paused;
    const pause = button('pause');
    set(pause, 'textContent', paused ? '▶' : '❚❚');
    attr(pause, 'aria-pressed', String(paused));
    attr(pause, 'aria-label', paused ? 'Resume' : 'Pause');
    attr(pause, 'title', paused ? 'Resume' : 'Pause');
    // Back and Next step through a kit lesson (I-168); engine lessons have no steps to go back to.
    const kit = running && !!runner.kitCard && !runner.inPart;
    set(button('back'), 'hidden', !kit);
    set(button('next'), 'hidden', !kit);
    set(button('back'), 'disabled', !runner.kitAt);
    // Wait for me (I-234): the step is done and waits; Next glows so it is clear what to press.
    const waiting = kit && !!runner.kitWaiting;
    button('next')?.classList.toggle('ac-waiting', waiting);
    attr(button('next'), 'title', waiting ? 'Next step (waiting for you)' : 'Next step');
    // Speed mid-lesson (N-7) without a menu in the bar: while paused, a Slower toggle takes the
    // place of I don't get it (one row, V-1). Pressed it reads "Slower ✓" (V-3: "Normal speed"
    // read as the state). It is the Settings → Answers → Drawing speed setting (saved).
    const slow = stage.clock.speed < 0.9;
    const slowerShown = running && paused && !written();
    set(button('didntGet'), 'hidden', !kit || runner.kitAt == null || slowerShown);
    set(button('slower'), 'hidden', !slowerShown);
    set(button('slower'), 'textContent', slow ? 'Slower ✓' : 'Slower');
    attr(button('slower'), 'aria-pressed', String(slow));
    attr(button('slower'), 'title', slow ? 'Slower is on: click for the normal speed' : 'Play the drawings slower (also in Settings → Answers → Drawing speed)');
    const big = !!runner.kitBig;
    const bigHidden = !kit || !runner.patchMode || !runner.patch || (!big && runner.patchGrows && !runner.patchGrows());
    set(button('bigger'), 'hidden', bigHidden);
    const pr = !bigHidden && runner.kitCard?.rect?.();
    if (pr && patchBig) { // the patch's top-right corner, left of its step dots
      const l = `${Math.round(pr.x + pr.w - 76)}px`, t = `${Math.round(pr.y + 6)}px`;
      if (patchBig.style.left !== l) patchBig.style.left = l;
      if (patchBig.style.top !== t) patchBig.style.top = t;
    }
    set(button('bigger'), 'textContent', big ? '⤡' : '⤢');
    attr(button('bigger'), 'aria-pressed', String(big));
    attr(button('bigger'), 'aria-label', big ? 'Smaller drawing' : 'Bigger drawing');
    attr(button('bigger'), 'title', big ? 'Smaller drawing' : 'Bigger drawing');
    bar.classList.toggle('kit', kit);
    // The steps so far, or the answer's numbered items when there are more (one kit step each).
    const items = notes ? notes.lines.filter((l) => /^\s*(step\s*)?\d+\s*[.):]/i.test(l.text)).length : 0;
    // Kit steps already received but not played yet count too (a replay or a cached lesson has
    // them all at once: it said "Step 1 of 1" with five on the way, N-5).
    const ahead = [runner.heldItem, ...(stream?.items || [])].filter((it) => String(it?.step?.do || '').toLowerCase() === 'kit').length;
    const n = kit ? Math.max((runner.kitSteps?.length || 0) + ahead, items) : 0, at = runner.kitAt ?? -1;
    const key = `${n}|${at}`;
    if (dots.dataset.key !== key) {
      dots.dataset.key = key;
      dots.replaceChildren(...Array.from({ length: n }, (_, i) => { const d = document.createElement('i'); if (i < at) d.className = 'done'; if (i === at) d.className = 'now'; return d; }));
    }
    // The total only when it is known (N-5: "Step 2 of 2" while steps still came in looked
    // finished): the whole lesson has arrived, or the answer's numbered lines say how many.
    const known = !!stream?.closed || items > (runner.kitSteps?.length || 0);
    const where = n && at >= 0 ? (known ? `Step ${at + 1} of ${n}` : `Step ${at + 1}`) : '';
    // Paused keeps the place (R-17): "Paused · Step 2 of 5".
    // Paused: the yellow ▶ shows it; the position stays as it was (V-1: "Paused · Step 1…" was cut).
    set(stepNo, 'textContent', !running ? '' : paused ? where || 'Paused' : runner.inPart ? 'Answering your question' : where || 'Explaining');
    // Replay only after a drawing: a written answer is all still there in the card (R-8).
    set(button('replay'), 'hidden', running || !saved || !drawn);
    set(level, 'hidden', running || !saved?.feedback || !saved.askLevel || !wantLevel());
    const st = `${running}|${!!saved}`;
    if (st !== lastState) { lastState = st; overlay.lessonState?.({ playing: running, replay: !!saved }); }
  }
  // A written answer playing: no step bar (the card's status row shows it and its Stop).
  // A drawing that gave up (V-4) is a written answer from then on: no step bar, a quick end.
  function written() { return !!current && !!runner.writtenAnswer && !runner.kitCard && !runner.patch && !runner.inPart && (!current.board || !!runner.drawingFailed); }
  patchBig?.addEventListener('click', () => { if (current) { runner.setKitBig?.(!runner.kitBig); render(); } });
  root.addEventListener('click', async (e) => {
    const act = e.target.closest('button')?.dataset.act;
    if (!act) return;
    if (act === 'pause' && current) { stage.clock.paused = !stage.clock.paused; render(); }
    else if (act === 'back' && current) { runner.kitBack?.(); render(); }
    else if (act === 'next' && current) { runner.kitNext?.(); render(); }
    else if (act === 'slower') {
      const v = stage.clock.speed < 0.9 ? 1 : 0.6;
      stage.clock.speed = v;
      overlay.setSetting?.('speed', v);
      render();
    }
    else if (act === 'didntGet' && current) window.dispatchEvent(new Event('sticky:didnt-get-it'));
    else if (act === 'stop') await stop();
    else if (act === 'replay') replay();
    else if (act === 'tooSimple' || act === 'tooHard') {
      overlay.feedback?.(act);
      button('tooSimple').disabled = button('tooHard').disabled = true;
      set(level.firstElementChild, 'textContent', 'Level updated.');
    }
  });
  async function playStream(queue, { feedback = false } = {}) {
    const id = ++serial;
    // A follow-up asked while the lesson was paused: the old lesson must be able to leave (its
    // exit animation runs on the clock).
    stage.clock.paused = false;
    await runner.stop();
    if (id !== serial) { queue.end(); return; }
    // The level question ("Too simple / Too hard") every third AI answer, not after each (R-8).
    const record = { items: [], feedback, cancelled: false, askLevel: feedback && answers++ % 3 === 0 };
    current = record;
    stream = queue;
    failed = false;
    saved = null;
    drawn = !!runner.nextKeepNotes; // "Show me": that answer is now being drawn
    lastAt = null;
    // Copy at consumption, before actions can mutate their arguments.
    const source = { next: async () => {
      const item = await queue.next();
      if (item) record.items.push(structuredClone(item));
      return item;
    }, end: () => queue.end(), get error() { return queue.error; },
    get items() { return queue.items; } }; // lines written but not played yet (Show the whole answer)
    stage.clock.paused = false;
    button('tooSimple').disabled = button('tooHard').disabled = false;
    set(level.firstElementChild, 'textContent', 'Was this right for you?');
    render();
    await runner.playStream(source);
    if (id !== serial) return;
    current = null;
    // A drawing that failed (nothing drawn, or given up with no engine fallback): no Replay drawing
    // of a blank patch (UI review N-1).
    if (runner.drawingFailed) drawn = false;
    failed = !!runner.drawingFailed; // no Show me for this answer: it would try the same drawing (V-4)
    if (!record.cancelled && !queue.error && record.items.length) saved = record;
    // Stopped part-way through a drawing: Replay drawing still comes back (N-2, a replay is free).
    // The lines written but not played yet join it, so the replay has the whole lesson received.
    else if (record.cancelled && drawn && !queue.error && record.items.length) {
      for (const item of queue.items || []) record.items.push(structuredClone(item));
      record.feedback = false;
      saved = record;
    }
    notes?.setCurrent(-1);
    render();
    onChange();
  }
  function play(script) {
    const q = new StepQueue();
    for (const step of script) q.push({ step: structuredClone(step), parallel: false });
    q.end();
    return playStream(q);
  }
  function replay() {
    if (!saved || current) return;
    const record = saved;
    stage.onReplay?.();
    const q = new StepQueue();
    for (const item of record.items) q.push(structuredClone(item));
    q.end();
    return playStream(q, { feedback: false });
  }
  return { play, playStream, replay, render,
    cancel() { if (current) current.cancelled = true; stage.clock.paused = false; },
    replayable: () => !current && !!saved,
    drawn: () => drawn, // this answer was drawn (a kit card or the board): no Show me chip
    drawFailed: () => failed || (!!current && !!runner.drawingFailed), // its drawing gave up (V-4)
    written,
  };
}
