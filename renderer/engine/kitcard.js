// The overlay's side of the kit card (D-032; the card itself is renderer/kitcard.html). The AI's
// step code never runs in this page: it goes to the sandboxed frame as text. The frame lies under
// the stage canvas (with picUnder), so the stickman and his bubbles stay in front of it.
//
// Two places (docs/working/answer-card.md): a drawing patch (`place` given: a frameless paper
// rectangle beside the answer card, in screen px, no whiteboard at all), or, with no `place`, over
// the board's paper as before; the stage then cuts a window in the paper there (Stage.kitWindow).

const INSET_LEFT = 140;     // board units left free for the stickman (the paper starts at -30)
const STEP_MAX_MS = 45000; // a step that never says done (stuck code): the lesson moves on
const START_MS = 5000;
const STUCK_MS = 3000;     // no heartbeat for this long (not paused): the code is stuck in a loop

// Is the kit lesson broken (D-032 step 3)? Then the engine plays the question instead.
// card: the card could not start or its code got stuck (it is gone); a first step that fails
// means the lesson's base is missing; two failures in a row mean later steps lean on broken ones.
export function kitBroken({ card = false, ok = 0, failsInRow = 0 } = {}) {
  if (card) return 'card';
  // No engine whiteboard takes over any more (I-238): a broken step is skipped and the drawing
  // goes on in its patch; it is given up only when nothing has drawn after two steps, or after
  // three broken steps in a row.
  if (ok === 0 && failsInRow >= 2) return 'first steps';
  if (failsInRow >= 3) return 'three steps in a row';
  return null;
}

let handFont = null;
let kitSource = null;
async function loadKit() {
  if (kitSource) return kitSource;
  const src = await window.overlay?.sandboxSources?.();
  if (!src?.kit) throw new Error('kit card: kit source unavailable');
  kitSource = src.kit;
  handFont = src.hand || null;
  return kitSource;
}

export class KitCard {
  constructor({ stage, layer, title = '', captions = true, style = null, onWarn, onHost, onFocus, place = null }) {
    this.style = ['kid', 'teen', 'senior'].includes(style) ? style : null; // the learner's age group (K._style)
    this.place = place; // () => { x, y, w, h } screen px: a drawing patch (no board)
    this.onFocus = onFocus;
    this.onHost = onHost || null; // kit → app requests (a 3D card over the canvas): (req) → value
    this.captions = captions !== false;
    this.stage = stage;
    this.layer = layer;
    this.title = String(title || '');
    this.onWarn = onWarn || ((t) => console.warn('[kit]', t));
    this.seq = 0;
    this.waiting = new Map(); // step id -> { resolve, left }
    this.alpha = 0;
    this.paused = false;
    this.gone = false;
    this.frame = null;
    this.quiet = 0; // ms since the frame's last heartbeat
    this.stuck = false;
    this.onMessage = (e) => this.receive(e);
    this.ready = this.start();
    this.ready.catch(() => {});
  }

  async start() {
    const kit = await loadKit();
    if (this.gone) throw new Error('kit card closed');
    window.addEventListener('message', this.onMessage);
    const f = document.createElement('iframe');
    // allow-scripts only: an opaque origin, so the AI's code can't reach this page or the app.
    f.setAttribute('sandbox', 'allow-scripts');
    f.setAttribute('aria-hidden', 'true');
    f.setAttribute('tabindex', '-1');
    f.className = 'kitcard';
    f.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;border:0;border-radius:12px;opacity:0;pointer-events:none;background:transparent';
    // A patch is its own paper: warm, rounded, a soft shadow, no frame (the kit draws in ink).
    if (this.place) Object.assign(f.style, { background: '#fffdf6', borderRadius: '16px', boxShadow: '0 0 0 1px #1f232814, 0 10px 30px #00000038' });
    this.frame = f;
    const loaded = this.once('loaded');
    f.src = 'kitcard.html';
    this.layer.appendChild(f);
    this.sync();
    await withTimeout(loaded, START_MS, 'kit card did not load');
    const started = this.once('started');
    f.contentWindow.postMessage({ op: 'init', kit, title: this.title, captions: this.captions, ...(this.style ? { style: this.style } : {}), ...(handFont ? { hand: handFont } : {}) }, '*');
    const m = await withTimeout(started, START_MS, 'kit card did not start');
    if (m.error) throw new Error(`kit card: ${m.error}`);
    this.alpha = 1;
    this.sync();
  }

  once(op) { return new Promise((resolve) => { (this.onceFns ||= new Map()).set(op, resolve); }); }

  receive(e) {
    if (!this.frame || e.source !== this.frame.contentWindow) return;
    const m = e.data || {};
    const f = this.onceFns?.get(m.op);
    if (f) { this.onceFns.delete(m.op); f(m); return; }
    if (m.op === 'alive') this.quiet = 0;
    else if (m.op === 'warn') this.onWarn(String(m.text || ''));
    else if (m.op === 'focus' && Number.isFinite(m.x) && Number.isFinite(m.y)) this.onFocus?.(m.x, m.y);
    else if (m.op === 'host' && Number.isInteger(m.seq)) {
      const answer = (value) => this.frame?.contentWindow?.postMessage({ op: 'hostreply', seq: m.seq, value: value ?? false }, '*');
      Promise.resolve(this.onHost ? this.onHost(m.req && typeof m.req === 'object' ? m.req : {}) : false).then(answer, () => answer(false));
    }
    else if (m.op === 'done' && this.waiting.has(m.id)) { const w = this.waiting.get(m.id); this.waiting.delete(m.id); w.resolve(m); }
  }

  // Plays one step; resolves { ok, error } once its animation is over (or skipped).
  async step(caption, code) {
    try { await this.ready; } catch (e) { this.dead = true; return { ok: false, error: e.message, card: true }; }
    if (this.gone || this.stuck) return { ok: false, error: this.stuck ? 'kit card stopped (stuck code)' : 'kit card closed', card: this.stuck };
    const id = ++this.seq;
    const done = new Promise((resolve) => this.waiting.set(id, { resolve, left: STEP_MAX_MS }));
    this.frame.contentWindow.postMessage({ op: 'step', id, caption: String(caption || ''), code: String(code || '') }, '*');
    return done;
  }

  // Called each frame by the stage: follow the board (camera, user moves) and the pause button,
  // and count down the backstop of a step that is playing (paused time does not count).
  tick(dtMs = 16) {
    this.sync();
    const paused = !!this.stage.clock?.paused;
    if (paused !== this.paused && this.frame?.contentWindow) {
      this.paused = paused;
      this.frame.contentWindow.postMessage({ op: 'pause', on: paused }, '*');
    }
    if (!paused && this.frame && this.alpha > 0 && !this.stuck) {
      this.quiet += dtMs;
      // Stuck code (an endless loop) freezes only the frame (a sandboxed frame has a process of
      // its own; tested 2026-12-09): removing it stops the code. The lesson goes on without it.
      if (this.quiet > STUCK_MS) { this.stuck = true; this.onWarn('kit card stopped: its code was stuck'); this.fail('kit card stopped (stuck code)', { card: true }); this.frame.remove(); this.frame = null; this.alpha = 0; }
    }
    if (!paused) {
      for (const [id, w] of this.waiting) {
        w.left -= dtMs;
        if (w.left <= 0) { this.waiting.delete(id); w.resolve({ ok: false, error: 'the step took too long' }); }
      }
    }
  }

  // Where the card lies on screen (px), with the camera: the board paper minus a strip on the
  // left where the stickman stands (he runs to x 90; I-153), at the kit's own 16:9 shape.
  rect() {
    const p = this.place?.();
    if (p) return { x: p.x, y: p.y, w: p.w, h: p.h };
    const st = this.stage, k = st.s;
    const x0 = INSET_LEFT, x1 = 1022, w = x1 - x0, h = w * 9 / 16;
    const y0 = -30 + (660 - h) / 2;
    return { x: x0 * k + st.ox, y: y0 * k + st.oy, w: w * k, h: h * k };
  }

  // Kit canvas (1280 x 720) ↔ stage units, through where the frame is on the screen.
  kitToStage(kx, ky) {
    const r = this.rect();
    return this.stage.toStage(r.x + (kx / 1280) * r.w, r.y + (ky / 720) * r.h);
  }
  stageToKit(x, y) {
    const r = this.rect(), st = this.stage;
    return { x: ((x * st.s + st.ox - r.x) / r.w) * 1280, y: ((y * st.s + st.oy - r.y) / r.h) * 720 };
  }
  kitScale() { return this.rect().w / 1280 / this.stage.s; } // stage units per kit px

  sync() {
    const r = this.rect();
    const a = this.gone || this.away ? 0 : this.alpha * (this.place ? (this.fade ?? 1) : (this.stage.backdrop?.alpha ?? 1));
    this.stage.kitWindow = a > 0.02 ? { ...r, alpha: a } : null;
    if (!this.frame) return;
    const s = this.frame.style;
    s.left = `${r.x}px`; s.top = `${r.y}px`; s.width = `${r.w}px`; s.height = `${r.h}px`;
    s.opacity = String(a);
  }

  // A picture the app found for a `photo` line (or { failed: true }): sent in as data.
  photo(id, data) {
    const src = String(data?.src || '');
    const ok = !data?.failed && /^data:image\/(jpeg|png|webp|gif);base64,/.test(src);
    this.ready.then(() => this.frame?.contentWindow?.postMessage(ok
      ? { op: 'photo', id: String(id), src, w: Number(data.w) || 0, h: Number(data.h) || 0, credit: String(data.credit || '').slice(0, 200), boxes: data.boxes && typeof data.boxes === 'object' ? data.boxes : {} }
      : { op: 'photo', id: String(id), failed: true }, '*')).catch(() => {});
  }

  // One event of an SVG picture the illustrator draws (head, a <defs> base, a part, or done).
  picture(id, ev) {
    const m = { op: 'picture', id: String(id) };
    if (typeof ev.head === 'string') Object.assign(m, { head: ev.head.slice(0, 2000), title: String(ev.title || '').slice(0, 80) });
    if (typeof ev.base === 'string') m.base = ev.base.slice(0, 60000);
    if (typeof ev.part === 'string' && typeof ev.svg === 'string') Object.assign(m, { part: ev.part, svg: ev.svg.slice(0, 120000) });
    if (ev.done) Object.assign(m, { done: true, ok: !!ev.ok });
    this.ready.then(() => this.frame?.contentWindow?.postMessage(m, '*')).catch(() => {});
  }

  // The caption bar waits while the stickman runs to the board: he crossed it and covered its
  // words in the first frames of every kit lesson (judge, 2026-12-09). The card fades it in after.
  // Set aside while a detour plays on the board (a question asked mid-lesson), then back.
  setAway(on) { this.away = !!on; this.sync(); }
  // Fast-forward (Next, and Back's rebuild: I-168): the kit's clock runs rate times faster.
  setRate(rate) { this.ready.then(() => this.frame?.contentWindow?.postMessage({ op: 'rate', rate }, '*')).catch(() => {}); }
  holdCaption(on) { this.ready.then(() => this.frame?.contentWindow?.postMessage({ op: 'caption', hold: !!on }, '*')).catch(() => {}); }
  photosDone() { this.ready.then(() => this.frame?.contentWindow?.postMessage({ op: 'photosdone' }, '*')).catch(() => {}); }

  end() { this.ready.then(() => this.frame?.contentWindow?.postMessage({ op: 'end' }, '*')).catch(() => {}); }

  fail(error, extra = {}) {
    for (const w of this.waiting.values()) w.resolve({ ok: false, error, ...extra });
    this.waiting.clear();
  }

  remove() {
    this.gone = true;
    this.fail('kit card closed');
    window.removeEventListener('message', this.onMessage);
    this.frame?.remove();
    this.frame = null;
    if (this.stage.kitWindow) this.stage.kitWindow = null;
  }
}

const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
