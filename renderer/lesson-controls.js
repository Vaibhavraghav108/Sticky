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
  let current = null, saved = null, serial = 0;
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
  function place() {
    if (el.hidden) return;
    el.style.left = `${Math.max(12, Math.min(innerWidth - el.offsetWidth - 12, stage.bx))}px`;
    el.style.top = `${Math.max(12, stage.by - el.offsetHeight - 12)}px`;
  }
  window.addEventListener('resize', place);
  overlay.onSettings?.((s) => { speed.value = String(s.speed); });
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
    await runner.playStream(source);
    if (id !== serial) return;
    current = null;
    if (!record.cancelled && !queue.error && record.items.length) saved = record;
    else el.hidden = true;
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
      const r = el.getBoundingClientRect();
      return [{ x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 8 }];
    },
    contains(x, y) { return this.rects().some((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height); },
  };
}
