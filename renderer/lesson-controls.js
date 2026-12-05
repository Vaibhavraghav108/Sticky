import { StepQueue } from './engine/lineformat.js';

// Playback owns its controls and replay buffer; replays never call the brain.
export function createLessonControls({ runner, stage, overlay, stop }) {
  const el = document.createElement('div');
  el.id = 'lesson-controls';
  el.hidden = true;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Lesson controls');
  el.innerHTML = `<span class="lesson-status" role="status"></span>
    <button data-act="pause">Pause</button><button data-act="replay">Replay</button>
    <label>Speed <select aria-label="Lesson speed"><option value="0.6">Slow</option><option value="1">Normal</option><option value="1.3">Quick</option></select></label>
    <button data-act="stop">Stop</button><button data-act="deeper">Go deeper</button>
    <button data-act="tooSimple">Too simple</button><button data-act="tooHard">Too hard</button>
    <button data-act="dismiss" aria-label="Dismiss lesson controls">×</button>`;
  document.body.append(el);
  let current = null, saved = null, serial = 0, hideTimer = null, hovered = false;
  // A finished lesson's bar (Replay, Go deeper…) goes away by itself after a while: the board
  // is gone and it was left floating alone in the middle of the screen. Replay stays in the menu.
  const FINISHED_MS = 25000;
  el.addEventListener('pointerenter', () => { hovered = true; });
  el.addEventListener('pointerleave', () => { hovered = false; });
  function hideLater() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function tick() {
      if (current || el.hidden) return;
      if (hovered) { hideTimer = setTimeout(tick, 3000); return; }
      el.classList.add('fading');
      setTimeout(() => { el.classList.remove('fading'); if (!current) el.hidden = true; overlay.lessonState?.({ playing: false, replay: !!saved }); }, 400);
    }, FINISHED_MS);
  }
  const button = (name) => el.querySelector(`[data-act="${name}"]`);
  const speed = el.querySelector('select');
  function render() {
    const running = !!current;
    button('pause').hidden = !running;
    button('pause').textContent = stage.clock.paused ? 'Resume' : 'Pause';
    button('pause').setAttribute('aria-pressed', String(stage.clock.paused));
    button('stop').hidden = !running;
    button('replay').hidden = running || !saved;
    button('dismiss').hidden = running;
    for (const name of ['deeper', 'tooSimple', 'tooHard']) button(name).hidden = running || !saved?.feedback;
    el.querySelector('.lesson-status').textContent = running ? (stage.clock.paused ? 'Paused' : 'Playing') : saved ? 'Lesson finished' : 'Stopped';
    speed.value = String(stage.clock.speed);
    overlay.lessonState?.({ playing: running, replay: !!saved });
    place();
  }
  // Quick answers (no board open: runner.onScreen) show no bar at all (owner, 2026-12-01): it
  // comes in with the whiteboard. Esc still stops; Replay and Go deeper are in the menu.
  // Until the board has really been up (not just at the moment the quick start ends: it flashed).
  const quiet = () => !!current && (!!runner.onScreen || !current.board);
  function place() {
    if (current && (stage.backdrop.alpha > 0.5 || stage.bare)) current.board = true; // the whiteboard (or the bare drawing area) was up
    el.classList.toggle('quiet', quiet());
    if (el.hidden) return;
    // Measured where it cannot wrap: measured at the right edge of the screen, the bar had already
    // wrapped onto two lines and was then placed by that narrow width (I-96).
    el.style.left = '0px';
    const w = el.offsetWidth, h = el.offsetHeight;
    // Places to try, in order: the runner's spot (Circle it without the board: beside the circle;
    // a quick answer: beside the stickman's feet), then above the board's drawing area (the usual
    // place), below it, and the same at the board's right edge. The first that is fully on the
    // screen and clear of the board's drawing area and of the circled part wins (I-96: in Circle
    // with the board it sat on the board, or the finished bar wrapped onto the circled diagram).
    const spot = stage.barSpot?.(w, h);
    const s = stage.bs, ink = { x: stage.bx, y: stage.by, w: 1000 * s, h: 600 * s };
    const boardUp = stage.backdrop.alpha > 0.05 || stage.bare;
    const avoid = [...(stage.barAvoid?.() || []), ...(boardUp ? [ink] : [])];
    const cands = [spot, { x: stage.bx, y: stage.by - h - 12 }, { x: stage.bx, y: ink.y + ink.h + 32 * s },
      { x: ink.x + ink.w - w, y: stage.by - h - 12 }, { x: ink.x + ink.w - w, y: ink.y + ink.h + 32 * s },
      ...avoid.flatMap((r) => [{ x: r.x, y: r.y + r.h + 14 }, { x: r.x, y: r.y - h - 14 }])]
      .filter(Boolean).map((c) => ({ x: Math.max(12, Math.min(innerWidth - w - 12, c.x)), y: c.y }));
    const clear = (c) => c.y >= 8 && c.y + h <= innerHeight - 8
      && !avoid.some((r) => c.x < r.x + r.w && c.x + w > r.x && c.y < r.y + r.h && c.y + h > r.y);
    const pick = cands.find(clear) || cands[0];
    el.style.left = `${pick.x}px`;
    el.style.top = `${Math.max(12, Math.min(innerHeight - h - 8, pick.y))}px`;
  }
  window.addEventListener('resize', place);
  stage.barMoved = place; // the board moved (circle it, or the user dragged it)
  overlay.onSettings?.((s) => { speed.value = String(s.speed); });
  // The wheel must never change the speed: the bar floats over the user's page, and scrolling
  // that page under it used to be able to change the lesson speed.
  speed.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
  speed.addEventListener('change', () => {
    stage.clock.speed = Number(speed.value);
    overlay.setSetting?.('speed', stage.clock.speed);
  });
  el.addEventListener('click', async (e) => {
    const act = e.target.closest('button')?.dataset.act;
    if (act === 'pause' && current) { stage.clock.paused = !stage.clock.paused; render(); }
    if (act === 'stop') await stop();
    if (act === 'replay') replay();
    if (act === 'deeper') { el.hidden = true; overlay.goDeeper?.(); }
    if (act === 'tooSimple' || act === 'tooHard') {
      overlay.feedback?.(act);
      button('tooSimple').disabled = button('tooHard').disabled = true;
      el.querySelector('.lesson-status').textContent = 'Level updated';
    }
    if (act === 'dismiss') el.hidden = true;
  });
  async function playStream(queue, { feedback = false } = {}) {
    const id = ++serial;
    // A follow-up asked while the lesson was paused: the old lesson must be able to leave (its
    // exit animation runs on the clock).
    stage.clock.paused = false;
    await runner.stop();
    if (id !== serial) { queue.end(); return; }
    const record = { items: [], feedback, cancelled: false };
    current = record;
    saved = null;
    // Copy at consumption, before actions can mutate their arguments.
    const source = { next: async () => {
      const item = await queue.next();
      if (item) record.items.push(structuredClone(item));
      return item;
    }, end: () => queue.end(), get error() { return queue.error; } };
    stage.clock.paused = false;
    el.hidden = false;
    button('tooSimple').disabled = button('tooHard').disabled = false;
    render();
    const playing = runner.playStream(source);
    place(); // the runner has decided by now: board, or a quick start (hide the bar)
    await playing;
    if (id !== serial) return;
    current = null;
    if (!record.cancelled && !queue.error && record.items.length) { saved = record; hideLater(); }
    else el.hidden = true;
    if (!record.board) el.hidden = true; // a quick answer: no "Lesson finished" bar either
    render();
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
    return playStream(q, { feedback: record.feedback });
  }
  return { play, playStream, replay,
    cancel() { if (current) current.cancelled = true; stage.clock.paused = false; },
    hide() { if (!current) el.hidden = true; },
    rects() {
      if (el.hidden) return [];
      place();
      if (quiet()) return [];
      const r = el.getBoundingClientRect();
      return [{ x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 8 }];
    },
    contains(x, y) { return this.rects().some((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height); },
  };
}
