// Guidance (D-030): runs one "how do I…" from start to end. Main owns one at a time.
//
//   start  → share the window (picker the first time), find where it is on the screen (one local
//            screenshot, brain/winlocate.js), ask for step 1.
//   step   → one picture of the window (≤ 1280 px JPEG) + the goal + the steps so far → one line
//            (brain/guide.js) → emit { type:'step', step, map } for the overlay to point at.
//   wait   → brain/guidewait.js: a 'step' waits for a real change (the user tapped) and a quiet
//            moment; a 'type' step for the typing to pause; a 'private' step for the user to say
//            done (next(), which also moves any step on by hand); 'done'/'lost' end it.
//
// Only the shared window's pixels are ever sent, never the screenshot used to find it.
const { nativeImage } = require('electron');
const { WindowCast } = require('./windowcast');
const { locateWindow, contentBox, cropFrame } = require('./winlocate');
const { GUIDE_PROMPT, buildGuideMessage, parseGuideReply } = require('./guide');
const { StepWatch } = require('./guidewait');
const { runModel, startModel } = require('./ai');
const { captureScreen } = require('./screenshot');
const fs = require('fs');
const path = require('path');

const MAX_STEPS = 25;
// The box is asked of Sonnet ('smart'), whatever tier lessons use. Eval 2026-12-07 (tools/guide-eval,
// 20 cases, 7 scenes, prompt g2): Sonnet 18/20 on the right thing, median centre error under 1 px,
// ~2.7 s and ~$0.0095 a step; Haiku 6/20 (mostly the wrong thing, even with a zoomed second look)
// for ~$0.0006. A wrong highlight is worse than a slower one.
const GUIDE_TIER = 'smart';
const IDLE_MS = 5 * 60000;  // nothing happened for 5 minutes: stop guiding
const MAX_SIDE = 1280;

// How varied a picture is: the standard deviation of grey over a 32×20 grid of sample points.
// A real app window is well above 10; an empty or see-through one is near 0.
function flatness({ data, w, h }) {
  const g = [];
  for (let gy = 0; gy < 20; gy++) for (let gx = 0; gx < 32; gx++) {
    const o = ((Math.floor((gy + 0.5) * h / 20)) * w + Math.floor((gx + 0.5) * w / 32)) * 4;
    g.push((data[o] + 2 * data[o + 1] + data[o + 2]) / 4);
  }
  const m = g.reduce((a, b) => a + b, 0) / g.length;
  return Math.round(Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length) * 10) / 10;
}

// How much two boxes overlap (intersection over union, 0..1).
function overlap(a, b) {
  if (!a || !b) return 0;
  const iw = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), ih = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (iw <= 0 || ih <= 0) return 0;
  const i = iw * ih;
  return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i);
}

class Guidance {
  /**
   * @param o.dataDir   userData (the remembered window choice lives there)
   * @param o.emit      (ev) => void, to the overlay
   * @param o.workDir   cwd for the model process
   * @param o.logUsage  (entry) => void
   */
  constructor({ dataDir, emit, workDir, logUsage = () => {}, overlayBounds = null }) {
    Object.assign(this, { dataDir, emit, workDir, logUsage, overlayBounds });
    this.active = false;
  }

  // Each guide's log goes to the terminal and to <userData>/guide.log (this computer only; the file
  // is started afresh with each guide), so a failure can be read after the fact.
  log(...parts) {
    const line = `[guide] ${parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ')}`;
    console.log(line);
    try { fs.appendFileSync(path.join(this.dataDir, 'guide.log'), `${new Date().toISOString()} ${line}\n`, { mode: 0o600 }); } catch { /* logging must never break guiding */ }
  }

  // The remembered window choice did not lead to a usable window (gone, wrong window, not on
  // screen): forget it, so the next guide shows the desktop's picker again.
  forgetWindow() {
    try { fs.rmSync(path.join(this.dataDir, 'guide-window'), { force: true }); this.log('forgot the remembered window: the picker will show next time'); } catch { /* ignore */ }
  }

  // screenshot: { img: nativeImage, bounds, workArea } taken with the overlay hidden (main.js lastShot).
  async start({ goal, screenshot }) {
    this.stop();
    const run = { goal: String(goal || '').slice(0, 300), history: [], n: 0, busy: false, wait: null, last: null, cancel: null };
    run.watch = new StepWatch({
      onAsk: () => this.step(run),
      onMoved: () => { if (this.run === run) this.emit({ type: 'moved' }); },
      onRestore: () => { if (this.run === run) this.emit({ type: 'restore' }); },
    });
    this.run = run;
    this.active = true;
    try { fs.writeFileSync(path.join(this.dataDir, 'guide.log'), '', { mode: 0o600 }); } catch { /* ignore */ }
    this.log('start', { goal: run.goal, rememberedWindow: fs.existsSync(path.join(this.dataDir, 'guide-window')), screenshot: !!screenshot?.img });
    this.emit({ type: 'starting' });
    this.warm(run); // the first step's model process starts while the window is being shared
    this.cast = WindowCast.create(this.dataDir, { log: (l) => this.log('windowcast:', l), onChange: (f) => this.changed(run, f), onEnd: () => { if (this.run === run) this.end(run, 'The shared window went away.'); }, pick: (sources) => this.askPick(run, sources) });
    try {
      const size = await this.cast.start();
      this.log('window shared', size);
      if (this.run !== run) return;
      const frame = await this.content();
      // Sticky's own overlay is a screen-sized window too and is offered in the picker; its
      // picture is (nearly) empty. Guiding from it would send a blank picture.
      const flat = flatness(frame);
      this.log('window picture', { w: frame.w, h: frame.h, inFrame: frame.off, spread: flat });
      if (flat < 4) { this.forgetWindow(); return this.end(run, process.platform === 'darwin' ? 'That window looks empty. Check that Sticky is on in System Settings, Privacy & Security, Screen Recording, then ask again.' : 'That window looks empty (maybe Sticky itself). Ask again and pick your browser or app window.'); }
      run.rect = this.place(frame, screenshot);
      // The first screenshot was taken before the picker: the page may have changed since (a
      // carousel, a scroll). Try once more on a screenshot taken now. It is only searched here,
      // never sent; Sticky's own small drawings in it barely move the match.
      if (!run.rect && this.run === run) {
        const now = await captureScreen().catch(() => null);
        if (this.run !== run) return;
        if (now?.img) run.rect = this.place(await this.content(), now);
      }
      if (!run.rect) { this.forgetWindow(); return this.end(run, 'I could not find that window on the screen. Keep it in front, fully visible, and ask again: I will ask you to pick it.'); }
      this.idle(run);
      await this.step(run);
    } catch (e) {
      this.log('window sharing failed:', String(e?.message || e));
      this.forgetWindow();
      if (this.run === run) this.end(run, `I couldn't see the window (${String(e.message || e).slice(0, 80)}).`);
    }
  }

  // Windows and macOS have no system window picker for this (brain/windowcast-electron.js): the
  // overlay shows the windows and the user taps one (pickWindow). Resolves to an id or null.
  askPick(run, sources) {
    if (this.run !== run) return Promise.resolve(null);
    this.pickDone?.(null);
    return new Promise((resolve) => {
      this.pickDone = (id) => { this.pickDone = null; resolve(id); };
      this.log('picker shown', { windows: sources.length });
      this.emit({ type: 'pick', sources });
    });
  }

  pickWindow(id) { this.pickDone?.(typeof id === 'string' && id ? id : null); }

  // Where the window is on the overlay (DIP, relative to the work area), from the screenshot.
  // A model process started ahead and waiting for the next step's question: the CLI takes about
  // 1 s to start, and the owner found guidance slow (2026-12-07). It costs nothing until asked.
  warm(run) {
    if (run.warmProc?.alive?.() && Date.now() - (run.warmProc.at || 0) < 50000) return;
    try { run.warmProc?.kill?.(); } catch { /* gone */ }
    run.warmProc = null;
    try { run.warmProc = startModel({ system: GUIDE_PROMPT, tier: GUIDE_TIER, cwd: this.workDir }) || null; } catch { run.warmProc = null; }
  }

  // Resolves once the window has had no change for quietMs (or after maxMs).
  quiet(run, quietMs = 400, maxMs = 3000) {
    const t0 = Date.now();
    return new Promise((resolve) => {
      const check = () => {
        if (this.run !== run) return resolve();
        const now = Date.now();
        if (now - (run.lastChangeAt || 0) >= quietMs || now - t0 >= maxMs) return resolve();
        setTimeout(check, 80);
      };
      check();
    });
  }

  // The latest frame cut to the window itself (GNOME may stream it inside a bigger, transparent
  // frame: brain/winlocate.js contentBox). → { data, w, h, off: {x, y, w, h} in the frame }.
  async content() {
    const f = await this.cast.shot();
    const off = contentBox(f);
    return { ...cropFrame(f, off), off };
  }

  place(frame, shot) {
    if (!shot?.img) return null;
    const size = shot.img.getSize();
    const bmp = shot.img.toBitmap();
    if (bmp.length !== size.width * size.height * 4) return null;
    // A window as big as the screen (full screen, or maximised with the bar hidden) can only be
    // at the top-left: no search, and the content need not match (owner's 1920×1200 browser
    // scored 54 against a screenshot taken a few seconds earlier, 2026-12-07).
    const whole = frame.w >= size.width - 4 && frame.h >= size.height - 4;
    const hit = whole ? { x: 0, y: 0, score: 0, whole: true } : locateWindow({ data: bmp, w: size.width, h: size.height }, frame);
    this.log('window', { win: [frame.w, frame.h], screen: [size.width, size.height], at: hit });
    if (!hit || hit.score > 25) return null;
    const k = size.width / shot.bounds.width; // screenshot px per DIP
    // Where the overlay really is (it was made at the work area when the app started; the work
    // area can change since, e.g. a dock that hides).
    const ob = this.overlayBounds?.() || shot.workArea;
    const offX = ob.x - shot.bounds.x, offY = ob.y - shot.bounds.y;
    return { x: hit.x / k - offX, y: hit.y / k - offY, w: frame.w / k, h: frame.h / k };
  }

  // retry: this is the second ask because the screen changed under the first answer.
  async step(run, { same = false, retry = 0 } = {}) {
    if (this.run !== run || run.busy) return;
    if (run.n >= MAX_STEPS) return this.end(run, 'That was a lot of steps: ask me again from here if you need more.');
    run.busy = true;
    this.emit({ type: 'thinking' });
    const t0 = Date.now();
    // From here until the step is shown, whatever moves is the page itself or the user acting
    // early (brain/guidewait.js).
    run.watch.thinking(this.cast?.size ? this.cast.size.w * this.cast.size.h : Infinity);
    try {
      const frame = await this.content();
      let img = nativeImage.createFromBitmap(frame.data, { width: frame.w, height: frame.h });
      if (Math.max(frame.w, frame.h) > MAX_SIDE) img = img.resize(frame.w >= frame.h ? { width: MAX_SIDE, quality: 'good' } : { height: MAX_SIDE, quality: 'good' });
      const { width: sw, height: sh } = img.getSize();
      const data = img.toJPEG(80).toString('base64');
      let text = '';
      const warm = run.warmProc;
      run.warmProc = null;
      const call = runModel({ system: GUIDE_PROMPT, user: buildGuideMessage({ goal: run.goal, w: sw, h: sh, history: run.history, same, said: run.said || '' }), tier: GUIDE_TIER, cwd: this.workDir, warm, images: [{ mediaType: 'image/jpeg', data }], onText: (t) => { text += t; } });
      this.warm(run); // ready for the step after this one
      run.cancel = call.cancel;
      const res = await call.done;
      run.cancel = null;
      if (this.run !== run) return;
      // The person said something while this was being worked out (tell): this answer is for
      // the conversation before it. Ask again with what they said.
      if (run.restart) {
        run.restart = false;
        run.busy = false;
        return await this.step(run, { same });
      }
      const step = res.ok ? parseGuideReply(text, { w: sw, h: sh }) : null;
      this.logUsage({ at: new Date().toISOString(), kind: 'guide', tier: GUIDE_TIER, ok: !!step, ...(res.ok ? {} : { error: String(res.error || '').slice(0, 120) }), model: res.model, ms: Date.now() - t0, screenshot: `${sw}x${sh} window`, step: step?.kind, usage: res.usage && { input: res.usage.input_tokens, cacheRead: res.usage.cache_read_input_tokens, cacheWrite: res.usage.cache_creation_input_tokens, output: res.usage.output_tokens }, costUsd: res.costUsd });
      this.log('step', { n: run.n + 1, ok: res.ok, error: res.ok ? undefined : String(res.error || '').slice(0, 200), reply: text.trim().slice(0, 200), ms: Date.now() - t0 });
      if (!step) return this.end(run, res.ok ? "I couldn't work out the next step. Ask me again?" : `I couldn't ask for the next step (${String(res.error || '').slice(0, 60)}).`);
      // The box in window px (the picture sent may have been shrunk).
      // (Frame px, like brain/changegrid.py's change boxes: the window's place in the frame added.)
      const ox = frame.off.x, oy = frame.off.y;
      const box = step.box && [ox + step.box[0] * frame.w / sw, oy + step.box[1] * frame.h / sh, ox + step.box[2] * frame.w / sw, oy + step.box[3] * frame.h / sh];
      // The user typed into that field, tapped it or scrolled while the answer was being written:
      // it describes a screen that is gone ("type pizza" when pizza is already there). Ask once
      // more on the screen as it is now. Never for 'private': no picture while a secret is typed.
      // Up to 3 times; each time it first waits for the screen to settle, so the next picture is
      // of what the user finished doing (owner, Rapido, 2026-12-07: they picked "Yelahanka" from
      // the list while the second answer was being written, and that answer, "Tap Yelahanka",
      // was shown on the drop field that had moved into its place).
      if (retry < 3 && (step.kind === 'step' || step.kind === 'type') && run.watch.touchedWhileThinking(box)) {
        this.log('the screen changed while thinking: asking again once it settles');
        await this.quiet(run);
        if (this.run !== run) return;
        run.busy = false;
        return await this.step(run, { same, retry: retry + 1 });
      }
      // The same thing again (same kind, same place): the person has not done it yet. It is not a
      // new step: same number, not added to the steps so far (owner's run, 2026-12-07: "tap the
      // search bar" came back as step 2 and step 3).
      const again = (step.kind === 'step' || step.kind === 'type') && run.last?.kind === step.kind && overlap(run.last.box, step.box) >= 0.5;
      const counts = step.kind === 'step' || step.kind === 'type' || step.kind === 'private';
      if (counts && !again && !(same && step.kind === 'step')) run.n += 1;
      // 'say' and 'lost' wait like a tap (a real change asks again: they may have done it, or
      // opened the app); 'ask' and 'private' wait for the person (they answer, or say done).
      run.wait = step.kind === 'step' || step.kind === 'say' || step.kind === 'lost' ? 'tap' : step.kind === 'type' ? 'type' : step.kind === 'private' || step.kind === 'ask' ? 'done' : null;
      if (run.said) run.history.push({ who: 'them', text: run.said });
      run.said = '';
      if (step.say && step.kind !== 'done' && !again) run.history.push({ who: 'you', text: step.say });
      run.last = { kind: step.kind, box: step.box };
      const map = { ...run.rect, sentW: sw, sentH: sh };
      // Progress is measured from now (a fresh frame resets the base): what moved while the
      // answer was being written must not count as the user's doing.
      await this.cast.shot().catch(() => {});
      if (this.run !== run) return;
      run.watch.begin({ wait: run.wait, box });
      this.emit({ type: 'step', step: { ...step, n: run.n }, map, rect: run.rect, again });
      if (step.kind === 'done') this.end(run, null); // 'lost' no longer ends it: they can answer
    } catch (e) {
      if (this.run === run) this.end(run, `Guiding stopped (${String(e.message || e).slice(0, 80)}).`);
    } finally {
      run.busy = false;
    }
  }

  // The window really changed (brain/changegrid.py: never a blinking caret). StepWatch decides
  // when to ask and when the highlight goes; a scroll or a change at the highlight takes it away
  // at once, since it would sit on the wrong thing (owner, 2026-12-07).
  changed(run, ev) {
    if (this.run !== run) return;
    run.lastChangeAt = Date.now();
    if (!run.busy) this.idle(run);
    run.watch.change(ev);
  }

  // The person typed or said something while being guided ("okay I typed it, now what?",
  // "where is the login?"): answered in context from the window as it is now, instead of ending
  // the guide and starting over (owner, 2026-12-07). Said while an answer is being worked out:
  // that answer is dropped and the question asked again with this added.
  tell(text) {
    const run = this.run;
    const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!run || !t) return false;
    run.said = run.said ? `${run.said} / ${t}` : t;
    this.idle(run);
    if (run.busy) { run.restart = true; run.cancel?.(); return true; }
    run.watch.stop();
    this.step(run);
    return true;
  }

  // The user said "done" / "next" (or pressed the badge's Next).
  next() {
    const run = this.run;
    if (!run || run.busy) return;
    const same = (run.wait === 'tap' || run.wait === 'type') && !run.watch.changed;
    run.watch.stop();
    this.step(run, { same });
  }

  idle(run) {
    clearTimeout(run.idleTimer);
    run.idleTimer = setTimeout(() => this.end(run, 'I stopped guiding: nothing happened for a while.'), IDLE_MS);
  }

  end(run, message) {
    if (this.run !== run) return;
    this.run = null;
    this.active = false;
    this.pickDone?.(null);
    run.watch.stop();
    clearTimeout(run.idleTimer);
    run.cancel?.();
    try { run.warmProc?.kill?.(); } catch { /* gone */ }
    run.warmProc = null;
    this.cast?.stop();
    this.cast = null;
    if (message) this.log('end:', message);
    this.emit({ type: 'end', message });
  }

  stop() { if (this.run) this.end(this.run, null); }
}

module.exports = { Guidance };
