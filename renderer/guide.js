// Guidance on the overlay (D-030, brain/guidance.js does the asking): "how do I…" one step at a
// time in the one window the user shared. Each step rings the thing to tap, the stickman runs
// to it and points, and says one short line; the ring stays until the next step replaces it.
// One lesson stream stays open for the whole guide (a queue fed a step at a time), so the dim,
// the ring and the stickman stay put while the user taps. A badge shows where we are, with
// Next (for "type it, then say done" steps, or to move on by hand) and ✕.

// The words that start guidance without the card's Guide button: only an explicit request to be
// guided. Guidance shares a window (the desktop asks permission), so ordinary "how do I…" or
// "how can I…" questions are answered, not guided (I-244, owner 2026-12-12: "how can i solve it"
// about a screenshot opened the share dialog; "I should have an option for this"). Narrowed from
// the 2026-12-07 list, which also took how do/can I, how to, where do I, show me how and help me….
const GUIDE_WORDS = /\b(guide me|walk me through|take me (to|through)|navigate to)\b/i;
// "guide me" / "show me how" with nothing after it: the goal is what they asked just before.
const VAGUE_GUIDE = /^(please |pls |can you |could you |now |ok(ay)? |so )*(guide me|show me( how)?|walk me through( it| this| that)?|help me( with (it|this|that))?|how (do|can) i do (it|this|that)|how i can do (it|this|that))( please| pls| now| through (it|this|that)| for (it|this|that))*$/i;
export function vagueGuide(text) {
  return VAGUE_GUIDE.test(String(text || '').replace(/[.!?,]/g, ' ').replace(/\s+/g, ' ').trim());
}
export function wantsGuide(text) { return GUIDE_WORDS.test(String(text || '')); }
// While guiding, a held-key "done"/"next" moves on and "stop" ends it.
export function guideCommand(text) {
  const t = String(text || '').toLowerCase().replace(/[.!?,]/g, ' ').trim();
  if (/^(stop|cancel)(?=\s|$)/.test(t)) return 'stop';
  if (/^(done|next|ok(ay)?|did it)(?=\s|$)/.test(t)) return 'next';
  return null;
}

const CSS = `
#guide-badge { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); z-index: 2147482000;
  display: flex; align-items: center; gap: 10px; max-width: min(720px, calc(100vw - 32px));
  padding: 8px 8px 8px 14px; border-radius: 999px; background: rgba(17, 24, 39, .94); color: #fff;
  font: 600 13px/1.3 Inter, system-ui, sans-serif; box-shadow: 0 6px 24px rgba(0,0,0,.28); }
#guide-badge[hidden] { display: none; }
#guide-badge .g-dot { width: 8px; height: 8px; border-radius: 50%; background: #f59e0b; flex: none; box-shadow: 0 0 8px #f59e0b; }
#guide-badge .g-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#guide-badge .g-plan { color: #cbd5e1; font-weight: 500; }
#guide-badge button { flex: none; border: 0; border-radius: 999px; padding: 5px 12px; font: 600 12px Inter, system-ui, sans-serif; cursor: pointer; }
#guide-badge .g-next { background: #f59e0b; color: #111; }
#guide-badge .g-stop { background: rgba(255,255,255,.12); color: #fff; padding: 5px 9px; }
#guide-pick { position: fixed; top: 64px; left: 50%; transform: translateX(-50%); z-index: 2147482000;
  width: min(760px, calc(100vw - 32px)); max-height: calc(100vh - 120px); overflow: auto; box-sizing: border-box;
  padding: 16px; border-radius: 16px; background: rgba(17, 24, 39, .96); color: #fff;
  font: 500 13px/1.3 Inter, system-ui, sans-serif; box-shadow: 0 10px 40px rgba(0,0,0,.35); }
#guide-pick[hidden] { display: none; }
#guide-pick .gp-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; font-weight: 600; font-size: 14px; }
#guide-pick .gp-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 10px; }
#guide-pick .gp-win { display: flex; flex-direction: column; gap: 6px; padding: 8px; border: 1px solid rgba(255,255,255,.12);
  border-radius: 10px; background: rgba(255,255,255,.04); color: #fff; font: inherit; text-align: left; cursor: pointer; }
#guide-pick .gp-win:hover, #guide-pick .gp-win:focus-visible { border-color: #f59e0b; outline: none; background: rgba(245,158,11,.12); }
#guide-pick .gp-win img, #guide-pick .gp-win .gp-blank { width: 100%; aspect-ratio: 16 / 10; object-fit: contain; border-radius: 6px; background: rgba(0,0,0,.35); }
#guide-pick .gp-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#guide-pick .gp-cancel { border: 0; border-radius: 999px; padding: 5px 12px; background: rgba(255,255,255,.12); color: #fff; font: 600 12px Inter, system-ui, sans-serif; cursor: pointer; }
`;

export function createGuide({ overlay, stage, runner, me, ScreenMark, parseLine, StepQueue, onEnd = () => {} }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const el = document.createElement('div');
  el.id = 'guide-badge';
  el.hidden = true;
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = '<span class="g-dot" aria-hidden="true"></span><span class="g-txt"></span><button class="g-next" type="button">Next</button><button class="g-stop" type="button" aria-label="Stop guiding">✕</button>';
  document.body.append(el);
  const txt = el.querySelector('.g-txt');
  // Windows and macOS: the windows to choose from (Linux uses the desktop's own picker).
  const picker = document.createElement('div');
  picker.id = 'guide-pick';
  picker.hidden = true;
  picker.setAttribute('role', 'dialog');
  picker.setAttribute('aria-label', 'Pick the window to guide you in');
  picker.innerHTML = '<div class="gp-head"><span>Which window should I guide you in?</span><button class="gp-cancel" type="button">Cancel</button></div><div class="gp-list"></div>';
  document.body.append(picker);
  const pickList = picker.querySelector('.gp-list');
  const choose = (id) => { picker.hidden = true; pickList.replaceChildren(); overlay.guidePick?.(id); };
  picker.querySelector('.gp-cancel').addEventListener('click', () => choose(null));
  function showPicker(sources) {
    pickList.replaceChildren();
    for (const s of Array.isArray(sources) ? sources : []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gp-win';
      const thumb = typeof s.thumb === 'string' && s.thumb.startsWith('data:image/') ? Object.assign(document.createElement('img'), { src: s.thumb, alt: '' }) : Object.assign(document.createElement('div'), { className: 'gp-blank' });
      const name = document.createElement('span');
      name.className = 'gp-name';
      name.textContent = String(s.name || 'Window'); // another app's title: text only, never HTML
      b.title = name.textContent;
      b.append(thumb, name);
      b.addEventListener('click', () => choose(String(s.id)));
      pickList.append(b);
    }
    picker.hidden = false;
    pickList.querySelector('button')?.focus();
  }
  el.querySelector('.g-next').addEventListener('click', () => { if (active) overlay.guideNext?.(); });
  el.querySelector('.g-stop').addEventListener('click', () => stop());

  let active = false;
  let goalText = '';
  let queue = null;     // the open lesson stream
  let markId = null;    // the highlight of the current step (a 'spot' ScreenMark)
  let spotRect = null;  // where it was, so a hover that went back can bring it back ('restore')
  let plan = null;
  let hideTimer = 0;

  function badge(text, { next = false } = {}) {
    clearTimeout(hideTimer);
    txt.innerHTML = '';
    txt.append(document.createTextNode(text));
    if (plan?.length) { const p = document.createElement('span'); p.className = 'g-plan'; p.textContent = `  ·  ${plan.join(' → ')}`; txt.append(p); }
    el.querySelector('.g-next').hidden = !next;
    el.hidden = false;
  }
  const quote = (s) => String(s || '').replace(/"/g, "'").replace(/\s+/g, ' ').slice(0, 120);
  function push(line) { const it = parseLine(line); if (it) queue?.push(it); }

  // The open stream starts on the first step, on the shared window's place (map).
  function open(ev) {
    queue = new StepQueue();
    stage.props.delete('circ');
    stage.addProp(new ScreenMark({ id: 'circ', stage, rect: { ...ev.rect }, style: 'glide' })).guide = true;
    runner.nextScreenMap = ev.map;
    runner.nextAnswer = 'quick';
    const q = queue;
    runner.playStream(q).finally(() => { if (queue === q) finish(null); });
  }

  // Takes the highlight away (soft and quick): the next step, or the window scrolled/changed.
  function clearSpot() {
    const m = markId && stage.props.get(markId);
    markId = null;
    if (!m) return;
    const a0 = m.alpha;
    stage.clock.tween(160, (k) => { m.alpha = a0 * (1 - k); });
    // By real time, not the lesson's clock: with that stopped, old lights piled up (I-257).
    setTimeout(() => { if (stage.props.get(m.id) === m) stage.props.delete(m.id); }, 200);
  }

  function spot(rect) {
    spotRect = rect;
    markId = `guide${Date.now() % 1000000}`;
    const mk = new ScreenMark({ id: markId, stage, rect, style: 'spot' });
    mk.born = performance.now();
    stage.addProp(mk);
  }

  function step(ev) {
    const s = ev.step;
    runner.cutSpeech?.(); // the last step's sentence: the person is already past it (I-256)
    stage.clock.paused = false; // whatever paused it: a new step must always be shown (I-257)
    if (!queue) open(ev);
    // This lesson's map, not the next one's: left in nextScreenMap, the ordinary question after a
    // guide was played on the guide's window and he ran to the screen's top right (I-251).
    else runner.screenMap = ev.map;
    clearSpot();
    spotRect = null;
    if (s.plan?.length) plan = s.plan;
    // No "of N": the model's count changed from step to step (4, 3, 5, 7 in one run).
    const count = `Step ${s.n}`;
    if (s.box && (s.kind === 'step' || s.kind === 'type' || s.kind === 'say')) {
      // The box is in the sent picture's px; the map places that picture on the overlay.
      const m = ev.map, kx = m.w / m.sentW, ky = m.h / m.sentH;
      const rect = { x: m.x + s.box[0] * kx, y: m.y + s.box[1] * ky, w: (s.box[2] - s.box[0]) * kx, h: (s.box[3] - s.box[1]) * ky };
      spot(rect);
      push(`point who=me at=${markId}`);
    }
    // With a place to point at he speaks on the way there, not only once he has arrived.
    push(`${s.box && markId ? '+' : ''}say who=me text="${quote(s.say)}"`);
    if (s.kind === 'done') { badge('✓ Done'); return; }
    // An answer, a question back or "open X first" is not a numbered step; the guide goes on and
    // listens (type or hold the talk key to answer).
    if (s.kind === 'say' || s.kind === 'ask' || s.kind === 'lost') { badge(s.say, { next: s.kind !== 'ask' }); return; }
    badge(`${count}: ${s.say}`, { next: true }); // Next: "I did it" by hand, or after typing
  }

  function finish(message) {
    // The stickman stays where it is (by the last thing it showed) instead of running back to
    // its corner (owner, 2026-12-07). It becomes its rest spot, as when the user puts it there.
    if (active) stage.restSpot = [me.x, me.y];
    const was = active;
    active = false;
    plan = null;
    const q = queue;
    queue = null;
    clearSpot();
    spotRect = null;
    q?.end();
    if (message) runner.remark?.(message);
    hideTimer = setTimeout(() => { el.hidden = true; }, message ? 2500 : 1200);
    if (was) onEnd();
  }

  function stop() {
    if (!active) return;
    overlay.guideStop?.();
    finish(null);
    runner.stop?.();
  }

  overlay.onGuide?.((ev) => {
    if (!ev || !active) return;
    if (ev.type === 'starting') badge('Pick the window I should guide you in…');
    else if (ev.type === 'pick') { badge('Pick the window I should guide you in…'); showPicker(ev.sources); }
    // The next step is being worked out: the badge says so at once and the old light goes (the
    // screen has changed, it would point at the past).
    else if (ev.type === 'thinking') { badge(markId || spotRect ? 'Looking at your screen…' : 'Looking…'); clearSpot(); spotRect = null; me.setPose?.('think'); }
    else if (ev.type === 'step') step(ev);
    else if (ev.type === 'moved') clearSpot(); // scrolled, tapped, typed: the light would be on the wrong thing
    else if (ev.type === 'restore') { if (!markId && spotRect && queue) spot(spotRect); } // the change went back (a hover)
    else if (ev.type === 'end') { picker.hidden = true; pickList.replaceChildren(); finish(ev.message); }
  });

  return {
    active: () => active,
    goal: () => (active ? goalText : ''), // the answer card's title while guiding
    async start(goal) {
      active = true;
      goalText = String(goal || '').trim();
      plan = null;
      badge('Getting ready to guide you…');
      const r = await overlay.guideStart?.({ goal });
      if (!r?.ok) finish('I could not start guiding.');
    },
    next() { if (active) overlay.guideNext?.(); },
    // What the person typed or said while being guided: answered in context (brain/guidance.js tell).
    async tell(text) {
      if (!active) return false;
      clearSpot();
      badge('Looking…');
      me.setPose?.('think');
      return !!(await overlay.guideTell?.(text));
    },
    stop,
    rects() {
      const out = [];
      for (const node of [el, picker]) {
        if (node.hidden) continue;
        const r = node.getBoundingClientRect();
        out.push({ x: r.left - 6, y: r.top - 6, width: r.width + 12, height: r.height + 12 });
      }
      return out;
    },
  };
}
