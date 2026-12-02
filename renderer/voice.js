// The stickman speaks its bubbles (setting `voice`, off by default). Audio is made by Kokoro in
// the main process (brain/voice.js); we ask for each sentence as soon as its line arrives
// (prefetch), so it is usually ready when the stickman gets there. The runner calls speak()
// from do_say and keeps the bubble up until the audio ends.
// Every English voice in kokoro-js, for Settings → Voice. Kokoro names: a = American, b = British;
// f = woman, m = man. Stars come from Kokoro's own grades (A/B ★★★, C ★★, D/F ★), best first.
export const VOICES = [
  { id: 'af_heart', name: 'Heart', stars: '★★★' },
  { id: 'af_bella', name: 'Bella', stars: '★★★' },
  { id: 'af_nicole', name: 'Nicole', stars: '★★★' },
  { id: 'af_aoede', name: 'Aoede', stars: '★★' },
  { id: 'af_kore', name: 'Kore', stars: '★★' },
  { id: 'af_sarah', name: 'Sarah', stars: '★★' },
  { id: 'af_alloy', name: 'Alloy', stars: '★★' },
  { id: 'af_nova', name: 'Nova', stars: '★★' },
  { id: 'af_sky', name: 'Sky', stars: '★★' },
  { id: 'af_jessica', name: 'Jessica', stars: '★' },
  { id: 'af_river', name: 'River', stars: '★' },
  { id: 'am_fenrir', name: 'Fenrir', stars: '★★' },
  { id: 'am_michael', name: 'Michael', stars: '★★' },
  { id: 'am_puck', name: 'Puck', stars: '★★' },
  { id: 'am_echo', name: 'Echo', stars: '★' },
  { id: 'am_eric', name: 'Eric', stars: '★' },
  { id: 'am_liam', name: 'Liam', stars: '★' },
  { id: 'am_onyx', name: 'Onyx', stars: '★' },
  { id: 'am_santa', name: 'Santa', stars: '★' },
  { id: 'am_adam', name: 'Adam', stars: '★' },
  { id: 'bf_emma', name: 'Emma', stars: '★★★' },
  { id: 'bf_isabella', name: 'Isabella', stars: '★★' },
  { id: 'bf_alice', name: 'Alice', stars: '★' },
  { id: 'bf_lily', name: 'Lily', stars: '★' },
  { id: 'bm_fable', name: 'Fable', stars: '★★' },
  { id: 'bm_george', name: 'George', stars: '★★' },
  { id: 'bm_lewis', name: 'Lewis', stars: '★' },
  { id: 'bm_daniel', name: 'Daniel', stars: '★' },
];
export const VOICE_GROUPS = [
  { prefix: 'af_', name: 'American women' },
  { prefix: 'am_', name: 'American men' },
  { prefix: 'bf_', name: 'British women' },
  { prefix: 'bm_', name: 'British men' },
];
const SAMPLE = "Hi! I'm your stickman. Tap me and I'll show you how it works!";
// Helpers get other voices, the same one every time for the same name.
const OTHERS = ['am_michael', 'bf_emma', 'am_puck', 'af_bella', 'bm_george', 'af_nicole', 'am_fenrir', 'bf_isabella', 'af_heart'];
const MAX_WAIT = 2500; // a sentence not ready by then stays silent (the lesson never waits longer)

export class Voice {
  constructor(overlay, clock) {
    this.overlay = overlay;
    this.clock = clock;
    this.on = false;
    this.me = 'af_heart'; // the stickman's own voice (setting `voiceName`)
    this.cache = new Map(); // text -> Promise<{ sr, pcm } | null>
    this.playing = new Set(); // AudioBufferSourceNodes
    this.previewing = new Set(); // a sample playing in Settings
    this.previewN = 0;
    this.ctx = null;
    // The lesson's Pause also pauses the voice.
    setInterval(() => {
      if (!this.ctx) return;
      if (this.clock.paused && this.ctx.state === 'running') this.ctx.suspend();
      else if (!this.clock.paused && this.ctx.state === 'suspended' && this.playing.size) this.ctx.resume();
    }, 100);
  }

  setOn(on) {
    this.on = !!on;
    if (!this.on) this.stop();
  }

  // A new voice for the stickman: sentences already made in the old voice are dropped.
  setMe(name) {
    if (!/^[ab][fm]_[a-z]+$/.test(name) || name === this.me) return;
    this.me = name;
    this.cache.clear();
  }

  voiceFor(who) {
    const id = String(who || 'me').replace(/\d+$/, ''); // army1, army2 → one voice for the group
    if (id === 'me' || !id) return this.me;
    const others = OTHERS.filter((v) => v !== this.me); // helpers never sound like the stickman
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return others[h % others.length];
  }

  // Settings: let the user hear a voice (only while the voice is on: the model is loaded then).
  async preview(name) {
    if (!this.on) return;
    const n = ++this.previewN;
    for (const s of [...this.previewing]) { try { s.stop(); } catch {} }
    const a = await this.overlay.voiceSay?.(SAMPLE, name).catch(() => null);
    if (!a || n !== this.previewN || !this.on) return;
    const src = this.start(a, this.previewing);
    src.onended = () => this.previewing.delete(src);
  }

  // Play { sr, pcm } now; the source is kept in `set` until it ends.
  start(a, set) {
    this.ctx ||= new AudioContext();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    const pcm = a.pcm instanceof Float32Array ? a.pcm : new Float32Array(a.pcm);
    const buf = this.ctx.createBuffer(1, pcm.length, a.sr);
    buf.copyToChannel(pcm, 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.ctx.destination);
    set.add(src);
    src.start();
    return src;
  }

  get(text, who) {
    const key = String(text);
    if (!this.cache.has(key)) {
      this.cache.set(key, this.overlay.voiceSay?.(key, this.voiceFor(who)).catch(() => null) ?? Promise.resolve(null));
      if (this.cache.size > 80) this.cache.delete(this.cache.keys().next().value);
    }
    return this.cache.get(key);
  }

  // A script line arrived: start making its audio now.
  prefetch(step) {
    if (!this.on || !step) return;
    if ((step.do === 'say' || step.do === 'think') && step.text) this.get(step.text, step.who);
    if (Array.isArray(step.steps)) for (const s of step.steps) this.prefetch(s);
  }

  // Play one sentence. Resolves (soon) to { end: Promise } once it starts, or null if there is
  // no audio in time; `end` resolves when it finishes or is stopped.
  async speak(text, who) {
    if (!this.on || this.clock.aborted) return null;
    const t0 = performance.now();
    const a = await Promise.race([this.get(text, who), new Promise((r) => setTimeout(() => r(null), MAX_WAIT))]);
    console.log(`[voice] ${a ? 'speaks' : 'silent (not ready)'} after ${Math.round(performance.now() - t0)} ms: ${String(text).slice(0, 40)}`);
    if (!a || !a.pcm?.length || !this.on || this.clock.aborted) return null;
    if (this.clock.paused) return null;
    const src = this.start(a, this.playing);
    const end = new Promise((r) => { src.done = r; src.onended = () => { this.playing.delete(src); r(); }; });
    return { end, ms: src.buffer.duration * 1000 };
  }

  // Stop talking now and drop sentences still being made (lesson stopped / new lesson).
  stop() {
    // Resolve each `end` ourselves: a suspended context (paused lesson) never fires onended.
    for (const s of [...this.playing]) { try { s.stop(); } catch {} s.done?.(); }
    this.playing.clear();
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
    this.cache.clear();
    this.overlay.voiceCancel?.();
  }
}
